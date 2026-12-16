import { ServiceOrder, ShopProfile } from "@/types/os";

export const DEFAULT_SHOP: ShopProfile = {
  name: "Minha Loja",
  tagline: "",
  phone: "",
  address: "",
  document: "",
  defaultWarrantyDays: 90,
  terms:
    "Garantia válida apenas para o serviço executado e peças substituídas.",
  accentColor: "slate",
  technicians: [],
};

// Contas reais e modo padrão começam sempre limpos (sem dados mockados).
export const SEED_ORDERS: ServiceOrder[] = [];
