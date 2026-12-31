import { transaction, type SqlDatabase } from './db.js';
import { fireEmployee, getEmployee, listEmployees } from './employees.js';
import { makeId } from './ids.js';
import { publicText } from './runtime/workspace.js';

export type DepartureKind = 'NORMAL' | 'EXECUTION';
export type Departure = { id:string; employeeId:string; kind:DepartureKind; reason:string; status:'PENDING'|'FAILED'|'TERMINATED'; at:string; detail:string };
const unfinished="('CREATED','QUEUED','ASSIGNED','RUNNING','WAITING_DEPENDENCY','WAITING_APPROVAL','PAUSED','REVIEWING','REWORK','BLOCKED','CANCELLED','FAILED')";

export class Offboarding {
  constructor(private readonly db:SqlDatabase) {
    db.exec(`CREATE TABLE IF NOT EXISTS departures(id TEXT PRIMARY KEY,employeeId TEXT UNIQUE NOT NULL,kind TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL,at TEXT NOT NULL,detail TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS departure_events(id TEXT PRIMARY KEY,employeeId TEXT NOT NULL,type TEXT NOT NULL,at TEXT NOT NULL,payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS unverified_agent_exits(employeeId TEXT PRIMARY KEY, at TEXT NOT NULL);`);
  }
  unverified(id:string) { return !!this.db.get('SELECT 1 FROM unverified_agent_exits WHERE employeeId=?',id); }
  flagUnverified(id:string) { this.db.run('INSERT OR REPLACE INTO unverified_agent_exits VALUES(?,?)',id,new Date().toISOString()); }
  get(id:string) { return this.db.get<Departure>('SELECT * FROM departures WHERE employeeId=?',id); }
  events(id:string) { return this.db.all<{type:string;at:string;payload:string}>('SELECT type,at,payload FROM departure_events WHERE employeeId=? ORDER BY rowid',id); }
  visual(id:string,phase:'started'|'completed') {
    const row=this.get(id);
    if(row?.status!=='TERMINATED'||row.kind!=='EXECUTION')return;
    const type=`office.execution.animation.${phase}`;
    if(!this.db.get('SELECT 1 FROM departure_events WHERE employeeId=? AND type=?',id,type))this.log(id,type);
  }
  eligible(id:string) { return !!this.db.get('SELECT 1 FROM employees WHERE id=? AND fired_at IS NULL',id)&&!this.get(id)&&!this.unverified(id); }
  available() { return listEmployees(this.db).filter(person=>this.eligible(person.id)); }
  archive() {
    return this.db.all<{id:string}>('SELECT id FROM employees WHERE fired_at IS NOT NULL ORDER BY fired_at DESC').flatMap(({id})=>{
      const employee=getEmployee(this.db,id);
      return employee?[{employee,departure:this.get(id)}]:[];
    });
  }
  preview(id:string) {
    const employee=getEmployee(this.db,id);
    if(!employee||employee.firedAt)throw Error('员工已离职');
    const count=this.db.get<{n:number}>(`SELECT count(*) n FROM agent_tasks t WHERE state IN ${unfinished} AND (employeeId=? OR teamId IN (SELECT id FROM agent_runs WHERE id=correlationId AND employeeId=?))`,id,id)?.n??0;
    const artifacts=this.db.get<{n:number}>("SELECT count(*) n FROM agent_artifacts WHERE taskId IN (SELECT id FROM agent_runs WHERE employeeId=?)",id)?.n??0;
    const running=!!this.db.get("SELECT 1 FROM agent_runs WHERE employeeId=? AND state IN ('RUNNING','REVIEWING')",id);
    return {employee,count,artifacts,running,unverified:this.unverified(id),departure:this.get(id)};
  }
  private log(id:string,type:string,payload:unknown={}) {
    this.db.run('INSERT INTO departure_events VALUES(?,?,?,?,?)',makeId('evt'),id,type,new Date().toISOString(),JSON.stringify(payload));
  }
  begin(id:string,kind:DepartureKind,reason:string) {
    return transaction(this.db,()=>{
      const prior=this.get(id);
      if(prior?.status==='TERMINATED')return prior;
      this.preview(id);
      if(prior?.status==='PENDING')throw Error('离职处理中');
      const row:Departure={id:prior?.id??makeId('exit'),employeeId:id,kind,reason:publicText(reason,400),status:'PENDING',at:new Date().toISOString(),detail:''};
      this.db.run('INSERT OR REPLACE INTO departures VALUES(?,?,?,?,?,?,?)',row.id,id,kind,row.reason,row.status,row.at,row.detail);
      this.log(id,'employee.termination.confirmed',{kind});
      this.log(id,'employee.offboarding.started');
      return row;
    });
  }
  cancelling(id:string) { this.log(id,'employee.agent.cancel.requested'); }
  handoff(projectId:string) {
    return this.db.all<{payload:string}>("SELECT payload FROM agent_messages WHERE projectId=? AND type='EMPLOYEE_DEPARTED' ORDER BY rowid DESC LIMIT 12",projectId).map(row=>row.payload);
  }
  fail(id:string,detail:string) {
    transaction(this.db,()=>{
      this.db.run("UPDATE departures SET status='FAILED',detail=? WHERE employeeId=? AND status='PENDING'",detail,id);
      this.log(id,'employee.offboarding.failed',{detail});
    });
  }
  recover() {
    for(const row of this.db.all<Departure>("SELECT * FROM departures WHERE status='PENDING'"))
      this.fail(row.employeeId,'应用中断，无法核实上次 CLI 是否已停止；请检查后重试。');
  }
  finish(id:string,stopped:boolean) {
    return transaction(this.db,()=>{
      const row=this.get(id);
      if(row?.status==='TERMINATED')return row;
      if(row?.status!=='PENDING')throw Error('没有待完成的离职');
      if(stopped)this.log(id,'employee.agent.stopped',{scope:'managed_run'});
      const tasks=this.db.all<{id:string;teamId:string;projectId:string;title:string}>(`SELECT id,teamId,projectId,title FROM agent_tasks WHERE state IN ${unfinished} AND (employeeId=? OR teamId IN (SELECT id FROM agent_runs WHERE id=correlationId AND employeeId=?))`,id,id);
      for(const task of tasks){
        this.db.run("UPDATE agent_tasks SET state='BLOCKED' WHERE id=?",task.id);
        const spec=this.db.get<{spec:string}>('SELECT spec FROM agent_tasks WHERE id=?',task.id)?.spec;
        this.db.run(`INSERT INTO agent_messages VALUES(?,?,?,?,?,?,?,?,?,NULL)`,makeId('mail'),task.projectId,task.teamId,task.id,id,'owner','EMPLOYEE_DEPARTED',JSON.stringify({employeeId:id,taskId:task.id,title:task.title,previousAssignment:spec}),new Date().toISOString());
      }
      const roots=this.db.all<{id:string;projectId:string;goal:string}>(`SELECT id,projectId,goal FROM agent_runs WHERE employeeId=? AND id=correlationId AND state IN ${unfinished}`,id);
      for(const run of roots){
        this.db.run('INSERT INTO agent_messages VALUES(?,?,?,?,?,?,?,?,?,NULL)',makeId('mail'),run.projectId,run.id,run.id,id,'owner','EMPLOYEE_DEPARTED',JSON.stringify({employeeId:id,runId:run.id,goal:run.goal}),new Date().toISOString());
      }
      if(!fireEmployee(this.db,id))throw Error('员工已离职');
      this.db.run('DELETE FROM unverified_agent_exits WHERE employeeId=?',id);
      this.db.run("UPDATE departures SET status='TERMINATED',at=?,detail='' WHERE employeeId=?",new Date().toISOString(),id);
      this.log(id,'employee.tasks.released',{tasks,roots});
      this.log(id,'employee.artifacts.preserved');
      this.log(id,'employee.terminated',{departureId:row.id});
      return this.get(id)!;
    });
  }
}
