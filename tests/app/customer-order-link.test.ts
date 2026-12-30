import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as GET_ORDER } from "@/app/api/orders/[id]/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  breakLinkStep,
  createOrder,
  insertLegacyOrder,
  linkedCustomerId,
  listCustomers,
  listOrders,
  OTHER_PHONE,
  patchCustomer,
  patchOrder,
  PHONE,
  postOrder,
  storedCustomers,
  storedOrder,
  THIRD_PHONE,
} from "./support/customers";
import { interceptStatements } from "./support/database-interception";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { jsonRequest, routeFor } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";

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

async function customers() {
  return storedCustomers(shop.shop.id);
}

describe("comp. 2 e 3: a OS cria o cliente", () => {
  it("cria o cliente, liga a OS e devolve customerId", async () => {
    const order = await createOrder("Ana Lima", PHONE);
    const [customer, ...others] = await customers();

    expect(others).toEqual([]);
    expect(customer).toMatchObject({ name: "Ana Lima", shop_id: shop.shop.id });
    expect(String(customer.identity_key)).toMatch(/^phone:/);
    expect(order.customerId).toBe(customer.id);
    expect(await linkedCustomerId(order.id)).toBe(customer.id);
  });

  it("N2: o telefone fica cifrado em customers e não vai para o log", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );

    await createOrder("Ana", PHONE);
    await listCustomers();
    const stored = JSON.stringify(await customers());
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));

    expect(String((await customers())[0].phone)).toMatch(/^enc:v2:/);
    expect(stored).not.toContain("98765-8317");
    expect(stored).not.toContain("987658317");
    expect(logged).not.toContain("98765");
  });

  it("o mesmo telefone em outra OS liga ao cliente e não muda o cadastro", async () => {
    const first = await createOrder("Ana", PHONE);
    const before = await customers();

    const second = await createOrder("Ana Paula", "47987658317");

    expect(second.customerId).toBe(first.customerId);
    expect(await customers()).toEqual(before);
  });

  it("N1: o mesmo telefone em duas lojas dá dois clientes", async () => {
    const first = await createOrder("Ana", PHONE);
    const other = await newShop();
    signInAs(other);

    const second = await createOrder("Ana", PHONE);

    expect(second.customerId).not.toBe(first.customerId);
    expect(await customers()).toHaveLength(1);
    expect(await storedCustomers(other.shop.id)).toHaveLength(1);
  });

  it("sem telefone, o nome identifica o cliente sem diferenciar acento", async () => {
    const first = await createOrder("João Souza");

    const second = await createOrder("  joao   SOUZA ");

    expect(second.customerId).toBe(first.customerId);
    expect(await customers()).toHaveLength(1);
    expect(String((await customers())[0].identity_key)).toMatch(/^name:/);
  });

  it("telefone com menos de 10 dígitos não vai para o cliente", async () => {
    await createOrder("Bia", "98765-831");

    const list = await listCustomers();

    expect(list.body.customers[0].phone).toBe("");
    expect(String((await customers())[0].identity_key)).toMatch(/^name:/);
  });
});

describe("comp. 6: customerId nas respostas", () => {
  it("GET da lista e da OS devolvem customerId", async () => {
    const order = await createOrder("Ana", PHONE);

    const list = await listOrders();
    const one = await GET_ORDER(jsonRequest("GET"), routeFor("id", order.id));

    expect(list.body.orders[0].customerId).toBe(order.customerId);
    expect((await one.json()).order.customerId).toBe(order.customerId);
  });

  it("OS sem ligação vem sem o campo", async () => {
    const orderId = await insertLegacyOrder(shop.shop.id, "Ana", PHONE);

    const one = await GET_ORDER(jsonRequest("GET"), routeFor("id", orderId));

    expect((await one.json()).order).not.toHaveProperty("customerId");
  });

  it("N1: customerId de outra loja no corpo do POST e do PATCH é ignorado", async () => {
    const foreign = await createOrder("Carla", OTHER_PHONE);
    signInAs(await newShop());

    const own = await createOrder("Ana", PHONE, { customerId: foreign.customerId });
    const patched = await patchOrder(own.id, { customerId: foreign.customerId });

    expect(own.customerId).not.toBe(foreign.customerId);
    expect(patched.body.order.customerId).toBe(own.customerId);
    expect(await linkedCustomerId(own.id)).toBe(own.customerId);
  });
});

