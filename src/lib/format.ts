import { ORDER_STATUS_META, ServiceOrder, ShopProfile } from "@/types/os";

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatDate(isoDate?: string, timeZone?: string): string {
  if (!isoDate) return "—";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone,
  }).format(date);
}

export function formatDateTime(isoDate?: string): string {
  if (!isoDate) return "—";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function calculateSubtotal(order: Pick<ServiceOrder, "items">): number {
  return order.items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0
  );
}

export function calculateTotal(
  order: Pick<
    ServiceOrder,
    "items" | "discount" | "paymentMethod" | "cardFeePercent"
  >
): number {
  const base = Math.max(
    0,
    calculateSubtotal(order) - (Number(order.discount) || 0)
  );
  if (
    order.paymentMethod === "Cartão de Crédito" &&
    Number(order.cardFeePercent) > 0
  ) {
    return base * (1 + Number(order.cardFeePercent) / 100);
  }
  return base;
}

export function calculateCardFeeAmount(
  order: Pick<
    ServiceOrder,
    "items" | "discount" | "paymentMethod" | "cardFeePercent"
  >
): number {
  const base = Math.max(
    0,
    calculateSubtotal(order) - (Number(order.discount) || 0)
  );
  if (
    order.paymentMethod === "Cartão de Crédito" &&
    Number(order.cardFeePercent) > 0
  ) {
    return base * (Number(order.cardFeePercent) / 100);
  }
  return 0;
}

export function calculateInstallmentValue(
  order: Pick<
    ServiceOrder,
    "items" | "discount" | "paymentMethod" | "cardFeePercent" | "installments"
  >
): number {
  const total = calculateTotal(order);
  const count = Math.max(1, Number(order.installments) || 1);
  return total / count;
}

export function sanitizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  return `55${digits}`;
}

const MIN_SENDABLE_PHONE_DIGITS = 10;

export function canSendOrderLink(
  order: Pick<ServiceOrder, "customerPhone">
): boolean {
  return order.customerPhone.replace(/\D/g, "").length >= MIN_SENDABLE_PHONE_DIGITS;
}

export function formatPhoneInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length === 0) return "";
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatOrderNumber(num: number): string {
  return `#${String(num).padStart(4, "0")}`;
}

export function buildWhatsAppMessage(
  order: ServiceOrder,
  shop: ShopProfile,
  publicUrl?: string
): string {
  const firstName = order.customerName.trim().split(/\s+/)[0] || order.customerName;
  const total = calculateTotal(order);
  const statusLabel = ORDER_STATUS_META[order.status].shortLabel;
  const paymentTag = order.paid ? " · Pago" : "";
  const installmentTag =
    order.paymentMethod === "Cartão de Crédito" &&
    (order.installments || 1) > 1
      ? ` · ${order.installments}x de ${formatCurrency(calculateInstallmentValue(order))}`
      : "";

  const lines = [
    `Olá, ${firstName}! Segue sua *OS ${formatOrderNumber(order.number)}* (${shop.name}):`,
    `${order.itemTitle} · *${formatCurrency(total)}*${installmentTag} (${statusLabel}${paymentTag})`,
  ];

  if (publicUrl) {
    lines.push(
      "",
      publicUrl,
      "Para abrir, digite os 4 últimos números do seu WhatsApp."
    );
  }

  return lines.join("\n");
}

export function buildWhatsAppUrl(
  order: ServiceOrder,
  shop: ShopProfile,
  publicUrl?: string
): string {
  const phone = sanitizePhone(order.customerPhone);
  const text = encodeURIComponent(buildWhatsAppMessage(order, shop, publicUrl));
  if (phone) {
    return `https://wa.me/${phone}?text=${text}`;
  }
  return `https://wa.me/?text=${text}`;
}
