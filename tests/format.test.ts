import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  calculateSubtotal,
  calculateTotal,
  calculateCardFeeAmount,
  calculateInstallmentValue,
  sanitizePhone,
  formatPhoneInput,
  formatOrderNumber,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
} from "@/lib/format";
import { ORDER_STATUS_META, type ServiceOrder, type ShopProfile } from "@/types/os";

const baseOrder: ServiceOrder = {
  id: "os-1",
  number: 42,
  createdAt: "2026-05-15T12:00:00.000Z",
  updatedAt: "2026-05-15T12:00:00.000Z",
  status: "pronta",
  customerName: "Maria Silva",
  customerPhone: "(11) 98765-4321",
  itemTitle: "iPhone 13 Pro",
  reportedIssue: "Tela quebrada",
  items: [
    { id: "i1", description: "Troca de tela", quantity: 1, unitPrice: 500 },
    { id: "i2", description: "Película", quantity: 2, unitPrice: 25 },
  ],
  discount: 50,
  warrantyDays: 90,
  paid: false,
  paymentMethod: "PIX",
};

const baseShop: ShopProfile = {
  name: "Oficina Tech",
  tagline: "Reparos rápidos",
  phone: "11999998888",
  address: "Rua A, 100",
  document: "12.345.678/0001-90",
  defaultWarrantyDays: 90,
  terms: "Garantia de 90 dias",
  accentColor: "blue",
  technicians: ["João"],
};

