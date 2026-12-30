import { beforeAll, describe, expect, it } from "vitest";
import { describeWarrantyPeriod, resolveDeliveredAt } from "@/lib/warranty-period";
import type { OrderStatus } from "@/types/os";

const NOW_ISO = "2026-12-29T15:00:00.000Z";
const EARLIER = "2026-12-01T10:00:00.000Z";

// Fuso diferente do exigido: o texto não pode depender do fuso da máquina.
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});

describe("resolveDeliveredAt", () => {
  it.each<[string, OrderStatus | undefined, string | undefined, OrderStatus, string | undefined]>([
    ["comp. 1: de pronta para entregue usa agora", "pronta", undefined, "entregue", NOW_ISO],
    ["comp. 1: criada já entregue usa agora", undefined, undefined, "entregue", NOW_ISO],
    ["comp. 2: continua entregue mantém a data", "entregue", EARLIER, "entregue", EARLIER],
    ["comp. 2: entregue antiga continua sem data", "entregue", undefined, "entregue", undefined],
    ["comp. 3: sai de entregue apaga a data", "entregue", EARLIER, "pronta", undefined],
    ["comp. 3: criada não entregue não tem data", undefined, undefined, "orcamento", undefined],
    ["comp. 3: volta para entregue usa a nova data", "pronta", EARLIER, "entregue", NOW_ISO],
  ])("%s", (_rule, previousStatus, previousDeliveredAt, nextStatus, expected) => {
    const deliveredAt = resolveDeliveredAt({
      previousStatus,
      previousDeliveredAt,
      nextStatus,
      nowIso: NOW_ISO,
    });

    expect(deliveredAt).toBe(expected);
  });
});

type Order = Parameters<typeof describeWarrantyPeriod>[0];

// Entrega em 02/12/2026 02:00 UTC + 30 dias = 01/01/2027 02:00 UTC = 31/12/2026 em São Paulo.
const DELIVERED: Order = {
  status: "entregue",
  warrantyDays: 30,
  deliveredAt: "2026-12-02T02:00:00.000Z",
  warrantySeal: { issuedAt: "2026-01-01T12:00:00.000Z" },
};

describe("comp. 4 e 8: describeWarrantyPeriod", () => {
  it.each<[string, string, string]>([
    ["antes do fim", "2026-12-15T00:00:00.000Z", "Garantia válida até 31/12/2026"],
    ["no instante do fim", "2027-01-01T02:00:00.000Z", "Garantia válida até 31/12/2026"],
    ["1 ms depois do fim", "2027-01-01T02:00:00.001Z", "Garantia expirada em 31/12/2026"],
  ])("conta desde a entrega, no fuso de São Paulo: %s", (_case, now, expected) => {
    expect(describeWarrantyPeriod(DELIVERED, new Date(now))).toBe(expected);
  });

  it("comp. 4: entregue antiga, sem deliveredAt, conta desde o issuedAt do selo", () => {
    const order: Order = { ...DELIVERED, deliveredAt: undefined };

    const text = describeWarrantyPeriod(order, new Date("2026-12-29T00:00:00.000Z"));

    expect(text).toBe("Garantia expirada em 31/01/2026");
  });

  it.each<[string, Order, string]>([
    ["cancelada vem antes de sem prazo", { status: "cancelada", warrantyDays: 0 }, "Garantia cancelada"],
    ["cancelada com prazo", { ...DELIVERED, status: "cancelada" }, "Garantia cancelada"],
    ["zero dias", { status: "pronta", warrantyDays: 0 }, "Sem prazo de garantia"],
    ["dias negativos", { ...DELIVERED, warrantyDays: -1 }, "Sem prazo de garantia"],
    [
      "não entregue, mesmo com selo",
      { status: "pronta", warrantyDays: 90, warrantySeal: DELIVERED.warrantySeal },
      "Garantia de 90 dias a partir da entrega",
    ],
    ["não entregue, 1 dia", { status: "orcamento", warrantyDays: 1 }, "Garantia de 1 dia a partir da entrega"],
    ["entregue sem data e sem selo", { status: "entregue", warrantyDays: 90 }, "Garantia de 90 dias"],
    [
      "entregue com data-base inválida, 1 dia",
      { status: "entregue", warrantyDays: 1, warrantySeal: { issuedAt: "ontem" } },
      "Garantia de 1 dia",
    ],
  ])("comp. 8: %s", (_case, order, expected) => {
    expect(describeWarrantyPeriod(order, new Date(NOW_ISO))).toBe(expected);
  });
});
