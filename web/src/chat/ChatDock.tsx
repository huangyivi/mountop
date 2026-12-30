import { useEffect, useRef, useState } from 'react';
import {
  isActive,
  attachmentLimits,
  type Activity,
  type Attachment,
  type ChatMessage,
  type Employee,
  type Project,
} from '../../../server/types';
import { humanError } from '../errors';
import { Icon, Portrait } from '../pixel/sprite';
import { ProjectConversation, type PendingTurn } from './ProjectConversation';
import { useExecution } from './Execution';
import type { ExecutionView } from '../../../electron/execution';
import { AttachmentList } from './RichContent';

interface Props {
  execution?:ExecutionView;
  employees: Employee[];
  projects: Project[];
  mode?: 'project' | 'brief' | 'activity';
  activity: Activity | null;
  onProjects: () => void;
  onClose: () => void;
}

export function ChatDock({ employees, projects, activity, execution, mode, onProjects, onClose }: Props) {
  const [submission,setSubmission]=useState<PendingTurn>();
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
  const [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  const [naming, setNaming] = useState(false),
    [creating, setCreating] = useState(false);
  const [name, setName] = useState(''),
    [folder, setFolder] = useState('');
  const input = useRef<HTMLTextAreaElement>(null),
    selector = useRef<HTMLSelectElement>(null);
  const project = projects.find((p) => p.id === projectId);
  const projectExecution = useExecution(projectId || undefined);
  const draft = drafts[projectId] ?? '';
  const attachments=draftFiles[projectId] ?? [];
  const busy = pending || isActive(activity)||!!execution?.active;
  function select(id: string) {
    setError('');
    setProjectId(id);
    setMessages([]);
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
    void window.mounttop.messages(projectId).then(rows=>{if(subscribed)setMessages(rows);},()=>{});
    return () => { subscribed = false; };
  },[projectId]);
  useEffect(() => {
    if (!mode) return;
    if (mode==='project'&&!projects.length)setNaming(true);
    if (mode==='brief')setNaming(false);
    if (mode==='brief'&&owner&&project)input.current?.focus();else selector.current?.focus();
  },[mode]);
  useEffect(()=>{
    if(execution?.active&&execution.activeProject&&projectId!==execution.activeProject)select(execution.activeProject);
  },[execution?.active,execution?.activeProject]);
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
    setError('');
    const previous=projectExecution?.projectId===project.id ? projectExecution.history[0]?.id : undefined;
    setSubmission({body:body||'请查看随附文件。',files:attachments,previous});
    write('');clearFiles();
    try {
      await window.mounttop.execute(project.id,body,ids);
    }catch(reason){
      const latest=await window.mounttop.execution(project.id).catch(()=>undefined);
      if(!latest?.id||latest.id===previous){
        write(body);
        setDraftFiles(value=>({...value,[project.id]:attachments}));
      }
      setError(humanError(reason,'项目任务执行失败'));
    } finally {setPending(false);setSubmission(undefined);}
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <aside className="dock sheet" role="dialog" aria-label="项目沟通" onClick={(e) => e.stopPropagation()}>
        <header className="bar">
          {owner && <Portrait look={owner.appearance} />}
          <div>
            <strong>{owner ? `与 ${owner.name} 对话` : '项目沟通'}</strong>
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
        {project ? <ProjectConversation key={project.id} project={project.id} employees={employees} history={messages} pending={submission} onError={setError}/> : <div className="thread"><div className="empty-thread">先创建或选择一个项目</div></div>}
        {error && <div className="work-note" role="status"><span className="error">{error}</span></div>}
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
            disabled={!owner || !project?.folder || naming||busy}
            placeholder={owner ? `想让 ${owner.name} 帮你做什么？` : '先招聘技术负责人'}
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
            {busy ? '处理中…' : '交给 Owner 执行'}
          </button>
        </form>
      </aside>
    </div>
  );
}
