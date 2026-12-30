import { ensureSchema } from "@/lib/db";
import { decryptPii } from "@/lib/crypto";
import {
  buildCustomerIdentityKey,
  isCompletePhone,
  toStoredContact,
} from "@/lib/customer-identity";
import { compareCustomersByName } from "@/lib/customer-search";
import { nextUpdatedAt } from "@/lib/order-version";
import { Customer } from "@/types/os";

export { buildCustomerIdentityKey };
export { linkOrdersWithoutCustomer } from "@/lib/customer-backfill";
export { linkOrderCustomer } from "@/lib/customer-links";

const MAX_NAME_LENGTH = 80;
const MAX_PHONE_LENGTH = 20;
const MAX_NOTES_LENGTH = 300;
const MAX_WRITE_ATTEMPTS = 3;

function rowToCustomer(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id),
    name: String(row.name),
    phone: decryptPii(String(row.phone || "")),
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function listCustomers(shopId: string): Promise<Customer[]> {
  const db = await ensureSchema();
  const res = await db.execute({
    sql: "SELECT * FROM customers WHERE shop_id = ?",
    args: [shopId],
  });
  return res.rows.map(rowToCustomer).sort(compareCustomersByName);
}

async function findCustomer(
  shopId: string,
  customerId: string
): Promise<Customer | null> {
  const db = await ensureSchema();
  const res = await db.execute({
    sql: "SELECT * FROM customers WHERE shop_id = ? AND id = ?",
    args: [shopId, customerId],
  });
  return res.rows.length > 0 ? rowToCustomer(res.rows[0]) : null;
}

function clampText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Campo ausente mantém o atual. */
function applyChanges(
  current: Customer,
  body: Record<string, unknown>
): Customer {
  const pick = (value: unknown, kept: string, max: number) =>
    value === undefined ? kept : clampText(value, max);
  const notes = pick(body.notes, current.notes ?? "", MAX_NOTES_LENGTH);
  return {
    ...current,
    name: pick(body.name, current.name, MAX_NAME_LENGTH),
    phone: pick(body.phone, current.phone, MAX_PHONE_LENGTH),
    notes: notes || undefined,
    updatedAt: nextUpdatedAt(current.updatedAt),
  };
}

function findInputError(customer: Customer): string | null {
  if (!customer.name) return "Informe o nome do cliente.";
  if (customer.phone && !isCompletePhone(customer.phone)) {
    return "WhatsApp incompleto.";
  }
  return null;
}

type WriteResult = "saved" | "changed" | "duplicate";

/** Grava só se ninguém gravou o cliente depois da leitura. */
async function writeIfUnchanged(
  shopId: string,
  customer: Customer,
  readUpdatedAt: string
): Promise<WriteResult> {
  const db = await ensureSchema();
  const { name, phone, identityKey } = toStoredContact(customer);
  try {
    const result = await db.execute({
      sql: `UPDATE customers
            SET name = ?, phone = ?, identity_key = ?, notes = ?, updated_at = ?
            WHERE shop_id = ? AND id = ? AND updated_at = ?`,
      args: [
        name,
        phone,
        identityKey,
        customer.notes ?? null,
        customer.updatedAt,
        shopId,
        customer.id,
        readUpdatedAt,
      ],
    });
    return result.rowsAffected > 0 ? "saved" : "changed";
  } catch (error) {
    if (String(error).includes("UNIQUE constraint failed")) return "duplicate";
    throw error;
  }
}

export type CustomerUpdateResult =
  | { outcome: "saved"; customer: Customer }
  | { outcome: "missing" }
  | { outcome: "invalid" | "duplicate" | "conflict"; message: string };

function duplicateResult({ phone }: Customer): CustomerUpdateResult {
  const repeated = phone ? "WhatsApp" : "nome";
  const message = `Já existe um cliente com este ${repeated}.`;
  return { outcome: "duplicate", message };
}

/** Se outra gravação entrar no meio, relê e reaplica só os campos do corpo. */
export async function updateCustomer(
  shopId: string,
  customerId: string,
  body: Record<string, unknown>
): Promise<CustomerUpdateResult> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const current = await findCustomer(shopId, customerId);
    if (!current) return { outcome: "missing" };

    const customer = applyChanges(current, body);
    const inputError = findInputError(customer);
    if (inputError) return { outcome: "invalid", message: inputError };

    const written = await writeIfUnchanged(shopId, customer, current.updatedAt);
    if (written === "saved") return { outcome: "saved", customer };
    if (written === "duplicate") return duplicateResult(customer);
  }
  const message = "O cliente mudou enquanto era salvo. Tente de novo.";
  return { outcome: "conflict", message };
}
