import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PATCH } from "@/app/api/os/[code]/route";
import { getDb } from "@/lib/db";
import { deleteSharedOrder, getSharedOrder, saveSharedOrder, type StoredShareRecord } from "@/lib/kv";
import { installFakeRedis, type RedisFailure } from "./support/fake-redis";
import { openNote, setCustomerPhone, CUSTOMER_PHONE } from "./support/note-requests";
import { jsonRequest, routeFor } from "./support/route-requests";
import { createTemporaryDatabase } from "./support/shop-database";
import { insertStoredOrder } from "./support/stored-orders";

vi.mock("next/headers", async () => (await import("./support/cookie-jar")).nextHeadersDouble);
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  getAuthenticatedContext: vi.fn(),
}));

const CODE = "AbcdEfgh2345";
const V1_KEY = "osfacil:v1:abcdefgh2345";
const V2_KEY = "osfacil:v2:abcdefgh2345";

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let redis: ReturnType<typeof installFakeRedis>;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  redis = installFakeRedis();
  const account = await database.createShopAccount("loja-a");
  await insertStoredOrder({ id: "os-1", shopId: account.shop.id, shareCode: CODE.toLowerCase() });
  await setCustomerPhone(CODE, CUSTOMER_PHONE);
  await openNote(CODE);
});

afterAll(() => {
  vi.unstubAllGlobals();
  database?.remove();
});

beforeEach(async () => {
  redis.reset();
  await getDb()!.execute("UPDATE service_orders SET status = 'orcamento'");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function buildRecord(customerName: string): StoredShareRecord {
  return {
    order: {
      id: "os-1",
      shareCode: CODE,
      number: 1001,
      createdAt: "2026-10-01T12:00:00.000Z",
      updatedAt: "2026-10-01T12:00:00.000Z",
      status: "orcamento",
      customerName,
      customerPhone: "",
      itemTitle: "Notebook",
      reportedIssue: "Não liga",
      items: [],
      discount: 0,
      warrantyDays: 90,
      paid: false,
    },
    shop: { name: "Loja", phone: "", address: "", document: "", terms: "" },
    ownerTokenHash: "hash",
    updatedAt: "2026-10-01T12:00:00.000Z",
  };
}

function expireRedisTimeoutAtOnce() {
  return vi
    .spyOn(AbortSignal, "timeout")
    .mockImplementation(() => AbortSignal.abort(new DOMException("tempo esgotado", "TimeoutError")));
}

async function readOrder() {
  const response = await GET(jsonRequest("GET"), routeFor("code", CODE));
  return { status: response.status, body: await response.json() };
}

async function approve() {
  return PATCH(jsonRequest("PATCH", { action: "approve" }), routeFor("code", CODE));
}

async function storedStatus() {
  return (await database.readStoredOrder("os-1")).row!.status;
}

describe("comp. 16: falha do Redis com o banco", () => {
  it.each<RedisFailure>(["rejected", "http-500"])("falha %s: null, e a rota lê o banco", async (failure) => {
    redis.failCommands(failure, "GET", "SET", "EVAL");

    const cached = await getSharedOrder(CODE);
    const response = await readOrder();

    expect(cached).toBeNull();
    expect(response.status).toBe(200);
    expect(response.body.order.customerName).toBe("Cliente");
  });

  it("toda chamada tem limite de 2 segundos, e o tempo esgotado conta como falha", async () => {
    const timeout = expireRedisTimeoutAtOnce();

    const cached = await getSharedOrder(CODE);
    const response = await readOrder();

    expect(cached).toBeNull();
    expect(response.status).toBe(200);
    expect(timeout).toHaveBeenCalledWith(2000);
    expect(redis.signals.every((signal) => signal?.aborted)).toBe(true);
  });

  it("a OS e a loja vêm de um único batch de leitura", async () => {
    const batch = vi.spyOn(getDb()!, "batch");

    await readOrder();

    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith(expect.any(Array), "read");
  });
});

describe("comp. 17: aprovar com o Redis fora", () => {
  it.each([
    ["na leitura", ["GET"]],
    ["na gravação", ["SET"]],
    ["em tudo", ["GET", "SET", "EVAL"]],
  ])("falha %s: responde 200 e o banco fica aprovada", async (_case, commands) => {
    redis.failCommands("rejected", ...commands);

    const response = await approve();

    expect(response.status).toBe(200);
    expect(await storedStatus()).toBe("aprovada");
  });

  it("corrida: a segunda aprovação responde 409", async () => {
    await approve();

    const second = await approve();

    expect(second.status).toBe(409);
  });
});

describe("comp. 18 e 19: chaves e prazos", () => {
  it("com o banco, grava na chave v2 por 60 segundos", async () => {
    await saveSharedOrder(CODE, buildRecord("Novo"));

    expect(redis.commands).toEqual([["SET", V2_KEY, expect.any(String), "EX", 60]]);
  });

  it("com o banco, lê só a chave v2", async () => {
    redis.store.set(V1_KEY, JSON.stringify(buildRecord("Velho")));
    const fromOldKey = await getSharedOrder(CODE);
    redis.store.set(V2_KEY, JSON.stringify(buildRecord("Novo")));

    const fromNewKey = await getSharedOrder(CODE);

    expect(fromOldKey).toBeNull();
    expect(fromNewKey?.order.customerName).toBe("Novo");
  });

  it("sem o banco, grava na v1 por 180 dias e lê só a v1", async () => {
    vi.stubEnv("TURSO_DATABASE_URL", "");
    redis.store.set(V2_KEY, JSON.stringify(buildRecord("Do banco")));
    const fromOtherMode = await getSharedOrder(CODE);

    await saveSharedOrder(CODE, buildRecord("Local"));
    const read = await getSharedOrder(CODE);

    expect(fromOtherMode).toBeNull();
    expect(redis.commands).toContainEqual(["SET", V1_KEY, expect.any(String), "EX", 15552000]);
    expect(read?.order.customerName).toBe("Local");
  });

  it("sem o banco, a falha do Redis continua a dar erro", async () => {
    vi.stubEnv("TURSO_DATABASE_URL", "");
    redis.failCommands("rejected", "GET");

    await expect(getSharedOrder(CODE)).rejects.toThrow();
  });

  it("com o banco e sem Redis configurado, não há cache em memória", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    await saveSharedOrder(CODE, buildRecord("Memória"));

    const read = await getSharedOrder(CODE);

    expect(read).toBeNull();
    expect(redis.commands).toEqual([]);
  });

  it("comp. 19: apaga as chaves v1 e v2", async () => {
    redis.store.set(V1_KEY, "{}");
    redis.store.set(V2_KEY, "{}");

    await deleteSharedOrder(CODE);

    expect([...redis.store.keys()]).toEqual([]);
  });
});
