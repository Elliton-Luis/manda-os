import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { removeRealServiceVariables } from "./support/shop-database";

const OLD_SERVICE_ORDERS = `CREATE TABLE service_orders (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, share_code TEXT NOT NULL UNIQUE,
  number INTEGER NOT NULL, status TEXT NOT NULL, customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '', item_title TEXT NOT NULL, item_details TEXT,
  reported_issue TEXT NOT NULL, technical_notes TEXT, items_json TEXT NOT NULL DEFAULT '[]',
  discount REAL NOT NULL DEFAULT 0, warranty_days INTEGER NOT NULL DEFAULT 90,
  paid INTEGER NOT NULL DEFAULT 0, payment_method TEXT, installments INTEGER,
  card_fee_percent REAL, assigned_to TEXT, estimated_delivery TEXT, warranty_seal_json TEXT,
  photos_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
)`;

beforeEach(async () => {
  vi.resetModules();
  removeRealServiceVariables();
  const folder = mkdtempSync(join(tmpdir(), "mandaos-test-"));
  const url = `file:${join(folder, "old.db").replace(/\\/g, "/")}`;
  const old = createClient({ url });
  await old.execute(OLD_SERVICE_ORDERS);
  await old.execute(`INSERT INTO service_orders (id, shop_id, share_code, number, status,
    customer_name, item_title, reported_issue, created_at, updated_at)
    VALUES ('os-antiga', 'loja', 'abcdefgh2345', 1001, 'entregue', 'Cliente', 'Notebook',
    'Não liga', '2026-10-01T12:00:00.000Z', '2026-10-01T12:00:00.000Z')`);
  old.close();
  process.env.TURSO_DATABASE_URL = url;
});

afterEach(() => vi.restoreAllMocks());

async function columnsOf(db: ReturnType<typeof createClient>, table: string): Promise<string[]> {
  return (await db.execute(`PRAGMA table_info(${table})`)).rows.map((row) => String(row.name));
}

describe("migração do cadastro de clientes", () => {
  it("banco antigo ganha customer_id, índice e a tabela customers, sem perder a OS", async () => {
    const { ensureSchema, rowToOrder } = await import("@/lib/db");

    const db = await ensureSchema();
    const rows = (await db.execute("SELECT * FROM service_orders")).rows;
    const indexes = (await db.execute(
      "SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'service_orders' AND sql IS NOT NULL",
    )).rows.map((row) => String(row.sql).replace(/\s+/g, " "));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "os-antiga", customer_id: null, delivered_at: null });
    expect(rowToOrder({ ...rows[0] }).customerId).toBeUndefined();
    expect(indexes.some((sql) => /\(\s*shop_id\s*,\s*customer_id\s*\)/.test(sql))).toBe(true);
    expect(await columnsOf(db, "customers")).toEqual(
      expect.arrayContaining(["id", "shop_id", "name", "phone", "identity_key", "notes", "created_at", "updated_at"]),
    );
  });

  it("N3: o banco recusa a mesma chave duas vezes na loja", async () => {
    const db = await (await import("@/lib/db")).ensureSchema();
    const insert = (id: string, shopId: string) =>
      db.execute({
        sql: `INSERT INTO customers (id, shop_id, name, phone, identity_key, created_at, updated_at)
          VALUES (?, ?, 'Ana', '', 'name:x', 'a', 'a')`,
        args: [id, shopId],
      });
    await db.execute("PRAGMA foreign_keys = OFF");
    await insert("1", "loja-a");
    await insert("2", "loja-b");

    await expect(insert("3", "loja-a")).rejects.toThrow(/UNIQUE/i);
  });

  it.each(["logo_url", "delivered_at", "last_used_at", "customer_id"])(
    "comp. 24: falha de rede ao criar %s sobe, e a próxima chamada tenta de novo",
    async (column) => {
      const { ensureSchema } = await import("@/lib/db");
      const { interceptStatements } = await import("./support/database-interception");
      const interception = interceptStatements(new RegExp(`ADD COLUMN ${column}\\b`, "i"), async () => {
        throw new Error("fetch failed");
      });

      await expect(ensureSchema()).rejects.toThrow("fetch failed");
      const db = await ensureSchema();

      expect(interception.hits).toBe(1);
      expect(await columnsOf(db, "service_orders")).toEqual(
        expect.arrayContaining(["delivered_at", "customer_id"]),
      );
    },
  );

  it("comp. 24: coluna que já existe é ignorada numa segunda subida", async () => {
    await (await import("@/lib/db")).ensureSchema();
    vi.resetModules();

    const { ensureSchema } = await import("@/lib/db");

    await expect(ensureSchema()).resolves.toBeDefined();
  });
});
