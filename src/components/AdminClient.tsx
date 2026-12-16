"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { formatDate, formatDateTime } from "@/lib/format";
import { DEMO_NICHE_LIST, DemoNicheKey } from "@/lib/demo-seeds";
import { useOS } from "@/context/OSContext";

interface AdminShopRow {
  id: string;
  name: string;
  ownerEmail: string;
  planStatus: string;
  paidUntil: string | null;
  renewalsCount: number;
  ordersCount: number;
  createdAt: string;
}

interface HealthSummary {
  redis: boolean;
  turso: boolean;
  r2: boolean;
}

interface AuditLogRow {
  id: string;
  action: string;
  status: string;
  ip: string | null;
  detail: string | null;
  createdAt: string;
}

interface AdminClientProps {
  initialAuthed: boolean;
  initialPendingTotp: boolean;
  googleEnabled: boolean;
  totpEnabled: boolean;
  secretFallbackEnabled: boolean;
  entryKey: string;
}

const ACTION_LABELS: Record<string, string> = {
  admin_gate_unlock: "Acesso /admin (PWA)",
  google_login: "Login Google",
  secret_login: "Login chave",
  totp_login: "2FA TOTP",
  admin_logout: "Logout global",
  backup_download: "Backup JSON",
  toggle_demo: "Toggle demo",
  delete_demo: "Excluir demo",
  shop_add_30d: "Renovação +30d",
  shop_pause: "Pausar loja",
  shop_activate: "Ativar loja",
};

