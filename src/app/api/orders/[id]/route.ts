import { NextResponse } from "next/server";
import { ensureSchema, rowToOrder } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";
import { hashToken, saveSharedOrder } from "@/lib/kv";
import { createWarrantySeal } from "@/lib/warranty";
import { encryptPii } from "@/lib/crypto";
import { deleteFromR2ByUrl } from "@/lib/r2";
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

function sanitizePhotos(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim())
    .filter(
      (v) =>
        (v.startsWith("https://") && v.length <= 500) ||
        (v.startsWith("data:image/") && v.length <= 250000)
    )
    .slice(0, 3);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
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

    const current = rowToOrder(
      existingRes.rows[0] as unknown as Record<string, unknown>
    );
    const body = (await request.json()) as Record<string, unknown>;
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
          ? sanitizePhotos(body.photos)
          : current.photos,
    };

    const warrantySeal = createWarrantySeal(
      orderBase,
      auth.shop,
      current.warrantySeal?.issuedAt || current.createdAt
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
            warranty_seal_json = ?, photos_json = ?, updated_at = ?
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
        JSON.stringify(updatedOrder.photos || []),
        nowIso,
        id,
        auth.shop.id,
      ],
    });

    if (updatedOrder.shareCode) {
      void saveSharedOrder(updatedOrder.shareCode, {
        order: updatedOrder,
        shop: {
          name: auth.shop.name,
          phone: auth.shop.phone,
          address: auth.shop.address,
          document: auth.shop.document,
          terms: auth.shop.terms,
          logoUrl: auth.shop.logoUrl,
        },
        ownerTokenHash: hashToken(auth.user.id),
        updatedAt: nowIso,
      }).catch(() => {});
    }

    // Deleta do R2 qualquer foto que foi removida/trocada nesta edição
    const nextPhotosSet = new Set(updatedOrder.photos || []);
    for (const oldPhoto of current.photos || []) {
      if (!nextPhotosSet.has(oldPhoto)) {
        void deleteFromR2ByUrl(oldPhoto, auth.shop.id);
      }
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
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const db = await ensureSchema();

    const existingRes = await db.execute({
      sql: "SELECT photos_json FROM service_orders WHERE id = ? AND shop_id = ? LIMIT 1",
      args: [id, auth.shop.id],
    });

    await db.execute({
      sql: "DELETE FROM service_orders WHERE id = ? AND shop_id = ?",
      args: [id, auth.shop.id],
    });

    if (existingRes.rows.length > 0 && existingRes.rows[0].photos_json) {
      try {
        const oldPhotos = JSON.parse(
          String(existingRes.rows[0].photos_json)
        ) as string[];
        for (const photo of oldPhotos) {
          void deleteFromR2ByUrl(photo, auth.shop.id);
        }
      } catch {
        // ignore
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
