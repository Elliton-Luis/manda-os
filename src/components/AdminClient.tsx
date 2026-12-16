"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  Check,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  MonitorSmartphone,
  Pause,
  Play,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ActionFeedbackOverlay } from "@/components/ActionFeedbackOverlay";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { DEMO_NICHE_LIST, DemoNicheKey } from "@/lib/demo-seeds";
import { useOS } from "@/context/OSContext";

interface AdminShopRow {
  id: string;
  userId: string;
  name: string;
  ownerEmail: string;
  approvalStatus: string;
  planStatus: string;
  paidUntil: string | null;
  renewalsCount: number;
  ordersCount: number;
  createdAt: string;
}

interface AdminSessionRow {
  sessionKey: string;
  userId: string;
  userEmail: string;
  shopName: string;
  ip: string | null;
  userAgent: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  expiresAt: string;
}

interface HealthSummary {
  redis: boolean;
  turso: boolean;
  r2: boolean;
}

interface RevenueSummary {
  monthlyPrice: number;
  totalMonthsSold: number;
  presumedTotal: number;
  activeShopsCount: number;
  estimatedMrr: number;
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

type AdminTab = "usuarios" | "sessoes" | "liberacoes";

const ACTION_LABELS: Record<string, string> = {
  admin_gate_unlock: "Acesso /admin (PWA)",
  google_login: "Login Google",
  secret_login: "Login chave",
  totp_login: "2FA TOTP",
  admin_logout: "Logout global",
  backup_download: "Backup JSON",
  toggle_demo: "Toggle demo",
  delete_demo: "Excluir demo",
  toggle_registration: "Toggle cadastros",
  approve_user: "Aprovar conta",
  reject_user: "Recusar conta",
  revoke_session: "Encerrar sessão",
  revoke_user_sessions: "Encerrar sessões",
  set_monthly_price: "Valor mensalidade",
  shop_add_30d: "Renovação +30d",
  shop_pause: "Pausar loja",
  shop_activate: "Ativar loja",
};

function summarizeDevice(ua: string | null): string {
  if (!ua) return "Dispositivo desconhecido";
  const lower = ua.toLowerCase();
  const os = lower.includes("iphone") || lower.includes("ipad")
    ? "iOS"
    : lower.includes("android")
      ? "Android"
      : lower.includes("windows")
        ? "Windows"
        : lower.includes("mac os")
          ? "macOS"
          : lower.includes("linux")
            ? "Linux"
            : "Web";
  const browser = lower.includes("edg/")
    ? "Edge"
    : lower.includes("chrome/")
      ? "Chrome"
      : lower.includes("safari/") && !lower.includes("chrome/")
        ? "Safari"
        : lower.includes("firefox/")
          ? "Firefox"
          : "Navegador";
  return `${os} · ${browser}`;
}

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
  const [activeTab, setActiveTab] = useState<AdminTab>("usuarios");

  const [secret, setSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [shops, setShops] = useState<AdminShopRow[]>([]);
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [revenue, setRevenue] = useState<RevenueSummary | null>(null);
  const [showRevenue, setShowRevenue] = useState(false);
  const [editingPrice, setEditingPrice] = useState(false);
  const [priceInput, setPriceInput] = useState("49");
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [selectedDemoNiche, setSelectedDemoNiche] =
    useState<DemoNicheKey>("moveis");
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [togglingRegistration, setTogglingRegistration] = useState(false);
  const [openingDemo, setOpeningDemo] = useState(false);
  const [deletingDemo, setDeletingDemo] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [overlayState, setOverlayState] = useState<{
    title: string;
    subtitle: string;
  } | null>(null);

  // Step-up 2FA modal para Backup JSON
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupTotp, setBackupTotp] = useState("");
  const [backupError, setBackupError] = useState("");
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  const loadAdminData = useCallback(async () => {
    const res = await fetch("/api/admin/shops", { cache: "no-store" });
    if (res.status === 401) {
      setAuthorized(false);
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as {
        shops: AdminShopRow[];
        sessions?: AdminSessionRow[];
        health: HealthSummary;
        revenue?: RevenueSummary;
        demoEnabled?: boolean;
        registrationEnabled?: boolean;
        totpEnabled?: boolean;
        auditLogs?: AuditLogRow[];
      };
      setShops(data.shops || []);
      setSessions(data.sessions || []);
      setHealth(data.health || null);
      if (data.revenue) {
        setRevenue(data.revenue);
        setPriceInput(String(data.revenue.monthlyPrice));
      }
      setDemoEnabled(Boolean(data.demoEnabled));
      setRegistrationEnabled(Boolean(data.registrationEnabled));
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
      void loadAdminData();
    }
  }, [authorized, loadAdminData]);

