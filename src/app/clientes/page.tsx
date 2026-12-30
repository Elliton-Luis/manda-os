"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CustomerDirectory } from "@/components/CustomerDirectory";
import { Navbar } from "@/components/Navbar";
import { useOS } from "@/context/OSContext";

export default function ClientesPage() {
  const router = useRouter();
  const { hydrated, dbConfigured, needsAuth } = useOS();

  useEffect(() => {
    if (needsAuth) router.replace("/entrar");
    else if (hydrated && !dbConfigured) router.replace("/app");
  }, [hydrated, dbConfigured, needsAuth, router]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-7 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight text-[#1b191a]">
          Clientes
        </h1>
        <CustomerDirectory key={router.bfcacheId} />
      </main>
    </div>
  );
}
