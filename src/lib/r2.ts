import crypto from "crypto";
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

let cachedS3: S3Client | null = null;

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID || "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || "";
  const bucket = process.env.R2_BUCKET_NAME || "";
  const publicUrl = (process.env.R2_PUBLIC_URL || "").replace(/\/$/, "");

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
    return null;
  }

  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl };
}

export function isR2Configured(): boolean {
  return Boolean(getR2Config());
}

export function getR2Status(): { configured: boolean; bucket: string | null } {
  const cfg = getR2Config();
  return {
    configured: Boolean(cfg),
    bucket: cfg?.bucket ?? null,
  };
}

export async function uploadToR2(params: {
  buffer: Buffer;
  contentType: string;
  folder: string;
  ext: string;
}): Promise<string | null> {
  const cfg = getR2Config();
  if (!cfg) return null;

  if (!cachedS3) {
    cachedS3 = new S3Client({
      region: "auto",
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }

  const key = `${params.folder}/${crypto.randomUUID()}.${params.ext}`;

  await cachedS3.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      Body: params.buffer,
      ContentType: params.contentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return `${cfg.publicUrl}/${key}`;
}

export async function deleteFromR2ByUrl(
  url: string | null | undefined,
  expectedShopId: string
): Promise<void> {
  if (!url || !expectedShopId) return;
  const cfg = getR2Config();
  if (!cfg) return;

  const prefix = `${cfg.publicUrl}/`;
  if (!url.startsWith(prefix)) return;

  const key = url.slice(prefix.length);
  if (key.includes("..") || key.includes("?") || key.includes("#")) return;

  // Regex estrita multi-tenant (evita path traversal entre lojas)
  const escapedShopId = expectedShopId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const strictKeyRe = new RegExp(
    `^shops/${escapedShopId}/(photo|logo)/[0-9a-f-]{36}\\.(webp|jpg|png)$`,
    "i"
  );
  if (!strictKeyRe.test(key)) return;

  if (!cachedS3) {
    cachedS3 = new S3Client({
      region: "auto",
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }

  try {
    await cachedS3.send(
      new DeleteObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
      })
    );
  } catch {
    // ignora falha de limpeza
  }
}
