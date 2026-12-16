import crypto from "crypto";
import { cookies } from "next/headers";
import { ensureSchema, isTursoConfigured, rowToShop } from "@/lib/db";
import { ShopProfile } from "@/types/os";

export const SESSION_COOKIE_NAME = "mandaos_session";
const SESSION_DAYS = 365;
const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;
// Renova automaticamente a sessão (sliding session) sempre que passarem 30 dias de uso
const SLIDING_RENEW_THRESHOLD_MS = (SESSION_DAYS - 30) * 24 * 60 * 60 * 1000;

export interface AuthenticatedContext {
  user: {
    id: string;
    email: string;
    isDemo: boolean;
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

export async function createSession(userId: string): Promise<string> {
  const db = await ensureSchema();
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await db.execute({
    sql: "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    args: [tokenHash, userId, expires.toISOString(), now.toISOString()],
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return rawToken;
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (rawToken && isTursoConfigured()) {
    try {
      const db = await ensureSchema();
      await db.execute({
        sql: "DELETE FROM sessions WHERE token_hash = ?",
        args: [hashSessionToken(rawToken)],
      });
    } catch {
      // ignore cleanup errors
    }
  }

  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  if (!isTursoConfigured()) return null;

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  try {
    const db = await ensureSchema();
    const tokenHash = hashSessionToken(rawToken);
    const nowIso = new Date().toISOString();

    const sessionRes = await db.execute({
      sql: `
        SELECT u.id as user_id, u.email as user_email, s.expires_at
        FROM sessions s
        INNER JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
        LIMIT 1
      `,
      args: [tokenHash, nowIso],
    });

    if (sessionRes.rows.length === 0) return null;
    const userRow = sessionRes.rows[0];
    const userId = String(userRow.user_id);
    const userEmail = String(userRow.user_email);
    const isDemo = userEmail.toLowerCase() === "demo@mandaos.com.br";

    // Sliding session: estende automaticamente por +365 dias para contas reais (usuário nunca precisa logar de novo)
    if (!isDemo && userRow.expires_at) {
      const expiresAtMs = new Date(String(userRow.expires_at)).getTime();
      if (
        Number.isFinite(expiresAtMs) &&
        expiresAtMs - Date.now() < SLIDING_RENEW_THRESHOLD_MS
      ) {
        const nextExpires = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
        try {
          await db.execute({
            sql: "UPDATE sessions SET expires_at = ? WHERE token_hash = ?",
            args: [nextExpires.toISOString(), tokenHash],
          });
          cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/",
            expires: nextExpires,
            maxAge: SESSION_MAX_AGE_SECONDS,
          });
        } catch {
          // Em Server Components read-only o cookie será renovado na próxima chamada de API (/api/auth/me)
        }
      }
    }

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
      },
      shop: {
        ...shop,
        planStatus: String(rawShopRow.plan_status || "trial"),
      },
    };
  } catch {
    return null;
  }
}
