import type { CandidateProfile } from './types.js';

const maxSeed = 2147483647;

export function stripFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return (fenced?.[1] ?? trimmed).trim();
}

export function parseCandidates(text: string): CandidateProfile[] {
  const parsed = JSON.parse(stripFence(text)) as unknown;
  if (!Array.isArray(parsed) || parsed.length !== 3) throw new Error('候选人必须是 3 个');
  return parsed.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`第 ${index + 1} 个候选人不是对象`);
    const row = item as Record<string, unknown>;
    const name = requiredText(row.name, 'name');
    const persona = requiredText(row.persona, 'persona');
    const style = requiredText(row.style, 'style');
    const background = requiredText(row.background, 'background');
    const strengths = Array.isArray(row.strengths)
      ? row.strengths.map((item) => requiredText(item, 'strengths'))
      : [];
    if (strengths.length < 2) throw new Error('strengths 至少两项');
    const systemPrompt = requiredText(row.systemPrompt, 'systemPrompt');
    const seed = typeof row.appearanceSeed === 'number' ? row.appearanceSeed : NaN;
    if (!Number.isInteger(seed) || seed < 0 || seed > maxSeed) throw new Error('appearanceSeed 不合法');
    const gender = [row.gender, row.sex].find((v): v is string => typeof v === 'string' && !!v.trim());
    return { name, gender, persona, style, background, strengths, systemPrompt, appearanceSeed: seed };
  });
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} 不能为空`);
  return value.trim();
}
