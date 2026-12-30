import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as PATCH_ORDER } from "@/app/api/orders/[id]/route";
import { POST as SHARE_ORDER } from "@/app/api/os/route";
import { GET, PATCH } from "@/app/api/os/[code]/route";
import { getAuthenticatedContext, type AuthenticatedContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { cookieJar } from "./support/cookie-jar";
import { interceptStatements } from "./support/database-interception";
import { installFakeRedis } from "./support/fake-redis";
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

const NOW = Date.parse("2026-12-29T12:00:00.000Z");
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WAIT = { status: 429, body: { error: "Muitas tentativas. Aguarde 15 minutos." } };
const TOMORROW = { status: 429, body: { error: "Muitas tentativas. Tente novamente amanhã." } };
const TOO_MANY = { status: 429, body: { error: "Muitas requisições. Tente novamente em instantes." } };

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shopA: AuthenticatedContext;
let shopB: AuthenticatedContext;
let sequence = 0;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  shopA = await database.createShopAccount("loja-a");
  shopB = await database.createShopAccount("loja-b");
});

afterAll(() => database?.remove());

beforeEach(() => {
  cookieJar.clear();
  signInAs(shopA);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function nextCode(): string {
  sequence += 1;
  return `tentativa${String(sequence).padStart(4, "0")}`;
}

async function createNote(code = nextCode(), phone = CUSTOMER_PHONE) {
  const id = `os-${code}`;
  await insertStoredOrder({ id, shopId: shopA.shop.id, shareCode: code });
  await setCustomerPhone(code, phone);
  return { id, code };
}

async function reply(response: Response) {
  return { status: response.status, body: await response.json() };
}

/** Um pedido depois do outro, cada um de um IP diferente. */
async function statusesOf(code: string, digits: string, times: number): Promise<number[]> {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < times; attempt += 1) {
    statuses.push((await tryDigits(code, digits)).status);
  }
  return statuses;
}

function repeated(status: number, times: number): number[] {
  return Array<number>(times).fill(status);
}

/** Gasta as 20 tentativas do dia e deixa as 5 dos 15 minutos gastas. */
async function lockBothLimits(code: string): Promise<void> {
  expect(await statusesOf(code, RIGHT_DIGITS, 15)).toEqual(repeated(200, 15));
  expect(await statusesOf(code, WRONG_DIGITS, 5)).toEqual(repeated(403, 5));
  cookieJar.clear();
}

async function saveOrder(id: string, body: Record<string, unknown> = {}) {
  return PATCH_ORDER(jsonRequest("PATCH", body), routeFor("id", id));
}

describe("comp. 13: 5 tentativas a cada 15 minutos", () => {
  it("a 6ª é recusada mesmo com os números certos, até passarem 15 minutos", async () => {
    const { code } = await createNote();
    const firstFive = await statusesOf(code, WRONG_DIGITS, 5);

    const sixth = await reply(await tryDigits(code, RIGHT_DIGITS));
    vi.setSystemTime(new Date(NOW + FIFTEEN_MINUTES_MS - 1000));
    const justBefore = await reply(await tryDigits(code, RIGHT_DIGITS));
    vi.setSystemTime(new Date(NOW + FIFTEEN_MINUTES_MS + 1000));
    const after = await tryDigits(code, RIGHT_DIGITS);

    expect(firstFive).toEqual(repeated(403, 5));
    expect(sixth).toEqual(WAIT);
    expect(justBefore).toEqual(WAIT);
    expect(after.status).toBe(200);
  });

  it("maiúsculas e minúsculas do código dividem a contagem", async () => {
    const { code } = await createNote();
    const upper = code.toUpperCase();
    const mixed = `T${code.slice(1)}`;
    const spellings = [code, upper, mixed, code, upper];
    const statuses: number[] = [];
    for (const spelling of spellings) statuses.push((await tryDigits(spelling, WRONG_DIGITS)).status);

    const sixth = await reply(await tryDigits(mixed, RIGHT_DIGITS));

    expect(statuses).toEqual(repeated(403, 5));
    expect(sixth).toEqual(WAIT);
  });

  it("o acerto zera a contagem", async () => {
    const { code } = await createNote();
    await statusesOf(code, WRONG_DIGITS, 4);
    await openNote(code);

    const statuses = await statusesOf(code, WRONG_DIGITS, 6);

    expect(statuses).toEqual([...repeated(403, 5), 429]);
  });

  it("corrida: 8 tentativas ao mesmo tempo contam uma vez cada", async () => {
    const { code } = await createNote();

    const responses = await Promise.all(Array.from({ length: 8 }, () => tryDigits(code, WRONG_DIGITS)));

    expect(responses.map((response) => response.status).sort()).toEqual([...repeated(403, 5), ...repeated(429, 3)]);
  });

  it("a contagem de uma nota não trava outra", async () => {
    const first = await createNote();
    const second = await createNote();
    await statusesOf(first.code, WRONG_DIGITS, 6);

    const response = await tryDigits(second.code, RIGHT_DIGITS);

    expect(response.status).toBe(200);
  });
});

describe("comp. 14: 20 tentativas a cada 24 horas", () => {
  it("conta os acertos, recusa a 21ª e libera depois de 24 horas", async () => {
    const { code } = await createNote();
    const twenty = await statusesOf(code, RIGHT_DIGITS, 20);

    const next = await reply(await tryDigits(code.toUpperCase(), RIGHT_DIGITS));
    vi.setSystemTime(new Date(NOW + DAY_MS - 1000));
    const justBefore = await reply(await tryDigits(code, RIGHT_DIGITS));
    vi.setSystemTime(new Date(NOW + DAY_MS + 1000));
    const after = await tryDigits(code, RIGHT_DIGITS);

    expect(twenty).toEqual(repeated(200, 20));
    expect(next).toEqual(TOMORROW);
    expect(justBefore).toEqual(TOMORROW);
    expect(after.status).toBe(200);
  });

  it("o pedido barrado pelo limite de 15 minutos não conta nas 24 horas", async () => {
    const { code } = await createNote();
    await statusesOf(code, WRONG_DIGITS, 5);
    const blocked = await statusesOf(code, WRONG_DIGITS, 30);
    vi.setSystemTime(new Date(NOW + FIFTEEN_MINUTES_MS + 1000));

    const remaining = await statusesOf(code, RIGHT_DIGITS, 15);
    const next = await reply(await tryDigits(code, RIGHT_DIGITS));

    expect(blocked).toEqual(repeated(429, 30));
    expect(remaining).toEqual(repeated(200, 15));
    expect(next).toEqual(TOMORROW);
  });
});

describe("ordem das checagens: o que para antes dos limites por código não conta", () => {
  it("corpo inválido e origem diferente", async () => {
    const { code } = await createNote();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await sendUnlock(code, { phoneLastDigits: "12" });
      await sendUnlock(code, { phoneLastDigits: WRONG_DIGITS }, { origin: "https://outro.invalid", host: "localhost" });
    }

    const statuses = await statusesOf(code, WRONG_DIGITS, 6);

    expect(statuses).toEqual([...repeated(403, 5), 429]);
  });

  it("OS inexistente", async () => {
    const code = nextCode();
    const missing = await statusesOf(code, WRONG_DIGITS, 22);
    await createNote(code);

    const statuses = await statusesOf(code, WRONG_DIGITS, 6);

    expect(missing).toEqual(repeated(404, 22));
    expect(statuses).toEqual([...repeated(403, 5), 429]);
  });

  it("OS sem telefone", async () => {
    const { code } = await createNote(nextCode(), "");
    const withoutPhone = await statusesOf(code, WRONG_DIGITS, 22);
    await setCustomerPhone(code, CUSTOMER_PHONE);

    const statuses = await statusesOf(code, WRONG_DIGITS, 6);

    expect(withoutPhone).toEqual(repeated(409, 22));
    expect(statuses).toEqual([...repeated(403, 5), 429]);
  });
});

