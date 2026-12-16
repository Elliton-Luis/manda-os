import crypto from "crypto";
import { cookies } from "next/headers";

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
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signAdminPayload(expMs: number): string {
  const secret = getAdminSecret();
  const payload = `admin:${expMs}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${expMs}.${sig}`;
}

export async function createAdminCookie(): Promise<void> {
  const expMs = Date.now() + ADMIN_SESSION_HOURS * 60 * 60 * 1000;
  const value = signAdminPayload(expMs);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expMs),
  });
}

export async function clearAdminCookie(): Promise<void> {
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
  if (parts.length !== 2) return false;

  const expMs = Number(parts[0]);
  if (!Number.isFinite(expMs) || expMs <= Date.now()) return false;

  const expected = signAdminPayload(expMs);
  const a = Buffer.from(raw);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
