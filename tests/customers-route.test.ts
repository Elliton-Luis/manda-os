import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/customers/[id]/route";
import { GET } from "@/app/api/customers/route";
import { getAuthenticatedContext, type AuthenticatedContext } from "@/lib/auth";
import { pickChangedFields } from "@/lib/order-changes";
import {
  createOrder,
  listCustomers,
  OTHER_PHONE,
  patchCustomer,
  PHONE,
  storedCustomers,
  storedOrder,
} from "./support/customers";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { routeFor } from "./support/route-requests";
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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function customers() {
  return storedCustomers(shop.shop.id);
}

async function customerOf(name: string, phone = ""): Promise<string> {
  return (await createOrder(name, phone)).customerId!;
}

function rawRequest(method: string, ip: string, headers: Record<string, string> = {}, body?: unknown) {
  return new Request("http://localhost/api/customers", {
    method,
    headers: { "Content-Type": "application/json", "x-real-ip": ip, host: "localhost", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("comp. 7: listar", () => {
  it("vem por nome em pt-BR, sem diferenciar acento, com os campos do contrato", async () => {
    await customerOf("Zeca");
    await customerOf("bruno", PHONE);
    await customerOf("Érica");
    await customerOf("Álvaro");

    const list = await listCustomers();

    expect(list.status).toBe(200);
    expect(list.body.customers.map((each) => each.name)).toEqual(["Álvaro", "bruno", "Érica", "Zeca"]);
    expect(list.body.customers[1].phone).toBe(PHONE);
    expect(Object.keys(list.body.customers[1]).sort()).toEqual(
      ["createdAt", "id", "name", "phone", "updatedAt"],
    );
  });

  it("N1: não traz cliente de outra loja", async () => {
    await customerOf("Ana", PHONE);
    signInAs(await newShop());

    const list = await listCustomers();

    expect(list.body).toEqual({ customers: [] });
  });
});

describe("comp. 10: editar", () => {
  it("grava nome, telefone cifrado e observação e devolve o cliente", async () => {
    const id = await customerOf("Ana", PHONE);

    const response = await patchCustomer(id, { name: "Ana Lima", phone: OTHER_PHONE, notes: "VIP" });
    const list = await listCustomers();

    expect(response.status).toBe(200);
    expect(response.body.customer).toMatchObject({ id, name: "Ana Lima", phone: OTHER_PHONE, notes: "VIP" });
    expect(list.body.customers).toEqual([response.body.customer]);
    expect(String((await customers())[0].phone)).toMatch(/^enc:v2:/);
  });

  it("campo ausente mantém o valor", async () => {
    const id = await customerOf("Ana", PHONE);
    await patchCustomer(id, { notes: "VIP" });

    const response = await patchCustomer(id, { name: "Ana Lima" });

    expect(response.body.customer).toMatchObject({ name: "Ana Lima", phone: PHONE, notes: "VIP" });
  });

  it.each([null, ""])("notes %j apaga a observação", async (notes) => {
    const id = await customerOf("Ana", PHONE);
    await patchCustomer(id, { notes: "VIP" });

    const response = await patchCustomer(id, { notes });

    expect(response.status).toBe(200);
    expect(response.body.customer).not.toHaveProperty("notes");
    expect((await customers())[0].notes || null).toBeNull();
  });

  it("corta nome em 80, telefone em 20 e observação em 300", async () => {
    const id = await customerOf("Ana");

    const response = await patchCustomer(id, {
      name: `  ${"n".repeat(81)}`,
      phone: "1".repeat(21),
      notes: "o".repeat(301),
    });

    expect(response.body.customer).toMatchObject({
      name: "n".repeat(80),
      phone: "1".repeat(20),
      notes: "o".repeat(300),
    });
  });

  it("o telefone novo passa a identificar o cliente", async () => {
    const id = await customerOf("Ana", PHONE);
    await patchCustomer(id, { phone: OTHER_PHONE });

    const order = await createOrder("Outro", OTHER_PHONE);

    expect(order.customerId).toBe(id);
  });

  it("N5: editar o cliente não altera a OS nem o selo", async () => {
    const order = await createOrder("Ana", PHONE);
    const before = await storedOrder(order.id);

    const response = await patchCustomer(order.customerId!, { name: "Outra", phone: OTHER_PHONE, notes: "x" });

    expect(response.status).toBe(200);
    expect(await storedOrder(order.id)).toEqual(before);
  });
});

describe("comp. 12: a tela envia só o que mudou no formulário", () => {
  it("salvar a observação não desfaz o nome corrigido depois de o formulário abrir", async () => {
    const id = await customerOf("Ana", PHONE);
    const opened = { name: "Ana", phone: PHONE, notes: "" };
    await patchCustomer(id, { name: "Ana Souza Dona" });

    const changes = pickChangedFields(opened, { ...opened, notes: "VIP" });
    const response = await patchCustomer(id, changes);

    expect(changes).toEqual({ notes: "VIP" });
    expect(response.body.customer).toMatchObject({ name: "Ana Souza Dona", phone: PHONE, notes: "VIP" });
  });
});

describe("comp. 11 e 12: recusas sem gravar", () => {
  it.each([
    ["nome vazio", { name: "" }, "Informe o nome do cliente."],
    ["nome só com espaço", { name: "   " }, "Informe o nome do cliente."],
    ["telefone com 9 dígitos", { phone: "987658317", notes: "x" }, "WhatsApp incompleto."],
  ])("comp. 11: %s responde 400", async (_case, body, error) => {
    const id = await customerOf("Ana", PHONE);
    const before = await customers();

    const response = await patchCustomer(id, body);

    expect(response).toEqual({ status: 400, body: { error } });
    expect(await customers()).toEqual(before);
  });

  it.each([
    ["10 dígitos", "4733334444"],
    ["vazio", ""],
  ])("comp. 11: telefone %s é aceito", async (_case, phone) => {
    const id = await customerOf("Ana", PHONE);

    const response = await patchCustomer(id, { phone });

    expect(response.status).toBe(200);
    expect(response.body.customer.phone).toBe(phone);
  });

  it("comp. 12: telefone de outro cliente responde 409 sem gravar nada", async () => {
    await customerOf("Carla", OTHER_PHONE);
    const id = await customerOf("Ana", PHONE);
    const before = await customers();

    const response = await patchCustomer(id, { phone: "47912345678", name: "Nova", notes: "x" });

    expect(response).toEqual({ status: 409, body: { error: "Já existe um cliente com este WhatsApp." } });
    expect(await customers()).toEqual(before);
  });

  it("comp. 12: sem telefone, o nome de outro cliente responde 409 com a mensagem do nome", async () => {
    await customerOf("José");
    const id = await customerOf("Ana", PHONE);
    const before = await customers();

    const response = await patchCustomer(id, { name: "jose", phone: "" });

    expect(response).toEqual({ status: 409, body: { error: "Já existe um cliente com este nome." } });
    expect(await customers()).toEqual(before);
  });

  it("comp. 12: regravar o próprio telefone noutro formato não é conflito", async () => {
    const id = await customerOf("Ana", PHONE);

    const response = await patchCustomer(id, { phone: "47987658317" });

    expect(response.status).toBe(200);
  });
});

describe("comp. 8, 13, 14 e 15: acesso", () => {
  it("comp. 8: sem sessão, GET e PATCH respondem 401 sem gravar", async () => {
    const id = await customerOf("Ana", PHONE);
    const before = await customers();
    vi.mocked(getAuthenticatedContext).mockResolvedValue(null);

    const read = await listCustomers();
    const write = await patchCustomer(id, { name: "Invasor" });

    expect(read).toEqual({ status: 401, body: { error: "Não autenticado." } });
    expect(write).toEqual({ status: 401, body: { error: "Não autenticado." } });
    expect(await customers()).toEqual(before);
  });

  it("comp. 13 e N1: cliente de outra loja responde 404 e não muda", async () => {
    const id = await customerOf("Ana", PHONE);
    const before = await customers();
    signInAs(await newShop());

    const response = await patchCustomer(id, { name: "Invasor", notes: "x" });

    expect(response).toEqual({ status: 404, body: { error: "Cliente não encontrado." } });
    expect(await customers()).toEqual(before);
  });

  it("comp. 13: cliente inexistente responde 404", async () => {
    const response = await patchCustomer("nao-existe", { name: "Ana" });

    expect(response).toEqual({ status: 404, body: { error: "Cliente não encontrado." } });
  });

  it("comp. 14: conta pausada lê e não edita", async () => {
    const id = await customerOf("Ana", PHONE);
    const before = await customers();
    signInAs({ ...shop, shop: { ...shop.shop, planStatus: "paused" } });

    const write = await patchCustomer(id, { name: "Nova" });
    const read = await listCustomers();

    expect(write).toEqual({
      status: 402,
      body: { error: "Conta pausada no momento. Fale com o suporte para reativar." },
    });
    expect(read.status).toBe(200);
    expect(read.body.customers).toHaveLength(1);
    expect(await customers()).toEqual(before);
  });

  it("comp. 14: origem diferente responde 403 sem gravar", async () => {
    const id = await customerOf("Ana", PHONE);
    const before = await customers();
    const request = rawRequest("PATCH", "10.9.0.1", { origin: "http://outro.test" }, { name: "Invasor" });

    const response = await PATCH(request, routeFor("id", id));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Origem não permitida." });
    expect(await customers()).toEqual(before);
  });

  // Dublê do contador no Redis: prova o limite sem 120 pedidos reais, que estouram o tempo na suíte.
  function answerRateCounterWith(...counts: number[]) {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token-falso");
    const fetchDouble = vi.fn<typeof fetch>();
    for (const count of counts) fetchDouble.mockResolvedValueOnce(Response.json({ result: count }));
    vi.stubGlobal("fetch", fetchDouble);
    return () =>
      fetchDouble.mock.calls.map(([, init]) => {
        const [, , , key, windowSeconds] = JSON.parse(String(init?.body));
        return { byIp: String(key).endsWith("10.9.0.2"), windowSeconds };
      });
  }

  const PER_IP_PER_MINUTE = { byIp: true, windowSeconds: 60 };

  it("comp. 15: a 120ª leitura no minuto passa e a 121ª responde 429", async () => {
    const counted = answerRateCounterWith(120, 121);

    const last = await GET(rawRequest("GET", "10.9.0.2"));
    const over = await GET(rawRequest("GET", "10.9.0.2"));

    expect(last.status).toBe(200);
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: "Muitas requisições. Aguarde um momento." });
    expect(counted()).toEqual([PER_IP_PER_MINUTE, PER_IP_PER_MINUTE]);
  });

  it("comp. 15: a 60ª edição no minuto passa e a 61ª responde 429 sem gravar", async () => {
    const id = await customerOf("Ana", PHONE);
    const edit = (name: string) =>
      PATCH(rawRequest("PATCH", "10.9.0.2", {}, { name }), routeFor("id", id));
    const counted = answerRateCounterWith(60, 61);

    const last = await edit("Ana Lima");
    const over = await edit("Nova");

    expect(last.status).toBe(200);
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({
      error: "Muitas atualizações em sequência. Aguarde um momento.",
    });
    expect((await customers())[0].name).toBe("Ana Lima");
    expect(counted()).toEqual([PER_IP_PER_MINUTE, PER_IP_PER_MINUTE]);
  });
});
