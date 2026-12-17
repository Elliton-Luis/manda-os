import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  generateSecureCode,
  generateOwnerToken,
  hashToken,
  timingSafeSecretCompare,
  verifyOwnerToken,
  maskPhoneForPublic,
  toPublicRecord,
  checkRateLimit,
  type StoredShareRecord,
} from "@/lib/kv";
import type { ServiceOrder, ShopProfile } from "@/types/os";

const sampleOrder: ServiceOrder = {
  id: "os-1",
  number: 7,
  createdAt: "2026-06-01T12:00:00.000Z",
  updatedAt: "2026-06-01T12:00:00.000Z",
  status: "em_andamento",
  customerName: "Ana Paula",
  customerPhone: "11987654321",
  itemTitle: "Notebook Dell",
  reportedIssue: "Não liga",
  technicalNotes: "Placa-mãe com curto interno - uso interno",
  items: [{ id: "1", description: "Diagnóstico", quantity: 1, unitPrice: 120 }],
  discount: 0,
  warrantyDays: 90,
  paid: false,
};

const sampleShop: ShopProfile = {
  name: "Loja Central",
  tagline: "Assistência",
  phone: "11911112222",
  address: "Av. Paulista, 10",
  document: "11.111.111/0001-11",
  defaultWarrantyDays: 90,
  terms: "Termos",
  accentColor: "blue",
  technicians: ["Carlos"],
};

describe("@/lib/kv", () => {
  it("generateSecureCode produces distinct alphanumeric URL-safe codes with requested length", () => {
    const c1 = generateSecureCode();
    const c2 = generateSecureCode();
    const c20 = generateSecureCode(20);

    assert.equal(c1.length, 12);
    assert.equal(c20.length, 20);
    assert.notEqual(c1, c2);
    assert.match(c1, /^[A-Za-z0-9_-]+$/);
    assert.match(c20, /^[A-Za-z0-9_-]+$/);
  });

  it("generateOwnerToken produces distinct non-empty tokens", () => {
    const t1 = generateOwnerToken();
    const t2 = generateOwnerToken();
    assert.ok(t1.length > 0);
    assert.notEqual(t1, t2);
  });

  it("hashToken produces deterministic 64-char SHA-256 hex", () => {
    const h1 = hashToken("secret-token");
    const h2 = hashToken("secret-token");
    const h3 = hashToken("other-token");

    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.match(h1, /^[0-9a-f]{64}$/);
  });

  it("timingSafeSecretCompare compares exact equality safely", () => {
    assert.equal(timingSafeSecretCompare("abc123", "abc123"), true);
    assert.equal(timingSafeSecretCompare("abc123", "abc124"), false);
    assert.equal(timingSafeSecretCompare("abc", "abcd"), false);
    assert.equal(timingSafeSecretCompare("", ""), false);
  });

  it("verifyOwnerToken validates provided token against stored hash", () => {
    const token = generateOwnerToken();
    const hash = hashToken(token);

    assert.equal(verifyOwnerToken(token, hash), true);
    assert.equal(verifyOwnerToken("wrong-token", hash), false);
    assert.equal(verifyOwnerToken("", hash), false);
    assert.equal(verifyOwnerToken(null, hash), false);
    assert.equal(verifyOwnerToken(undefined, hash), false);
    assert.equal(verifyOwnerToken(token, undefined), false);
  });

  it("maskPhoneForPublic masks middle digits while keeping DDD and last 4 digits", () => {
    assert.equal(maskPhoneForPublic(undefined), "");
    assert.equal(maskPhoneForPublic(""), "");

    const masked = maskPhoneForPublic("(11) 98765-4321");
    assert.ok(masked.includes("11"));
    assert.ok(masked.includes("4321"));
    assert.ok(!masked.includes("98765"));
  });

  it("toPublicRecord strips ownerTokenHash, technicalNotes, and masks customerPhone", () => {
    const stored: StoredShareRecord = {
      order: sampleOrder,
      shop: sampleShop,
      ownerTokenHash: hashToken("secret"),
      updatedAt: "2026-06-01T12:00:00.000Z",
    };

    const pub = toPublicRecord(stored) as unknown as Record<string, unknown>;
    assert.equal("ownerTokenHash" in pub, false);

    const pubOrder = pub.order as Record<string, unknown>;
    assert.equal("technicalNotes" in pubOrder, false);
    assert.equal("customerPhone" in pubOrder, false);
    assert.equal(typeof pubOrder.customerPhoneMasked, "string");
    assert.ok((pubOrder.customerPhoneMasked as string).includes("4321"));
    assert.ok(!(pubOrder.customerPhoneMasked as string).includes("98765"));
  });

  it("checkRateLimit enforces limits per key independently", async () => {
    const keyA = `test-rl-a-${Date.now()}-${Math.random()}`;
    const keyB = `test-rl-b-${Date.now()}-${Math.random()}`;

    const r1 = await checkRateLimit(keyA, 2, 60);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    assert.equal(typeof r1.resetAt, "number");

    const r2 = await checkRateLimit(keyA, 2, 60);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);

    const r3 = await checkRateLimit(keyA, 2, 60);
    assert.equal(r3.allowed, false);
    assert.equal(r3.remaining, 0);

    const rB = await checkRateLimit(keyB, 2, 60);
    assert.equal(rB.allowed, true);
    assert.equal(rB.remaining, 1);
  });
});
