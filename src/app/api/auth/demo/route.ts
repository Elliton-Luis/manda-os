import crypto from "crypto";
import { NextResponse } from "next/server";
import { ensureSchema, getDemoEnabled, isTursoConfigured } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import {
  checkRateLimit,
  deleteSharedOrder,
  generateSecureCode,
  getClientIp,
  hashToken,
  saveSharedOrder,
} from "@/lib/kv";
import { createWarrantySeal } from "@/lib/warranty";
import { encryptPii } from "@/lib/crypto";
import { DEMO_NICHES, DemoNicheKey } from "@/lib/demo-seeds";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";
import { ServiceOrder } from "@/types/os";

export const DEMO_EMAIL = "demo@mandaos.com.br";

function resolveNiche(raw?: string): DemoNicheKey {
  if (raw && Object.hasOwn(DEMO_NICHES, raw)) {
    return raw as DemoNicheKey;
  }
  return "moveis";
}

async function replaceDemoData(
  shopId: string,
  userId: string,
  nicheKey: DemoNicheKey
) {
  const db = await ensureSchema();
  const seed = DEMO_NICHES[nicheKey];
  const nowIso = new Date().toISOString();

  // Atualiza a loja demo para o ramo escolhido
  await db.execute({
    sql: `
      UPDATE shops
      SET name = ?, tagline = ?, phone = ?, address = ?, document = ?,
          default_warranty_days = ?, terms = ?, technicians_json = ?,
          logo_url = NULL, next_order_number = 1005, updated_at = ?
      WHERE id = ?
    `,
    args: [
      seed.shop.name,
      seed.shop.tagline,
      seed.shop.phone,
      seed.shop.address,
      seed.shop.document,
      seed.shop.defaultWarrantyDays,
      seed.shop.terms,
      JSON.stringify(seed.shop.technicians),
      nowIso,
      shopId,
    ],
  });

  // Limpa chaves antigas do Redis e OS antigas da conta demo
  const oldCodesRes = await db.execute({
    sql: "SELECT share_code FROM service_orders WHERE shop_id = ?",
    args: [shopId],
  });
  for (const row of oldCodesRes.rows) {
    if (row.share_code) {
      await deleteSharedOrder(String(row.share_code));
    }
  }

  await db.execute({
    sql: "DELETE FROM service_orders WHERE shop_id = ?",
    args: [shopId],
  });

  await db.execute({
    sql: "DELETE FROM customers WHERE shop_id = ?",
    args: [shopId],
  });

  // Insere as 4 OS novas do ramo escolhido com selo HMAC + cache Redis
  for (const item of seed.orders) {
    const id = crypto.randomUUID();
    const shareCode = generateSecureCode(12);

    const orderBase: Omit<ServiceOrder, "ownerToken" | "warrantySeal"> = {
      ...item,
      id,
      shareCode,
      createdAt: item.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const warrantySeal = createWarrantySeal(
      orderBase,
      seed.shop,
      orderBase.createdAt
    );
    const fullOrder: ServiceOrder = { ...orderBase, warrantySeal };

    await db.execute({
      sql: `
        INSERT INTO service_orders (
          id, shop_id, share_code, number, status,
          customer_name, customer_phone, item_title, item_details,
          reported_issue, technical_notes, items_json, discount,
          warranty_days, paid, payment_method, assigned_to,
          estimated_delivery, warranty_seal_json, photos_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)
      `,
      args: [
        id,
        shopId,
        shareCode,
        fullOrder.number,
        fullOrder.status,
        fullOrder.customerName,
        encryptPii(fullOrder.customerPhone),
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
      shop: {
        name: seed.shop.name,
        phone: seed.shop.phone,
        address: seed.shop.address,
        document: seed.shop.document,
        terms: seed.shop.terms,
      },
      ownerTokenHash: hashToken(crypto.randomBytes(32).toString("hex")),
      updatedAt: nowIso,
    }).catch(() => {});
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  let body: { niche?: string; reset?: boolean } = {};
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 0) {
    const parsed = await readJsonWithLimit<{ niche?: string; reset?: boolean }>(
      request,
      4 * 1024
    );
    if (parsed.errorResponse) return parsed.errorResponse;
    body = parsed.data || {};
  }

  const niche = resolveNiche(body.niche);
  const shouldReset = body.reset !== false;

  if (!isTursoConfigured()) {
    return NextResponse.json({
      mode: "local",
      ok: true,
      niche,
    });
  }

  const demoEnabled = await getDemoEnabled();
  if (!demoEnabled) {
    return NextResponse.json(
      { error: "Conta demo desativada no momento." },
      { status: 403 }
    );
  }

  try {
    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`demo:${ip}`, 25, 300);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas. Aguarde alguns instantes." },
        { status: 429 }
      );
    }

    const db = await ensureSchema();
    const existingUser = await db.execute({
      sql: "SELECT id FROM users WHERE email = ? LIMIT 1",
      args: [DEMO_EMAIL],
    });

    let userId: string;
    let shopId: string;

    if (existingUser.rows.length === 0) {
      userId = crypto.randomUUID();
      shopId = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const seed = DEMO_NICHES[niche];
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
          seed.shop.name,
          seed.shop.tagline,
          seed.shop.phone,
          seed.shop.address,
          seed.shop.document,
          seed.shop.defaultWarrantyDays,
          seed.shop.terms,
          JSON.stringify(seed.shop.technicians),
          nowIso,
        ],
      });

      await replaceDemoData(shopId, userId, niche);
    } else {
      userId = String(existingUser.rows[0].id);
      const shopRes = await db.execute({
        sql: "SELECT id FROM shops WHERE user_id = ? LIMIT 1",
        args: [userId],
      });

      if (shopRes.rows.length > 0) {
        shopId = String(shopRes.rows[0].id);
        if (shouldReset || body.niche) {
          await replaceDemoData(shopId, userId, niche);
        }
      }
    }

    await createSession(userId, {
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    return NextResponse.json({
      mode: "cloud",
      ok: true,
      niche,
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
