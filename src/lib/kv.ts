import crypto from "crypto";
import { ServiceOrder, ShopProfile, WarrantySeal } from "@/types/os";
import { verifyWarrantySeal } from "@/lib/warranty";
import { isTursoConfigured } from "@/lib/db";

export interface StoredShareRecord {
  order: Omit<ServiceOrder, "ownerToken">;
  shop: Pick<
    ShopProfile,
    "name" | "phone" | "address" | "document" | "terms" | "logoUrl"
  >;
  ownerTokenHash: string;
  updatedAt: string;
}

export interface PublicShareRecord {
  order: Omit<ServiceOrder, "ownerToken">;
  shop: Pick<
    ShopProfile,
    "name" | "phone" | "address" | "document" | "terms" | "logoUrl"
  >;
  locked: false;
  verified: boolean;
  updatedAt: string;
}

export interface LockedShareRecord {
  locked: true;
  canUnlock: boolean;
  order: Pick<
    ServiceOrder,
    "number" | "status" | "warrantyDays" | "deliveredAt"
  > & {
    warrantySeal?: Pick<
      WarrantySeal,
      "authCode" | "issuedAt" | "shopName" | "shopDocument"
    >;
  };
  shop: Pick<ShopProfile, "name" | "phone" | "document" | "logoUrl">;
  verified: boolean;
  updatedAt: string;
}

const PHONE_PROOF_DIGITS = 4;

const memoryFallback = new Map<string, StoredShareRecord>();
const memoryRateLimit = new Map<string, { count: number; expiresAt: number }>();
const MAX_MEMORY_ENTRIES = 5000;
const REDIS_TIMEOUT_MS = 2000;

// Sem banco, o Redis é o único armazenamento. Com banco, é só um cache curto.
const STORE_KEY_PREFIX = "osfacil:v1:";
const STORE_TTL_SECONDS = 180 * 24 * 60 * 60;
const CACHE_KEY_PREFIX = "osfacil:v2:";
const CACHE_TTL_SECONDS = 60;

const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

export function generateSecureCode(length = 12): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export function generateOwnerToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function timingSafeSecretCompare(aStr: string, bStr: string): boolean {
  if (!aStr || !bStr) return false;
  const aHash = crypto.createHash("sha256").update(aStr).digest();
  const bHash = crypto.createHash("sha256").update(bStr).digest();
  return crypto.timingSafeEqual(aHash, bHash);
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
  const order = { ...record.order };
  delete order.customerId;
  return {
    order: {
      ...order,
      customerPhone: maskPhoneForPublic(record.order.customerPhone),
    },
    shop: record.shop,
    locked: false,
    verified,
    updatedAt: record.updatedAt,
  };
}

export function getPhoneLastDigits(phone: string): string | null {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length < PHONE_PROOF_DIGITS) return null;
  return digits.slice(-PHONE_PROOF_DIGITS);
}

export function toLockedRecord(record: StoredShareRecord): LockedShareRecord {
  const { order, shop } = record;
  const seal = order.warrantySeal;
  return {
    locked: true,
    canUnlock: getPhoneLastDigits(order.customerPhone) !== null,
    order: {
      number: order.number,
      status: order.status,
      warrantyDays: order.warrantyDays,
      deliveredAt: order.deliveredAt,
      warrantySeal: seal && {
        authCode: seal.authCode,
        issuedAt: seal.issuedAt,
        shopName: seal.shopName,
        shopDocument: seal.shopDocument,
      },
    },
    shop: {
      name: shop.name,
      phone: shop.phone,
      document: shop.document,
      logoUrl: shop.logoUrl,
    },
    verified: verifyWarrantySeal(order, shop),
    updatedAt: record.updatedAt,
  };
}

function getRestConfig(): { url: string; token: string; source: string } | null {
  if (
    process.env.UPSTASH_REDIS_REST_URL &&
    process.env.UPSTASH_REDIS_REST_TOKEN
  ) {
    return {
      url: process.env.UPSTASH_REDIS_REST_URL.replace(/\/$/, ""),
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
      source: "UPSTASH_REDIS_REST_URL",
    };
  }

  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    return {
      url: process.env.KV_REST_API_URL.replace(/\/$/, ""),
      token: process.env.KV_REST_API_TOKEN,
      source: "KV_REST_API_URL",
    };
  }

  const envKeys = Object.keys(process.env);
  for (const key of envKeys) {
    if (key.endsWith("_REST_API_URL") || key.endsWith("_REDIS_REST_URL")) {
      const tokenKey = key.replace(/_URL$/, "_TOKEN");
      const urlVal = process.env[key];
      const tokenVal = process.env[tokenKey];
      if (urlVal && tokenVal) {
        return {
          url: urlVal.replace(/\/$/, ""),
          token: tokenVal,
          source: key,
        };
      }
    }
  }

  return null;
}

