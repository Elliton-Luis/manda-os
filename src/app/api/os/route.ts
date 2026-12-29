import { NextResponse } from "next/server";
import {
  checkRateLimit,
  generateOwnerToken,
  generateSecureCode,
  getClientIp,
  getSharedOrder,
  hashToken,
  saveSharedOrder,
  StoredShareRecord,
  verifyOwnerToken,
} from "@/lib/kv";
import { isTursoConfigured } from "@/lib/db";
import {
  ORDER_STATUS_META,
  OrderItem,
  OrderStatus,
  ServiceOrder,
  ShopProfile,
  WarrantySeal,
} from "@/types/os";
import { resealWarranty } from "@/lib/warranty";
import {
  readJsonWithLimit,
  sanitizeMediaUrl,
  sanitizePhotosArray,
} from "@/lib/security";

const MAX_BODY_BYTES = 512 * 1024;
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

function isValidCode(code?: string): code is string {
  return Boolean(code && /^[a-z0-9_-]{8,16}$/i.test(code));
}

function sanitizeDeliveredAt(
  value: unknown,
  status: OrderStatus
): string | undefined {
  if (status !== "entregue" || typeof value !== "string") return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString() === value ? value : undefined;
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

export async function POST(request: Request) {
  // Em produção com Turso ativo, ordens só podem ser criadas/editadas via /api/orders autenticado
  if (isTursoConfigured()) {
    return NextResponse.json(
      { error: "Use a API autenticada /api/orders." },
      { status: 403 }
    );
  }

  try {
    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`post:${ip}`, 30, 60);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas requisições. Tente novamente em instantes." },
        { status: 429 }
      );
    }

    const parsed = await readJsonWithLimit<{
      code?: string;
      ownerToken?: string;
      order?: ServiceOrder;
      shop?: ShopProfile;
    }>(request, MAX_BODY_BYTES);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data!;

    const rawOrder = body?.order;
    const rawShop = body?.shop;

    if (
      !rawOrder?.id ||
      !rawShop ||
      !clampStr(rawOrder.customerName, 80) ||
      !clampStr(rawShop.name, 80)
    ) {
      return NextResponse.json(
        { error: "Dados da ordem de serviço incompletos." },
        { status: 400 }
      );
    }

    const requestedCode = isValidCode(body.code)
      ? body.code.toLowerCase()
      : isValidCode(rawOrder.shareCode)
        ? rawOrder.shareCode.toLowerCase()
        : undefined;

    let code = requestedCode;
    let ownerTokenToReturn: string | undefined;
    let ownerTokenHash: string;
    let issuedAt: string;
    let previousSeal: WarrantySeal | undefined;

    if (code) {
      const existing = await getSharedOrder(code);
      if (existing) {
        if (!verifyOwnerToken(body.ownerToken, existing.ownerTokenHash)) {
          return NextResponse.json(
            { error: "Não autorizado a alterar esta ordem de serviço." },
            { status: 403 }
          );
        }
        ownerTokenHash = existing.ownerTokenHash;
        previousSeal = existing.order.warrantySeal;
        issuedAt = previousSeal?.issuedAt || existing.order.createdAt;
      } else {
        code = generateSecureCode(12);
        ownerTokenToReturn = generateOwnerToken();
        ownerTokenHash = hashToken(ownerTokenToReturn);
        issuedAt = new Date().toISOString();
      }
    } else {
      code = generateSecureCode(12);
      ownerTokenToReturn = generateOwnerToken();
      ownerTokenHash = hashToken(ownerTokenToReturn);
      issuedAt = new Date().toISOString();
    }

    const safeStatus: OrderStatus = VALID_STATUSES.has(rawOrder.status)
      ? rawOrder.status
      : "orcamento";

    const cleanShop = {
      name: clampStr(rawShop.name, 80),
      phone: clampStr(rawShop.phone, 20),
      address: clampStr(rawShop.address, 140),
      document: clampStr(rawShop.document, 30),
      terms: clampStr(rawShop.terms, 600),
      logoUrl: sanitizeMediaUrl(rawShop.logoUrl, undefined, 150000) || undefined,
    };

    const photos = sanitizePhotosArray(rawOrder.photos);

    const cleanOrderBase: Omit<ServiceOrder, "ownerToken" | "warrantySeal"> = {
      id: clampStr(rawOrder.id, 40),
      shareCode: code,
      number: clampNum(rawOrder.number, 1, 9999999),
      createdAt: issuedAt,
      updatedAt: new Date().toISOString(),
      estimatedDelivery: clampStr(rawOrder.estimatedDelivery, 20) || undefined,
      status: safeStatus,
      deliveredAt: sanitizeDeliveredAt(rawOrder.deliveredAt, safeStatus),
      customerName: clampStr(rawOrder.customerName, 80),
      customerPhone: clampStr(rawOrder.customerPhone, 20),
      itemTitle: clampStr(rawOrder.itemTitle, 100),
      itemDetails: clampStr(rawOrder.itemDetails, 160) || undefined,
      reportedIssue: clampStr(rawOrder.reportedIssue, 500),
      technicalNotes: clampStr(rawOrder.technicalNotes, 500) || undefined,
      items: sanitizeItems(rawOrder.items),
      discount: clampNum(rawOrder.discount, 0, 10000000),
      warrantyDays: clampNum(rawOrder.warrantyDays, 0, 3650),
      paid: Boolean(rawOrder.paid),
      paymentMethod: clampStr(rawOrder.paymentMethod, 40) || undefined,
      installments:
        rawOrder.paymentMethod === "Cartão de Crédito"
          ? clampNum(rawOrder.installments, 1, 24)
          : undefined,
      cardFeePercent:
        rawOrder.paymentMethod === "Cartão de Crédito"
          ? clampNum(rawOrder.cardFeePercent, 0, 100)
          : undefined,
      assignedTo: clampStr(rawOrder.assignedTo, 60) || undefined,
      photos: photos.length > 0 ? photos : undefined,
    };

    const warrantySeal = resealWarranty(cleanOrderBase, cleanShop, previousSeal);

    const cleanOrder: Omit<ServiceOrder, "ownerToken"> = {
      ...cleanOrderBase,
      warrantySeal,
    };

    const record: StoredShareRecord = {
      order: cleanOrder,
      shop: cleanShop,
      ownerTokenHash,
      updatedAt: new Date().toISOString(),
    };

    const { persistent } = await saveSharedOrder(code, record);

    return NextResponse.json({
      code,
      warrantySeal,
      ...(ownerTokenToReturn ? { ownerToken: ownerTokenToReturn } : {}),
      persistent,
    });
  } catch (error) {
    console.error("POST /api/os error:", error);
    return NextResponse.json(
      { error: "Não foi possível salvar o link compartilhável." },
      { status: 500 }
    );
  }
}
