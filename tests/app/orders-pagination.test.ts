import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/orders/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonRequest } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";
import { insertOrderStatement } from "./support/stored-orders";

vi.mock("@/lib/auth", () => ({ getAuthenticatedContext: vi.fn() }));

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let bigShop: AuthenticatedContext;
let fullShop: AuthenticatedContext;

// Grupos de 7 ordens com o mesmo created_at: o empate atravessa o limite da página.
function buildOrders(shopId: string, prefix: string, count: number) {
  return Array.from({ length: count }, (_unused, index) => {
    const number = String(index).padStart(4, "0");
    const minute = String(Math.floor(index / 7)).padStart(2, "0");
    return {
      id: `${prefix}-${number}`,
      shopId,
      shareCode: `${prefix}code${number}`,
      createdAt: `2026-12-01T10:${minute}:00.000Z`,
    };
  });
}

beforeAll(async () => {
  database = await createTemporaryDatabase();
  bigShop = await database.createShopAccount("loja-a");
  fullShop = await database.createShopAccount("loja-b");
  const orders = [
    ...buildOrders(bigShop.shop.id, "aaa", 501),
    ...buildOrders(fullShop.shop.id, "bbb", 500),
  ];
  await getDb()!.batch(orders.map(insertOrderStatement), "write");
});

afterAll(() => database?.remove());

async function listOrders(account: AuthenticatedContext, query = "") {
  signInAs(account);
  const response = await GET(jsonRequest("GET", undefined, `/api/orders${query}`));
  return { status: response.status, body: await response.json() };
}

function idsOf(body: { orders: { id: string }[] }): string[] {
  return body.orders.map((order) => order.id);
}

// Os ids crescem junto com created_at: a ordem decrescente esperada é a dos ids.
const EXPECTED_BIG_IDS = buildOrders("", "aaa", 501).map((order) => order.id).reverse();

describe("GET /api/orders paginado", () => {
  it("comp. 20 e 21: 501 ordens vêm em duas páginas, sem repetir nem pular", async () => {
    const first = await listOrders(bigShop);
    const second = await listOrders(bigShop, `?cursor=${encodeURIComponent(first.body.nextCursor)}`);

    expect(typeof first.body.nextCursor).toBe("string");
    expect(idsOf(first.body)).toEqual(EXPECTED_BIG_IDS.slice(0, 500));
    expect(second.status).toBe(200);
    expect(idsOf(second.body)).toEqual(["aaa-0000"]);
    expect(second.body.nextCursor).toBeNull();
  });

  it("comp. 20: com exatamente 500 ordens, nextCursor é null", async () => {
    const page = await listOrders(fullShop);

    expect(page.body.orders).toHaveLength(500);
    expect(page.body.nextCursor).toBeNull();
  });

  it("comp. 21: cursor vazio é a primeira página", async () => {
    const page = await listOrders(bigShop, "?cursor=");

    expect(page.status).toBe(200);
    expect(idsOf(page.body)).toEqual(EXPECTED_BIG_IDS.slice(0, 500));
  });

  it.each(["lixo", "!!!", "' OR 1=1 --"])("comp. 21: cursor malformado %s responde 400", async (cursor) => {
    const page = await listOrders(bigShop, `?cursor=${encodeURIComponent(cursor)}`);

    expect(page.status).toBe(400);
    expect(page.body).toEqual({ error: "Paginação inválida." });
  });

  it("N2: o cursor da loja A não devolve ordem dela para a loja B", async () => {
    const first = await listOrders(bigShop);

    const other = await listOrders(fullShop, `?cursor=${encodeURIComponent(first.body.nextCursor)}`);

    expect(other.status).toBe(200);
    expect(idsOf(other.body).filter((id) => !id.startsWith("bbb-"))).toEqual([]);
  });
});
