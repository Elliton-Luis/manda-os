import type { LockedShareRecord, PublicShareRecord } from "@/lib/kv";
import { ServiceOrder, ShopProfile, WarrantySeal } from "@/types/os";

export type SharedOrderRecord = PublicShareRecord | LockedShareRecord;

const OFFLINE_MESSAGE = "Sem conexão. Verifique a internet e tente novamente.";

export function buildShortShareUrl(origin: string, code: string): string {
  if (!origin) return "";
  return `${origin}/os/${code}`;
}

export function buildVerifyUrl(origin: string, code: string): string {
  if (!origin) return "";
  return `${origin}/verificar/${code}`;
}

export async function publishSharedOrder(
  order: ServiceOrder,
  shop: ShopProfile
): Promise<{
  code: string;
  ownerToken?: string;
  warrantySeal?: WarrantySeal;
  persistent: boolean;
} | null> {
  try {
    const res = await fetch("/api/os", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: order.shareCode,
        ownerToken: order.ownerToken,
        order,
        shop,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      code: string;
      ownerToken?: string;
      warrantySeal?: WarrantySeal;
      persistent: boolean;
    };
  } catch {
    return null;
  }
}

export async function fetchSharedOrder(
  code: string
): Promise<SharedOrderRecord | null> {
  try {
    const res = await fetch(`/api/os/${encodeURIComponent(code)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as SharedOrderRecord;
  } catch {
    return null;
  }
}

export class NoteRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function sendNoteRequest(
  path: string,
  method: "PATCH" | "POST",
  payload: unknown,
  defaultMessage: string
): Promise<SharedOrderRecord> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(OFFLINE_MESSAGE);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    throw new NoteRequestError(body?.error || defaultMessage, res.status);
  }
  return body as SharedOrderRecord;
}

export async function unlockSharedOrder(
  code: string,
  phoneLastDigits: string
): Promise<SharedOrderRecord> {
  return sendNoteRequest(
    `/api/os/${encodeURIComponent(code)}/access`,
    "POST",
    { phoneLastDigits },
    "Não foi possível abrir a nota."
  );
}

export async function approveSharedOrder(
  code: string,
  updatedAt: string
): Promise<SharedOrderRecord> {
  return sendNoteRequest(
    `/api/os/${encodeURIComponent(code)}`,
    "PATCH",
    { action: "approve", updatedAt },
    "Não foi possível aprovar o orçamento."
  );
}
