"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { OrderForm } from "@/components/OrderForm";
import { useCustomers } from "@/components/useCustomers";
import { useOS } from "@/context/OSContext";
import { ServiceOrder } from "@/types/os";

const LOADING_NOTICE = (
  <div className="glass-card rounded-xl p-8 text-center text-sm text-[#5c5758]">
    Carregando...
  </div>
);

async function fetchFullOrder(orderId: string): Promise<ServiceOrder> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Falha ${res.status} ao carregar a OS.`);
  const body = (await res.json()) as { order?: ServiceOrder };
  if (!body.order) throw new Error("Resposta sem a OS.");
  return body.order;
}

// A lista não traz fotos: salvar a OS dela apagaria as fotos no banco.
function useFullOrder(orderId: string | undefined) {
  const [fullOrder, setFullOrder] = useState<ServiceOrder | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loaded = Boolean(fullOrder);

  useEffect(() => {
    if (!orderId || loaded) return;
    let active = true;
    fetchFullOrder(orderId)
      .then((order) => {
        if (active) setFullOrder(order);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [orderId, loaded, attempt]);

  function retry() {
    setFailed(false);
    setAttempt((previous) => previous + 1);
  }

  return { fullOrder, failed, retry };
}

function LoadFailureNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="glass-card rounded-xl p-8 text-center">
      <p role="alert" className="text-sm font-semibold text-[#7d434a]">
        Não foi possível carregar a OS.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="btn-ink mt-4 rounded-lg px-4 py-2 text-xs font-semibold"
      >
        Tentar de novo
      </button>
    </div>
  );
}

function OrderNotFoundNotice() {
  return (
    <div className="glass-card rounded-xl p-8 text-center">
      <p className="text-sm font-semibold text-[#1b191a]">
        Ordem de serviço não encontrada
      </p>
      <Link
        href="/app"
        className="btn-ink mt-4 inline-block rounded-lg px-4 py-2 text-xs font-semibold"
      >
        Voltar
      </Link>
    </div>
  );
}

function EditarOSContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { getOrderById, hydrated, dbConfigured } = useOS();
  const listOrder = getOrderById(id);
  const { customers } = useCustomers();
  const { fullOrder, failed, retry } = useFullOrder(
    hydrated && dbConfigured ? listOrder?.id : undefined
  );

  if (!hydrated) return LOADING_NOTICE;

  const order = dbConfigured ? fullOrder : listOrder;
  if (order) {
    return <OrderForm existingOrder={order} customers={customers} />;
  }
  if (!listOrder) return <OrderNotFoundNotice />;
  return failed ? <LoadFailureNotice onRetry={retry} /> : LOADING_NOTICE;
}

export default function EditarOSPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { bfcacheId } = useRouter();

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 sm:px-6">
        <Suspense
          fallback={LOADING_NOTICE}
        >
          <EditarOSContent key={bfcacheId} params={params} />
        </Suspense>
      </main>
    </div>
  );
}
