export function pickChangedFields<Fields extends object>(
  original: Partial<Fields>,
  edited: Fields
): Partial<Fields> {
  const changes: Partial<Fields> = {};
  for (const key of Object.keys(edited) as (keyof Fields)[]) {
    if (JSON.stringify(original[key]) !== JSON.stringify(edited[key])) {
      changes[key] = edited[key];
    }
  }
  return changes;
}
