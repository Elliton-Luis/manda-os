import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { checkRateLimit, clearRateLimit } from "@/lib/kv";

async function countInDatabase(
  bucket: string,
  windowSeconds: number
): Promise<number> {
  const db = await ensureSchema();
  const now = Date.now();
  const [, counted] = await db.batch(
    [
      {
        sql: "DELETE FROM note_access_attempts WHERE expires_at <= ?",
        args: [now],
      },
      {
        sql: `
          INSERT INTO note_access_attempts (bucket, count, expires_at)
          VALUES (?, 1, ?)
          ON CONFLICT(bucket) DO UPDATE SET
            count = CASE WHEN expires_at <= ? THEN 1 ELSE count + 1 END,
            expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
          RETURNING count
        `,
        args: [bucket, now + windowSeconds * 1000, now, now],
      },
    ],
    "write"
  );
  return Number(counted.rows[0].count);
}

/** Com banco, a falha na contagem sobe: sem contar, ninguém compara os números. */
export async function countAttempt(
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  if (!isTursoConfigured()) {
    return checkRateLimit(bucket, limit, windowSeconds);
  }
  return (await countInDatabase(bucket, windowSeconds)) <= limit;
}

async function deleteFromDatabase(bucket: string): Promise<void> {
  const db = await ensureSchema();
  await db.execute({
    sql: "DELETE FROM note_access_attempts WHERE bucket = ?",
    args: [bucket],
  });
}

export async function clearAttempts(bucket: string): Promise<void> {
  if (!isTursoConfigured()) return clearRateLimit(bucket);
  // Falha ignorada: a contagem expira sozinha e não pode derrubar quem já acertou.
  await deleteFromDatabase(bucket).catch(() => {});
}
