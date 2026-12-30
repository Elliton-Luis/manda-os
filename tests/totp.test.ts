import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { isTotpConfigured, verifyAdminTotp } from "@/lib/totp";

const ORIGINAL_SECRET = process.env.ADMIN_TOTP_SECRET;

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.ADMIN_TOTP_SECRET;
  else process.env.ADMIN_TOTP_SECRET = ORIGINAL_SECRET;
});

function base32ToBuffer(base32: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = base32.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 char: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotp(secretBase32: string, nowMs = Date.now()): string {
  const key = base32ToBuffer(secretBase32);
  const counter = Math.floor(nowMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

describe("@/lib/totp", () => {
  it("isTotpConfigured reflects ADMIN_TOTP_SECRET presence", () => {
    delete process.env.ADMIN_TOTP_SECRET;
    assert.equal(isTotpConfigured(), false);

    process.env.ADMIN_TOTP_SECRET = "";
    assert.equal(isTotpConfigured(), false);

    process.env.ADMIN_TOTP_SECRET = "JBSWY3DPEHPK3PXP";
    assert.equal(isTotpConfigured(), true);
  });

  it("verifyAdminTotp returns false when unconfigured", async () => {
    delete process.env.ADMIN_TOTP_SECRET;
    assert.equal(await verifyAdminTotp("123456"), false);
  });

  it("accepts a valid RFC 6238 6-digit TOTP only once", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-06-01T10:00:00.000Z") });
    const secret = "JBSWY3DPEHPK3PXP";
    process.env.ADMIN_TOTP_SECRET = secret;
    const valid = generateTotp(secret);

    assert.equal(await verifyAdminTotp(valid), true);
    assert.equal(await verifyAdminTotp(valid), false);
    assert.equal(await verifyAdminTotp(`${valid.slice(0, 3)} ${valid.slice(3)}`), false);
  });

  it("tolerates spaces in a code not used before", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-06-01T11:00:00.000Z") });
    const secret = "JBSWY3DPEHPK3PXP";
    process.env.ADMIN_TOTP_SECRET = secret;
    const valid = generateTotp(secret);

    assert.equal(await verifyAdminTotp(`${valid.slice(0, 3)} ${valid.slice(3)}`), true);
  });

  it("rejects empty, malformed, wrong-length, or incorrect codes", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    process.env.ADMIN_TOTP_SECRET = secret;
    const valid = generateTotp(secret);
    const wrong = String((Number(valid) + 1) % 1_000_000).padStart(6, "0");

    assert.equal(await verifyAdminTotp(""), false);
    assert.equal(await verifyAdminTotp("12345"), false);
    assert.equal(await verifyAdminTotp("1234567"), false);
    assert.equal(await verifyAdminTotp("abcdef"), false);
    assert.equal(await verifyAdminTotp(wrong), false);
  });
});
