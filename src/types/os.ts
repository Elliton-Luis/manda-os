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
    badgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    dotClass: "bg-amber-500",
    stepIndex: 0,
  },
  aprovada: {
    label: "Aprovada",
    shortLabel: "Aprovada",
    badgeClass: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
    dotClass: "bg-sky-500",
    stepIndex: 1,
  },
  em_andamento: {
    label: "Em andamento",
    shortLabel: "Em andamento",
    badgeClass: "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200",
    dotClass: "bg-indigo-500",
    stepIndex: 2,
  },
  pronta: {
    label: "Pronta para retirada",
    shortLabel: "Pronta",
    badgeClass: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
    dotClass: "bg-emerald-500",
    stepIndex: 3,
  },
  entregue: {
    label: "Entregue",
    shortLabel: "Entregue",
    badgeClass: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
    dotClass: "bg-slate-500",
    stepIndex: 4,
  },
  cancelada: {
    label: "Cancelada",
    shortLabel: "Cancelada",
    badgeClass: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
    dotClass: "bg-rose-500",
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

export const ACCENT_THEMES: Record<
  AccentColorKey,
  {
    name: string;
    headerBg: string;
    primaryBtn: string;
    swatch: string;
    lightBg: string;
    textAccent: string;
  }
> = {
  blue: {
    name: "Azul",
    headerBg: "bg-blue-600",
    primaryBtn: "bg-blue-600 hover:bg-blue-700 text-white",
    swatch: "bg-blue-600",
    lightBg: "bg-blue-50",
    textAccent: "text-blue-600",
  },
  emerald: {
    name: "Verde",
    headerBg: "bg-emerald-600",
    primaryBtn: "bg-emerald-600 hover:bg-emerald-700 text-white",
    swatch: "bg-emerald-600",
    lightBg: "bg-emerald-50",
    textAccent: "text-emerald-600",
  },
  indigo: {
    name: "Índigo",
    headerBg: "bg-indigo-600",
    primaryBtn: "bg-indigo-600 hover:bg-indigo-700 text-white",
    swatch: "bg-indigo-600",
    lightBg: "bg-indigo-50",
    textAccent: "text-indigo-600",
  },
  amber: {
    name: "Âmbar",
    headerBg: "bg-amber-600",
    primaryBtn: "bg-amber-600 hover:bg-amber-700 text-white",
    swatch: "bg-amber-600",
    lightBg: "bg-amber-50",
    textAccent: "text-amber-700",
  },
  slate: {
    name: "Grafite",
    headerBg: "bg-slate-900",
    primaryBtn: "bg-slate-900 hover:bg-slate-800 text-white",
    swatch: "bg-slate-900",
    lightBg: "bg-slate-100",
    textAccent: "text-slate-900",
  },
};
