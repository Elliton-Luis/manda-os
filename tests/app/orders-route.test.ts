import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/orders/route";
import { DELETE, GET, PATCH } from "@/app/api/orders/[id]/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { pickChangedFields } from "@/lib/order-changes";
import type { ServiceOrder } from "@/types/os";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";

vi.mock("@/lib/auth", () => ({ getAuthenticatedContext: vi.fn() }));

const PHOTO = "data:image/png;base64,iVBORw0KGgo=";

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shopA: AuthenticatedContext;
let shopB: AuthenticatedContext;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  shopA = await database.createShopAccount("loja-a");
  shopB = await database.createShopAccount("loja-b");
});

afterAll(() => database?.remove());

function jsonRequest(method: string, body?: unknown): Request {
  return new Request("http://localhost/api/orders", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function routeFor(orderId: string) {
  return { params: Promise.resolve({ id: orderId }) };
}

async function createFullOrder(account: AuthenticatedContext): Promise<string> {
  signInAs(account);
  const response = await POST(
    jsonRequest("POST", {
      customerName: "Cliente",
      itemTitle: "Notebook",
      reportedIssue: "Não liga",
      itemDetails: "Prata",
      technicalNotes: "Trocar fonte",
      estimatedDelivery: "2027-01-10",
      assignedTo: "Ana",
      paymentMethod: "PIX",
      photos: [PHOTO],
    }),
  );
  expect(response.status).toBe(201);
  return (await response.json()).order.id;
}

const FILLED_COLUMNS = {
  item_details: "Prata",
  technical_notes: "Trocar fonte",
  estimated_delivery: "2027-01-10",
  assigned_to: "Ana",
  payment_method: "PIX",
};

describe("PATCH /api/orders/[id]", () => {
  it("comp. 10: null apaga cada campo opcional e as fotos no banco", async () => {
    const orderId = await createFullOrder(shopA);
    const before = await database.readStoredOrder(orderId);

    const response = await PATCH(
      jsonRequest("PATCH", {
        itemDetails: null,
        technicalNotes: null,
        estimatedDelivery: null,
        assignedTo: null,
        paymentMethod: null,
        photos: null,
      }),
      routeFor(orderId),
    );
    const after = await database.readStoredOrder(orderId);

    expect(before.row).toMatchObject(FILLED_COLUMNS);
    expect(before.photos).toEqual([PHOTO]);
    expect(response.status).toBe(200);
    expect(after.row).toMatchObject({
      item_details: null,
      technical_notes: null,
      estimated_delivery: null,
      assigned_to: null,
      payment_method: null,
      photos_json: "[]",
    });
    expect(after.photos).toEqual([]);
  });

  it("comp. 11: chave ausente mantém o valor no banco", async () => {
    const orderId = await createFullOrder(shopA);

    const response = await PATCH(jsonRequest("PATCH", { status: "pronta" }), routeFor(orderId));
    const after = await database.readStoredOrder(orderId);

    expect(response.status).toBe(200);
    expect(after.row).toMatchObject({ ...FILLED_COLUMNS, status: "pronta" });
    expect(after.photos).toEqual([PHOTO]);
  });
});

describe("N5: salvar a edição não desfaz o que a loja não mudou", () => {
  it("N5: a aprovação feita durante a edição do preço continua no banco", async () => {
    const orderId = await createFullOrder(shopA);
    const loadResponse = await GET(jsonRequest("GET"), routeFor(orderId));
    const loaded: ServiceOrder = (await loadResponse.json()).order;
    await PATCH(jsonRequest("PATCH", { status: "aprovada" }), routeFor(orderId));
    const items = [{ id: "1", description: "Troca", quantity: 1, unitPrice: 80 }];

    const changes = pickChangedFields<ServiceOrder>(loaded, { ...loaded, items });
    const response = await PATCH(jsonRequest("PATCH", changes), routeFor(orderId));
    const after = await database.readStoredOrder(orderId);

    expect(loaded.status).toBe("orcamento");
    expect(response.status).toBe(200);
    expect(after.row).toMatchObject({ status: "aprovada", items_json: JSON.stringify(items) });
  });
});

describe("N1: a loja A não alcança a OS da loja B", () => {
  it.each([
    ["ler", "GET", GET, undefined],
    ["editar", "PATCH", PATCH, { customerName: "Invasor", itemDetails: null, photos: null }],
    ["excluir", "DELETE", DELETE, undefined],
  ])("N1: %s responde 404 e não muda o banco", async (_action, method, handler, body) => {
    const orderId = await createFullOrder(shopB);
    const before = await database.readStoredOrder(orderId);
    signInAs(shopA);

    const response = await handler(jsonRequest(method, body), routeFor(orderId));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Ordem não encontrada." });
    expect(await database.readStoredOrder(orderId)).toEqual(before);
  });
});
