import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { realpath, lstat, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { z } from 'zod';
import type { Office } from './office.js';
import { Journal, type Run, type Artifact } from '../server/runtime/journal.js';
import { runProjectTeam } from '../server/runtime/project-team.js';
import { agentNames } from '../server/agent-settings.js';
import { digest, publicText, segments } from '../server/runtime/workspace.js';
import { isActive, type Attachment } from '../server/types.js';
import { withAttachmentFiles } from './attachments.js';
import { Offboarding } from '../server/offboarding.js';
import { ProcessUnconfirmed } from '../server/runtime/process-custody.js';

type VisibleRun = Pick<Run, 'id' | 'employeeId' | 'goal' | 'state' | 'model'>;
type ConversationTurn = Pick<VisibleRun,'id'|'employeeId'|'goal'|'state'> & { reply?:string; attachments?:Attachment[] };

function artifactJson<T>(value: string | null): T | undefined {
  try { return value ? JSON.parse(value) as T : undefined; } catch { return undefined; }
}

export function installExecution(office: Office, store: string) {
  let native: AbortController | undefined,
    settled: Promise<boolean> | undefined,
    ownerId: string | undefined,
    projectId = '',
    approval = false;
  const calls=new Map<string,{stop:()=>void;settled:Promise<boolean>}>();
  const announce = () => {
    for (const win of BrowserWindow.getAllWindows())
      if (!win.webContents.isDestroyed()) win.webContents.send('execution:changed');
  };
  const journal = new Journal(office.db, announce);
  app.on('before-quit', () => native?.abort());
  journal.recover();
  const { db } = journal;
  const departures = new Offboarding(db);
  departures.recover();
  const find = (id: string) => {
    const project = office.projects().find((p) => p.id === id);
    if (!project) throw Error('未知项目');
    return project;
  };
  db.exec('CREATE TABLE IF NOT EXISTS project_trust (projectId TEXT PRIMARY KEY, source TEXT NOT NULL, fingerprint TEXT NOT NULL)');
  const grant=(id:string)=>db.get<{source:string;fingerprint:string}>('SELECT source,fingerprint FROM project_trust WHERE projectId=?',id);
  async function directoryIdentity(path:string) {
    const folder=await realpath(path).catch(()=>{throw Error('项目目录已移动或无法访问，请重新关联本地目录');});
    const stat=await lstat(folder,{bigint:true});
    if(!stat.isDirectory())throw Error('请选择有效的项目目录');
    return {folder,fingerprint:JSON.stringify([folder,String(stat.dev),String(stat.ino)])};
  }
  function inspect(requested?: string, selected?: string, conversation = false): ExecutionView {
    const pid = requested || projectId;
    const history = db.all<Pick<Run, 'id' | 'goal' | 'state'>>(
      'SELECT id,goal,state FROM agent_runs WHERE projectId=? AND id=correlationId ORDER BY rowid DESC LIMIT 50',
      pid,
    );
    const id = history.find((r) => r.id === selected)?.id ?? history[0]?.id;
    const turns = conversation && pid ? db.all<Pick<ConversationTurn,'id'|'employeeId'|'goal'|'state'> & { reportBody:string|null; attachmentsBody:string|null }>(
      `SELECT r.id,r.employeeId,r.goal,r.state,
        (SELECT body FROM agent_artifacts WHERE taskId=r.id AND kind='report' ORDER BY rowid DESC LIMIT 1) reportBody,
        (SELECT body FROM agent_artifacts WHERE taskId=r.id AND kind='attachments' ORDER BY rowid DESC LIMIT 1) attachmentsBody
       FROM agent_runs r WHERE r.projectId=? AND r.id=r.correlationId ORDER BY r.rowid DESC LIMIT 50`,pid,
    ).reverse().map(({reportBody,attachmentsBody,...turn})=>({
      ...turn,reply:artifactJson<{summary?:string}>(reportBody)?.summary,attachments:artifactJson<Attachment[]>(attachmentsBody),
    })) : undefined;
    const runs = id
      ? db.all<VisibleRun>('SELECT id,employeeId,goal,state,model FROM agent_runs WHERE projectId=? AND correlationId=? ORDER BY rowid', pid, id)
      : [];
    const tasks = id
      ? db.all<{ id: string; title: string; state: string; employeeId: string; attempt: number;runId:string|null }>(
          'SELECT id,title,state,employeeId,attempt,runId FROM agent_tasks WHERE teamId=? ORDER BY rowid',
          id,
        )
      : [];
    const events = id
      ? db
          .all<{ type: string; agentId: string; time: string; payload: string; taskId: string }>(
            'SELECT type,agentId,time,payload,taskId FROM agent_events WHERE correlationId=? ORDER BY rowid DESC LIMIT 400',
            id,
          )
          .map((row) => ({ ...row, payload: JSON.parse(row.payload) }))
      : [];
    const artifacts = id
      ? db.all<Artifact>(
          `SELECT * FROM agent_artifacts WHERE taskId IN (SELECT id FROM agent_runs WHERE correlationId=?) ORDER BY rowid DESC`,
          id,
        )
      : [];
    const usage = id
      ? db.get<{ requests: number; tokens: number }>(
          `SELECT count(*) requests,COALESCE(sum(COALESCE(input+output,estimate)),0) tokens FROM agent_usage WHERE taskId IN (SELECT id FROM agent_runs WHERE correlationId=?)`,
          id,
        )
      : undefined;
    return {
      projectId: pid,
      activeProject: projectId,
      active: !!native || approval,
      authorized: !!pid && !!grant(pid) && grant(pid)?.source===office.projects().find(p=>p.id===pid)?.folder,
      approval,
      history,
      turns,
      id,
      runs,
      tasks,
      events,
      artifacts,
      usage,
    };
  }
  ipcMain.handle('execution:inspect', (_, pid?: string, id?: string, conversation?: boolean) => inspect(pid, id, conversation===true));
  ipcMain.handle('departures:preview',(_,id:string)=>departures.preview(id));
  ipcMain.handle('departures:archive',()=>departures.archive());
  ipcMain.handle('departures:events',(_,id:unknown)=>departures.events(z.string().max(100).parse(id)));
  ipcMain.handle('departures:visual',(_,input:unknown)=>{
    const {id,phase}=z.strictObject({id:z.string().max(100),phase:z.enum(['started','completed'])}).parse(input);
    departures.visual(id,phase);
  });
  ipcMain.handle('departures:confirm',async(_,input:unknown)=>{
    const {id,kind,reason,retry}=z.strictObject({id:z.string().max(100),kind:z.enum(['NORMAL','EXECUTION']),reason:z.string().trim().max(400),retry:z.boolean()}).parse(input);
    const prior=departures.get(id);
    if(prior?.status==='TERMINATED')return prior;
    if(isActive(office.activity))throw Error('请先等待当前文字沟通结束');
    if((prior?.status==='FAILED'||departures.unverified(id))&&!retry)throw Error('请先确认旧 CLI 已停止，再重试离职');
    const row=departures.begin(id,kind,reason);
    announce();
    try {
      const call=calls.get(id);
      const active=id===ownerId?settled:call?.settled;
      if(active){
        departures.cancelling(id);
        if(id===ownerId)native?.abort();else call?.stop();
        let timer:ReturnType<typeof setTimeout>|undefined;
        try {
          const stopped=await Promise.race([active,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new ProcessUnconfirmed()),20000);})]);
          if(!stopped)throw new ProcessUnconfirmed();
        }
        finally { clearTimeout(timer); }
      }
      return departures.finish(id,!!active);
    }catch(error){
      const detail=error instanceof Error?publicText(error.message,350):'善后失败，请重试';
      if(departures.get(id)?.id===row.id)departures.fail(id,detail);
      throw Error(detail);
    }finally{announce();}
  });
  ipcMain.handle('execution:revoke',(_,value:unknown)=>{
    const id=z.string().max(100).parse(value);
    find(id);
    if(id===projectId&&(approval||native))throw Error('请先结束当前任务');
    db.run('DELETE FROM project_trust WHERE projectId=?',id);
    announce();
  });
  ipcMain.handle('execution:start', async (event, request) => {
    const {id,goal:requestedGoal,attachments}=z.strictObject({id:z.string().max(100),goal:z.string().trim().max(1600),attachments:z.array(z.string()).max(8).optional()}).parse(request);
    if(approval||native||isActive(office.activity))throw Error('请等待当前工作结束');
    const project=find(id);
    const files=office.attachments.selection(id,attachments);
    const goal=requestedGoal||(files.length?'请查看随附文件。':'');
    if(!goal)throw Error('请填写目标或添加附件');
    if(publicText(goal)!==goal)throw Error('请移除目标中的敏感信息或绝对路径');
    const win=BrowserWindow.fromWebContents(event.sender);
    if(!win)throw Error('未找到窗口');
    const {folder,fingerprint}=await directoryIdentity(project.folder);
    if(approval||native||isActive(office.activity))throw Error('已有任务');
    const staff=departures.available();
    const owner=staff.find(employee=>employee.role==='owner');
    if(!owner)throw Error('请先招聘技术负责人');
    const config=office.agents.get();
    projectId=id;
    native=new AbortController();
    ownerId=owner.id;
    let done!:(verified:boolean)=>void;
    let verified=true;
    settled=new Promise<boolean>(resolve=>{done=resolve;});
    const controller=native;
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(1800000)]);
    let approvalId:string|undefined;
    const qualifies=()=>{const saved=grant(id);return saved?.source===project.folder&&saved.fingerprint===fingerprint;};
    const checkGrant=async()=>{
      if(!qualifies()||(await directoryIdentity(find(id).folder)).fingerprint!==fingerprint)throw Error('项目目录或授权已变化，此任务已停止');
    };
    try {
      if(!qualifies()){
        approval=true;
        approvalId=journal.approval(id,goal);
        announce();
        const dialogResult=await dialog.showMessageBox(win,{
          type:'question',buttons:['取消','信任此项目并执行'],defaultId:0,cancelId:0,
          message:'授予此项目长期完全访问权限？',
          detail:`项目目录：${folder}\nOwner：${agentNames[config.owner.kind]}；员工：${agentNames[config.staff.kind]}。\n确认后，该项目后续任务不再弹窗。员工可运行命令，修改原文件，并可能访问目录以外的内容。CLI 会将任务和所用内容交给其配置的供应商，可能产生费用。可在项目面板撤回。`,
        });
        journal.decide(approvalId,dialogResult.response===1);
        if(dialogResult.response!==1)throw Error('已拒绝授权，未启动 Agent');
        if((await directoryIdentity(find(id).folder)).fingerprint!==fingerprint)throw Error('项目路径已改变');
        signal.throwIfAborted();
        db.run('INSERT OR REPLACE INTO project_trust VALUES(?,?,?)',id,project.folder,fingerprint);
        approval=false;
      }
      await checkGrant();
      announce();
      const ownerAgent=await office.agents.provider('owner',config);
      const staffAgent=staff.some(employee=>employee.role!=='owner')?await office.agents.provider('backend',config):undefined;
      return await withAttachmentFiles(files,localFiles=>runProjectTeam({projectId:id,goal,directory:folder,owner,staff,ownerAgent,staffAgent,
        attachments:localFiles,signal,checkGrant,eligible:id=>departures.eligible(id),handoff:departures.handoff(id),
        track:(id,stop,settled)=>{
          calls.set(id,{stop,settled});
          void settled.then(verified=>{if(!verified)departures.flagUnverified(id);}).catch(()=>{});
          return ()=>calls.delete(id);
        }},journal,run=>{
          if(approvalId)db.run('UPDATE agent_approvals SET runId=? WHERE id=?',run.id,approvalId);
          if(files.length){const body=JSON.stringify(files.map(({id,name,mime,size})=>({id,name,mime,size})));journal.artifact(run,'attachments','attachments.json',body,digest(body));}
        }));
    } catch(error){
      verified=!(error instanceof ProcessUnconfirmed);
      throw Error(publicText(error instanceof Error?error.message:'执行失败',500));
    } finally {
      native=undefined;
      settled=undefined;
      ownerId=undefined;
      approval=false;
      done(verified);
      announce();
    }
  });
  ipcMain.handle('execution:control',(_,id:string,action:string)=>{
    if(!native||id!==projectId||action!=='cancel'||approval)throw Error('没有可取消的任务');
    native.abort();
  });
  ipcMain.handle('execution:reveal', async (_, artifactId: string) => {
    const a = db.get<Artifact>("SELECT * FROM agent_artifacts WHERE id=? AND kind='source'", artifactId);
    if (!a) throw Error('未找到交付物');
    const run = journal.get(a.taskId);
    if (run.state !== 'COMPLETED' || dirname(run.root) !== (await realpath(store)))
      throw Error('交付物不可用');
    const path = join(run.root, ...segments(a.path));
    if (
      (await realpath(path)) !== path ||
      !(await lstat(path)).isFile() ||
      digest(await readFile(path, 'utf8')) !== a.digest
    )
      throw Error('交付物已经变化');
    shell.showItemInFolder(path);
  });
  return () => !!native || approval;
}
export type ExecutionView = {
  projectId: string;
  activeProject: string;
  active: boolean;
  authorized: boolean;
  approval: boolean;
  history: Pick<Run, 'id' | 'goal' | 'state'>[];
  turns?: ConversationTurn[];
  id?: string;
  runs: VisibleRun[];
  tasks: { id: string; title: string; state: string; employeeId: string; attempt: number;runId:string|null }[];
  events: {
    type: string;
    agentId: string;
    time: string;
    payload: {
      name?: string;
      access?: 'read' | 'write' | 'execute';
      path?: string;
      detail?: string;
      output?: string;
      command?: string;
      exitCode?: number;
      model?: string;
    };
    taskId: string;
  }[];
  artifacts: Artifact[];
  usage?: { requests: number; tokens: number };
};
