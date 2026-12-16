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
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Carregando ordem de serviço...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-base font-semibold text-slate-900">
          Ordem de serviço não encontrada
        </p>
        <Link
          href="/"
          className="mt-4 inline-block rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Voltar para o painel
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
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
        <Suspense
          fallback={
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Carregando ordem de serviço...
            </div>
          }
        >
          <EditarOSContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}
