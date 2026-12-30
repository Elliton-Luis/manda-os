import crypto from "crypto";
import { NextResponse } from "next/server";
import { ensureSchema, replaceOrderPhotos } from "@/lib/db";
import { decodeOrderCursor, listOrdersPage } from "@/lib/order-pagination";
import { resolveDeliveredAt } from "@/lib/warranty-period";
import { getAuthenticatedContext } from "@/lib/auth";
import {
  checkRateLimit,
  generateSecureCode,
  getClientIp,
  hashToken,
  saveSharedOrder,
} from "@/lib/kv";
import { linkOrderCustomer, linkOrdersWithoutCustomer } from "@/lib/customers";
import { createWarrantySeal } from "@/lib/warranty";
import { encryptPii } from "@/lib/crypto";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  sanitizePhotosArray,
} from "@/lib/security";
import { ORDER_STATUS_META, OrderItem, OrderStatus, ServiceOrder } from "@/types/os";

const VALID_STATUSES = new Set<string>(Object.keys(ORDER_STATUS_META));

function clampStr(val: unknown, max: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}

function clampNum(val: unknown, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function sanitizeItems(raw: unknown): OrderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).map((item, idx) => {
    const obj = (item && typeof item === "object" ? item : {}) as Record<
      string,
      unknown
    >;
    return {
      id: clampStr(obj.id, 40) || `item-${idx + 1}`,
      description: clampStr(obj.description, 120) || "Serviço",
      quantity: clampNum(obj.quantity, 1, 9999),
      unitPrice: clampNum(obj.unitPrice, 0, 10000000),
    };
  });
}

// O cadastro do cliente nunca impede a OS: a próxima listagem liga o que faltou.
async function tryLinkNewOrder(
  shopId: string,
  order: ServiceOrder
): Promise<string | undefined> {
  try {
    return await linkOrderCustomer(shopId, order);
  } catch (error) {
    console.error("POST /api/orders customer error:", error);
    return undefined;
  }
}