export function AdminClient({
  initialAuthed,
  initialPendingTotp,
  googleEnabled,
  totpEnabled: initialTotpEnabled,
  secretFallbackEnabled,
  entryKey,
}: AdminClientProps) {
  const router = useRouter();
  const { refreshSession } = useOS();

  const [authorized, setAuthorized] = useState<boolean>(initialAuthed);
  const [pendingTotp, setPendingTotp] = useState<boolean>(initialPendingTotp);
  const [totpEnabled, setTotpEnabled] = useState<boolean>(initialTotpEnabled);

  const [secret, setSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [shops, setShops] = useState<AdminShopRow[]>([]);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [selectedDemoNiche, setSelectedDemoNiche] =
    useState<DemoNicheKey>("moveis");
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [openingDemo, setOpeningDemo] = useState(false);
  const [deletingDemo, setDeletingDemo] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Step-up 2FA modal para Backup JSON
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupTotp, setBackupTotp] = useState("");
  const [backupError, setBackupError] = useState("");
  const [downloadingBackup, setDownloadingBackup] = useState(false);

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
        totpEnabled?: boolean;
        auditLogs?: AuditLogRow[];
      };
      setShops(data.shops || []);
      setHealth(data.health || null);
      setDemoEnabled(Boolean(data.demoEnabled));
      if (typeof data.totpEnabled === "boolean") {
        setTotpEnabled(data.totpEnabled);
      }
      setAuditLogs(data.auditLogs || []);
      setAuthorized(true);
      setPendingTotp(false);
    }
  }, []);

  useEffect(() => {
    if (authorized) {
      void loadShops();
    }
  }, [authorized, loadShops]);

  async function handleGoogleLogin() {
    setAuthError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/google/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryKey }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(data.error || "Não foi possível iniciar o login Google.");
        return;
      }
      const data = (await res.json()) as { url?: string };
      if (data.url) {
        window.location.href = data.url;
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSecretLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, entryKey }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        requiresTotp?: boolean;
      };
      if (!res.ok) {
        setAuthError(data.error || "Chave inválida.");
        return;
      }
      setSecret("");
      if (data.requiresTotp) {
        setPendingTotp(true);
        return;
      }
      await loadShops();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyTotp(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(data.error || "Código inválido.");
        return;
      }
      setTotpCode("");
      setPendingTotp(false);
      await loadShops();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthorized(false);
    setPendingTotp(false);
    setShops([]);
    setAuditLogs([]);
  }

  async function handleDownloadBackup(code?: string) {
    setBackupError("");
    setDownloadingBackup(true);
    try {
      const headers: Record<string, string> = {};
      if (code) headers["x-admin-totp"] = code;
      const res = await fetch("/api/admin/backup", {
        headers,
        cache: "no-store",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setBackupError(data.error || "Falha ao baixar backup.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateTag = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `mandaos-backup-${dateTag}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupTotp("");
      setBackupModalOpen(false);
      await loadShops();
    } finally {
      setDownloadingBackup(false);
    }
  }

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

  async function handleOpenDemoDirect() {
    setOpeningDemo(true);
    try {
      if (!demoEnabled) {
        await fetch("/api/admin/shops", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "toggle_demo", enabled: true }),
        });
      }
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ niche: selectedDemoNiche, reset: true }),
      });
      if (res.ok) {
        await refreshSession();
        router.push("/app");
      }
    } finally {
      setOpeningDemo(false);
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

  // Etapa 2: Verificação TOTP (Google Authenticator / Authy)
  if (!authorized && pendingTotp) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-xs space-y-5">
          <div className="flex justify-center">
            <Link href="/" className="group">
              <BrandLogo size="md" showWordmark />
            </Link>
          </div>

          <form
            onSubmit={handleVerifyTotp}
            className="glass-card space-y-4 rounded-xl p-6"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1b191a]">
              <KeyRound className="h-4 w-4 text-[#285e40]" />
              <span>Verificação em 2 etapas</span>
            </div>
            <p className="text-xs leading-relaxed text-[#5c5758]">
              Digite o código de 6 dígitos do seu aplicativo autenticador
              (Google Authenticator / Authy).
            </p>

            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              autoFocus
              value={totpCode}
              onChange={(e) =>
                setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              className="glass-input w-full rounded-lg px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.35em]"
            />

            {authError && (
              <p className="rounded-lg bg-[#f5e6e8]/90 px-3 py-2 text-xs font-medium text-[#7d434a]">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || totpCode.length !== 6}
              className="btn-ink w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? "Confirmando..." : "Confirmar código"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Etapa 1: Login Admin (Google OAuth + fallback de chave se habilitado)
  if (!authorized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-xs space-y-5">
          <div className="flex justify-center">
            <Link href="/" className="group">
              <BrandLogo size="md" showWordmark />
            </Link>
          </div>

          <div className="glass-card space-y-4 rounded-xl p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1b191a]">
              <Lock className="h-4 w-4 text-[#5c5758]" />
              <span>Acesso restrito</span>
            </div>

            {googleEnabled && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleLogin}
                className="btn-ink flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {submitting ? "Redirecionando..." : "Entrar com Google"}
                </span>
              </button>
            )}

            {secretFallbackEnabled && (
              <form onSubmit={handleSecretLogin} className="space-y-3">
                {googleEnabled && (
                  <div className="flex items-center gap-2 text-[11px] text-[#858081]">
                    <span className="h-px flex-1 bg-[#1b191a]/10" />
                    <span>ou chave reserva</span>
                    <span className="h-px flex-1 bg-[#1b191a]/10" />
                  </div>
                )}

                <input
                  type="password"
                  required
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="Chave administrativa"
                  className="glass-input w-full rounded-lg px-3.5 py-2.5 text-sm"
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className={`${
                    googleEnabled ? "btn-glass" : "btn-ink"
                  } w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60`}
                >
                  {submitting ? "Verificando..." : "Entrar"}
                </button>
              </form>
            )}

            {authError && (
              <p className="rounded-lg bg-[#f5e6e8]/90 px-3 py-2 text-xs font-medium text-[#7d434a]">
                {authError}
              </p>
            )}
          </div>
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
            <button
              type="button"
              onClick={() => {
                if (totpEnabled) {
                  setBackupError("");
                  setBackupTotp("");
                  setBackupModalOpen(true);
                } else {
                  void handleDownloadBackup();
                }
              }}
              disabled={downloadingBackup}
              className="btn-glass inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
              title="Baixar backup completo do banco (.json)"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{downloadingBackup ? "Gerando..." : "Backup"}</span>
            </button>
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
        {/* Status discreto dos serviços e camadas ativas */}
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
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                googleEnabled
                  ? "bg-[#e2f1e8]/90 text-[#285e40]"
                  : "bg-[#f6eedc]/85 text-[#755823]"
              }`}
            >
              Google Auth: {googleEnabled ? "Ativo" : "Pendente"}
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                totpEnabled
                  ? "bg-[#e2f1e8]/90 text-[#285e40]"
                  : "bg-[#f6eedc]/85 text-[#755823]"
              }`}
            >
              2FA TOTP: {totpEnabled ? "Ativo" : "Pendente"}
            </span>
          </div>
        )}

        {/* Controle do Modo Demonstração */}
        <section className="glass-card mt-5 space-y-3 rounded-xl p-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[#1b191a]">
                  Conta Demo (Apresentações)
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                    demoEnabled
                      ? "bg-[#e2f1e8]/90 text-[#285e40]"
                      : "bg-[#f5e6e8]/85 text-[#7d434a]"
                  }`}
                >
                  {demoEnabled ? "Liberada" : "Bloqueada"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#5c5758]">
                {demoEnabled
                  ? "Botão de demo visível no site para apresentações."
                  : "Bloqueada para o público. Escolha um ramo abaixo para criar/abrir ou clique em Liberar."}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={togglingDemo || deletingDemo || openingDemo}
                onClick={handleToggleDemo}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-50 ${
                  demoEnabled
                    ? "border border-[#b83b45]/45 bg-[#f5e6e8]/55 text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8]"
                    : "btn-glass"
                }`}
              >
                {togglingDemo
                  ? "Atualizando..."
                  : demoEnabled
                    ? "Bloquear demo"
                    : "Liberar no site"}
              </button>

              {shops.some((s) => s.ownerEmail === "demo@mandaos.com.br") && (
                <button
                  type="button"
                  disabled={deletingDemo || togglingDemo || openingDemo}
                  onClick={handleDeleteDemo}
                  title="Remove apenas a conta demo e os pedidos de teste"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#b83b45]/45 bg-[#f5e6e8]/45 px-3 py-2 text-xs font-medium text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{deletingDemo ? "Deletando..." : "Deletar demo"}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#1b191a]/[0.06] pt-3">
            <select
              value={selectedDemoNiche}
              onChange={(e) =>
                setSelectedDemoNiche(e.target.value as DemoNicheKey)
              }
              aria-label="Ramo da conta demo"
              className="glass-input flex-1 min-w-[180px] rounded-lg px-3 py-2 text-xs"
            >
              {DEMO_NICHE_LIST.map((niche) => (
                <option key={niche.key} value={niche.key}>
                  Ramo: {niche.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={openingDemo || deletingDemo || togglingDemo}
              onClick={handleOpenDemoDirect}
              className="btn-ink inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {openingDemo ? "Criando demo..." : "Criar / Abrir demo"}
              </span>
            </button>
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
                    ? "Vencida (aviso)"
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
                      {!isDemo && (
                        <>
                          {" "}
                          ·{" "}
                          <strong className="font-medium text-[#1b191a]">
                            {shop.renewalsCount}{" "}
                            {shop.renewalsCount === 1
                              ? "renovação"
                              : "renovações"}
                          </strong>
                        </>
                      )}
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

        {/* Log de Auditoria de Segurança (somente leitura) */}
        <section className="glass-card mt-8 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#5c5758]" />
              <h2 className="text-sm font-semibold text-[#1b191a]">
                Auditoria de acessos e ações
              </h2>
            </div>
            <span className="text-[11px] text-[#858081]">
              Últimos {auditLogs.length} eventos
            </span>
          </div>

          {auditLogs.length === 0 ? (
            <p className="mt-3 text-xs text-[#858081]">
              Nenhum evento registrado ainda.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-[#1b191a]/[0.06]">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col justify-between gap-1 py-2 text-xs sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        log.status === "ok"
                          ? "bg-[#e2f1e8]/90 text-[#285e40]"
                          : "bg-[#f5e6e8]/85 text-[#7d434a]"
                      }`}
                    >
                      {log.status === "ok" ? "OK" : "NEGADO"}
                    </span>
                    <span className="font-medium text-[#1b191a]">
                      {ACTION_LABELS[log.action] || log.action}
                    </span>
                    {log.detail && (
                      <span className="truncate text-[#5c5758]">
                        — {log.detail}
                      </span>
                    )}
                  </div>
                  <div className="shrink-0 font-mono text-[10px] text-[#858081]">
                    {log.ip || "—"} · {formatDateTime(log.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Modal Step-up 2FA para baixar Backup JSON */}
      {backupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1b191a]/35 px-4 backdrop-blur-sm">
          <div className="glass-card w-full max-w-xs space-y-4 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1b191a]">
                <KeyRound className="h-4 w-4 text-[#285e40]" />
                <span>Confirmar Backup</span>
              </div>
              <button
                type="button"
                onClick={() => setBackupModalOpen(false)}
                className="rounded-md p-1 text-[#5c5758] hover:bg-[#1b191a]/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[#5c5758]">
              Informe um código de 6 dígitos do seu autenticador para liberar o
              download do backup.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleDownloadBackup(backupTotp);
              }}
              className="space-y-3"
            >
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                autoFocus
                value={backupTotp}
                onChange={(e) =>
                  setBackupTotp(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="000000"
                className="glass-input w-full rounded-lg px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.35em]"
              />

              {backupError && (
                <p className="rounded-lg bg-[#f5e6e8]/90 px-3 py-2 text-xs font-medium text-[#7d434a]">
                  {backupError}
                </p>
              )}

              <button
                type="submit"
                disabled={downloadingBackup || backupTotp.length !== 6}
                className="btn-ink w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                {downloadingBackup ? "Baixando..." : "Baixar Backup JSON"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
