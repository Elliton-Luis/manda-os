"use client";

import Link from "next/link";
import { ClipboardList, Plus, Settings } from "lucide-react";
import { useOS } from "@/context/OSContext";
import { ACCENT_THEMES } from "@/types/os";

export function Navbar() {
  const { shop } = useOS();
  const theme = ACCENT_THEMES[shop.accentColor] || ACCENT_THEMES.blue;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${theme.headerBg}`}
          >
            <ClipboardList className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-base font-bold tracking-tight text-slate-900">
                {shop.name}
              </span>
              <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-block">
                OS Fácil
              </span>
            </div>
            <p className="hidden truncate text-xs text-slate-500 sm:block">
              {shop.tagline}
            </p>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/configuracoes"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            title="Configurações da loja"
          >
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Minha Loja</span>
          </Link>

          <Link
            href="/nova"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold shadow-sm transition ${theme.primaryBtn}`}
          >
            <Plus className="h-4 w-4" />
            <span>Nova OS</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
