import type { Client, InStatement } from "@libsql/client";
import { ORDER_SUMMARY_COLUMNS, rowToOrder } from "@/lib/db";
import { verifyWarrantySeal } from "@/lib/warranty";
import { ShopProfile } from "@/types/os";

/** Guarda nos selos antigos os dados da loja que os assinaram, antes da troca. */
export async function buildSealSignerStatements(
  db: Client,
  shopId: string,
  previousShop: Pick<ShopProfile, "name" | "document">
): Promise<InStatement[]> {
  const res = await db.execute({
    sql: `SELECT ${ORDER_SUMMARY_COLUMNS} FROM service_orders WHERE shop_id = ?`,
    args: [shopId],
  });

  return res.rows
    .map((row) => rowToOrder(row as unknown as Record<string, unknown>))
    .filter(
      (order) =>
        order.warrantySeal?.shopName === undefined &&
        verifyWarrantySeal(order, previousShop)
    )
    .map((order) => ({
      sql: `
        UPDATE service_orders
        SET warranty_seal_json = json_set(warranty_seal_json, '$.shopName', ?, '$.shopDocument', ?)
        WHERE id = ? AND shop_id = ?
          AND json_extract(warranty_seal_json, '$.shopName') IS NULL
      `,
      args: [previousShop.name, previousShop.document || "", order.id, shopId],
    }));
}
