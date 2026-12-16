"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Plus, Settings } from "lucide-react";
import { useOS } from "@/context/OSContext";
import { BrandLogo } from "@/components/BrandLogo";

export function Navbar() {
  const router = useRouter();
  const { shop, user, logout } = useOS();

  async function handleLogout() {
    await logout();
    router.push("/entrar");
  }

  return (
    <header className="no-print sticky top-0 z-30 px-4 pt-4 sm:px-6">
      <div className="glass-panel mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-xl px-4 py-2.5 sm:px-5">
        <Link href="/app" className="group flex items-center gap-2.5 min-w-0">
          <BrandLogo size="md" showWordmark />
          <span className="hidden h-4 w-px bg-[#1b191a]/[0.12] sm:inline-block" />
          <span className="hidden truncate text-xs font-medium text-[#5c5758] sm:inline">
            {shop.name}
          </span>
          {user?.email === "demo@mandaos.com.br" && (
            <span className="rounded-md bg-[#f6eedc]/90 px-2 py-0.5 text-[10px] font-semibold text-[#755823] ring-1 ring-[#d8be86]/45">
              Demo
            </span>
          )}
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/configuracoes"
            className="btn-glass flex h-9 w-9 items-center justify-center rounded-lg"
            title="Configurações da loja"
            aria-label="Configurações da loja"
          >
            <Settings className="h-4 w-4 text-[#494546]" />
          </Link>

          {user && (
            <button
              type="button"
              onClick={handleLogout}
              className="btn-glass flex h-9 w-9 items-center justify-center rounded-lg"
              title={`Sair (${user.email})`}
              aria-label="Sair da conta"
            >
              <LogOut className="h-4 w-4 text-[#494546]" />
            </button>
          )}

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