describe("comp. 4: a edição da OS e a ligação", () => {
  it("corrigir o nome de uma OS com telefone não muda cliente nem ligação", async () => {
    const order = await createOrder("Ana", PHONE);
    const before = await customers();

    const response = await patchOrder(order.id, { customerName: "Ana Maria" });

    expect(response.body.order.customerId).toBe(order.customerId);
    expect(await customers()).toEqual(before);
  });

  it("a) a OS passa para o dono da nova chave e o anterior vazio é apagado", async () => {
    const owner = await createOrder("Carla", OTHER_PHONE);
    const order = await createOrder("Ana", PHONE);

    const response = await patchOrder(order.id, { customerPhone: OTHER_PHONE });

    expect(response.body.order.customerId).toBe(owner.customerId);
    expect(await linkedCustomerId(order.id)).toBe(owner.customerId);
    expect((await customers()).map((each) => [each.id, each.name])).toEqual([
      [owner.customerId, "Carla"],
    ]);
  });

  it("a) o anterior com observação fica", async () => {
    await createOrder("Carla", OTHER_PHONE);
    const order = await createOrder("Ana", PHONE);
    await patchCustomer(order.customerId!, { notes: "Paga à vista" });

    await patchOrder(order.id, { customerPhone: OTHER_PHONE });

    expect((await customers()).map((each) => each.id)).toContain(order.customerId);
  });

  it("a) o anterior com outra OS fica", async () => {
    await createOrder("Carla", OTHER_PHONE);
    const kept = await createOrder("Ana", PHONE);
    const moved = await createOrder("Ana", PHONE);

    await patchOrder(moved.id, { customerPhone: OTHER_PHONE });

    expect(await customers()).toHaveLength(2);
    expect(await linkedCustomerId(kept.id)).toBe(kept.customerId);
  });

  it("b) cadastrar o WhatsApp depois atualiza o mesmo cliente, sem duplicar", async () => {
    const order = await createOrder("Ana");

    const response = await patchOrder(order.id, { customerName: "Ana Lima", customerPhone: PHONE });
    const again = await createOrder("Outro nome", PHONE);
    const list = await listCustomers();

    expect(response.body.order.customerId).toBe(order.customerId);
    expect(again.customerId).toBe(order.customerId);
    expect(list.body.customers).toHaveLength(1);
    expect(list.body.customers[0]).toMatchObject({ id: order.customerId, name: "Ana Lima", phone: PHONE });
  });

  it("c) cliente com outra OS: a OS editada ganha um cliente novo", async () => {
    const kept = await createOrder("Ana", PHONE);
    const changed = await createOrder("Ana", PHONE);
    const [before] = await customers();

    const response = await patchOrder(changed.id, { customerPhone: OTHER_PHONE });
    const after = await customers();

    expect(response.body.order.customerId).not.toBe(kept.customerId);
    expect(after).toHaveLength(2);
    expect(after.find((each) => each.id === kept.customerId)).toEqual(before);
    expect(await linkedCustomerId(kept.id)).toBe(kept.customerId);
  });

  it("c) cliente já editado, sem a chave antiga da OS: cria outro e não o altera", async () => {
    const order = await createOrder("Ana", PHONE);
    await patchCustomer(order.customerId!, { phone: THIRD_PHONE });
    const [before] = await customers();

    const response = await patchOrder(order.id, { customerPhone: OTHER_PHONE });
    const after = await customers();

    expect(response.body.order.customerId).not.toBe(order.customerId);
    expect(after).toHaveLength(2);
    expect(after.find((each) => each.id === order.customerId)).toEqual(before);
  });

  it("sem mudar a chave da OS, a ligação fica mesmo com o cliente já editado", async () => {
    const order = await createOrder("Ana", PHONE);
    await patchCustomer(order.customerId!, { phone: THIRD_PHONE });

    const response = await patchOrder(order.id, { status: "pronta" });

    expect(response.body.order.customerId).toBe(order.customerId);
    expect(await customers()).toHaveLength(1);
  });

  it("OS sem cliente é ligada na edição", async () => {
    const orderId = await insertLegacyOrder(shop.shop.id, "Ana", PHONE);

    const response = await patchOrder(orderId, { status: "pronta" });
    const [customer] = await customers();

    expect(response.body.order.customerId).toBe(customer.id);
    expect(await linkedCustomerId(orderId)).toBe(customer.id);
  });

  it("a ligação não muda a updated_at gravada", async () => {
    const order = await createOrder("Ana");

    const response = await patchOrder(order.id, { customerPhone: PHONE });

    expect((await storedOrder(order.id)).updated_at).toBe(response.body.order.updatedAt);
  });

  it("conflito de versão não cria nem altera cliente", async () => {
    const order = await createOrder("Ana", PHONE);
    const before = await customers();
    let version = 0;
    const interception = interceptStatements(
      /SET status = \?/,
      () => {
        version += 1;
        return getDb()!.execute({
          sql: "UPDATE service_orders SET updated_at = ? WHERE id = ?",
          args: [`2027-01-0${version}T00:00:00.000Z`, order.id],
        });
      },
      3,
    );

    const response = await patchOrder(order.id, { customerPhone: OTHER_PHONE });

    expect(interception.hits).toBe(3);
    expect(response.status).toBe(409);
    expect(await customers()).toEqual(before);
    expect(await linkedCustomerId(order.id)).toBe(order.customerId);
  });

  it("outra gravação antes do lote da ligação: a OS fica sem cliente, e nenhum novo é criado", async () => {
    const order = await createOrder("Ana", PHONE);
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      getDb()!.execute({
        sql: "UPDATE service_orders SET updated_at = '2027-01-01T00:00:00.000Z' WHERE id = ?",
        args: [order.id],
      }),
    );

    const response = await patchOrder(order.id, { customerPhone: OTHER_PHONE });

    expect(interception.hits).toBe(1);
    expect(response.status).toBe(200);
    expect(response.body.order).not.toHaveProperty("customerId");
    expect(await linkedCustomerId(order.id)).toBeNull();
    // O passo d não depende da updated_at: o cliente anterior, sem OS e sem observação, sai.
    expect(await customers()).toEqual([]);
  });
});

