"use client";

import Link from "next/link";
import { Plus, Settings } from "lucide-react";
import { useOS } from "@/context/OSContext";

export function Navbar() {
  const { shop } = useOS();

  return (
    <header className="no-print sticky top-0 z-30 px-4 pt-4 sm:px-6">
      <div className="glass-panel mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-xl px-4 py-2.5 sm:px-5">
        <Link href="/" className="group flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#231b1d] text-xs font-bold tracking-tight text-[#f4f7fc] transition-transform duration-200 group-hover:scale-105">
            OS
          </div>
          <span className="truncate text-sm font-semibold tracking-tight text-[#1e1819] sm:text-base">
            {shop.name}
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/configuracoes"
            className="btn-glass flex h-9 w-9 items-center justify-center rounded-lg"
            title="Configurações da loja"
            aria-label="Configurações da loja"
          >
            <Settings className="h-4 w-4 text-[#4f4446]" />
          </Link>

          <Link
            href="/nova"
            className="btn-ink inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Nova OS</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
