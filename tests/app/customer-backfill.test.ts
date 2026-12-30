import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  createOrder,
  insertLegacyOrder,
  linkedCustomerId,
  listCustomers,
  listOrders,
  OTHER_PHONE,
  patchOrder,
  PHONE,
  storedCustomers,
} from "./support/customers";
import { interceptStatements } from "./support/database-interception";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";
import { insertOrderStatement } from "./support/stored-orders";

vi.mock("@/lib/auth", () => ({ getAuthenticatedContext: vi.fn() }));

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shop: AuthenticatedContext;
let shopCount = 0;

async function newShop(): Promise<AuthenticatedContext> {
  shopCount += 1;
  return database.createShopAccount(`loja-${shopCount}`);
}

beforeAll(async () => {
  database = await createTemporaryDatabase();
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
});

afterAll(() => database?.remove());

beforeEach(async () => {
  shop = await newShop();
  signInAs(shop);
});

afterEach(() => vi.restoreAllMocks());

function legacy(name: string, phone = "", createdAt?: string) {
  return insertLegacyOrder(shop.shop.id, name, phone, createdAt);
}

describe("comp. 9: ligar as OS antigas na leitura", () => {
  it("a listagem de OS já devolve as ordens ligadas, um cliente por chave", async () => {
    const newer = await legacy("Ana Nova", "47987658317", "2026-11-02T12:00:00.000Z");
    const older = await legacy("Ana Antiga", PHONE, "2026-11-01T12:00:00.000Z");
    const noPhone = await legacy("Bia");

    const list = await listOrders();
    const customers = await listCustomers();

    expect(list.status).toBe(200);
    expect(customers.body.customers.map((each) => [each.name, each.phone])).toEqual([
      ["Ana Nova", "47987658317"],
      ["Bia", ""],
    ]);
    const [ana, bia] = customers.body.customers;
    const byId = new Map(list.body.orders.map((order) => [order.id, order.customerId]));
    expect([byId.get(newer), byId.get(older), byId.get(noPhone)]).toEqual([ana.id, ana.id, bia.id]);
  });

  it("a listagem de clientes também liga, e repetir não cria nada", async () => {
    const orderId = await legacy("Ana", PHONE);
    await legacy("Bia");

    const first = await listCustomers();
    const stored = await storedCustomers(shop.shop.id);
    const second = await listCustomers();
    await listOrders();

    expect(first.body.customers).toHaveLength(2);
    expect(second.body).toEqual(first.body);
    expect(await storedCustomers(shop.shop.id)).toEqual(stored);
    expect(await linkedCustomerId(orderId)).toBe(first.body.customers[0].id);
  });

  it("OS antiga de cliente já cadastrado liga a ele sem mudar o cadastro", async () => {
    const order = await createOrder("Ana", PHONE);
    const before = await storedCustomers(shop.shop.id);
    const orderId = await legacy("Ana Diferente", PHONE, "2027-01-01T00:00:00.000Z");

    await listOrders();

    expect(await linkedCustomerId(orderId)).toBe(order.customerId);
    expect(await storedCustomers(shop.shop.id)).toEqual(before);
  });

  it("N1: ligar a loja A não toca as ordens da loja B", async () => {
    await legacy("Ana", PHONE);
    const other = await newShop();
    const otherOrder = await insertLegacyOrder(other.shop.id, "Carla", OTHER_PHONE);

    await listOrders();

    expect(await linkedCustomerId(otherOrder)).toBeNull();
    expect(await storedCustomers(other.shop.id)).toEqual([]);
  });

  it("roda em conta pausada", async () => {
    const orderId = await legacy("Ana", PHONE);
    signInAs({ ...shop, shop: { ...shop.shop, planStatus: "paused" } });

    const list = await listCustomers();

    expect(list.status).toBe(200);
    expect(await linkedCustomerId(orderId)).toBe(list.body.customers[0].id);
  });

  it.each([
    ["OS", listOrders],
    ["clientes", listCustomers],
  ])("se a ligação falhar, a listagem de %s responde 200 e a próxima liga", async (_name, read) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const orderId = await legacy("Ana", PHONE);
    const interception = interceptStatements(/INTO\s+customers/i, async () => {
      throw new Error("fetch failed");
    });

    const failed = await read();
    const linkedAfterFailure = await linkedCustomerId(orderId);
    await read();

    expect(interception.hits).toBe(1);
    expect(failed.status).toBe(200);
    expect(linkedAfterFailure).toBeNull();
    expect(await linkedCustomerId(orderId)).toBe((await storedCustomers(shop.shop.id))[0].id);
  });

  it("o número de idas ao banco não cresce com o número de ordens", async () => {
    const countCalls = async (orders: number) => {
      signInAs(await newShopWithLegacyOrders(orders));
      const execute = vi.spyOn(getDb()!, "execute");
      const batch = vi.spyOn(getDb()!, "batch");
      await listCustomers();
      const calls = execute.mock.calls.length + batch.mock.calls.length;
      vi.restoreAllMocks();
      return calls;
    };

    const few = await countCalls(2);
    const many = await countCalls(30);

    expect(many).toBe(few);
  });
});

async function setCustomerId(orderId: string, customerId: string | null): Promise<void> {
  await getDb()!.execute({
    sql: "UPDATE service_orders SET customer_id = ? WHERE id = ?",
    args: [customerId, orderId],
  });
}

