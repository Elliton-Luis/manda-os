import { ServiceOrder, ShopProfile, WarrantySeal } from "@/types/os";

export interface SharedOrderRecord {
  order: Omit<ServiceOrder, "ownerToken">;
  shop: Pick<
    ShopProfile,
    "name" | "phone" | "address" | "document" | "terms" | "logoUrl"
  >;
  verified?: boolean;
  updatedAt: string;
}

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
