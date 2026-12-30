import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as POST_ORDER } from "@/app/api/orders/route";
import { GET, PATCH } from "@/app/api/os/[code]/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { cookieJar } from "./support/cookie-jar";
import { interceptStatements } from "./support/database-interception";
import { installFakeRedis } from "./support/fake-redis";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import {
  CUSTOMER_PHONE,
  openNote,
  RIGHT_DIGITS,
  sendUnlock,
  setCustomerPhone,
  tryDigits,
  WRONG_DIGITS,
} from "./support/note-requests";
import { jsonRequest, routeFor } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";
import { insertStoredOrder } from "./support/stored-orders";

vi.mock("next/headers", async () => (await import("./support/cookie-jar")).nextHeadersDouble);
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  getAuthenticatedContext: vi.fn(),
}));

const NOW = "2026-12-29T12:00:00.000Z";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const WRONG_MESSAGE = "Números incorretos. Confira os 4 últimos números do WhatsApp.";
const FORMAT_MESSAGE = "Digite os 4 últimos números do WhatsApp.";
const NO_PHONE_MESSAGE = "Esta nota não tem WhatsApp cadastrado. Fale com a loja.";
const APPROVE_MESSAGE = "Confirme os 4 últimos números do WhatsApp para aprovar.";

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shop: AuthenticatedContext;
let sequence = 0;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
  shop = await database.createShopAccount("loja-a");
});

afterAll(() => database?.remove());

