import { createHmac, hkdfSync } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCustomerIdentityKey } from "@/lib/customers";

const SECRET = "segredo-somente-de-teste";

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY = SECRET;
});

/** O contrato não fixa o texto do HMAC: vale hex, base64 ou base64url. */
function expectedKeys(prefix: "phone" | "name", value: string): string[] {
  const key = Buffer.from(
    hkdfSync("sha256", Buffer.from(SECRET), Buffer.alloc(0), Buffer.from("mandaos:customer-identity:v1"), 32),
  );
  return (["hex", "base64", "base64url"] as const).map(
    (encoding) => `${prefix}:${createHmac("sha256", key).update(value).digest(encoding)}`,
  );
}

describe("comp. 1: chave de identidade do cliente", () => {
  it("com telefone, é phone: mais o HMAC dos dígitos com a chave derivada", async () => {
    const key = await buildCustomerIdentityKey("Ana", "(47) 98765-8317");

    expect(expectedKeys("phone", "47987658317")).toContain(key);
  });

  it("sem telefone, é name: mais o HMAC do nome sem acento, minúsculo e com espaço simples", async () => {
    const key = await buildCustomerIdentityKey("  João   da  SILVA ", "");

    expect(expectedKeys("name", "joao da silva")).toContain(key);
  });

  it.each([
    ["55 com 13 dígitos", "+55 (47) 98765-8317", "47987658317"],
    ["55 com 12 dígitos", "55 47 3333-4444", "4733334444"],
    ["DDD 55 com 11 dígitos fica", "(55) 98765-8317", "55987658317"],
    ["10 dígitos", "4733334444", "4733334444"],
  ])("telefone: %s", async (_case, phone, digits) => {
    const key = await buildCustomerIdentityKey("Ana", phone);

    expect(expectedKeys("phone", digits)).toContain(key);
  });

  it("com 9 dígitos, identifica pelo nome", async () => {
    const key = await buildCustomerIdentityKey("Ana", "987658317");

    expect(expectedKeys("name", "ana")).toContain(key);
  });
});
