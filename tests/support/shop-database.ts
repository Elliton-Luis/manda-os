import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import { getAuthenticatedContext, type AuthenticatedContext } from "@/lib/auth";
import { ensureSchema, rowToShop } from "@/lib/db";

const REAL_SERVICE_VARIABLES =
  /^(TURSO_|UPSTASH_|KV_|R2_)|_REDIS_REST_(URL|TOKEN)$|_REST_API_(URL|TOKEN)$/;

/** O arquivo de teste precisa declarar `vi.mock("@/lib/auth", ...)` para `signInAs` funcionar. */
export function signInAs(account: AuthenticatedContext): void {
  vi.mocked(getAuthenticatedContext).mockResolvedValue(account);
}

export function removeRealServiceVariables(): void {
  for (const name of Object.keys(process.env)) {
    if (REAL_SERVICE_VARIABLES.test(name)) delete process.env[name];
  }
}

export async function createTemporaryDatabase() {
  removeRealServiceVariables();
  const folder = mkdtempSync(join(tmpdir(), "mandaos-test-"));
  process.env.TURSO_DATABASE_URL = `file:${join(folder, "test.db").replace(/\\/g, "/")}`;
  const db = await ensureSchema();

  async function createShopAccount(name: string): Promise<AuthenticatedContext> {
    const userId = `user-${name}`;
    const shopId = `shop-${name}`;
    const email = `${name}@example.test`;
    const now = new Date().toISOString();
    await db.execute({
      sql: "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'unused', ?)",
      args: [userId, email, now],
    });
    await db.execute({
      sql: "INSERT INTO shops (id, user_id, name, updated_at) VALUES (?, ?, ?, ?)",
      args: [shopId, userId, name, now],
    });
    const row = await db.execute({ sql: "SELECT * FROM shops WHERE id = ?", args: [shopId] });
    return {
      user: { id: userId, email, isDemo: false, approvalStatus: "approved" },
      shop: { ...rowToShop(row.rows[0] as unknown as Record<string, unknown>), planStatus: "trial" },
    };
  }

  async function readStoredOrder(orderId: string) {
    const order = await db.execute({ sql: "SELECT * FROM service_orders WHERE id = ?", args: [orderId] });
    const photos = await db.execute({
      sql: "SELECT data_url FROM order_photos WHERE order_id = ? ORDER BY position",
      args: [orderId],
    });
    return {
      row: order.rows.length > 0 ? { ...order.rows[0] } : null,
      photos: photos.rows.map((photo) => String(photo.data_url)),
    };
  }

  // O libsql no Windows só solta o arquivo quando o processo termina; a pasta fica no temporário.
  function remove(): void {
    db.close();
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    }
  }

  return { createShopAccount, readStoredOrder, remove };
}
