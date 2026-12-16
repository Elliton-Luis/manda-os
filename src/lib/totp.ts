import crypto from "crypto";
import { checkRateLimit, timingSafeSecretCompare } from "@/lib/kv";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function decodeBase32(input: string): Buffer | null {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, "");
  if (!clean) return null;

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

function generateHotp(secret: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  buf.writeUInt32BE(high, 0);
  buf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac("sha1", secret).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1_000_000).padStart(6, "0");
}

export function isTotpConfigured(): boolean {
  const raw = (process.env.ADMIN_TOTP_SECRET || "").trim();
  if (!raw) return false;
  const decoded = decodeBase32(raw);
  return Boolean(decoded && decoded.length >= 10);
}

/**
 * Valida código TOTP de 6 dígitos (RFC 6238, janela ±30s) com proteção anti-replay.
 */
export async function verifyAdminTotp(
  rawCode: string,
  scope: "login" | "backup" = "login"
): Promise<boolean> {
  const rawSecret = (process.env.ADMIN_TOTP_SECRET || "").trim();
  const secret = decodeBase32(rawSecret);
  if (!secret || secret.length < 10) return false;

  const digits = rawCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(digits)) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);

  for (const offset of [-1, 0, 1]) {
    const step = currentStep + offset;
    const expected = generateHotp(secret, step);
    if (timingSafeSecretCompare(digits, expected)) {
      // Anti-replay: cada código de 6 dígitos só pode ser aceito uma única vez por escopo
      const fresh = await checkRateLimit(`totp-used:${scope}:${step}`, 1, 90);
      return fresh;
    }
  }

  return false;
}
