import type { InStatement } from "@libsql/client";
import { ensureSchema } from "@/lib/db";
import {
  buildCustomerIdentityKey,
  CustomerContact,
  insertCustomerIfMissing,
  ORDER_HAS_NO_CUSTOMER,
  SqlCondition,
  toStoredContact,
} from "@/lib/customer-identity";
import { ServiceOrder } from "@/types/os";

interface OrderLink {
  shopId: string;
  order: ServiceOrder;
  contact: CustomerContact;
  key: string;
}

interface PreviousCustomer {
  id: string;
  key: string;
  name: string;
}

function contactOf(order: ServiceOrder): CustomerContact {
  return { name: order.customerName, phone: order.customerPhone };
}

function keyOf({ name, phone }: CustomerContact): string {
  return buildCustomerIdentityKey(name, phone);
}

/** A OS ainda é a versão gravada e segue sem cliente. */
function orderAwaitsLink({ shopId, order }: OrderLink): SqlCondition {
  return {
    sql: `EXISTS (SELECT 1 FROM service_orders
          WHERE id = ? AND shop_id = ? AND updated_at = ?
            AND ${ORDER_HAS_NO_CUSTOMER})`,
    args: [order.id, shopId, order.updatedAt],
  };
}

/**
 * O cadastro que só servia a esta OS acompanha o novo contato dela.
 * Nome corrigido pela loja só segue a troca de telefone, e fica como está.
 * Se o nome da OS também mudou, é outra pessoa: o cadastro corrigido não a segue.
 */
function moveCustomerToNewKey(
  link: OrderLink,
  previous: PreviousCustomer
): InStatement {
  const { name, phone, identityKey } = toStoredContact(link.contact);
  const awaits = orderAwaitsLink(link);
  const samePersonNewPhone =
    previous.name === name && identityKey.startsWith("phone:");
  return {
    sql: `UPDATE customers
          SET name = CASE WHEN name = ? THEN ? ELSE name END,
              phone = ?, identity_key = ?,
              updated_at = MAX(?, strftime(
                '%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'))
          WHERE shop_id = ? AND id = ? AND identity_key = ?
            AND (name = ? OR ?)
            AND NOT EXISTS (SELECT 1 FROM service_orders
                            WHERE shop_id = ? AND customer_id = ?)
            AND NOT EXISTS (SELECT 1 FROM customers AS other
                            WHERE other.shop_id = ? AND other.identity_key = ?)
            AND ${awaits.sql}`,
    args: [
      previous.name,
      name,
      phone,
      identityKey,
      new Date().toISOString(),
      link.shopId,
      previous.id,
      previous.key,
      previous.name,
      samePersonNewPhone ? 1 : 0,
      link.shopId,
      previous.id,
      link.shopId,
      identityKey,
      ...awaits.args,
    ],
  };
}

function linkOrderToKey({ shopId, order, key }: OrderLink): InStatement {
  return {
    sql: `UPDATE service_orders
          SET customer_id =
            (SELECT id FROM customers WHERE shop_id = ? AND identity_key = ?)
          WHERE id = ? AND shop_id = ? AND updated_at = ?
            AND ${ORDER_HAS_NO_CUSTOMER}`,
    args: [shopId, key, order.id, shopId, order.updatedAt],
  };
}

function deleteCustomerIfUnused(
  { shopId }: OrderLink,
  previous: PreviousCustomer
): InStatement {
  return {
    sql: `DELETE FROM customers
          WHERE shop_id = ? AND id = ? AND identity_key = ? AND name = ?
            AND COALESCE(notes, '') = ''
            AND NOT EXISTS (SELECT 1 FROM service_orders
                            WHERE shop_id = ? AND customer_id = ?)`,
    args: [
      shopId,
      previous.id,
      previous.key,
      previous.name,
      shopId,
      previous.id,
    ],
  };
}

function buildLinkStatements(
  link: OrderLink,
  previous: PreviousCustomer | null
): InStatement[] {
  const create = insertCustomerIfMissing(
    link.shopId,
    link.contact,
    orderAwaitsLink(link)
  );
  const attach = linkOrderToKey(link);
  if (!previous) return [create, attach];

  return [
    moveCustomerToNewKey(link, previous),
    create,
    attach,
    deleteCustomerIfUnused(link, previous),
  ];
}

/**
 * Liga a OS já gravada. Cada comando do lote traz a própria condição.
 * Devolve `undefined` se outra gravação da OS entrou no meio.
 */
export async function linkOrderCustomer(
  shopId: string,
  order: ServiceOrder,
  previous?: ServiceOrder
): Promise<string | undefined> {
  const db = await ensureSchema();
  const contact = contactOf(order);
  const link = { shopId, order, contact, key: keyOf(contact) };
  const before = previous?.customerId
    ? {
        id: previous.customerId,
        key: keyOf(contactOf(previous)),
        name: previous.customerName,
      }
    : null;
  const results = await db.batch(
    [
      ...buildLinkStatements(link, before),
      {
        sql: `SELECT customer_id FROM service_orders
              WHERE id = ? AND shop_id = ? AND updated_at = ?`,
        args: [order.id, shopId, order.updatedAt],
      },
    ],
    "write"
  );
  const linked = results[results.length - 1].rows[0]?.customer_id;
  return linked ? String(linked) : undefined;
}