describe("comp. 15: 30 pedidos por IP por minuto", () => {
  const FOREIGN = { origin: "https://outro.invalid", host: "localhost" };

  it("conta todo pedido de mesma origem e libera depois de 1 minuto", async () => {
    const from = { "x-real-ip": "198.51.100.1" };
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 30; attempt += 1) {
      statuses.push((await sendUnlock("abc", {}, from)).status);
    }

    const next = await reply(await sendUnlock("abc", {}, from));
    const foreign = await sendUnlock("abc", {}, { ...from, ...FOREIGN });
    vi.setSystemTime(new Date(NOW + 61_000));
    const later = await sendUnlock("abc", {}, from);

    expect(statuses).toEqual(repeated(400, 30));
    expect(next).toEqual(TOO_MANY);
    expect(foreign.status).toBe(403);
    expect(later.status).toBe(400);
  });

  it("pedido de outra origem não conta", async () => {
    const from = { "x-real-ip": "198.51.100.2" };
    for (let attempt = 0; attempt < 35; attempt += 1) {
      await sendUnlock("abc", {}, { ...from, ...FOREIGN });
    }

    const response = await sendUnlock("abc", {}, from);

    expect(response.status).toBe(400);
  });
});

describe("comp. 16: bloqueio por tentativas", () => {
  it("não afeta quem já tem prova válida", async () => {
    const { code } = await createNote();
    await openNote(code);
    await statusesOf(code, WRONG_DIGITS, 6);

    const read = await reply(await GET(jsonRequest("GET"), routeFor("code", code)));
    const approval = await PATCH(jsonRequest("PATCH", { action: "approve" }), routeFor("code", code));

    expect(read.body.locked).toBe(false);
    expect(approval.status).toBe(200);
  });

  it("a edição da loja sem mudança ({}) zera as duas contagens", async () => {
    const { id, code } = await createNote();
    await lockBothLimits(code);
    const locked = await reply(await tryDigits(code, RIGHT_DIGITS));

    const saved = await saveOrder(id);
    const statuses = await statusesOf(code, WRONG_DIGITS, 5);
    const unlocked = await tryDigits(code, RIGHT_DIGITS);

    expect(locked).toEqual(WAIT);
    expect(saved.status).toBe(200);
    expect(statuses).toEqual(repeated(403, 5));
    expect(unlocked.status).toBe(429);
  });

  it("depois da edição, a nota travada pelo dia volta a abrir", async () => {
    const { id, code } = await createNote();
    await statusesOf(code, RIGHT_DIGITS, 20);
    const locked = await reply(await tryDigits(code, RIGHT_DIGITS));

    await saveOrder(id);
    const unlocked = await tryDigits(code, RIGHT_DIGITS);

    expect(locked).toEqual(TOMORROW);
    expect(unlocked.status).toBe(200);
  });

  it.each<[number, string, () => void]>([
    [401, "sem sessão", () => vi.mocked(getAuthenticatedContext).mockResolvedValue(null)],
    [402, "com a conta pausada", () => signInAs({ ...shopA, shop: { ...shopA.shop, planStatus: "paused" } })],
    [404, "de outra loja", () => signInAs(shopB)],
  ])("edição recusada com %i (%s) não zera nada", async (status, _case, refuse) => {
    const { id, code } = await createNote();
    await lockBothLimits(code);

    refuse();
    const saved = await saveOrder(id);
    const stillWaiting = await reply(await tryDigits(code, RIGHT_DIGITS));
    vi.setSystemTime(new Date(NOW + FIFTEEN_MINUTES_MS + 1000));
    const stillLocked = await reply(await tryDigits(code, RIGHT_DIGITS));

    expect(saved.status).toBe(status);
    expect(stillWaiting).toEqual(WAIT);
    expect(stillLocked).toEqual(TOMORROW);
  });
});

