import { useState } from 'react';
import { roleLabel, roles, type Candidate, type Employee, type Role } from '../../../server/types';
import { humanError } from '../errors';
import { Icon, Portrait } from '../pixel/sprite';
import { IdentityEditor } from '../pixel/IdentityEditor';

export function Dossier({ person }: { person: Candidate }) {
  return (
    <>
      <div className="tags">
        {person.strengths.map((s, i) => (
          <span key={i}>{s}</span>
        ))}
      </div>
      <dl>
        <dt>性格</dt>
        <dd>{person.persona}</dd>
        <dt>工作风格</dt>
        <dd>{person.style}</dd>
      </dl>
      {person.background && (
        <details>
          <summary>工作履历</summary>
          <p>{person.background}</p>
        </details>
      )}
    </>
  );
}

export function HireBoard({
  hasOwner,
  onHired,
  onClose,
}: {
  hasOwner: boolean;
  onHired: (hired: Employee[]) => void;
  onClose: () => void;
}) {
  const [role, setRole] = useState<Role>(hasOwner ? 'frontend' : 'owner');
  const [people, setPeople] = useState<Candidate[]>([]);
  const [editing, setEditing] = useState<Candidate>();
  const [pending, setPending] = useState(''),
    [error, setError] = useState('');
  async function act(which: 'roll' | 'all' | Candidate) {
    if (pending) return;
    setPending(which === 'roll' ? '正在生成档案与形象…' : '正在办理入职…');
    setError('');
    try {
      if (which === 'roll') setPeople(await window.mounttop.roll(role));
      else
        onHired(
          which === 'all'
            ? await window.mounttop.hireAll(people, role)
            : [await window.mounttop.hire(which, role)],
        );
    } catch (e) {
      setError(humanError(e, '招聘失败，请重试'));
    } finally {
      setPending('');
    }
  }
  return (
    <div className="modal-back" onClick={onClose}>
      <section
        className="sheet hire"
        role="dialog"
        aria-label="招聘市场"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="bar">
          <Icon name="icon.hire" />
          <h2>招聘市场</h2>
          <span>{roleLabel[role]}</span>
          <button onClick={onClose}>关闭</button>
        </header>
        <div className="roles">
          {roles.map((r) => (
            <button
              key={r}
              disabled={!!pending || (r === 'owner' && hasOwner)}
              aria-pressed={r === role}
              onClick={() => {
                if (r !== role) {
                  setRole(r);
                  setPeople([]);
                  setError('');
                }
              }}
            >
              {roleLabel[r]}
            </button>
          ))}
          <button className="primary roll" disabled={!!pending} onClick={() => act('roll')}>
            {people.length ? '换三位' : '生成三位候选人'}
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!people.length ? (
          <div className="empty">
            <Icon name="icon.profile" />
            <h3>{pending || `招聘${roleLabel[role]}`}</h3>
            <p>
              {role === 'owner'
                ? '技术负责人只有一位。比较三份档案，选出你的工作对接人。'
                : '比较三位候选人的性格、专长与经历，可单独录用或让三人一起入职。'}
            </p>
          </div>
        ) : (
          <div className="cards">
            {people.map((person) => (
              <article key={person.name}>
                <header>
                  <Portrait look={person.appearance} pose="idle.south" />
                  <div>
                    <h3>{person.name}</h3>
                    <small>
                      {roleLabel[role]} · {person.gender}
                    </small>
                    <button
                      type="button"
                      className="edit-look"
                      disabled={!!pending}
                      onClick={() => setEditing(person)}
                    >
                      资料与形象
                    </button>
                  </div>
                </header>
                <Dossier person={person} />
                <button disabled={!!pending} onClick={() => act(person)}>
                  录用此人
                </button>
              </article>
            ))}
          </div>
        )}
        {!!people.length && (
          <footer>
            <span>{pending || '入职后保留当前形象'}</span>
            {role !== 'owner' && (
              <button className="primary" disabled={!!pending} onClick={() => act('all')}>
                三位都留下
              </button>
            )}
          </footer>
        )}
        {editing && (
          <IdentityEditor
            person={editing}
            role={role}
            onClose={() => setEditing(undefined)}
            onSave={(settings) => {
              setPeople((prev) => prev.map((c) => (c === editing ? { ...c, ...settings } : c)));
              setError('');
            }}
          />
        )}
      </section>
    </div>
  );
}
