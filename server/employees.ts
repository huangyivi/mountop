import type { SqlDatabase } from './db.js';
import { makeId } from './ids.js';
import { identity, profileGender, validLook } from './appearance.js';
import { roles } from './types.js';
import type { Candidate, Employee, Role, IdentitySettings } from './types.js';

interface EmployeeRow {
  id: string;
  name: string;
  persona: string;
  style: string;
  background: string;
  strengths: string;
  system_prompt: string;
  appearance_seed: number;
  appearance: string;
  gender: string;
  role: Role;
  agent_kind: 'chat';
  hired_at: string;
  fired_at: string | null;
  project_name: string | null;
  last_active_at: string | null;
}

export function listEmployees(db: SqlDatabase): Employee[] {
  const rows = db.all<EmployeeRow>(`
    SELECT e.*, (
      SELECT p.name FROM messages m
      JOIN projects p ON p.id = m.project_id
      WHERE m.employee_id = e.id
      ORDER BY m.created_at DESC LIMIT 1
    ) AS project_name,
    (
      SELECT m.created_at FROM messages m
      WHERE m.employee_id = e.id
      ORDER BY m.created_at DESC LIMIT 1
    ) AS last_active_at
    FROM employees e
    WHERE e.fired_at IS NULL
    ORDER BY e.hired_at ASC, e.rowid ASC
  `);
  return rows.map(toEmployee);
}

export function hireEmployee(db: SqlDatabase, candidate: Candidate, role: Role, now = new Date()): Employee {
  const hiredAt = now.toISOString();
  if (!roles.includes(role) || !validLook(candidate.appearance, role))
    throw new Error('候选人形象与岗位不符，请重新招聘');
  const active = listEmployees(db);
  if (role === 'owner' && active.some((employee) => employee.role === 'owner'))
    throw new Error('高峰已经有一位技术 owner');
  if (
    active.some(
      (e) =>
        e.name.toLowerCase() === candidate.name.trim().toLowerCase() ||
        identity(e.appearance) === identity(candidate.appearance),
    )
  ) {
    throw new Error('姓名或形象已被录用，请重新招聘');
  }
  const employee: Employee = {
    id: makeId('mt'),
    name: candidate.name.trim(),
    gender: profileGender(candidate.gender),
    persona: candidate.persona.trim(),
    style: candidate.style.trim(),
    background: candidate.background.trim(),
    strengths: candidate.strengths,
    systemPrompt: candidate.systemPrompt.trim(),
    appearanceSeed: candidate.appearanceSeed,
    appearance: candidate.appearance,
    role,
    agentKind: 'chat',
    hiredAt,
    firedAt: null,
    projectName: null,
    lastActiveAt: hiredAt,
  };
  db.run(
    `INSERT INTO employees (id, name, persona, style, background, strengths, system_prompt, appearance_seed, appearance, gender, role, agent_kind, hired_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'chat', ?)`,
    employee.id,
    employee.name,
    employee.persona,
    employee.style,
    employee.background,
    JSON.stringify(employee.strengths),
    employee.systemPrompt,
    employee.appearanceSeed,
    JSON.stringify(employee.appearance),
    employee.gender,
    employee.role,
    employee.hiredAt,
  );
  return employee;
}

export function editIdentity(db: SqlDatabase, id: string, settings: IdentitySettings): Employee {
  const team = listEmployees(db);
  const current = team.find((e) => e.id === id);
  if (!current) throw new Error('员工已离职');
  const { appearance } = settings;
  if (!validLook(appearance, current.role)) throw new Error('形象参数无效');
  if (team.some((e) => e.id !== id && identity(e.appearance) === identity(appearance)))
    throw new Error('已有相同形象，请换一种搭配');
  const gender = profileGender(settings.gender);
  db.run(
    'UPDATE employees SET gender=?,appearance=? WHERE id=? AND fired_at IS NULL',
    gender,
    JSON.stringify(appearance),
    id,
  );
  return { ...current, gender, appearance };
}

export function fireEmployee(db: SqlDatabase, id: string, now = new Date()): Employee | undefined {
  const existing = db.get<EmployeeRow>(
    `SELECT *, NULL AS project_name, NULL AS last_active_at FROM employees WHERE id = ? AND fired_at IS NULL`,
    id,
  );
  if (!existing) return undefined;
  const firedAt = now.toISOString();
  db.run(`UPDATE employees SET fired_at = ? WHERE id = ?`, firedAt, id);
  return toEmployee({ ...existing, fired_at: firedAt });
}

export function getEmployee(db: SqlDatabase, id: string): Employee | undefined {
  const row = db.get<EmployeeRow>(
    `SELECT *, NULL AS project_name, NULL AS last_active_at FROM employees WHERE id = ?`,
    id,
  );
  return row ? toEmployee(row) : undefined;
}

function parseStrengths(value: string | null): string[] {
  try {
    const parsed = JSON.parse(value || '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function toEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    name: row.name,
    gender: profileGender(row.gender),
    persona: row.persona,
    style: row.style,
    background: row.background ?? '',
    strengths: parseStrengths(row.strengths),
    systemPrompt: row.system_prompt,
    appearanceSeed: row.appearance_seed,
    appearance: JSON.parse(row.appearance),
    role: row.role ?? 'frontend',
    agentKind: row.agent_kind,
    hiredAt: row.hired_at,
    firedAt: row.fired_at,
    projectName: row.project_name,
    lastActiveAt: row.last_active_at ?? row.hired_at,
  };
}