beforeEach(() => {
  cookieJar.clear();
  signInAs(shop);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function nextCode(): string {
  sequence += 1;
  return `nota${String(sequence).padStart(8, "0")}`;
}

async function createNote(phone = CUSTOMER_PHONE, status: "orcamento" | "aprovada" = "orcamento") {
  const code = nextCode();
  const id = `os-${code}`;
  await insertStoredOrder({ id, shopId: shop.shop.id, shareCode: code, status });
  await setCustomerPhone(code, phone);
  return { id, code };
}

async function setShop(fields: { phone: string; document: string; logoUrl: string | undefined }) {
  Object.assign(shop.shop, fields, { address: "Rua Endereco-Sigiloso", terms: "Termos-Sigilosos" });
  await getDb()!.execute({
    sql: "UPDATE shops SET phone = ?, document = ?, logo_url = ?, address = ?, terms = ? WHERE id = ?",
    args: [fields.phone, fields.document, fields.logoUrl ?? null, "Rua Endereco-Sigiloso", "Termos-Sigilosos", shop.shop.id],
  });
}

async function createFullOrder(status: string) {
  const response = await POST_ORDER(
    jsonRequest("POST", {
      customerName: "Zuleica Quintanilha",
      customerPhone: CUSTOMER_PHONE,
      itemTitle: "Projetor-Marcado",
      itemDetails: "Detalhe-Marcado",
      reportedIssue: "Defeito-Marcado",
      technicalNotes: "Observacao-Marcada",
      assignedTo: "Responsavel-Marcado",
      items: [{ description: "Peca-Marcada", quantity: 3, unitPrice: 7777.77 }],
      discount: 13.37,
      warrantyDays: 90,
      paid: true,
      paymentMethod: "Cartão de Crédito",
      installments: 7,
      cardFeePercent: 4.44,
      photos: ["data:image/png;base64,Rk9UT01BUkNBREE="],
      estimatedDelivery: "2027-03-17",
      status,
    }),
  );
  expect(response.status).toBe(201);
  return (await response.json()).order;
}

async function read(code: string) {
  const response = await GET(jsonRequest("GET"), routeFor("code", code));
  return { status: response.status, body: await response.json() };
}

async function isLocked(code: string): Promise<boolean> {
  const { status, body } = await read(code);
  expect(status).toBe(200);
  return body.locked;
}

function approve(code: string) {
  return PATCH(jsonRequest("PATCH", { action: "approve" }), routeFor("code", code));
}

async function storedStatus(id: string) {
  return (await database.readStoredOrder(id)).row!.status;
}

async function reply(response: Response) {
  return { status: response.status, body: await response.json() };
}

function cookieName(code: string): string {
  return `mandaos_note_${code.toLowerCase()}`;
}

function sortedKeys(value: object): string[] {
  return Object.keys(value).sort();
}

describe("comp. 1 e N1: resposta bloqueada", () => {
  it("com tudo preenchido, traz exatamente os campos do contrato", async () => {
    await setShop({ phone: "4733330000", document: "12.345.678/0001-90", logoUrl: "data:image/png;base64,TE9HTw==" });
    const order = await createFullOrder("entregue");

    const { status, body } = await read(order.shareCode);

    expect(status).toBe(200);
    expect(body).toEqual({
      locked: true,
      canUnlock: true,
      order: {
        number: order.number,
        status: "entregue",
        warrantyDays: 90,
        deliveredAt: NOW,
        warrantySeal: {
          authCode: order.warrantySeal.authCode,
          issuedAt: NOW,
          shopName: "loja-a",
          shopDocument: "12.345.678/0001-90",
        },
      },
      shop: {
        name: "loja-a",
        phone: "4733330000",
        document: "12.345.678/0001-90",
        logoUrl: "data:image/png;base64,TE9HTw==",
      },
      verified: true,
      updatedAt: NOW,
    });
    const text = JSON.stringify(body);
    const sensitive = [
      "Zuleica", "Quintanilha", "98765", RIGHT_DIGITS, "•", "Projetor-Marcado", "Detalhe-Marcado",
      "Defeito-Marcado", "Observacao-Marcada", "Responsavel-Marcado", "Peca-Marcada", "7777", "13.37",
      "Crédito", "4.44", "Rk9UT01BUkNBREE", "2027-03-17", "Endereco-Sigiloso", "Termos-Sigilosos",
      order.id, order.warrantySeal.signature,
    ];
    expect(sensitive.filter((value) => text.includes(value))).toEqual([]);
  });

  it("sem logo, sem entrega e com documento vazio: campos ausentes e shopDocument mantido", async () => {
    await setShop({ phone: "4733330000", document: "", logoUrl: undefined });
    const order = await createFullOrder("orcamento");

    const { body } = await read(order.shareCode);

    expect(sortedKeys(body.order)).toEqual(["number", "status", "warrantyDays", "warrantySeal"]);
    expect(sortedKeys(body.shop)).toEqual(["document", "name", "phone"]);
    expect(body.order.warrantySeal.shopDocument).toBe("");
  });

  it("OS sem selo não traz warrantySeal", async () => {
    const { code } = await createNote();

    const { body } = await read(code);

    expect(sortedKeys(body.order)).toEqual(["number", "status", "warrantyDays"]);
  });
});

describe("comp. 2: canUnlock", () => {
  it.each([
    ["vazio", "", false],
    ["3 dígitos", "831", false],
    ["sem dígito", "sem telefone", false],
    ["4 dígitos", "8317", true],
  ])("telefone %s", async (_case, phone, expected) => {
    const { code } = await createNote(phone);

    const { body } = await read(code);

    expect(body.canUnlock).toBe(expected);
  });
});

describe("comp. 3 e 5: desbloqueio certo", () => {
  it("devolve o registro aberto, e o GET seguinte também", async () => {
    const { id, code } = await createNote();

    const unlocked = await reply(await tryDigits(code, RIGHT_DIGITS));
    const reread = await read(code);

    expect(unlocked.status).toBe(200);
    expect(unlocked.body).toEqual(reread.body);
    expect(sortedKeys(reread.body)).toEqual(["locked", "order", "shop", "updatedAt", "verified"]);
    expect(reread.body.locked).toBe(false);
    expect(reread.body.order).toMatchObject({
      id,
      customerName: "Cliente",
      customerPhone: "(47) •••••-8317",
      itemTitle: "Notebook",
      reportedIssue: "Não liga",
    });
  });
});

describe("comp. 6 e 7: o cookie da prova", () => {
  it("tem o nome com o código minúsculo, os atributos e a expiração de 30 dias", async () => {
    const { code } = await createNote();

    await openNote(code.toUpperCase());

    expect([...cookieJar.keys()]).toEqual([cookieName(code)]);
    const { value, options } = cookieJar.get(cookieName(code))!;
    expect(options).toMatchObject({ httpOnly: true, path: "/api/os", maxAge: 2592000 });
    expect(String(options.sameSite).toLowerCase()).toBe("lax");
    const [expiresAt, signature, ...rest] = value.split(".");
    expect(expiresAt).toBe(String(Date.parse(NOW) + THIRTY_DAYS_MS));
    expect(signature.length).toBeGreaterThanOrEqual(43);
    expect(rest).toEqual([]);
    expect(value).not.toContain(RIGHT_DIGITS);
  });

  it("em produção leva Secure", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SIGNING_SECRET", "assinatura-falsa-de-teste");
    vi.stubEnv("WARRANTY_SIGNING_SECRET", "garantia-falsa-de-teste");
    vi.stubEnv("DATA_ENCRYPTION_KEY", "cifra-falsa-de-teste");
    const { code } = await createNote();

    await openNote(code);

    expect(cookieJar.get(cookieName(code))!.options.secure).toBe(true);
    expect(await isLocked(code)).toBe(false);
  });
});

describe("comp. 8 e N3: quando a prova não vale", () => {
  it("vale até 30 dias e não depois", async () => {
    const { code } = await createNote();
    await openNote(code);

    vi.setSystemTime(new Date(Date.parse(NOW) + THIRTY_DAYS_MS - 1000));
    const before = await isLocked(code);
    vi.setSystemTime(new Date(Date.parse(NOW) + THIRTY_DAYS_MS + 1000));
    const after = await isLocked(code);

    expect(before).toBe(false);
    expect(after).toBe(true);
  });

  it.each<[string, (expiresAt: string, signature: string) => string]>([
    ["assinatura trocada", (exp, sig) => `${exp}.${sig.startsWith("a") ? "b" : "a"}${sig.slice(1)}`],
    ["expiração esticada", (exp, sig) => `${Number(exp) + 1000}.${sig}`],
    ["sem assinatura", (exp) => `${exp}.`],
    ["texto qualquer", () => "qualquer"],
    ["vazio", () => ""],
  ])("cookie com %s continua bloqueado", async (_case, forge) => {
    const { code } = await createNote();
    await openNote(code);
    const [expiresAt, signature] = cookieJar.get(cookieName(code))!.value.split(".");

    cookieJar.set(cookieName(code), { value: forge(expiresAt, signature), options: {} });

    expect(await isLocked(code)).toBe(true);
  });

  it("a prova da nota A não abre nem aprova a nota B com o mesmo telefone", async () => {
    const first = await createNote();
    const second = await createNote();
    await openNote(first.code);

    cookieJar.set(cookieName(second.code), cookieJar.get(cookieName(first.code))!);
    const locked = await isLocked(second.code);
    const approval = await approve(second.code);

    expect(locked).toBe(true);
    expect(approval.status).toBe(401);
    expect(await storedStatus(second.id)).toBe("orcamento");
  });

  it.each([
    ["com outro final bloqueia", "(47) 98765-1111", true],
    ["com o mesmo final continua aberta", "(11) 91234-8317", false],
  ])("telefone trocado %s", async (_case, phone, expected) => {
    const { code } = await createNote();
    await openNote(code);

    await setCustomerPhone(code, phone);

    expect(await isLocked(code)).toBe(expected);
  });
});

describe("comp. 9 a 12: recusas do desbloqueio", () => {
  it("números errados: 403, sem cookie e sem dados", async () => {
    const { code } = await createNote();

    const refused = await reply(await tryDigits(code, WRONG_DIGITS));

    expect(refused).toEqual({ status: 403, body: { error: WRONG_MESSAGE } });
    expect(cookieJar.size).toBe(0);
  });

  it.each<[string, unknown]>([
    ["campo ausente", {}],
    ["vazio", { phoneLastDigits: "" }],
    ["3 dígitos", { phoneLastDigits: "317" }],
    ["5 dígitos", { phoneLastDigits: "58317" }],
    ["com letra", { phoneLastDigits: "83a7" }],
    ["com espaço", { phoneLastDigits: " 8317" }],
    ["número", { phoneLastDigits: 8317 }],
    ["lista", { phoneLastDigits: ["8317"] }],
    ["null", { phoneLastDigits: null }],
    ["corpo null", null],
  ])("corpo com %s: 400", async (_case, body) => {
    const { code } = await createNote();

    const refused = await reply(await sendUnlock(code, body));

    expect(refused).toEqual({ status: 400, body: { error: FORMAT_MESSAGE } });
    expect(cookieJar.size).toBe(0);
  });

  it.each([
    ["vazio", ""],
    ["3 dígitos", "831"],
  ])("OS com telefone %s: 409", async (_case, phone) => {
    const { code } = await createNote(phone);

    const refused = await reply(await tryDigits(code, RIGHT_DIGITS));

    expect(refused).toEqual({ status: 409, body: { error: NO_PHONE_MESSAGE } });
  });

  it.each([
    ["curto", "abc1234"],
    ["longo", "a".repeat(17)],
    ["com ponto", "nota.0000001"],
  ])("código %s: 400, antes de olhar o corpo", async (_case, code) => {
    const refused = await reply(await sendUnlock(code, {}));

    expect(refused).toEqual({ status: 400, body: { error: "Código inválido." } });
  });

  it("código inexistente: 404, depois do corpo", async () => {
    const badBody = await reply(await sendUnlock("naoexiste234", {}));
    const missing = await reply(await tryDigits("naoexiste234", RIGHT_DIGITS));

    expect(badBody).toEqual({ status: 400, body: { error: FORMAT_MESSAGE } });
    expect(missing).toEqual({ status: 404, body: { error: "Ordem não encontrada." } });
  });

  it("origem diferente: 403, mesmo com os números certos", async () => {
    const { code } = await createNote();

    const refused = await reply(
      await sendUnlock(code, { phoneLastDigits: RIGHT_DIGITS }, { origin: "https://outro.invalid", host: "localhost" }),
    );

    expect(refused).toEqual({ status: 403, body: { error: "Origem não permitida." } });
    expect(cookieJar.size).toBe(0);
  });

  it("N4: os 4 números não vão para o log", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const { code } = await createNote();

    await tryDigits(code, "4829");
    await tryDigits(code, RIGHT_DIGITS);
    const logged = spies.flatMap((spy) => spy.mock.calls).map((call) => call.map(String).join(" ")).join("\n");

    expect(logged).not.toContain("4829");
    expect(logged).not.toContain(RIGHT_DIGITS);
  });
});

