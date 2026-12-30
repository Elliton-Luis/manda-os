import crypto from "crypto";

const PREFIX_V2 = "enc:v2:";
const PREFIX_V1 = "enc:v1:";

export function getMasterSecret(): string {
  const secret =
    process.env.DATA_ENCRYPTION_KEY || process.env.WARRANTY_SIGNING_SECRET || "";
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "DATA_ENCRYPTION_KEY ou WARRANTY_SIGNING_SECRET não configurada em produção."
      );
    }
    return "mandaos-dev-local-encryption-key";
  }
  return secret;
}

function getKeyV2(): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(getMasterSecret(), "utf8"),
      Buffer.alloc(0),
      Buffer.from("mandaos:pii:aes-256-gcm:v2", "utf8"),
      32
    )
  );
}

// Chave legada v1 mantida apenas para leitura retrocompatível de registros antigos
function getKeyV1(): Buffer {
  return crypto.createHash("sha256").update(getMasterSecret()).digest();
}

export function encryptPii(plaintext?: string | null): string {
  if (!plaintext) return "";

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKeyV2(), iv, {
    authTagLength: 16,
  });
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${PREFIX_V2}${iv.toString("base64url")}:${authTag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

function decryptWithKey(encoded: string, key: Buffer): string {
  const parts = encoded.split(":");
  if (parts.length !== 3) return "";

  const iv = Buffer.from(parts[0], "base64url");
  const authTag = Buffer.from(parts[1], "base64url");
  const ciphertext = Buffer.from(parts[2], "base64url");

  if (iv.length !== 12 || authTag.length !== 16) return "";

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: 16,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function decryptPii(value?: string | null): string {
  if (!value) return "";

  try {
    if (value.startsWith(PREFIX_V2)) {
      return decryptWithKey(value.slice(PREFIX_V2.length), getKeyV2());
    }
    if (value.startsWith(PREFIX_V1)) {
      return decryptWithKey(value.slice(PREFIX_V1.length), getKeyV1());
    }
    return value; // Retrocompatibilidade com texto puro antigo
  } catch {
    return "";
  }
}
