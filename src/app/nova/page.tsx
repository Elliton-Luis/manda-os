"use client";

import { Navbar } from "@/components/Navbar";
import { OrderForm } from "@/components/OrderForm";

export default function NovaOSPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 sm:px-6">
        <OrderForm />
      </main>
    </div>
  );
}
