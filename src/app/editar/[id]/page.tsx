"use client";

import { Suspense, use } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { OrderForm } from "@/components/OrderForm";
import { useOS } from "@/context/OSContext";

function EditarOSContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { getOrderById, hydrated } = useOS();
  const order = getOrderById(id);

  if (!hydrated) {
    return (
      <div className="glass-card rounded-3xl p-8 text-center text-sm text-[#625658]">
        Carregando...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="glass-card rounded-3xl p-8 text-center">
        <p className="text-sm font-semibold text-[#1e1819]">
          Ordem de serviço não encontrada
        </p>
        <Link
          href="/"
          className="btn-ink mt-4 inline-block rounded-full px-4 py-2 text-xs font-semibold"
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
            <div className="glass-card rounded-3xl p-8 text-center text-sm text-[#625658]">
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
