import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as GET_BACKUP } from "@/app/api/admin/backup/route";
import { PATCH as PATCH_ADMIN } from "@/app/api/admin/shops/route";
import { POST as POST_DEMO } from "@/app/api/auth/demo/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { getDb, setDemoEnabled } from "@/lib/db";
import { createOrder, PHONE, storedCustomers } from "./support/customers";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { jsonRequest } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";

vi.mock("next/headers", async () => (await import("./support/cookie-jar")).nextHeadersDouble);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  getAuthenticatedContext: vi.fn(),
}));
vi.mock("@/lib/admin-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin-auth")>()),
  isAdminAuthenticated: async () => true,
}));
vi.mock("@/lib/totp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/totp")>()),
  isTotpConfigured: () => false,
}));

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shop: AuthenticatedContext;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
  shop = await database.createShopAccount("loja-a");
  signInAs(shop);
  await createOrder("Ana", PHONE);
  await setDemoEnabled(true);
});

afterAll(() => database?.remove());

async function openDemo(): Promise<string> {
  const response = await POST_DEMO(jsonRequest("POST"));
  expect(response.status).toBe(200);
  const res = await getDb()!.execute(
    "SELECT s.id FROM shops s JOIN users u ON u.id = s.user_id WHERE u.email = 'demo@mandaos.com.br'",
  );
  return String(res.rows[0].id);
}

async function insertDemoCustomer(shopId: string): Promise<void> {
  await getDb()!.execute({
    sql: `INSERT INTO customers (id, shop_id, name, phone, identity_key, notes, created_at, updated_at)
      VALUES ('cliente-da-visita', ?, 'Visitante', '', 'name:visita', NULL, ?, ?)`,
    args: [shopId, "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
  });
}

describe("comp. 22: conta demo", () => {
  it("recriada apaga os clientes da loja demo e mantém os das outras", async () => {
    const demoShop = await openDemo();
    await insertDemoCustomer(demoShop);
    const before = await storedCustomers(shop.shop.id);

    await openDemo();

    expect((await storedCustomers(demoShop)).map((each) => each.id)).not.toContain("cliente-da-visita");
    expect(await storedCustomers(shop.shop.id)).toEqual(before);
  });

  it("excluída apaga os clientes da loja demo e mantém os das outras", async () => {
    const demoShop = await openDemo();
    await insertDemoCustomer(demoShop);
    const before = await storedCustomers(shop.shop.id);

    const response = await PATCH_ADMIN(jsonRequest("PATCH", { action: "delete_demo" }));

    expect(response.status).toBe(200);
    expect(await storedCustomers(demoShop)).toEqual([]);
    expect(await storedCustomers(shop.shop.id)).toEqual(before);
  });
});

describe("comp. 23: backup", () => {
  it("é a versão 3, com a tabela customers e a contagem, sem telefone em texto", async () => {
    const stored = await storedCustomers(shop.shop.id);

    const response = await GET_BACKUP(jsonRequest("GET"));
    const backup = await response.json();

    expect(response.status).toBe(200);
    expect(backup.version).toBe(3);
    expect(backup.counts.customers).toBe(backup.customers.length);
    expect(backup.customers).toContainEqual(stored[0]);
    expect(JSON.stringify(backup.customers)).not.toContain("987658317");
  });
});