async function tryLinkOrders(shopId: string): Promise<void> {
  try {
    await linkOrdersWithoutCustomer(shopId);
  } catch (error) {
    console.error("GET /api/orders customer link error:", error);
  }
}

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-get:${ip}`, 120, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas requisições. Aguarde um momento." },
      { status: 429 }
    );
  }

  const cursor = new URL(request.url).searchParams.get("cursor");
  const after = cursor ? decodeOrderCursor(cursor) : null;
  if (cursor && !after) {
    return NextResponse.json({ error: "Paginação inválida." }, { status: 400 });
  }

  try {
    const db = await ensureSchema();
    if (!cursor) await tryLinkOrders(auth.shop.id);
    // Listagem leve: as fotos são carregadas sob demanda ao abrir 1 OS
    return NextResponse.json(await listOrdersPage(db, auth.shop.id, after));
  } catch (error) {
    console.error("GET /api/orders error:", error);
    return NextResponse.json(
      { error: "Erro ao carregar ordens." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-post:${ip}`, 60, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas criações em sequência. Aguarde um momento." },
      { status: 429 }
    );
  }

  // Nunca bloqueia automaticamente por data: só pausa quando o admin clicar em "Pausar"
  if (!auth.user.isDemo && auth.shop.planStatus === "paused") {
    return NextResponse.json(
      {
        error: "Conta pausada no momento. Fale com o suporte para reativar.",
      },
      { status: 402 }
    );
  }

  try {
    const parsed = await readJsonWithLimit<Record<string, unknown>>(
      request,
      900 * 1024
    );
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data || {};

    const customerName = clampStr(body.customerName, 80);
    const itemTitle = clampStr(body.itemTitle, 100);
    const reportedIssue = clampStr(body.reportedIssue, 500);

    if (!customerName || !itemTitle || !reportedIssue) {
      return NextResponse.json(
        { error: "Preencha cliente, item e descrição." },
        { status: 400 }
      );
    }

    const db = await ensureSchema();
    // Aloca o próximo número de OS de forma atômica (evita duplicação em requisições paralelas)
    const allocRes = await db.execute({
      sql: `
        UPDATE shops
        SET next_order_number = next_order_number + 1
        WHERE id = ?
        RETURNING next_order_number - 1 AS allocated_number
      `,
      args: [auth.shop.id],
    });

    const nextNum =
      allocRes.rows.length > 0
        ? Number(allocRes.rows[0].allocated_number ?? 1001)
        : 1001;

    const id = crypto.randomUUID();
    const shareCode = generateSecureCode(12);
    const nowIso = new Date().toISOString();
    const status: OrderStatus = VALID_STATUSES.has(String(body.status))
      ? (String(body.status) as OrderStatus)
      : "orcamento";
    const items = sanitizeItems(body.items);
    const discount = clampNum(body.discount, 0, 10000000);
    const warrantyDays = clampNum(body.warrantyDays, 0, 3650);
    const paid = Boolean(body.paid);
    const paymentMethod = clampStr(body.paymentMethod, 40) || undefined;
    const isCredit = paymentMethod === "Cartão de Crédito";
    const installments = isCredit
      ? clampNum(body.installments, 1, 24)
      : undefined;
    const cardFeePercent = isCredit
      ? clampNum(body.cardFeePercent, 0, 100)
      : undefined;
    const customerPhone = clampStr(body.customerPhone, 20);
    const itemDetails = clampStr(body.itemDetails, 160) || undefined;
    const technicalNotes = clampStr(body.technicalNotes, 500) || undefined;
    const assignedTo = clampStr(body.assignedTo, 60) || undefined;
    const estimatedDelivery = clampStr(body.estimatedDelivery, 20) || undefined;
    const photos = sanitizePhotosArray(body.photos, auth.shop.id);
    const deliveredAt = resolveDeliveredAt({
      previousStatus: undefined,
      previousDeliveredAt: undefined,
      nextStatus: status,
      nowIso,
    });

    const orderBase: Omit<ServiceOrder, "ownerToken" | "warrantySeal"> = {
      id,
      shareCode,
      number: nextNum,
      createdAt: nowIso,
      updatedAt: nowIso,
      estimatedDelivery,
      deliveredAt,
      status,
      customerName,
      customerPhone,
      itemTitle,
      itemDetails,
      reportedIssue,
      technicalNotes,
      items,
      discount,
      warrantyDays,
      paid,
      paymentMethod,
      installments,
      cardFeePercent,
      assignedTo,
      photos: photos.length > 0 ? photos : undefined,
    };

    const warrantySeal = createWarrantySeal(orderBase, auth.shop, nowIso);
    const fullOrder: ServiceOrder = { ...orderBase, warrantySeal };

    await db.execute({
      sql: `
        INSERT INTO service_orders (
          id, shop_id, share_code, number, status,
          customer_name, customer_phone, item_title, item_details,
          reported_issue, technical_notes, items_json, discount,
          warranty_days, paid, payment_method, installments, card_fee_percent,
          assigned_to, estimated_delivery, warranty_seal_json, photos_json, created_at, updated_at,
          delivered_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        id,
        auth.shop.id,
        shareCode,
        nextNum,
        status,
        customerName,
        encryptPii(customerPhone),
        itemTitle,
        itemDetails ?? null,
        reportedIssue,
        technicalNotes ?? null,
        JSON.stringify(items),
        discount,
        warrantyDays,
        paid ? 1 : 0,
        paymentMethod ?? null,
        installments ?? null,
        cardFeePercent ?? null,
        assignedTo ?? null,
        estimatedDelivery ?? null,
        JSON.stringify(warrantySeal),
        "[]",
        nowIso,
        nowIso,
        deliveredAt ?? null,
      ],
    });

    fullOrder.customerId = await tryLinkNewOrder(auth.shop.id, fullOrder);

    if (photos.length > 0) {
      await replaceOrderPhotos(id, auth.shop.id, photos);
    }

    // Aquece cache no Upstash Redis para links públicos ultrarrápidos
    try {
      await saveSharedOrder(shareCode, {
        order: fullOrder,
        shop: {
          name: auth.shop.name,
          phone: auth.shop.phone,
          address: auth.shop.address,
          document: auth.shop.document,
          terms: auth.shop.terms,
          logoUrl: auth.shop.logoUrl,
        },
        ownerTokenHash: hashToken(crypto.randomBytes(32).toString("hex")),
        updatedAt: nowIso,
      });
    } catch {
      // Redis opcional: não falha a criação da OS no Turso
    }

    return NextResponse.json({ order: fullOrder }, { status: 201 });
  } catch (error) {
    console.error("POST /api/orders error:", error);
    return NextResponse.json(
      { error: "Erro ao criar ordem de serviço." },
      { status: 500 }
    );
  }
}
