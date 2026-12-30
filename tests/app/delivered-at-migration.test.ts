import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { expect, it, vi } from "vitest";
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

it("migração: banco antigo ganha delivered_at nulo, sem perder a OS, e pode repetir", async () => {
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

  await (await import("@/lib/db")).ensureSchema();
  vi.resetModules();
  const { ensureSchema, rowToOrder } = await import("@/lib/db");
  const db = await ensureSchema();
  const rows = (await db.execute("SELECT * FROM service_orders")).rows;

  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: "os-antiga", status: "entregue", delivered_at: null });
  expect(rowToOrder({ ...rows[0] }).deliveredAt).toBeUndefined();
});