async function storedCounts(): Promise<number[]> {
  const result = await getDb()!.execute("SELECT count FROM note_access_attempts ORDER BY count");
  return result.rows.map((row) => Number(row.count));
}

async function clearStoredCounts(): Promise<void> {
  await getDb()!.execute("DELETE FROM note_access_attempts");
}

describe("comp. 29: contagem no banco", () => {
  it("sobrevive ao apagamento da memória (outra instância do servidor)", async () => {
    const { code } = await createNote();
    await statusesOf(code, WRONG_DIGITS, 5);
    vi.resetModules();
    const fresh = await import("@/app/api/os/[code]/access/route");

    const response = await reply(
      await fresh.POST(jsonRequest("POST", { phoneLastDigits: RIGHT_DIGITS }), routeFor("code", code)),
    );

    expect(response).toEqual(WAIT);
  });

  it("com o Redis fora do ar, conta no banco", async () => {
    const redis = installFakeRedis();
    redis.failCommands("rejected", "EVAL", "GET", "SET", "DEL");
    await clearStoredCounts();
    const { code } = await createNote();

    const statuses = await statusesOf(code, WRONG_DIGITS, 6);

    expect(statuses).toEqual([...repeated(403, 5), 429]);
    expect(await storedCounts()).toEqual([5, 6]);
  });

  it("o Redis não participa das contagens da nota", async () => {
    const redis = installFakeRedis();
    const { code } = await createNote();

    await statusesOf(code, WRONG_DIGITS, 2);
    await openNote(code);
    const withCode = redis.commands.filter(
      (command) => (command[0] === "EVAL" || command[0] === "DEL") && JSON.stringify(command).includes(code),
    );

    expect(withCode).toEqual([]);
  });

  it("a janela começa na primeira tentativa, e a vencida reinicia em 1", async () => {
    await clearStoredCounts();
    const { code } = await createNote();
    await statusesOf(code, WRONG_DIGITS, 1);
    vi.setSystemTime(new Date(NOW + FIFTEEN_MINUTES_MS - 60_000));
    await statusesOf(code, WRONG_DIGITS, 4);
    vi.setSystemTime(new Date(NOW + FIFTEEN_MINUTES_MS + 1000));

    const response = await tryDigits(code, WRONG_DIGITS);

    expect(response.status).toBe(403);
    expect(await storedCounts()).toEqual([1, 6]);
  });

  it("apaga as linhas vencidas, mesmo as de outra nota", async () => {
    await clearStoredCounts();
    const first = await createNote();
    const second = await createNote();
    await statusesOf(first.code, WRONG_DIGITS, 3);
    vi.setSystemTime(new Date(NOW + DAY_MS + 1000));

    await statusesOf(second.code, WRONG_DIGITS, 1);

    expect(await storedCounts()).toEqual([1, 1]);
  });
});

