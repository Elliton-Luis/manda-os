import crypto from "crypto";
import { cookies } from "next/headers";
import { ensureSchema, isTursoConfigured, rowToShop } from "@/lib/db";
import { timingSafeSecretCompare } from "@/lib/kv";
import { ShopProfile } from "@/types/os";

export const ACCESS_COOKIE_NAME = "mandaos_access";
export const REFRESH_COOKIE_NAME = "mandaos_refresh";
export const PENDING_COOKIE_NAME = "mandaos_pending";
// Cookie legado mantido apenas para migração transparente de sessões já abertas
export const LEGACY_SESSION_COOKIE_NAME = "mandaos_session";

const ACCESS_TTL_SECONDS = 15 * 60; // 15 minutos
const REFRESH_DAYS = 90; // 90 dias deslizantes com rotação automática
const REFRESH_MAX_AGE_SECONDS = REFRESH_DAYS * 24 * 60 * 60;
const PENDING_TTL_SECONDS = 48 * 60 * 60; // 48 horas na sala de espera

export interface AuthenticatedContext {
  user: {
    id: string;
    email: string;
    isDemo: boolean;
    approvalStatus: string;
  };
  shop: ShopProfile & { id: string; planStatus: string };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function getAuthSigningSeed(): string {
  const seed =
    process.env.AUTH_SIGNING_SECRET ||
    process.env.WARRANTY_SIGNING_SECRET ||
    process.env.DATA_ENCRYPTION_KEY ||
    process.env.ADMIN_SECRET ||
    "";
  if (!seed) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Segredo de assinatura ausente em produção (configure AUTH_SIGNING_SECRET ou WARRANTY_SIGNING_SECRET)."
      );
    }
    return "mandaos-local-dev-auth-key";
  }
  return seed;
}

function getAccessSigningKey(): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(getAuthSigningSeed(), "utf8"),
      Buffer.alloc(0),
      Buffer.from("mandaos:access-token:v1", "utf8"),
      32
    )
  );
}

function signAccessToken(userId: string, sessionId: string, expMs: number): string {
  const payload = `acc.${userId}.${sessionId}.${expMs}`;
  const sig = crypto
    .createHmac("sha256", getAccessSigningKey())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAccessToken(
  raw: string
): { userId: string; sessionId: string; expMs: number } | null {
  const lastDot = raw.lastIndexOf(".");
  if (lastDot <= 0) return null;
  const payload = raw.slice(0, lastDot);
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "acc") return null;

  const userId = parts[1];
  const sessionId = parts[2];
  const expMs = Number(parts[3]);
  if (!userId || !sessionId || !Number.isFinite(expMs) || expMs <= Date.now()) {
    return null;
  }

  const expected = signAccessToken(userId, sessionId, expMs);
  if (!timingSafeSecretCompare(raw, expected)) return null;
  return { userId, sessionId, expMs };
}

function getPendingSigningKey(): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(getAuthSigningSeed(), "utf8"),
      Buffer.alloc(0),
      Buffer.from("mandaos:pending-user:v1", "utf8"),
      32
    )
  );
}

function signPendingToken(userId: string, expMs: number): string {
  const payload = `wait.${userId}.${expMs}`;
  const sig = crypto
    .createHmac("sha256", getPendingSigningKey())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export async function createPendingApprovalToken(userId: string): Promise<void> {
  const expMs = Date.now() + PENDING_TTL_SECONDS * 1000;
  const token = signPendingToken(userId, expMs);
  const cookieStore = await cookies();
  cookieStore.set(PENDING_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expMs),
    maxAge: PENDING_TTL_SECONDS,
  });
}

export async function getPendingApprovalPayload(): Promise<{
  userId: string;
  expMs: number;
} | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(PENDING_COOKIE_NAME)?.value;
  if (!raw) return null;

  const lastDot = raw.lastIndexOf(".");
  if (lastDot <= 0) return null;
  const payload = raw.slice(0, lastDot);
  const parts = payload.split(".");
  if (parts.length !== 3 || parts[0] !== "wait") return null;

  const userId = parts[1];
  const expMs = Number(parts[2]);
  if (!userId || !Number.isFinite(expMs) || expMs <= Date.now()) {
    return null;
  }

  const expected = signPendingToken(userId, expMs);
  if (!timingSafeSecretCompare(raw, expected)) return null;
  return { userId, expMs };
}

