"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, ImagePlus, LogOut, Plus, RotateCcw, Type, X } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useOS } from "@/context/OSContext";
import { ShopProfile } from "@/types/os";
import { formatPhoneInput } from "@/lib/format";
import { CompressedImage, uploadCompressedImage } from "@/lib/image-compress";
import { LogoCropModal } from "@/components/LogoCropModal";
import { ActionFeedbackOverlay } from "@/components/ActionFeedbackOverlay";
import {
  FONT_SIZE_OPTIONS,
  FontSizeOption,
  applyFontSize,
  getSavedFontSize,
} from "@/lib/font-size";

export default function ConfiguracoesPage() {
  const router = useRouter();
  const { shop, user, logout, updateShop, resetDemoData, dbConfigured, needsAuth } = useOS();
  const [form, setForm] = useState<ShopProfile>({
    ...shop,
    technicians: shop.technicians?.length ? shop.technicians : [],
  });
  const [newTech, setNewTech] = useState("");
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [showCardRates, setShowCardRates] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [fontSize, setFontSize] = useState<FontSizeOption>("large");

  useEffect(() => {
    setFontSize(getSavedFontSize());
  }, []);

  function handleChangeFontSize(next: FontSizeOption) {
    setFontSize(next);
    applyFontSize(next);
  }

  function handleLogoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPendingLogoFile(file);
  }

  async function handleLogoCropConfirm(compressed: CompressedImage) {
    setPendingLogoFile(null);
    setUploadingLogo(true);
    try {
      const uploaded = await uploadCompressedImage(compressed, "logo");
      setForm((prev) => ({ ...prev, logoUrl: uploaded.url }));
    } finally {
      setUploadingLogo(false);
    }
  }

  useEffect(() => {
    if (needsAuth) router.replace("/entrar");
  }, [needsAuth, router]);

  useEffect(() => {
    setForm({
      ...shop,
      technicians: shop.technicians?.length ? shop.technicians : [],
    });
  }, [shop]);

  function handleAddTech() {
    const clean = newTech.trim().slice(0, 60);
    if (!clean) return;
    if (form.technicians.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setNewTech("");
      return;
    }
    setForm({ ...form, technicians: [...form.technicians, clean] });
    setNewTech("");
  }

  function handleRemoveTech(name: string) {
    setForm({
      ...form,
      technicians: form.technicians.filter((t) => t !== name),
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaveError("");
    setSaved(false);
    try {
      await updateShop(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar os dados da loja."
      );
    }
  }

  function handleReset() {
    if (
      window.confirm(
        "Restaurar os dados de exemplo? Suas ordens atuais serão substituídas."
      )
    ) {
      resetDemoData();
      window.location.href = "/app";
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      router.push("/entrar");
    } catch {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-16 pt-6 sm:px-6">
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </Link>

        <h1 className="mt-3 px-1 text-2xl font-semibold tracking-tight text-[#1b191a]">
          Minha loja
        </h1>
        <p className="mt-1 px-1 text-sm text-[#5c5758]">
          Dados que aparecem no comprovante enviado ao cliente.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <section className="glass-card space-y-4 rounded-xl p-5 sm:p-6">
            {/* Logo da loja */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="shop-logo-input"
                  title="Clique para enviar ou trocar a logo"
                  className="cursor-pointer transition duration-400 hover:scale-105"
                >
                {form.logoUrl ? (
                  <div className="relative h-12 w-12 overflow-hidden rounded-lg border border-[#1b191a]/[0.1] bg-[#f6f9fe]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={form.logoUrl}
                      alt="Logo da loja"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-[#1b191a]/[0.18] bg-[#f6f9fe]/70 text-[#858081] hover:border-[#1b191a]/35 hover:text-[#1b191a]">
                    <ImagePlus className="h-5 w-5" />
                  </div>
                )}
                </label>
                <div>
                  <p className="text-xs font-medium text-[#1b191a]">
                    Logo da loja
                  </p>
                  <p className="text-[11px] text-[#858081]">
                    Aparece no cabeçalho do comprovante e PDF
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {form.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, logoUrl: undefined })}
                    className="rounded-lg px-2.5 py-1.5 text-xs text-[#858081] hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
                  >
                    Remover
                  </button>
                )}
                <label
                  htmlFor="shop-logo-input"
                  className="btn-glass cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  {uploadingLogo ? "Enviando..." : form.logoUrl ? "Trocar" : "Enviar"}
                </label>
                <input
                  id="shop-logo-input"
                  type="file"
                  accept="image/*"
                  disabled={uploadingLogo}
                  onChange={handleLogoSelect}
                  className="hidden"
                />
              </div>
            </div>

            <div className="border-t border-[#1b191a]/[0.06] pt-4">
              <label className="block text-xs font-medium text-[#5c5758]">
                Nome do estabelecimento *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#5c5758]">
                  WhatsApp
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={15}
                  value={form.phone}
                  onChange={(e) =>
                    setForm({ ...form, phone: formatPhoneInput(e.target.value) })
                  }
                  placeholder="(11) 99999-9999"
                  className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5c5758]">
                  Endereço
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  placeholder="Rua, número - Bairro"
                  className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
                />
              </div>
            </div>

            {/* Equipe / Responsáveis */}
            <div className="border-t border-[#1b191a]/[0.06] pt-4">
              <label className="block text-xs font-medium text-[#5c5758]">
                Responsáveis pelo serviço
              </label>
              <p className="mt-0.5 text-[11px] text-[#858081]">
                Se houver só 1 pessoa, ela entra automaticamente nas novas OS.
              </p>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {form.technicians.map((tech) => (
                  <span
                    key={tech}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#1b191a]/[0.06] px-2.5 py-1 text-xs font-medium text-[#1b191a]"
                  >
                    {tech}
                    <button
                      type="button"
                      onClick={() => handleRemoveTech(tech)}
                      aria-label={`Remover ${tech}`}
                      className="rounded p-0.5 text-[#858081] transition hover:text-[#1b191a]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={newTech}
                  onChange={(e) => setNewTech(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTech();
                    }
                  }}
                  placeholder="Adicionar nome (ex: Lucas, Ana...)"
                  className="glass-input flex-1 rounded-lg px-3.5 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddTech}
                  className="btn-glass inline-flex items-center gap-1 rounded-lg px-3.5 py-2 text-xs font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar
                </button>
              </div>
            </div>
          </section>

          {/* Opções secundárias escondidas por padrão */}
          <section className="glass-panel rounded-xl">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-4 text-left text-xs font-medium text-[#5c5758] transition hover:text-[#1b191a]"
            >
              <span>Mais detalhes (CPF/CNPJ, garantia padrão, termos)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  showMore ? "rotate-180" : ""
                }`}
              />
            </button>

            {showMore && (
              <div className="space-y-4 border-t border-[#1b191a]/[0.06] px-5 pb-5 pt-4">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#5c5758]">
                      CPF ou CNPJ
                    </label>
                    <input
                      type="text"
                      value={form.document}
                      onChange={(e) =>
                        setForm({ ...form, document: e.target.value })
                      }
                      className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5c5758]">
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
                      className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5c5758]">
                    Termos de garantia
                  </label>
                  <textarea
                    rows={3}
                    value={form.terms}
                    onChange={(e) =>
                      setForm({ ...form, terms: e.target.value })
                    }
                    className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Taxas da maquininha (Cartão de Crédito) */}
          <section className="glass-panel rounded-xl">
            <button
              type="button"
              onClick={() => setShowCardRates((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-4 text-left text-xs font-medium text-[#5c5758] transition hover:text-[#1b191a]"
            >
              <span>Taxas da maquininha (Cartão de Crédito · 1x a 12x)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  showCardRates ? "rotate-180" : ""
                }`}
              />
            </button>

            {showCardRates && (
              <div className="space-y-3 border-t border-[#1b191a]/[0.06] px-5 pb-5 pt-4">
                <p className="text-[11px] text-[#858081]">
                  Coloque a porcentagem (%) que sua maquininha cobra por parcela.
                  Deixe 0 ou vazio para sem juros.
                </p>

                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => {
                    const currentVal = form.cardRates?.[String(n)];
                    return (
                      <div key={n}>
                        <label className="block text-[11px] font-medium text-[#5c5758]">
                          {n}x (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={currentVal ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const nextRates = { ...(form.cardRates || {}) };
                            if (raw === "") {
                              delete nextRates[String(n)];
                            } else {
                              nextRates[String(n)] = Math.max(
                                0,
                                Math.min(100, Number(raw) || 0)
                              );
                            }
                            setForm({ ...form, cardRates: nextRates });
                          }}
                          placeholder="0"
                          className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Tamanho da fonte (salvo no navegador) */}
          <section className="glass-panel rounded-xl p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Type className="h-4 w-4 text-[#5c5758]" />
                <span className="text-sm font-semibold text-[#1b191a]">
                  Tamanho da fonte
                </span>
              </div>
              <span className="text-[11px] text-[#858081]">
                Salvo neste aparelho
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {FONT_SIZE_OPTIONS.map((opt) => {
                const active = fontSize === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleChangeFontSize(opt.key)}
                    className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                      active
                        ? "btn-ink font-semibold"
                        : "btn-glass text-[#5c5758] hover:text-[#1b191a]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {saveError && (
            <p
              role="alert"
              className="rounded-lg bg-[#f5e6e8]/90 px-4 py-2.5 text-xs font-medium text-[#7d434a]"
            >
              {saveError}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#b83b45]/45 bg-[#f5e6e8]/45 px-3.5 py-2 text-xs font-medium text-[#9c2f38] transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-[#b83b45] hover:bg-[#f5e6e8]/85"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sair da conta ({user.email})</span>
              </button>
            ) : !dbConfigured ? (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-[#858081] transition hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restaurar exemplos
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              className="btn-ink inline-flex items-center gap-1.5 rounded-lg px-6 py-2.5 text-sm font-semibold"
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

      {pendingLogoFile && (
        <LogoCropModal
          file={pendingLogoFile}
          onCancel={() => setPendingLogoFile(null)}
          onConfirm={handleLogoCropConfirm}
        />
      )}

      <ActionFeedbackOverlay
        visible={loggingOut}
        title="Saindo da conta..."
        subtitle="Encerrando sua sessão com segurança. Até logo!"
      />
    </div>
  );
}
