import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { realpath, lstat, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { z } from 'zod';
import type { Office } from './office.js';
import { Journal, type Run, type Artifact } from '../server/runtime/journal.js';
import { Team } from '../server/runtime/team.js';
import { agentNames } from '../server/agent-settings.js';
import { digest, publicText, segments } from '../server/runtime/workspace.js';
import { isActive } from '../server/types.js';
import { attachmentText,withAttachmentFiles } from './attachments.js';

type VisibleRun = Pick<Run, 'id' | 'employeeId' | 'goal' | 'state' | 'model'>;
type ExecutionMode = 'team' | 'read' | 'full';

export function installExecution(office: Office, store: string) {
  let team: Team | undefined,
    native: AbortController | undefined,
    activeMode: ExecutionMode | undefined,
    projectId = '',
    paused = false,
    approval = false;
  const announce = () => {
    for (const win of BrowserWindow.getAllWindows())
      if (!win.webContents.isDestroyed()) win.webContents.send('execution:changed');
  };
  const journal = new Journal(office.db, announce);
  app.on('before-quit', () => { native?.abort(); team?.cancel(); });
  journal.recover();
  const { db } = journal;
  const find = (id: string) => {
    const project = office.projects().find((p) => p.id === id);
    if (!project) throw Error('未知项目');
    return project;
  };
  function inspect(requested?: string, selected?: string): ExecutionView {
    const pid = requested || projectId;
    const history = db.all<Pick<Run, 'id' | 'goal' | 'state'>>(
      'SELECT id,goal,state FROM agent_runs WHERE projectId=? AND id=correlationId ORDER BY rowid DESC LIMIT 50',
      pid,
    );
    const id = history.find((r) => r.id === selected)?.id ?? history[0]?.id;
    const runs = id
      ? db.all<VisibleRun>('SELECT id,employeeId,goal,state,model FROM agent_runs WHERE projectId=? AND correlationId=? ORDER BY rowid', pid, id)
      : [];
    const tasks = id
      ? db.all<{ id: string; title: string; state: string; employeeId: string; attempt: number }>(
          'SELECT id,title,state,employeeId,attempt FROM agent_tasks WHERE teamId=? ORDER BY rowid',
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
      activeMode,
      active: !!team || !!native || approval,
      canPause: !!team,
      paused,
      approval,
      history,
      id,
      runs,
      tasks,
      events,
      artifacts,
      usage,
    };
  }
  ipcMain.handle('execution:inspect', (_, pid?: string, id?: string) => inspect(pid, id));
  ipcMain.handle('execution:start', async (event, request) => {
    const { id, goal:requestedGoal, readOnly, fullAccess, attachments } = z
      .strictObject({ id: z.string().max(100), goal: z.string().trim().max(1600), readOnly: z.boolean().optional(), fullAccess: z.boolean().optional(),attachments:z.array(z.string()).max(8).optional() })
      .parse(request);
    if (readOnly && fullAccess) throw Error('只读和完全访问不能同时启用');
    if (approval || team || native || isActive(office.activity)) throw Error('请等待当前工作结束');
    const project = find(id);
    const files=office.attachments.selection(id,attachments);
    const goal=requestedGoal || (files.length ? '请查看随附文件。' : '');
    if(!goal)throw Error('请填写目标或添加附件');
    const supplied=readOnly||fullAccess ? '' : attachmentText(files);
    const attach=JSON.stringify(files.map(({id,name,mime,size})=>({id,name,mime,size})));
    const config = office.agents.get();
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) throw Error('未找到窗口');
    const folder = await realpath(project.folder).catch(() => { throw Error('项目目录已移动或无法访问，请重新关联本地目录'); });
    if (!(await lstat(folder)).isDirectory()) throw Error('请选择有效的项目目录');
    if (approval || team || native || isActive(office.activity)) throw Error('已有任务');
    const staff = office.employees();
    const owner = staff.find(e => e.role === 'owner');
    if (!owner) throw Error('请先招聘技术负责人');
    if (!readOnly && !fullAccess && !staff.some((e) => e.role === 'qa')) throw Error('请先招聘测试员工进行独立验收');
    if (publicText(goal) !== goal) throw Error('请移除目标中的敏感信息或绝对路径');
    const approvalId = journal.approval(id, goal);
    projectId = id;
    activeMode = fullAccess ? 'full' : readOnly ? 'read' : 'team';
    approval = true;
    announce();
    try {
      const result = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['取消', '授权此次执行'],
        defaultId: 0,
        cancelId: 0,
        message: fullAccess ? '允许本地 Agent 读写原项目（完全访问）？' : readOnly ? '允许技术负责人只读分析这个项目？' : '允许技术负责人执行这个项目？',
        detail: `目录：${folder}\n目标：${goal}${files.length?`\n附件：${files.map(file=>file.name).join('、')}`:''}\nOwner：${agentNames[config.owner.kind]}${readOnly || fullAccess ? '' : `；其他员工：${agentNames[config.staff.kind]}`}。CLI 将按自己的供应商配置处理任务和相关文件，可能产生费用。\n${fullAccess ? 'CLI 直接在原目录工作，有权限的命令可修改原文件或访问目录外内容。取消不回滚。' : readOnly ? 'CLI 在原目录读取文件；由 CLI 的只读模式限制工具。' : '员工仅修改私有副本，在 macOS 沙箱运行 Node 测试。'}`,
      });
      journal.decide(approvalId, result.response === 1);
      if (result.response !== 1) throw Error('已拒绝执行，未读取项目内容');
      if ((await realpath(project.folder)) !== folder) throw Error('项目路径已改变');
      if (readOnly || fullAccess) {
        const model = await office.agents.provider('owner',config);
        native = new AbortController();
        approval = false;
        // Native runs never publish the project path as a trusted artifact location.
        const run = journal.create({projectId:id,employeeId:owner.id,goal,model:model.model,root:''});
        if(files.length)journal.artifact(run,'attachments','attachments.json',attach,digest(attach));
        db.run('UPDATE agent_approvals SET runId=? WHERE id=?',run.id,approvalId);
        journal.state(run,'RUNNING');
        journal.log(run,'agent.model.requested',{model:model.model,fullAccess:!!fullAccess});
        try {
          const signal = AbortSignal.any([native.signal,AbortSignal.timeout(360000)]);
          const result = await withAttachmentFiles(files,attachments=>model.runProject(`${owner.systemPrompt}\n\n${goal}`,signal,{
            directory:folder,fullAccess:!!fullAccess,event:(type,payload)=>journal.log(run,type,payload),attachments,
          }));
          run.round=1;
          const estimate=Math.ceil((goal.length+result.text.length)/3);
          run.tokens=result.usage ? result.usage.input+result.usage.output : estimate;
          db.run('INSERT INTO agent_usage VALUES(?,?,?,?,?,?)',run.id,1,model.model,result.usage?.input??null,result.usage?.output??null,estimate);
          journal.log(run,'agent.model.received',{model:model.model,usage:result.usage});
          const report=JSON.stringify({summary:publicText(result.text,16000),native:true,readOnly:!!readOnly});
          journal.artifact(run,'report','report.json',report,digest(report));
          journal.state(run,'COMPLETED',fullAccess?'原项目执行完成':'只读分析完成');
          return run.id;
        } catch(error) {
          journal.state(run,native.signal.aborted?'CANCELLED':'FAILED',error instanceof Error?error.message:'项目执行失败');
          throw error;
        }
      }
      const ownerAgent = await office.agents.provider('owner',config);
      const staffAgent = await office.agents.provider('backend',config);
      team = new Team(
        {
          project: { ...project, folder },
          staff,
          goal,
          ...(supplied?{reference:supplied}:{}),
          store,
          approvalId,
          models: (employee) => employee.role==='owner' ? ownerAgent : staffAgent,
        },
        journal,
      );
      approval = false;
      announce();
      const done = await team.start();
      if(files.length)journal.artifact(done.run,'attachments','attachments.json',attach,digest(attach));
      return done.run.id;
    } catch (error) {
      throw Error(publicText(error instanceof Error ? error.message : '执行失败', 500));
    } finally {
      team = undefined;
      native = undefined;
      activeMode = undefined;
      approval = false;
      paused = false;
      announce();
    }
  });
  ipcMain.handle('execution:control', (_, id: string, action: string) => {
    if (native && id === projectId && action === 'cancel') { native.abort(); return; }
    if (!team || id !== projectId) throw Error('没有可操作的任务');
    if (action === 'pause') {
      team.pause();
      paused = true;
    } else if (action === 'resume') {
      team.resume();
      paused = false;
    } else if (action === 'cancel') team.cancel();
    else throw Error('无效操作');
    announce();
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
  return () => !!team || !!native || approval;
}
export type ExecutionView = {
  projectId: string;
  activeProject: string;
  activeMode?: ExecutionMode;
  active: boolean;
  canPause: boolean;
  paused: boolean;
  approval: boolean;
  history: Pick<Run, 'id' | 'goal' | 'state'>[];
  id?: string;
  runs: VisibleRun[];
  tasks: { id: string; title: string; state: string; employeeId: string; attempt: number }[];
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
