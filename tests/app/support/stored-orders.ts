import type { InStatement } from "@libsql/client";
import { getDb } from "@/lib/db";
import type { OrderStatus, WarrantySeal } from "@/types/os";
import { signLegacySeal, type SignedOrderFields } from "./legacy-seal";

export const ISSUED_AT = "2026-10-01T12:00:00.000Z";
export const EXPIRES_AT = "2026-12-30T12:00:00.000Z";

export function buildSignedFields(shareCode: string): SignedOrderFields {
  return {
    shareCode,
    number: 1001,
    customerName: "Cliente",
    itemTitle: "Notebook",
    items: [{ description: "Troca", quantity: 2, unitPrice: 50 }],
    discount: 10,
    warrantyDays: 90,
  };
}

/** Selo antigo coerente com `buildSignedFields` (total 2 x 50 - 10 = 90). */
export function signStoredSeal(shareCode: string, shop: { name: string; document: string }): WarrantySeal {
  return signLegacySeal(buildSignedFields(shareCode), shop, 90, ISSUED_AT, EXPIRES_AT);
}

export function insertOrderStatement(order: {
  id: string;
  shopId: string;
  shareCode: string;
  status?: OrderStatus;
  createdAt?: string;
  seal?: WarrantySeal;
}): InStatement {
  const fields = buildSignedFields(order.shareCode);
  return {
    sql: `INSERT INTO service_orders (id, shop_id, share_code, number, status, customer_name,
      item_title, reported_issue, items_json, discount, warranty_days, warranty_seal_json,
      created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'Não liga', ?, ?, ?, ?, ?, ?)`,
    args: [
      order.id,
      order.shopId,
      order.shareCode,
      fields.number,
      order.status ?? "orcamento",
      fields.customerName,
      fields.itemTitle,
      JSON.stringify(fields.items.map((item, index) => ({ id: String(index), ...item }))),
      fields.discount,
      fields.warrantyDays,
      order.seal ? JSON.stringify(order.seal) : null,
      order.createdAt ?? ISSUED_AT,
      order.createdAt ?? ISSUED_AT,
    ],
  };
}

export async function insertStoredOrder(order: Parameters<typeof insertOrderStatement>[0]): Promise<void> {
  await getDb()!.execute(insertOrderStatement(order));
}
