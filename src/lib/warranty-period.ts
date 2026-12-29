import { OrderStatus, ServiceOrder } from "@/types/os";
import { formatDate } from "@/lib/format";

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const WARRANTY_TIME_ZONE = "America/Sao_Paulo";

type WarrantyPeriodOrder = Pick<
  ServiceOrder,
  "status" | "warrantyDays" | "deliveredAt"
> & { warrantySeal?: { issuedAt: string } };

export function resolveDeliveredAt({
  previousStatus,
  previousDeliveredAt,
  nextStatus,
  nowIso,
}: {
  previousStatus: OrderStatus | undefined;
  previousDeliveredAt: string | undefined;
  nextStatus: OrderStatus;
  nowIso: string;
}): string | undefined {
  if (nextStatus !== "entregue") return undefined;
  if (previousStatus === "entregue") return previousDeliveredAt;
  return nowIso;
}

// OS entregue antes de existir `deliveredAt` conta o prazo da emissão do selo.
function findWarrantyEnd(order: WarrantyPeriodOrder): Date | undefined {
  if (order.status !== "entregue" || order.warrantyDays <= 0) return undefined;
  const startIso = order.deliveredAt || order.warrantySeal?.issuedAt;
  const start = new Date(startIso || "").getTime();
  if (Number.isNaN(start)) return undefined;
  return new Date(start + order.warrantyDays * DAY_IN_MS);
}

export function isWarrantyExpired(
  order: WarrantyPeriodOrder,
  now: Date = new Date()
): boolean {
  const end = findWarrantyEnd(order);
  return Boolean(end && end.getTime() < now.getTime());
}

export function describeWarrantyPeriod(
  order: WarrantyPeriodOrder,
  now: Date = new Date()
): string {
  if (order.status === "cancelada") return "Garantia cancelada";
  if (order.warrantyDays <= 0) return "Sem prazo de garantia";

  const duration = `${order.warrantyDays} ${order.warrantyDays === 1 ? "dia" : "dias"}`;
  if (order.status !== "entregue") {
    return `Garantia de ${duration} a partir da entrega`;
  }

  const end = findWarrantyEnd(order);
  if (!end) return `Garantia de ${duration}`;

  const endDate = formatDate(end.toISOString(), WARRANTY_TIME_ZONE);
  return isWarrantyExpired(order, now)
    ? `Garantia expirada em ${endDate}`
    : `Garantia válida até ${endDate}`;
}
