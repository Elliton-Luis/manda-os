"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Wrench,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useOS } from "@/context/OSContext";
import {
  ACCENT_THEMES,
  ORDER_STATUS_META,
  OrderStatus,
} from "@/types/os";
import {
  buildWhatsAppUrl,
  calculateTotal,
  formatCurrency,
  formatDate,
  formatOrderNumber,
} from "@/lib/format";

type FilterStatus = "todas" | OrderStatus;

const FILTER_OPTIONS: { value: FilterStatus; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "orcamento", label: "Orçamento" },
  { value: "aprovada", label: "Aprovadas" },
  { value: "em_andamento", label: "Em andamento" },
  { value: "pronta", label: "Prontas" },
  { value: "entregue", label: "Entregues" },
];

export default function DashboardPage() {
  const { orders, shop, updateOrderStatus } = useOS();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("todas");

  const theme = ACCENT_THEMES[shop.accentColor] || ACCENT_THEMES.blue;

  const stats = useMemo(() => {
    const active = orders.filter(
      (o) => o.status !== "entregue" && o.status !== "cancelada"
    );
    const ready = orders.filter((o) => o.status === "pronta");
    const waiting = orders.filter((o) => o.status === "orcamento");
    const totalRevenue = orders
      .filter((o) => o.status !== "cancelada")
      .reduce((acc, o) => acc + calculateTotal(o), 0);

    return {
      activeCount: active.length,
      readyCount: ready.length,
      waitingCount: waiting.length,
      totalRevenue,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== "todas" && order.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const haystack = [
        formatOrderNumber(order.number),
        String(order.number),
        order.customerName,
        order.customerPhone,
        order.itemTitle,
        order.reportedIssue,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [orders, search, statusFilter]);

  function getPublicUrl(orderId: string) {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/os/${orderId}`;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        {/* Resumo rápido */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatusFilter("todas")}
            className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-slate-300"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>OS em aberto</span>
              <Wrench className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {stats.activeCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("orcamento")}
            className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-amber-300"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Orçamentos</span>
              <Clock className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {stats.waitingCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("pronta")}
            className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-emerald-300"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Prontas</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {stats.readyCount}
            </p>
          </button>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total em OS</span>
              <Sparkles className="h-4 w-4 text-blue-500" />
            </div>
            <p className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">
              {formatCurrency(stats.totalRevenue)}
            </p>
          </div>
        </section>

        {/* Busca e filtros */}
        <section className="mt-6 flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por cliente, telefone, nº da OS ou equipamento..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? theme.primaryBtn
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Lista de Ordens de Serviço */}
        <section className="mt-5 space-y-3">
          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-base font-semibold text-slate-800">
                Nenhuma ordem de serviço encontrada
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Crie uma nova OS em poucos segundos ou limpe os filtros acima.
              </p>
              <Link
                href="/nova"
                className={`mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm ${theme.primaryBtn}`}
              >
                <Plus className="h-4 w-4" />
                Criar primeira OS
              </Link>
            </div>
          ) : (
            filteredOrders.map((order) => {
              const meta = ORDER_STATUS_META[order.status];
              const total = calculateTotal(order);
              const whatsappHref = buildWhatsAppUrl(
                order,
                shop,
                getPublicUrl(order.id)
              );

              return (
                <article
                  key={order.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300 sm:p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/os/${order.id}`}
                          className="font-mono text-sm font-bold text-slate-900 hover:underline"
                        >
                          {formatOrderNumber(order.number)}
                        </Link>

                        <select
                          aria-label={`Alterar status da OS ${order.number}`}
                          value={order.status}
                          onChange={(e) =>
                            updateOrderStatus(
                              order.id,
                              e.target.value as OrderStatus
                            )
                          }
                          className={`cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-semibold outline-none ${meta.badgeClass}`}
                        >
                          {(
                            Object.keys(ORDER_STATUS_META) as OrderStatus[]
                          ).map((st) => (
                            <option key={st} value={st}>
                              {ORDER_STATUS_META[st].shortLabel}
                            </option>
                          ))}
                        </select>

                        {order.paid && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            Pago{order.paymentMethod ? ` · ${order.paymentMethod}` : ""}
                          </span>
                        )}

                        <span className="text-xs text-slate-400">
                          Criada em {formatDate(order.createdAt)}
                        </span>
                      </div>

                      <Link
                        href={`/os/${order.id}`}
                        className="mt-2 block group"
                      >
                        <h2 className="text-base font-semibold text-slate-900 group-hover:underline">
                          {order.customerName}
                          <span className="font-normal text-slate-500">
                            {" "}
                            · {order.itemTitle}
                          </span>
                        </h2>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                          {order.reportedIssue}
                        </p>
                      </Link>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                      <div className="text-left sm:text-right">
                        <p className="text-xs text-slate-500">Valor total</p>
                        <p className="text-lg font-bold text-slate-900">
                          {formatCurrency(total)}
                        </p>
                      </div>

                      {order.estimatedDelivery && (
                        <p className="text-xs text-slate-500 sm:mt-1">
                          Previsão: {formatDate(order.estimatedDelivery)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Ações rápidas */}
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Enviar no WhatsApp
                    </a>

                    <Link
                      href={`/os/${order.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Comprovante / PDF
                    </Link>

                    <Link
                      href={`/editar/${order.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </Link>
                  </div>
                </article>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
