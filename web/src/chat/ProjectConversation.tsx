import { useLayoutEffect, useRef, useState } from 'react';
import type { Attachment, ChatMessage, Employee } from '../../../server/types';
import { Portrait } from '../pixel/sprite';
import { humanError } from '../errors';
import { Execution, useExecution } from './Execution';
import { AttachmentList, RichContent } from './RichContent';

export type PendingTurn = { body: string; files: Attachment[]; previous?: string };
type Props = { project: string; employees: Employee[]; history: ChatMessage[]; pending?: PendingTurn; onError: (message: string) => void };

export function ProjectConversation({ project, employees, history, pending, onError }: Props) {
  const data = useExecution(project, undefined, true);
  const [details, setDetails] = useState<string>();
  const scroll = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [away, setAway] = useState(false);
  const turns = data?.turns ?? [];
  const current = turns.at(-1);
  const active = data?.active && data.activeProject === project;
  const draft = pending && (!current || current.id === pending.previous) ? pending : undefined;
  const owner = employees.find(employee => employee.role === 'owner');
  const worker = data?.tasks.find(task => task.state === 'RUNNING');
  const workerName = employees.find(employee => employee.id === worker?.employeeId)?.name;
  const status = data?.approval && active ? '等你确认项目授权。'
    : worker && workerName ? `我请 ${workerName} 处理「${worker.title}」，完成后会把结论发给你。`
    : current?.state === 'REVIEWING' ? '团队已经回报，我正在核对结果。'
    : '收到，我正在看这个任务。';
  const reportError = (error: unknown) => onError(humanError(error, '操作失败'));
  function latest() {
    following.current = true;
    setAway(false);
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }
  useLayoutEffect(() => {
    if (following.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [data, history, draft?.body]);
  function reply(body: string, employeeId?: string) {
    const employee = employees.find(person => person.id === employeeId) ?? owner;
    return <div className="conversation-reply">
      {employee && <Portrait look={employee.appearance} />}
      <div className="report conversation-bubble"><small>{employee?.name ?? '技术负责人'}</small><RichContent project={project} body={body} /></div>
    </div>;
  }
  return <div className="project-conversation">
    <div className="conversation-tools">
      <small>{data?.authorized ? '项目已授权 · 完全访问' : '首次提交需授权 · 完全访问'}</small>
      {data?.authorized && <button type="button" disabled={data.active} onClick={() => void window.mounttop.revokeProject(project).catch(reportError)}>撤回授权</button>}
      {active && !data?.approval && <button type="button" onClick={() => void window.mounttop.control(project, 'cancel').catch(reportError)}>取消执行</button>}
      {away && <button type="button" onClick={latest}>回到最新</button>}
    </div>
    <div className="conversation-thread" ref={scroll} onScroll={event => {
      const box = event.currentTarget;
      following.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
      setAway(!following.current);
    }}>
      {!!history.length && <details className="conversation-details"><summary>以往文字记录</summary>
        {history.map(row => <section key={row.id}><b>{row.role === 'boss' ? '高峰' : employees.find(person => person.id === row.employeeId)?.name ?? '原员工'}</b>
          <RichContent project={project} body={row.body} /><AttachmentList project={project} files={row.attachments} />
        </section>)}
      </details>}
      {!turns.length && !draft && reply(data ? '想了解这个项目，或者要我安排团队做点什么？' : '正在读取项目对话…')}
      {turns.map(turn => <section className="conversation-turn" key={turn.id}>
        <div className="conversation-bubble conversation-user"><RichContent project={project} body={turn.goal} /><AttachmentList project={project} files={turn.attachments} /></div>
        {turn.reply ? reply(turn.reply, turn.employeeId) : turn.id === current?.id && active && !draft ? reply(status, turn.employeeId)
          : reply(turn.state === 'CANCELLED' ? '这次任务已取消。' : '这次任务没有留下最终回复。', turn.employeeId)}
        <button className="conversation-details-toggle" type="button" aria-expanded={details === turn.id} onClick={() => setDetails(details === turn.id ? undefined : turn.id)}>执行详情</button>
        {details === turn.id && <Execution project={project} employees={employees} runId={turn.id} />}
      </section>)}
      {draft && <section className="conversation-turn">
        <div className="conversation-bubble conversation-user"><RichContent project={project} body={draft.body} /><AttachmentList project={project} files={draft.files} /></div>
        {reply(data?.approval ? '等你确认项目授权。' : '正在提交…')}
      </section>}
    </div>
  </div>;
}