  async function handleGoogleLogin() {
    setAuthError("");
    setSubmitting(true);
    setOverlayState({
      title: "Conectando ao Google...",
      subtitle: "Preparando autenticação segura com PKCE...",
    });
    try {
      const res = await fetch("/api/admin/google/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryKey }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(data.error || "Não foi possível iniciar o login Google.");
        setOverlayState(null);
        return;
      }
      const data = (await res.json()) as { url?: string };
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setOverlayState(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSecretLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    setOverlayState({
      title: "Verificando credenciais...",
      subtitle: "Validando chave administrativa no servidor...",
    });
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
      await loadAdminData();
    } finally {
      setSubmitting(false);
      setOverlayState(null);
    }
  }

  async function handleVerifyTotp(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    setOverlayState({
      title: "Validando código 2FA...",
      subtitle: "Confirmando código de 6 dígitos e criando sessão segura...",
    });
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
      await loadAdminData();
    } finally {
      setSubmitting(false);
      setOverlayState(null);
    }
  }

  async function handleLogout() {
    setOverlayState({
      title: "Encerrando sessão administrativa...",
      subtitle: "Revogando cookies e acessos ativos no servidor...",
    });
    try {
      await fetch("/api/admin/auth", { method: "DELETE" });
      setAuthorized(false);
      setPendingTotp(false);
      setShops([]);
      setSessions([]);
      setAuditLogs([]);
      window.location.assign("/");
    } catch {
      setOverlayState(null);
    }
  }

