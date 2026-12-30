"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { OrderForm } from "@/components/OrderForm";
import { useCustomers } from "@/components/useCustomers";
import { useOS } from "@/context/OSContext";

const LOADING_NOTICE = (
  <div className="glass-card rounded-xl p-8 text-center text-sm text-[#5c5758]">
    Carregando...
  </div>
);

// Só o id vai na URL: nome e telefone vêm da API.
function NewOrderForm() {
  const customerId = useSearchParams().get("cliente");
  const { customers, loading } = useCustomers();

  if (customerId && loading) return LOADING_NOTICE;
  const customer = customers?.find((item) => item.id === customerId);
  return (
    <OrderForm
      key={customerId ?? ""}
      customers={customers}
      initialCustomer={customer}
    />
  );
}

export default function NovaOSPage() {
  const router = useRouter();
  const { needsAuth } = useOS();

  useEffect(() => {
    if (needsAuth) router.replace("/entrar");
  }, [needsAuth, router]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 sm:px-6">
        <Suspense fallback={LOADING_NOTICE}>
          <NewOrderForm key={router.bfcacheId} />
        </Suspense>
      </main>
    </div>
  );
}
