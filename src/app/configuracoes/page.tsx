"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronDown, RotateCcw } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useOS } from "@/context/OSContext";
import { ShopProfile } from "@/types/os";

export default function ConfiguracoesPage() {
  const { shop, updateShop, resetDemoData } = useOS();
  const [form, setForm] = useState<ShopProfile>(shop);
  const [saved, setSaved] = useState(false);
  const [showMore, setShowMore] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    updateShop(form);
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  }

  function handleReset() {
    if (
      window.confirm(
        "Restaurar os dados de exemplo? Suas ordens atuais serão substituídas."
      )
    ) {
      resetDemoData();
      window.location.href = "/";
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-16 pt-6 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#625658] transition hover:bg-[#1e1819]/[0.05] hover:text-[#1e1819]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </Link>

        <h1 className="mt-3 px-1 text-2xl font-semibold tracking-tight text-[#1e1819]">
          Minha loja
        </h1>
        <p className="mt-1 px-1 text-sm text-[#625658]">
          Dados que aparecem no comprovante enviado ao cliente.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <section className="glass-card space-y-4 rounded-3xl p-5 sm:p-6">
            <div>
              <label className="block text-xs font-medium text-[#625658]">
                Nome do estabelecimento *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#625658]">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="(11) 99999-9999"
                  className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#625658]">
                  Endereço
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  placeholder="Rua, número - Bairro"
                  className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Opções secundárias escondidas por padrão */}
          <section className="glass-panel rounded-3xl">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-4 text-left text-xs font-medium text-[#625658] transition hover:text-[#1e1819]"
            >
              <span>Mais detalhes (CPF/CNPJ, garantia padrão, termos)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  showMore ? "rotate-180" : ""
                }`}
              />
            </button>

            {showMore && (
              <div className="space-y-4 border-t border-[#1e1819]/[0.06] px-5 pb-5 pt-4">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#625658]">
                      CPF ou CNPJ
                    </label>
                    <input
                      type="text"
                      value={form.document}
                      onChange={(e) =>
                        setForm({ ...form, document: e.target.value })
                      }
                      className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#625658]">
                      Garantia padrão (dias)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.defaultWarrantyDays}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          defaultWarrantyDays: Number(e.target.value) || 0,
                        })
                      }
                      className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#625658]">
                    Termos de garantia
                  </label>
                  <textarea
                    rows={3}
                    value={form.terms}
                    onChange={(e) =>
                      setForm({ ...form, terms: e.target.value })
                    }
                    className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
                  />
                </div>
              </div>
            )}
          </section>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-[#8c7f81] transition hover:bg-[#1e1819]/[0.05] hover:text-[#1e1819]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restaurar exemplos
            </button>

            <button
              type="submit"
              className="btn-ink inline-flex items-center gap-1.5 rounded-full px-6 py-2.5 text-sm font-semibold"
            >
              {saved ? (
                <>
                  <Check className="h-4 w-4" />
                  Salvo
                </>
              ) : (
                "Salvar"
              )}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
