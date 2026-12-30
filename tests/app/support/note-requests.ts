import { expect } from "vitest";
import { POST } from "@/app/api/os/[code]/access/route";
import { getDb } from "@/lib/db";
import { jsonRequest, routeFor } from "./route-requests";

export const CUSTOMER_PHONE = "(47) 98765-8317";
export const RIGHT_DIGITS = "8317";
export const WRONG_DIGITS = "0000";

export async function setCustomerPhone(shareCode: string, phone: string): Promise<void> {
  await getDb()!.execute({
    sql: "UPDATE service_orders SET customer_phone = ? WHERE share_code = ?",
    args: [phone, shareCode.toLowerCase()],
  });
}

export function sendUnlock(
  code: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  const request = jsonRequest("POST", body);
  Object.entries(headers).forEach(([name, value]) => request.headers.set(name, value));
  return POST(request, routeFor("code", code));
}

export function tryDigits(code: string, phoneLastDigits: string): Promise<Response> {
  return sendUnlock(code, { phoneLastDigits });
}

/** Abre a nota como o cliente: o cookie da prova fica no dublê de `next/headers`. */
export async function openNote(code: string, phoneLastDigits = RIGHT_DIGITS): Promise<void> {
  const response = await tryDigits(code, phoneLastDigits);
  expect(response.status).toBe(200);
}
