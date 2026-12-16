import Link from "next/link";
import {
  ArrowRight,
  Megaphone,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

const BENEFITS = [
  {
    icon: Wallet,
    tag: "Financeiro claro",
    tagClass: "bg-[#e3eef8]/85 text-[#2d5678] ring-1 ring-[#a7c6e0]/50",
    title: "Controle de valores",
    description:
      "Veja em segundos o que está em aberto, pago ou aguardando aprovação — filtrado por cliente, data ou responsável.",
  },
  {
    icon: ShieldCheck,
    tag: "Garantia antifraude",
    tagClass: "bg-[#e2f1e8]/90 text-[#285e40] ring-1 ring-[#9dcbb0]/55",
    title: "Confiabilidade",
    description:
      "Nota de garantia não falsificável com QR Code e assinatura digital. Zero discussão sobre prazos, valores ou peças.",
  },
  {
    icon: Megaphone,
    tag: "Sua marca na mão",
    tagClass: "bg-[#eae8f7]/85 text-[#49437a] ring-1 ring-[#beb8e3]/50",
    title: "Publicidade com o cliente",
    description:
      "Cada comprovante enviado no WhatsApp leva o nome, contato e endereço da sua loja com visual profissional.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col justify-between">
      {/* Header minimalista */}
      <header className="px-4 pt-5 sm:px-6">
        <div className="glass-panel mx-auto flex max-w-4xl items-center justify-between gap-3 rounded-xl px-4 py-2.5 sm:px-5">
          <Link href="/" className="group inline-flex items-center">
            <BrandLogo size="md" showWordmark />
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/app"
              className="btn-glass rounded-lg px-3.5 py-2 text-xs font-medium sm:text-sm"
            >
              Abrir painel
            </Link>
            <Link
              href="/nova"
              className="btn-ink inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold sm:text-sm"
            >
              <span>Testar grátis</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Conteúdo principal — tudo visível em uma única tela */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        <section className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-md bg-[#f6eedc]/85 px-3 py-1 text-xs font-medium text-[#755823] ring-1 ring-[#d8be86]/45">
            Simples, rápido e acessível · R$ 49/mês
          </span>

          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-[#1b191a] sm:text-5xl sm:leading-[1.1]">
            Ordens de serviço em segundos, direto no WhatsApp.
          </h1>

          <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-[#5c5758] sm:text-base">
            Sem papel, sem planilhas e sem sistemas complicados. Crie a OS no
            celular e envie um comprovante profissional para o seu cliente.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/app"
              className="btn-ink inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold"
            >
              <span>Começar agora</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/nova"
              className="btn-glass inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-medium"
            >
              Criar primeira OS
            </Link>
          </div>
        </section>

        {/* Os 3 benefícios lado a lado */}
        <section className="mt-10 grid gap-3.5 sm:grid-cols-3">
          {BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="glass-card glass-interactive flex flex-col justify-between rounded-xl p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#201d1e] text-[#f4f7fc]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${item.tagClass}`}
                    >
                      {item.tag}
                    </span>
                  </div>

                  <h2 className="mt-4 text-base font-semibold tracking-tight text-[#1b191a]">
                    {item.title}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5c5758]">
                    {item.description}
                  </p>
                </div>
              </article>
            );
          })}
        </section>
      </main>

      {/* Rodapé mínimo */}
      <footer className="px-4 pb-6 text-center text-xs text-[#858081] sm:px-6">
        mandaOS · Feito para assistências técnicas, oficinas e prestadores de
        serviço.
      </footer>
    </div>
  );
}
