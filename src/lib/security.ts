import { NextResponse } from "next/server";

const SAFE_DATA_IMAGE_RE =
  /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeMediaUrl(
  val: unknown,
  shopId?: string,
  maxDataUrlLength = 250000
): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;

  // Bloqueia data:image/svg+xml e qualquer formato ativo
  if (trimmed.startsWith("data:")) {
    if (trimmed.length <= maxDataUrlLength && SAFE_DATA_IMAGE_RE.test(trimmed)) {
      return trimmed;
    }
    return null;
  }

  // URLs externas só são aceitas se apontarem estritamente para o nosso bucket R2
  const r2Public = (process.env.R2_PUBLIC_URL || "").replace(/\/$/, "");
  if (r2Public && trimmed.startsWith(`${r2Public}/`) && trimmed.length <= 500) {
    const key = trimmed.slice(r2Public.length + 1);
    if (key.includes("..") || key.includes("?") || key.includes("#")) {
      return null;
    }
    if (shopId) {
      const strictShopRe = new RegExp(
        `^shops/${shopId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(photo|logo)/[0-9a-f-]{36}\\.(webp|jpg|png)$`,
        "i"
      );
      return strictShopRe.test(key) ? trimmed : null;
    }
    if (/^shops\/[0-9a-f-]{36}\/(photo|logo)\/[0-9a-f-]{36}\.(webp|jpg|png)$/i.test(key)) {
      return trimmed;
    }
  }

  return null;
}

export function sanitizePhotosArray(raw: unknown, shopId?: string): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const item of raw) {
    if (result.length >= 5) break;
    const clean = sanitizeMediaUrl(item, shopId, 250000);
    if (clean) result.push(clean);
  }
  return result;
}

/**
 * Valida magic bytes reais de WebP, JPEG ou PNG (não confia apenas no file.type).
 */
export function detectImageFormat(
  buffer: Buffer
): { mime: string; ext: string } | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }

  return null;
}

/** Impede que navegador ou proxy guarde a resposta. */
export function withNoStore<T extends Response>(response: T): T {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/**
 * Lê corpo JSON respeitando limite rígido de bytes (previne DoS de memória).
 */
export async function readJsonWithLimit<T = Record<string, unknown>>(
  request: Request,
  maxBytes: number
): Promise<{ data?: T; errorResponse?: NextResponse }> {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxBytes) {
    return {
      errorResponse: NextResponse.json(
        { error: "Payload excede o tamanho máximo permitido." },
        { status: 413 }
      ),
    };
  }

  const rawText = await request.text();
  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    return {
      errorResponse: NextResponse.json(
        { error: "Payload excede o tamanho máximo permitido." },
        { status: 413 }
      ),
    };
  }

  try {
    return { data: JSON.parse(rawText) as T };
  } catch {
    return {
      errorResponse: NextResponse.json(
        { error: "JSON inválido." },
        { status: 400 }
      ),
    };
  }
}

/**
 * Valida Origin em requisições de mutação autenticadas (defesa CSRF extra para subdomínios).
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // clientes não-browser ou same-origin sem Origin header
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

const SAFE_HOSTNAME_RE = /^[a-z0-9.-]+(:\d{1,5})?$/i;

/**
 * Resolve a origem canônica da aplicação com proteção contra Host Header Injection e Open Redirect.
 * Em produção, prioriza NEXT_PUBLIC_APP_URL / VERCEL_PROJECT_PRODUCTION_URL e força https://.
 */
export function resolveSafeBaseOrigin(request: Request): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "")
    .trim()
    .replace(/\/$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // ignore invalid env
    }
  }

  if (process.env.NODE_ENV === "production") {
    const vercelProd = (process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim();
    if (vercelProd && SAFE_HOSTNAME_RE.test(vercelProd)) {
      return `https://${vercelProd}`;
    }
    const vercelUrl = (process.env.VERCEL_URL || "").trim();
    if (vercelUrl && SAFE_HOSTNAME_RE.test(vercelUrl)) {
      return `https://${vercelUrl}`;
    }
  }

  const reqUrl = new URL(request.url);
  if (process.env.NODE_ENV === "production") {
    return `https://${reqUrl.host}`;
  }
  return reqUrl.origin;
}
