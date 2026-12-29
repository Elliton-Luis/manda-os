import crypto from "crypto";
import {
  getSharedOrder,
  hashToken,
  saveSharedOrder,
  StoredShareRecord,
} from "@/lib/kv";
import {
  ensureSchema,
  getOrderPhotos,
  isTursoConfigured,
  rowToOrder,
  rowToShop,
} from "@/lib/db";

async function buildShareRecord(
  orderRow: Record<string, unknown>,
  shopRow: Record<string, unknown>
): Promise<StoredShareRecord> {
  const orderBase = rowToOrder(orderRow);
  const photos = await getOrderPhotos(orderBase.id, orderRow.photos_json);
  const order = {
    ...orderBase,
    photos: photos.length > 0 ? photos : undefined,
  };
  const shop = rowToShop(shopRow);

  return {
    order,
    shop: {
      name: shop.name,
      phone: shop.phone,
      address: shop.address,
      document: shop.document,
      terms: shop.terms,
      logoUrl: shop.logoUrl,
    },
    // Token aleatório nunca exposto ao cliente (impede mutação externa do cache)
    ownerTokenHash: hashToken(crypto.randomBytes(32).toString("hex")),
    updatedAt: order.updatedAt,
  };
}

// A falha do banco sobe: a rota responde 500, e 404 fica só para a OS inexistente.
async function loadFromDatabase(
  code: string
): Promise<StoredShareRecord | null> {
  const db = await ensureSchema();
  // Uma transação só: a troca do nome da loja não mistura dados novos e antigos.
  const [res, shopRes] = await db.batch(
    [
      {
        sql: "SELECT * FROM service_orders WHERE share_code = ? LIMIT 1",
        args: [code.toLowerCase()],
      },
      {
        sql: `
          SELECT * FROM shops
          WHERE id = (SELECT shop_id FROM service_orders WHERE share_code = ?)
          LIMIT 1
        `,
        args: [code.toLowerCase()],
      },
    ],
    "read"
  );
  if (res.rows.length === 0 || shopRes.rows.length === 0) return null;

  return buildShareRecord(
    res.rows[0] as unknown as Record<string, unknown>,
    shopRes.rows[0] as unknown as Record<string, unknown>
  );
}

/** Lê o cache; se não houver, lê o banco e preenche o cache. */
export async function loadSharedOrder(
  code: string
): Promise<StoredShareRecord | null> {
  const cached = await getSharedOrder(code);
  if (cached || !isTursoConfigured()) return cached;
  const record = await loadFromDatabase(code);
  if (record) void saveSharedOrder(code, record).catch(() => {});
  return record;
}

/** Ignora o cache quando há banco: serve para decidir quem pode abrir ou aprovar. */
export async function loadCurrentSharedOrder(
  code: string
): Promise<StoredShareRecord | null> {
  return isTursoConfigured() ? loadFromDatabase(code) : getSharedOrder(code);
}
