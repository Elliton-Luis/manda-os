import { ShopProfile, WarrantySeal } from "@/types/os";

// Selos antigos não guardam o nome da loja: valem os dados atuais.
export function resolveSealSigner(
  seal: Pick<WarrantySeal, "shopName" | "shopDocument"> | undefined,
  currentShop: Pick<ShopProfile, "name" | "document">
): Pick<ShopProfile, "name" | "document"> {
  if (seal?.shopName === undefined) return currentShop;
  return { name: seal.shopName, document: seal.shopDocument ?? "" };
}
