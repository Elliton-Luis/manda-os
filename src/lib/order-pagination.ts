import type { Client } from "@libsql/client";
import { ORDER_SUMMARY_COLUMNS, rowToOrder } from "@/lib/db";

const ORDERS_PAGE_SIZE = 500;

export interface OrderPosition {
  createdAt: string;
  id: string;
}

function encodeOrderCursor({ createdAt, id }: OrderPosition): string {
  return Buffer.from(JSON.stringify([createdAt, id])).toString("base64url");
}

export function decodeOrderCursor(cursor: string): OrderPosition | null {
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8")
    );
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [createdAt, id] = parsed;
    if (typeof createdAt !== "string" || typeof id !== "string") return null;
    return createdAt && id ? { createdAt, id } : null;
  } catch {
    return null;
  }
}

export async function listOrdersPage(
  db: Client,
  shopId: string,
  after: OrderPosition | null
) {
  const afterFilter = after
    ? "AND (created_at < ? OR (created_at = ? AND id < ?))"
    : "";
  const afterArgs = after ? [after.createdAt, after.createdAt, after.id] : [];

  // Uma linha além da página indica se há mais ordens.
  const res = await db.execute({
    sql: `
      SELECT ${ORDER_SUMMARY_COLUMNS}
      FROM service_orders
      WHERE shop_id = ? ${afterFilter}
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `,
    args: [shopId, ...afterArgs, ORDERS_PAGE_SIZE + 1],
  });

  const orders = res.rows
    .slice(0, ORDERS_PAGE_SIZE)
    .map((row) => rowToOrder(row as unknown as Record<string, unknown>));
  const nextCursor =
    res.rows.length > ORDERS_PAGE_SIZE
      ? encodeOrderCursor(orders[orders.length - 1])
      : null;
  return { orders, nextCursor };
}
