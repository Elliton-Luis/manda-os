import crypto from "crypto";
import { ServiceOrder, ShopProfile } from "@/types/os";
import { verifyWarrantySeal } from "@/lib/warranty";

export interface StoredShareRecord {
  order: Omit<ServiceOrder, "ownerToken">;
  shop: Pick<ShopProfile, "name" | "phone" | "address" | "document" | "terms">;
  ownerTokenHash: string;
  updatedAt: string;
}

export interface PublicShareRecord {
  order: Omit<ServiceOrder, "ownerToken">;
  shop: Pick<ShopProfile, "name" | "phone" | "address" | "document" | "terms">;
  verified: boolean;
  updatedAt: string;
}

const memoryFallback = new Map<string, StoredShareRecord>();
const memoryRateLimit = new Map<string, { count: number; expiresAt: number }>();

const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

export function generateSecureCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

export function generateOwnerToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function verifyOwnerToken(
  providedToken: string | undefined,
  expectedHash: string
): boolean {
  if (!providedToken || !expectedHash) return false;
  const providedHash = hashToken(providedToken);
  const a = Buffer.from(providedHash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function maskPhoneForPublic(phone?: string): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "";
  const last4 = digits.slice(-4);
  if (digits.length >= 10) {
    return `(${digits.slice(0, 2)}) •••••-${last4}`;
  }
  return `••••-${last4}`;
}

export function toPublicRecord(record: StoredShareRecord): PublicShareRecord {
  const verified = verifyWarrantySeal(record.order, record.shop);
  return {
    order: {
      ...record.order,
      customerPhone: maskPhoneForPublic(record.order.customerPhone),
    },
    shop: record.shop,
    verified,
    updatedAt: record.updatedAt,
  };
}

function getRestConfig() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";

  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

function keyFor(code: string): string {
  return `osfacil:v1:${code.toLowerCase()}`;
}

async function runRedisCommand(args: (string | number)[]) {
  const cfg = getRestConfig();
  if (!cfg) return null;

  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Redis REST error: ${res.status}`);
  }

  const data = (await res.json()) as { result?: unknown; error?: string };
  if (data.error) {
    throw new Error(data.error);
  }
  return data.result;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  return request.headers.get("x-real-ip") || "unknown";
}

export async function checkRateLimit(
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const cfg = getRestConfig();
  const key = `osfacil:rl:${bucket}`;

  if (!cfg) {
    const now = Date.now();
    const entry = memoryRateLimit.get(key);
    if (!entry || entry.expiresAt <= now) {
      memoryRateLimit.set(key, {
        count: 1,
        expiresAt: now + windowSeconds * 1000,
      });
      return true;
    }
    if (entry.count >= limit) return false;
    entry.count += 1;
    return true;
  }

  try {
    const count = Number(await runRedisCommand(["INCR", key]));
    if (count === 1) {
      await runRedisCommand(["EXPIRE", key, windowSeconds]);
    }
    return count <= limit;
  } catch {
    return true;
  }
}

export async function saveSharedOrder(
  code: string,
  record: StoredShareRecord
): Promise<{ persistent: boolean }> {
  const cfg = getRestConfig();
  if (!cfg) {
    memoryFallback.set(keyFor(code), record);
    return { persistent: false };
  }

  await runRedisCommand([
    "SET",
    keyFor(code),
    JSON.stringify(record),
    "EX",
    15552000,
  ]);
  return { persistent: true };
}

export async function getSharedOrder(
  code: string
): Promise<StoredShareRecord | null> {
  const cfg = getRestConfig();
  if (!cfg) {
    return memoryFallback.get(keyFor(code)) ?? null;
  }

  const raw = await runRedisCommand(["GET", keyFor(code)]);
  if (!raw || typeof raw !== "string") return null;

  try {
    return JSON.parse(raw) as StoredShareRecord;
  } catch {
    return null;
  }
}