describe("comp. 9: religar a OS órfã", () => {
  it.each([
    ["OS", listOrders],
    ["clientes", listCustomers],
  ])("a listagem de %s religa a OS cujo cliente não existe mais", async (_name, read) => {
    const orderId = await legacy("Ana", PHONE);
    await setCustomerId(orderId, "cliente-apagado");

    const response = await read();
    const [customer, ...others] = await storedCustomers(shop.shop.id);

    expect(response.status).toBe(200);
    expect(others).toEqual([]);
    expect(customer).toMatchObject({ name: "Ana" });
    expect(await linkedCustomerId(orderId)).toBe(customer.id);
  });

  it("N1: a OS com id de cliente de outra loja nunca fica ligada a ele", async () => {
    const owner = shop;
    const other = await newShop();
    signInAs(other);
    const foreign = await createOrder("Carla", PHONE);
    const foreignCustomers = await storedCustomers(other.shop.id);
    signInAs(owner);
    const orderId = await legacy("Ana", PHONE);
    await setCustomerId(orderId, foreign.customerId!);

    await listCustomers();
    const [own] = await storedCustomers(owner.shop.id);

    expect(own.id).not.toBe(foreign.customerId);
    expect(await linkedCustomerId(orderId)).toBe(own.id);
    expect(await storedCustomers(other.shop.id)).toEqual(foreignCustomers);
    expect(await linkedCustomerId(foreign.id)).toBe(foreign.customerId);
  });

  it.each([
    ["sem cliente", null],
    ["órfã", "cliente-apagado"],
  ])("OS %s editada entre a leitura e o lote não liga ao cliente antigo", async (_state, stale) => {
    const orderId = await legacy("Ana", PHONE);
    await setCustomerId(orderId, stale);
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      patchOrder(orderId, { customerPhone: OTHER_PHONE }),
    );

    await listCustomers();
    const list = await listCustomers();

    const linked = await linkedCustomerId(orderId);
    expect(interception.hits).toBe(1);
    expect(list.body.customers.find((each) => each.id === linked)?.phone).toBe(OTHER_PHONE);
  });

  it("com outra updated_at na hora de gravar, a OS não é ligada nesta leitura", async () => {
    const orderId = await legacy("Ana", PHONE);
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      getDb()!.execute({
        sql: "UPDATE service_orders SET updated_at = '2027-01-01T00:00:00.000Z' WHERE id = ?",
        args: [orderId],
      }),
    );

    const response = await listCustomers();

    expect(interception.hits).toBe(1);
    expect(response.status).toBe(200);
    expect(await linkedCustomerId(orderId)).toBeNull();
    expect(await storedCustomers(shop.shop.id)).toEqual([]);
  });

  it("ligada por outra gravação antes do lote, a ligação não é trocada", async () => {
    const chosen = (await createOrder("Carla", OTHER_PHONE)).customerId!;
    const orderId = await legacy("Ana", PHONE);
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      setCustomerId(orderId, chosen),
    );

    await listCustomers();

    expect(interception.hits).toBe(1);
    expect(await linkedCustomerId(orderId)).toBe(chosen);
    expect(await storedCustomers(shop.shop.id)).toHaveLength(1);
  });

  it("OS apagada entre a leitura e o lote: nenhum cliente é criado", async () => {
    const orderId = await legacy("Ana", PHONE);
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      getDb()!.execute({ sql: "DELETE FROM service_orders WHERE id = ?", args: [orderId] }),
    );

    const response = await listCustomers();

    expect(interception.hits).toBe(1);
    expect(response).toEqual({ status: 200, body: { customers: [] } });
    expect(await storedCustomers(shop.shop.id)).toEqual([]);
  });
});

describe("comp. 9: no máximo 1.000 OS por chamada", () => {
  it("com 1.200 OS, liga as 1.000 mais novas e depois o resto, com um UPDATE por chamada", async () => {
    const statements = Array.from({ length: 1200 }, (_unused, index) => {
      const number = String(index).padStart(4, "0");
      return insertOrderStatement({
        id: `lote-${number}`,
        shopId: shop.shop.id,
        shareCode: `lote${number}code`,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      });
    });
    await getDb()!.batch(statements, "write");
    await getDb()!.execute({
      sql: "UPDATE service_orders SET customer_name = id WHERE shop_id = ?",
      args: [shop.shop.id],
    });
    const execute = vi.spyOn(getDb()!, "execute");
    const batch = vi.spyOn(getDb()!, "batch");
    const orderUpdates = () =>
      [...execute.mock.calls.map(([each]) => each), ...batch.mock.calls.flatMap(([each]) => each)]
        .map((each) => (typeof each === "string" ? each : String((each as { sql: string }).sql)))
        .filter((sql) => /UPDATE\s+service_orders/i.test(sql)).length;

    await listCustomers();
    const firstUpdates = orderUpdates();
    const firstUnlinked = await unlinkedIds();
    await listCustomers();

    expect(firstUpdates).toBe(1);
    expect(firstUnlinked).toHaveLength(200);
    expect(firstUnlinked[199]).toBe("lote-0199");
    expect(orderUpdates()).toBe(2);
    expect(await unlinkedIds()).toEqual([]);
    expect(await storedCustomers(shop.shop.id)).toHaveLength(1200);
  }, 60_000);
});

async function unlinkedIds(): Promise<string[]> {
  const res = await getDb()!.execute({
    sql: "SELECT id FROM service_orders WHERE shop_id = ? AND customer_id IS NULL ORDER BY id",
    args: [shop.shop.id],
  });
  return res.rows.map((row) => String(row.id));
}

async function newShopWithLegacyOrders(count: number): Promise<AuthenticatedContext> {
  const account = await newShop();
  for (let index = 0; index < count; index++) {
    await insertLegacyOrder(account.shop.id, `Cliente ${index}`, `479${String(index).padStart(8, "0")}`);
  }
  return account;
}
