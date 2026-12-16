import { ServiceOrder, ShopProfile } from "@/types/os";

export interface SharedOrderRecord {
  order: ServiceOrder;
  shop: Pick<ShopProfile, "name" | "phone" | "address" | "document" | "terms">;
  updatedAt: string;
}

const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

export function generateClientShareCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * CODE_ALPHABET.length);
    code += CODE_ALPHABET[idx];
  }
  return code;
}

export function buildShortShareUrl(origin: string, code: string): string {
  if (!origin) return "";
  return `${origin}/os/${code}`;
}

export async function publishSharedOrder(
  order: ServiceOrder,
  shop: ShopProfile
): Promise<{ code: string; persistent: boolean } | null> {
  try {
    const res = await fetch("/api/os", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: order.shareCode,
        order,
        shop,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as { code: string; persistent: boolean };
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

export async function approveSharedOrder(
  code: string
): Promise<SharedOrderRecord | null> {
  try {
    const res = await fetch(`/api/os/${encodeURIComponent(code)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    });
    if (!res.ok) return null;
    return (await res.json()) as SharedOrderRecord;
  } catch {
    return null;
  }
}
