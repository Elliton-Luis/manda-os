"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export default function EsqueciSenhaPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSentMessage("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(data.error || "Não foi possível enviar o link.");
        return;
      }
      setSentMessage(
        data.message ||
          "Se existir uma conta ativa com este e-mail, enviamos um link de acesso válido por 20 minutos."
      );
      setEmail("");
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

        <div className="glass-card space-y-4 rounded-xl p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1b191a]">
            <Mail className="h-4 w-4 text-[#5c5758]" />
            <span>Recuperar acesso por e-mail</span>
          </div>

          <p className="text-xs leading-relaxed text-[#5c5758]">
            Digite o e-mail da sua conta. Vamos enviar um link de 1 clique para
            você entrar direto ou criar uma nova senha.
          </p>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#5c5758]">
                E-mail cadastrado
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

            {sentMessage && (
              <p className="rounded-lg bg-[#e2f1e8]/90 px-3 py-2.5 text-xs leading-relaxed font-medium text-[#285e40]">
                {sentMessage}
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
              className="btn-ink w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? "Enviando..." : "Enviar link no meu e-mail"}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-[#858081]">
          <Link
            href="/entrar"
            className="inline-flex items-center gap-1 hover:text-[#1b191a] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Voltar para entrar</span>
          </Link>
        </p>
      </div>
    </div>
  );
}
