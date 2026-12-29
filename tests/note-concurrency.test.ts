import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as PATCH_ORDER } from "@/app/api/orders/[id]/route";
import { GET, PATCH } from "@/app/api/os/[code]/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { deleteFromR2ByUrl } from "@/lib/r2";
import { cookieJar } from "./support/cookie-jar";
import { interceptStatements } from "./support/database-interception";
import { installFakeRedis } from "./support/fake-redis";
import { CUSTOMER_PHONE, openNote, setCustomerPhone } from "./support/note-requests";
import { jsonRequest, routeFor } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";
import { insertStoredOrder } from "./support/stored-orders";

vi.mock("next/headers", async () => (await import("./support/cookie-jar")).nextHeadersDouble);
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  getAuthenticatedContext: vi.fn(),
}));
vi.mock("@/lib/r2", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/r2")>()),
  deleteFromR2ByUrl: vi.fn(),
}));

const NOW = "2026-12-29T12:00:00.000Z";
const NOTE_CHANGED = { status: 409, body: { error: "A nota mudou. Confira os valores e aprove de novo." } };
const NOT_WAITING = { status: 409, body: { error: "Esta ordem não está mais aguardando aprovação." } };
const ORDER_CHANGED = { status: 409, body: { error: "A OS mudou enquanto era salva. Tente de novo." } };
const ORDER_UPDATE = /^\s*UPDATE service_orders/i;
const OLD_PHOTO = "data:image/png;base64,QU5USUdB";
const NEW_PHOTO = "data:image/png;base64,Tk9WQQ==";

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shop: AuthenticatedContext;
let sequence = 0;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  shop = await database.createShopAccount("loja-a");
});

afterAll(() => database?.remove());

