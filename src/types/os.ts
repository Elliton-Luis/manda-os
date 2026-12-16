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
      "bg-[#1e1819]/[0.05] text-[#4a3f41] ring-1 ring-[#1e1819]/[0.10]",
    dotClass: "bg-[#8c7f81]",
    stepIndex: 0,
  },
  aprovada: {
    label: "Aprovada",
    shortLabel: "Aprovada",
    badgeClass:
      "bg-[#1e1819]/[0.08] text-[#2a2224] ring-1 ring-[#1e1819]/[0.12]",
    dotClass: "bg-[#5a4e50]",
    stepIndex: 1,
  },
  em_andamento: {
    label: "Em andamento",
    shortLabel: "Em andamento",
    badgeClass:
      "bg-[#1e1819]/[0.11] text-[#1e1819] ring-1 ring-[#1e1819]/[0.15]",
    dotClass: "bg-[#231b1d]",
    stepIndex: 2,
  },
  pronta: {
    label: "Pronta para retirada",
    shortLabel: "Pronta",
    badgeClass: "bg-[#231b1d] text-[#f4f7fc] ring-1 ring-[#231b1d]",
    dotClass: "bg-[#f4f7fc]",
    stepIndex: 3,
  },
  entregue: {
    label: "Entregue",
    shortLabel: "Entregue",
    badgeClass:
      "bg-[#f4f7fc]/80 text-[#6e6264] ring-1 ring-[#1e1819]/[0.08]",
    dotClass: "bg-[#a39698]",
    stepIndex: 4,
  },
  cancelada: {
    label: "Cancelada",
    shortLabel: "Cancelada",
    badgeClass:
      "bg-[#1e1819]/[0.04] text-[#8c7f81] line-through ring-1 ring-[#1e1819]/[0.07]",
    dotClass: "bg-[#b0a5a7]",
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