  async function handleDownloadBackup(code?: string) {
    setBackupError("");
    setDownloadingBackup(true);
    setOverlayState({
      title: "Gerando Backup JSON...",
      subtitle: "Exportando usuários, lojas, pedidos e fotos com segurança...",
    });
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
      await loadAdminData();
    } finally {
      setDownloadingBackup(false);
      setOverlayState(null);
    }
  }

  async function handleSaveMonthlyPrice(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(priceInput.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setOverlayState({
      title: "Atualizando valor da mensalidade...",
      subtitle: "Recalculando lucro presumido no servidor...",
    });
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_monthly_price", monthlyPrice: parsed }),
      });
      if (res.ok) {
        setEditingPrice(false);
        await loadAdminData();
      }
    } finally {
      setOverlayState(null);
    }
  }

  async function handleToggleRegistration() {
    setTogglingRegistration(true);
    setOverlayState({
      title: registrationEnabled
        ? "Fechando criação de contas..."
        : "Liberando criação de contas...",
      subtitle: "Atualizando permissão global no banco de dados...",
    });
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_registration",
          enabled: !registrationEnabled,
        }),
      });
      if (res.ok) {
        await loadAdminData();
      }
    } finally {
      setTogglingRegistration(false);
      setOverlayState(null);
    }
  }

  async function handleToggleDemo() {
    setTogglingDemo(true);
    setOverlayState({
      title: demoEnabled ? "Bloqueando conta demo..." : "Liberando conta demo...",
      subtitle: demoEnabled
        ? "Ocultando acesso demo e encerrando sessões de teste..."
        : "Ativando botão de demonstração no site...",
    });
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_demo", enabled: !demoEnabled }),
      });
      if (res.ok) {
        await loadAdminData();
      }
    } finally {
      setTogglingDemo(false);
      setOverlayState(null);
    }
  }

  async function handleOpenDemoDirect() {
    setOpeningDemo(true);
    setOverlayState({
      title: "Preparando conta demo...",
      subtitle: "Criando ordens de exemplo do ramo selecionado...",
    });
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
        return;
      }
      setOverlayState(null);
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
    setOverlayState({
      title: "Excluindo conta demo...",
      subtitle: "Removendo pedidos de teste do banco e do cache público...",
    });
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_demo" }),
      });
      if (res.ok) {
        await loadAdminData();
      }
    } finally {
      setDeletingDemo(false);
      setOverlayState(null);
    }
  }

  async function handleShopAction(
    shopId: string,
    action: "add_30d" | "pause" | "activate"
  ) {
    setBusyId(shopId);
    const titles = {
      add_30d: "Registrando renovação (+30 dias)...",
      pause: "Pausando acesso da loja...",
      activate: "Reativando acesso da loja...",
    };
    setOverlayState({
      title: titles[action],
      subtitle: "Atualizando assinatura no banco de dados...",
    });
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId, action }),
      });
      if (res.ok) {
        await loadAdminData();
      }
    } finally {
      setBusyId(null);
      setOverlayState(null);
    }
  }

  async function handleApprovalAction(
    userId: string,
    action: "approve_user" | "reject_user"
  ) {
    setBusyId(userId);
    setOverlayState({
      title:
        action === "approve_user"
          ? "Aprovando cadastro..."
          : "Recusando cadastro...",
      subtitle: "Atualizando status da conta no servidor...",
    });
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action }),
      });
      if (res.ok) {
        await loadAdminData();
      }
    } finally {
      setBusyId(null);
      setOverlayState(null);
    }
  }

  async function handleRevokeSession(sessionKey: string) {
    setBusyId(sessionKey);
    setOverlayState({
      title: "Encerrando sessão do dispositivo...",
      subtitle: "Revogando refresh token imediatamente no banco...",
    });
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_session", sessionKey }),
      });
      if (res.ok) {
        await loadAdminData();
      }
    } finally {
      setBusyId(null);
      setOverlayState(null);
    }
  }

  // Etapa 2: Verificação TOTP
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

        <ActionFeedbackOverlay
          visible={Boolean(overlayState)}
          title={overlayState?.title || ""}
          subtitle={overlayState?.subtitle || ""}
        />
      </div>
    );
  }

  // Etapa 1: Login Admin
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

        <ActionFeedbackOverlay
          visible={Boolean(overlayState)}
          title={overlayState?.title || ""}
          subtitle={overlayState?.subtitle || ""}
        />
      </div>
    );
  }

  const pendingAccounts = shops.filter(
    (s) =>
      s.ownerEmail !== "demo@mandaos.com.br" && s.approvalStatus === "pending"
  );
  const managedShops = shops.filter((s) => s.approvalStatus !== "pending");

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
              onClick={() => void loadAdminData()}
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

      <main className="mx-auto max-w-3xl px-4 pt-5 sm:px-6">
        {/* Status discreto dos serviços e camadas */}
        {health && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                health.turso
                  ? "bg-[#e2f1e8]/90 text-[#285e40]"
                  : "bg-[#f5e6e8]/85 text-[#7d434a]"
              }`}
            >
              Banco: {health.turso ? "OK" : "Aguardando conexão"}
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                health.redis
                  ? "bg-[#e2f1e8]/90 text-[#285e40]"
                  : "bg-[#f5e6e8]/85 text-[#7d434a]"
              }`}
            >
              Cache: {health.redis ? "OK" : "Off"}
            </span>
            <span className="rounded-md bg-[#1b191a]/[0.05] px-2 py-0.5 font-medium text-[#5c5758]">
              Mídia: {health.r2 ? "Bucket" : "Inline"}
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

        {/* Navegação em 3 abas */}
        <nav
          aria-label="Seções do painel administrativo"
          className="glass-panel mt-4 grid grid-cols-3 gap-1 rounded-xl p-1"
        >
          <button
            type="button"
            onClick={() => setActiveTab("usuarios")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition duration-400 ${
              activeTab === "usuarios"
                ? "bg-[#201d1e] text-[#f4f7fc]"
                : "text-[#5c5758] hover:text-[#1b191a]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Usuários ({managedShops.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sessoes")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition duration-400 ${
              activeTab === "sessoes"
                ? "bg-[#201d1e] text-[#f4f7fc]"
                : "text-[#5c5758] hover:text-[#1b191a]"
            }`}
          >
            <MonitorSmartphone className="h-3.5 w-3.5" />
            <span>Sessões ({sessions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("liberacoes")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition duration-400 ${
              activeTab === "liberacoes"
                ? "bg-[#201d1e] text-[#f4f7fc]"
                : "text-[#5c5758] hover:text-[#1b191a]"
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>Liberações</span>
            {pendingAccounts.length > 0 && (
              <span className="rounded-full bg-[#b83b45] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#f4f7fc]">
                {pendingAccounts.length}
              </span>
            )}
          </button>
        </nav>

        {/* ABA 1: USUÁRIOS */}
        {activeTab === "usuarios" && (
          <div className="mt-5 space-y-4">
            {/* Card de Lucro Presumido (mascarado por padrão) */}
            {revenue && (
              <section className="glass-card rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e2f1e8]/90 text-[#285e40]">
                      <TrendingUp className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#1b191a]">
                        Lucro presumido
                      </h2>
                      <p className="text-[11px] text-[#5c5758]">
                        {revenue.totalMonthsSold}{" "}
                        {revenue.totalMonthsSold === 1
                          ? "mês renovado"
                          : "meses renovados"}{" "}
                        × {formatCurrency(revenue.monthlyPrice)}/mês
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingPrice((v) => !v)}
                      className="btn-glass rounded-lg px-2.5 py-1 text-[11px] font-medium"
                    >
                      {editingPrice ? "Cancelar" : "Valor/mês"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRevenue((v) => !v)}
                      aria-label={
                        showRevenue ? "Ocultar valores" : "Mostrar valores"
                      }
                      title={showRevenue ? "Ocultar valores" : "Mostrar valores"}
                      className="btn-glass flex h-7 w-7 items-center justify-center rounded-lg"
                    >
                      {showRevenue ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg bg-[#f6f9fe]/85 px-3.5 py-2.5 ring-1 ring-[#1b191a]/[0.06]">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-[#858081]">
                      Acumulado (tempo × valor)
                    </p>
                    <p className="mt-0.5 text-lg font-semibold tracking-tight text-[#1b191a]">
                      {showRevenue
                        ? formatCurrency(revenue.presumedTotal)
                        : "R$ •••••"}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#f6f9fe]/85 px-3.5 py-2.5 ring-1 ring-[#1b191a]/[0.06]">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-[#858081]">
                      Mensal ativo ({revenue.activeShopsCount}{" "}
                      {revenue.activeShopsCount === 1 ? "loja" : "lojas"})
                    </p>
                    <p className="mt-0.5 text-lg font-semibold tracking-tight text-[#285e40]">
                      {showRevenue
                        ? formatCurrency(revenue.estimatedMrr)
                        : "R$ •••••"}
                    </p>
                  </div>
                </div>

                {editingPrice && (
                  <form
                    onSubmit={handleSaveMonthlyPrice}
                    className="mt-3 flex items-center gap-2 border-t border-[#1b191a]/[0.06] pt-3"
                  >
                    <label className="text-xs text-[#5c5758]">
                      Mensalidade base (R$):
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100000"
                      required
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      className="glass-input w-28 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="btn-ink rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Salvar
                    </button>
                  </form>
                )}
              </section>
            )}

            <section className="space-y-2.5">
            {managedShops.length === 0 ? (
              <div className="glass-card rounded-xl p-8 text-center text-xs text-[#5c5758]">
                Nenhuma loja aprovada cadastrada ainda.
              </div>
            ) : (
              managedShops.map((shop) => {
                const isDemo = shop.ownerEmail === "demo@mandaos.com.br";
                const isRejected = shop.approvalStatus === "rejected";
                const isExpired =
                  !isDemo &&
                  shop.paidUntil !== null &&
                  new Date(shop.paidUntil).getTime() < Date.now();
                const isPaused = shop.planStatus === "paused";
                const isBusy = busyId === shop.id || busyId === shop.userId;

                const statusBadge = isDemo
                  ? "bg-[#f6eedc]/85 text-[#755823]"
                  : isRejected
                    ? "bg-[#f5e6e8]/85 text-[#7d434a]"
                    : isPaused
                      ? "bg-[#f5e6e8]/85 text-[#7d434a]"
                      : isExpired
                        ? "bg-[#f5e6e8]/85 text-[#7d434a]"
                        : shop.planStatus === "active"
                          ? "bg-[#e2f1e8]/90 text-[#285e40]"
                          : "bg-[#e3eef8]/85 text-[#2d5678]";

                const statusLabel = isDemo
                  ? "Demo"
                  : isRejected
                    ? "Recusada"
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
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {revenue && shop.renewalsCount > 0 && showRevenue && (
                          <span className="rounded-md bg-[#e2f1e8]/80 px-2 py-1 text-[11px] font-semibold text-[#285e40]">
                            {formatCurrency(
                              shop.renewalsCount * revenue.monthlyPrice
                            )}
                          </span>
                        )}
                        {isRejected ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleApprovalAction(shop.userId, "approve_user")
                            }
                            className="btn-ink inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Aprovar conta</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleShopAction(shop.id, "add_30d")
                              }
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
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
          </div>
        )}

        {/* ABA 2: SESSÕES + AUDITORIA */}
        {activeTab === "sessoes" && (
          <div className="mt-5 space-y-5">
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#1b191a]">
                  Sessões ativas (Access 15m + Refresh rotativo 90d)
                </h2>
                <span className="text-[11px] text-[#858081]">
                  {sessions.length} ativas
                </span>
              </div>

              {sessions.length === 0 ? (
                <div className="glass-card rounded-xl p-8 text-center text-xs text-[#5c5758]">
                  Nenhuma sessão ativa no momento.
                </div>
              ) : (
                sessions.map((s) => {
                  const isBusy = busyId === s.sessionKey;
                  return (
                    <div
                      key={s.sessionKey}
                      className="glass-card flex flex-col justify-between gap-3 rounded-xl p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#1b191a]">
                            {s.shopName}
                          </span>
                          <span className="rounded-md bg-[#e3eef8]/85 px-2 py-0.5 text-[10px] font-medium text-[#2d5678]">
                            {summarizeDevice(s.userAgent)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#5c5758]">
                          {s.userEmail} · IP {s.ip || "—"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#858081]">
                          Último refresh:{" "}
                          {formatDateTime(s.lastUsedAt || s.createdAt)} · Expira{" "}
                          {formatDate(s.expiresAt)}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRevokeSession(s.sessionKey)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#b83b45]/45 bg-[#f5e6e8]/45 px-3 py-1.5 text-xs font-medium text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8] disabled:opacity-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>{isBusy ? "Encerrando..." : "Encerrar"}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </section>

            {/* Log de Auditoria de Segurança (somente leitura) */}
            <section className="glass-card rounded-xl p-4">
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
          </div>
        )}

        {/* ABA 3: LIBERAÇÕES (Criação de contas, Aprovações pendentes e Demo) */}
        {activeTab === "liberacoes" && (
          <div className="mt-5 space-y-4">
            {/* Controle de abertura de cadastros */}
            <section className="glass-card rounded-xl p-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#1b191a]">
                      Criação de novas contas
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                        registrationEnabled
                          ? "bg-[#e2f1e8]/90 text-[#285e40]"
                          : "bg-[#f5e6e8]/85 text-[#7d434a]"
                      }`}
                    >
                      {registrationEnabled ? "Liberada" : "Fechada"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#5c5758]">
                    {registrationEnabled
                      ? "Novos lojistas podem preencher o cadastro em /entrar, mas só entram depois que você aprovar abaixo."
                      : "Ninguém consegue criar conta nova no site até você clicar em Liberar."}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={togglingRegistration}
                  onClick={handleToggleRegistration}
                  className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
                    registrationEnabled
                      ? "border border-[#b83b45]/45 bg-[#f5e6e8]/55 text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8]"
                      : "btn-ink"
                  }`}
                >
                  {togglingRegistration
                    ? "Atualizando..."
                    : registrationEnabled
                      ? "Fechar cadastros"
                      : "Liberar cadastros"}
                </button>
              </div>
            </section>

            {/* Fila de contas aguardando aprovação */}
            <section className="glass-card rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#1b191a]">
                  Contas aguardando aprovação ({pendingAccounts.length})
                </h2>
              </div>

              {pendingAccounts.length === 0 ? (
                <p className="mt-2.5 text-xs text-[#858081]">
                  Nenhum cadastro pendente no momento.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {pendingAccounts.map((acc) => {
                    const isBusy = busyId === acc.userId;
                    return (
                      <div
                        key={acc.id}
                        className="flex flex-col justify-between gap-3 rounded-lg bg-[#f6f9fe]/80 p-3.5 ring-1 ring-[#1b191a]/[0.06] sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-[#1b191a]">
                              {acc.name}
                            </span>
                            <span className="rounded-md bg-[#f6eedc]/85 px-2 py-0.5 text-[10px] font-semibold text-[#755823]">
                              Pendente
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[#5c5758]">
                            {acc.ownerEmail} · Solicitado em{" "}
                            {formatDateTime(acc.createdAt)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleApprovalAction(acc.userId, "approve_user")
                            }
                            className="btn-ink inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Aceitar</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleApprovalAction(acc.userId, "reject_user")
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[#b83b45]/45 bg-[#f5e6e8]/45 px-3 py-1.5 text-xs font-medium text-[#9c2f38] transition duration-400 hover:border-[#b83b45] hover:bg-[#f5e6e8] disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Recusar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Controle do Modo Demonstração */}
            <section className="glass-card space-y-3 rounded-xl p-4">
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
                      <span>
                        {deletingDemo ? "Deletando..." : "Deletar demo"}
                      </span>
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
          </div>
        )}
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
      <ActionFeedbackOverlay
        visible={Boolean(overlayState)}
        title={overlayState?.title || ""}
        subtitle={overlayState?.subtitle || ""}
      />
    </div>
  );
}
