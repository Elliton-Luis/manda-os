import crypto from "crypto";
import { createClient, Client } from "@libsql/client";
import { OrderItem, OrderStatus, ServiceOrder, ShopProfile, WarrantySeal } from "@/types/os";
import { decryptPii } from "@/lib/crypto";

let cachedClient: Client | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function getTursoConfig(): { url: string; authToken?: string } | null {
  const url = process.env.TURSO_DATABASE_URL || "";
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;
  if (!url) return null;
  return { url, authToken };
}

export function isTursoConfigured(): boolean {
  return Boolean(getTursoConfig());
}

export function getDb(): Client | null {
  const cfg = getTursoConfig();
  if (!cfg) return null;
  if (!cachedClient) {
    cachedClient = createClient({
      url: cfg.url,
      authToken: cfg.authToken,
    });
  }
  return cachedClient;
}

// Todas as colunas da OS, menos as fotos.
export const ORDER_SUMMARY_COLUMNS = `
  id, shop_id, share_code, number, status,
  customer_name, customer_phone, item_title, item_details,
  reported_issue, technical_notes, items_json, discount,
  warranty_days, paid, payment_method, installments, card_fee_percent,
  assigned_to, estimated_delivery, delivered_at, warranty_seal_json,
  created_at, updated_at
`;

