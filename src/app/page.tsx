"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  MessageCircle,
  Plus,
  Search,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useOS } from "@/context/OSContext";
import { ORDER_STATUS_META } from "@/types/os";
import {
  buildWhatsAppUrl,
  calculateTotal,
  formatCurrency,
  formatOrderNumber,
} from "@/lib/format";

type SimpleTab = "abertas" | "prontas" | "todas";

export default function DashboardPage() {
  const { orders, shop } = useOS();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<SimpleTab>("abertas");
  const [showSummary, setShowSummary] = useState(false);

  const stats = useMemo(() => {
    const open = orders.filter(
      (o) => o.status !== "entregue" && o.status !== "cancelada"
    );
    const ready = orders.filter((o) => o.status === "pronta");
    const waiting = orders.filter((o) => o.status === "orcamento");
    const totalRevenue = orders
      .filter((o) => o.status !== "cancelada")
      .reduce((acc, o) => acc + calculateTotal(o), 0);

    return {
      openCount: open.length,
      readyCount: ready.length,
      waitingCount: waiting.length,
      totalRevenue,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (
        tab === "abertas" &&
        (order.status === "entregue" || order.status === "cancelada")
      ) {
        return false;
      }
      if (tab === "prontas" && order.status !== "pronta") {
        return false;
      }
      if (!query) return true;
      const haystack = [
        formatOrderNumber(order.number),
        String(order.number),
        order.customerName,
        order.customerPhone,
        order.itemTitle,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [orders, search, tab]);

  function getPublicUrl(orderId: string) {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/os/${orderId}`;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-7 sm:px-6">
        {/* Cabeçalho enxuto + resumo oculto sob demanda */}
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#1e1819]">
              Ordens
            </h1>
            <p className="mt-0.5 text-sm text-[#625658]">
              {stats.openCount}{" "}
              {stats.openCount === 1 ? "em aberto" : "em aberto"}
              {stats.readyCount > 0 && ` · ${stats.readyCount} pronta`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowSummary((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[#625658] transition hover:bg-[#1e1819]/[0.05] hover:text-[#1e1819]"
          >
            <span>Resumo</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showSummary ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>

        {/* Resumo expansível (escondido por padrão) */}
        {showSummary && (
          <section className="glass-card mt-4 grid grid-cols-3 gap-3 rounded-xl p-4">
            <div>
              <p className="text-[11px] font-medium text-[#8c7f81]">
                Orçamentos
              </p>
              <p className="mt-1 text-lg font-semibold text-[#1e1819]">
                {stats.waitingCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#8c7f81]">Prontas</p>
              <p className="mt-1 text-lg font-semibold text-[#1e1819]">
                {stats.readyCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#8c7f81]">Total OS</p>
              <p className="mt-1 text-lg font-semibold text-[#1e1819]">
                {formatCurrency(stats.totalRevenue)}
              </p>
            </div>
          </section>
        )}

        {/* Busca + 3 abas minimalistas */}
        <section className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c7f81]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente, nº ou item..."
              className="glass-input w-full rounded-lg py-2.5 pl-10 pr-4 text-sm"
            />
          </div>

          <div className="glass-panel inline-flex self-start rounded-lg p-1">
            {(
              [
                { id: "abertas", label: "Abertas" },
                { id: "prontas", label: "Prontas" },
                { id: "todas", label: "Todas" },
              ] as { id: SimpleTab; label: string }[]
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-[#231b1d] text-[#f4f7fc] shadow-xs"
                      : "text-[#625658] hover:text-[#1e1819]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Lista limpa de OS */}
        <section className="mt-5 space-y-2.5">
          {filteredOrders.length === 0 ? (
            <div className="glass-card rounded-xl p-10 text-center">
              <p className="text-sm font-medium text-[#1e1819]">
                Nenhuma ordem por aqui
              </p>
              <p className="mt-1 text-xs text-[#625658]">
                Toque em Nova OS para criar e enviar ao cliente.
              </p>
              <Link
                href="/nova"
                className="btn-ink mt-5 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Nova OS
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
                <div
                  key={order.id}
                  className="glass-card glass-interactive group flex items-center justify-between gap-3 rounded-xl p-4 sm:px-5"
                >
                  <Link
                    href={`/os/${order.id}`}
                    className="min-w-0 flex-1 py-0.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-medium text-[#8c7f81]">
                        {formatOrderNumber(order.number)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                        />
                        {meta.shortLabel}
                      </span>
                    </div>

                    <p className="mt-1.5 truncate text-base font-semibold tracking-tight text-[#1e1819]">
                      {order.customerName}
                    </p>
                    <p className="truncate text-xs text-[#625658]">
                      {order.itemTitle}
                    </p>
                  </Link>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <Link
                      href={`/os/${order.id}`}
                      className="text-right"
                    >
                      <p className="text-sm font-semibold text-[#1e1819] sm:text-base">
                        {formatCurrency(total)}
                      </p>
                      {order.paid && (
                        <p className="text-[11px] text-[#8c7f81]">Pago</p>
                      )}
                    </Link>

                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Enviar no WhatsApp"
                      aria-label={`Enviar OS ${order.number} no WhatsApp`}
                      className="btn-ink flex h-9 w-9 items-center justify-center rounded-lg"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>

                    <Link
                      href={`/os/${order.id}`}
                      aria-label={`Abrir OS ${order.number}`}
                      className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#8c7f81] transition hover:bg-[#1e1819]/[0.06] hover:text-[#1e1819] sm:flex"
                    >
                      <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