export async function clearPendingApprovalToken(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(PENDING_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function createSession(
  userId: string,
  meta?: { ip?: string; userAgent?: string }
): Promise<string> {
  const db = await ensureSchema();
  const sessionId = crypto.randomUUID();
  const rawRefresh = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawRefresh);
  const now = new Date();
  const nowIso = now.toISOString();
  const refreshExpires = new Date(
    now.getTime() + REFRESH_MAX_AGE_SECONDS * 1000
  );
  const accessExpMs = now.getTime() + ACCESS_TTL_SECONDS * 1000;
  const accessToken = signAccessToken(userId, sessionId, accessExpMs);

  await db.execute({
    sql: `
      INSERT INTO sessions (id, token_hash, user_id, ip, user_agent, last_used_at, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      sessionId,
      tokenHash,
      userId,
      meta?.ip ? meta.ip.slice(0, 64) : null,
      meta?.userAgent ? meta.userAgent.slice(0, 180) : null,
      nowIso,
      refreshExpires.toISOString(),
      nowIso,
    ],
  });

  const cookieStore = await cookies();
  cookieStore.set(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(accessExpMs),
    maxAge: ACCESS_TTL_SECONDS,
  });

  cookieStore.set(REFRESH_COOKIE_NAME, rawRefresh, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: refreshExpires,
    maxAge: REFRESH_MAX_AGE_SECONDS,
  });

  // Limpa cookie legado e desativa o token de espera ao logar com sucesso
  cookieStore.set(LEGACY_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  cookieStore.set(PENDING_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return rawRefresh;
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawRefresh =
    cookieStore.get(REFRESH_COOKIE_NAME)?.value ||
    cookieStore.get(LEGACY_SESSION_COOKIE_NAME)?.value;

  if (rawRefresh && isTursoConfigured()) {
    try {
      const db = await ensureSchema();
      await db.execute({
        sql: "DELETE FROM sessions WHERE token_hash = ?",
        args: [hashSessionToken(rawRefresh)],
      });
    } catch {
      // ignore cleanup errors
    }
  }

  for (const name of [
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    LEGACY_SESSION_COOKIE_NAME,
  ]) {
    cookieStore.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
  }
}

async function buildAuthContext(
  userId: string,
  userEmail: string,
  approvalStatus: string
): Promise<AuthenticatedContext | null> {
  const isDemo = userEmail.toLowerCase() === "demo@mandaos.com.br";
  if (!isDemo && approvalStatus !== "approved") {
    return null;
  }

  const db = await ensureSchema();
  const shopRes = await db.execute({
    sql: "SELECT * FROM shops WHERE user_id = ? LIMIT 1",
    args: [userId],
  });

  if (shopRes.rows.length === 0) return null;
  const rawShopRow = shopRes.rows[0] as unknown as Record<string, unknown>;
  const shop = rowToShop(rawShopRow);

  return {
    user: {
      id: userId,
      email: userEmail,
      isDemo,
      approvalStatus,
    },
    shop: {
      ...shop,
      planStatus: String(rawShopRow.plan_status || "trial"),
    },
  };
}

/**
 * Valida o Access Token (15 min). Quando expirado, usa o Refresh Token (90 dias)
 * para rotacionar o refresh e emitir um novo Access Token de forma transparente.
 */
export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  if (!isTursoConfigured()) return null;

  const cookieStore = await cookies();
  const rawAccess = cookieStore.get(ACCESS_COOKIE_NAME)?.value;

  try {
    const db = await ensureSchema();
    const nowIso = new Date().toISOString();

    // 1) Caminho rápido: Access Token válido (verifica se a sessão não foi revogada no /admin)
    if (rawAccess) {
      const verified = verifyAccessToken(rawAccess);
      if (verified) {
        const res = await db.execute({
          sql: `
            SELECT u.id AS user_id, u.email AS user_email, COALESCE(u.approval_status, 'approved') AS approval_status
            FROM sessions s
            INNER JOIN users u ON u.id = s.user_id
            WHERE s.id = ? AND s.user_id = ? AND s.expires_at > ?
            LIMIT 1
          `,
          args: [verified.sessionId, verified.userId, nowIso],
        });

        if (res.rows.length > 0) {
          const row = res.rows[0];
          return buildAuthContext(
            String(row.user_id),
            String(row.user_email),
            String(row.approval_status)
          );
        }
      }
    }

    // 2) Renovação automática via Refresh Token (com rotação de token)
    const rawRefresh =
      cookieStore.get(REFRESH_COOKIE_NAME)?.value ||
      cookieStore.get(LEGACY_SESSION_COOKIE_NAME)?.value;
    if (!rawRefresh) return null;

    const oldHash = hashSessionToken(rawRefresh);
    const sessionRes = await db.execute({
      sql: `
        SELECT s.id AS session_id, u.id AS user_id, u.email AS user_email,
               COALESCE(u.approval_status, 'approved') AS approval_status
        FROM sessions s
        INNER JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
        LIMIT 1
      `,
      args: [oldHash, nowIso],
    });

    if (sessionRes.rows.length === 0) return null;
    const row = sessionRes.rows[0];
    const userId = String(row.user_id);
    const userEmail = String(row.user_email);
    const approvalStatus = String(row.approval_status);
    const isDemo = userEmail.toLowerCase() === "demo@mandaos.com.br";

    if (!isDemo && approvalStatus !== "approved") {
      return null;
    }

    const sessionId = row.session_id
      ? String(row.session_id)
      : crypto.randomUUID();
    const newRawRefresh = crypto.randomBytes(32).toString("base64url");
    const newHash = hashSessionToken(newRawRefresh);
    const nextRefreshExpires = new Date(
      Date.now() + REFRESH_MAX_AGE_SECONDS * 1000
    );
    const nextAccessExpMs = Date.now() + ACCESS_TTL_SECONDS * 1000;
    const nextAccessToken = signAccessToken(userId, sessionId, nextAccessExpMs);

    // Rotaciona primeiro no banco de forma condicional e só grava cookies se esta requisição venceu a corrida
    try {
      const rotateRes = await db.execute({
        sql: `
          UPDATE sessions
          SET id = ?, token_hash = ?, last_used_at = ?, expires_at = ?
          WHERE token_hash = ?
        `,
        args: [
          sessionId,
          newHash,
          nowIso,
          nextRefreshExpires.toISOString(),
          oldHash,
        ],
      });

      if (rotateRes.rowsAffected > 0) {
        cookieStore.set(ACCESS_COOKIE_NAME, nextAccessToken, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          expires: new Date(nextAccessExpMs),
          maxAge: ACCESS_TTL_SECONDS,
        });
        cookieStore.set(REFRESH_COOKIE_NAME, newRawRefresh, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          expires: nextRefreshExpires,
          maxAge: REFRESH_MAX_AGE_SECONDS,
        });
        cookieStore.set(LEGACY_SESSION_COOKIE_NAME, "", {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 0,
        });
      }
    } catch {
      // Se executado em contexto read-only, o refresh ocorrerá na próxima chamada de API
    }

    return buildAuthContext(userId, userEmail, approvalStatus);
  } catch {
    return null;
  }
}
