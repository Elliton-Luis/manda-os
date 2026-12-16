"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Download,
  Lock,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { formatDate } from "@/lib/format";

interface AdminShopRow {
  id: string;
  name: string;
  ownerEmail: string;
  planStatus: string;
  paidUntil: string | null;
  ordersCount: number;
  createdAt: string;
}

interface HealthSummary {
  redis: boolean;
  turso: boolean;
  r2: boolean;
}

export default function AdminPage() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [secret, setSecret] = useState("");
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [shops, setShops] = useState<AdminShopRow[]>([]);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [deletingDemo, setDeletingDemo] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadShops = useCallback(async () => {
    const res = await fetch("/api/admin/shops", { cache: "no-store" });
    if (res.status === 401) {
      setAuthorized(false);
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as {
        shops: AdminShopRow[];
        health: HealthSummary;
        demoEnabled?: boolean;
      };
      setShops(data.shops || []);
      setHealth(data.health || null);
      setDemoEnabled(Boolean(data.demoEnabled));
      setAuthorized(true);
    }
  }, []);

  async function handleToggleDemo() {
    setTogglingDemo(true);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_demo", enabled: !demoEnabled }),
      });
      if (res.ok) {
        await loadShops();
      }
    } finally {
      setTogglingDemo(false);
    }
  }

  async function handleDeleteDemo() {
    if (
      !window.confirm(
        "Deletar a conta demo e todos os pedidos de teste dela? (Nenhuma loja real será afetada. Você poderá recriar a demo quando liberar novamente.)"
      )
    ) {
      return;
    }
    setDeletingDemo(true);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_demo" }),
      });
      if (res.ok) {
        await loadShops();
      }
    } finally {
      setDeletingDemo(false);
    }
  }

  useEffect(() => {
    void loadShops();
  }, [loadShops]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(data.error || "Chave inválida.");
        return;
      }
      setSecret("");
      await loadShops();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthorized(false);
    setShops([]);
  }

  async function handleShopAction(
    shopId: string,
    action: "add_30d" | "pause" | "activate"
  ) {
    setBusyId(shopId);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId, action }),
      });
      if (res.ok) {
        await loadShops();
      }
    } finally {
      setBusyId(null);
    }
  }

  if (authorized === null) {
    return (
      <div className="min-h-screen px-4 py-16 text-center text-sm text-[#5c5758]">
        Carregando...
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-xs space-y-5">
          <div className="flex justify-center">
            <Link href="/" className="group">
              <BrandLogo size="md" showWordmark />
            </Link>
          </div>

          <form
            onSubmit={handleLogin}
            className="glass-card space-y-4 rounded-xl p-6"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1b191a]">
              <Lock className="h-4 w-4 text-[#5c5758]" />
              <span>Acesso restrito</span>
            </div>

            <input
              type="password"
              required
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Chave administrativa"
              className="glass-input w-full rounded-lg px-3.5 py-2.5 text-sm"
            />

            {authError && (
              <p className="rounded-lg bg-[#f5e6e8]/90 px-3 py-2 text-xs font-medium text-[#7d434a]">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-ink w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? "Verificando..." : "Entrar"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-16">
      <header className="px-4 pt-4 sm:px-6">
        <div className="glass-panel mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" showWordmark />
            <span className="rounded-md bg-[#1b191a]/[0.07] px-2 py-0.5 text-[11px] font-semibold text-[#454142]">
              Admin
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <a
              href="/api/admin/backup"
              className="btn-glass inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
              title="Baixar backup completo do banco (.json)"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Backup</span>
            </a>
            <button
              type="button"
              onClick={() => void loadShops()}
              className="btn-glass flex h-8 w-8 items-center justify-center rounded-lg"
              title="Atualizar"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#b83b45]/45 bg-[#f5e6e8]/45 px-3 text-xs font-medium text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8]/85"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
        {/* Status discreto dos serviços */}
        {health && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                health.turso
                  ? "bg-[#e2f1e8]/90 text-[#285e40]"
                  : "bg-[#f5e6e8]/85 text-[#7d434a]"
              }`}
            >
              Turso: {health.turso ? "OK" : "Off"}
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                health.redis
                  ? "bg-[#e2f1e8]/90 text-[#285e40]"
                  : "bg-[#f5e6e8]/85 text-[#7d434a]"
              }`}
            >
              Redis: {health.redis ? "OK" : "Off"}
            </span>
            <span className="rounded-md bg-[#1b191a]/[0.05] px-2 py-0.5 font-medium text-[#5c5758]">
              R2: {health.r2 ? "Ativo" : "Inline (Turso)"}
            </span>
          </div>
        )}

        {/* Controle do Modo Demonstração */}
        <section className="glass-card mt-5 flex flex-col justify-between gap-3 rounded-xl p-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#1b191a]">
                Acesso à Conta Demo
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  demoEnabled
                    ? "bg-[#e2f1e8]/90 text-[#285e40]"
                    : "bg-[#f5e6e8]/85 text-[#7d434a]"
                }`}
              >
                {demoEnabled ? "Liberado" : "Bloqueado"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#5c5758]">
              {demoEnabled
                ? "Botão de demo visível no site para apresentações."
                : "Bloqueado para evitar uso gratuito contínuo. Libere só ao apresentar."}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={togglingDemo || deletingDemo}
              onClick={handleToggleDemo}
              className={`rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
                demoEnabled
                  ? "border border-[#b83b45]/45 bg-[#f5e6e8]/55 text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8]"
                  : "btn-ink"
              }`}
            >
              {togglingDemo
                ? "Atualizando..."
                : demoEnabled
                  ? "Bloquear demo"
                  : "Liberar demo"}
            </button>

            {shops.some((s) => s.ownerEmail === "demo@mandaos.com.br") && (
              <button
                type="button"
                disabled={deletingDemo || togglingDemo}
                onClick={handleDeleteDemo}
                title="Remove apenas a conta demo e os pedidos de teste"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#b83b45]/45 bg-[#f5e6e8]/45 px-3 py-2 text-xs font-medium text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deletingDemo ? "Deletando..." : "Deletar demo"}</span>
              </button>
            )}
          </div>
        </section>

        <h1 className="mt-6 text-xl font-semibold tracking-tight text-[#1b191a]">
          Lojas cadastradas ({shops.length})
        </h1>

        <section className="mt-4 space-y-2.5">
          {shops.length === 0 ? (
            <div className="glass-card rounded-xl p-8 text-center text-xs text-[#5c5758]">
              Nenhuma loja cadastrada ainda.
            </div>
          ) : (
            shops.map((shop) => {
              const isDemo = shop.ownerEmail === "demo@mandaos.com.br";
              const isExpired =
                !isDemo &&
                shop.paidUntil !== null &&
                new Date(shop.paidUntil).getTime() < Date.now();
              const isPaused = shop.planStatus === "paused";
              const isBusy = busyId === shop.id;

              const statusBadge = isDemo
                ? "bg-[#f6eedc]/85 text-[#755823]"
                : isPaused
                  ? "bg-[#f5e6e8]/85 text-[#7d434a]"
                  : isExpired
                    ? "bg-[#f5e6e8]/85 text-[#7d434a]"
                    : shop.planStatus === "active"
                      ? "bg-[#e2f1e8]/90 text-[#285e40]"
                      : "bg-[#e3eef8]/85 text-[#2d5678]";

              const statusLabel = isDemo
                ? "Demo"
                : isPaused
                  ? "Pausada"
                  : isExpired
                    ? "Vencida"
                    : shop.planStatus === "active"
                      ? "Ativa"
                      : "Trial";

              return (
                <div
                  key={shop.id}
                  className="glass-card flex flex-col justify-between gap-3 rounded-xl p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[#1b191a]">
                        {shop.name}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${statusBadge}`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#5c5758]">
                      {shop.ownerEmail} · {shop.ordersCount} OS
                      {shop.paidUntil && !isDemo
                        ? ` · Vence ${formatDate(shop.paidUntil)}`
                        : ""}
                    </p>
                  </div>

                  {!isDemo && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleShopAction(shop.id, "add_30d")}
                        className="btn-ink inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>+30d PIX</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleShopAction(
                            shop.id,
                            isPaused ? "activate" : "pause"
                          )
                        }
                        className="btn-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
                      >
                        {isPaused ? (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            <span>Ativar</span>
                          </>
                        ) : (
                          <>
                            <Pause className="h-3.5 w-3.5" />
                            <span>Pausar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
