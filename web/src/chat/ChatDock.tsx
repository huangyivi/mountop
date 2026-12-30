import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  isActive,
  attachmentLimits,
  phaseLabels,
  roleLabel,
  type Activity,
  type Attachment,
  type ChatMessage,
  type Employee,
  type Project,
} from '../../../server/types';
import { ownerProse } from '../../../server/assign';
import { humanError } from '../errors';
import { Icon, Portrait } from '../pixel/sprite';
import {Execution} from './Execution';
import type { ExecutionView } from '../../../electron/execution';
import { AttachmentList,RichContent } from './RichContent';

interface Props {
  execution?:ExecutionView;
  employees: Employee[];
  projects: Project[];
  mode?: 'project' | 'brief' | 'activity';
  activity: Activity | null;
  onProjects: () => void;
  onClimbed: (gain: number, peak: number) => void;
  onClose: () => void;
}

// A boss row belongs to the responsible Owner. Keep that binding even after a staff change.
function turnsOf(messages: ChatMessage[]) {
  const turns: { request: ChatMessage; reply?: ChatMessage; final?: ChatMessage; internal: ChatMessage[] }[] = [];
  for (const message of messages) {
    const turn = turns.at(-1);
    if (message.role === 'boss' || !turn) turns.push({ request: message, internal: [] });
    else if (message.role==='owner_final'&&turn.request.employeeId===message.employeeId) turn.final=message;
    else if (message.role === 'owner' && turn.request.employeeId === message.employeeId) turn.reply = message;
    else turn.internal.push(message);
  }
  return turns;
}

