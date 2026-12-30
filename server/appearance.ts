import { cast } from '../web/public/art/r1/catalog.json';
import type { Appearance, Candidate, CandidateProfile, Role } from './types.js';
import type { SqlDatabase } from './db.js';

const { ramps, wardrobe } = cast;
type Parts = Pick<Appearance, 'hairId' | 'topId' | 'pantsId'>;
type Legacy = { version: 1; key: string; hair: number; skin: number; fabric: number };
export const combination = (v: Parts) => [v.hairId, v.topId, v.pantsId].join(':');
export const identity = (v: Appearance) => [combination(v), v.hair, v.skin, v.fabric, v.detailId].join(':');

// Only declared profile data is authoritative. Names, job titles and sprites never imply gender.
export function profileGender(...values: unknown[]): string {
  const value = values.find((v): v is string => typeof v === 'string' && !!v.trim())?.trim();
  if (!value) return '未注明';
  switch (value.toLowerCase()) {
    case 'f':
    case 'female':
    case 'woman':
    case '女性':
      return '女';
    case 'm':
    case 'male':
    case 'man':
    case '男性':
      return '男';
    case 'non-binary':
    case 'nonbinary':
    case '非二元性别':
      return '非二元';
    case 'unknown':
    case 'unspecified':
    case '未指定':
      return '未注明';
    default:
      return value;
  }
}

function choices(owner: boolean) {
  const heads = owner ? wardrobe.ownerHair : wardrobe.hairId;
  const tops = owner ? [1] : wardrobe.topId;
  return heads.flatMap((hairId) =>
    tops.flatMap((topId) => wardrobe.pantsId.map((pantsId) => ({ hairId, topId, pantsId }))),
  );
}
const agents = choices(false),
  leads = choices(true);

export function validLook(v: Appearance, role: Role): boolean {
  const owner = role === 'owner';
  return (
    v?.version === 3 &&
    Number.isInteger(v.detailId) &&
    !!wardrobe.details[v.detailId] &&
    (owner ? wardrobe.ownerHair : wardrobe.hairId).includes(v.hairId) &&
    (owner ? v.topId === 1 && v.fabric === 1 : wardrobe.topId.includes(v.topId) && v.fabric >= 2) &&
    wardrobe.pantsId.includes(v.pantsId) &&
    [v.hair, v.skin, v.fabric].every(Number.isInteger) &&
    !!ramps.hair[v.hair] &&
    !!ramps.skin[v.skin] &&
    !!ramps.fabric[v.fabric]
  );
}

// Local selection only. Occupancy affects the first draft, never an existing employee.
function allocate(seed: number, role: Role, occupied: Appearance[]): Appearance {
  if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) throw new Error('外观种子无效');
  const owner = role === 'owner',
    pool = owner ? leads : agents;
  const used = new Set(occupied.map(identity));
  const counts = new Map<string, number>();
  for (const look of occupied) counts.set(combination(look), (counts.get(combination(look)) ?? 0) + 1);
  let state = seed;
  const next = (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * limit) / 4294967296);
  };
  // Prefer unused three-piece sets, then distinct silhouettes within this batch.
  const recent = occupied.slice(-2);
  const ranked = pool
    .map((parts) => ({
      parts,
      rank:
        (counts.get(combination(parts)) ?? 0) * 100 +
        recent.reduce(
          (cost, other) =>
            cost +
            Number(parts.hairId === other.hairId) * 8 +
            Number(parts.topId === other.topId) * 3 +
            Number(parts.pantsId === other.pantsId),
          0,
        ),
      tie: next(65536),
    }))
    .sort((a, b) => a.rank - b.rank || a.tie - b.tie);
  for (const { parts } of ranked) {
    const similar = occupied.filter((v) => v.hairId === parts.hairId);
    const hairOrder = ramps.hair
      .map((_, i) => ({
        i,
        score: similar.filter((v) => v.hair === i).length * 4 + Number(recent.some((v) => v.hair === i)),
        tie: next(65536),
      }))
      .sort((a, b) => a.score - b.score || a.tie - b.tie);
    const variants = (count: number, start: number, field: 'skin' | 'detailId' | 'fabric') => {
      const first = next(count);
      const options = Array.from({ length: count }, (_, i) => start + ((first + i) % count));
      const repeated = (id: number) => Number(recent.some((other) => other[field] === id));
      return options.sort((a, b) => repeated(a) - repeated(b));
    };
    const tones = variants(ramps.skin.length, 0, 'skin');
    const details = variants(wardrobe.details.length, 0, 'detailId');
    const fabrics = owner ? [1] : variants(ramps.fabric.length - 2, 2, 'fabric');
    for (const { i: hair } of hairOrder) {
      for (const skin of tones)
        for (const detailId of details)
          for (const fabric of fabrics) {
            const item: Appearance = { version: 3, ...parts, hair, skin, detailId, fabric };
            if (!used.has(identity(item))) return item;
          }
    }
  }
  throw new Error('当前外观组合已用完，请扩展形象库');
}

