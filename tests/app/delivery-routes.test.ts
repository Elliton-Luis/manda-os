import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as PATCH_ORDER, GET as GET_ORDER } from "@/app/api/orders/[id]/route";
import { GET as LIST_ORDERS, POST as POST_ORDER } from "@/app/api/orders/route";
import { GET as GET_PUBLIC, PATCH as APPROVE } from "@/app/api/os/[code]/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { openNote, CUSTOMER_PHONE } from "./support/note-requests";
import { jsonRequest, routeFor } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";
import { insertStoredOrder, signStoredSeal } from "./support/stored-orders";

vi.mock("next/headers", async () => (await import("./support/cookie-jar")).nextHeadersDouble);
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  getAuthenticatedContext: vi.fn(),
}));

const FIRST = "2026-12-10T10:00:00.000Z";
const SECOND = "2026-12-20T10:00:00.000Z";
const FORGED = "2000-01-01T00:00:00.000Z";

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shop: AuthenticatedContext;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
  shop = await database.createShopAccount("loja-a");
});

afterAll(() => database?.remove());

beforeEach(() => {
  signInAs(shop);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(FIRST));
});

afterEach(() => vi.useRealTimers());

async function createOrder(extra: Record<string, unknown> = {}) {
  const body = { customerName: "Cliente", itemTitle: "Notebook", reportedIssue: "Não liga", customerPhone: CUSTOMER_PHONE, ...extra };
  const response = await POST_ORDER(jsonRequest("POST", body));
  expect(response.status).toBe(201);
  return (await response.json()).order;
}

async function patchOrder(id: string, body: Record<string, unknown>) {
  const response = await PATCH_ORDER(jsonRequest("PATCH", body), routeFor("id", id));
  expect(response.status).toBe(200);
  return (await response.json()).order;
}

async function storedRow(id: string) {
  return (await database.readStoredOrder(id)).row!;
}

describe("comp. 6: delivered_at nas rotas da loja", () => {
  it("POST entregue grava a data atual e ignora a do corpo", async () => {
    const order = await createOrder({ status: "entregue", deliveredAt: FORGED });

    expect(order.deliveredAt).toBe(FIRST);
    expect((await storedRow(order.id)).delivered_at).toBe(FIRST);
  });

  it("POST não entregue não grava data, mesmo com a do corpo", async () => {
    const order = await createOrder({ status: "pronta", deliveredAt: FORGED });

    expect(order).not.toHaveProperty("deliveredAt");
    expect((await storedRow(order.id)).delivered_at).toBeNull();
  });

  it("PATCH marca, mantém, apaga e marca de novo", async () => {
    const { id } = await createOrder({ status: "pronta" });

    const delivered = await patchOrder(id, { status: "entregue", deliveredAt: FORGED });
    vi.setSystemTime(new Date(SECOND));
    const edited = await patchOrder(id, { paid: true, deliveredAt: FORGED });
    const storedWhileDelivered = (await storedRow(id)).delivered_at;
    const reopened = await patchOrder(id, { status: "pronta" });
    const storedAfterReopening = (await storedRow(id)).delivered_at;
    const redelivered = await patchOrder(id, { status: "entregue" });

    expect(delivered.deliveredAt).toBe(FIRST);
    expect(edited.deliveredAt).toBe(FIRST);
    expect(storedWhileDelivered).toBe(FIRST);
    expect(reopened).not.toHaveProperty("deliveredAt");
    expect(storedAfterReopening).toBeNull();
    expect(redelivered.deliveredAt).toBe(SECOND);
  });

  it("comp. 2: editar OS entregue antiga não inventa data", async () => {
    await insertStoredOrder({ id: "os-antiga", shopId: shop.shop.id, shareCode: "antiga234567", status: "entregue" });

    const order = await patchOrder("os-antiga", { paid: true, deliveredAt: FORGED });

    expect(order).not.toHaveProperty("deliveredAt");
    expect((await storedRow("os-antiga")).delivered_at).toBeNull();
  });

  it("as leituras da loja e a pública devolvem deliveredAt", async () => {
    const created = await createOrder({ status: "entregue" });

    const one = await GET_ORDER(jsonRequest("GET"), routeFor("id", created.id));
    const list = await LIST_ORDERS(jsonRequest("GET", undefined, "/api/orders"));
    await openNote(created.shareCode);
    const shared = await GET_PUBLIC(jsonRequest("GET"), routeFor("code", created.shareCode));

    expect((await one.json()).order.deliveredAt).toBe(FIRST);
    const listed = (await list.json()).orders.find((order: { id: string }) => order.id === created.id);
    expect(listed.deliveredAt).toBe(FIRST);
    const opened = await shared.json();
    expect(opened.locked).toBe(false);
    expect(opened.order.deliveredAt).toBe(FIRST);
  });
});

describe("comp. 7: aprovação pública", () => {
  it("não muda delivered_at nem o selo", async () => {
    const created = await createOrder();
    const before = await storedRow(created.id);
    await openNote(created.shareCode);
    vi.setSystemTime(new Date(SECOND));

    const response = await APPROVE(
      jsonRequest("PATCH", { action: "approve" }),
      routeFor("code", created.shareCode),
    );
    const after = await storedRow(created.id);

    expect(response.status).toBe(200);
    expect(after.status).toBe("aprovada");
    expect(after.delivered_at).toBeNull();
    expect(after.warranty_seal_json).toBe(before.warranty_seal_json);
  });
});

describe("N1: mudar só o status", () => {
  it("não muda signature nem authCode de um selo antigo", async () => {
    const seal = signStoredSeal("selo23456789", { name: "loja-a", document: "" });
    await insertStoredOrder({ id: "os-selo", shopId: shop.shop.id, shareCode: "selo23456789", status: "pronta", seal });

    await patchOrder("os-selo", { status: "entregue" });
    const stored = JSON.parse(String((await storedRow("os-selo")).warranty_seal_json));

    expect(stored).toMatchObject({ signature: seal.signature, authCode: seal.authCode });
  });
});