beforeEach(() => {
  cookieJar.clear();
  signInAs(shop);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.mocked(deleteFromR2ByUrl).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function createOpenedNote() {
  sequence += 1;
  const code = `corrida${String(sequence).padStart(5, "0")}`;
  const id = `os-${code}`;
  await insertStoredOrder({ id, shopId: shop.shop.id, shareCode: code, createdAt: NOW });
  await setCustomerPhone(code, CUSTOMER_PHONE);
  await openNote(code);
  return { id, code };
}

async function reply(response: Response) {
  return { status: response.status, body: await response.json() };
}

async function approve(code: string, updatedAt?: string) {
  return reply(await PATCH(jsonRequest("PATCH", { action: "approve", updatedAt }), routeFor("code", code)));
}

async function saveOrder(id: string, body: Record<string, unknown>) {
  return reply(await PATCH_ORDER(jsonRequest("PATCH", body), routeFor("id", id)));
}

async function seenVersion(code: string): Promise<string> {
  const response = await GET(jsonRequest("GET"), routeFor("code", code));
  return (await response.json()).updatedAt;
}

async function storedOrder(id: string): Promise<Record<string, unknown>> {
  const { row, photos } = await database.readStoredOrder(id);
  return { ...row!, photos };
}

async function touchOrder(id: string): Promise<void> {
  const { updated_at } = await storedOrder(id);
  await getDb()!.execute({
    sql: "UPDATE service_orders SET updated_at = ? WHERE id = ?",
    args: [new Date(Date.parse(String(updated_at)) + 1000).toISOString(), id],
  });
}

describe("comp. 31: aprovar a versão que o cliente viu", () => {
  it("versão igual à do banco aprova", async () => {
    const { id, code } = await createOpenedNote();

    const approved = await approve(code, await seenVersion(code));

    expect(approved.status).toBe(200);
    expect((await storedOrder(id)).status).toBe("aprovada");
  });

  it("versão velha depois de a loja mudar o preço: 409 sem gravar", async () => {
    const { id, code } = await createOpenedNote();
    const seen = await seenVersion(code);
    await saveOrder(id, { discount: 0 });
    const before = await storedOrder(id);

    const refused = await approve(code, seen);

    expect(refused).toEqual(NOTE_CHANGED);
    expect(await storedOrder(id)).toEqual(before);
  });

  it("a checagem do status vem antes da versão", async () => {
    const { id, code } = await createOpenedNote();
    await saveOrder(id, { status: "pronta" });

    const refused = await approve(code, "2000-01-01T00:00:00.000Z");

    expect(refused).toEqual(NOT_WAITING);
  });
});

describe("comp. 32: a loja grava entre a leitura e o UPDATE da aprovação", () => {
  const changes: [string, Record<string, unknown>][] = [
    ["o preço", { discount: 0 }],
    ["o telefone", { customerPhone: "(47) 98765-1111" }],
  ];

  describe.each(changes)("a loja troca %s", (_case, change) => {
    it.each([
      ["com", true],
      ["sem", false],
    ])("%s updatedAt no corpo: 409 e não aprova", async (_label, sendsVersion) => {
      const { id, code } = await createOpenedNote();
      const version = sendsVersion ? await seenVersion(code) : undefined;
      const race = interceptStatements(ORDER_UPDATE, () => saveOrder(id, change));

      const refused = await approve(code, version);

      expect(race.hits).toBe(1);
      expect(refused).toEqual(NOTE_CHANGED);
      expect((await storedOrder(id)).status).toBe("orcamento");
    });
  });

  it("se o status deixou de ser orcamento, vale o 409 atual", async () => {
    const { id, code } = await createOpenedNote();
    const race = interceptStatements(ORDER_UPDATE, () => saveOrder(id, { status: "cancelada" }));

    const refused = await approve(code);

    expect(race.hits).toBe(1);
    expect(refused).toEqual(NOT_WAITING);
    expect((await storedOrder(id)).status).toBe("cancelada");
  });
});

describe("comp. 34: o cliente aprova entre a leitura e o UPDATE da loja", () => {
  it("a aprovação e a edição ficam, no banco, na resposta e no cache", async () => {
    const redis = installFakeRedis();
    const { id, code } = await createOpenedNote();
    const race = interceptStatements(ORDER_UPDATE, () => approve(code));

    const saved = await saveOrder(id, { technicalNotes: "Trocar o cabo" });

    expect(race.hits).toBe(1);
    expect(saved.status).toBe(200);
    expect(saved.body.order).toMatchObject({ status: "aprovada", technicalNotes: "Trocar o cabo" });
    expect(await storedOrder(id)).toMatchObject({ status: "aprovada", technical_notes: "Trocar o cabo" });
    expect(JSON.parse(redis.store.get(`osfacil:v2:${code}`)!).order.status).toBe("aprovada");
  });

  it("se o corpo da edição trouxer status, ele vale", async () => {
    const { id, code } = await createOpenedNote();
    const race = interceptStatements(ORDER_UPDATE, () => approve(code));

    const saved = await saveOrder(id, { status: "cancelada" });

    expect(race.hits).toBe(1);
    expect(saved.status).toBe(200);
    expect((await storedOrder(id)).status).toBe("cancelada");
  });
});

describe("comp. 34: conflitos seguidos", () => {
  it("2 conflitos: a terceira gravação vale", async () => {
    const { id } = await createOpenedNote();
    const race = interceptStatements(ORDER_UPDATE, () => touchOrder(id), 2);

    const saved = await saveOrder(id, { technicalNotes: "Trocar o cabo" });

    expect(race.hits).toBe(2);
    expect(saved.status).toBe(200);
    expect((await storedOrder(id)).technical_notes).toBe("Trocar o cabo");
  });

  it("conflito sempre: 409, sem mudar a OS, as fotos, o cache e o R2", async () => {
    const redis = installFakeRedis();
    const { id, code } = await createOpenedNote();
    await saveOrder(id, { photos: [OLD_PHOTO] });
    redis.reset();
    vi.mocked(deleteFromR2ByUrl).mockClear();
    const race = interceptStatements(ORDER_UPDATE, () => touchOrder(id), Infinity);

    const refused = await saveOrder(id, { technicalNotes: "Trocar o cabo", photos: [NEW_PHOTO] });

    const stored = await storedOrder(id);
    expect(race.hits).toBe(3);
    expect(refused).toEqual(ORDER_CHANGED);
    expect(stored.technical_notes).toBeNull();
    expect(stored.photos).toEqual([OLD_PHOTO]);
    expect(redis.commands.filter(([name, key]) => name === "SET" && String(key).includes(code))).toEqual([]);
    expect(deleteFromR2ByUrl).not.toHaveBeenCalled();
  });

  it("gravação aceita troca as fotos e limpa a antiga no R2", async () => {
    const { id } = await createOpenedNote();
    await saveOrder(id, { photos: [OLD_PHOTO] });

    const saved = await saveOrder(id, { photos: [NEW_PHOTO] });

    expect(saved.status).toBe(200);
    expect((await storedOrder(id)).photos).toEqual([NEW_PHOTO]);
    expect(deleteFromR2ByUrl).toHaveBeenCalledWith(OLD_PHOTO, shop.shop.id);
  });
});

describe("comp. 34: updated_at sempre muda", () => {
  it("duas gravações no mesmo milissegundo somam 1 ms cada", async () => {
    const { id } = await createOpenedNote();

    await saveOrder(id, {});
    const first = (await storedOrder(id)).updated_at;
    await saveOrder(id, {});
    const second = (await storedOrder(id)).updated_at;

    expect(first).toBe("2026-12-29T12:00:00.001Z");
    expect(second).toBe("2026-12-29T12:00:00.002Z");
  });
});