describe("comp. 17 e 18: aprovação", () => {
  it("sem prova: 401 e o banco não muda", async () => {
    const { id, code } = await createNote();

    const refused = await reply(await approve(code));

    expect(refused).toEqual({ status: 401, body: { error: APPROVE_MESSAGE } });
    expect(await storedStatus(id)).toBe("orcamento");
  });

  it("sem prova, a checagem vem depois do 404 e antes do 409", async () => {
    const { code } = await createNote(CUSTOMER_PHONE, "aprovada");

    const missing = await approve("naoexiste234");
    const alreadyApproved = await approve(code);

    expect(missing.status).toBe(404);
    expect(alreadyApproved.status).toBe(401);
  });

  it("OS sem telefone: 409 com a mensagem do item 11 e o banco não muda", async () => {
    const { id, code } = await createNote("");

    const refused = await reply(await approve(code));

    expect(refused).toEqual({ status: 409, body: { error: NO_PHONE_MESSAGE } });
    expect(await storedStatus(id)).toBe("orcamento");
  });

  it("com prova: aprova e devolve o registro aberto", async () => {
    const { id, code } = await createNote();
    await openNote(code);

    const approved = await reply(await approve(code));

    expect(approved.status).toBe(200);
    expect(approved.body.locked).toBe(false);
    expect(approved.body.order).toMatchObject({ status: "aprovada", customerName: "Cliente" });
    expect(await storedStatus(id)).toBe("aprovada");
  });

  it("prova expirada: 401", async () => {
    const { id, code } = await createNote();
    await openNote(code);
    vi.setSystemTime(new Date(Date.parse(NOW) + THIRTY_DAYS_MS + 1000));

    const response = await approve(code);

    expect(response.status).toBe(401);
    expect(await storedStatus(id)).toBe("orcamento");
  });

  it("corrida: telefone trocado no banco com o cache antigo recusa na hora", async () => {
    installFakeRedis();
    const { id, code } = await createNote();
    await openNote(code);
    await read(code);

    await setCustomerPhone(code, "(47) 98765-1111");
    const response = await approve(code);

    expect(response.status).toBe(401);
    expect(await storedStatus(id)).toBe("orcamento");
  });
});

