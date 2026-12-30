import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as APPROVE } from "@/app/api/os/[code]/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { encryptPii } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import {
  createOrder,
  insertLegacyOrder,
  linkedCustomerId,
  linkedPhone,
  listCustomers,
  OTHER_PHONE,
  patchCustomer,
  patchOrder,
  PHONE,
  storedCustomers,
  THIRD_PHONE,
} from "./support/customers";
import { interceptStatements } from "./support/database-interception";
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
let shop: AuthenticatedContext;
let shopCount = 0;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
});

afterAll(() => database?.remove());

beforeEach(async () => {
  shopCount += 1;
  shop = await database.createShopAccount(`loja-${shopCount}`);
  signInAs(shop);
});

afterEach(() => vi.restoreAllMocks());

function customers() {
  return storedCustomers(shop.shop.id);
}

describe("corridas em par (N3)", () => {
  it("duas OS novas com o mesmo telefone: um cliente e as duas ligadas", async () => {
    let inner = "";
    const interception = interceptStatements(/INTO\s+customers/i, async () => {
      inner = (await createOrder("Ana B", PHONE)).id;
    });

    const outer = await createOrder("Ana A", PHONE);
    const [customer, ...others] = await customers();

    expect(interception.hits).toBe(1);
    expect(others).toEqual([]);
    expect(await linkedCustomerId(outer.id)).toBe(customer.id);
    expect(await linkedCustomerId(inner)).toBe(customer.id);
  });

  it("a primeira listagem no meio da criação não repete cliente", async () => {
    const interception = interceptStatements(/INTO\s+customers/i, () => listCustomers());

    const order = await createOrder("Ana", PHONE);
    const all = await customers();

    expect(interception.hits).toBe(1);
    expect(all).toHaveLength(1);
    expect(await linkedCustomerId(order.id)).toBe(all[0].id);
  });

  it("a criação no meio da primeira listagem não repete cliente", async () => {
    const legacyId = await insertLegacyOrder(shop.shop.id, "Ana", PHONE);
    let createdId = "";
    const interception = interceptStatements(/INTO\s+customers/i, async () => {
      createdId = (await createOrder("Ana", PHONE)).id;
    });

    const list = await listCustomers();
    const all = await customers();

    expect(interception.hits).toBe(1);
    expect(list.status).toBe(200);
    expect(all).toHaveLength(1);
    expect(await linkedCustomerId(legacyId)).toBe(all[0].id);
    expect(await linkedCustomerId(createdId)).toBe(all[0].id);
  });

  it("cadastro editado entre a OS gravada e a ligação: a OS nova não fica com ele", async () => {
    const original = (await createOrder("Ana", PHONE)).customerId!;
    let editStatus = 0;
    const interception = interceptStatements(/INTO\s+customers/i, async () => {
      editStatus = (await patchCustomer(original, { phone: OTHER_PHONE })).status;
    });

    const order = await createOrder("Ana", PHONE);

    expect(interception.hits).toBe(1);
    expect(editStatus).toBe(200);
    expect(await linkedCustomerId(order.id)).not.toBe(original);
    expect(await linkedPhone(order.id)).toBe(PHONE);
  });

  it("OS criada depois da edição, com o telefone antigo, cria um cliente novo", async () => {
    const original = (await createOrder("Ana", PHONE)).customerId!;
    await patchCustomer(original, { phone: OTHER_PHONE });

    const order = await createOrder("Ana", PHONE);

    expect(order.customerId).not.toBe(original);
    expect(await customers()).toHaveLength(2);
  });

  it("edição do telefone no meio da criação: sem erro e sem chave repetida", async () => {
    const original = (await createOrder("Ana", PHONE)).customerId!;
    let editStatus = 0;
    const interception = interceptStatements(/INTO\s+service_orders/i, async () => {
      editStatus = (await patchCustomer(original, { phone: OTHER_PHONE })).status;
    });

    const order = await createOrder("Ana", PHONE);
    const all = await customers();

    expect(interception.hits).toBe(1);
    expect(editStatus).toBe(200);
    expect(new Set(all.map((each) => each.identity_key)).size).toBe(all.length);
    expect(await linkedCustomerId(order.id)).not.toBe(original);
    expect(await linkedPhone(order.id)).toBe(PHONE);
  });

  it("duas edições para o mesmo telefone: uma grava e a outra recebe 409", async () => {
    const first = (await createOrder("Ana", PHONE)).customerId!;
    const second = (await createOrder("Bia", OTHER_PHONE)).customerId!;
    let inner = 0;
    const interception = interceptStatements(/UPDATE\s+customers/i, async () => {
      inner = (await patchCustomer(second, { phone: THIRD_PHONE })).status;
    });

    const outer = await patchCustomer(first, { phone: THIRD_PHONE });
    const all = await customers();

    expect(interception.hits).toBe(1);
    expect(inner).toBe(200);
    expect(outer).toEqual({ status: 409, body: { error: "Já existe um cliente com este WhatsApp." } });
    expect(new Set(all.map((each) => each.identity_key)).size).toBe(2);
  });
});

