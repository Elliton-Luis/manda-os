"use client";

import { Suspense, use, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Printer,
  ThumbsUp,
} from "lucide-react";
import { useOS } from "@/context/OSContext";
import {
  ORDER_STATUS_META,
  OrderStatus,
  PROGRESS_STEPS,
  ShopProfile,
} from "@/types/os";
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateSubtotal,
  calculateTotal,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatOrderNumber,
  sanitizePhone,
} from "@/lib/format";
import { buildShareUrl, decodeSharePayload } from "@/lib/share";

function OrderReceiptContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const justCreated = searchParams.get("criada") === "1";
  const encodedData = searchParams.get("d");

  const {
    getOrderById,
    shop: localShop,
    hydrated,
    updateOrderStatus,
    toggleOrderPaid,
  } = useOS();

  const [copied, setCopied] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [showMessagePreview, setShowMessagePreview] = useState(false);

  const sharedPayload = useMemo(
    () => decodeSharePayload(encodedData),
    [encodedData]
  );

  const localOrder = getOrderById(id);
  const isExternalView = Boolean(sharedPayload);
  const order = isExternalView ? sharedPayload?.o : localOrder;
  const shop: ShopProfile = isExternalView && sharedPayload
    ? {
        ...localShop,
        ...sharedPayload.s,
      }
    : localShop;

  if (!hydrated && !sharedPayload) {
    return (
      <div className="min-h-screen px-4 py-16 text-center text-sm text-[#5c5758]">
        Carregando...
      </div>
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

  const publicUrl =
    typeof window !== "undefined"
      ? buildShareUrl(window.location.origin, order, shop)
      : "";
  const whatsappUrl = buildWhatsAppUrl(order, shop, publicUrl);
  const whatsappMessage = buildWhatsAppMessage(order, shop, publicUrl);

  const shopPhoneDigits = sanitizePhone(shop.phone || "");
  const clientApproveUrl = shopPhoneDigits
    ? `https://wa.me/${shopPhoneDigits}?text=${encodeURIComponent(
        `Olá! Aprovei o orçamento da OS ${formatOrderNumber(order.number)} (${order.itemTitle}).`
      )}`
    : "";
  const clientContactUrl = shopPhoneDigits
    ? `https://wa.me/${shopPhoneDigits}?text=${encodeURIComponent(
        `Olá! Gostaria de falar sobre a OS ${formatOrderNumber(order.number)}.`
      )}`
    : "";

  const subtotal = calculateSubtotal(order);
  const total = calculateTotal(order);
  const statusMeta = ORDER_STATUS_META[order.status];

  async function handleCopyLink() {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="min-h-screen pb-16">
      {/* Barra flutuante minimalista (não imprime) */}
      <div className="no-print sticky top-0 z-30 px-4 pt-4 sm:px-6">
        <div className="glass-panel mx-auto flex max-w-2xl items-center justify-between gap-2 rounded-xl px-3.5 py-2">
          {isExternalView ? (
            <span className="truncate px-2 text-xs font-medium text-[#5c5758]">
              {shop.name}
            </span>
          ) : (
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Ordens</span>
            </Link>
          )}

          <div className="flex items-center gap-1.5">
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
                  className="btn-ink inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Falar com a loja</span>
                </a>
              )
            ) : (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ink inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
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
                  updateOrderStatus(order.id, e.target.value as OrderStatus)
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
                onClick={() => toggleOrderPaid(order.id)}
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
                className="btn-glass inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium"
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
      </div>

      <main className="mx-auto max-w-2xl px-4 pt-6 sm:px-6">
        {!isExternalView && justCreated && (
          <div className="no-print glass-panel mb-4 flex items-center justify-between gap-3 rounded-xl px-5 py-3.5">
            <p className="text-xs font-medium text-[#1b191a]">
              OS {formatOrderNumber(order.number)} pronta para envio.
            </p>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Enviar agora
            </a>
          </div>
        )}

        {/* Comprovante Apple Glass */}
        <article className="glass-card print-card overflow-hidden rounded-xl">
          {/* Cabeçalho Off-Black */}
          <header className="bg-[#201d1e] px-6 py-6 text-[#f4f7fc] sm:px-8">
            <div className="flex items-start justify-between gap-4">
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

          <div className="space-y-6 p-6 sm:p-8">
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

              {order.status !== "cancelada" && (
                <div className="mt-4 grid grid-cols-5 gap-1.5">
                  {PROGRESS_STEPS.map((step, idx) => {
                    const done = idx <= statusMeta.stepIndex;
                    return (
                      <div
                        key={step}
                        className={`h-1 rounded-full transition ${
                          done ? "bg-[#201d1e]" : "bg-[#1b191a]/[0.1]"
                        }`}
                      />
                    );
                  })}
                </div>
              )}

              {order.status === "orcamento" && (
                <div className="no-print mt-4 flex items-center justify-between gap-3 rounded-lg bg-[#1b191a]/[0.04] px-4 py-3">
                  <p className="text-xs text-[#454142]">
                    Aguardando aprovação do cliente
                  </p>
                  {isExternalView ? (
                    clientApproveUrl && (
                      <a
                        href={clientApproveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Aprovar no WhatsApp
                      </a>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, "aprovada")}
                      className="btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                      Aprovar
                    </button>
                  )}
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
            </section>

            {/* Valores */}
            <section className="border-t border-[#1b191a]/[0.07] pt-5">
              <div className="space-y-2">
                {order.items.length === 0 ? (
                  <p className="text-xs text-[#858081]">Valores a definir.</p>
                ) : (
                  order.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-baseline justify-between gap-4 text-sm"
                    >
                      <span className="text-[#282526]">
                        {item.description}
                        {item.quantity > 1 && (
                          <span className="ml-1.5 text-xs text-[#858081]">
                            ×{item.quantity}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-medium text-[#1b191a]">
                        {formatCurrency(item.quantity * item.unitPrice)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 space-y-1 border-t border-[#1b191a]/[0.07] pt-4">
                {order.discount > 0 && (
                  <>
                    <div className="flex justify-between text-xs text-[#5c5758]">
                      <span>Subtotal</span>
                      <span>{formatCurrency(subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-[#5c5758]">
                      <span>Desconto</span>
                      <span>- {formatCurrency(order.discount)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-xs font-medium uppercase tracking-wider text-[#858081]">
                    Total
                  </span>
                  <span className="text-xl font-semibold tracking-tight text-[#1b191a]">
                    {formatCurrency(total)}
                  </span>
                </div>
              </div>
            </section>

            {/* Rodapé discreto */}
            {(order.warrantyDays > 0 || shop.terms) && (
              <footer className="border-t border-[#1b191a]/[0.07] pt-4 text-xs text-[#5c5758]">
                {order.warrantyDays > 0 && (
                  <p className="font-medium text-[#454142]">
                    Garantia de {order.warrantyDays} dias
                  </p>
                )}
                {shop.terms && (
                  <p className="mt-1 leading-relaxed text-[#858081]">
                    {shop.terms}
                  </p>
                )}
              </footer>
            )}
          </div>
        </article>
      </main>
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
