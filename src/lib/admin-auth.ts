import crypto from "crypto";
import { cookies } from "next/headers";
import { timingSafeSecretCompare } from "@/lib/kv";
import { ensureSchema, isTursoConfigured } from "@/lib/db";

export const ADMIN_COOKIE_NAME = "mandaos_admin";
const ADMIN_SESSION_HOURS = 8;

function getAdminSecret(): string {
  return process.env.ADMIN_SECRET || process.env.WARRANTY_SIGNING_SECRET || "";
}

export function isAdminSecretConfigured(): boolean {
  return Boolean(getAdminSecret());
}

export function verifyAdminPassword(provided: string): boolean {
  const secret = getAdminSecret();
  if (!secret || !provided) return false;
  return timingSafeSecretCompare(provided, secret);
}

function getAdminSigningKey(): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(getAdminSecret(), "utf8"),
      Buffer.alloc(0),
      Buffer.from("mandaos:admin-cookie:v1", "utf8"),
      32
    )
  );
}

function signAdminPayload(iatMs: number, expMs: number): string {
  const payload = `admin:${iatMs}:${expMs}`;
  const sig = crypto
    .createHmac("sha256", getAdminSigningKey())
    .update(payload)
    .digest("base64url");
  return `${iatMs}.${expMs}.${sig}`;
}

async function getAdminRevokedBefore(): Promise<number> {
  if (!isTursoConfigured()) return 0;
  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT value FROM app_settings WHERE key = 'admin_revoked_before' LIMIT 1",
      args: [],
    });
    if (res.rows.length === 0) return 0;
    return Number(res.rows[0].value) || 0;
  } catch {
    // Fail-closed: em caso de falha transitória no banco, não aceita cookies potencialmente revogados
    return Number.MAX_SAFE_INTEGER;
  }
}

export async function createAdminCookie(): Promise<void> {
  const iatMs = Date.now();
  const expMs = iatMs + ADMIN_SESSION_HOURS * 60 * 60 * 1000;
  const value = signAdminPayload(iatMs, expMs);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expMs),
  });
}

export async function clearAdminCookie(revokeGlobal = false): Promise<void> {
  if (revokeGlobal && isTursoConfigured()) {
    try {
      const db = await ensureSchema();
      const nowMs = Date.now();
      await db.execute({
        sql: `
          INSERT INTO app_settings (key, value, updated_at)
          VALUES ('admin_revoked_before', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        `,
        args: [String(nowMs), new Date(nowMs).toISOString()],
      });
    } catch {
      // ignore
    }
  }

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const secret = getAdminSecret();
  if (!secret) return false;

  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!raw) return false;

  const parts = raw.split(".");
  if (parts.length !== 3) return false;

  const iatMs = Number(parts[0]);
  const expMs = Number(parts[1]);
  if (
    !Number.isFinite(iatMs) ||
    !Number.isFinite(expMs) ||
    expMs <= Date.now()
  ) {
    return false;
  }

  const expected = signAdminPayload(iatMs, expMs);
  if (!timingSafeSecretCompare(raw, expected)) return false;

  const revokedBefore = await getAdminRevokedBefore();
  if (iatMs <= revokedBefore) return false;

  return true;
}
