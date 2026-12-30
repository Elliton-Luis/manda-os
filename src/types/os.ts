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

export interface WarrantySeal {
  authCode: string;
  signature: string;
  issuedAt: string;
  expiresAt?: string;
  shopName?: string;
  shopDocument?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceOrder {
  id: string;
  customerId?: string;
  shareCode?: string;
  ownerToken?: string;
  warrantySeal?: WarrantySeal;
  number: number;
  createdAt: string;
  updatedAt: string;
  estimatedDelivery?: string;
  deliveredAt?: string;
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
  installments?: number;
  cardFeePercent?: number;
  assignedTo?: string;
  photos?: string[];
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
  technicians: string[];
  logoUrl?: string;
  cardRates?: Record<string, number>;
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
      "bg-[#f6eedc]/85 text-[#755823] ring-1 ring-[#d8be86]/45",
    dotClass: "bg-[#c59a45]",
    stepIndex: 0,
  },
  aprovada: {
    label: "Aprovada",
    shortLabel: "Aprovada",
    badgeClass:
      "bg-[#e3eef8]/85 text-[#2d5678] ring-1 ring-[#a7c6e0]/50",
    dotClass: "bg-[#558bb8]",
    stepIndex: 1,
  },
  em_andamento: {
    label: "Em andamento",
    shortLabel: "Em andamento",
    badgeClass:
      "bg-[#eae8f7]/85 text-[#49437a] ring-1 ring-[#beb8e3]/50",
    dotClass: "bg-[#766eb5]",
    stepIndex: 2,
  },
  pronta: {
    label: "Pronta para retirada",
    shortLabel: "Pronta",
    badgeClass:
      "bg-[#e2f1e8]/90 text-[#285e40] ring-1 ring-[#9dcbb0]/55",
    dotClass: "bg-[#469168]",
    stepIndex: 3,
  },
  entregue: {
    label: "Entregue",
    shortLabel: "Entregue",
    badgeClass:
      "bg-[#eef2f7]/80 text-[#686364] ring-1 ring-[#1b191a]/[0.08]",
    dotClass: "bg-[#9c9798]",
    stepIndex: 4,
  },
  cancelada: {
    label: "Cancelada",
    shortLabel: "Cancelada",
    badgeClass:
      "bg-[#f5e6e8]/85 text-[#7d434a] line-through ring-1 ring-[#dcb3b8]/45",
    dotClass: "bg-[#b87179]",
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
