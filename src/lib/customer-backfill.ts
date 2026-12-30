import crypto from "crypto";
import type { InStatement } from "@libsql/client";
import { ensureSchema } from "@/lib/db";
import { decryptPii } from "@/lib/crypto";
import {
  buildCustomerIdentityKey,
  ORDER_HAS_NO_CUSTOMER,
  toStoredContact,
} from "@/lib/customer-identity";

const MAX_ORDERS_PER_CALL = 1000;

// O `+` tira o índice da loja: a busca vai pela chave primária, uma por OS da lista.
const PENDING_ORDER_MATCHES = `
  service_orders.id = json_extract(pending.value, '$[0]')
  AND service_orders.updated_at = json_extract(pending.value, '$[1]')
  AND +service_orders.shop_id = ?
  AND ${ORDER_HAS_NO_CUSTOMER}
`;

interface PendingOrder {
  orderId: string;
  updatedAt: string;
  customer: ReturnType<typeof toStoredContact> & { id: string };
}

/** As linhas chegam da mais nova para a mais antiga: a primeira dá o contato. */
function toPendingOrders(rows: Record<string, unknown>[]): unknown[][] {
  const customers = new Map<string, PendingOrder["customer"]>();
  return rows.map((row) => {
    const contact = {
      name: String(row.customer_name),
      phone: decryptPii(String(row.customer_phone || "")),
    };
    const key = buildCustomerIdentityKey(contact.name, contact.phone);
    const customer = customers.get(key) ?? {
      id: crypto.randomUUID(),
      ...toStoredContact(contact),
    };
    customers.set(key, customer);
    const { id, name, phone, identityKey } = customer;
    return [row.id, row.updated_at, identityKey, id, name, phone];
  });
}

// Uma linha por OS: a primeira de cada chave cria o cliente, as outras não fazem nada.
function createMissingCustomers(shopId: string, pending: string): InStatement {
  const nowIso = new Date().toISOString();
  return {
    sql: `INSERT INTO customers (
            id, shop_id, name, phone, identity_key, created_at, updated_at
          )
          SELECT json_extract(pending.value, '$[3]'), ?,
                 json_extract(pending.value, '$[4]'),
                 json_extract(pending.value, '$[5]'),
                 json_extract(pending.value, '$[2]'), ?, ?
          FROM json_each(?) AS pending
          CROSS JOIN service_orders
          WHERE ${PENDING_ORDER_MATCHES}
          ON CONFLICT(shop_id, identity_key) DO NOTHING`,
    args: [shopId, nowIso, nowIso, pending, shopId],
  };
}

function linkPendingOrders(shopId: string, pending: string): InStatement {
  return {
    sql: `UPDATE service_orders
          SET customer_id = customers.id
          FROM json_each(?) AS pending
          CROSS JOIN customers
          WHERE customers.shop_id = ?
            AND customers.identity_key = json_extract(pending.value, '$[2]')
            AND ${PENDING_ORDER_MATCHES}`,
    args: [pending, shopId, shopId],
  };
}

export async function linkOrdersWithoutCustomer(shopId: string): Promise<void> {
  const db = await ensureSchema();
  const unlinked = await db.execute({
    sql: `SELECT id, customer_name, customer_phone, updated_at
          FROM service_orders
          WHERE shop_id = ? AND ${ORDER_HAS_NO_CUSTOMER}
          ORDER BY created_at DESC, id DESC
          LIMIT ?`,
    args: [shopId, MAX_ORDERS_PER_CALL],
  });
  if (unlinked.rows.length === 0) return;

  const pending = JSON.stringify(toPendingOrders(unlinked.rows));
  await db.batch(
    [
      createMissingCustomers(shopId, pending),
      linkPendingOrders(shopId, pending),
    ],
    "write"
  );
}
