import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  ensureSchema,
  getOrderPhotos,
  replaceOrderPhotos,
  rowToOrder,
} from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";
import {
  checkRateLimit,
  deleteSharedOrder,
  getClientIp,
  hashToken,
  saveSharedOrder,
} from "@/lib/kv";
import { resealWarranty } from "@/lib/warranty";
import { resolveDeliveredAt } from "@/lib/warranty-period";
import { encryptPii } from "@/lib/crypto";
import { deleteFromR2ByUrl } from "@/lib/r2";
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

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-one:${ip}`, 120, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas requisições. Aguarde um momento." },
      { status: 429 }
    );
  }

  try {
    const { id } = await context.params;
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT * FROM service_orders WHERE id = ? AND shop_id = ? LIMIT 1",
      args: [id, auth.shop.id],
    });

    if (res.rows.length === 0) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    const row = res.rows[0] as unknown as Record<string, unknown>;
    const order = rowToOrder(row);
    const photos = await getOrderPhotos(order.id, row.photos_json);
    return NextResponse.json({
      order: { ...order, photos: photos.length > 0 ? photos : undefined },
    });
  } catch (error) {
    console.error("GET /api/orders/[id] error:", error);
    return NextResponse.json(
      { error: "Erro ao carregar ordem." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-patch:${ip}`, 90, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas atualizações em sequência. Aguarde um momento." },
      { status: 429 }
    );
  }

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

    const { id } = await context.params;
    const db = await ensureSchema();

    const existingRes = await db.execute({
      sql: "SELECT * FROM service_orders WHERE id = ? AND shop_id = ? LIMIT 1",
      args: [id, auth.shop.id],
    });

    if (existingRes.rows.length === 0) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    const existingRow = existingRes.rows[0] as unknown as Record<string, unknown>;
    const currentBase = rowToOrder(existingRow);
    const existingPhotos = await getOrderPhotos(
      currentBase.id,
      existingRow.photos_json
    );
    const current: ServiceOrder = {
      ...currentBase,
      photos: existingPhotos.length > 0 ? existingPhotos : undefined,
    };
    const nowIso = new Date().toISOString();

    const nextStatus: OrderStatus =
      body.status !== undefined && VALID_STATUSES.has(String(body.status))
        ? (String(body.status) as OrderStatus)
        : current.status;

    const nextPaid = body.paid !== undefined ? Boolean(body.paid) : current.paid;
    const nextPaymentMethod =
      body.paymentMethod !== undefined
        ? clampStr(body.paymentMethod, 40) || undefined
        : current.paymentMethod;
    const isCredit = nextPaymentMethod === "Cartão de Crédito";
    const nextInstallments = isCredit
      ? body.installments !== undefined
        ? clampNum(body.installments, 1, 24)
        : current.installments || 1
      : undefined;
    const nextCardFeePercent = isCredit
      ? body.cardFeePercent !== undefined
        ? clampNum(body.cardFeePercent, 0, 100)
        : current.cardFeePercent || 0
      : undefined;

    const orderBase: Omit<ServiceOrder, "ownerToken" | "warrantySeal"> = {
      id: current.id,
      shareCode: current.shareCode,
      number: current.number,
      createdAt: current.createdAt,
      updatedAt: nowIso,
      status: nextStatus,
      deliveredAt: resolveDeliveredAt({
        previousStatus: current.status,
        previousDeliveredAt: current.deliveredAt,
        nextStatus,
        nowIso,
      }),
      customerName:
        body.customerName !== undefined
          ? clampStr(body.customerName, 80) || current.customerName
          : current.customerName,
      customerPhone:
        body.customerPhone !== undefined
          ? clampStr(body.customerPhone, 20)
          : current.customerPhone,
      itemTitle:
        body.itemTitle !== undefined
          ? clampStr(body.itemTitle, 100) || current.itemTitle
          : current.itemTitle,
      itemDetails:
        body.itemDetails !== undefined
          ? clampStr(body.itemDetails, 160) || undefined
          : current.itemDetails,
      reportedIssue:
        body.reportedIssue !== undefined
          ? clampStr(body.reportedIssue, 500) || current.reportedIssue
          : current.reportedIssue,
      technicalNotes:
        body.technicalNotes !== undefined
          ? clampStr(body.technicalNotes, 500) || undefined
          : current.technicalNotes,
      items:
        body.items !== undefined ? sanitizeItems(body.items) : current.items,
      discount:
        body.discount !== undefined
          ? clampNum(body.discount, 0, 10000000)
          : current.discount,
      warrantyDays:
        body.warrantyDays !== undefined
          ? clampNum(body.warrantyDays, 0, 3650)
          : current.warrantyDays,
      paid: nextPaid,
      paymentMethod: nextPaymentMethod,
      installments: nextInstallments,
      cardFeePercent: nextCardFeePercent,
      assignedTo:
        body.assignedTo !== undefined
          ? clampStr(body.assignedTo, 60) || undefined
          : current.assignedTo,
      estimatedDelivery:
        body.estimatedDelivery !== undefined
          ? clampStr(body.estimatedDelivery, 20) || undefined
          : current.estimatedDelivery,
      photos:
        body.photos !== undefined
          ? sanitizePhotosArray(body.photos, auth.shop.id)
          : current.photos,
    };

    const warrantySeal = resealWarranty(
      orderBase,
      auth.shop,
      current.warrantySeal
    );
    const updatedOrder: ServiceOrder = { ...orderBase, warrantySeal };

    await db.execute({
      sql: `
        UPDATE service_orders
        SET status = ?, customer_name = ?, customer_phone = ?,
            item_title = ?, item_details = ?, reported_issue = ?,
            technical_notes = ?, items_json = ?, discount = ?,
            warranty_days = ?, paid = ?, payment_method = ?,
            installments = ?, card_fee_percent = ?,
            assigned_to = ?, estimated_delivery = ?,
            warranty_seal_json = ?, photos_json = ?, updated_at = ?,
            delivered_at = ?
        WHERE id = ? AND shop_id = ?
      `,
      args: [
        updatedOrder.status,
        updatedOrder.customerName,
        encryptPii(updatedOrder.customerPhone),
        updatedOrder.itemTitle,
        updatedOrder.itemDetails ?? null,
        updatedOrder.reportedIssue,
        updatedOrder.technicalNotes ?? null,
        JSON.stringify(updatedOrder.items),
        updatedOrder.discount,
        updatedOrder.warrantyDays,
        updatedOrder.paid ? 1 : 0,
        updatedOrder.paymentMethod ?? null,
        updatedOrder.installments ?? null,
        updatedOrder.cardFeePercent ?? null,
        updatedOrder.assignedTo ?? null,
        updatedOrder.estimatedDelivery ?? null,
        JSON.stringify(warrantySeal),
        "[]",
        nowIso,
        updatedOrder.deliveredAt ?? null,
        id,
        auth.shop.id,
      ],
    });

    if (body.photos !== undefined) {
      await replaceOrderPhotos(id, auth.shop.id, updatedOrder.photos || []);
    } else if (existingPhotos.length > 0 && existingRow.photos_json && String(existingRow.photos_json) !== "[]") {
      // Migração transparente de OS legada para order_photos
      await replaceOrderPhotos(id, auth.shop.id, existingPhotos);
    }

    if (updatedOrder.shareCode) {
      try {
        await saveSharedOrder(updatedOrder.shareCode, {
          order: updatedOrder,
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
        // Redis opcional
      }
    }

    // Deleta do R2 qualquer foto removida/trocada nesta edição (aguarda concluir antes de responder no serverless)
    const nextPhotosSet = new Set(updatedOrder.photos || []);
    const removedPhotos = (current.photos || []).filter(
      (oldPhoto) => !nextPhotosSet.has(oldPhoto)
    );
    if (removedPhotos.length > 0) {
      await Promise.allSettled(
        removedPhotos.map((oldPhoto) => deleteFromR2ByUrl(oldPhoto, auth.shop.id))
      );
    }

    return NextResponse.json({ order: updatedOrder });
  } catch (error) {
    console.error("PATCH /api/orders/[id] error:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar ordem." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-delete:${ip}`, 60, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas exclusões em sequência. Aguarde um momento." },
      { status: 429 }
    );
  }

  if (!auth.user.isDemo && auth.shop.planStatus === "paused") {
    return NextResponse.json(
      {
        error: "Conta pausada no momento. Fale com o suporte para reativar.",
      },
      { status: 402 }
    );
  }

  try {
    const { id } = await context.params;
    const db = await ensureSchema();

    const existingRes = await db.execute({
      sql: "SELECT share_code, photos_json FROM service_orders WHERE id = ? AND shop_id = ? LIMIT 1",
      args: [id, auth.shop.id],
    });

    const oldPhotos =
      existingRes.rows.length > 0
        ? await getOrderPhotos(id, existingRes.rows[0].photos_json)
        : [];

    await db.execute({
      sql: "DELETE FROM order_photos WHERE order_id = ? AND shop_id = ?",
      args: [id, auth.shop.id],
    });

    const deleteRes = await db.execute({
      sql: "DELETE FROM service_orders WHERE id = ? AND shop_id = ?",
      args: [id, auth.shop.id],
    });

    if (deleteRes.rowsAffected === 0) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    if (existingRes.rows.length > 0) {
      const shareCode = existingRes.rows[0].share_code
        ? String(existingRes.rows[0].share_code)
        : null;
      if (shareCode) {
        try {
          await deleteSharedOrder(shareCode);
        } catch {
          // ignore
        }
      }

      if (oldPhotos.length > 0) {
        await Promise.allSettled(
          oldPhotos.map((photo) => deleteFromR2ByUrl(photo, auth.shop.id))
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/orders/[id] error:", error);
    return NextResponse.json(
      { error: "Erro ao excluir ordem." },
      { status: 500 }
    );
  }
}
