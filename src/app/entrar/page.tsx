"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { DemoLoginButton } from "@/components/DemoLoginButton";
import { ActionFeedbackOverlay } from "@/components/ActionFeedbackOverlay";
import { useOS } from "@/context/OSContext";

export default function EntrarPage() {
  const router = useRouter();
  const { refreshSession, dbConfigured } = useOS();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shopName, setShopName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);

    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { email, password, shopName, ownerName };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
        pendingApproval?: boolean;
        message?: string;
      };

      if (data.redirectTo === "/aguardando") {
        window.location.assign("/aguardando");
        return;
      }

      if (!res.ok) {
        setError(data.error || "Não foi possível continuar.");
        return;
      }

      if (data.redirectTo === "/admin") {
        window.location.assign("/admin");
        return;
      }

      if (data.pendingApproval) {
        window.location.assign("/aguardando");
        return;
      }

      await refreshSession();
      router.push("/app");
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex justify-center">
          <Link href="/" className="group">
            <BrandLogo size="md" showWordmark />
          </Link>
        </div>

        <div className="glass-card rounded-xl p-6">
          <div className="glass-panel grid grid-cols-2 rounded-lg p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition ${
                mode === "login"
                  ? "bg-[#201d1e] text-[#f4f7fc]"
                  : "text-[#5c5758] hover:text-[#1b191a]"
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition ${
                mode === "register"
                  ? "bg-[#201d1e] text-[#f4f7fc]"
                  : "text-[#5c5758] hover:text-[#1b191a]"
              }`}
            >
              Criar conta
            </button>
          </div>

          {!dbConfigured && (
            <div className="mt-4 rounded-lg bg-[#f6eedc]/80 px-3.5 py-2.5 text-xs text-[#755823]">
              Modo local ativo (Turso ainda não conectado).{" "}
              <Link href="/app" className="font-semibold underline">
                Abrir painel demo
              </Link>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#5c5758]">
                    Nome da loja / estabelecimento *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Ex: TechFix Assistência"
                    className="glass-input mt-1 w-full rounded-lg px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5c5758]">
                    Seu nome (responsável padrão)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Ex: João"
                    className="glass-input mt-1 w-full rounded-lg px-3.5 py-2.5 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-[#5c5758]">
                E-mail *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@sualoja.com"
                className="glass-input mt-1 w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#5c5758]">
                  Senha *
                </label>
                {mode === "login" && (
                  <Link
                    href="/esqueci-senha"
                    className="text-[11px] font-medium text-[#5c5758] transition hover:text-[#1b191a] hover:underline"
                  >
                    Esqueci minha senha
                  </Link>
                )}
              </div>
              <input
                type="password"
                required
                minLength={6}
                maxLength={256}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="glass-input mt-1 w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>

            {notice && (
              <p className="rounded-lg bg-[#e2f1e8]/90 px-3 py-2 text-xs font-medium text-[#285e40]">
                {notice}
              </p>
            )}

            {error && (
              <p className="rounded-lg bg-[#f5e6e8]/90 px-3 py-2 text-xs font-medium text-[#7d434a]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-ink mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              <span>
                {submitting
                  ? "Aguarde..."
                  : mode === "login"
                    ? "Entrar"
                    : "Criar conta e começar"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-4 border-t border-[#1b191a]/[0.07] pt-4">
            <DemoLoginButton
              label="Testar conta demo (1 clique)"
              variant="glass"
              showSparkle
              className="w-full py-2.5 text-xs font-medium"
            />
          </div>
        </div>

        <p className="text-center text-xs text-[#858081]">
          <Link href="/" className="hover:text-[#1b191a] hover:underline">
            Voltar para a página inicial
          </Link>
        </p>
      </div>

      <ActionFeedbackOverlay
        visible={submitting}
        title={
          mode === "login" ? "Entrando na sua loja..." : "Criando sua conta..."
        }
        subtitle="Validando seus dados e preparando seus pedidos com segurança..."
      />
    </div>
  );
}
