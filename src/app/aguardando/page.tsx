"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { formatDateTime } from "@/lib/format";

interface PendingStatusResponse {
  status: "pending" | "approved" | "rejected" | "none";
  email?: string;
  shopName?: string;
  createdAt?: string;
  expiresAt?: string;
}

export default function AguardandoPage() {
  const [data, setData] = useState<PendingStatusResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const claimingRef = useRef(false);

  const claimSessionAndEnter = useCallback(async () => {
    if (claimingRef.current) return;
    claimingRef.current = true;
    try {
      const res = await fetch("/api/auth/pending-status", {
        method: "POST",
        cache: "no-store",
      });
      if (res.ok) {
        window.location.assign("/app");
      } else {
        window.location.assign("/entrar");
      }
    } catch {
      claimingRef.current = false;
    }
  }, []);

  const checkStatus = useCallback(async (manual = false) => {
    if (manual) setChecking(true);
    try {
      const res = await fetch("/api/auth/pending-status", {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as PendingStatusResponse;
        setData(json);
        if (json.status === "none") {
          window.location.replace("/entrar");
        } else if (json.status === "approved") {
          window.setTimeout(() => {
            void claimSessionAndEnter();
          }, 700);
        }
      }
    } finally {
      if (manual) setChecking(false);
    }
  }, [claimSessionAndEnter]);

  useEffect(() => {
    void checkStatus(false);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkStatus(false);
      }
    }, 20000);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void checkStatus(false);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [checkStatus]);

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 text-sm text-[#5c5758]">
        Verificando status do seu cadastro...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="md" showWordmark />
        </div>

        <article className="glass-card overflow-hidden rounded-xl">
          {data.status === "approved" ? (
            <div className="p-7 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#e2f1e8] text-[#285e40]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <span className="mt-4 inline-block rounded-md bg-[#e2f1e8]/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#285e40]">
                Acesso liberado
              </span>
              <h1 className="mt-3 text-xl font-semibold tracking-tight text-[#1b191a]">
                Sua conta foi aprovada!
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-[#5c5758]">
                Tudo pronto para{" "}
                <strong className="font-semibold text-[#1b191a]">
                  {data.shopName || "sua loja"}
                </strong>
                . Redirecionando automaticamente para o seu painel...
              </p>

              <button
                type="button"
                onClick={() => void claimSessionAndEnter()}
                className="btn-ink mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold"
              >
                <span>Abrir meu painel agora</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : data.status === "rejected" ? (
            <div className="p-7 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#f5e6e8] text-[#7d434a]">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-lg font-semibold text-[#1b191a]">
                Cadastro não aprovado
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-[#5c5758]">
                Não foi possível liberar o acesso para{" "}
                <span className="font-medium text-[#1b191a]">{data.email}</span>
                . Fale com o suporte para mais informações.
              </p>
              <Link
                href="/"
                className="btn-glass mt-6 inline-flex w-full items-center justify-center rounded-lg py-2.5 text-xs font-medium"
              >
                Voltar ao início
              </Link>
            </div>
          ) : (
            <div className="p-7 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#f6eedc] text-[#755823]">
                <Clock className="h-6 w-6" />
              </div>

              <span className="mt-4 inline-block rounded-md bg-[#f6eedc]/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#755823]">
                Em análise · Sala de espera
              </span>

              <h1 className="mt-3 text-xl font-semibold tracking-tight text-[#1b191a]">
                Seu login está sendo analisado
              </h1>

              <p className="mt-2 text-xs leading-relaxed text-[#5c5758]">
                Aguarde a autorização de um administrador para liberar o seu
                acesso. Assim que for aprovado, esta tela atualiza
                automaticamente.
              </p>

              <div className="mt-5 space-y-2 rounded-lg bg-[#f6f9fe]/85 p-3.5 text-left text-xs ring-1 ring-[#1b191a]/[0.06]">
                {data.shopName && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#858081]">Estabelecimento</span>
                    <span className="font-medium text-[#1b191a]">
                      {data.shopName}
                    </span>
                  </div>
                )}
                {data.email && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#858081]">E-mail</span>
                    <span className="font-medium text-[#1b191a]">
                      {data.email}
                    </span>
                  </div>
                )}
                {data.expiresAt && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#858081]">Prazo da análise</span>
                    <span className="font-medium text-[#1b191a]">
                      até {formatDateTime(data.expiresAt)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={checking}
                onClick={() => void checkStatus(true)}
                className="btn-glass mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`}
                />
                <span>
                  {checking ? "Verificando..." : "Verificar se já foi liberado"}
                </span>
              </button>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
