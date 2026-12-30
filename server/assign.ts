import type { Employee } from './types.js';

export interface Assignment {
  employeeId: string;
  task: string;
}

// Only the final JSON block is private. Markdown links and [labels] in prose are allowed.
export function ownerProse(text: string): string {
  return text
    .split(/(?:^|\n)\s*(?:```(?:json)?\s*)?\[\s*(?=[{\]]|$)/i)[0]
    .replace(/\n\s*`{1,3}(?:j(?:s(?:o(?:n)?)?)?)?\s*$/i, '')
    .trimEnd();
}

export function parseAssignments(
  reply: string,
  staff: Employee[],
): { spoken: string; assignments: Assignment[] } {
  const match = reply.match(/(?:^|\n)\s*(?:```(?:json)?\s*)?(\[\s*(?=[{\]])[\s\S]*?\])\s*(?:```)?\s*$/i);
  if (!match && (/"employeeId"\s*:/.test(reply) || /\n\s*\[\s*\{/.test(reply)))
    throw new Error('派工清单不完整，请重新交代');
  if (!match) return { spoken: reply.trim(), assignments: [] };
  const spoken = reply.slice(0, match.index).trim();
  try {
    const parsed = JSON.parse(match[1]) as unknown;
    if (!Array.isArray(parsed)) return { spoken: reply.trim(), assignments: [] };
    const allowed = new Set(staff.map((employee) => employee.id));
    const assignments = parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      const employeeId = typeof row.employeeId === 'string' ? row.employeeId : '';
      const task = typeof row.task === 'string' ? row.task.trim() : '';
      if (!allowed.has(employeeId) || !task) return [];
      return [{ employeeId, task }];
    });
    if (assignments.length !== parsed.length) throw new Error('指派对象或内容无效');
    return { spoken: spoken || '我来安排。', assignments };
  } catch {
    throw new Error('派工清单格式或员工信息无效，请重新交代');
  }
}
