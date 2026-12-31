import { useEffect, useMemo, useRef, useState } from 'react';
import {
  roleLabel,
  phaseFor,
  phaseLabels,
  isActive,
  type Activity,
  type Employee,
  type Project,
} from '../../server/types';
import { ChatDock } from './chat/ChatDock';
import {Execution,activityOf,useExecution} from './chat/Execution';
import { Dossier, HireBoard } from './hire/HireBoard';
import { OfficeMap } from './office/OfficeMap';
import { arrange, capacity, sortTeam } from './office/layout';
import { talkLine } from './office/lines';
import { ready } from './pixel/art';
import { Portrait, Icon, Turnaround } from './pixel/sprite';
import { IdentityEditor } from './pixel/IdentityEditor';
import { humanError } from './errors';
import { AgentSettings } from './AgentSettings';
import { DepartureDialog } from './office/DepartureDialog';
import { DepartureScene, type SceneSubject } from './office/DepartureScene';
import { departureBackdrop } from './office/canvas-office';
import { defaultDepartureStyle, type DepartureStyle } from './office/departure-timeline';
import type { Departure, DepartureKind, Offboarding } from '../../server/offboarding';

type Modal = 'hire' | 'brief' | 'team' | 'profile' | 'project' | 'activity' | 'agents' | 'departure';
export function App() {
  const [employees, setEmployees] = useState<Employee[]>([]),
    [projects, setProjects] = useState<Project[]>([]);
  const [peak, setPeak] = useState(0),
    [page, setPage] = useState(0);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [fresh, setFresh] = useState(new Set<string>());
  const [talker, setTalker] = useState<string>();
  const execution=useExecution();
  const engineering=activityOf(execution,employees.find(e=>e.role==='owner')?.id??'');
  const status=engineering??activity;
  const running = isActive(activity)||!!execution?.active;
  const [selected, setSelected] = useState<string>(),
    [modal, setModal] = useState<Modal>();
  const [editing, setEditing] = useState(false);
  const [line, setLine] = useState(''),
    [notice, setNotice] = useState(''),
    [failure, setFailure] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [departure,setDeparture]=useState<{employee:Employee;kind:DepartureKind}>();
  const [scene,setScene]=useState<SceneSubject>();
  const [archive,setArchive]=useState<ReturnType<Offboarding['archive']>>([]);
  const [showArchive,setShowArchive]=useState(false);
  const [departureStyle,setDepartureStyle]=useState<DepartureStyle>(()=>{
    try{return {...defaultDepartureStyle,...JSON.parse(localStorage.getItem('mt.departure')??'{}')};}catch{return defaultDepartureStyle;}
  });
  function changeDepartureStyle(style:DepartureStyle){localStorage.setItem('mt.departure',JSON.stringify(style));setDepartureStyle(style);}
  const team = useMemo(() => sortTeam(employees), [employees]);
  const [slots,setSlots]=useState<(string|null)[]>([]);
  const keepSeats=useRef(false);
  function fillSlots(previous:(string|null)[],staff:Employee[]){
    const next=previous.map(id=>staff.some(person=>person.id===id)?id:null);
    for(const person of sortTeam(staff))if(!next.includes(person.id)){
      const free=next.indexOf(null);
      if(free<0)next.push(person.id);else next[free]=person.id;
    }
    while(next.length&&next.at(-1)===null)next.pop();
    return next;
  }
  const pages = Math.max(1, Math.ceil(slots.length / capacity));
  const seats = useMemo(() => arrange(slots.map(id=>team.find(person=>person.id===id)), page), [slots,team,page]);
  const target = team.find((e) => e.id === selected);
  const targetPhase = target && phaseFor(status, target.id);
  const toast = useRef(0),
    bubble = useRef(0);
  const [quiet, setQuiet] = useState(() => localStorage.getItem('mt.mute') !== 'no');
  const audio = useRef<AudioContext | null>(null);
  function sound() {
    if (quiet || !window.AudioContext) return;
    const ctx = (audio.current ??= new AudioContext());
    if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
    const tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.type = 'triangle';
    tone.frequency.value = 520;
    gain.gain.value = 0.035;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.065);
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + 0.07);
  }
  function notify(text: string) {
    clearTimeout(toast.current);
    setNotice(text);
    toast.current = window.setTimeout(() => setNotice(''), 2600);
  }
  function close() {
    setModal(undefined);
    requestAnimationFrame(() =>
      document.querySelector<HTMLCanvasElement>('.world')?.focus({ preventScroll: true }),
    );
  }
  function locate(id: string) {
    const index = slots.indexOf(id);
    if (index < 0) return;
    setPage(Math.floor(index / capacity));
    setSelected(id);
    close();
  }
  function openProfile(id: string) {
    setSelected(id);
    setModal('profile');
  }
  function talk(id: string, shift: boolean) {
    const e = team.find((person) => person.id === id);
    if (!e) return;
    clearTimeout(bubble.current);
    setTalker(id);
    setLine(
      `${shift ? '高峰' : e.name}：${talkLine(shift ? 'pua' : e.role === 'owner' ? 'owner' : 'staff', Date.now())}`,
    );
    bubble.current = window.setTimeout(() => {
      setLine('');
      setTalker(undefined);
    }, 2900);
  }
  useEffect(() => {
    let live = true;
    const receive = (value: Activity) => {
      if (live) setActivity((prev) => (!prev || value.revision >= prev.revision ? value : prev));
    };
    const off = window.mounttop.onActivity(receive);
    Promise.all([
      window.mounttop.employees(),
      window.mounttop.projects(),
      window.mounttop.studio(),
      ready,
      window.mounttop.activity(),
    ])
      .then(([staff, items, studio, , snapshot]) => {
        if (live) {
          if (snapshot) receive(snapshot);
          setEmployees(staff);
          let previous:(string|null)[]=[];
          try{const saved=JSON.parse(localStorage.getItem('mt.office.slots')??'null');if(Array.isArray(saved)){keepSeats.current=true;previous=saved.filter(id=>id===null||typeof id==='string');}}catch{}
          setSlots(fillSlots(previous,staff));
          setProjects(items);
          setPeak(studio.peak);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (live) setFailure(humanError(e, '办公室加载失败'));
      });
    return () => {
      live = false;
      off();
      clearTimeout(toast.current);
      clearTimeout(bubble.current);
    };
  }, []);
  useEffect(()=>{if(loaded&&keepSeats.current)localStorage.setItem('mt.office.slots',JSON.stringify(slots));},[slots,loaded]);
  useEffect(()=>{if(page>=pages)setPage(pages-1);},[page,pages]);
  useEffect(() => {
    if (activity?.phase === 'request' || activity?.phase === 'error') {
      clearTimeout(toast.current);
      setNotice('');
    }
    if (activity?.phase !== 'replied') return;
    void window.mounttop.studio().then((s) => setPeak(s.peak));
    const timer = setTimeout(() => setActivity((prev) => (prev === activity ? null : prev)), 2600);
    return () => clearTimeout(timer);
  }, [activity]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && modal && modal!=='departure') close();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [modal]);
  useEffect(() => {
    if (!fresh.size) return;
    const timer = setTimeout(() => setFresh(new Set()), 1800);
    return () => clearTimeout(timer);
  }, [fresh]);
  function hired(rows: Employee[]) {
    const next = sortTeam([...employees, ...rows]);
    const id = rows.at(-1)!.id;
    setEmployees(next);
    const assigned=fillSlots(slots,next);
    setSlots(assigned);
    setPage(Math.floor(assigned.indexOf(id) / capacity));
    setSelected(id);
    setFresh(new Set(rows.map((x) => x.id)));
    close();
    notify(`欢迎入职 · ${rows.map((x) => x.name).join('、')}`);
  }
  function askDeparture(id:string,show:boolean){
    const employee=team.find(person=>person.id===id);
    if(!employee||scene)return;
    setDeparture({employee,kind:show?'EXECUTION':'NORMAL'});
    setModal('departure');
  }
  function departureDone(row:Departure){
    if(!departure||row.status!=='TERMINATED')return;
    const {employee}=departure;
    const crop=seats.find(seat=>seat.employee.id===employee.id)?.foot;
    if(row.kind==='EXECUTION'&&departureStyle.mode!=='none'){
      const office=departureBackdrop(seats,employee.id);
      setScene({employee,office,crop:crop??{x:office.width/2,y:office.height/2}});
      void window.mounttop.departureVisual(employee.id,'started').catch(()=>{});
    }else notify(`${employee.name} 已离开高峰`);
    setEmployees(staff=>staff.filter(person=>person.id!==employee.id));
    keepSeats.current=true;
    setSlots(previous=>fillSlots(previous,team.filter(person=>person.id!==employee.id)));
    setSelected(undefined);
    setDeparture(undefined);
    close();
  }
  function finishDeparture(){
    if(!scene)return;
    void window.mounttop.departureVisual(scene.employee.id,'completed').catch(()=>{});
    setScene(undefined);
    notify(`${scene.employee.name} 已离开高峰 · 工作记录已保留`);
    const nearby=seats.filter(seat=>!phaseFor(status,seat.employee.id));
    if(!nearby.length||!departureStyle.dialogue)return;
    const candidates=nearby.sort((a,b)=>Math.hypot(a.foot.x-scene.crop.x,a.foot.y-scene.crop.y)-Math.hypot(b.foot.x-scene.crop.x,b.foot.y-scene.crop.y)).slice(0,3);
    const speaker=candidates[Math.floor(Math.random()*candidates.length)]!.employee;
    const lines=speaker.role==='qa'?['今天还是早点把测试跑完吧。','至少验收记录还在。']:['有人知道代码推上去了吗？','看来这次排期得重新算了。'];
    clearTimeout(bubble.current);
    setTalker(speaker.id);setLine(`${speaker.name}：${lines[Math.floor(Math.random()*lines.length)]}`);
    bubble.current=window.setTimeout(()=>{setTalker(undefined);setLine('');},2300);
  }
  if (failure)
    return (
      <div className="empty">
        {failure}
        <button onClick={() => location.reload()}>重新加载</button>
      </div>
    );
  if (!loaded) return <div className="empty">正在打开高峰办公室…</div>;
  return (
    <main
      className="app"
      onClickCapture={(e) => {
        if ((e.target as Element).closest('button')) sound();
      }}
    >
      <div className={`workspace${scene?' during-departure':''}`} inert={!!modal || !!scene}>
        <OfficeMap
          seats={seats}
          selected={selected}
          activity={status}
          talker={talker}
          locked={!!modal || !!scene}
          newIds={fresh}
          line={line}
          select={setSelected}
          talk={talk}
          profile={openProfile}
          tasks={() => setModal('activity')}
          depart={askDeparture}
          hideDeparture={departureStyle.hidden}
          brief={() => setModal('brief')}
        />
        <header className="hud">
          <Icon name="mountain.light" />
          <b>
            Mountop <em>高峰</em>
          </b>
          <button className="team-link" onClick={() => setModal('team')}>
            <Icon name="icon.team" />
            在职 {team.length} 人
          </button>
          <button
            className="work-status"
            data-phase={status?.phase ?? 'idle'}
            title={status?.error ?? '打开项目沟通'}
            onClick={() => setModal('activity')}
          >
            <Icon name={`status.${engineering||status?.phase === 'request' ? 'stream' : (status?.phase ?? 'idle')}`} />
            {status
              ? `${
                  team
                     .find((e) => e.id === status.employeeId)
                    ?.name.split(' ')[0]
                    .slice(0, 12) ?? ''
                 } · ${phaseLabels[status.phase]}`
              : '空闲'}
          </button>
          {pages > 1 && (
            <div className="paging">
              <button
                disabled={!page}
                aria-label="上一层"
                onClick={() => {
                  setSelected(undefined);
                  setPage(page - 1);
                }}
              >
                ‹
              </button>
              {page + 1} / {pages} 层
              <button
                disabled={page + 1 === pages}
                aria-label="下一层"
                onClick={() => {
                  setSelected(undefined);
                  setPage(page + 1);
                }}
              >
                ›
              </button>
            </div>
          )}
          <span className="peak" title="攀登高度按回复长度累计，不代表项目验收">
            <Icon name="icon.height" />
            攀登 {peak} m
          </span>
          <button onClick={() => setModal('agents')} disabled={running} className="agent-settings-link">设置</button>
          <button
            className="sound"
            title={quiet ? '开启操作音' : '静音'}
            onClick={() => {
              localStorage.setItem('mt.mute', quiet ? 'no' : 'yes');
              setQuiet(!quiet);
            }}
          >
            <Icon name={quiet ? 'icon.mute' : 'icon.sound'} />
          </button>
        </header>
        <nav className="toolbar">
          <button onClick={() => setModal('hire')}>
            <Icon name="icon.hire" />
            招聘
          </button>
          <button onClick={() => setModal('project')}>
            <Icon name="icon.folder" />
            项目
          </button>
          <button className="primary" onClick={() => setModal('brief')}>
            <Icon name="icon.send" />
            交代任务
          </button>
        </nav>
      </div>
      {modal === 'hire' && (
        <HireBoard hasOwner={team.some((e) => e.role === 'owner')} onClose={close} onHired={hired} />
      )}
      {modal === 'agents' && <AgentSettings close={close} departureStyle={departureStyle} onDepartureStyle={changeDepartureStyle} />}
      <div hidden={modal !== 'brief' && modal !== 'project' && modal !== 'activity'}>
        <ChatDock
          employees={team}
          projects={projects}
          execution={execution}
          activity={activity}
          mode={modal === 'brief' || modal === 'project' || modal === 'activity' ? modal : undefined}
          onClose={close}
          onProjects={() => void window.mounttop.projects().then(setProjects)}
        />
      </div>
      {modal === 'team' && (
        <div className="modal-back" onClick={close}>
          <section className="sheet" role="dialog" aria-label="团队名册" onClick={(e) => e.stopPropagation()}>
            <header className="bar">
              <Icon name="icon.team" />
              <h2>团队名册</h2>
              <span>在职 {team.length} 人</span>
              <button onClick={close}>关闭</button>
            </header>
            <div className="roster">
              {team.map(person => (
                <button key={person.id} data-employee={person.id} onClick={() => openProfile(person.id)}>
                  <Portrait look={person.appearance} />
                  <span>
                    {person.name}
                    <small>
                      {roleLabel[person.role]} · {Math.floor(slots.indexOf(person.id) / capacity) + 1} 层{' '}
                      {phaseFor(status, person.id) && phaseLabels[phaseFor(status, person.id)!]}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            <details className="departure-archive" open={showArchive} onToggle={event=>{
              setShowArchive(event.currentTarget.open);
              if(event.currentTarget.open)void window.mounttop.departed().then(setArchive,()=>notify('离职档案读取失败'));
            }}><summary>离职档案</summary>{archive.length?archive.map(({employee,departure})=><details key={employee.id}>
              <summary><span className="departure-icon archive" aria-hidden="true"/> {employee.name} · 已离职</summary>
              <small>{roleLabel[employee.role]} · {employee.firedAt?.slice(0,10)} · {departure?.kind==='EXECUTION'?'特别退场':'解除雇佣'}</small>
              {departure?.reason&&<p>{departure.reason}</p>}<Dossier person={employee}/>
            </details>):<p>没有离职档案</p>}</details>
            {!team.length && (
              <div className="empty">
                <button onClick={() => setModal('hire')}>招聘第一位技术负责人</button>
              </div>
            )}
          </section>
        </div>
      )}
      {modal === 'profile' && target && (
        <div className="modal-back" onClick={close}>
          <article role="dialog" className="sheet profile" onClick={(e) => e.stopPropagation()}>
            <header className="bar">
              <Icon name="icon.profile" />
              <h2>员工档案</h2>
              <button onClick={close}>关闭</button>
            </header>
            <div className="bio">
              <header>
                <Turnaround look={target.appearance} />
                <div>
                  <h2>{target.name}</h2>
                  <small>
                    {roleLabel[target.role]} · {target.gender} ·{' '}
                    {targetPhase ? phaseLabels[targetPhase] : '空闲'}
                  </small>
                  <button className="edit-look" onClick={() => setEditing(true)}>
                    资料与形象
                  </button>
                </div>
              </header>
              <Dossier person={target} />
              {execution?.projectId&&<details><summary>执行记录 · {projects.find(p=>p.id===execution.projectId)?.name}</summary><Execution project={execution.projectId} employees={team} filter={target.id}/></details>}
              <details>
                <summary>工作说明</summary>
                <p>{target.systemPrompt}</p>
              </details>
              <details>
                <summary>离职管理</summary>
                <button onClick={()=>askDeparture(target.id,false)}>解除雇佣</button>
                {!departureStyle.hidden&&<button className="departure-choice" onClick={()=>askDeparture(target.id,true)}><span className="departure-icon" aria-hidden="true"/>处决</button>}
              </details>
            </div>
            <footer>
              <button onClick={() => setModal('team')}>团队名册</button>
              <button onClick={() => locate(target.id)}>定位工位</button>
              {target.role === 'owner' && (
                <button className="primary" onClick={() => setModal('brief')}>
                  交代需求
                </button>
              )}
            </footer>
            {editing && (
              <IdentityEditor
                person={target}
                role={target.role}
                onClose={() => setEditing(false)}
                onSave={async (settings) => {
                  const updated = await window.mounttop.editIdentity(target.id, settings);
                  setEmployees((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
                }}
              />
            )}
          </article>
        </div>
      )}
      {modal==='departure'&&departure&&<DepartureDialog {...departure} dialogue={departureStyle.dialogue} close={()=>{setDeparture(undefined);close();}} done={departureDone}/>}
      {scene&&<DepartureScene subject={scene} style={departureStyle} audio={quiet?undefined:audio.current??undefined} finish={finishDeparture}/>}
      {notice && !modal && !running && activity?.phase !== 'error' && (
        <p className="toast" role="status">
          {notice}
        </p>
      )}
    </main>
  );
}
