import crypto from "crypto";
import { NextResponse } from "next/server";
import { ensureSchema, isTursoConfigured, rowToShop } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import {
  checkRateLimit,
  generateSecureCode,
  getClientIp,
  hashToken,
  saveSharedOrder,
} from "@/lib/kv";
import { createWarrantySeal } from "@/lib/warranty";
import { DEFAULT_SHOP, SEED_ORDERS } from "@/lib/seed";
import { ServiceOrder } from "@/types/os";

export const DEMO_EMAIL = "demo@mandaos.com.br";

async function seedDemoOrders(
  shopId: string,
  userId: string,
  shop: {
    name: string;
    phone: string;
    address: string;
    document: string;
    terms: string;
  }
) {
  const db = await ensureSchema();
  const nowIso = new Date().toISOString();

  for (const seed of SEED_ORDERS) {
    const id = crypto.randomUUID();
    const shareCode = generateSecureCode(10);

    const orderBase: Omit<ServiceOrder, "ownerToken" | "warrantySeal"> = {
      ...seed,
      id,
      shareCode,
      createdAt: seed.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const warrantySeal = createWarrantySeal(orderBase, shop, orderBase.createdAt);
    const fullOrder: ServiceOrder = { ...orderBase, warrantySeal };

    await db.execute({
      sql: `
        INSERT INTO service_orders (
          id, shop_id, share_code, number, status,
          customer_name, customer_phone, item_title, item_details,
          reported_issue, technical_notes, items_json, discount,
          warranty_days, paid, payment_method, assigned_to,
          estimated_delivery, warranty_seal_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        id,
        shopId,
        shareCode,
        fullOrder.number,
        fullOrder.status,
        fullOrder.customerName,
        fullOrder.customerPhone,
        fullOrder.itemTitle,
        fullOrder.itemDetails ?? null,
        fullOrder.reportedIssue,
        fullOrder.technicalNotes ?? null,
        JSON.stringify(fullOrder.items),
        fullOrder.discount,
        fullOrder.warrantyDays,
        fullOrder.paid ? 1 : 0,
        fullOrder.paymentMethod ?? null,
        fullOrder.assignedTo ?? null,
        fullOrder.estimatedDelivery ?? null,
        JSON.stringify(warrantySeal),
        fullOrder.createdAt,
        nowIso,
      ],
    });

    void saveSharedOrder(shareCode, {
      order: fullOrder,
      shop,
      ownerTokenHash: hashToken(userId),
      updatedAt: nowIso,
    }).catch(() => {});
  }
}

export async function POST(request: Request) {
  if (!isTursoConfigured()) {
    return NextResponse.json({
      mode: "local",
      ok: true,
    });
  }

  try {
    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`demo:${ip}`, 20, 300);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas. Aguarde alguns instantes." },
        { status: 429 }
      );
    }

    const db = await ensureSchema();
    const existingUser = await db.execute({
      sql: "SELECT id, email FROM users WHERE email = ? LIMIT 1",
      args: [DEMO_EMAIL],
    });

    let userId: string;
    let shopId: string;
    let shopProfile = DEFAULT_SHOP;

    if (existingUser.rows.length === 0) {
      userId = crypto.randomUUID();
      shopId = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      // Senha aleatória forte — login demo acontece via botão dedicado /api/auth/demo
      const randomPasswordHash = hashPassword(
        crypto.randomBytes(24).toString("base64url")
      );

      await db.execute({
        sql: "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
        args: [userId, DEMO_EMAIL, randomPasswordHash, nowIso],
      });

      await db.execute({
        sql: `
          INSERT INTO shops (
            id, user_id, name, tagline, phone, address, document,
            default_warranty_days, terms, technicians_json, next_order_number, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1005, ?)
        `,
        args: [
          shopId,
          userId,
          DEFAULT_SHOP.name,
          DEFAULT_SHOP.tagline,
          DEFAULT_SHOP.phone,
          DEFAULT_SHOP.address,
          DEFAULT_SHOP.document,
          DEFAULT_SHOP.defaultWarrantyDays,
          DEFAULT_SHOP.terms,
          JSON.stringify(DEFAULT_SHOP.technicians),
          nowIso,
        ],
      });

      await seedDemoOrders(shopId, userId, DEFAULT_SHOP);
    } else {
      userId = String(existingUser.rows[0].id);
      const shopRes = await db.execute({
        sql: "SELECT * FROM shops WHERE user_id = ? LIMIT 1",
        args: [userId],
      });

      if (shopRes.rows.length > 0) {
        const loadedShop = rowToShop(
          shopRes.rows[0] as unknown as Record<string, unknown>
        );
        shopId = loadedShop.id;
        shopProfile = loadedShop;

        // Se alguém apagou todas as OS da conta demo, repopula os exemplos automaticamente
        const countRes = await db.execute({
          sql: "SELECT COUNT(*) as total FROM service_orders WHERE shop_id = ?",
          args: [shopId],
        });
        const total = Number(countRes.rows[0]?.total ?? 0);
        if (total === 0) {
          await seedDemoOrders(shopId, userId, shopProfile);
        }
      }
    }

    await createSession(userId);

    return NextResponse.json({
      mode: "cloud",
      ok: true,
      user: { id: userId, email: DEMO_EMAIL },
    });
  } catch (error) {
    console.error("POST /api/auth/demo error:", error);
    return NextResponse.json(
      { error: "Não foi possível abrir a conta demo." },
      { status: 500 }
    );
  }
}
