import crypto from "crypto";

const PREFIX = "enc:v1:";

function getEncryptionKey(): Buffer {
  const raw =
    process.env.DATA_ENCRYPTION_KEY ||
    process.env.WARRANTY_SIGNING_SECRET ||
    "mandaos-dev-local-encryption-key";
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptPii(plaintext?: string | null): string {
  if (!plaintext) return "";
  if (plaintext.startsWith(PREFIX)) return plaintext;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString("base64url")}:${authTag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptPii(value?: string | null): string {
  if (!value) return "";
  if (!value.startsWith(PREFIX)) return value; // Retrocompatibilidade com dados antigos

  try {
    const rest = value.slice(PREFIX.length);
    const parts = rest.split(":");
    if (parts.length !== 3) return "";

    const iv = Buffer.from(parts[0], "base64url");
    const authTag = Buffer.from(parts[1], "base64url");
    const ciphertext = Buffer.from(parts[2], "base64url");

    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      iv
    );
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}
