/** A `updated_at` identifica a versão da OS: a nova nunca repete a anterior. */
export function nextUpdatedAt(previousIso: string): string {
  const previous = Date.parse(previousIso) || 0;
  return new Date(Math.max(Date.now(), previous + 1)).toISOString();
}