describe("comp. 3 e 5: falha da ligação ou da gravação", () => {
  let repair: (() => Promise<unknown>) | undefined;

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(async () => {
    await repair?.();
    repair = undefined;
  });

  it("POST grava a OS sem cliente, nada fica pela metade, e a listagem seguinte a liga", async () => {
    repair = await breakLinkStep();

    const order = await createOrder("Ana", PHONE);
    const afterFailure = [await linkedCustomerId(order.id), await customers()];
    await repair();
    const list = await listOrders();

    expect(order).not.toHaveProperty("customerId");
    expect(afterFailure).toEqual([null, []]);
    expect(list.body.orders[0].customerId).toBe((await customers())[0].id);
  });

  it("PATCH que muda a chave grava a OS sem cliente e não altera o cadastro", async () => {
    const order = await createOrder("Ana");
    const before = await customers();
    repair = await breakLinkStep();

    const response = await patchOrder(order.id, { customerPhone: PHONE });

    expect(response.status).toBe(200);
    expect(response.body.order.customerPhone).toBe(PHONE);
    expect(response.body.order).not.toHaveProperty("customerId");
    expect(await linkedCustomerId(order.id)).toBeNull();
    expect(await customers()).toEqual(before);
  });

  it("na listagem, a falha no meio do lote não deixa cliente sem OS", async () => {
    const orderId = await insertLegacyOrder(shop.shop.id, "Ana", PHONE);
    repair = await breakLinkStep();

    const response = await listCustomers();

    expect(response).toEqual({ status: 200, body: { customers: [] } });
    expect(await customers()).toEqual([]);
    expect(await linkedCustomerId(orderId)).toBeNull();
  });

  it("se a gravação da OS falhar no POST, nenhum cliente é criado", async () => {
    const interception = interceptStatements(/INSERT\s+INTO\s+service_orders/i, async () => {
      throw new Error("fetch failed");
    });

    const response = await postOrder({ customerName: "Ana", customerPhone: PHONE });

    expect(interception.hits).toBe(1);
    expect(response.status).toBe(500);
    expect(await customers()).toEqual([]);
  });
});