describe("comp. 4: Cache-Control no-store", () => {
  async function cacheHeaders(responses: Promise<Response>[]) {
    const settled = await Promise.all(responses);
    return settled.map((response) => [response.status, response.headers.get("cache-control")]);
  }

  it("no GET, bloqueado, aberto e com erro", async () => {
    const { code } = await createNote();
    const get = (value: string) => GET(jsonRequest("GET"), routeFor("code", value));
    const locked = await cacheHeaders([get(code)]);
    await openNote(code);

    const others = await cacheHeaders([get(code), get("abc"), get("naoexiste234")]);

    expect([...locked, ...others]).toEqual([
      [200, "no-store"], [200, "no-store"], [400, "no-store"], [404, "no-store"],
    ]);
  });

  it("no PATCH, com erro e com sucesso", async () => {
    const { code } = await createNote();
    const withoutPhone = await createNote("");
    const foreign = jsonRequest("PATCH", { action: "approve" });
    foreign.headers.set("origin", "https://outro.invalid");
    foreign.headers.set("host", "localhost");

    const refused = await cacheHeaders([
      PATCH(foreign, routeFor("code", code)),
      PATCH(jsonRequest("PATCH", { action: "outra" }), routeFor("code", code)),
      approve("abc"),
      approve("naoexiste234"),
      approve(code),
      approve(withoutPhone.code),
    ]);
    await openNote(code);
    const approved = await cacheHeaders([approve(code)]);
    const repeated = await cacheHeaders([approve(code)]);

    expect([...refused, ...approved, ...repeated]).toEqual([
      [403, "no-store"], [400, "no-store"], [400, "no-store"], [404, "no-store"],
      [401, "no-store"], [409, "no-store"], [200, "no-store"], [409, "no-store"],
    ]);
  });

  it("no desbloqueio, com sucesso e com erro", async () => {
    const { code } = await createNote();
    const withoutPhone = await createNote("");

    const headers = await cacheHeaders([
      sendUnlock(code, {}, { origin: "https://outro.invalid", host: "localhost" }),
      sendUnlock("abc", {}),
      sendUnlock(code, {}),
      tryDigits("naoexiste234", RIGHT_DIGITS),
      tryDigits(withoutPhone.code, RIGHT_DIGITS),
      tryDigits(code, WRONG_DIGITS),
      tryDigits(code, RIGHT_DIGITS),
    ]);

    expect(headers).toEqual([
      [403, "no-store"], [400, "no-store"], [400, "no-store"], [404, "no-store"],
      [409, "no-store"], [403, "no-store"], [200, "no-store"],
    ]);
  });
});

