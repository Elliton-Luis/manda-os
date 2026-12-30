"use client";

import { Suspense, use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  MessageCircle,
  MoreHorizontal,
  PackageCheck,
  Pencil,
  Play,
  Printer,
  ThumbsUp,
  X,
} from "lucide-react";
import { useOS } from "@/context/OSContext";
import {
  ORDER_STATUS_META,
  OrderStatus,
  ShopProfile,
} from "@/types/os";
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateCardFeeAmount,
  calculateInstallmentValue,
  calculateSubtotal,
  calculateTotal,
  canSendOrderLink,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatOrderNumber,
  sanitizePhone,
} from "@/lib/format";
import {
  approveSharedOrder,
  buildShortShareUrl,
  fetchSharedOrder,
  NoteRequestError,
  SharedOrderRecord,
} from "@/lib/share";
import { BrandLogo } from "@/components/BrandLogo";
import { WarrantyBadge } from "@/components/WarrantyBadge";
import { describeWarrantyPeriod } from "@/lib/warranty-period";
import { LockedOrderView } from "@/components/LockedOrderView";
import { MissingPhoneNotice } from "@/components/MissingPhoneNotice";
import { OrderProgressBar } from "@/components/OrderProgressBar";

function OrderReceiptContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const justCreated = searchParams.get("criada") === "1";

  const {
    getOrderById,
    shop: localShop,
    hydrated,
    dbConfigured,
    updateOrderStatus,
    toggleOrderPaid,
    ensureShareUrl,
  } = useOS();

  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [showActions, setShowActions] = useState(false);
  const [showMessagePreview, setShowMessagePreview] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [onDemandPhotos, setOnDemandPhotos] = useState<string[] | null>(null);
  const [remoteRecord, setRemoteRecord] = useState<SharedOrderRecord | null>(
    null
  );
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [showPhoneNotice, setShowPhoneNotice] = useState(false);
  // Descarta a leitura que começou antes de o cliente abrir ou aprovar a nota.
  const recordVersion = useRef(0);

  const localOrder = getOrderById(id);

  // Carrega fotos sob demanda da tabela order_photos quando o lojista abre a OS específica
  useEffect(() => {
    if (!hydrated || !dbConfigured || !localOrder) return;
    if (localOrder.photos && localOrder.photos.length > 0) return;
    let active = true;
    fetch(`/api/orders/${localOrder.id}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { order?: { photos?: string[] } } | null) => {
        if (active && data?.order?.photos) {
          setOnDemandPhotos(data.order.photos);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hydrated, dbConfigured, localOrder]);

  // Carrega da API quando não existe localmente (acesso externo) + atualização automática inteligente
  useEffect(() => {
    if (!hydrated) return;

    if (!localOrder) {
      let active = true;
      setLoadingRemote(true);

      const load = async (initial = false) => {
        const version = recordVersion.current;
        try {
          const record = await fetchSharedOrder(id);
          if (active && record && version === recordVersion.current) {
            setRemoteRecord(record);
          }
        } finally {
          if (active && initial) setLoadingRemote(false);
        }
      };

      void load(true);

      // Atualiza automaticamente a cada 15s enquanto a aba estiver visível e a OS não estiver finalizada
      const interval = window.setInterval(() => {
        if (document.visibilityState !== "visible") return;
        setRemoteRecord((current) => {
          const st = current?.order.status;
          if (st !== "entregue" && st !== "cancelada") {
            void load(false);
          }
          return current;
        });
      }, 15000);

      // Atualiza na hora quando o cliente volta para a aba ou desbloqueia o celular
      const handleVisible = () => {
        if (document.visibilityState === "visible") {
          void load(false);
        }
      };

      document.addEventListener("visibilitychange", handleVisible);
      window.addEventListener("focus", handleVisible);

      return () => {
        active = false;
        window.clearInterval(interval);
        document.removeEventListener("visibilitychange", handleVisible);
        window.removeEventListener("focus", handleVisible);
      };
    }

    // Se o lojista abrir a OS localmente em orçamento, sincroniza se o cliente aprovar pelo link
    if (localOrder.shareCode && localOrder.status === "orcamento") {
      const shareCode = localOrder.shareCode;
      const checkApproval = () => {
        if (document.visibilityState !== "visible") return;
        void fetchSharedOrder(shareCode).then((record) => {
          if (record?.order.status === "aprovada") {
            // Falha ignorada: a próxima verificação tenta de novo.
            updateOrderStatus(localOrder.id, "aprovada").catch(() => {});
          }
        });
      };

      checkApproval();
      const interval = window.setInterval(checkApproval, 20000);
      document.addEventListener("visibilitychange", checkApproval);

      return () => {
        window.clearInterval(interval);
        document.removeEventListener("visibilitychange", checkApproval);
      };
    }
  }, [hydrated, id, localOrder, updateOrderStatus]);

  const openRecord = remoteRecord?.locked === false ? remoteRecord : null;
  const isExternalView = !localOrder && Boolean(openRecord);
  const baseOrder = localOrder ?? openRecord?.order;
  const order =
    baseOrder &&
    localOrder &&
    (!baseOrder.photos || baseOrder.photos.length === 0) &&
    onDemandPhotos &&
    onDemandPhotos.length > 0
      ? { ...baseOrder, photos: onDemandPhotos }
      : baseOrder;
  const shop: ShopProfile =
    isExternalView && openRecord
      ? { ...localShop, ...openRecord.shop }
      : localShop;

  function applyRemoteRecord(record: SharedOrderRecord) {
    recordVersion.current += 1;
    setRemoteRecord(record);
  }

  if (!hydrated || (!localOrder && loadingRemote && !remoteRecord)) {
    return (
      <div className="min-h-screen px-4 py-16 text-center text-sm text-[#5c5758]">
        Carregando...
      </div>
    );
  }

  if (!localOrder && remoteRecord?.locked) {
    return (
      <LockedOrderView
        code={id}
        record={remoteRecord}
        onUnlocked={applyRemoteRecord}
      />
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen px-4 py-16">
        <div className="glass-card mx-auto max-w-sm rounded-xl p-8 text-center">
          <p className="text-base font-semibold text-[#1b191a]">
            Ordem não encontrada
          </p>
          <p className="mt-1.5 text-xs text-[#5c5758]">
            Peça ao estabelecimento um link atualizado da sua ordem de serviço.
          </p>
          <Link
            href="/"
            className="btn-ink mt-5 inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-semibold"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Início
          </Link>
        </div>
      </div>
    );
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const canSendLink = canSendOrderLink(order);
  const previewShortUrl = canSendLink && order.shareCode
    ? buildShortShareUrl(origin, order.shareCode)
    : undefined;
  const whatsappMessage = buildWhatsAppMessage(order, shop, previewShortUrl);

  const shopPhoneDigits = sanitizePhone(shop.phone || "");
  const clientContactUrl = shopPhoneDigits
    ? `https://wa.me/${shopPhoneDigits}?text=${encodeURIComponent(
        `Olá! Gostaria de falar sobre a OS ${formatOrderNumber(order.number)}.`
      )}`
    : "";

  const subtotal = calculateSubtotal(order);
  const cardFeeAmount = calculateCardFeeAmount(order);
  const total = calculateTotal(order);
  const installmentValue = calculateInstallmentValue(order);
  const statusMeta = ORDER_STATUS_META[order.status];

  async function runOrderAction(action: () => Promise<void>) {
    try {
      await action();
      setActionError("");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Não foi possível salvar a OS."
      );
    }
  }

  async function handleCopyLink() {
    if (!order) return;
    if (!canSendLink) {
      setShowPhoneNotice(true);
      return;
    }
    setSharing(true);
    try {
      const shortUrl = await ensureShareUrl(order);
      if (!shortUrl) return;
      await navigator.clipboard.writeText(shortUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    } finally {
      setSharing(false);
    }
  }

  async function handleSendWhatsApp() {
    if (!order) return;
    if (!canSendLink) {
      setShowPhoneNotice(true);
      return;
    }
    setSharing(true);
    try {
      const shortUrl = await ensureShareUrl(order);
      const href = buildWhatsAppUrl(order, shop, shortUrl || undefined);
      window.open(href, "_blank", "noopener,noreferrer");
    } finally {
      setSharing(false);
    }
  }

  async function approveAsCustomer(shareCode: string, seenVersion: string) {
    try {
      applyRemoteRecord(await approveSharedOrder(shareCode, seenVersion));
      setActionError("");
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Não foi possível aprovar o orçamento."
      );
      if (err instanceof NoteRequestError && err.status === 409) {
        const fresh = await fetchSharedOrder(shareCode);
        if (fresh) applyRemoteRecord(fresh);
      }
    }
  }

  async function handleApprove() {
    if (!order) return;
    if (openRecord && isExternalView) {
      setApproving(true);
      try {
        await approveAsCustomer(order.shareCode || id, openRecord.updatedAt);
      } finally {
        setApproving(false);
      }
      return;
    }
    await runOrderAction(() => updateOrderStatus(order.id, "aprovada"));
  }

  return (
    <div className="print-wrapper min-h-screen pb-16">
      {/* Barra flutuante minimalista (não imprime) */}
      <div className="no-print sticky top-0 z-30 px-4 pt-4 sm:px-6">
        <div className="glass-panel mx-auto flex max-w-2xl items-center justify-between gap-2 rounded-xl px-3.5 py-2">
          {isExternalView ? (
            <span className="min-w-0 truncate px-2 text-xs font-medium text-[#5c5758]">
              {shop.name}
            </span>
          ) : (
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Ordens</span>
            </Link>
          )}

          <div className="flex shrink-0 items-center gap-1.5">
            {!isExternalView && (
              <button
                type="button"
                onClick={() => setShowActions((v) => !v)}
                className={`btn-glass flex h-9 w-9 items-center justify-center rounded-lg ${
                  showActions ? "bg-[#1b191a]/[0.08]" : ""
                }`}
                title="Mais ações"
                aria-label="Mais ações"
              >
                <MoreHorizontal className="h-4 w-4 text-[#1b191a]" />
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-glass inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium"
              title="Imprimir ou salvar PDF"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </button>

            {isExternalView ? (
              clientContactUrl && (
                <a
                  href={clientContactUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ink inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-xs font-semibold"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Falar com a loja</span>
                </a>
              )
            ) : (
              <button
                type="button"
                onClick={handleSendWhatsApp}
                disabled={sharing}
                className="btn-ink inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </button>
            )}
          </div>
        </div>

        {/* Painel secundário escondido por padrão (apenas lojista) */}
        {!isExternalView && showActions && (
          <div className="glass-card mx-auto mt-2.5 max-w-2xl rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Alterar status"
                value={order.status}
                onChange={(e) =>
                  runOrderAction(() =>
                    updateOrderStatus(order.id, e.target.value as OrderStatus)
                  )
                }
                className="glass-input rounded-lg px-3.5 py-1.5 text-xs font-medium"
              >
                {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {ORDER_STATUS_META[st].shortLabel}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => runOrderAction(() => toggleOrderPaid(order.id))}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  order.paid ? "btn-ink" : "btn-glass"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                {order.paid ? "Pago" : "Marcar pago"}
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                disabled={sharing}
                className="btn-glass inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium disabled:opacity-60"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar link
                  </>
                )}
              </button>

              <Link
                href={`/editar/${order.id}`}
                className="btn-glass inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium"
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar
              </Link>

              <button
                type="button"
                onClick={() => setShowMessagePreview((v) => !v)}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-[#5c5758] hover:text-[#1b191a]"
              >
                {showMessagePreview ? "Ocultar texto" : "Ver texto WhatsApp"}
              </button>
            </div>

            {showMessagePreview && (
              <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-[#1b191a]/[0.04] p-3.5 font-sans text-xs text-[#454142]">
                {whatsappMessage}
              </pre>
            )}
          </div>
        )}

        {showPhoneNotice && !canSendLink && (
          <div className="mx-auto mt-2.5 max-w-2xl">
            <MissingPhoneNotice orderId={order.id} />
          </div>
        )}

        {actionError && (
          <p
            role="alert"
            className="mx-auto mt-2.5 max-w-2xl rounded-lg bg-[#f5e6e8]/90 px-4 py-2.5 text-xs font-medium text-[#7d434a]"
          >
            {actionError}
          </p>
        )}
      </div>

      <main className="print-main mx-auto max-w-2xl px-4 pt-6 sm:px-6">
        {!isExternalView && justCreated && (
          <div className="no-print glass-panel mb-4 flex items-center justify-between gap-3 rounded-xl px-5 py-3.5">
            <p className="text-xs font-medium text-[#1b191a]">
              OS {formatOrderNumber(order.number)} pronta para envio.
            </p>
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={sharing}
              className="btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Enviar agora
            </button>
          </div>
        )}

        {/* Comprovante Apple Glass */}
        <article className="glass-card print-card overflow-hidden rounded-xl">
          {/* Cabeçalho Off-Black */}
          <header className="bg-[#201d1e] px-6 py-6 text-[#f4f7fc] sm:px-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3.5">
                {shop.logoUrl && (
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#f4f7fc]/10 ring-1 ring-[#f4f7fc]/15">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={shop.logoUrl}
                      alt={shop.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-semibold tracking-tight sm:text-xl">
                    {shop.name}
                  </h1>
                  {(shop.phone || shop.address) && (
                    <p className="mt-1 text-xs text-[#f4f7fc]/65">
                      {[shop.phone, shop.address].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="shrink-0 text-right">
                <p className="font-mono text-lg font-semibold tracking-tight sm:text-xl">
                  {formatOrderNumber(order.number)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#f4f7fc]/60">
                  {formatDateTime(order.createdAt)}
                </p>
              </div>
            </div>
          </header>

          <div className="print-body space-y-6 p-6 sm:p-8">
            {/* Status + barra sutil */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${statusMeta.badgeClass}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                    />
                    {statusMeta.label}
                  </span>

                  {order.paid && (
                    <span className="rounded-md bg-[#e2f1e8]/80 px-2.5 py-1 text-xs font-medium text-[#2d6244] ring-1 ring-[#9dcbb0]/45">
                      Pago
                      {order.paymentMethod ? ` · ${order.paymentMethod}` : ""}
                    </span>
                  )}
                </div>

                {order.estimatedDelivery && (
                  <span className="text-xs text-[#5c5758]">
                    Previsão {formatDate(order.estimatedDelivery)}
                  </span>
                )}
              </div>

              {isExternalView &&
                order.status !== "entregue" &&
                order.status !== "cancelada" && (
                  <p className="no-print mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#858081]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#469168] animate-pulse" />
                    Atualiza automaticamente
                  </p>
                )}

              <OrderProgressBar status={order.status} />

              {order.status === "orcamento" && (
                <div className="no-print mt-4 flex items-center justify-between gap-3 rounded-lg bg-[#1b191a]/[0.04] px-4 py-3">
                  <p className="text-xs text-[#454142]">
                    Aguardando aprovação do cliente
                  </p>
                  <button
                    type="button"
                    onClick={handleApprove}
                    disabled={approving}
                    className="btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    {approving ? "Aprovando..." : "Aprovar orçamento"}
                  </button>
                </div>
              )}

              {!isExternalView && order.status === "aprovada" && (
                <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#1b191a]/[0.04] px-4 py-3">
                  <p className="text-xs text-[#454142]">
                    Orçamento aprovado — próxima etapa:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        runOrderAction(() => updateOrderStatus(order.id, "em_andamento"))
                      }
                      className="btn-glass inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Iniciar serviço
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runOrderAction(() => updateOrderStatus(order.id, "pronta"))
                      }
                      className="btn-ink inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Marcar pronta
                    </button>
                  </div>
                </div>
              )}

              {!isExternalView && order.status === "em_andamento" && (
                <div className="no-print mt-4 flex items-center justify-between gap-3 rounded-lg bg-[#1b191a]/[0.04] px-4 py-3">
                  <p className="text-xs text-[#454142]">
                    Serviço em execução
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      runOrderAction(() => updateOrderStatus(order.id, "pronta"))
                    }
                    className="btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Marcar pronta
                  </button>
                </div>
              )}

              {!isExternalView && order.status === "pronta" && (
                <div className="no-print mt-4 flex items-center justify-between gap-3 rounded-lg bg-[#e2f1e8]/60 px-4 py-3">
                  <p className="text-xs text-[#285e40]">
                    Pronta para retirada pelo cliente
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      runOrderAction(() => updateOrderStatus(order.id, "entregue"))
                    }
                    className="btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <PackageCheck className="h-3.5 w-3.5" />
                    Marcar entregue
                  </button>
                </div>
              )}
            </section>

            {/* Cliente e Item */}
            <section className="grid gap-5 border-t border-[#1b191a]/[0.07] pt-5 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#858081]">
                  Cliente
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <p className="text-base font-semibold text-[#1b191a]">
                    {order.customerName}
                  </p>
                  {!isExternalView && (
                    <Link
                      href={`/editar/${order.id}`}
                      className="no-print btn-glass inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#5c5758] hover:text-[#1b191a]"
                      title="Editar ordem de serviço"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Editar</span>
                    </Link>
                  )}
                </div>
                {order.customerPhone && (
                  <p className="mt-0.5 text-xs text-[#5c5758]">
                    {order.customerPhone}
                  </p>
                )}
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#858081]">
                  Item / Serviço
                </p>
                <p className="mt-1 text-base font-semibold text-[#1b191a]">
                  {order.itemTitle}
                </p>
                {order.itemDetails && (
                  <p className="mt-0.5 text-xs text-[#5c5758]">
                    {order.itemDetails}
                  </p>
                )}
                {order.assignedTo && (
                  <p className="mt-1 text-xs text-[#858081]">
                    Responsável: <span className="text-[#454142]">{order.assignedTo}</span>
                  </p>
                )}
              </div>
            </section>

            {/* Descrição */}
            <section className="space-y-3 border-t border-[#1b191a]/[0.07] pt-5">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#858081]">
                  Descrição
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-[#282526]">
                  {order.reportedIssue}
                </p>
              </div>

              {order.technicalNotes && (
                <div className="pt-1">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#858081]">
                    Observação técnica
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm text-[#454142]">
                    {order.technicalNotes}
                  </p>
                </div>
              )}

              {order.photos && order.photos.length > 0 && (
                <div className="pt-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#858081]">
                    Fotos do registro
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2.5">
                    {order.photos.map((src, idx) => (
                      <button
                        key={`${src.slice(0, 32)}-${idx}`}
                        type="button"
                        onClick={() => setLightboxPhoto(src)}
                        className="group aspect-4/3 overflow-hidden rounded-lg border border-[#1b191a]/[0.08] bg-[#eef2f7] transition hover:opacity-95"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={`Registro ${idx + 1}`}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Valores */}
            <section className="border-t border-[#1b191a]/[0.07] pt-5">
              <p className="mb-3 text-[11px] font-medium uppercase tracking-wider text-[#858081]">
                Itens e valores
              </p>

              {order.items.length === 0 ? (
                <p className="text-xs text-[#858081]">Valores a definir.</p>
              ) : (
                <div className="overflow-hidden rounded-lg border border-[#1b191a]/[0.08]">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#1b191a]/[0.03] text-[11px] uppercase tracking-wider text-[#858081]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Item / Serviço</th>
                        <th className="px-2.5 py-2.5 text-center font-medium">Qtd</th>
                        <th className="px-3 py-2.5 text-right font-medium">Unitário</th>
                        <th className="px-3.5 py-2.5 text-right font-medium">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1b191a]/[0.06]">
                      {order.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3.5 py-2.5 font-medium text-[#282526]">
                            {item.description}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-[#5c5758]">
                            {item.quantity}
                          </td>
                          <td className="px-3 py-2.5 text-right text-[#5c5758]">
                            {formatCurrency(item.unitPrice)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-semibold text-[#1b191a]">
                            {formatCurrency(item.quantity * item.unitPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-4 space-y-1 pt-2">
                {(order.discount > 0 || cardFeeAmount > 0) && (
                  <div className="flex justify-between text-xs text-[#5c5758]">
                    <span>Subtotal</span>
                    <span>{formatCurrency(subtotal)}</span>
                  </div>
                )}
                {order.discount > 0 && (
                  <div className="flex justify-between text-xs text-[#5c5758]">
                    <span>Desconto</span>
                    <span>- {formatCurrency(order.discount)}</span>
                  </div>
                )}
                {cardFeeAmount > 0 && (
                  <div className="flex justify-between text-xs text-[#5c5758]">
                    <span>
                      Taxa maquininha ({order.cardFeePercent}%)
                    </span>
                    <span>+ {formatCurrency(cardFeeAmount)}</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-xs font-medium uppercase tracking-wider text-[#858081]">
                    Total
                  </span>
                  <span className="text-xl font-semibold tracking-tight text-[#1b191a]">
                    {formatCurrency(total)}
                  </span>
                </div>
                {order.paymentMethod === "Cartão de Crédito" &&
                  (order.installments || 1) >= 1 && (
                    <p className="text-right text-xs font-medium text-[#5c5758]">
                      Cartão de Crédito · {order.installments || 1}x de{" "}
                      {formatCurrency(installmentValue)}
                    </p>
                  )}
              </div>
            </section>

            {/* Rodapé discreto + Selo de Garantia não falsificável */}
            <footer className="print-footer border-t border-[#1b191a]/[0.07] pt-4 text-xs text-[#5c5758]">
              {/* Com selo e link, o WarrantyBadge já mostra o prazo. */}
              {(!order.warrantySeal || !order.shareCode) &&
                order.warrantyDays > 0 && (
                  <p className="font-medium text-[#454142]">
                    {describeWarrantyPeriod(order)}
                  </p>
                )}
              {shop.terms && (
                <p className="mt-1 leading-relaxed text-[#858081]">
                  {shop.terms}
                </p>
              )}

              <WarrantyBadge
                order={order}
                generating={sharing}
                onGenerateSeal={
                  !isExternalView
                    ? async () => {
                        setSharing(true);
                        try {
                          await ensureShareUrl(order);
                        } finally {
                          setSharing(false);
                        }
                      }
                    : undefined
                }
              />
            </footer>
          </div>
        </article>

        {/* Assinatura discreta da plataforma */}
        <div className="no-print mt-5 flex items-center justify-center">
          <Link
            href="/"
            className="group inline-flex items-center gap-1.5 text-[11px] text-[#858081] transition hover:text-[#1b191a]"
          >
            <span>Enviado com</span>
            <BrandLogo size="sm" showWordmark className="scale-90 origin-left" />
          </Link>
        </div>
      </main>

      {/* Lightbox para ampliar foto */}
      {lightboxPhoto && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#1b191a]/80 p-4 backdrop-blur-sm"
          onClick={() => setLightboxPhoto(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxPhoto(null)}
            aria-label="Fechar imagem"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg bg-[#f4f7fc]/15 text-[#f4f7fc] hover:bg-[#f4f7fc]/25"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxPhoto}
            alt="Foto ampliada"
            className="max-h-[88vh] max-w-full rounded-xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

export default function OrderReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen px-4 py-16 text-center text-sm text-[#5c5758]">
          Carregando...
        </div>
      }
    >
      <OrderReceiptContent params={params} />
    </Suspense>
  );
}
