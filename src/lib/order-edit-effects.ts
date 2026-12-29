import crypto from "crypto";
import { replaceOrderPhotos } from "@/lib/db";
import { hashToken, saveSharedOrder } from "@/lib/kv";
import { resetUnlockLimits } from "@/lib/note-access";
import type { OrderEditResult } from "@/lib/order-edit-store";
import { deleteFromR2ByUrl } from "@/lib/r2";
import { ServiceOrder, ShopProfile } from "@/types/os";

type SavedEdit = Extract<OrderEditResult, { outcome: "saved" }>;
type EditingShop = ShopProfile & { id: string };

async function publishToCache(
  order: ServiceOrder,
  shop: EditingShop
): Promise<void> {
  if (!order.shareCode) return;
  await resetUnlockLimits(order.shareCode);
  try {
    await saveSharedOrder(order.shareCode, {
      order,
      shop: {
        name: shop.name,
        phone: shop.phone,
        address: shop.address,
        document: shop.document,
        terms: shop.terms,
        logoUrl: shop.logoUrl,
      },
      ownerTokenHash: hashToken(crypto.randomBytes(32).toString("hex")),
      updatedAt: order.updatedAt,
    });
  } catch {
    // Redis opcional
  }
}

/** Fotos, cache e R2: só rodam depois da gravação aceita. */
export async function applySavedEditEffects(
  { previous, updated, hasLegacyPhotos }: SavedEdit,
  shop: EditingShop,
  photosWereSent: boolean
): Promise<void> {
  if (photosWereSent) {
    await replaceOrderPhotos(updated.id, shop.id, updated.photos || []);
  } else if (hasLegacyPhotos) {
    // Migração transparente de OS legada para order_photos
    await replaceOrderPhotos(updated.id, shop.id, previous.photos || []);
  }

  await publishToCache(updated, shop);

  // Deleta do R2 qualquer foto removida/trocada nesta edição (aguarda concluir antes de responder no serverless)
  const nextPhotos = new Set(updated.photos || []);
  const removedPhotos = (previous.photos || []).filter(
    (oldPhoto) => !nextPhotos.has(oldPhoto)
  );
  await Promise.allSettled(
    removedPhotos.map((oldPhoto) => deleteFromR2ByUrl(oldPhoto, shop.id))
  );
}
