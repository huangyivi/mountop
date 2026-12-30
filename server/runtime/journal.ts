import {transaction,type SqlDatabase} from '../db.js';
import {makeId} from '../ids.js';
import {publicText} from './workspace.js';

export type State='CREATED'|'QUEUED'|'ASSIGNED'|'RUNNING'|'WAITING_DEPENDENCY'|'WAITING_APPROVAL'|'PAUSED'|'BLOCKED'|'REVIEWING'|'REWORK'|'COMPLETED'|'FAILED'|'CANCELLED';
export type Run={id:string;projectId:string;employeeId:string;agentId:string;correlationId:string;goal:string;state:State;root:string;model:string;round:number;tokens:number};
export type Event={id:string;projectId:string;taskId:string;agentId:string;correlationId:string;type:string;time:string;payload:unknown};
export type Artifact={id:string;taskId:string;kind:string;path:string;body:string;digest:string;createdAt:string};

export function installRuntime(db:SqlDatabase){
  transaction(db,()=>db.exec(`
    CREATE TABLE IF NOT EXISTS runtime_schema(version INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS agent_runs(
      id TEXT PRIMARY KEY, projectId TEXT NOT NULL,employeeId TEXT NOT NULL,agentId TEXT NOT NULL,
      correlationId TEXT NOT NULL,goal TEXT NOT NULL,state TEXT NOT NULL,root TEXT NOT NULL,model TEXT NOT NULL,
      round INTEGER NOT NULL DEFAULT 0,tokens INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS runs_for_project ON agent_runs(projectId,correlationId);
    CREATE TABLE IF NOT EXISTS agent_events(id TEXT PRIMARY KEY, projectId TEXT NOT NULL,taskId TEXT NOT NULL,
      agentId TEXT NOT NULL,correlationId TEXT NOT NULL,type TEXT NOT NULL,time TEXT NOT NULL,payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_for_run ON agent_events(taskId);
    CREATE TABLE IF NOT EXISTS agent_checkpoints(taskId TEXT PRIMARY KEY,phase TEXT NOT NULL,detail TEXT NOT NULL,time TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS agent_artifacts(id TEXT PRIMARY KEY, taskId TEXT NOT NULL,kind TEXT NOT NULL,
      path TEXT NOT NULL,body TEXT NOT NULL,digest TEXT NOT NULL,createdAt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS agent_usage(taskId TEXT NOT NULL,round INTEGER NOT NULL,model TEXT NOT NULL,
      input INTEGER,output INTEGER,estimate INTEGER NOT NULL,PRIMARY KEY(taskId,round));
    INSERT OR IGNORE INTO runtime_schema(version) VALUES(1);
    CREATE TABLE IF NOT EXISTS agent_tasks(id TEXT PRIMARY KEY,teamId TEXT NOT NULL,projectId TEXT NOT NULL,
      employeeId TEXT NOT NULL,title TEXT NOT NULL,spec TEXT NOT NULL,state TEXT NOT NULL,attempt INTEGER NOT NULL DEFAULT 0,runId TEXT);
    CREATE TABLE IF NOT EXISTS agent_messages(id TEXT PRIMARY KEY,projectId TEXT NOT NULL,teamId TEXT NOT NULL,taskId TEXT NOT NULL,
      sender TEXT NOT NULL,recipient TEXT NOT NULL,type TEXT NOT NULL,payload TEXT NOT NULL,time TEXT NOT NULL,processedAt TEXT);
    CREATE INDEX IF NOT EXISTS inbox ON agent_messages(teamId,recipient,processedAt);
    INSERT OR IGNORE INTO runtime_schema(version) VALUES(2);
    CREATE TABLE IF NOT EXISTS agent_memories(id TEXT PRIMARY KEY,projectId TEXT NOT NULL,employeeId TEXT,
      scope TEXT NOT NULL,source TEXT NOT NULL,body TEXT NOT NULL,time TEXT NOT NULL,UNIQUE(projectId,scope,source));
    CREATE TABLE IF NOT EXISTS agent_approvals(id TEXT PRIMARY KEY,projectId TEXT NOT NULL,goal TEXT NOT NULL,
      state TEXT NOT NULL,time TEXT NOT NULL,runId TEXT);
    INSERT OR IGNORE INTO runtime_schema(version) VALUES(3);
  `));
}

