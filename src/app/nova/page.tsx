"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { OrderForm } from "@/components/OrderForm";
import { useOS } from "@/context/OSContext";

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
        <OrderForm key={router.bfcacheId} />
      </main>
    </div>
  );
}
