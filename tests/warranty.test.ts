import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeWarrantyExpiration,
  createWarrantySeal,
  verifyWarrantySeal,
} from "@/lib/warranty";
// Pelo alias: o loader do node --test não resolve caminho relativo sem extensão no Windows.
import { signLegacySeal, TEST_SIGNING_SECRET } from "@/../tests/app/support/legacy-seal";
import type { ServiceOrder, ShopProfile } from "@/types/os";

const shop: Pick<ShopProfile, "name" | "document"> = {
  name: "Tech Fix Assistência",
  document: "12.345.678/0001-99",
};

const orderBase: Omit<ServiceOrder, "ownerToken" | "warrantySeal"> = {
  id: "order-100",
  number: 100,
  createdAt: "2026-06-01T10:00:00.000Z",
  updatedAt: "2026-06-01T10:00:00.000Z",
  status: "entregue",
  customerName: "Carlos Souza",
  customerPhone: "11999990000",
  itemTitle: "MacBook Air M2",
  reportedIssue: "Não carrega",
  items: [
    { id: "1", description: "Reparo placa", quantity: 1, unitPrice: 800 },
    { id: "2", description: "Limpeza", quantity: 1, unitPrice: 100 },
  ],
  discount: 50,
  warrantyDays: 90,
  paid: true,
  paymentMethod: "PIX",
};

describe("@/lib/warranty", () => {
  describe("computeWarrantyExpiration", () => {
    it("returns undefined for non-positive warrantyDays or invalid date", () => {
      assert.equal(computeWarrantyExpiration("2026-06-01T10:00:00.000Z", 0), undefined);
      assert.equal(computeWarrantyExpiration("2026-06-01T10:00:00.000Z", -15), undefined);
      assert.equal(computeWarrantyExpiration("not-a-date", 90), undefined);
      assert.equal(computeWarrantyExpiration("", 30), undefined);
    });

    it("computes exact ISO expiration date", () => {
      const issued = "2026-06-01T10:00:00.000Z";
      const expires = computeWarrantyExpiration(issued, 90);
      assert.ok(expires);
      assert.equal(
        Date.parse(expires) - Date.parse(issued),
        90 * 24 * 60 * 60 * 1000
      );
    });
  });

  describe("createWarrantySeal & verifyWarrantySeal", () => {
    it("creates a valid seal and verifies it", () => {
      const seal = createWarrantySeal(orderBase, shop);
      assert.match(seal.authCode, /^MND-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
      assert.match(seal.signature, /^[0-9a-f]+$/i);
      assert.equal(seal.issuedAt, orderBase.createdAt);
      assert.ok(seal.expiresAt);

      const valid = verifyWarrantySeal({ ...orderBase, warrantySeal: seal }, shop);
      assert.equal(valid, true);
    });

    it("uses existingIssuedAt when provided", () => {
      const customIssued = "2026-07-01T15:00:00.000Z";
      const seal = createWarrantySeal(orderBase, shop, customIssued);
      assert.equal(seal.issuedAt, customIssued);
      assert.equal(
        verifyWarrantySeal({ ...orderBase, warrantySeal: seal }, shop),
        true
      );
    });

    it("rejects missing or incomplete warrantySeal", () => {
      const seal = createWarrantySeal(orderBase, shop);
      assert.equal(verifyWarrantySeal({ ...orderBase }, shop), false);
      assert.equal(
        verifyWarrantySeal({ ...orderBase, warrantySeal: { ...seal, signature: "" } }, shop),
        false
      );
      assert.equal(
        verifyWarrantySeal({ ...orderBase, warrantySeal: { ...seal, authCode: "" } }, shop),
        false
      );
      assert.equal(
        verifyWarrantySeal({ ...orderBase, warrantySeal: { ...seal, issuedAt: "" } }, shop),
        false
      );
    });

    it("rejects tampering with any critical order, shop, or seal field", () => {
      const seal = createWarrantySeal(orderBase, shop);
      const signed = { ...orderBase, warrantySeal: seal };

      const flipLastChar = (s: string) =>
        s.slice(0, -1) + (s.at(-1) === "0" ? "1" : "0");

      assert.equal(verifyWarrantySeal({ ...signed, customerName: "Outro Nome" }, shop), false);
      assert.equal(verifyWarrantySeal({ ...signed, itemTitle: "iPhone 15" }, shop), false);
      assert.equal(verifyWarrantySeal({ ...signed, discount: 100 }, shop), false);
      assert.equal(verifyWarrantySeal({ ...signed, warrantyDays: 180 }, shop), false);
      assert.equal(verifyWarrantySeal({ ...signed, number: 101 }, shop), false);
      assert.equal(
        verifyWarrantySeal(
          {
            ...signed,
            items: [{ id: "1", description: "Reparo placa", quantity: 1, unitPrice: 801 }],
          },
          shop
        ),
        false
      );
      assert.equal(
        verifyWarrantySeal(
          {
            ...signed,
            items: [{ id: "1", description: "Alterado", quantity: 1, unitPrice: 800 }, signed.items[1]],
          },
          shop
        ),
        false
      );
      assert.equal(
        verifyWarrantySeal({ ...signed, warrantySeal: { ...seal, signature: flipLastChar(seal.signature) } }, shop),
        false
      );
      assert.equal(
        verifyWarrantySeal({ ...signed, warrantySeal: { ...seal, authCode: flipLastChar(seal.authCode) } }, shop),
        false
      );
      assert.equal(
        verifyWarrantySeal({ ...signed, warrantySeal: { ...seal, issuedAt: "2026-06-02T10:00:00.000Z" } }, shop),
        false
      );
      assert.equal(
        verifyWarrantySeal({ ...signed, warrantySeal: { ...seal, expiresAt: "2027-01-01T00:00:00.000Z" } }, shop),
        false
      );
    });

    it("keeps the seal valid when the current shop changes", () => {
      const signed = { ...orderBase, warrantySeal: createWarrantySeal(orderBase, shop) };
      const renamed = { name: "Outra Loja", document: "00.000.000/0001-00" };

      assert.equal(verifyWarrantySeal(signed, renamed), true);
    });

    it("rejects tampering with the shop name or document kept inside the seal", () => {
      const seal = createWarrantySeal(orderBase, shop);
      const tampered = [
        { ...seal, shopName: "Outra Loja" },
        { ...seal, shopDocument: "00.000.000/0001-00" },
      ];

      for (const warrantySeal of tampered) {
        assert.equal(verifyWarrantySeal({ ...orderBase, warrantySeal }, shop), false);
      }
    });

    it("keeps rejecting an old seal, without those fields, for another shop", (t) => {
      const previousSecret = process.env.WARRANTY_SIGNING_SECRET;
      process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
      t.after(() => {
        if (previousSecret === undefined) delete process.env.WARRANTY_SIGNING_SECRET;
        else process.env.WARRANTY_SIGNING_SECRET = previousSecret;
      });
      const fields = { ...orderBase, shareCode: "abcdefgh2345" };
      const warrantySeal = signLegacySeal(
        fields,
        shop,
        850,
        orderBase.createdAt,
        "2026-08-30T10:00:00.000Z"
      );
      const signed = { ...fields, warrantySeal };

      assert.equal(verifyWarrantySeal(signed, shop), true);
      assert.equal(verifyWarrantySeal(signed, { ...shop, name: "Outra Loja" }), false);
      assert.equal(verifyWarrantySeal(signed, { ...shop, document: "00.000.000/0001-00" }), false);
    });
  });
});
