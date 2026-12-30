export function humanError(reason: unknown, fallback: string): string {
  const raw = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
  const message = raw.replace(/^Error invoking remote method '[^']+':\s*/i, '').replace(/^Error:\s*/i, '').trim();
  return message || fallback;
}
