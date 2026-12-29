import { nextUpdatedAt } from "@/lib/order-version";
import { resealWarranty } from "@/lib/warranty";
import { resolveDeliveredAt } from "@/lib/warranty-period";
import { sanitizePhotosArray } from "@/lib/security";
import {
  ORDER_STATUS_META,
  OrderItem,
  OrderStatus,
  ServiceOrder,
  ShopProfile,
} from "@/types/os";

type OrderEditBody = Record<string, unknown>;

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

/** Campo ausente mantém o atual; texto obrigatório vazio também. */
function pickTextFields(current: ServiceOrder, body: OrderEditBody) {
  const required = (value: unknown, kept: string, max: number) =>
    value !== undefined ? clampStr(value, max) || kept : kept;
  const optional = (value: unknown, kept: string | undefined, max: number) =>
    value !== undefined ? clampStr(value, max) || undefined : kept;

  return {
    customerName: required(body.customerName, current.customerName, 80),
    customerPhone:
      body.customerPhone !== undefined
        ? clampStr(body.customerPhone, 20)
        : current.customerPhone,
    itemTitle: required(body.itemTitle, current.itemTitle, 100),
    itemDetails: optional(body.itemDetails, current.itemDetails, 160),
    reportedIssue: required(body.reportedIssue, current.reportedIssue, 500),
    technicalNotes: optional(body.technicalNotes, current.technicalNotes, 500),
    assignedTo: optional(body.assignedTo, current.assignedTo, 60),
    estimatedDelivery: optional(
      body.estimatedDelivery,
      current.estimatedDelivery,
      20
    ),
  };
}

function pickPaymentFields(current: ServiceOrder, body: OrderEditBody) {
  const paymentMethod =
    body.paymentMethod !== undefined
      ? clampStr(body.paymentMethod, 40) || undefined
      : current.paymentMethod;
  const isCredit = paymentMethod === "Cartão de Crédito";
  const installments =
    body.installments !== undefined
      ? clampNum(body.installments, 1, 24)
      : current.installments || 1;
  const cardFeePercent =
    body.cardFeePercent !== undefined
      ? clampNum(body.cardFeePercent, 0, 100)
      : current.cardFeePercent || 0;

  return {
    paid: body.paid !== undefined ? Boolean(body.paid) : current.paid,
    paymentMethod,
    installments: isCredit ? installments : undefined,
    cardFeePercent: isCredit ? cardFeePercent : undefined,
  };
}

function pickValueFields(
  current: ServiceOrder,
  body: OrderEditBody,
  shopId: string
) {
  return {
    items: body.items !== undefined ? sanitizeItems(body.items) : current.items,
    discount:
      body.discount !== undefined
        ? clampNum(body.discount, 0, 10000000)
        : current.discount,
    warrantyDays:
      body.warrantyDays !== undefined
        ? clampNum(body.warrantyDays, 0, 3650)
        : current.warrantyDays,
    photos:
      body.photos !== undefined
        ? sanitizePhotosArray(body.photos, shopId)
        : current.photos,
  };
}

export function buildEditedOrder({
  current,
  body,
  shop,
}: {
  current: ServiceOrder;
  body: OrderEditBody;
  shop: ShopProfile & { id: string };
}): ServiceOrder {
  const nowIso = new Date().toISOString();
  const status: OrderStatus =
    body.status !== undefined && VALID_STATUSES.has(String(body.status))
      ? (String(body.status) as OrderStatus)
      : current.status;

  const orderBase: Omit<ServiceOrder, "ownerToken" | "warrantySeal"> = {
    id: current.id,
    shareCode: current.shareCode,
    number: current.number,
    createdAt: current.createdAt,
    updatedAt: nextUpdatedAt(current.updatedAt),
    status,
    deliveredAt: resolveDeliveredAt({
      previousStatus: current.status,
      previousDeliveredAt: current.deliveredAt,
      nextStatus: status,
      nowIso,
    }),
    ...pickTextFields(current, body),
    ...pickPaymentFields(current, body),
    ...pickValueFields(current, body, shop.id),
  };

  return {
    ...orderBase,
    warrantySeal: resealWarranty(orderBase, shop, current.warrantySeal),
  };
}
