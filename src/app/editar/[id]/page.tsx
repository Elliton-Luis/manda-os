"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { OrderForm } from "@/components/OrderForm";
import { useOS } from "@/context/OSContext";
import { ServiceOrder } from "@/types/os";

function EditarOSContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { getOrderById, hydrated, dbConfigured } = useOS();
  const listOrder = getOrderById(id);
  const [fullOrder, setFullOrder] = useState<ServiceOrder | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);

  // Carrega a OS completa (incluindo fotos da tabela order_photos) sob demanda
  useEffect(() => {
    if (!hydrated || !dbConfigured || !listOrder) return;
    let active = true;
    setLoadingFull(true);
    fetch(`/api/orders/${listOrder.id}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { order?: ServiceOrder } | null) => {
        if (active && data?.order) {
          setFullOrder(data.order);
        }
      })
      .finally(() => {
        if (active) setLoadingFull(false);
      });
    return () => {
      active = false;
    };
  }, [hydrated, dbConfigured, listOrder]);

  if (!hydrated || (dbConfigured && listOrder && loadingFull && !fullOrder)) {
    return (
      <div className="glass-card rounded-xl p-8 text-center text-sm text-[#5c5758]">
        Carregando...
      </div>
    );
  }

  const order = fullOrder ?? listOrder;

  if (!order) {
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

  return <OrderForm existingOrder={order} />;
}

export default function EditarOSPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 sm:px-6">
        <Suspense
          fallback={
            <div className="glass-card rounded-xl p-8 text-center text-sm text-[#5c5758]">
              Carregando...
            </div>
          }
        >
          <EditarOSContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}
