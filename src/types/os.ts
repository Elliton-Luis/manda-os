export type OrderStatus =
  | "orcamento"
  | "aprovada"
  | "em_andamento"
  | "pronta"
  | "entregue"
  | "cancelada";

export interface OrderItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface ServiceOrder {
  id: string;
  number: number;
  createdAt: string;
  updatedAt: string;
  estimatedDelivery?: string;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  itemTitle: string;
  itemDetails?: string;
  reportedIssue: string;
  technicalNotes?: string;
  items: OrderItem[];
  discount: number;
  warrantyDays: number;
  paid: boolean;
  paymentMethod?: string;
}

export type AccentColorKey = "blue" | "emerald" | "indigo" | "amber" | "slate";

export interface ShopProfile {
  name: string;
  tagline: string;
  phone: string;
  address: string;
  document: string;
  defaultWarrantyDays: number;
  terms: string;
  accentColor: AccentColorKey;
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotClass: string;
    stepIndex: number;
  }
> = {
  orcamento: {
    label: "Aguardando aprovação",
    shortLabel: "Orçamento",
    badgeClass:
      "bg-[#1b191a]/[0.05] text-[#454142] ring-1 ring-[#1b191a]/[0.10]",
    dotClass: "bg-[#858081]",
    stepIndex: 0,
  },
  aprovada: {
    label: "Aprovada",
    shortLabel: "Aprovada",
    badgeClass:
      "bg-[#1b191a]/[0.08] text-[#262324] ring-1 ring-[#1b191a]/[0.12]",
    dotClass: "bg-[#544f50]",
    stepIndex: 1,
  },
  em_andamento: {
    label: "Em andamento",
    shortLabel: "Em andamento",
    badgeClass:
      "bg-[#1b191a]/[0.11] text-[#1b191a] ring-1 ring-[#1b191a]/[0.15]",
    dotClass: "bg-[#201d1e]",
    stepIndex: 2,
  },
  pronta: {
    label: "Pronta para retirada",
    shortLabel: "Pronta",
    badgeClass: "bg-[#201d1e] text-[#f4f7fc] ring-1 ring-[#201d1e]",
    dotClass: "bg-[#f4f7fc]",
    stepIndex: 3,
  },
  entregue: {
    label: "Entregue",
    shortLabel: "Entregue",
    badgeClass:
      "bg-[#f4f7fc]/80 text-[#686364] ring-1 ring-[#1b191a]/[0.08]",
    dotClass: "bg-[#9c9798]",
    stepIndex: 4,
  },
  cancelada: {
    label: "Cancelada",
    shortLabel: "Cancelada",
    badgeClass:
      "bg-[#1b191a]/[0.04] text-[#858081] line-through ring-1 ring-[#1b191a]/[0.07]",
    dotClass: "bg-[#a8a3a4]",
    stepIndex: -1,
  },
};

export const PROGRESS_STEPS: OrderStatus[] = [
  "orcamento",
  "aprovada",
  "em_andamento",
  "pronta",
  "entregue",
];
