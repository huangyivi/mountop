import { useEffect, useState } from 'react';
import type { ExecutionView } from '../../../electron/execution';
import type { Activity, Employee, WorkPhase } from '../../../server/types';
import { humanError } from '../errors';
import { AttachmentList,RichContent } from './RichContent';

export function useExecution(project?: string, run?: string) {
  const [data, setData] = useState<ExecutionView>();
  useEffect(() => {
    let serial = 0,
      live = true,
      queued = false;
    function refresh() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (!live) return;
        const n = ++serial;
        window.mounttop.execution(project, run).then((value) => {
          if (live && n === serial) setData(value);
        });
      });
    }
    const off = window.mounttop.onExecution(refresh);
    refresh();
    return () => {
      live = false;
      off();
    };
  }, [project, run]);
  return data && (!project || data.projectId === project) ? data : undefined;
}

export function activityOf(data: ExecutionView | undefined, owner: string): Activity | null {
  if (!data?.active) return null;
  const agents: Record<string, WorkPhase> = {};
  for (const task of data.tasks)
    if (['ASSIGNED', 'QUEUED', 'WAITING_DEPENDENCY'].includes(task.state)) agents[task.employeeId] = 'queued';
  for (const run of data.runs) {
    if ((run.id === data.id && data.canPause) || !['RUNNING', 'PAUSED'].includes(run.state)) continue;
    const last = data.events.find((e) => e.taskId === run.id && /^(agent\.model\.|agent\.tool\.|process\.)/.test(e.type));
    agents[run.employeeId] =
      run.state === 'PAUSED'
        ? 'paused'
        : last?.type.startsWith('process.') || last?.payload.name === 'run_tests'
          ? 'testing'
          : last?.type.startsWith('agent.tool') && last.payload.access === 'write'
            ? 'tool'
            : data.runs[0]?.state === 'REVIEWING'
              ? 'reviewing'
              : 'request';
  }
  const employeeId = Object.keys(agents).find((id) => agents[id] !== 'queued') ?? owner;
  const phase = data.approval
    ? 'approval'
    : data.paused
      ? 'paused'
      : agents[employeeId] === 'queued'
        ? 'request'
        : (agents[employeeId] ?? 'request');
  if (!Object.keys(agents).length) agents[owner] = phase;
  return { projectId: data.projectId, employeeId, phase, agents, queued: [], revision: data.events.length };
}
const labels: Record<string, string> = {
  CREATED: '已建档',
  RUNNING: '执行中',
  REVIEWING: '待复核',
  REWORK: '返工',
  COMPLETED: '复核通过',
  BLOCKED: '需检查',
  CANCELLED: '已取消',
  FAILED: '失败',
  ASSIGNED: '已指派',
  WAITING_DEPENDENCY: '等待依赖',
  QUEUED: '排队中',
  PAUSED: '已暂停',
};
export function Execution({
  project,
  employees,
  filter,
}: {
  project: string;
  employees: Employee[];
  filter?: string;
}) {
  const [chosen, setChosen] = useState<string>();
  const data = useExecution(project, chosen);
  const [error, setError] = useState('');
  if (!data) return <p className="work-note">读取执行记录…</p>;
  const root = data.runs[0];
  const staff = (id: string) => employees.find((e) => e.id === id)?.name ?? '原员工';
  const log = filter ? data.events.filter((e) => e.agentId === `${project}/${filter}`) : data.events;
  const reportArtifact = data.artifacts.find((a) => a.kind === 'report' && a.taskId === data.id);
  const report = reportArtifact && JSON.parse(reportArtifact.body);
  const files = data.artifacts.filter((a) => a.taskId === data.id && a.kind === 'source');
  const attachments=data.artifacts.find(a=>a.taskId===data.id&&a.kind==='attachments');
  const operate = (promise: Promise<void>) => promise.catch((e) => setError(humanError(e, '操作失败')));
  return (
    <div className="execution">
      {data.history.length > 0 && (
        <select
          aria-label="执行历史"
          disabled={data.active}
          value={data.id}
          onChange={(e) => setChosen(e.target.value)}
        >
          {data.history.map((row) => (
            <option key={row.id} value={row.id}>
              {labels[row.state]} · {row.goal.slice(0, 50)}
            </option>
          ))}
        </select>
      )}
      {data.active && project === data.activeProject && !filter && (
        <div className="roles">
          <b>{data.approval ? '等待目录授权' : data.paused ? '将在本轮结束时暂停' : data.canPause ? '隔离副本执行中' : '本地 Agent 执行中'}</b>
          {!data.approval && (
            <>
              {data.canPause && <button
                onClick={() => operate(window.mounttop.control(project, data.paused ? 'resume' : 'pause'))}
              >
                {data.paused ? '恢复' : '暂停'}
              </button>}
              <button onClick={() => operate(window.mounttop.control(project, 'cancel'))}>取消执行</button>
            </>
          )}
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {!root ? (
        <p>选择工作模式后提交。执行使用「设置」中选定的本地 Agent。</p>
      ) : (
        <>
          <h3>
            {staff(root.employeeId)} · {labels[root.state]}
          </h3>
          <p>{root.goal}</p>
          <small>
            {root.model} · {data.events.filter((e) => e.type === 'agent.model.requested').length} 次请求 ·{' '}
            {data.usage?.tokens ?? 0} tokens（缺用量时估算）
          </small>
          {report && (
            <section className="report">
              <b>{report.native ? (report.readOnly?'负责人汇报 · 只读分析':'负责人汇报 · 完全访问') : '负责人汇报 · 副本待老板验收'}</b>
              <RichContent project={project} body={report.summary}/>
              {report.native ? <small>实际命令和结果见下方执行证据。</small> : <small>
                独立 QA：{report.qa?.accepted ? '通过' : '未执行'} · 集成测试退出码 {report.tests?.exitCode}
              </small>}
            </section>
          )}
          {attachments&&<AttachmentList project={project} files={JSON.parse(attachments.body)}/>}
          {data.tasks.map((t) => (
            <p key={t.id}>
              {staff(t.employeeId)} · {t.title} · {labels[t.state]}（第 {t.attempt} 次）
            </p>
          ))}
          {files.map((f) => (
            <details className="source-result" key={f.id}>
              <summary>{f.path} · 查看内容和差异</summary>
              <pre>{f.body}</pre>
              <button onClick={() => operate(window.mounttop.reveal(f.id))}>在 Finder 中显示</button>
              <pre>
                {
                  data.artifacts.find((a) => a.taskId === root.id && a.kind === 'diff' && a.path === f.path)
                    ?.body
                }
              </pre>
            </details>
          ))}
          {log[0] && (
            <p className="latest">
              最近事件：{log[0].type} {log[0].payload.name} {log[0].payload.detail}
            </p>
          )}
          <details>
            <summary>执行证据 · {log.length} 条事件</summary>
            {log.map((e, i) => (
              <details key={i}>
                <summary>
                  {e.time.slice(11, 19)} UTC · {staff(e.agentId.split('/')[1])} · {e.type} {e.payload.name}{' '}
                  {e.payload.path}
                </summary>
                <pre>{e.payload.output ?? JSON.stringify(e.payload, null, 2)}</pre>
              </details>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