describe("@/lib/format", () => {
  describe("formatCurrency", () => {
    it("formats positive BRL values with R$ and comma decimal", () => {
      const res = formatCurrency(1234.56);
      assert.match(res, /R\$/);
      assert.match(res, /1\.?234,56/);
    });

    it("formats zero and invalid numbers as zero in BRL", () => {
      const zero = formatCurrency(0);
      assert.match(zero, /R\$\s*0,00/);
      assert.equal(formatCurrency(Number.NaN), zero);
      assert.equal(formatCurrency(Number.POSITIVE_INFINITY), zero);
      assert.equal(formatCurrency(Number.NEGATIVE_INFINITY), zero);
    });

    it("formats negative values with minus sign and BRL", () => {
      const res = formatCurrency(-49.9);
      assert.match(res, /-/);
      assert.match(res, /R\$/);
      assert.match(res, /49,90/);
    });
  });

  describe("formatDate & formatDateTime", () => {
    it("returns em-dash for undefined or empty string", () => {
      assert.equal(formatDate(undefined), "—");
      assert.equal(formatDate(""), "—");
      assert.equal(formatDateTime(undefined), "—");
      assert.equal(formatDateTime(""), "—");
    });

    it("formats valid ISO date in pt-BR dd/mm/yyyy", () => {
      const d = formatDate("2026-05-15T12:00:00.000Z");
      assert.match(d, /^\d{2}\/\d{2}\/2026$/);

      const dt = formatDateTime("2026-05-15T12:30:00.000Z");
      assert.match(dt, /\d{2}\/\d{2}\/2026/);
      assert.match(dt, /\d{2}:\d{2}/);
    });

    it("returns original string when date is invalid", () => {
      assert.equal(formatDate("not-a-date"), "not-a-date");
      assert.equal(formatDateTime("invalid-iso"), "invalid-iso");
    });
  });

  describe("financial calculations", () => {
    it("calculates subtotal and handles empty items", () => {
      assert.equal(calculateSubtotal({ items: [] }), 0);
      assert.equal(calculateSubtotal(baseOrder), 550);
    });

    it("never returns negative total when discount exceeds subtotal", () => {
      const total = calculateTotal({
        items: [{ id: "1", description: "Item", quantity: 1, unitPrice: 100 }],
        discount: 250,
        paymentMethod: "Cartão de Crédito",
        cardFeePercent: 5,
      });
      assert.equal(total, 0);
    });

    it("applies card fee only for Cartão de Crédito with positive cardFeePercent", () => {
      const creditWithFee = {
        items: baseOrder.items,
        discount: 50,
        paymentMethod: "Cartão de Crédito",
        cardFeePercent: 10,
      };
      assert.equal(calculateTotal(creditWithFee), 550);
      assert.equal(calculateCardFeeAmount(creditWithFee), 50);

      const pixWithFee = { ...creditWithFee, paymentMethod: "PIX" };
      assert.equal(calculateTotal(pixWithFee), 500);
      assert.equal(calculateCardFeeAmount(pixWithFee), 0);

      const cashWithFee = { ...creditWithFee, paymentMethod: "Dinheiro" };
      assert.equal(calculateTotal(cashWithFee), 500);
      assert.equal(calculateCardFeeAmount(cashWithFee), 0);

      const undefinedMethod = { ...creditWithFee, paymentMethod: undefined };
      assert.equal(calculateTotal(undefinedMethod), 500);
      assert.equal(calculateCardFeeAmount(undefinedMethod), 0);
    });

    it("satisfies total === max(0, subtotal - discount) + cardFeeAmount invariant", () => {
      const cases = [
        { items: baseOrder.items, discount: 50, paymentMethod: "Cartão de Crédito", cardFeePercent: 4.5 },
        { items: baseOrder.items, discount: 0, paymentMethod: "Cartão de Crédito", cardFeePercent: 0 },
        { items: baseOrder.items, discount: 999, paymentMethod: "Cartão de Crédito", cardFeePercent: 12 },
        { items: baseOrder.items, discount: 25, paymentMethod: "PIX", cardFeePercent: 5 },
      ];
      for (const c of cases) {
        const base = Math.max(0, calculateSubtotal(c) - c.discount);
        const fee = calculateCardFeeAmount(c);
        const total = calculateTotal(c);
        assert.ok(Math.abs(total - (base + fee)) < 1e-9);
      }
    });

    it("calculates installment value with minimum of 1 installment", () => {
      const order = {
        items: [{ id: "1", description: "Srv", quantity: 1, unitPrice: 300 }],
        discount: 0,
        paymentMethod: "Cartão de Crédito",
        cardFeePercent: 0,
      };
      assert.equal(calculateInstallmentValue({ ...order, installments: 3 }), 100);
      assert.equal(calculateInstallmentValue({ ...order, installments: 0 }), 300);
      assert.equal(calculateInstallmentValue({ ...order, installments: -2 }), 300);
      assert.equal(calculateInstallmentValue({ ...order, installments: undefined }), 300);
    });
  });

  describe("phone & order number formatting", () => {
    it("sanitizes phones and prefixes 55 for 10/11-digit Brazilian numbers", () => {
      assert.equal(sanitizePhone(""), "");
      assert.equal(sanitizePhone("abc-() "), "");
      assert.equal(sanitizePhone("(11) 98765-4321"), "5511987654321");
      assert.equal(sanitizePhone("(11) 3456-7890"), "551134567890");
      assert.equal(sanitizePhone("+55 (11) 98765-4321"), "5511987654321");
    });

    it("formats phone input progressively and caps at 11 digits", () => {
      assert.equal(formatPhoneInput(""), "");
      assert.equal(formatPhoneInput("11"), "(11");
      assert.equal(formatPhoneInput("1134567890"), "(11) 3456-7890");
      assert.equal(formatPhoneInput("11987654321"), "(11) 98765-4321");
      assert.equal(formatPhoneInput("(11) 98765-4321999"), "(11) 98765-4321");
    });

    it("formats order numbers with # and 4-digit zero padding", () => {
      assert.equal(formatOrderNumber(1), "#0001");
      assert.equal(formatOrderNumber(42), "#0042");
      assert.equal(formatOrderNumber(1005), "#1005");
      assert.equal(formatOrderNumber(12345), "#12345");
    });
  });

  describe("WhatsApp builders", () => {
    it("builds WhatsApp message with required fields, paid indicator, installments, and publicUrl", () => {
      const creditOrder: ServiceOrder = {
        ...baseOrder,
        paid: true,
        paymentMethod: "Cartão de Crédito",
        installments: 3,
        cardFeePercent: 0,
      };
      const publicUrl = "https://mandaos.app/os/abc123";
      const msg = buildWhatsAppMessage(creditOrder, baseShop, publicUrl);

      assert.ok(msg.includes("Maria"));
      assert.ok(msg.includes("#0042"));
      assert.ok(msg.includes(baseShop.name));
      assert.ok(msg.includes(creditOrder.itemTitle));
      const statusMeta = ORDER_STATUS_META[creditOrder.status];
      assert.ok(
        msg.includes(statusMeta.label) || msg.includes(statusMeta.shortLabel)
      );
      assert.match(msg, /500,00/);
      assert.match(msg, /pago/i);
      assert.match(msg, /3x\s+de/i);
      assert.ok(msg.includes(publicUrl));
    });

    it("builds valid wa.me URL with phone when available and without phone when empty", () => {
      const withPhone = new URL(buildWhatsAppUrl(baseOrder, baseShop));
      assert.equal(withPhone.origin, "https://wa.me");
      assert.equal(withPhone.pathname, "/5511987654321");
      assert.ok(withPhone.searchParams.get("text")?.includes("#0042"));

      const withoutPhone = new URL(
        buildWhatsAppUrl({ ...baseOrder, customerPhone: "---" }, baseShop)
      );
      assert.equal(withoutPhone.origin, "https://wa.me");
      assert.equal(withoutPhone.pathname, "/");
      assert.ok(withoutPhone.searchParams.get("text")?.includes("#0042"));
    });
  });
});