describe("comp. 4a e 4d: o nome que a loja corrigiu no cadastro não se perde", () => {
  const CORRECTED = "Ana Souza Dona";

  async function orderWithCorrectedCustomer() {
    const order = await createOrder("Ana", PHONE);
    await patchCustomer(order.customerId!, { name: CORRECTED });
    return order;
  }

  async function registered() {
    const list = await listCustomers();
    return list.body.customers.map(({ id, name, phone }) => ({ id, name, phone }));
  }

  it("troca do telefone da única OS: mesmo cliente, nome corrigido e telefone novo", async () => {
    const order = await orderWithCorrectedCustomer();

    const response = await patchOrder(order.id, { customerPhone: OTHER_PHONE });

    expect(response.body.order.customerId).toBe(order.customerId);
    expect(await registered()).toEqual([{ id: order.customerId, name: CORRECTED, phone: OTHER_PHONE }]);
  });

  it("nome não corrigido: o cadastro recebe o nome novo da OS", async () => {
    const order = await createOrder("Ana", PHONE);

    await patchOrder(order.id, { customerName: "Ana Lima", customerPhone: OTHER_PHONE });

    expect(await registered()).toEqual([{ id: order.customerId, name: "Ana Lima", phone: OTHER_PHONE }]);
  });

  it("OS que perde o telefone: o cadastro corrigido fica e a OS vai para outro cliente", async () => {
    const order = await orderWithCorrectedCustomer();
    const [before] = await customers();

    const response = await patchOrder(order.id, { customerPhone: "" });
    const after = await customers();

    expect(after).toHaveLength(2);
    expect(after.find((each) => each.id === order.customerId)).toEqual(before);
    expect(response.body.order.customerId).not.toBe(order.customerId);
    expect(await linkedCustomerId(order.id)).toBe(response.body.order.customerId);
  });

  it("única OS vai para cliente existente: o cadastro corrigido, sem observação, não é apagado", async () => {
    const owner = await createOrder("Carla", OTHER_PHONE);
    const order = await orderWithCorrectedCustomer();

    const response = await patchOrder(order.id, { customerPhone: OTHER_PHONE });

    expect(response.body.order.customerId).toBe(owner.customerId);
    expect(await registered()).toEqual([
      { id: order.customerId, name: CORRECTED, phone: PHONE },
      { id: owner.customerId, name: "Carla", phone: OTHER_PHONE },
    ]);
  });

  it("nome e telefone da OS mudam: é outra pessoa, com cadastro próprio", async () => {
    const order = await orderWithCorrectedCustomer();

    const response = await patchOrder(order.id, { customerName: "Bia", customerPhone: OTHER_PHONE });
    const bia = response.body.order.customerId;

    expect(bia).not.toBe(order.customerId);
    expect(await registered()).toEqual([
      { id: order.customerId, name: CORRECTED, phone: PHONE },
      { id: bia, name: "Bia", phone: OTHER_PHONE },
    ]);
    expect(await linkedCustomerId(order.id)).toBe(bia);
  });

  it("telefone que vai para outro número e volta mantém o nome", async () => {
    const order = await orderWithCorrectedCustomer();

    await patchOrder(order.id, { customerPhone: OTHER_PHONE });
    await patchOrder(order.id, { customerPhone: PHONE });

    expect(await registered()).toEqual([{ id: order.customerId, name: CORRECTED, phone: PHONE }]);
  });

  it("telefone apagado e devolvido: a OS volta ao cadastro com o nome corrigido", async () => {
    const order = await orderWithCorrectedCustomer();

    await patchOrder(order.id, { customerPhone: "" });
    const response = await patchOrder(order.id, { customerPhone: PHONE });

    expect(response.body.order.customerId).toBe(order.customerId);
    expect(await registered()).toEqual([{ id: order.customerId, name: CORRECTED, phone: PHONE }]);
  });
});