describe("comp. 30: falha do banco na contagem", () => {
  it.each([
    ["certos", RIGHT_DIGITS],
    ["errados", WRONG_DIGITS],
  ])("com os números %s: 500, sem comparar", async (_case, digits) => {
    const { code } = await createNote();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = interceptStatements(/note_access_attempts/i, async () => {
      throw new Error("falha de teste");
    }, Infinity);

    const response = await tryDigits(code, digits);

    expect(failure.hits).toBeGreaterThan(0);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await reply(response)).toEqual({ status: 500, body: { error: "Erro ao abrir a nota." } });
    expect(cookieJar.size).toBe(0);
  });

  it("se zerar falhar, o desbloqueio e a edição respondem 200", async () => {
    const { id, code } = await createNote();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = interceptStatements(/DELETE\s+FROM\s+note_access_attempts\s+WHERE\s+bucket/i, async () => {
      throw new Error("falha de teste");
    }, Infinity);

    const unlocked = await tryDigits(code, RIGHT_DIGITS);
    const saved = await saveOrder(id);

    expect(failure.hits).toBeGreaterThanOrEqual(2);
    expect(unlocked.status).toBe(200);
    expect(saved.status).toBe(200);
  });
});

describe("comp. 29: sem o banco, vale o Redis ou a memória", () => {
  async function shareNoteWithoutDatabase() {
    vi.stubEnv("TURSO_DATABASE_URL", "");
    const order = { id: "os-local", customerName: "Cliente", itemTitle: "Notebook", customerPhone: CUSTOMER_PHONE };
    const response = await SHARE_ORDER(jsonRequest("POST", { order, shop: { name: "Loja" } }));
    expect(response.status).toBe(200);
    return String((await response.json()).code);
  }

  it("o acerto zera a contagem de 15 minutos no Redis, não a de 24 horas", async () => {
    installFakeRedis();
    const code = await shareNoteWithoutDatabase();
    await statusesOf(code, WRONG_DIGITS, 4);
    await openNote(code);

    const statuses = await statusesOf(code, WRONG_DIGITS, 5);
    vi.setSystemTime(new Date(NOW + FIFTEEN_MINUTES_MS + 1000));
    const sixth = await reply(await tryDigits(code, WRONG_DIGITS));

    expect(statuses).toEqual(repeated(403, 5));
    expect(sixth).toEqual(WAIT);
  });

  it("com o Redis sem contar, o acerto zera também a contagem em memória", async () => {
    const redis = installFakeRedis();
    redis.failCommands("rejected", "EVAL");
    const code = await shareNoteWithoutDatabase();
    await statusesOf(code, WRONG_DIGITS, 4);
    await openNote(code);

    const statuses = await statusesOf(code, WRONG_DIGITS, 6);

    expect(statuses).toEqual([...repeated(403, 5), 429]);
  });

  it("se zerar no Redis falhar, o desbloqueio responde 200", async () => {
    const redis = installFakeRedis();
    redis.failCommands("rejected", "DEL");
    const code = await shareNoteWithoutDatabase();

    const unlocked = await tryDigits(code, RIGHT_DIGITS);

    expect(unlocked.status).toBe(200);
  });
});