describe("comp. 35: falha do banco na leitura da nota", () => {
  function failReads() {
    vi.spyOn(console, "error").mockImplementation(() => {});
    return interceptStatements(/SELECT[\s\S]*FROM\s+(service_orders|shops)/i, async () => {
      throw new Error("falha de teste");
    }, Infinity);
  }

  async function expectServerError(response: Response, message: string) {
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await reply(response)).toEqual({ status: 500, body: { error: message } });
  }

  it("no GET: 500, não 404", async () => {
    const { code } = await createNote();
    const failure = failReads();

    const response = await GET(jsonRequest("GET"), routeFor("code", code));

    expect(failure.hits).toBeGreaterThan(0);
    await expectServerError(response, "Erro ao carregar a ordem de serviço.");
  });

  it.each([
    ["sem cache", false],
    ["com a nota no cache", true],
  ])("no PATCH %s: 500 e o banco não muda", async (_case, cached) => {
    if (cached) installFakeRedis();
    const { id, code } = await createNote();
    await openNote(code);
    await read(code);
    const failure = failReads();

    const response = await approve(code);
    vi.restoreAllMocks();

    expect(failure.hits).toBeGreaterThan(0);
    await expectServerError(response, "Erro ao aprovar orçamento.");
    expect(await storedStatus(id)).toBe("orcamento");
  });

  it("no desbloqueio: 500, sem cookie", async () => {
    const { code } = await createNote();
    const failure = failReads();

    const response = await tryDigits(code, RIGHT_DIGITS);

    expect(failure.hits).toBeGreaterThan(0);
    await expectServerError(response, "Erro ao abrir a nota.");
    expect(cookieJar.size).toBe(0);
  });
});
