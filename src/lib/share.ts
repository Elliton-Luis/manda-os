import { ServiceOrder, ShopProfile } from "@/types/os";

export interface SharedOrderPayload {
  o: ServiceOrder;
  s: Pick<ShopProfile, "name" | "phone" | "address" | "document" | "terms">;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(base64Url: string): Uint8Array {
  const padded =
    base64Url.replace(/-/g, "+").replace(/_/g, "/") +
    "===".slice((base64Url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeSharePayload(
  order: ServiceOrder,
  shop: ShopProfile
): string {
  const payload: SharedOrderPayload = {
    o: order,
    s: {
      name: shop.name,
      phone: shop.phone,
      address: shop.address,
      document: shop.document,
      terms: shop.terms,
    },
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function decodeSharePayload(
  encoded?: string | null
): SharedOrderPayload | null {
  if (!encoded) return null;
  try {
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as SharedOrderPayload;
    if (!parsed?.o?.id || !parsed?.o?.customerName || !parsed?.s?.name) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildShareUrl(
  origin: string,
  order: ServiceOrder,
  shop: ShopProfile
): string {
  if (!origin) return "";
  const encoded = encodeSharePayload(order, shop);
  return `${origin}/os/${order.id}?d=${encoded}`;
}