export class Journal {
  readonly db:SqlDatabase;
  private readonly notify:(event:Event)=>void;
  constructor(db:SqlDatabase,notify:(event:Event)=>void=()=>{}){
    this.db=db;this.notify=notify;installRuntime(db);
  }
  create(input:Pick<Run,'projectId'|'employeeId'|'goal'|'root'|'model'>,parent?:string):Run{
    const id=makeId('run');
    const agentId=`${input.projectId}/${input.employeeId}`;
    this.db.run('INSERT INTO agent_runs(id,projectId,employeeId,agentId,correlationId,goal,state,root,model) VALUES (?,?,?,?,?,?,?,?,?)',id,input.projectId,input.employeeId,agentId,parent??id,publicText(input.goal),'CREATED',input.root,input.model);
    const run=this.get(id);this.log(run,'task.created',{goal:run.goal});return run;
  }
  get(id:string){const run=this.db.get<Run>('SELECT * FROM agent_runs WHERE id=?',id);if(!run)throw Error('未知任务');return run;}
  log(run:Run,type:string,payload:unknown={}){
    const {agentId,projectId,correlationId}=run;
    const id=makeId('evt'),time=new Date().toISOString();
    const clean=JSON.stringify(payload,(_,v)=>typeof v==='string'?publicText(v,24000):v);
    this.db.run('INSERT INTO agent_events VALUES(?,?,?,?,?,?,?,?)',id,projectId,run.id,agentId,correlationId,type,time,clean);
    this.notify({id,agentId,projectId,correlationId,taskId:run.id,type,time,payload:JSON.parse(clean)});
  }
  state(run:Run,state:State,detail=''){
    this.db.run('UPDATE agent_runs SET state=?,round=?,tokens=? WHERE id=?',state,run.round,run.tokens,run.id);
    run.state=state;this.log(run,`task.${state.toLowerCase()}`,{detail});
  }
  checkpoint(run:Run,phase:string,payload:unknown){
    this.db.run('INSERT OR REPLACE INTO agent_checkpoints VALUES(?,?,?,?)',run.id,phase,JSON.stringify(payload,(_,v)=>typeof v==='string'?publicText(v,8000):v),new Date().toISOString());
  }
  remember(run:Run,scope:'project'|'employee'|'shared'|'task',source:string,body:string){
    this.db.run('INSERT OR IGNORE INTO agent_memories VALUES(?,?,?,?,?,?,?)',makeId('mem'),run.projectId,
      scope==='employee'||scope==='task'?run.employeeId:null,scope,source,publicText(body,1200),new Date().toISOString());
  }
  recall(project:string,employee:string){
    return this.db.all<{scope:string;source:string;body:string;time:string}>(`SELECT scope,source,body,time FROM agent_memories
      WHERE projectId=? AND scope!='task' AND (employeeId IS NULL OR employeeId=?) ORDER BY rowid DESC LIMIT 5`,project,employee);
  }
  approval(projectId:string,goal:string){
    const id=makeId('approval');this.db.run('INSERT INTO agent_approvals VALUES(?,?,?,?,?,NULL)',id,projectId,publicText(goal,2000),'WAITING_APPROVAL',new Date().toISOString());return id;
  }
  decide(id:string,allowed:boolean){
    return transaction(this.db,()=>{
      const row=this.db.get<{state:string}>('SELECT state FROM agent_approvals WHERE id=?',id);
      if(row?.state!=='WAITING_APPROVAL')throw Error('审批已处理');
      this.db.run('UPDATE agent_approvals SET state=? WHERE id=?',allowed?'APPROVED':'REJECTED',id);
    });
  }
  recover(){
    this.db.run("UPDATE agent_approvals SET state='EXPIRED' WHERE state='WAITING_APPROVAL'");
    for(const run of this.db.all<Run>("SELECT * FROM agent_runs WHERE state IN ('ASSIGNED','RUNNING','REWORK','QUEUED','CREATED') OR (id=correlationId AND state='REVIEWING' AND EXISTS(SELECT 1 FROM agent_tasks WHERE teamId=agent_runs.id))")){
      this.db.run("UPDATE agent_tasks SET state='BLOCKED' WHERE teamId=? AND state NOT IN ('COMPLETED','CANCELLED','FAILED')",run.id);
      this.state(run,'BLOCKED','上一次执行中断，需检查副本与最近检查点后决定是否重试');
    }
  }
  artifact(run:Run,kind:string,path:string,body:string,digest:string){
    const id=makeId('art');
    this.db.run('INSERT INTO agent_artifacts VALUES(?,?,?,?,?,?,?)',id,run.id,kind,path,publicText(body,80000),digest,new Date().toISOString());
    this.log(run,'artifact.created',{id,kind,path,digest});return id;
  }
  events(id:string){return this.db.all<Omit<Event,'payload'>&{payload:string}>('SELECT * FROM agent_events WHERE taskId=? ORDER BY rowid',id).map(row=>({...row,payload:JSON.parse(row.payload)}));}
  artifacts(id:string){return this.db.all<Artifact>('SELECT * FROM agent_artifacts WHERE taskId=? ORDER BY rowid',id);}
}
