import crypto from "crypto";
import { cookies } from "next/headers";
import { timingSafeSecretCompare } from "@/lib/kv";
import { ensureSchema, isTursoConfigured } from "@/lib/db";

export const ADMIN_COOKIE_NAME = "mandaos_admin";
export const ADMIN_PENDING_COOKIE_NAME = "mandaos_admin_pending";
export const ADMIN_OAUTH_COOKIE_NAME = "mandaos_admin_oauth";
export const ADMIN_GATE_COOKIE_NAME = "mandaos_admin_gate";

const ADMIN_SESSION_HOURS = 2;
const SHORT_CHALLENGE_MS = 5 * 60 * 1000; // 5 minutos para OAuth PKCE e etapa TOTP

function getAdminSecret(): string {
  return process.env.ADMIN_SECRET || process.env.WARRANTY_SIGNING_SECRET || "";
}

function getSigningSeed(): string {
  return (
    process.env.ADMIN_SECRET ||
    process.env.WARRANTY_SIGNING_SECRET ||
    process.env.GOOGLE_CLIENT_SECRET ||
    ""
  );
}

export function isAdminSecretConfigured(): boolean {
  return Boolean(getAdminSecret());
}

export function isGoogleAdminConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.ADMIN_EMAIL?.trim()
  );
}

export function isSecretFallbackAllowed(): boolean {
  if (!isGoogleAdminConfigured()) return isAdminSecretConfigured();
  return (
    process.env.ALLOW_ADMIN_SECRET_FALLBACK === "true" &&
    isAdminSecretConfigured()
  );
}

export function isAdminEntryGateConfigured(): boolean {
  return Boolean((process.env.ADMIN_ENTRY_TOKEN || "").trim());
}

export function verifyAdminEntryToken(provided?: string | null): boolean {
  const expected = (process.env.ADMIN_ENTRY_TOKEN || "").trim();
  if (!expected) return true;
  if (!provided) return false;
  return timingSafeSecretCompare(provided.trim(), expected);
}

export async function createAdminGateCookie(): Promise<void> {
  if (!getSigningSeed()) return;
  const expMs = Date.now() + SHORT_CHALLENGE_MS;
  const value = signToken("mandaos:admin-gate:v1", `gate.${expMs}`);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_GATE_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expMs),
  });
}

export async function hasValidAdminGateCookie(): Promise<boolean> {
  if (!getSigningSeed()) return false;
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_GATE_COOKIE_NAME)?.value;
  if (!raw) return false;
  const payload = verifySignedToken("mandaos:admin-gate:v1", raw);
  if (!payload) return false;
  const parts = payload.split(".");
  if (parts.length !== 2 || parts[0] !== "gate") return false;
  const expMs = Number(parts[1]);
  return Number.isFinite(expMs) && expMs > Date.now();
}

export async function verifyAdminEntryAccess(
  provided?: string | null
): Promise<boolean> {
  if (!isAdminEntryGateConfigured()) return true;
  if (verifyAdminEntryToken(provided)) return true;
  return hasValidAdminGateCookie();
}

export function isAllowedAdminEmail(email: string): boolean {
  const configured = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!configured || !email) return false;
  // Permite lista separada por vírgula caso queira mais de 1 e-mail, sem vazar tamanho
  const allowedList = configured
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  const candidate = email.trim().toLowerCase();
  return allowedList.some((allowed) =>
    timingSafeSecretCompare(candidate, allowed)
  );
}

export function verifyAdminPassword(provided: string): boolean {
  const secret = getAdminSecret();
  if (!secret || !provided) return false;
  return timingSafeSecretCompare(provided, secret);
}

function deriveKey(info: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(getSigningSeed(), "utf8"),
      Buffer.alloc(0),
      Buffer.from(info, "utf8"),
      32
    )
  );
}

function signToken(info: string, payload: string): string {
  const sig = crypto
    .createHmac("sha256", deriveKey(info))
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifySignedToken(info: string, raw: string): string | null {
  const lastDot = raw.lastIndexOf(".");
  if (lastDot <= 0) return null;
  const payload = raw.slice(0, lastDot);
  const expected = signToken(info, payload);
  if (!timingSafeSecretCompare(raw, expected)) return null;
  return payload;
}

function signAdminPayload(iatMs: number, expMs: number): string {
  return signToken("mandaos:admin-cookie:v2", `admin.${iatMs}.${expMs}`);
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
  cookieStore.set(ADMIN_PENDING_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  cookieStore.set(ADMIN_GATE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function isAdminAuthenticated(): Promise<boolean> {
  if (!getSigningSeed()) return false;

  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!raw) return false;

  const payload = verifySignedToken("mandaos:admin-cookie:v2", raw);
  if (!payload) return false;

  const parts = payload.split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;

  const iatMs = Number(parts[1]);
  const expMs = Number(parts[2]);
  if (
    !Number.isFinite(iatMs) ||
    !Number.isFinite(expMs) ||
    expMs <= Date.now()
  ) {
    return false;
  }

  const revokedBefore = await getAdminRevokedBefore();
  if (iatMs <= revokedBefore) return false;

  return true;
}

/**
 * Cookie temporário (5 min) emitido após o 1º fator (Google ou chave) quando TOTP 2FA está ativo.
 */
export async function createAdminPendingCookie(subject: string): Promise<void> {
  const expMs = Date.now() + SHORT_CHALLENGE_MS;
  const safeSub = Buffer.from(subject.slice(0, 120), "utf8").toString(
    "base64url"
  );
  const value = signToken(
    "mandaos:admin-pending:v1",
    `pending.${safeSub}.${expMs}`
  );
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_PENDING_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expMs),
  });
}

export async function getValidAdminPendingSubject(): Promise<string | null> {
  if (!getSigningSeed()) return null;
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_PENDING_COOKIE_NAME)?.value;
  if (!raw) return null;

  const payload = verifySignedToken("mandaos:admin-pending:v1", raw);
  if (!payload) return null;

  const parts = payload.split(".");
  if (parts.length !== 3 || parts[0] !== "pending") return null;

  const expMs = Number(parts[2]);
  if (!Number.isFinite(expMs) || expMs <= Date.now()) return null;

  try {
    return Buffer.from(parts[1], "base64url").toString("utf8");
  } catch {
    return null;
  }
}

export async function clearAdminPendingCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_PENDING_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  cookieStore.set(ADMIN_GATE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Cookie temporário (5 min, uso único) com state + codeVerifier PKCE para o Google OAuth.
 */
export async function setAdminOAuthCookie(
  state: string,
  codeVerifier: string
): Promise<void> {
  const expMs = Date.now() + SHORT_CHALLENGE_MS;
  const value = signToken(
    "mandaos:admin-oauth:v1",
    `oauth.${state}.${codeVerifier}.${expMs}`
  );
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_OAUTH_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expMs),
  });
}

export async function consumeAdminOAuthCookie(): Promise<{
  state: string;
  codeVerifier: string;
} | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_OAUTH_COOKIE_NAME)?.value;

  // Sempre invalida imediatamente (uso único)
  cookieStore.set(ADMIN_OAUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  if (!raw || !getSigningSeed()) return null;

  const payload = verifySignedToken("mandaos:admin-oauth:v1", raw);
  if (!payload) return null;

  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "oauth") return null;

  const expMs = Number(parts[3]);
  if (!Number.isFinite(expMs) || expMs <= Date.now()) return null;

  return { state: parts[1], codeVerifier: parts[2] };
}