export async function ensureSchema(): Promise<Client> {
  const db = getDb();
  if (!db) {
    throw new Error("Turso não configurado (TURSO_DATABASE_URL ausente).");
  }

  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await db.executeMultiple(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

        CREATE TABLE IF NOT EXISTS note_access_attempts (
          bucket TEXT PRIMARY KEY,
          count INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS shops (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          tagline TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          document TEXT NOT NULL DEFAULT '',
          default_warranty_days INTEGER NOT NULL DEFAULT 90,
          terms TEXT NOT NULL DEFAULT '',
          technicians_json TEXT NOT NULL DEFAULT '[]',
          card_rates_json TEXT NOT NULL DEFAULT '{}',
          logo_url TEXT,
          plan_status TEXT NOT NULL DEFAULT 'trial',
          paid_until TEXT,
          renewals_count INTEGER NOT NULL DEFAULT 0,
          next_order_number INTEGER NOT NULL DEFAULT 1001,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS service_orders (
          id TEXT PRIMARY KEY,
          shop_id TEXT NOT NULL,
          share_code TEXT NOT NULL UNIQUE,
          number INTEGER NOT NULL,
          status TEXT NOT NULL,
          customer_name TEXT NOT NULL,
          customer_phone TEXT NOT NULL DEFAULT '',
          item_title TEXT NOT NULL,
          item_details TEXT,
          reported_issue TEXT NOT NULL,
          technical_notes TEXT,
          items_json TEXT NOT NULL DEFAULT '[]',
          discount REAL NOT NULL DEFAULT 0,
          warranty_days INTEGER NOT NULL DEFAULT 90,
          paid INTEGER NOT NULL DEFAULT 0,
          payment_method TEXT,
          installments INTEGER,
          card_fee_percent REAL,
          assigned_to TEXT,
          estimated_delivery TEXT,
          delivered_at TEXT,
          warranty_seal_json TEXT,
          photos_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_orders_shop_created ON service_orders(shop_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_orders_share_code ON service_orders(share_code);

        CREATE TABLE IF NOT EXISTS order_photos (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          shop_id TEXT NOT NULL,
          position INTEGER NOT NULL DEFAULT 0,
          data_url TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (order_id) REFERENCES service_orders(id) ON DELETE CASCADE,
          FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_order_photos_order_id ON order_photos(order_id, position ASC);

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS admin_audit_logs (
          id TEXT PRIMARY KEY,
          action TEXT NOT NULL,
          status TEXT NOT NULL,
          ip TEXT,
          detail TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);

        CREATE TABLE IF NOT EXISTS auth_email_tokens (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          purpose TEXT NOT NULL DEFAULT 'magic_reset',
          expires_at TEXT NOT NULL,
          used_at TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_email_tokens_user ON auth_email_tokens(user_id);
      `);

      // Migração idempotente para bancos já criados
      try {
        await db.execute("ALTER TABLE shops ADD COLUMN logo_url TEXT");
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE service_orders ADD COLUMN photos_json TEXT NOT NULL DEFAULT '[]'"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE shops ADD COLUMN plan_status TEXT NOT NULL DEFAULT 'trial'"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute("ALTER TABLE shops ADD COLUMN paid_until TEXT");
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE shops ADD COLUMN card_rates_json TEXT NOT NULL DEFAULT '{}'"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE service_orders ADD COLUMN installments INTEGER"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE service_orders ADD COLUMN card_fee_percent REAL"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE shops ADD COLUMN renewals_count INTEGER NOT NULL DEFAULT 0"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved'"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute(
          "ALTER TABLE service_orders ADD COLUMN delivered_at TEXT"
        );
      } catch {
        // coluna já existe
      }
      try {
        await db.execute("ALTER TABLE sessions ADD COLUMN id TEXT");
      } catch {
        // coluna já existe
      }
      try {
        await db.execute("ALTER TABLE sessions ADD COLUMN ip TEXT");
      } catch {
        // coluna já existe
      }
      try {
        await db.execute("ALTER TABLE sessions ADD COLUMN user_agent TEXT");
      } catch {
        // coluna já existe
      }
      try {
        await db.execute("ALTER TABLE sessions ADD COLUMN last_used_at TEXT");
      } catch {
        // coluna já existe
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }

  await schemaReadyPromise;
  return db;
}

export async function getDemoEnabled(): Promise<boolean> {
  if (!isTursoConfigured()) return true;
  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT value FROM app_settings WHERE key = 'demo_enabled' LIMIT 1",
      args: [],
    });
    if (res.rows.length === 0) return false; // Bloqueado por padrão em produção
    return String(res.rows[0].value) === "1";
  } catch {
    return false;
  }
}

export async function setDemoEnabled(enabled: boolean): Promise<void> {
  const db = await ensureSchema();
  const nowIso = new Date().toISOString();
  await db.execute({
    sql: `
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('demo_enabled', ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `,
    args: [enabled ? "1" : "0", nowIso],
  });

  // Ao bloquear a demo, encerra imediatamente todas as sessões ativas da conta demo
  if (!enabled) {
    await db.execute({
      sql: "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = 'demo@mandaos.com.br')",
      args: [],
    });
  }
}

export async function getRegistrationEnabled(): Promise<boolean> {
  if (!isTursoConfigured()) return true;
  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT value FROM app_settings WHERE key = 'allow_registration' LIMIT 1",
      args: [],
    });
    if (res.rows.length === 0) return false; // Fechado por padrão até o admin liberar
    return String(res.rows[0].value) === "1";
  } catch {
    return false;
  }
}

export async function setRegistrationEnabled(enabled: boolean): Promise<void> {
  const db = await ensureSchema();
  const nowIso = new Date().toISOString();
  await db.execute({
    sql: `
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('allow_registration', ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `,
    args: [enabled ? "1" : "0", nowIso],
  });
}

export async function getMonthlyPlanPrice(): Promise<number> {
  if (!isTursoConfigured()) return 49;
  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT value FROM app_settings WHERE key = 'monthly_price' LIMIT 1",
      args: [],
    });
    if (res.rows.length === 0) return 49;
    const parsed = Number(res.rows[0].value);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100000
      ? parsed
      : 49;
  } catch {
    return 49;
  }
}

export async function setMonthlyPlanPrice(price: number): Promise<void> {
  const safe = Math.round(Math.min(100000, Math.max(0, price)) * 100) / 100;
  const db = await ensureSchema();
  const nowIso = new Date().toISOString();
  await db.execute({
    sql: `
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('monthly_price', ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `,
    args: [String(safe), nowIso],
  });
}

export async function pingTurso(): Promise<{
  configured: boolean;
  pingOk: boolean;
  error?: string;
}> {
  if (!isTursoConfigured()) {
    return { configured: false, pingOk: false };
  }
  try {
    const db = await ensureSchema();
    await db.execute("SELECT 1");
    return { configured: true, pingOk: true };
  } catch (err) {
    return {
      configured: true,
      pingOk: false,
      error: err instanceof Error ? err.message : "Erro desconhecido",
    };
  }
}

export function rowToShop(row: Record<string, unknown>): ShopProfile & { id: string } {
  let technicians: string[] = [];
  try {
    const parsed = JSON.parse(String(row.technicians_json || "[]"));
    if (Array.isArray(parsed)) technicians = parsed.map(String);
  } catch {
    technicians = [];
  }

  let cardRates: Record<string, number> = {};
  try {
    const parsedRates = JSON.parse(String(row.card_rates_json || "{}"));
    if (parsedRates && typeof parsedRates === "object") {
      cardRates = parsedRates as Record<string, number>;
    }
  } catch {
    cardRates = {};
  }

  return {
    id: String(row.id),
    name: String(row.name || ""),
    tagline: String(row.tagline || ""),
    phone: String(row.phone || ""),
    address: String(row.address || ""),
    document: String(row.document || ""),
    defaultWarrantyDays: Number(row.default_warranty_days ?? 90),
    terms: String(row.terms || ""),
    accentColor: "slate",
    technicians,
    cardRates,
    logoUrl: row.logo_url ? String(row.logo_url) : undefined,
  };
}

export function rowToOrder(row: Record<string, unknown>): ServiceOrder {
  let items: OrderItem[] = [];
  try {
    const parsed = JSON.parse(String(row.items_json || "[]"));
    if (Array.isArray(parsed)) items = parsed as OrderItem[];
  } catch {
    items = [];
  }

  let photos: string[] = [];
  try {
    const parsedPhotos = JSON.parse(String(row.photos_json || "[]"));
    if (Array.isArray(parsedPhotos)) photos = parsedPhotos.map(String);
  } catch {
    photos = [];
  }

  let warrantySeal: WarrantySeal | undefined;
  try {
    if (row.warranty_seal_json) {
      warrantySeal = JSON.parse(String(row.warranty_seal_json)) as WarrantySeal;
    }
  } catch {
    warrantySeal = undefined;
  }

  return {
    id: String(row.id),
    shareCode: String(row.share_code),
    number: Number(row.number),
    status: String(row.status) as OrderStatus,
    customerName: String(row.customer_name),
    customerPhone: decryptPii(String(row.customer_phone || "")),
    itemTitle: String(row.item_title),
    itemDetails: row.item_details ? String(row.item_details) : undefined,
    reportedIssue: String(row.reported_issue),
    technicalNotes: row.technical_notes ? String(row.technical_notes) : undefined,
    items,
    discount: Number(row.discount ?? 0),
    warrantyDays: Number(row.warranty_days ?? 0),
    paid: Boolean(Number(row.paid ?? 0)),
    paymentMethod: row.payment_method ? String(row.payment_method) : undefined,
    installments:
      row.installments !== null && row.installments !== undefined
        ? Number(row.installments)
        : undefined,
    cardFeePercent:
      row.card_fee_percent !== null && row.card_fee_percent !== undefined
        ? Number(row.card_fee_percent)
        : undefined,
    assignedTo: row.assigned_to ? String(row.assigned_to) : undefined,
    estimatedDelivery: row.estimated_delivery
      ? String(row.estimated_delivery)
      : undefined,
    deliveredAt: row.delivered_at ? String(row.delivered_at) : undefined,
    photos: photos.length > 0 ? photos : undefined,
    warrantySeal,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  status: string;
  ip: string | null;
  detail: string | null;
  createdAt: string;
}

export async function getOrderPhotos(
  orderId: string,
  legacyPhotosJson?: unknown
): Promise<string[]> {
  if (!isTursoConfigured()) return [];
  const db = await ensureSchema();
  const res = await db.execute({
    sql: "SELECT data_url FROM order_photos WHERE order_id = ? ORDER BY position ASC",
    args: [orderId],
  });
  if (res.rows.length > 0) {
    return res.rows.map((r) => String(r.data_url));
  }
  // Fallback retrocompatível para OS antigas que ainda tinham fotos em service_orders.photos_json
  if (legacyPhotosJson) {
    try {
      const parsed = JSON.parse(String(legacyPhotosJson));
      if (Array.isArray(parsed)) {
        return parsed.filter((v): v is string => typeof v === "string" && v.length > 0);
      }
    } catch {
      // ignore
    }
  }
  return [];
}

export async function replaceOrderPhotos(
  orderId: string,
  shopId: string,
  photos: string[]
): Promise<void> {
  const db = await ensureSchema();
  const nowIso = new Date().toISOString();
  await db.execute({
    sql: "DELETE FROM order_photos WHERE order_id = ?",
    args: [orderId],
  });
  for (let i = 0; i < photos.length; i++) {
    await db.execute({
      sql: `
        INSERT INTO order_photos (id, order_id, shop_id, position, data_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      args: [crypto.randomUUID(), orderId, shopId, i, photos[i], nowIso],
    });
  }
}

export async function logAdminAudit(entry: {
  action: string;
  status: "ok" | "denied" | "error";
  ip?: string;
  detail?: string;
}): Promise<void> {
  if (!isTursoConfigured()) return;
  try {
    const db = await ensureSchema();
    await db.execute({
      sql: `
        INSERT INTO admin_audit_logs (id, action, status, ip, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      args: [
        crypto.randomUUID(),
        entry.action.slice(0, 60),
        entry.status,
        entry.ip ? entry.ip.slice(0, 64) : null,
        entry.detail ? entry.detail.slice(0, 160) : null,
        new Date().toISOString(),
      ],
    });
  } catch {
    // Auditoria nunca deve quebrar o fluxo principal
  }
}

export async function getRecentAdminAuditLogs(
  limit = 25
): Promise<AdminAuditEntry[]> {
  if (!isTursoConfigured()) return [];
  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: `
        SELECT id, action, status, ip, detail, created_at
        FROM admin_audit_logs
        ORDER BY created_at DESC
        LIMIT ?
      `,
      args: [Math.min(100, Math.max(1, limit))],
    });
    return res.rows.map((r) => ({
      id: String(r.id),
      action: String(r.action),
      status: String(r.status),
      ip: r.ip ? String(r.ip) : null,
      detail: r.detail ? String(r.detail) : null,
      createdAt: String(r.created_at),
    }));
  } catch {
    return [];
  }
}
