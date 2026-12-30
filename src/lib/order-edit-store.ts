import { ensureSchema, getOrderPhotos, rowToOrder } from "@/lib/db";
import { encryptPii } from "@/lib/crypto";
import { buildCustomerIdentityKey } from "@/lib/customer-identity";
import { buildEditedOrder } from "@/lib/order-edit";
import { ServiceOrder, ShopProfile } from "@/types/os";

const MAX_WRITE_ATTEMPTS = 3;

export type OrderEditResult =
  | { outcome: "missing" }
  | { outcome: "conflict" }
  | {
      outcome: "saved";
      previous: ServiceOrder;
      updated: ServiceOrder;
      hasLegacyPhotos: boolean;
    };

async function readOrder(orderId: string, shopId: string) {
  const db = await ensureSchema();
  const res = await db.execute({
    sql: "SELECT * FROM service_orders WHERE id = ? AND shop_id = ? LIMIT 1",
    args: [orderId, shopId],
  });
  if (res.rows.length === 0) return null;

  const row = res.rows[0] as unknown as Record<string, unknown>;
  const base = rowToOrder(row);
  const photos = await getOrderPhotos(base.id, row.photos_json);
  const legacyJson = row.photos_json ? String(row.photos_json) : "[]";
  return {
    order: { ...base, photos: photos.length > 0 ? photos : undefined },
    hasLegacyPhotos: photos.length > 0 && legacyJson !== "[]",
  };
}

const UPDATE_ORDER_SQL = `
  UPDATE service_orders
  SET status = ?, customer_name = ?, customer_phone = ?,
      item_title = ?, item_details = ?, reported_issue = ?,
      technical_notes = ?, items_json = ?, discount = ?,
      warranty_days = ?, paid = ?, payment_method = ?,
      installments = ?, card_fee_percent = ?,
      assigned_to = ?, estimated_delivery = ?,
      warranty_seal_json = ?, photos_json = ?, updated_at = ?,
      delivered_at = ?,
      customer_id = CASE WHEN ? THEN NULL ELSE customer_id END
  WHERE id = ? AND shop_id = ? AND updated_at = ?
`;

function toColumnValues(order: ServiceOrder) {
  return [
    order.status,
    order.customerName,
    encryptPii(order.customerPhone),
    order.itemTitle,
    order.itemDetails ?? null,
    order.reportedIssue,
    order.technicalNotes ?? null,
    JSON.stringify(order.items),
    order.discount,
    order.warrantyDays,
    order.paid ? 1 : 0,
    order.paymentMethod ?? null,
    order.installments ?? null,
    order.cardFeePercent ?? null,
    order.assignedTo ?? null,
    order.estimatedDelivery ?? null,
    JSON.stringify(order.warrantySeal),
    "[]",
    order.updatedAt,
    order.deliveredAt ?? null,
  ];
}

function customerKeyChanged(before: ServiceOrder, after: ServiceOrder) {
  return (
    buildCustomerIdentityKey(before.customerName, before.customerPhone) !==
    buildCustomerIdentityKey(after.customerName, after.customerPhone)
  );
}

/** Grava só se ninguém gravou a OS depois da leitura. */
async function writeIfUnchanged(
  order: ServiceOrder,
  shopId: string,
  readUpdatedAt: string,
  unlinkCustomer: boolean
): Promise<boolean> {
  const db = await ensureSchema();
  const result = await db.execute({
    sql: UPDATE_ORDER_SQL,
    args: [
      ...toColumnValues(order),
      unlinkCustomer ? 1 : 0,
      order.id,
      shopId,
      readUpdatedAt,
    ],
  });
  return (result.rowsAffected ?? 0) > 0;
}

/** Se outra gravação entrar no meio, relê a OS e reaplica só os campos do corpo. */
export async function saveOrderEdit({
  orderId,
  body,
  shop,
}: {
  orderId: string;
  body: Record<string, unknown>;
  shop: ShopProfile & { id: string };
}): Promise<OrderEditResult> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const read = await readOrder(orderId, shop.id);
    if (!read) return { outcome: "missing" };

    const previous = read.order;
    const updated = buildEditedOrder({ current: previous, body, shop });
    const unlink = customerKeyChanged(previous, updated);
    updated.customerId = unlink ? undefined : previous.customerId;
    if (await writeIfUnchanged(updated, shop.id, previous.updatedAt, unlink)) {
      const { hasLegacyPhotos } = read;
      return { outcome: "saved", previous, updated, hasLegacyPhotos };
    }
  }
  return { outcome: "conflict" };
}
