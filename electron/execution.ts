import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { realpath, lstat, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { z } from 'zod';
import type { Office } from './office.js';
import { Journal, type Run, type Artifact } from '../server/runtime/journal.js';
import { Team } from '../server/runtime/team.js';
import { NativeProvider } from '../server/runtime/model.js';
import { digest, publicText, segments } from '../server/runtime/workspace.js';
import { isActive } from '../server/types.js';

type VisibleRun = Pick<Run, 'id' | 'employeeId' | 'goal' | 'state' | 'model'>;

// The execution channel is opt-in and local-only. Never copy a remote token to a loopback server.
function localConfig() {
  const port = Number(process.env.MOUNTTOP_LOCAL_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error('请先配置本机工具模型：MOUNTTOP_LOCAL_PORT');
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    apiKey: '',
    model: process.env.MOUNTTOP_LOCAL_MODEL || 'local-qwen3',
  };
}

export function installExecution(office: Office, store: string) {
  let team: Team | undefined,
    projectId = '',
    paused = false,
    approval = false;
  const announce = () => {
    for (const win of BrowserWindow.getAllWindows())
      if (!win.webContents.isDestroyed()) win.webContents.send('execution:changed');
  };
  const journal = new Journal(office.db, announce);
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
      active: !!team || approval,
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
    const { id, goal } = z
      .strictObject({ id: z.string().max(100), goal: z.string().trim().min(1).max(1600) })
      .parse(request);
    if (approval || team || isActive(office.activity)) throw Error('请等待当前工作结束');
    const project = find(id),
      config = localConfig();
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) throw Error('未找到窗口');
    const folder = await realpath(project.folder);
    if (approval || team || isActive(office.activity)) throw Error('已有任务');
    const staff = office.employees();
    if (!staff.some((e) => e.role === 'qa')) throw Error('请先招聘测试员工进行独立验收');
    if (publicText(goal) !== goal) throw Error('请移除目标中的敏感信息或绝对路径');
    const approvalId = journal.approval(id, goal);
    projectId = id;
    approval = true;
    announce();
    try {
      const result = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['取消', '授权此次执行'],
        defaultId: 0,
        cancelId: 0,
        message: '允许技术负责人执行这个项目？',
        detail: `目录：${folder}\n目标：${goal}\n本机模型 ${config.baseUrl} 将收到筛选后的代码。员工仅修改私有副本，在 macOS 沙箱运行 Node 测试。不会自动写回原目录或发布。仅授权你信任的独立项目。`,
      });
      journal.decide(approvalId, result.response === 1);
      if (result.response !== 1) throw Error('已拒绝执行，未读取项目内容');
      if ((await realpath(project.folder)) !== folder) throw Error('项目路径已改变');
      team = new Team(
        {
          project: { ...project, folder },
          staff,
          goal,
          store,
          approvalId,
          models: () => new NativeProvider(config),
        },
        journal,
      );
      approval = false;
      announce();
      const done = await team.start();
      return done.run.id;
    } catch (error) {
      throw Error(publicText(error instanceof Error ? error.message : '执行失败', 500));
    } finally {
      team = undefined;
      approval = false;
      paused = false;
      announce();
    }
  });
  ipcMain.handle('execution:control', (_, id: string, action: string) => {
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
  return () => !!team || approval;
}
export type ExecutionView = {
  projectId: string;
  activeProject: string;
  active: boolean;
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
