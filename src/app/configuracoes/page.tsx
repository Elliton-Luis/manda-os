"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, RotateCcw, Store } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useOS } from "@/context/OSContext";
import { ACCENT_THEMES, AccentColorKey, ShopProfile } from "@/types/os";

export default function ConfiguracoesPage() {
  const { shop, updateShop, resetDemoData } = useOS();
  const [form, setForm] = useState<ShopProfile>(shop);
  const [saved, setSaved] = useState(false);

  const theme = ACCENT_THEMES[form.accentColor] || ACCENT_THEMES.blue;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    updateShop(form);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  function handleReset() {
    if (
      window.confirm(
        "Deseja restaurar os dados de demonstração? Suas OS atuais serão substituídas pelos exemplos."
      )
    ) {
      resetDemoData();
      window.location.href = "/";
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para o painel
        </Link>

        <div className="mt-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Dados da Minha Loja
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Essas informações aparecem no cabeçalho e rodapé das ordens de
              serviço enviadas aos clientes.
            </p>
          </div>
        </div>

        {/* Preview do cabeçalho da OS */}
        <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className={`${theme.headerBg} px-5 py-4 text-white`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-white/80">
                  Prévia do cabeçalho da OS
                </p>
                <p className="mt-0.5 text-lg font-bold">
                  {form.name || "Nome da sua loja"}
                </p>
                <p className="text-xs text-white/90">
                  {form.tagline || "Descrição curta dos serviços"}
                </p>
              </div>
              <Store className="h-8 w-8 text-white/80 shrink-0" />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 bg-slate-50 px-5 py-2.5 text-xs text-slate-600">
            {form.phone && <span>WhatsApp: {form.phone}</span>}
            {form.address && <span>{form.address}</span>}
            {form.document && <span>CPF/CNPJ: {form.document}</span>}
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-5 space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Nome do estabelecimento *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Subtítulo / especialidade
              </label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                placeholder="Ex: Assistência Técnica de Celulares e Notebooks"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                WhatsApp / Telefone
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="(11) 99999-9999"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                CPF ou CNPJ (opcional)
              </label>
              <input
                type="text"
                value={form.document}
                onChange={(e) => setForm({ ...form, document: e.target.value })}
                placeholder="00.000.000/0001-00"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Endereço
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Rua, número - Bairro"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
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
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                Cor da marca
              </label>
              <div className="mt-2 flex items-center gap-2.5">
                {(Object.keys(ACCENT_THEMES) as AccentColorKey[]).map((key) => {
                  const item = ACCENT_THEMES[key];
                  const selected = form.accentColor === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setForm({ ...form, accentColor: key })}
                      title={item.name}
                      className={`flex h-8 w-8 items-center justify-center rounded-full ${item.swatch} text-white transition ${
                        selected
                          ? "ring-2 ring-slate-900 ring-offset-2"
                          : "opacity-80 hover:opacity-100"
                      }`}
                    >
                      {selected && <Check className="h-4 w-4" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Termos e condições de garantia
              </label>
              <textarea
                rows={3}
                value={form.terms}
                onChange={(e) => setForm({ ...form, terms: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restaurar dados de exemplo
            </button>

            <button
              type="submit"
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-sm transition ${theme.primaryBtn}`}
            >
              {saved ? (
                <>
                  <Check className="h-4 w-4" />
                  Salvo com sucesso!
                </>
              ) : (
                "Salvar alterações"
              )}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
