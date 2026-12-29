import crypto from "crypto";
import { cookies } from "next/headers";
import { getAuthSigningSeed } from "@/lib/auth";
import { getPhoneLastDigits, timingSafeSecretCompare } from "@/lib/kv";
import { clearAttempts, countAttempt } from "@/lib/note-attempts";

const COOKIE_PREFIX = "mandaos_note_";
const COOKIE_PATH = "/api/os";
const ACCESS_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const KEY_LABEL = "mandaos:note-access:v1";

const SHORT_LIMIT = { attempts: 5, windowSeconds: 15 * 60 };
const DAILY_LIMIT = { attempts: 20, windowSeconds: 24 * 60 * 60 };

function shortBucket(code: string): string {
  return `note-access-short:${code.toLowerCase()}`;
}

function dailyBucket(code: string): string {
  return `note-access-daily:${code.toLowerCase()}`;
}

/** Conta uma tentativa e devolve a mensagem de bloqueio, se houver. */
export async function countUnlockAttempt(code: string): Promise<string | null> {
  const withinShort = await countAttempt(
    shortBucket(code),
    SHORT_LIMIT.attempts,
    SHORT_LIMIT.windowSeconds
  );
  if (!withinShort) return "Muitas tentativas. Aguarde 15 minutos.";
  const withinDaily = await countAttempt(
    dailyBucket(code),
    DAILY_LIMIT.attempts,
    DAILY_LIMIT.windowSeconds
  );
  return withinDaily ? null : "Muitas tentativas. Tente novamente amanhã.";
}

export async function resetShortUnlockLimit(code: string): Promise<void> {
  await clearAttempts(shortBucket(code));
}

export async function resetUnlockLimits(code: string): Promise<void> {
  await Promise.all([
    clearAttempts(shortBucket(code)),
    clearAttempts(dailyBucket(code)),
  ]);
}

function signNoteAccess(
  code: string,
  expiresAtMs: number,
  phoneLastDigits: string
): string {
  const key = Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(getAuthSigningSeed(), "utf8"),
      Buffer.alloc(0),
      Buffer.from(KEY_LABEL, "utf8"),
      32
    )
  );
  const signature = crypto
    .createHmac("sha256", key)
    .update(`${code.toLowerCase()}.${expiresAtMs}.${phoneLastDigits}`)
    .digest("base64url");
  return `${expiresAtMs}.${signature}`;
}

export async function grantNoteAccess(
  code: string,
  phoneLastDigits: string
): Promise<void> {
  const expiresAtMs = Date.now() + ACCESS_MAX_AGE_SECONDS * 1000;
  const cookieStore = await cookies();
  cookieStore.set(
    `${COOKIE_PREFIX}${code.toLowerCase()}`,
    signNoteAccess(code, expiresAtMs, phoneLastDigits),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: COOKIE_PATH,
      maxAge: ACCESS_MAX_AGE_SECONDS,
    }
  );
}

/** A prova só vale enquanto o final do telefone da OS for o mesmo. */
export async function hasNoteAccess(
  code: string,
  customerPhone: string
): Promise<boolean> {
  const phoneLastDigits = getPhoneLastDigits(customerPhone);
  if (!phoneLastDigits) return false;
  const cookieStore = await cookies();
  const proof = cookieStore.get(`${COOKIE_PREFIX}${code.toLowerCase()}`)?.value;
  if (!proof) return false;
  const expiresAtMs = Number(proof.split(".")[0]);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) return false;
  return timingSafeSecretCompare(
    proof,
    signNoteAccess(code, expiresAtMs, phoneLastDigits)
  );
}
