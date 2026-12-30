import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PATCH } from "@/app/api/os/[code]/route";
import { saveSharedOrder } from "@/lib/kv";
import type { ServiceOrder } from "@/types/os";
import { createOrder, PHONE } from "./support/customers";
import { installFakeRedis } from "./support/fake-redis";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { openNote } from "./support/note-requests";
import { jsonRequest, routeFor } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";

vi.mock("next/headers", async () => (await import("./support/cookie-jar")).nextHeadersDouble);
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  getAuthenticatedContext: vi.fn(),
}));

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let redis: ReturnType<typeof installFakeRedis>;
let order: ServiceOrder;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
  redis = installFakeRedis();
  signInAs(await database.createShopAccount("loja-a"));
  order = await createOrder("Ana", PHONE);
  await openNote(order.shareCode!);
});

afterAll(() => {
  vi.unstubAllGlobals();
  database?.remove();
});

beforeEach(() => redis.reset());

async function read() {
  const response = await GET(jsonRequest("GET"), routeFor("code", order.shareCode!));
  return response.json();
}

describe("N4: a nota pública nunca devolve customerId", () => {
  it("com o registro vindo do banco", async () => {
    const body = await read();

    expect(order.customerId).toBeTruthy();
    expect(body.locked).toBe(false);
    expect(body.order).not.toHaveProperty("customerId");
    expect(JSON.stringify(body)).not.toContain(order.customerId);
  });

  it("com o registro vindo do cache", async () => {
    await saveSharedOrder(order.shareCode!, {
      order: { ...order, customerName: "Vinda do cache" },
      shop: { name: "loja-a", phone: "", address: "", document: "", terms: "" },
      ownerTokenHash: "hash",
      updatedAt: order.updatedAt,
    });

    const body = await read();

    expect(body.order.customerName).toBe("Vinda do cache");
    expect(body.order).not.toHaveProperty("customerId");
  });

  it("na resposta da aprovação", async () => {
    const response = await PATCH(
      jsonRequest("PATCH", { action: "approve" }),
      routeFor("code", order.shareCode!),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.order).not.toHaveProperty("customerId");
  });
});
