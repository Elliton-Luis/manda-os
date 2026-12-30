"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut, MoreVertical, Plus, RotateCcw, Settings, Users } from "lucide-react";
import { useOS } from "@/context/OSContext";
import { BrandLogo } from "@/components/BrandLogo";
import { HelpAssistant } from "@/components/HelpAssistant";
import { ActionFeedbackOverlay } from "@/components/ActionFeedbackOverlay";
import { DEMO_NICHES, DEMO_NICHE_LIST, DemoNicheKey } from "@/lib/demo-seeds";

export function Navbar() {
  const router = useRouter();
  const { shop, user, dbConfigured, logout, refreshSession, loadLocalDemoNiche } =
    useOS();
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switchingNiche, setSwitchingNiche] = useState<DemoNicheKey | null>(
    null
  );
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  const isDemoAccount =
    user?.email === "demo@mandaos.com.br" || !dbConfigured;

  useEffect(() => {
    if (!demoMenuOpen && !mobileMenuOpen) return;
    function onClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (demoMenuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setDemoMenuOpen(false);
      }
      if (
        mobileMenuOpen &&
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(target)
      ) {
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [demoMenuOpen, mobileMenuOpen]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      router.push("/entrar");
    } catch {
      setLoggingOut(false);
    }
  }

  async function handleSwitchDemoNiche(niche: DemoNicheKey) {
    setDemoMenuOpen(false);
    setSwitchingNiche(niche);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ niche, reset: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as { mode?: string };
        if (data.mode === "local") {
          loadLocalDemoNiche(niche);
        } else {
          await refreshSession();
        }
        router.push("/app");
      }
    } finally {
      setSwitchingNiche(null);
    }
  }

  return (
    <>
      <header className="no-print sticky top-0 z-30 px-4 pt-4 max-[359px]:px-2 sm:px-6">
      <div className="glass-panel @container mx-auto flex max-w-3xl items-center justify-between gap-2 rounded-xl px-3 py-2.5 sm:gap-3 sm:px-5">
        <div className="flex items-center gap-1.5 min-w-0 sm:gap-2.5">
          <Link href="/app" className="group flex items-center gap-2.5 min-w-0">
            {shop.logoUrl ? (
              <>
                <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-[#1b191a]/[0.1] bg-[#f6f9fe] transition-transform duration-200 group-hover:scale-105">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shop.logoUrl}
                    alt={shop.name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <span className="truncate text-sm font-semibold tracking-tight text-[#1b191a] sm:text-[15px]">
                  {shop.name}
                </span>
              </>
            ) : (
              <>
                {/* Limites em rem pela largura da barra: acompanham o tamanho da fonte. */}
                <BrandLogo
                  size="md"
                  showWordmark
                  className={
                    isDemoAccount
                      ? "@max-[15.5rem]:hidden max-sm:[&>span]:hidden"
                      : "@max-[18.5rem]:[&>span]:hidden"
                  }
                />
                <span className="hidden h-4 w-px bg-[#1b191a]/[0.12] sm:inline-block" />
                <span className="hidden truncate text-xs font-medium text-[#5c5758] sm:inline">
                  {shop.name}
                </span>
              </>
            )}
          </Link>

          {isDemoAccount && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setDemoMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md bg-[#f6eedc]/90 px-2 py-0.5 text-[10px] font-semibold text-[#755823] ring-1 ring-[#d8be86]/45 transition hover:bg-[#f6eedc]"
                title="Trocar ramo ou recriar dados demo"
              >
                <span>{switchingNiche ? "..." : "Demo"}</span>
                <ChevronDown className="h-3 w-3" />
              </button>

              {demoMenuOpen && (
                <div className="glass-card absolute left-0 z-40 mt-2 w-56 rounded-xl p-2 shadow-xl">
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#858081]">
                    <RotateCcw className="h-3 w-3" />
                    <span>Recriar demo por ramo</span>
                  </div>
                  <div className="space-y-0.5">
                    {DEMO_NICHE_LIST.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        disabled={Boolean(switchingNiche)}
                        onClick={() => handleSwitchDemoNiche(item.key)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#1b191a] transition hover:bg-[#1b191a]/[0.06] disabled:opacity-50"
                      >
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {dbConfigured && user && (
            <Link
              href="/clientes"
              className="btn-glass flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-[#494546] sm:px-3"
              title="Clientes"
              aria-label="Clientes"
            >
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Clientes</span>
            </Link>
          )}

          <Link
            href="/configuracoes"
            className="btn-glass hidden h-9 w-9 items-center justify-center rounded-lg sm:flex"
            title="Configurações da loja"
            aria-label="Configurações da loja"
          >
            <Settings className="h-4 w-4 text-[#494546]" />
          </Link>

          {user && (
            <button
              type="button"
              onClick={handleLogout}
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-[#b83b45]/45 bg-[#f5e6e8]/45 px-3 text-xs font-medium text-[#9c2f38] transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:scale-[1.02] hover:border-[#b83b45] hover:bg-[#f5e6e8]/85 hover:shadow-[0_8px_18px_-10px_rgba(184,59,69,0.35)] active:scale-[0.98] sm:inline-flex"
              title={`Sair da conta (${user.email})`}
              aria-label="Sair da conta"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sair</span>
            </button>
          )}

          <Link
            href="/nova"
            className="btn-ink inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold sm:px-4 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>
              <span
                className={
                  isDemoAccount
                    ? "@max-[18.5rem]:hidden"
                    : "@max-[15rem]:hidden"
                }
              >
                Nova{" "}
              </span>
              OS
            </span>
          </Link>

          <div ref={mobileMenuRef} className="relative sm:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Mais opções"
              aria-expanded={mobileMenuOpen}
              className="btn-glass flex h-9 w-9 items-center justify-center rounded-lg"
            >
              <MoreVertical className="h-4 w-4 text-[#494546]" />
            </button>

            {mobileMenuOpen && (
              <div className="glass-card absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl p-1.5 shadow-xl">
                <Link
                  href="/configuracoes"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium text-[#1b191a] transition hover:bg-[#1b191a]/[0.06]"
                >
                  <Settings className="h-4 w-4 text-[#5c5758]" />
                  <span>Configurações da loja</span>
                </Link>

                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleLogout();
                    }}
                    className="mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-[#9c2f38] transition hover:bg-[#f5e6e8]/75"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div>Sair da conta</div>
                      <div className="truncate text-[10px] font-normal text-[#9c2f38]/75">
                        {user.email}
                      </div>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      </header>
      <HelpAssistant />

      <ActionFeedbackOverlay
        visible={loggingOut}
        title="Saindo da conta..."
        subtitle="Encerrando sua sessão com segurança. Até logo!"
      />

      <ActionFeedbackOverlay
        visible={Boolean(switchingNiche)}
        title="Preparando demonstração..."
        subtitle={
          switchingNiche
            ? `Montando loja e pedidos de exemplo de ${DEMO_NICHES[switchingNiche].label}...`
            : undefined
        }
      />
    </>
  );
}