export function ChatDock({ employees, projects, activity, execution, mode, onProjects, onClimbed, onClose }: Props) {
  const [executionMode,setExecutionMode]=useState<'chat'|'team'|'read'|'full'>('full');
  const engineering=executionMode!=='chat';
  const [epoch,setEpoch]=useState(0);
  const owner = employees.find((e) => e.role === 'owner');
  const [projectId, setProjectId] = useState(() => {
    const saved = localStorage.getItem('mt.project');
    return (
      (isActive(activity) ? activity?.projectId : null) ??
      projects.find((p) => p.id === saved)?.id ??
      projects[0]?.id ??
      ''
    );
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [draftFiles,setDraftFiles]=useState<Record<string,Attachment[]>>({});
  const [addingFiles,setAddingFiles]=useState(false);
  const picker=useRef<HTMLInputElement>(null);
  const [live, setLive] = useState<{ id: string; text: string }>();
  const [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  const [naming, setNaming] = useState(false),
    [creating, setCreating] = useState(false);
  const [name, setName] = useState(''),
    [folder, setFolder] = useState('');
  const [follow, setFollow] = useState(true);
  const [historyRevision, setHistoryRevision] = useState<number>();
  const input = useRef<HTMLTextAreaElement>(null),
    selector = useRef<HTMLSelectElement>(null),
    thread = useRef<HTMLDivElement>(null);
  const project = projects.find((p) => p.id === projectId);
  const draft = drafts[projectId] ?? '';
  const attachments=draftFiles[projectId] ?? [];
  const busy = pending || isActive(activity)||!!execution?.active;
  const current = activity?.projectId === projectId ? activity : null;
  const speaker = (id: string) => employees.find((e) => e.id === id);
  const turns = useMemo(() => turnsOf(messages), [messages]);
  const revision = current?.revision;
  const failure = error || current?.error;
  const stream =
    current?.phase === 'stream' && historyRevision === revision && live?.id === current.employeeId
      ? live
      : undefined;
  function select(id: string) {
    setError('');
    setProjectId(id);
    setMessages([]);
    setLive(undefined);
    setFollow(true);
    setNaming(false);
  }
  function write(text: string) {
    setDrafts((prev) => ({ ...prev, [projectId]: text }));
  }
  async function addFiles(files:File[]) {
    if(!project||busy||addingFiles||!files.length)return;
    setError('');
    if(files.length+attachments.length>attachmentLimits.count||files.some(file=>file.size>attachmentLimits.bytes||!file.size)||
      [...attachments,...files].reduce((sum,file)=>sum+file.size,0)>attachmentLimits.total){
      setError('最多 8 个附件、单个 20 MB、合计 50 MB；不接受空文件。');return;
    }
    setAddingFiles(true);
    try {
      for(const file of files){
        const attachment=await window.mounttop.addAttachment(project.id,{name:file.name,data:new Uint8Array(await file.arrayBuffer())});
        setDraftFiles(previous=>({...previous,[project.id]:[...(previous[project.id]??[]),attachment]}));
      }
    }catch(error){setError(humanError(error,'附件添加失败'));}
    finally{setAddingFiles(false);}
  }
  function clearFiles(){setDraftFiles(previous=>({...previous,[projectId]:[]}));}
  useEffect(() => {
    if (!projectId) return;
    localStorage.setItem('mt.project', projectId);
    let subscribed = true;
    window.mounttop.messages(projectId).then(
      (rows) => {
        if (subscribed) {
          setMessages(rows);
          setHistoryRevision(revision);
        }
      },
      (reason) => {
        if (subscribed) setError(humanError(reason, '历史读取失败'));
      },
    );
    return () => {
      subscribed = false;
    };
  }, [projectId, revision]);
  useEffect(() => {
    if (!mode) return;
    if (mode === 'activity' && !execution?.active && activity) {
      setExecutionMode('chat');
      if (projectId !== activity.projectId) select(activity.projectId);
    }
    if (mode === 'project' && !projects.length) setNaming(true);
    if (mode === 'brief') setNaming(false);
    if (mode === 'brief' && owner && project) input.current?.focus();
    else selector.current?.focus();
  }, [mode]);
  useEffect(() => {
    if (execution?.activeMode && execution.activeProject) {
      setExecutionMode(execution.activeMode);
      if (projectId !== execution.activeProject) select(execution.activeProject);
    } else if (isActive(activity)) {
      setExecutionMode('chat');
    }
  }, [execution?.activeMode, execution?.activeProject, activity?.phase]);
  useLayoutEffect(() => {
    const el = thread.current;
    if (mode && el && follow) el.scrollTop = el.scrollHeight;
  }, [mode, follow, messages, stream, failure]);
  async function chooseFolder() {
    try {
      const picked = await window.mounttop.pickFolder();
      if (picked) setFolder(picked);
    } catch (reason) {
      setError(humanError(reason, '请选择有效目录'));
    }
  }
  async function create() {
    if (!name.trim() || !folder || creating || busy) return;
    setCreating(true);
    try {
      const created = await window.mounttop.createProject(name.trim(), folder);
      setName('');
      setFolder('');
      select(created.id);
      onProjects();
    } catch (reason) {
      setError(humanError(reason, '项目没建成'));
    } finally {
      setCreating(false);
    }
  }
  async function send() {
    if (!owner || !project?.folder || (!draft.trim()&&!attachments.length) || busy || naming || addingFiles) return;
    const body = draft.trim();
    const ids=attachments.map(file=>file.id);
    setPending(true);
    setFollow(true);
    setLive(undefined);
    if(engineering){
      setError('');
      setEpoch(v=>v+1);
      try{await window.mounttop.execute(project.id,body,executionMode,ids);write('');clearFiles();}
      catch(reason){setError(humanError(reason,'项目任务执行失败'));}
      finally{setPending(false);}
      return;
    }
    write('');
    setError('');
    function fail(message: string) {
      setError(message);
      setDrafts((prev) => ({ ...prev, [projectId]: prev[projectId] || draft }));
    }
    try {
      await window.mounttop.send(project.id, body, (event) => {
        if (event.type === 'delta')
          setLive((old) => ({
            id: event.employeeId,
            text: (old?.id === event.employeeId ? old.text : '') + event.text,
          }));
        else if (event.type === 'done'){clearFiles();onClimbed(event.peakGain, event.peak);}
        else fail(event.message);
      },ids);
    } catch (reason) {
      fail(humanError(reason, '请求失败'));
    } finally {
      setPending(false);
      setLive(undefined);
    }
  }
  return (
    <div className="modal-back" onClick={onClose}>
      <aside className="dock sheet" role="dialog" aria-label="项目沟通" onClick={(e) => e.stopPropagation()}>
        <header className="bar">
          {owner && <Portrait look={owner.appearance} />}
          <div>
            <strong>项目沟通</strong>
            <small>{owner ? `${owner.name} · 技术负责人` : '先招聘技术负责人'}</small>
          </div>
          <button onClick={onClose}>关闭</button>
        </header>
        <div className="project-row">
          <Icon name="icon.folder" />
          <select
            ref={selector}
            aria-label="选择项目"
            disabled={busy || creating}
            value={projectId}
            onChange={(e) => select(e.target.value)}
          >
            {!projects.length && <option value="">还没有项目</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button disabled={busy || creating} onClick={() => setNaming((v) => !v)}>
            {naming ? '取消' : '新项目'}
          </button>
          <select className="execution-mode" aria-label="工作模式" disabled={busy||creating||naming||!project} value={executionMode}
            onChange={(event)=>{setExecutionMode(event.target.value as typeof executionMode);setError('');}}>
            <option value="read">只读分析 · 读项目文件</option>
            <option value="full">读写原项目 · 完全访问</option>
            <option value="team">团队隔离执行 · 修改副本</option>
            <option value="chat">文字沟通 · 不读文件</option>
          </select>
        </div>
        {naming ? (
          <div className="new-project">
            <input
              autoFocus
              value={name}
              aria-label="项目名"
              placeholder="项目名"
              onChange={(e) => setName(e.target.value)}
            />
            <button title={folder} onClick={chooseFolder}>
              {folder ? folder.split('/').pop() || '/' : '选本地文件夹'}
            </button>
            <button className="primary" disabled={!folder || !name.trim() || creating} onClick={create}>
              建好
            </button>
          </div>
        ) : (
          project && (
            <p className="folder" title={project.folder}>
              {project.folder || '这个旧项目未关联目录，请新建项目'}
            </p>
          )
        )}
        {engineering&&project?<Execution key={project.id+':'+epoch} project={project.id} employees={employees}/>:<div
          className="thread"
          ref={thread}
          onScroll={(e) => {
            const el = e.currentTarget;
            setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 36);
          }}
        >
          {!turns.length && (
            <div className="empty-thread">
              <Icon name="icon.chat" />
              <strong>
                {!owner
                  ? '先招聘一位技术负责人'
                  : project
                    ? `向 ${owner.name} 交代需求`
                    : '先建一个项目，再交代需求'}
              </strong>
              <p>文件夹仅用于关联路径。当前团队提供文字方案，不读取或修改文件。</p>
            </div>
          )}
          {turns.map(({ request, reply, final, internal }, idx) => {
            const streaming = idx === turns.length - 1 ? stream : undefined;
            const visible =
              reply?.body ??
              (streaming && streaming.id === request.employeeId ? ownerProse(streaming.text) : '');
            const worker = streaming && streaming.id !== request.employeeId ? streaming : null;
            return (
              <section key={request.id} className="turn">
                <div className="boss">
                  <b>高峰</b>
                  <RichContent body={request.body} project={projectId}/>
                  <AttachmentList project={projectId} files={request.attachments}/>
                </div>
                {visible && (
                  <div className="owner">
                    <b>{speaker(request.employeeId)?.name ?? '原技术负责人'} · 技术负责人</b>
                    <RichContent body={visible} project={projectId}/>
                  </div>
                )}
                {!reply && (!busy || idx < turns.length - 1) && (
                  <small className="unanswered">未记录完整回复</small>
                )}
                {(internal.length > 0 || worker) && (
                  <details
                    className="records"
                    onToggle={(e) => {
                      if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' });
                    }}
                  >
                    <summary>
                      内部分工与回复 · {internal.filter((m) => m.role === 'owner').length} 项指派
                    </summary>
                    {internal.map((m, i) => {
                      const person = speaker(m.employeeId);
                      return (
                        <div className="internal-message" key={m.id}>
                          <b>
                            {m.role === 'owner' ? '派工给 · ' : '内部回复 · '}
                            {person ? `${person.name} · ${roleLabel[person.role]}` : '离职员工'}
                          </b>
                          <RichContent body={m.body} project={projectId}/>
                          {m.role === 'owner' &&
                            i === internal.length - 1 &&
                            (!busy || idx < turns.length - 1) && (
                              <small className="unanswered">未记录完整回复</small>
                            )}
                        </div>
                      );
                    })}
                    {worker && (
                      <div className="internal-message">
                        <b>内部回复 · {speaker(worker.id)?.name}</b>
                        <RichContent body={worker.text} project={projectId}/>
                      </div>
                    )}
                  </details>
                )}
                {final&&<div className="owner owner-final"><b>{speaker(final.employeeId)?.name ?? '技术负责人'} · 最终结论</b><RichContent body={final.body} project={projectId}/></div>}
              </section>
            );
          })}
        </div>}
        <div className="work-note" role="status">
          {failure ? (
            <span className="error">
              {current?.phase === 'error'
                ? `${speaker(current.employeeId)?.name ?? '团队'} · 请求失败：`
                : ''}
              {failure}
            </span>
          ) : engineering ? <span>{executionMode==='read'?'可以读取项目文件，不会写入。要修改文件，请切换到「读写原项目」。':executionMode==='full'?'可以读取和修改原项目文件；每次提交都须授权。':'修改隔离副本 · 需独立 QA · 不覆盖原始文件'}</span>: current && isActive(current) ? (
            <span>
              {speaker(current.employeeId)?.name} · {phaseLabels[current.phase]}
              {current.queued.length ? `，另有 ${current.queued.length} 项等待回复` : ''}
            </span>
          ) : (
            <>
              <span>文字沟通不会读取或修改文件。</span>
              <button type="button" disabled={busy||!project||naming} onClick={()=>{setExecutionMode('read');setError('');}}>切换到只读分析</button>
              <button type="button" disabled={busy||!project||naming} onClick={()=>{setExecutionMode('full');setError('');}}>切换到读写原项目</button>
            </>
          )}
          {!engineering&&!follow && <button onClick={() => setFollow(true)}>回到最新</button>}
        </div>
        <AttachmentList project={projectId} files={attachments} remove={busy?undefined:id=>setDraftFiles(previous=>({...previous,[projectId]:(previous[projectId]??[]).filter(file=>file.id!==id)}))}/>
        <form
          onDragOver={event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();}}
          onDrop={event=>{if(event.dataTransfer.files.length){event.preventDefault();void addFiles(Array.from(event.dataTransfer.files));}}}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input ref={picker} type="file" multiple hidden onChange={event=>{void addFiles(Array.from(event.currentTarget.files??[]));event.currentTarget.value='';}}/>
          <button type="button" className="attach-button" disabled={!project||busy||addingFiles||naming} onClick={()=>picker.current?.click()} title="也可粘贴图片或拖入文件">上传文件</button>
          <textarea
            ref={input}
            value={draft}
            rows={3}
            disabled={!owner || !project?.folder || naming||engineering&&busy}
            placeholder={owner ? `给 ${owner.name} 写下目标和验收要求` : '先招聘技术负责人'}
            onChange={(e) => write(e.target.value)}
            onPaste={event=>{
              const files=Array.from(event.clipboardData.files);
              if(files.length){event.preventDefault();void addFiles(files);}
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button
            className="primary"
            type="submit"
            disabled={!owner || busy || naming || addingFiles || !project?.folder || (!draft.trim()&&!attachments.length)}
          >
            {busy ? '处理中…' : executionMode==='full' ? '授权并执行' : executionMode==='read' ? '授权并分析' : engineering ? '交给负责人执行' : '交代'}
          </button>
        </form>
      </aside>
    </div>
  );
}
