"use client";

import { Suspense, use, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  MessageCircle,
  Pencil,
  Phone,
  Printer,
  ShieldCheck,
  ThumbsUp,
  User,
  Wrench,
} from "lucide-react";
import { useOS } from "@/context/OSContext";
import {
  ACCENT_THEMES,
  ORDER_STATUS_META,
  OrderStatus,
  PROGRESS_STEPS,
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
} from "@/lib/format";

function OrderReceiptContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const justCreated = searchParams.get("criada") === "1";

  const {
    getOrderById,
    shop,
    hydrated,
    updateOrderStatus,
    toggleOrderPaid,
  } = useOS();

  const [copied, setCopied] = useState(false);
  const [showMessagePreview, setShowMessagePreview] = useState(false);

  const order = getOrderById(id);
  const theme = ACCENT_THEMES[shop.accentColor] || ACCENT_THEMES.blue;

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-12 text-center text-sm text-slate-500">
        Carregando ordem de serviço...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-12">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-lg font-bold text-slate-900">
            Ordem de Serviço não encontrada
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Essa OS pode ter sido excluída ou ainda não existe neste navegador.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para o painel
          </Link>
        </div>
      </div>
    );
  }

  const publicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/os/${order.id}`
      : "";
  const whatsappUrl = buildWhatsAppUrl(order, shop, publicUrl);
  const whatsappMessage = buildWhatsAppMessage(order, shop, publicUrl);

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
      // fallback
    }
  }

  return (
    <div className="min-h-screen bg-slate-100/80 pb-12">
      {/* Barra superior de ações (não aparece na impressão/PDF) */}
      <div className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Painel
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Alterar status"
              value={order.status}
              onChange={(e) =>
                updateOrderStatus(order.id, e.target.value as OrderStatus)
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none"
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
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                order.paid
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              {order.paid ? "Pago" : "Marcar pago"}
            </button>

            <Link
              href={`/editar/${order.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Editar
            </Link>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copiar link
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              PDF / Imprimir
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-3xl px-4 pt-6">
        {/* Banner pós-criação */}
        {justCreated && (
          <div className="no-print mb-5 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="text-sm font-bold text-emerald-950">
                  OS {formatOrderNumber(order.number)} criada com sucesso!
                </p>
                <p className="text-xs text-emerald-800">
                  Agora é só enviar o comprovante direto no WhatsApp do cliente.
                </p>
              </div>
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Enviar no WhatsApp agora
            </a>
          </div>
        )}

        {/* Prévia da mensagem do WhatsApp (opcional) */}
        <div className="no-print mb-4 flex justify-end">
          <button
            type="button"
            onClick={() => setShowMessagePreview((v) => !v)}
            className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
          >
            {showMessagePreview
              ? "Ocultar prévia da mensagem do WhatsApp"
              : "Ver mensagem pronta do WhatsApp"}
          </button>
        </div>

        {showMessagePreview && (
          <div className="no-print mb-5 rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
              Prévia da mensagem que será aberta no WhatsApp
            </p>
            <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-emerald-50/60 p-3 font-sans text-xs text-slate-800">
              {whatsappMessage}
            </pre>
          </div>
        )}

        {/* Documento oficial da Ordem de Serviço */}
        <article className="print-card overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {/* Cabeçalho com cor da loja */}
          <header className={`${theme.headerBg} px-6 py-6 text-white sm:px-8`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                  {shop.name}
                </h1>
                {shop.tagline && (
                  <p className="mt-0.5 text-sm text-white/90">{shop.tagline}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/85">
                  {shop.phone && <span>WhatsApp: {shop.phone}</span>}
                  {shop.address && <span>{shop.address}</span>}
                  {shop.document && <span>CPF/CNPJ: {shop.document}</span>}
                </div>
              </div>

              <div className="rounded-2xl bg-white/15 px-4 py-3 text-left backdrop-blur-xs sm:text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
                  Ordem de Serviço
                </p>
                <p className="font-mono text-2xl font-bold">
                  {formatOrderNumber(order.number)}
                </p>
                <p className="mt-0.5 text-[11px] text-white/85">
                  {formatDateTime(order.createdAt)}
                </p>
              </div>
            </div>
          </header>

          <div className="space-y-6 p-6 sm:p-8">
            {/* Status e linha do tempo */}
            <section className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${statusMeta.badgeClass}`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`}
                    />
                    {statusMeta.label}
                  </span>

                  {order.paid && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                      <Check className="h-3 w-3" />
                      Pago
                      {order.paymentMethod ? ` (${order.paymentMethod})` : ""}
                    </span>
                  )}
                </div>

                {order.estimatedDelivery && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    Previsão: {formatDate(order.estimatedDelivery)}
                  </span>
                )}
              </div>

              {order.status !== "cancelada" && (
                <div className="mt-4 grid grid-cols-5 gap-1.5">
                  {PROGRESS_STEPS.map((step, idx) => {
                    const currentIdx = statusMeta.stepIndex;
                    const done = idx <= currentIdx;
                    return (
                      <div key={step} className="space-y-1.5">
                        <div
                          className={`h-1.5 rounded-full transition ${
                            done ? theme.headerBg : "bg-slate-200"
                          }`}
                        />
                        <p
                          className={`truncate text-[10px] font-semibold sm:text-[11px] ${
                            done ? "text-slate-900" : "text-slate-400"
                          }`}
                        >
                          {ORDER_STATUS_META[step].shortLabel}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Ação simulada do cliente quando está em orçamento */}
              {order.status === "orcamento" && (
                <div className="no-print mt-4 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs font-medium text-amber-900">
                    Aguardando aprovação do cliente para iniciar o serviço.
                  </p>
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, "aprovada")}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    Aprovar orçamento
                  </button>
                </div>
              )}
            </section>

            {/* Cliente + Equipamento */}
            <section className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-100 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
                  <User className="h-3.5 w-3.5" />
                  Cliente
                </div>
                <p className="mt-2 text-base font-bold text-slate-900">
                  {order.customerName}
                </p>
                {order.customerPhone && (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-600">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    {order.customerPhone}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-100 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
                  <Wrench className="h-3.5 w-3.5" />
                  Equipamento / Serviço
                </div>
                <p className="mt-2 text-base font-bold text-slate-900">
                  {order.itemTitle}
                </p>
                {order.itemDetails && (
                  <p className="mt-1 text-sm text-slate-600">
                    {order.itemDetails}
                  </p>
                )}
              </div>
            </section>

            {/* Relato e Diagnóstico */}
            <section className="space-y-3 rounded-2xl border border-slate-100 p-4">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">
                  Defeito relatado / Solicitação
                </h2>
                <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">
                  {order.reportedIssue}
                </p>
              </div>

              {order.technicalNotes && (
                <div className="border-t border-slate-100 pt-3">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    Diagnóstico / Serviço executado
                  </h2>
                  <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">
                    {order.technicalNotes}
                  </p>
                </div>
              )}
            </section>

            {/* Itens e valores */}
            <section>
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">
                Resumo de valores
              </h2>

              <div className="mt-2 overflow-hidden rounded-2xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Descrição</th>
                      <th className="px-3 py-3 text-center font-semibold">
                        Qtd
                      </th>
                      <th className="px-3 py-3 text-right font-semibold">
                        Unit.
                      </th>
                      <th className="px-4 py-3 text-right font-semibold">
                        Subtotal
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {order.items.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-4 text-center text-xs text-slate-400"
                        >
                          Aguardando definição de valores / orçamento.
                        </td>
                      </tr>
                    ) : (
                      order.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-3 font-medium text-slate-800">
                            {item.description}
                          </td>
                          <td className="px-3 py-3 text-center text-slate-600">
                            {item.quantity}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {formatCurrency(item.unitPrice)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900">
                            {formatCurrency(item.quantity * item.unitPrice)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>

                <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-3.5">
                  <div className="flex flex-col items-end gap-1 text-sm">
                    {order.discount > 0 && (
                      <>
                        <div className="flex w-full max-w-xs justify-between text-slate-600">
                          <span>Subtotal</span>
                          <span>{formatCurrency(subtotal)}</span>
                        </div>
                        <div className="flex w-full max-w-xs justify-between text-emerald-700">
                          <span>Desconto</span>
                          <span>- {formatCurrency(order.discount)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex w-full max-w-xs justify-between pt-1 text-base font-bold text-slate-900">
                      <span>Total</span>
                      <span>{formatCurrency(total)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Garantia e Termos */}
            <footer className="space-y-4 border-t border-slate-100 pt-5">
              {order.warrantyDays > 0 && (
                <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <div>
                    <p className="font-semibold text-slate-800">
                      Garantia de {order.warrantyDays} dias
                    </p>
                    {shop.terms && <p className="mt-0.5">{shop.terms}</p>}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs text-slate-400">
                <div className="border-t border-slate-200 pt-2">
                  Assinatura do Responsável ({shop.name})
                </div>
                <div className="border-t border-slate-200 pt-2">
                  Assinatura do Cliente ({order.customerName})
                </div>
              </div>
            </footer>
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
        <div className="min-h-screen bg-slate-50 px-4 py-12 text-center text-sm text-slate-500">
          Carregando ordem de serviço...
        </div>
      }
    >
      <OrderReceiptContent params={params} />
    </Suspense>
  );
}
