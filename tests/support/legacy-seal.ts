import { createHmac } from "node:crypto";
import type { WarrantySeal } from "@/types/os";

export const TEST_SIGNING_SECRET = "segredo-somente-de-teste";

export interface SignedOrderFields {
  shareCode: string;
  number: number;
  customerName: string;
  itemTitle: string;
  items: { description: string; quantity: number; unitPrice: number }[];
  discount: number;
  warrantyDays: number;
}

/** Selo no formato anterior à tarefa 2 (conteúdo `v: 1`, sem `shopName`), montado à mão. */
export function signLegacySeal(
  order: SignedOrderFields,
  shop: { name: string; document: string },
  total: number,
  issuedAt: string,
  expiresAt: string,
): WarrantySeal {
  const payload = JSON.stringify({
    v: 1,
    code: order.shareCode,
    num: order.number,
    shop: shop.name,
    doc: shop.document,
    customer: order.customerName,
    item: order.itemTitle,
    items: order.items.map((item) => ({ d: item.description, q: item.quantity, p: item.unitPrice })),
    discount: order.discount,
    total,
    warrantyDays: order.warrantyDays,
    issuedAt,
    expiresAt,
  });
  const signature = createHmac("sha256", TEST_SIGNING_SECRET).update(payload).digest("hex");
  const upper = signature.slice(0, 12).toUpperCase();
  const authCode = `MND-${upper.slice(0, 4)}-${upper.slice(4, 8)}-${upper.slice(8, 12)}`;
  return { authCode, signature, issuedAt, expiresAt };
}
