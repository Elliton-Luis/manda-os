import crypto from "crypto";
import { ServiceOrder, ShopProfile, WarrantySeal } from "@/types/os";
import { calculateTotal } from "@/lib/format";
import { resolveSealSigner } from "@/lib/seal-signer";

function getSigningSecret(): string {
  const secret = process.env.WARRANTY_SIGNING_SECRET || "";
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "WARRANTY_SIGNING_SECRET não configurada em produção."
      );
    }
    return "mandaos-dev-local-signing-secret";
  }
  return secret;
}

function buildCanonicalPayload(
  order: Omit<ServiceOrder, "ownerToken" | "warrantySeal">,
  shop: Pick<ShopProfile, "name" | "document">,
  issuedAt: string,
  expiresAt?: string
): string {
  const total = calculateTotal(order);
  const canonicalItems = order.items.map((item) => ({
    d: item.description,
    q: item.quantity,
    p: item.unitPrice,
  }));

  return JSON.stringify({
    v: 1,
    code: order.shareCode || order.id,
    num: order.number,
    shop: shop.name,
    doc: shop.document || "",
    customer: order.customerName,
    item: order.itemTitle,
    items: canonicalItems,
    discount: order.discount,
    total,
    warrantyDays: order.warrantyDays,
    issuedAt,
    expiresAt: expiresAt || "",
  });
}

function formatAuthCode(signatureHex: string): string {
  const upper = signatureHex.slice(0, 12).toUpperCase();
  return `MND-${upper.slice(0, 4)}-${upper.slice(4, 8)}-${upper.slice(8, 12)}`;
}

export function computeWarrantyExpiration(
  issuedAtIso: string,
  warrantyDays: number
): string | undefined {
  if (!warrantyDays || warrantyDays <= 0) return undefined;
  const base = new Date(issuedAtIso);
  if (Number.isNaN(base.getTime())) return undefined;
  base.setDate(base.getDate() + warrantyDays);
  return base.toISOString();
}

export function createWarrantySeal(
  order: Omit<ServiceOrder, "ownerToken" | "warrantySeal">,
  shop: Pick<ShopProfile, "name" | "document">,
  existingIssuedAt?: string
): WarrantySeal {
  const issuedAt = existingIssuedAt || order.createdAt || new Date().toISOString();
  const expiresAt = computeWarrantyExpiration(issuedAt, order.warrantyDays);
  const payload = buildCanonicalPayload(order, shop, issuedAt, expiresAt);

  const signature = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");

  return {
    authCode: formatAuthCode(signature),
    signature,
    issuedAt,
    expiresAt,
    shopName: shop.name,
    shopDocument: shop.document || "",
  };
}

/** Se o conteúdo assinado não mudou, mantém a assinatura e a loja do selo anterior. */
export function resealWarranty(
  order: Omit<ServiceOrder, "ownerToken" | "warrantySeal">,
  currentShop: Pick<ShopProfile, "name" | "document">,
  previousSeal: WarrantySeal | undefined
): WarrantySeal {
  if (previousSeal) {
    const signer = resolveSealSigner(previousSeal, currentShop);
    const kept = createWarrantySeal(order, signer, previousSeal.issuedAt);
    if (kept.signature === previousSeal.signature) return kept;
  }
  return createWarrantySeal(order, currentShop, previousSeal?.issuedAt);
}

export function verifyWarrantySeal(
  order: Omit<ServiceOrder, "ownerToken">,
  shop: Pick<ShopProfile, "name" | "document">
): boolean {
  const seal = order.warrantySeal;
  if (!seal?.signature || !seal?.issuedAt || !seal?.authCode) return false;

  const { warrantySeal: _ignored, ...orderWithoutSeal } = order;
  void _ignored;

  const payload = buildCanonicalPayload(
    orderWithoutSeal,
    resolveSealSigner(seal, shop),
    seal.issuedAt,
    seal.expiresAt
  );

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");

  const a = Buffer.from(seal.signature, "hex");
  const b = Buffer.from(expectedSig, "hex");
  if (a.length !== b.length) return false;

  return (
    crypto.timingSafeEqual(a, b) &&
    seal.authCode === formatAuthCode(expectedSig)
  );
}
