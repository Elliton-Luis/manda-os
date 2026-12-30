import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as POST_ORDER } from "@/app/api/orders/route";
import { GET as GET_PUBLIC } from "@/app/api/os/[code]/route";
import { PUT } from "@/app/api/shop/route";
import type { AuthenticatedContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { WarrantySeal } from "@/types/os";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { openNote, CUSTOMER_PHONE, setCustomerPhone } from "./support/note-requests";
import { jsonRequest, routeFor } from "./support/route-requests";
import { createTemporaryDatabase, signInAs } from "./support/shop-database";
import { insertStoredOrder, signStoredSeal } from "./support/stored-orders";

vi.mock("next/headers", async () => (await import("./support/cookie-jar")).nextHeadersDouble);
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  getAuthenticatedContext: vi.fn(),
}));

const OLD = { name: "Loja Antiga", document: "11.111.111/0001-11" };
const NEW_NAME = "Loja Nova";

let database: Awaited<ReturnType<typeof createTemporaryDatabase>>;
let shopA: AuthenticatedContext;
let shopB: AuthenticatedContext;
let sequence = 0;

beforeAll(async () => {
  database = await createTemporaryDatabase();
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
  shopA = await database.createShopAccount("loja-a");
  shopB = await database.createShopAccount("loja-b");
});

afterAll(() => database?.remove());

beforeEach(async () => {
  vi.restoreAllMocks();
  await getDb()!.execute("DELETE FROM service_orders");
  for (const account of [shopA, shopB]) {
    Object.assign(account.shop, OLD);
    await getDb()!.execute({
      sql: "UPDATE shops SET name = ?, document = ? WHERE id = ?",
      args: [OLD.name, OLD.document, account.shop.id],
    });
  }
  signInAs(shopA);
});

async function insertOrder(account: AuthenticatedContext, seal?: (code: string) => WarrantySeal) {
  sequence += 1;
  const shareCode = `codigo${String(sequence).padStart(6, "0")}`;
  const id = `os-${sequence}`;
  const stored = (seal ?? ((code) => signStoredSeal(code, OLD)))(shareCode);
  await insertStoredOrder({ id, shopId: account.shop.id, shareCode, seal: stored });
  await setCustomerPhone(shareCode, CUSTOMER_PHONE);
  return { id, shareCode, seal: stored };
}

async function storedSealText(id: string): Promise<string> {
  return String((await database.readStoredOrder(id)).row!.warranty_seal_json);
}

async function saveShop(change: Record<string, unknown>) {
  return PUT(jsonRequest("PUT", { ...OLD, ...change }));
}

async function readPublic(shareCode: string) {
  await openNote(shareCode);
  const response = await GET_PUBLIC(jsonRequest("GET"), routeFor("code", shareCode));
  expect(response.status).toBe(200);
  const record = await response.json();
  expect(record.locked).toBe(false);
  return record;
}

describe("comp. 13: troca do nome ou do documento", () => {
  it.each([
    ["do nome", { name: NEW_NAME }],
    ["do documento", { document: "" }],
  ])("a troca %s grava os dados anteriores no selo antigo, sem mudar a assinatura", async (_case, change) => {
    const order = await insertOrder(shopA);

    const response = await saveShop(change);

    expect(response.status).toBe(200);
    expect(JSON.parse(await storedSealText(order.id))).toEqual({
      ...order.seal,
      shopName: OLD.name,
      shopDocument: OLD.document,
    });
  });

  it("sem troca de nome nem de documento, o selo antigo não muda", async () => {
    const order = await insertOrder(shopA);

    const response = await saveShop({ phone: "11999990000" });

    expect(response.status).toBe(200);
    expect(await storedSealText(order.id)).toBe(JSON.stringify(order.seal));
  });

  it("selo que já não conferia e selo com shopName ficam como estão", async () => {
    const stale = await insertOrder(shopA, (code) => signStoredSeal(code, { name: "Outra", document: "" }));
    const named = await insertOrder(shopA, (code) => ({
      ...signStoredSeal(code, { name: "Primeira", document: "" }),
      shopName: "Primeira",
      shopDocument: "",
    }));

    const response = await saveShop({ name: NEW_NAME });

    expect(response.status).toBe(200);
    expect(await storedSealText(stale.id)).toBe(JSON.stringify(stale.seal));
    expect(await storedSealText(named.id)).toBe(JSON.stringify(named.seal));
  });

  it("N3: a troca da loja A não altera selo da loja B", async () => {
    const order = await insertOrder(shopB);

    const response = await saveShop({ name: NEW_NAME });

    expect(response.status).toBe(200);
    expect(await storedSealText(order.id)).toBe(JSON.stringify(order.seal));
  });

  it("se a gravação do selo falhar, a troca do nome também não vale", async () => {
    const order = await insertOrder(shopA);
    await getDb()!.execute(`CREATE TRIGGER fail_seal BEFORE UPDATE OF warranty_seal_json
      ON service_orders BEGIN SELECT RAISE(ABORT, 'falha de teste'); END`);
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await saveShop({ name: NEW_NAME });
    await getDb()!.execute("DROP TRIGGER fail_seal");
    const shop = await getDb()!.execute({ sql: "SELECT name FROM shops WHERE id = ?", args: [shopA.shop.id] });

    expect(response.status).toBe(500);
    expect(shop.rows[0].name).toBe(OLD.name);
    expect(await storedSealText(order.id)).toBe(JSON.stringify(order.seal));
  });

  it("corrida: selo que ganhou shopName antes da gravação não é sobrescrito", async () => {
    const order = await insertOrder(shopA);
    const concurrent = JSON.stringify({ ...order.seal, shopName: "Edição", shopDocument: "" });
    const db = getDb()!;
    const originalBatch = db.batch.bind(db);
    const batch = vi.spyOn(db, "batch").mockImplementation(async (statements, mode) => {
      await db.execute({
        sql: "UPDATE service_orders SET warranty_seal_json = ? WHERE id = ?",
        args: [concurrent, order.id],
      });
      return originalBatch(statements, mode);
    });

    const response = await saveShop({ name: NEW_NAME });

    expect(response.status).toBe(200);
    expect(batch).toHaveBeenCalledWith(expect.any(Array), "write");
    expect(await storedSealText(order.id)).toBe(concurrent);
  });
});

describe("comp. 14: nota emitida antes da troca", () => {
  it("continua verificada com selo antigo e com selo novo", async () => {
    const legacy = await insertOrder(shopA);
    const created = await POST_ORDER(
      jsonRequest("POST", { customerName: "Cliente", itemTitle: "Notebook", reportedIssue: "Não liga", customerPhone: CUSTOMER_PHONE }),
    );
    const { shareCode } = (await created.json()).order;

    await saveShop({ name: NEW_NAME, document: "22" });

    expect((await readPublic(legacy.shareCode)).verified).toBe(true);
    expect((await readPublic(shareCode)).verified).toBe(true);
  });

  it.each([
    ["no nome", "UPDATE service_orders SET customer_name = 'Outro' WHERE id = ?"],
    ["no item", "UPDATE service_orders SET item_title = 'Celular' WHERE id = ?"],
    ["no valor", "UPDATE service_orders SET discount = 0 WHERE id = ?"],
  ])("N4: alteração direta no banco %s não passa depois da troca", async (_case, sql) => {
    const order = await insertOrder(shopA);
    await saveShop({ name: NEW_NAME });

    await getDb()!.execute({ sql, args: [order.id] });

    expect((await readPublic(order.shareCode)).verified).toBe(false);
  });
});