describe("corridas: a única OS da Ana muda de telefone e entra uma OS nova dela", () => {
  it("a OS nova entra antes da ligação da edição", async () => {
    const edited = await createOrder("Ana", PHONE);
    let createdId = "";
    const interception = interceptStatements(/INTO\s+customers/i, async () => {
      createdId = (await createOrder("Ana", PHONE)).id;
    });

    await patchOrder(edited.id, { customerPhone: OTHER_PHONE });

    expect(interception.hits).toBe(1);
    expect(await linkedPhone(createdId)).toBe(PHONE);
    expect(await linkedPhone(edited.id)).toBe(OTHER_PHONE);
    expect(await customers()).toHaveLength(2);
  });

  it("a edição acontece antes da ligação da OS nova", async () => {
    const edited = await createOrder("Ana", PHONE);
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      patchOrder(edited.id, { customerPhone: OTHER_PHONE }),
    );

    const created = await createOrder("Ana", PHONE);

    expect(interception.hits).toBe(1);
    expect(await linkedPhone(created.id)).toBe(PHONE);
    expect(await linkedPhone(edited.id)).toBe(OTHER_PHONE);
    expect(await customers()).toHaveLength(2);
  });
});

describe("corridas: editar o cadastro × ligação de OS", () => {
  it("edição no meio da ligação que renomearia o cadastro não se perde", async () => {
    const order = await createOrder("Ana");
    const original = order.customerId!;
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      patchCustomer(original, { name: "Ana Editada", phone: THIRD_PHONE, notes: "VIP" }),
    );

    await patchOrder(order.id, { customerPhone: PHONE });
    const list = await listCustomers();

    expect(interception.hits).toBe(1);
    expect(list.body.customers.find((each) => each.id === original)).toMatchObject({
      name: "Ana Editada",
      phone: THIRD_PHONE,
      notes: "VIP",
    });
    expect(await linkedPhone(order.id)).toBe(PHONE);
  });

  it("observação gravada no meio da ligação impede apagar o cliente anterior", async () => {
    await createOrder("Carla", OTHER_PHONE);
    const order = await createOrder("Ana", PHONE);
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      patchCustomer(order.customerId!, { notes: "VIP" }),
    );

    await patchOrder(order.id, { customerPhone: OTHER_PHONE });

    expect(interception.hits).toBe(1);
    expect((await customers()).find((each) => each.id === order.customerId)?.notes).toBe("VIP");
  });

  it.each([
    ["a ligação entra no meio do PATCH das notas", /UPDATE\s+customers/i, "cadastro"],
    ["o PATCH das notas entra no meio da ligação", /INTO\s+customers/i, "ligação"],
  ])("ficam as notas e o WhatsApp quando %s", async (_case, pattern, outer) => {
    const order = await createOrder("Ana");
    const writeNotes = () => patchCustomer(order.customerId!, { notes: "VIP" });
    const writePhone = () => patchOrder(order.id, { customerPhone: PHONE });
    const interception = interceptStatements(pattern, outer === "cadastro" ? writePhone : writeNotes);

    const response = await (outer === "cadastro" ? writeNotes() : writePhone());
    const list = await listCustomers();

    expect(interception.hits).toBe(1);
    expect(response.status).toBe(200);
    expect(list.body.customers).toHaveLength(1);
    expect(list.body.customers[0]).toMatchObject({ id: order.customerId, phone: PHONE, notes: "VIP" });
  });
});

