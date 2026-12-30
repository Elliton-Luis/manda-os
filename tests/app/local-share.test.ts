import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/os/route";
import { getSharedOrder } from "@/lib/kv";
import { installFakeRedis } from "./support/fake-redis";
import { jsonRequest } from "./support/route-requests";
import { removeRealServiceVariables } from "./support/shop-database";

const DELIVERED_AT = "2026-12-10T10:00:00.000Z";

beforeAll(() => {
  removeRealServiceVariables();
  installFakeRedis();
});

afterAll(() => vi.unstubAllGlobals());

async function shareOrder(status: string, deliveredAt: unknown) {
  const order = { id: "os-1", customerName: "Cliente", itemTitle: "Notebook", status, deliveredAt };
  const response = await POST(jsonRequest("POST", { order, shop: { name: "Loja" } }));
  expect(response.status).toBe(200);
  return (await getSharedOrder((await response.json()).code))!.order;
}

describe("comp. 10: POST /api/os aceita deliveredAt", () => {
  it("entregue com data no formato de toISOString guarda a data", async () => {
    const stored = await shareOrder("entregue", DELIVERED_AT);

    expect(stored.deliveredAt).toBe(DELIVERED_AT);
  });

  it.each<[string, string, unknown]>([
    ["status não entregue", "pronta", DELIVERED_AT],
    ["só o dia", "entregue", "2026-12-10"],
    ["sem milissegundos", "entregue", "2026-12-10T10:00:00Z"],
    ["data impossível", "entregue", "2026-13-10T10:00:00.000Z"],
    ["texto qualquer", "entregue", "ontem"],
    ["vazio", "entregue", ""],
    ["número", "entregue", 1765360800000],
  ])("descarta o campo: %s", async (_case, status, deliveredAt) => {
    const stored = await shareOrder(status, deliveredAt);

    expect(stored).not.toHaveProperty("deliveredAt");
  });
});
