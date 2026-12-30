import type { SqlDatabase } from './db.js';
import type { Studio } from './types.js';

export function readStudio(db: SqlDatabase): Studio {
  const row = db.get<{ peak: number }>('SELECT peak FROM studio WHERE id = 1');
  return { peak: row?.peak ?? 0 };
}

export function climb(db: SqlDatabase, gain: number): Studio {
  const amount = Math.max(0, Math.round(gain));
  db.run('UPDATE studio SET peak = peak + ? WHERE id = 1', amount);
  return readStudio(db);
}

/** 干完一单活换算成攀登米数。短回复也有一点点，长回复有上限，避免灌字刷高度。 */
export function peakGainFor(reply: string): number {
  const length = reply.trim().length;
  return Math.min(48, Math.max(8, Math.round(length / 8)));
}
