import { useLayoutEffect, useRef, useState } from 'react';
import { genders, type Candidate, type IdentitySettings, type Role } from '../../../server/types';
import { humanError } from '../errors';
import { Portrait, Turnaround } from './sprite';

const { wardrobe, ramps } = window.mounttop.art.cast;
const hairNames = ['反戴帽', '侧分', '马尾', '卷发', '短波波', '碎发', '短侧分', '高丸子', '斜刘海'];
const tops = [
  '山峰 T 恤',
  '负责人外套',
  '学院衫',
  '连帽衫',
  '条纹衫',
  '口袋衫',
  '翻领衬衫',
  '针织背心',
  '拉链衫',
];
const pants = ['运动裤', '直筒裤', '翻边牛仔', '工装裤', '西裤', '卡其裤', '束脚裤'];

export function IdentityEditor({
  person,
  role,
  onSave,
  onClose,
}: {
  person: Candidate;
  role: Role;
  onSave: (settings: IdentitySettings) => Promise<void> | void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [gender, setGender] = useState(person.gender);
  const [look, setLook] = useState(person.appearance);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const owner = role === 'owner';
  function options(
    field: 'detailId' | 'hairId' | 'topId' | 'pantsId',
    label: string,
    values: number[],
    names: string[],
  ) {
    return (
      <label>
        {label}
        <select
          name={field}
          value={look[field]}
          disabled={values.length === 1}
          onChange={(e) => setLook({ ...look, [field]: Number(e.target.value) })}
        >
          {values.map((id) => (
            <option key={id} value={id}>
              {names[id]}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function colors(field: 'skin' | 'hair' | 'fabric', label: string, values: number[]) {
    return (
      <fieldset>
        <legend>{label}</legend>
        <div className="samples">
          {values.map((id, index) => (
            <button
              type="button"
              key={id}
              data-field={field}
              data-id={id}
              aria-label={`${label} ${index + 1}`}
              aria-pressed={look[field] === id}
              style={{ backgroundColor: `#${ramps[field][id][1]}` }}
              onClick={() => setLook({ ...look, [field]: id })}
            />
          ))}
        </div>
      </fieldset>
    );
  }
  async function apply() {
    setSaving(true);
    try {
      await onSave({ gender, appearance: look });
      onClose();
    } catch (reason) {
      setError(humanError(reason, '无法保存形象'));
      setSaving(false);
    }
  }
  return (
    <dialog
      className="sheet identity"
      ref={ref}
      aria-label="资料与形象"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <header className="bar">
        <h2>资料与形象</h2>
        <span>{person.name}</span>
        <button disabled={saving} onClick={onClose}>
          取消
        </button>
      </header>
      <div className="editor">
        <aside>
          <Turnaround look={look} />
          <div>
            <Portrait look={look} />
            <b>{gender}</b>
          </div>
        </aside>
        <section>
          <div className="choices">
            <label>
              性别
              <select name="gender" value={gender} onChange={(e) => setGender(e.target.value)}>
                {[...new Set([...genders, person.gender])].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {options(
              'detailId',
              '五官与配饰',
              wardrobe.details.map((_, i) => i),
              wardrobe.details,
            )}
          </div>
          {colors('skin', '肤色', wardrobe.skinOrder)}
          <div className="choices outfits">
            {options('hairId', '发型', owner ? wardrobe.ownerHair : wardrobe.hairId, hairNames)}
            {options('topId', '上衣', owner ? [1] : wardrobe.topId, tops)}
            {options('pantsId', '裤装', wardrobe.pantsId, pants)}
          </div>
          {colors(
            'hair',
            '发色',
            ramps.hair.map((_, i) => i),
          )}
          {!owner && colors('fabric', '上衣配色', ramps.fabric.map((_, i) => i).slice(2))}
        </section>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <footer>
        <small>性别仅作档案资料，不限制形象搭配。</small>
        <button className="primary" disabled={saving} onClick={apply}>
          {saving ? '保存中…' : '保存设置'}
        </button>
      </footer>
    </dialog>
  );
}
