"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import { useOS } from "@/context/OSContext";
import { DEMO_NICHES, DEMO_NICHE_LIST, DemoNicheKey } from "@/lib/demo-seeds";
import { ActionFeedbackOverlay } from "@/components/ActionFeedbackOverlay";

interface DemoLoginButtonProps {
  label?: string;
  variant?: "ink" | "glass";
  className?: string;
  showSparkle?: boolean;
}

export function DemoLoginButton({
  label = "Testar conta demo",
  variant = "ink",
  className = "",
  showSparkle = false,
}: DemoLoginButtonProps) {
  const router = useRouter();
  const { refreshSession, loadLocalDemoNiche, demoEnabled, hydrated } = useOS();
  const [open, setOpen] = useState(false);
  const [loadingNiche, setLoadingNiche] = useState<DemoNicheKey | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  async function handleSelectNiche(niche: DemoNicheKey) {
    setLoadingNiche(niche);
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
        setOpen(false);
        router.push("/app");
      }
    } finally {
      setLoadingNiche(null);
    }
  }

  if (!hydrated || !demoEnabled) {
    return null;
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={Boolean(loadingNiche)}
        className={`${
          variant === "ink" ? "btn-ink" : "btn-glass"
        } inline-flex items-center justify-center gap-2 rounded-lg font-semibold disabled:opacity-60 ${className}`}
      >
        {showSparkle && <Sparkles className="h-3.5 w-3.5" />}
        <span>{loadingNiche ? "Preparando demo..." : label}</span>
        {showSparkle ? (
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        ) : (
          <ArrowRight className="h-4 w-4" />
        )}
      </button>

      {open && (
        <div className="glass-card absolute left-1/2 z-40 mt-2 w-60 -translate-x-1/2 rounded-xl p-2 text-left shadow-xl">
          <p className="px-2.5 py-1.5 text-[11px] font-medium text-[#858081]">
            Escolha o ramo para testar:
          </p>
          <div className="space-y-0.5">
            {DEMO_NICHE_LIST.map((item) => (
              <button
                key={item.key}
                type="button"
                disabled={Boolean(loadingNiche)}
                onClick={() => handleSelectNiche(item.key)}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-[#1b191a] transition hover:bg-[#1b191a]/[0.06] disabled:opacity-50"
              >
                <span>{item.label}</span>
                {loadingNiche === item.key && (
                  <span className="text-[10px] text-[#858081]">...</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <ActionFeedbackOverlay
        visible={Boolean(loadingNiche)}
        title="Preparando demonstração..."
        subtitle={
          loadingNiche
            ? `Montando loja e pedidos de exemplo de ${DEMO_NICHES[loadingNiche].label}...`
            : undefined
        }
      />
    </div>
  );
}
