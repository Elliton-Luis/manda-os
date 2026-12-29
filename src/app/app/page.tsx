"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { ActionFeedbackOverlay } from "@/components/ActionFeedbackOverlay";
import { useOS } from "@/context/OSContext";
import { MissingPhoneNotice } from "@/components/MissingPhoneNotice";
import { ORDER_STATUS_META, ServiceOrder } from "@/types/os";
import {
  buildWhatsAppUrl,
  calculateTotal,
  canSendOrderLink,
  formatCurrency,
  formatOrderNumber,
} from "@/lib/format";

type SimpleTab = "abertas" | "prontas" | "todas";
type SortOption = "recentes" | "antigas" | "nome_az" | "nome_za" | "maior_valor";
type DatePreset = "todos" | "hoje" | "7d" | "30d" | "custom";

function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const PAGE_SIZE = 10;

export default function DashboardPage() {
  const router = useRouter();
  const { orders, shop, ensureShareUrl, needsAuth, ordersIncomplete } =
    useOS();

  useEffect(() => {
    if (needsAuth) {
      router.replace("/entrar");
    }
  }, [needsAuth, router]);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<SimpleTab>("abertas");
  const [page, setPage] = useState(1);
  const [showSummary, setShowSummary] = useState(false);
  const [showTotalValue, setShowTotalValue] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [missingPhoneId, setMissingPhoneId] = useState<string | null>(null);

  // Filtros de data, nome, responsável e ordenação
  const [customerFilter, setCustomerFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("todos");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("recentes");

  const availableAssignees = useMemo(() => {
    const set = new Set<string>(shop.technicians || []);
    orders.forEach((o) => {
      if (o.assignedTo) set.add(o.assignedTo);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [shop.technicians, orders]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (customerFilter.trim()) count += 1;
    if (assigneeFilter) count += 1;
    if (datePreset !== "todos" || dateFrom || dateTo) count += 1;
    if (sortBy !== "recentes") count += 1;
    return count;
  }, [customerFilter, assigneeFilter, datePreset, dateFrom, dateTo, sortBy]);

  function applyDatePreset(preset: DatePreset) {
    setDatePreset(preset);
    const today = new Date();
    if (preset === "todos") {
      setDateFrom("");
      setDateTo("");
    } else if (preset === "hoje") {
      const s = toLocalDateStr(today);
      setDateFrom(s);
      setDateTo(s);
    } else if (preset === "7d") {
      const start = new Date(today);
      start.setDate(today.getDate() - 7);
      setDateFrom(toLocalDateStr(start));
      setDateTo(toLocalDateStr(today));
    } else if (preset === "30d") {
      const start = new Date(today);
      start.setDate(today.getDate() - 30);
      setDateFrom(toLocalDateStr(start));
      setDateTo(toLocalDateStr(today));
    }
  }

  function clearFilters() {
    setCustomerFilter("");
    setAssigneeFilter("");
    setDatePreset("todos");
    setDateFrom("");
    setDateTo("");
    setSortBy("recentes");
  }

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
    const nameQuery = customerFilter.trim().toLowerCase();

    const list = orders.filter((order) => {
      if (
        tab === "abertas" &&
        (order.status === "entregue" || order.status === "cancelada")
      ) {
        return false;
      }
      if (tab === "prontas" && order.status !== "pronta") {
        return false;
      }

      if (nameQuery && !order.customerName.toLowerCase().includes(nameQuery)) {
        return false;
      }

      if (assigneeFilter && order.assignedTo !== assigneeFilter) {
        return false;
      }

      if (dateFrom || dateTo) {
        const orderDate = toLocalDateStr(new Date(order.createdAt));
        if (dateFrom && orderDate < dateFrom) return false;
        if (dateTo && orderDate > dateTo) return false;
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

    return [...list].sort((a, b) => {
      if (sortBy === "antigas") {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === "nome_az") {
        return a.customerName.localeCompare(b.customerName, "pt-BR");
      }
      if (sortBy === "nome_za") {
        return b.customerName.localeCompare(a.customerName, "pt-BR");
      }
      if (sortBy === "maior_valor") {
        return calculateTotal(b) - calculateTotal(a);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    orders,
    search,
    tab,
    customerFilter,
    assigneeFilter,
    dateFrom,
    dateTo,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [search, tab, customerFilter, assigneeFilter, dateFrom, dateTo, sortBy]);

  const paginatedOrders = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredOrders.slice(start, start + PAGE_SIZE);
  }, [filteredOrders, safePage]);

  async function handleOpenWhatsApp(order: ServiceOrder) {
    if (!canSendOrderLink(order)) {
      setMissingPhoneId(order.id);
      return;
    }
    setSharingId(order.id);
    try {
      const shortUrl = await ensureShareUrl(order);
      const href = buildWhatsAppUrl(order, shop, shortUrl || undefined);
      window.open(href, "_blank", "noopener,noreferrer");
    } finally {
      setSharingId(null);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-7 sm:px-6">
        {/* Cabeçalho enxuto + resumo oculto sob demanda */}
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#1b191a]">
              Ordens
            </h1>
            <p className="mt-0.5 text-sm text-[#5c5758]">
              {stats.openCount} em aberto
              {stats.readyCount > 0 && ` · ${stats.readyCount} pronta`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowSummary((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
          >
            <span>Resumo</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showSummary ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>

        {ordersIncomplete && (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-[#f5e6e8]/85 px-3.5 py-2.5 text-xs font-medium text-[#7d434a]"
          >
            Não foi possível carregar todas as ordens. Atualize a página.
          </p>
        )}

        {/* Resumo expansível (escondido por padrão) */}
        {showSummary && (
          <section className="glass-card mt-4 grid grid-cols-3 gap-3 rounded-xl p-4">
            <div>
              <p className="text-[11px] font-medium text-[#858081]">
                Orçamentos
              </p>
              <p className="mt-1 text-lg font-semibold text-[#1b191a]">
                {stats.waitingCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#858081]">Prontas</p>
              <p className="mt-1 text-lg font-semibold text-[#1b191a]">
                {stats.readyCount}
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between gap-1">
                <p className="text-[11px] font-medium text-[#858081]">
                  Total OS
                </p>
                <button
                  type="button"
                  onClick={() => setShowTotalValue((v) => !v)}
                  aria-label={
                    showTotalValue
                      ? "Ocultar valor total"
                      : "Mostrar valor total"
                  }
                  title={showTotalValue ? "Ocultar valor" : "Mostrar valor"}
                  className="rounded-md p-1 text-[#858081] transition duration-400 hover:bg-[#1b191a]/[0.06] hover:text-[#1b191a]"
                >
                  {showTotalValue ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-lg font-semibold text-[#1b191a]">
                {showTotalValue
                  ? formatCurrency(stats.totalRevenue)
                  : "R$ •••••"}
              </p>
            </div>
          </section>
        )}

        {/* Busca + Filtros + 3 abas minimalistas */}
        <section className="mt-5 flex flex-col gap-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#858081]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar cliente, nº ou item..."
                  className="glass-input w-full rounded-lg py-2.5 pl-10 pr-4 text-sm"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`btn-glass inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium ${
                  showFilters || activeFiltersCount > 0
                    ? "border-[#201d1e]/25 bg-[#f9fbff]"
                    : ""
                }`}
                title="Filtros de data e nome"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filtros</span>
                {activeFiltersCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-md bg-[#201d1e] px-1 text-[10px] font-semibold text-[#f4f7fc]">
                    {activeFiltersCount}
                  </span>
                )}
              </button>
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
                        ? "bg-[#201d1e] text-[#f4f7fc] shadow-xs"
                        : "text-[#5c5758] hover:text-[#1b191a]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Painel expansível de filtros (data, nome e ordenação) */}
          {showFilters && (
            <div className="glass-card space-y-4 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#5c5758]">
                  Filtrar ordens
                </span>
                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.06] hover:text-[#1b191a]"
                  >
                    <X className="h-3 w-3" />
                    Limpar
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#858081]">
                    Nome do cliente
                  </label>
                  <input
                    type="text"
                    value={customerFilter}
                    onChange={(e) => setCustomerFilter(e.target.value)}
                    placeholder="Filtrar por nome..."
                    className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#858081]">
                    Responsável
                  </label>
                  <select
                    value={assigneeFilter}
                    onChange={(e) => setAssigneeFilter(e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-xs"
                  >
                    <option value="">Todos</option>
                    {availableAssignees.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#858081]">
                    Ordenar por
                  </label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-xs"
                  >
                    <option value="recentes">Mais recentes</option>
                    <option value="antigas">Mais antigas</option>
                    <option value="nome_az">Nome (A → Z)</option>
                    <option value="nome_za">Nome (Z → A)</option>
                    <option value="maior_valor">Maior valor</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[#1b191a]/[0.06] pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-medium text-[#858081]">
                    Período:
                  </span>
                  {(
                    [
                      { id: "todos", label: "Qualquer data" },
                      { id: "hoje", label: "Hoje" },
                      { id: "7d", label: "7 dias" },
                      { id: "30d", label: "30 dias" },
                    ] as { id: DatePreset; label: string }[]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyDatePreset(p.id)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                        datePreset === p.id
                          ? "bg-[#201d1e] text-[#f4f7fc]"
                          : "bg-[#1b191a]/[0.05] text-[#5c5758] hover:text-[#1b191a]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#858081]">
                      De
                    </label>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDateFrom(e.target.value);
                        setDatePreset("custom");
                      }}
                      className="glass-input mt-1 w-full rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#858081]">
                      Até
                    </label>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        setDateTo(e.target.value);
                        setDatePreset("custom");
                      }}
                      className="glass-input mt-1 w-full rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Lista limpa de OS */}
        <section className="mt-5 space-y-2.5">
          {filteredOrders.length === 0 ? (
            <div className="glass-card rounded-xl p-10 text-center">
              <p className="text-sm font-medium text-[#1b191a]">
                Nenhuma ordem encontrada
              </p>
              <p className="mt-1 text-xs text-[#5c5758]">
                {activeFiltersCount > 0 || search
                  ? "Tente ajustar ou limpar os filtros acima."
                  : "Toque em Nova OS para criar e enviar ao cliente."}
              </p>
              {activeFiltersCount > 0 ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="btn-glass mt-4 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium"
                >
                  Limpar filtros
                </button>
              ) : (
                <Link
                  href="/nova"
                  className="btn-ink mt-5 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  Nova OS
                </Link>
              )}
            </div>
          ) : (
            <>
              {paginatedOrders.map((order) => {
                const meta = ORDER_STATUS_META[order.status];
                const total = calculateTotal(order);
                const isSharing = sharingId === order.id;

                return (
                  <Fragment key={order.id}>
                    <div
                      role="link"
                      tabIndex={0}
                      onClick={() => router.push(`/os/${order.id}`)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          router.push(`/os/${order.id}`);
                        }
                      }}
                      className="glass-card glass-interactive group flex cursor-pointer items-center justify-between gap-3 rounded-xl p-4 sm:px-5"
                    >
                      <div className="min-w-0 flex-1 py-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium text-[#858081]">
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

                        <div className="mt-1.5 flex items-center gap-1.5 min-w-0">
                          <span className="truncate text-base font-semibold tracking-tight text-[#1b191a]">
                            {order.customerName}
                          </span>
                          <Link
                            href={`/editar/${order.id}`}
                            onClick={(e) => e.stopPropagation()}
                            title={`Editar OS ${order.number}`}
                            aria-label={`Editar OS ${order.number}`}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#858081] transition duration-400 hover:bg-[#1b191a]/[0.07] hover:text-[#1b191a]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                        <p className="truncate text-xs text-[#5c5758]">
                          {order.itemTitle}
                          {order.assignedTo && (
                            <span className="text-[#858081]">
                              {" "}
                              · {order.assignedTo}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <div className="text-right">
                          <p className="text-sm font-semibold text-[#1b191a] sm:text-base">
                            {formatCurrency(total)}
                          </p>
                          {order.paid && (
                            <p className="text-[11px] font-medium text-[#3a7353]">
                              Pago
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleOpenWhatsApp(order);
                          }}
                          disabled={isSharing}
                          title="Enviar no WhatsApp"
                          aria-label={`Enviar OS ${order.number} no WhatsApp`}
                          className="btn-ink flex h-9 w-9 items-center justify-center rounded-lg disabled:opacity-60"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>

                        <span
                          aria-hidden="true"
                          className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#858081] transition duration-400 group-hover:text-[#1b191a] sm:flex"
                        >
                          <ChevronRight className="h-4 w-4 transition-transform duration-400 group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                    {missingPhoneId === order.id && !canSendOrderLink(order) && (
                      <MissingPhoneNotice orderId={order.id} />
                    )}
                  </Fragment>
                );
              })}

              {/* Paginação (só aparece quando há mais de 1 página) */}
              {totalPages > 1 && (
                <div className="glass-panel mt-4 flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs">
                  <span className="text-[#5c5758]">
                    Página <strong className="text-[#1b191a]">{safePage}</strong> de{" "}
                    <strong className="text-[#1b191a]">{totalPages}</strong> ·{" "}
                    {filteredOrders.length} pedidos
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="btn-glass inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Anterior</span>
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                      className="btn-glass inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                    >
                      <span>Próxima</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <ActionFeedbackOverlay
        visible={Boolean(sharingId)}
        title="Preparando envio..."
        subtitle="Gerando link seguro da nota e abrindo o WhatsApp..."
      />
    </div>
  );
}
