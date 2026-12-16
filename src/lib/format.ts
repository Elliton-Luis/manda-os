import { ORDER_STATUS_META, ServiceOrder, ShopProfile } from "@/types/os";

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value || 0);
}

export function formatDate(isoDate?: string): string {
  if (!isoDate) return "—";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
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
  order: Pick<ServiceOrder, "items" | "discount">
): number {
  const subtotal = calculateSubtotal(order);
  return Math.max(0, subtotal - (Number(order.discount) || 0));
}

export function sanitizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  return `55${digits}`;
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
  const total = calculateTotal(order);
  const statusLabel = ORDER_STATUS_META[order.status].label;

  const lines = [
    `Olá, *${order.customerName}*! 👋`,
    `Segue sua Ordem de Serviço da *${shop.name}*:`,
    "",
    `📄 *OS ${formatOrderNumber(order.number)}*`,
    `🔧 *Item/Serviço:* ${order.itemTitle}`,
    `📌 *Status:* ${statusLabel}`,
    `💰 *Valor total:* ${formatCurrency(total)}${order.paid ? " (Pago)" : ""}`,
  ];

  if (order.estimatedDelivery) {
    lines.push(`📅 *Previsão:* ${formatDate(order.estimatedDelivery)}`);
  }

  if (publicUrl) {
    lines.push("", `👉 Acompanhe ou veja o comprovante completo:`, publicUrl);
  }

  lines.push("", `Qualquer dúvida, estou por aqui!`);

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
