import { ServiceOrder, ShopProfile } from "@/types/os";

export interface StoredShareRecord {
  order: ServiceOrder;
  shop: Pick<ShopProfile, "name" | "phone" | "address" | "document" | "terms">;
  updatedAt: string;
}

const memoryFallback = new Map<string, StoredShareRecord>();

function getRestConfig() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";

  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

export function isPersistentStorageConfigured(): boolean {
  return Boolean(getRestConfig());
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

export async function saveSharedOrder(
  code: string,
  record: StoredShareRecord
): Promise<{ persistent: boolean }> {
  const cfg = getRestConfig();
  if (!cfg) {
    memoryFallback.set(keyFor(code), record);
    return { persistent: false };
  }

  // Salva por 180 dias (15552000 segundos) — renova a cada atualização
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