describe("comp. 12: PATCH do cliente e a versão lida", () => {
  function touchCustomer(customerId: string, updatedAt: string) {
    return getDb()!.execute({
      sql: "UPDATE customers SET updated_at = ? WHERE id = ?",
      args: [updatedAt, customerId],
    });
  }

  it("cliente apagado no meio responde 404", async () => {
    const id = (await createOrder("Ana", PHONE)).customerId!;
    const interception = interceptStatements(/UPDATE\s+customers/i, () =>
      getDb()!.execute({ sql: "DELETE FROM customers WHERE id = ?", args: [id] }),
    );

    const response = await patchCustomer(id, { notes: "VIP" });

    expect(interception.hits).toBe(1);
    expect(response).toEqual({ status: 404, body: { error: "Cliente não encontrado." } });
    expect(await customers()).toEqual([]);
  });

  it("três conflitos respondem 409 sem gravar", async () => {
    const id = (await createOrder("Ana", PHONE)).customerId!;
    let version = 0;
    const interception = interceptStatements(
      /UPDATE\s+customers/i,
      () => touchCustomer(id, `2030-01-0${++version}T00:00:00.000Z`),
      3,
    );

    const response = await patchCustomer(id, { notes: "VIP" });

    expect(interception.hits).toBe(3);
    expect(response).toEqual({
      status: 409,
      body: { error: "O cliente mudou enquanto era salvo. Tente de novo." },
    });
    expect((await customers())[0].notes || null).toBeNull();
  });

  it("dois conflitos ainda gravam na terceira tentativa", async () => {
    const id = (await createOrder("Ana", PHONE)).customerId!;
    let version = 0;
    const interception = interceptStatements(
      /UPDATE\s+customers/i,
      () => touchCustomer(id, `2030-01-0${++version}T00:00:00.000Z`),
      2,
    );

    const response = await patchCustomer(id, { notes: "VIP" });

    expect(interception.hits).toBe(2);
    expect(response.status).toBe(200);
    expect(response.body.customer.notes).toBe("VIP");
  });

  it("a updated_at nova é maior que a anterior, mesmo com o relógio atrás", async () => {
    const id = (await createOrder("Ana", PHONE)).customerId!;
    await touchCustomer(id, "2099-01-01T00:00:00.000Z");

    const response = await patchCustomer(id, { notes: "VIP" });

    expect(response.body.customer.updatedAt > "2099-01-01T00:00:00.000Z").toBe(true);
  });
});

describe("corridas: a OS nunca fica com o cliente do contato antigo", () => {
  it("edição de status entre a gravação do telefone e a ligação", async () => {
    const order = await createOrder("Ana", PHONE);
    let statusCode = 0;
    const interception = interceptStatements(/INTO\s+customers/i, async () => {
      statusCode = (await patchOrder(order.id, { status: "pronta" })).status;
    });

    await patchOrder(order.id, { customerPhone: OTHER_PHONE });
    const linkedBeforeListing = await linkedPhone(order.id);
    await listCustomers();

    expect(interception.hits).toBe(1);
    expect(statusCode).toBe(200);
    expect([null, OTHER_PHONE]).toContain(linkedBeforeListing);
    expect(await linkedPhone(order.id)).toBe(OTHER_PHONE);
  });

  it("aprovação pública entre a gravação do telefone e a ligação", async () => {
    const order = await createOrder("Ana", PHONE);
    let approval = 0;
    const interception = interceptStatements(/INTO\s+customers/i, async () => {
      await openNote(order.shareCode!, "5678");
      const request = jsonRequest("PATCH", { action: "approve" });
      approval = (await APPROVE(request, routeFor("code", order.shareCode!))).status;
    });

    const response = await patchOrder(order.id, { customerPhone: OTHER_PHONE });
    const linkedBeforeListing = await linkedCustomerId(order.id);
    await listCustomers();

    expect(interception.hits).toBe(1);
    expect(approval).toBe(200);
    expect(response.status).toBe(200);
    expect(response.body.order).not.toHaveProperty("customerId");
    expect(linkedBeforeListing).toBeNull();
    expect(await linkedPhone(order.id)).toBe(OTHER_PHONE);
  });
});

describe("comp. 4: o passo c exige a updated_at gravada", () => {
  it("outra edição de telefone antes da ligação: a OS nunca fica com o cliente do telefone anterior", async () => {
    const owner = (await createOrder("Carla", OTHER_PHONE)).customerId!;
    const order = await createOrder("Ana", PHONE);
    // Só a gravação da segunda edição: telefone novo, sem cliente e updated_at nova.
    const interception = interceptStatements(/INTO\s+customers/i, () =>
      getDb()!.execute({
        sql: `UPDATE service_orders SET customer_phone = ?, customer_id = NULL,
          updated_at = '2027-01-01T00:00:00.000Z' WHERE id = ?`,
        args: [encryptPii(THIRD_PHONE), order.id],
      }),
    );

    await patchOrder(order.id, { customerPhone: OTHER_PHONE });
    const stored = await linkedCustomerId(order.id);
    await listCustomers();

    expect(interception.hits).toBe(1);
    expect(stored).not.toBe(owner);
    expect(stored).toBeNull();
    expect(await linkedPhone(order.id)).toBe(THIRD_PHONE);
  });
});
