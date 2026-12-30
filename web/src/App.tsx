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

type Modal = 'hire' | 'brief' | 'team' | 'profile' | 'project' | 'activity' | 'agents';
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
  const [loaded, setLoaded] = useState(false),
    [shot, setShot] = useState('');
  const team = useMemo(() => sortTeam(employees), [employees]);
  const pages = Math.max(1, Math.ceil(team.length / capacity));
  const seats = useMemo(() => arrange(team, page), [team, page]);
  const target = team.find((e) => e.id === selected);
  const targetPhase = target && phaseFor(status, target.id);
  const toast = useRef(0),
    bubble = useRef(0);
  const [quiet, setQuiet] = useState(() => localStorage.getItem('mt.mute') !== 'no');
  const audio = useRef<AudioContext | null>(null);
  function sound() {
    if (quiet || !window.AudioContext) return;
    const ctx = (audio.current ??= new AudioContext());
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
    const index = team.findIndex((e) => e.id === id);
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
      if (e.key === 'Escape' && !e.isComposing && modal) close();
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
    setPage(Math.floor(next.findIndex((e) => e.id === id) / capacity));
    setSelected(id);
    setFresh(new Set(rows.map((x) => x.id)));
    close();
    notify(`欢迎入职 · ${rows.map((x) => x.name).join('、')}`);
  }
  async function fire(employee: Employee) {
    if (shot || running) return;
    close();
    setShot(employee.name);
    try {
      await new Promise((resolve) =>
        setTimeout(resolve, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 900),
      );
      await window.mounttop.fire(employee.id);
      setEmployees((staff) => staff.filter((e) => e.id !== employee.id));
      setSelected(undefined);
      setPage(Math.min(page, Math.max(0, Math.ceil((team.length - 1) / capacity) - 1)));
      notify(`${employee.name} 已离开高峰`);
    } catch (e) {
      notify(humanError(e, '离职未完成'));
    } finally {
      setShot('');
    }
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
      <div className="workspace" inert={!!modal || !!shot}>
        <OfficeMap
          seats={seats}
          selected={selected}
          activity={status}
          talker={talker}
          locked={!!modal || !!shot}
          newIds={fresh}
          line={line}
          select={setSelected}
          talk={talk}
          profile={openProfile}
          brief={() => setModal('brief')}
        />
        <header className="hud">
          <Icon name="mountain.light" />
          <b>
            mountop <em>高峰</em>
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
      {modal === 'agents' && <AgentSettings close={close} />}
      <div hidden={modal !== 'brief' && modal !== 'project' && modal !== 'activity'}>
        <ChatDock
          employees={team}
          projects={projects}
          execution={execution}
          activity={activity}
          mode={modal === 'brief' || modal === 'project' || modal === 'activity' ? modal : undefined}
          onClose={close}
          onProjects={() => void window.mounttop.projects().then(setProjects)}
          onClimbed={(gain, total) => {
            setPeak(total);
            notify(`文字回复已完成 · 攀登 +${gain} m`);
          }}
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
              {team.map((person, i) => (
                <button key={person.id} data-employee={person.id} onClick={() => openProfile(person.id)}>
                  <Portrait look={person.appearance} />
                  <span>
                    {person.name}
                    <small>
                      {roleLabel[person.role]} · {Math.floor(i / capacity) + 1} 层{' '}
                      {phaseFor(status, person.id) && phaseLabels[phaseFor(status, person.id)!]}
                    </small>
                  </span>
                </button>
              ))}
            </div>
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
                <p>离职后保留历史，不能复职。{running ? '请等待当前请求结束。' : ''}</p>
                <button className="danger" disabled={running} onClick={() => fire(target)}>
                  开枪并解除雇佣 · {target.name}
                </button>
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
      {shot && <div className="cutscene">法人请你离开高峰 · {shot}</div>}
      {notice && !modal && !running && activity?.phase !== 'error' && (
        <p className="toast" role="status">
          {notice}
        </p>
      )}
    </main>
  );
}
