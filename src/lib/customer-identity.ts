import crypto from "crypto";
import type { InStatement } from "@libsql/client";
import { encryptPii, getMasterSecret } from "@/lib/crypto";
import {
  normalizeCustomerName,
  toNationalPhoneDigits,
} from "@/lib/customer-search";

const IDENTITY_KEY_LABEL = "mandaos:customer-identity:v1";
export const MIN_CUSTOMER_PHONE_DIGITS = 10;

function signIdentity(value: string): string {
  const key = crypto.hkdfSync(
    "sha256",
    Buffer.from(getMasterSecret(), "utf8"),
    Buffer.alloc(0),
    Buffer.from(IDENTITY_KEY_LABEL, "utf8"),
    32
  );
  return crypto
    .createHmac("sha256", Buffer.from(key))
    .update(value)
    .digest("hex");
}

export function isCompletePhone(phone: string): boolean {
  return toNationalPhoneDigits(phone).length >= MIN_CUSTOMER_PHONE_DIGITS;
}

/** O telefone identifica o cliente; sem telefone completo, o nome. */
export function buildCustomerIdentityKey(name: string, phone: string): string {
  if (isCompletePhone(phone)) {
    return `phone:${signIdentity(toNationalPhoneDigits(phone))}`;
  }
  return `name:${signIdentity(normalizeCustomerName(name))}`;
}

export interface CustomerContact {
  name: string;
  phone: string;
}

export function toStoredContact({ name, phone }: CustomerContact) {
  return {
    name,
    phone: encryptPii(isCompletePhone(phone) ? phone : ""),
    identityKey: buildCustomerIdentityKey(name, phone),
  };
}

// Vale para customer_id nulo e para o que aponta a um cliente que já não existe.
export const ORDER_HAS_NO_CUSTOMER = `NOT EXISTS (
  SELECT 1 FROM customers AS linked
  WHERE linked.id = service_orders.customer_id
    AND linked.shop_id = service_orders.shop_id
)`;

export interface SqlCondition {
  sql: string;
  args: string[];
}

/** Não faz nada se a loja já tem um cliente com a mesma chave. */
export function insertCustomerIfMissing(
  shopId: string,
  contact: CustomerContact,
  onlyIf: SqlCondition
): InStatement {
  const { name, phone, identityKey } = toStoredContact(contact);
  const nowIso = new Date().toISOString();
  return {
    sql: `
      INSERT INTO customers (
        id, shop_id, name, phone, identity_key, created_at, updated_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${onlyIf.sql}
      ON CONFLICT(shop_id, identity_key) DO NOTHING
    `,
    args: [
      crypto.randomUUID(),
      shopId,
      name,
      phone,
      identityKey,
      nowIso,
      nowIso,
      ...onlyIf.args,
    ],
  };
}
