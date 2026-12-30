import { expect } from "vitest";
import { PATCH as PATCH_CUSTOMER } from "@/app/api/customers/[id]/route";
import { GET as GET_CUSTOMERS } from "@/app/api/customers/route";
import { PATCH as PATCH_ORDER } from "@/app/api/orders/[id]/route";
import { GET as GET_ORDERS, POST as POST_ORDER } from "@/app/api/orders/route";
import { decryptPii, encryptPii } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import type { Customer, ServiceOrder } from "@/types/os";
import { jsonRequest, routeFor } from "./route-requests";
import { insertStoredOrder } from "./stored-orders";

export const PHONE = "(47) 98765-8317";
export const OTHER_PHONE = "(47) 91234-5678";
export const THIRD_PHONE = "(47) 93333-4444";

async function reply<Body>(response: Response) {
  return { status: response.status, body: (await response.json()) as Body & { error?: string } };
}

export function postOrder(fields: Record<string, unknown>): Promise<Response> {
  return POST_ORDER(
    jsonRequest("POST", { itemTitle: "Notebook", reportedIssue: "Não liga", ...fields }),
  );
}

export async function createOrder(
  customerName: string,
  customerPhone = "",
  extra: Record<string, unknown> = {},
): Promise<ServiceOrder> {
  const response = await postOrder({ customerName, customerPhone, ...extra });
  expect(response.status).toBe(201);
  return (await response.json()).order;
}

export async function patchOrder(orderId: string, changes: Record<string, unknown>) {
  return reply<{ order: ServiceOrder }>(
    await PATCH_ORDER(jsonRequest("PATCH", changes), routeFor("id", orderId)),
  );
}

export async function listOrders() {
  return reply<{ orders: ServiceOrder[] }>(
    await GET_ORDERS(jsonRequest("GET", undefined, "/api/orders")),
  );
}

export async function listCustomers() {
  return reply<{ customers: Customer[] }>(
    await GET_CUSTOMERS(jsonRequest("GET", undefined, "/api/customers")),
  );
}

export async function patchCustomer(customerId: string, changes: Record<string, unknown>) {
  return reply<{ customer: Customer }>(
    await PATCH_CUSTOMER(jsonRequest("PATCH", changes), routeFor("id", customerId)),
  );
}

export async function storedCustomers(shopId: string) {
  const res = await getDb()!.execute({
    sql: "SELECT * FROM customers WHERE shop_id = ? ORDER BY created_at, name",
    args: [shopId],
  });
  return res.rows.map((row) => ({ ...row }));
}

export async function storedOrder(orderId: string) {
  const res = await getDb()!.execute({
    sql: "SELECT * FROM service_orders WHERE id = ?",
    args: [orderId],
  });
  return { ...res.rows[0] };
}

export async function linkedCustomerId(orderId: string) {
  return (await storedOrder(orderId)).customer_id;
}

/** Lê direto do banco: listar clientes ligaria as OS e mudaria o estado conferido. */
export async function linkedPhone(orderId: string): Promise<string | null> {
  const res = await getDb()!.execute({
    sql: `SELECT c.phone FROM service_orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`,
    args: [orderId],
  });
  return res.rows.length > 0 ? decryptPii(String(res.rows[0].phone || "")) : null;
}

/** Faz o banco recusar a ligação no meio do lote, depois de o cliente já ter sido gravado. */
export async function breakLinkStep(): Promise<() => Promise<unknown>> {
  await getDb()!.execute(`CREATE TRIGGER break_link BEFORE UPDATE OF customer_id ON service_orders
    WHEN NEW.customer_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'falha no meio do lote'); END`);
  return () => getDb()!.execute("DROP TRIGGER IF EXISTS break_link");
}

let legacySequence = 0;

/** OS gravada antes do cadastro de clientes: sem `customer_id`. */
export async function insertLegacyOrder(
  shopId: string,
  customerName: string,
  customerPhone = "",
  createdAt = "2026-10-01T12:00:00.000Z",
): Promise<string> {
  legacySequence += 1;
  const code = `antiga${String(legacySequence).padStart(6, "0")}`;
  const id = `os-${code}`;
  await insertStoredOrder({ id, shopId, shareCode: code, createdAt });
  await getDb()!.execute({
    sql: "UPDATE service_orders SET customer_name = ?, customer_phone = ? WHERE id = ?",
    args: [customerName, encryptPii(customerPhone), id],
  });
  return id;
}
