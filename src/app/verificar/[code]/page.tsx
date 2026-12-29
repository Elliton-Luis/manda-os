"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { NoteUnlockForm } from "@/components/NoteUnlockForm";
import { fetchSharedOrder, SharedOrderRecord } from "@/lib/share";
import {
  calculateTotal,
  formatCurrency,
  formatDateTime,
  formatOrderNumber,
} from "@/lib/format";
import { resolveSealSigner } from "@/lib/seal-signer";
import {
  describeWarrantyPeriod,
  isWarrantyExpired,
} from "@/lib/warranty-period";

function VerifyWarrantyContent({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const [record, setRecord] = useState<SharedOrderRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchSharedOrder(code)
      .then((res) => {
        if (active) setRecord(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (loading) {
    return (
      <div className="min-h-screen px-4 py-16 text-center text-sm text-[#5c5758]">
        Verificando assinatura criptográfica...
      </div>
    );
  }

  const isValid = Boolean(record && record.verified && record.order.warrantySeal);

  if (!record || !isValid) {
    return (
      <div className="min-h-screen px-4 py-12">
        <div className="mx-auto max-w-md space-y-5">
          <div className="flex justify-center">
            <Link href="/" className="group">
              <BrandLogo size="md" showWordmark />
            </Link>
          </div>

          <div className="glass-card rounded-xl p-7 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#f5e6e8] text-[#7d434a]">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-[#1b191a]">
              Nota não verificada
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5c5758]">
              Não encontramos um registro autêntico para o código{" "}
              <span className="font-mono font-semibold text-[#1b191a]">
                {code}
              </span>
              , ou a assinatura digital não confere.
            </p>
            <Link
              href="/"
              className="btn-ink mt-6 inline-flex rounded-lg px-5 py-2 text-xs font-semibold"
            >
              Ir para o mandaOS
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { order, shop } = record;
  const seal = order.warrantySeal!;
  const signer = resolveSealSigner(seal, shop);
  const openOrder = record.locked ? null : record.order;
  const isCancelled = order.status === "cancelada";
  const isQuoteOnly = order.status === "orcamento";
  const warrantyInactive = isCancelled || isQuoteOnly;
  const isExpired = isWarrantyExpired(order);

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <Link href="/" className="group">
            <BrandLogo size="sm" showWordmark />
          </Link>
          <span className="text-[11px] font-medium text-[#858081]">
            Verificação oficial
          </span>
        </div>

        <article className="glass-card overflow-hidden rounded-xl">
          {/* Status de autenticidade */}
          <header
            className={`border-b border-[#1b191a]/[0.07] px-6 py-5 ${
              isCancelled
                ? "bg-[#f5e6e8]/75"
                : isQuoteOnly
                  ? "bg-[#f4ebd9]/75"
                  : "bg-[#e2f1e8]/55"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#f4f7fc] ${
                  isCancelled
                    ? "bg-[#7d434a]"
                    : isQuoteOnly
                      ? "bg-[#7a5d2e]"
                      : "bg-[#285e40]"
                }`}
              >
                {warrantyInactive ? (
                  <ShieldAlert className="h-5 w-5" />
                ) : (
                  <ShieldCheck className="h-5 w-5" />
                )}
              </div>
              <div>
                <h1 className="text-base font-semibold text-[#1b191a]">
                  {isCancelled
                    ? "Ordem cancelada — sem garantia ativa"
                    : isQuoteOnly
                      ? "Orçamento pendente — garantia ainda não ativa"
                      : "Nota autêntica e íntegra"}
                </h1>
                <p
                  className={`mt-0.5 text-xs ${
                    isCancelled
                      ? "text-[#7d434a]"
                      : isQuoteOnly
                        ? "text-[#7a5d2e]"
                        : "text-[#285e40]"
                  }`}
                >
                  {isCancelled
                    ? "Registro autêntico no servidor, porém esta ordem foi cancelada pelo estabelecimento."
                    : isQuoteOnly
                      ? "Registro autêntico, mas o serviço ainda está em orçamento e não foi aprovado."
                      : "Assinatura criptográfica HMAC-SHA256 confirmada pelo servidor."}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f6f9fe]/85 px-3.5 py-2.5">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#858081]">
                  Código de autenticidade
                </p>
                <p className="font-mono text-sm font-semibold text-[#1b191a]">
                  {seal.authCode}
                </p>
              </div>

              {isQuoteOnly ? (
                <span className="rounded-md bg-[#f4ebd9] px-2.5 py-1 text-xs font-medium text-[#7a5d2e]">
                  Aguardando aprovação
                </span>
              ) : (
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    isCancelled || isExpired
                      ? "bg-[#f5e6e8] text-[#7d434a]"
                      : order.warrantyDays > 0
                        ? "bg-[#e2f1e8] text-[#285e40]"
                        : "bg-[#1b191a]/[0.06] text-[#454142]"
                  }`}
                >
                  {describeWarrantyPeriod(order)}
                </span>
              )}
            </div>
          </header>

          {/* Dados oficiais registrados */}
          <div className="space-y-4 p-6 text-sm">
            <p className="text-xs text-[#5c5758]">
              Compare os dados abaixo com a nota impressa ou PDF apresentado:
            </p>

            <dl className="divide-y divide-[#1b191a]/[0.06] text-xs">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-[#858081]">Estabelecimento</dt>
                <dd className="text-right font-medium text-[#1b191a]">
                  {signer.name}
                  {signer.document && (
                    <span className="block text-[11px] font-normal text-[#858081]">
                      {signer.document}
                    </span>
                  )}
                </dd>
              </div>

              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-[#858081]">Ordem de Serviço</dt>
                <dd className="font-mono font-semibold text-[#1b191a]">
                  {formatOrderNumber(order.number)}
                </dd>
              </div>

              {openOrder && (
                <>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#858081]">Cliente</dt>
                    <dd className="text-right font-medium text-[#1b191a]">
                      {openOrder.customerName}
                    </dd>
                  </div>

                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#858081]">Item / Serviço</dt>
                    <dd className="text-right font-medium text-[#1b191a]">
                      {openOrder.itemTitle}
                    </dd>
                  </div>

                  {openOrder.assignedTo && (
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#858081]">Responsável</dt>
                      <dd className="text-right font-medium text-[#1b191a]">
                        {openOrder.assignedTo}
                      </dd>
                    </div>
                  )}

                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#858081]">Valor oficial</dt>
                    <dd className="text-right font-semibold text-[#1b191a]">
                      {formatCurrency(calculateTotal(openOrder))}
                    </dd>
                  </div>
                </>
              )}

              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-[#858081]">Garantia</dt>
                <dd className="text-right font-medium text-[#1b191a]">
                  {order.warrantyDays > 0
                    ? `${order.warrantyDays} dias`
                    : "Não informada"}
                </dd>
              </div>

              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-[#858081]">Emitida em</dt>
                <dd className="text-right text-[#454142]">
                  {formatDateTime(seal.issuedAt)}
                </dd>
              </div>
            </dl>

            <div className="pt-2">
              {record.locked ? (
                <NoteUnlockForm
                  code={code}
                  canUnlock={record.canUnlock}
                  shopPhone={shop.phone}
                  orderNumber={order.number}
                  onUnlocked={setRecord}
                />
              ) : (
                <Link
                  href={`/os/${record.order.shareCode || code}`}
                  className="btn-glass inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-medium"
                >
                  <span>Ver comprovante completo</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}

export default function VerifyWarrantyPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen px-4 py-16 text-center text-sm text-[#5c5758]">
          Verificando...
        </div>
      }
    >
      <VerifyWarrantyContent params={params} />
    </Suspense>
  );
}