export function styleCandidates(rows: CandidateProfile[], role: Role, staff: Candidate[]): Candidate[] {
  const occupied = staff.map((e) => e.appearance);
  const names = new Set(staff.map((e) => e.name.trim().toLowerCase()));
  return rows.map((row) => {
    const name = row.name.trim().toLowerCase();
    if (names.has(name)) throw new Error('候选人姓名重复，请换一批');
    names.add(name);
    const appearance = allocate(row.appearanceSeed, role, occupied);
    occupied.push(appearance);
    return { ...row, gender: profileGender(row.gender), appearance };
  });
}

// The old shoe colour was an implicit consequence of the top. Preserve it once on upgrade.
function fromLegacy(key: string, previous?: Legacy): Appearance {
  const hairId = Number(key[0]),
    topId = Number(key[1]);
  return {
    version: 3,
    detailId: wardrobe.legacyDetails[hairId],
    hairId,
    topId,
    pantsId: [2, 4, 6].includes(topId) ? 2 : 1,
    hair: previous?.hair ?? hairId,
    skin: previous?.skin ?? ramps.skinByHead[hairId],
    fabric: previous?.fabric ?? topId,
  };
}

export function migrateAppearances(db: SqlDatabase) {
  const hasSex = db.all<{ name: string }>('PRAGMA table_info(employees)').some((col) => col.name === 'sex');
  const records = db.all<{
    id: string;
    role: Role;
    appearance_seed: number;
    appearance: string | null;
    gender: string | null;
    sex: string | null;
  }>(
    `SELECT id,role,appearance_seed,appearance,gender,${hasSex ? 'sex' : 'NULL AS sex'} FROM employees ORDER BY appearance IS NULL, fired_at IS NOT NULL, id`,
  );
  const occupied: Appearance[] = [];
  for (const row of records) {
    type V2 = Omit<Appearance, 'version' | 'detailId'> & { version: 2 };
    const previous: ((Legacy | V2 | Appearance) & { gender?: string }) | null = row.appearance
      ? JSON.parse(row.appearance)
      : null;
    if (!row.gender?.trim()) {
      db.run('UPDATE employees SET gender=? WHERE id=?', profileGender(row.sex, previous?.gender), row.id);
    }
    if (previous?.version === 3) {
      occupied.push(previous);
      continue;
    }
    if (previous?.version === 2) {
      const { hairId, topId, pantsId, hair, skin, fabric } = previous;
      const value: Appearance = {
        version: 3,
        hairId,
        topId,
        pantsId,
        hair,
        skin,
        fabric,
        detailId: wardrobe.legacyDetails[hairId],
      };
      db.run('UPDATE employees SET appearance=? WHERE id=?', JSON.stringify(value), row.id);
      occupied.push(value);
      continue;
    }
    if (previous && previous.version !== 1) throw new Error('员工形象版本高于客户端，请升级后打开');
    const key = previous?.key ?? (cast.presetBySeed as Record<string, string>)[String(row.appearance_seed)];
    let value = key ? fromLegacy(key, previous ?? undefined) : undefined;
    if (
      !value ||
      !validLook(value, row.role) ||
      (!previous && occupied.some((v) => identity(v) === identity(value!)))
    ) {
      value = allocate(row.appearance_seed, row.role, occupied);
    }
    db.run('UPDATE employees SET appearance=? WHERE id=?', JSON.stringify(value), row.id);
    occupied.push(value);
  }
}
