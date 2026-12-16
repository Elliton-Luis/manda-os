"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { useOS } from "@/context/OSContext";

function RedefinirSenhaContent() {
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();
  const { refreshSession } = useOS();

  const [newPassword, setNewPassword] = useState("");
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function consumeToken(withNewPassword?: string) {
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/magic-consume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          ...(withNewPassword ? { newPassword: withNewPassword } : {}),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Link inválido ou expirado.");
        return;
      }

      await refreshSession();
      window.location.assign("/app");
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <div className="glass-card space-y-4 rounded-xl p-6 text-center">
        <p className="text-sm font-semibold text-[#1b191a]">
          Link incompleto ou inválido
        </p>
        <p className="text-xs text-[#5c5758]">
          Solicite um novo link de acesso pelo seu e-mail.
        </p>
        <Link
          href="/esqueci-senha"
          className="btn-ink inline-flex w-full items-center justify-center rounded-lg py-2.5 text-xs font-semibold"
        >
          Pedir novo link
        </Link>
      </div>
    );
  }

  return (
    <div className="glass-card space-y-4 rounded-xl p-6">
      <div className="flex items-center gap-2 text-sm font-semibold text-[#1b191a]">
        <ShieldCheck className="h-4 w-4 text-[#285e40]" />
        <span>Acesso verificado por e-mail</span>
      </div>

      <p className="text-xs leading-relaxed text-[#5c5758]">
        Clique abaixo para entrar direto na sua conta ou, se preferir, já defina
        uma nova senha.
      </p>

      <button
        type="button"
        disabled={submitting}
        onClick={() => void consumeToken()}
        className="btn-ink inline-flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
      >
        <span>
          {submitting ? "Entrando..." : "Entrar direto na minha conta"}
        </span>
        <ArrowRight className="h-4 w-4" />
      </button>

      <div className="border-t border-[#1b191a]/[0.07] pt-3">
        {!showPasswordForm ? (
          <button
            type="button"
            onClick={() => setShowPasswordForm(true)}
            className="btn-glass inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Quero aproveitar e trocar minha senha</span>
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void consumeToken(newPassword);
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-medium text-[#5c5758]">
                Nova senha *
              </label>
              <input
                type="password"
                required
                minLength={6}
                maxLength={100}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="glass-input mt-1 w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || newPassword.trim().length < 6}
              className="btn-glass w-full rounded-lg py-2.5 text-xs font-semibold disabled:opacity-60"
            >
              {submitting ? "Salvando..." : "Salvar nova senha e entrar"}
            </button>
          </form>
        )}
      </div>

      {error && (
        <p className="rounded-lg bg-[#f5e6e8]/90 px-3 py-2 text-xs font-medium text-[#7d434a]">
          {error}
        </p>
      )}
    </div>
  );
}

export default function RedefinirSenhaPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex justify-center">
          <Link href="/" className="group">
            <BrandLogo size="md" showWordmark />
          </Link>
        </div>

        <Suspense
          fallback={
            <div className="glass-card rounded-xl p-6 text-center text-xs text-[#5c5758]">
              Carregando...
            </div>
          }
        >
          <RedefinirSenhaContent />
        </Suspense>
      </div>
    </div>
  );
}