function keyFor(code: string): string {
  const prefix = isTursoConfigured() ? CACHE_KEY_PREFIX : STORE_KEY_PREFIX;
  return `${prefix}${code.toLowerCase()}`;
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
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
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

export async function pingRedis(): Promise<{
  configured: boolean;
  source: string | null;
  pingOk: boolean;
  error?: string;
}> {
  const cfg = getRestConfig();
  if (!cfg) {
    return {
      configured: false,
      source: null,
      pingOk: false,
    };
  }

  try {
    const result = await runRedisCommand(["PING"]);
    return {
      configured: true,
      source: cfg.source,
      pingOk: result === "PONG",
    };
  } catch (err) {
    return {
      configured: true,
      source: cfg.source,
      pingOk: false,
      error: err instanceof Error ? err.message : "Erro desconhecido",
    };
  }
}

/**
 * Prioriza headers da borda confiável (Vercel / Cloudflare) para evitar spoofing de X-Forwarded-For.
 */
export function getClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for");
  if (vercelIp) return vercelIp.split(",")[0].trim() || "unknown";

  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();

  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

function rateLimitKey(bucket: string): string {
  return `osfacil:rl:${bucket}`;
}

function checkMemoryRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): boolean {
  const now = Date.now();
  if (memoryRateLimit.size >= MAX_MEMORY_ENTRIES) {
    for (const [k, v] of memoryRateLimit.entries()) {
      if (v.expiresAt <= now) memoryRateLimit.delete(k);
    }
    if (memoryRateLimit.size >= MAX_MEMORY_ENTRIES) {
      memoryRateLimit.clear();
    }
  }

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

export async function checkRateLimit(
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const cfg = getRestConfig();
  const key = rateLimitKey(bucket);

  if (!cfg) {
    return checkMemoryRateLimit(key, limit, windowSeconds);
  }

  try {
    // Executa INCR + EXPIRE atomicamente via Lua para evitar chaves presas sem TTL
    const lua =
      "local c = redis.call('INCR', KEYS[1]); if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return c";
    const count = Number(
      await runRedisCommand(["EVAL", lua, 1, key, windowSeconds])
    );
    return count <= limit;
  } catch {
    // Fallback para limitador em memória (nunca fail-open irrestrito)
    return checkMemoryRateLimit(key, limit, windowSeconds);
  }
}

export async function clearRateLimit(bucket: string): Promise<void> {
  const key = rateLimitKey(bucket);
  memoryRateLimit.delete(key);
  if (!getRestConfig()) return;
  // Falha ignorada: a contagem expira sozinha e não pode derrubar quem já acertou.
  await runRedisCommand(["DEL", key]).catch(() => {});
}

export async function saveSharedOrder(
  code: string,
  record: StoredShareRecord
): Promise<{ persistent: boolean }> {
  const safeRecord: StoredShareRecord = {
    ...record,
    order: {
      ...record.order,
      customerPhone: maskPhoneForPublic(record.order.customerPhone),
    },
  };

  const cfg = getRestConfig();
  if (!cfg) {
    if (isTursoConfigured()) return { persistent: false };
    if (memoryFallback.size >= MAX_MEMORY_ENTRIES) {
      memoryFallback.clear();
    }
    memoryFallback.set(keyFor(code), safeRecord);
    return { persistent: false };
  }

  await runRedisCommand([
    "SET",
    keyFor(code),
    JSON.stringify(safeRecord),
    "EX",
    isTursoConfigured() ? CACHE_TTL_SECONDS : STORE_TTL_SECONDS,
  ]);
  return { persistent: true };
}

export async function getSharedOrder(
  code: string
): Promise<StoredShareRecord | null> {
  const cfg = getRestConfig();
  if (!cfg) {
    if (isTursoConfigured()) return null;
    return memoryFallback.get(keyFor(code)) ?? null;
  }

  const raw = await runRedisCommand(["GET", keyFor(code)]).catch((error) => {
    // Com o banco, a falha do cache só leva a leitura para o banco.
    if (!isTursoConfigured()) throw error;
    return null;
  });
  if (!raw || typeof raw !== "string") return null;

  try {
    return JSON.parse(raw) as StoredShareRecord;
  } catch {
    return null;
  }
}

export async function deleteSharedOrder(code: string): Promise<void> {
  if (!code) return;
  const keys = [STORE_KEY_PREFIX, CACHE_KEY_PREFIX].map(
    (prefix) => `${prefix}${code.toLowerCase()}`
  );
  const cfg = getRestConfig();
  if (!cfg) {
    keys.forEach((key) => memoryFallback.delete(key));
    return;
  }

  try {
    await runRedisCommand(["DEL", ...keys]);
  } catch {
    // ignora erro de rede na limpeza
  }
}
