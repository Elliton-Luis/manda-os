"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Camera, ChevronDown, Image as ImageIcon, Plus, Smartphone, Trash2, UserCheck, X } from "lucide-react";
import { useOS } from "@/context/OSContext";
import {
  Customer,
  ORDER_STATUS_META,
  OrderItem,
  OrderStatus,
  ServiceOrder,
} from "@/types/os";
import {
  calculateInstallmentValue,
  calculateTotal,
  formatCurrency,
  formatPhoneInput,
} from "@/lib/format";
import {
  compressImageClientSide,
  formatFileSize,
  uploadCompressedImage,
} from "@/lib/image-compress";
import { toNationalPhoneDigits } from "@/lib/customer-search";
import { pickChangedFields } from "@/lib/order-changes";
import { ActionFeedbackOverlay } from "@/components/ActionFeedbackOverlay";
import { CameraCaptureModal } from "@/components/CameraCaptureModal";
import { CustomerNameField } from "@/components/CustomerNameField";

interface OrderFormProps {
  existingOrder?: ServiceOrder;
  initialCustomer?: Customer;
  customers: Customer[] | null;
}

const INITIAL_EMPTY_ITEM: OrderItem = {
  id: "item-initial-1",
  description: "",
  quantity: 1,
  unitPrice: 0,
};

function createEmptyItem(): OrderItem {
  return {
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    description: "",
    quantity: 1,
    unitPrice: 0,
  };
}

export function OrderForm({
  existingOrder,
  initialCustomer,
  customers,
}: OrderFormProps) {
  const router = useRouter();
  const { shop, createOrder, updateOrder, deleteOrder } = useOS();
  // A OS como estava ao abrir: a lista pode mudar durante a edição.
  const [loadedOrder] = useState(existingOrder);

  const [customerName, setCustomerName] = useState(
    existingOrder?.customerName ?? initialCustomer?.name ?? ""
  );
  const [customerPhone, setCustomerPhone] = useState(
    existingOrder?.customerPhone ??
      formatPhoneInput(toNationalPhoneDigits(initialCustomer?.phone ?? ""))
  );
  const [itemTitle, setItemTitle] = useState(existingOrder?.itemTitle ?? "");
  const [itemDetails, setItemDetails] = useState(
    existingOrder?.itemDetails ?? ""
  );
  const [reportedIssue, setReportedIssue] = useState(
    existingOrder?.reportedIssue ?? ""
  );
  const [technicalNotes, setTechnicalNotes] = useState(
    existingOrder?.technicalNotes ?? ""
  );
  const [status, setStatus] = useState<OrderStatus>(
    existingOrder?.status ?? "orcamento"
  );
  const [estimatedDelivery, setEstimatedDelivery] = useState(
    existingOrder?.estimatedDelivery ?? ""
  );
  const [warrantyDays, setWarrantyDays] = useState<number>(
    existingOrder?.warrantyDays ?? shop.defaultWarrantyDays
  );
  const [discount, setDiscount] = useState<number>(
    existingOrder?.discount ?? 0
  );
  const [paid, setPaid] = useState<boolean>(existingOrder?.paid ?? false);
  const [paymentMethod, setPaymentMethod] = useState<string>(
    existingOrder?.paymentMethod ?? ""
  );
  const [installments, setInstallments] = useState<number>(
    existingOrder?.installments ?? 1
  );
  const [cardFeePercent, setCardFeePercent] = useState<number>(
    existingOrder?.cardFeePercent ?? 0
  );
  const [items, setItems] = useState<OrderItem[]>(
    existingOrder?.items?.length ? existingOrder.items : [INITIAL_EMPTY_ITEM]
  );

  const technicians = shop.technicians?.length ? shop.technicians : [];
  const defaultAssignee = existingOrder
    ? existingOrder.assignedTo ?? ""
    : technicians[0] ?? "";

  const [assignedTo, setAssignedTo] = useState(defaultAssignee);
  const [editingAssignee, setEditingAssignee] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(Boolean(existingOrder));
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState<string[]>(existingOrder?.photos ?? []);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoStatus, setPhotoStatus] = useState("");
  const [photoWarning, setPhotoWarning] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photoSourceOpen, setPhotoSourceOpen] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [deleteError, setDeleteError] = useState("");

  const total = calculateTotal({
    items,
    discount,
    paymentMethod: paymentMethod || undefined,
    cardFeePercent,
  });
  const installmentValue = calculateInstallmentValue({
    items,
    discount,
    paymentMethod: paymentMethod || undefined,
    cardFeePercent,
    installments,
  });

  function handlePaymentMethodChange(nextMethod: string) {
    setPaymentMethod(nextMethod);
    if (nextMethod === "Cartão de Crédito") {
      const rate = shop.cardRates?.[String(installments)];
      if (rate !== undefined) setCardFeePercent(rate);
    }
  }

  function handleInstallmentsChange(nextCount: number) {
    setInstallments(nextCount);
    const rate = shop.cardRates?.[String(nextCount)];
    if (rate !== undefined) {
      setCardFeePercent(rate);
    }
  }

  function updateItem(id: string, patch: Partial<OrderItem>) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }

  function removeItem(id: string) {
    setItems((prev) =>
      prev.length > 1 ? prev.filter((item) => item.id !== id) : prev
    );
  }

  async function processPhotoFiles(files: File[]) {
    if (!files.length) return;

    setPhotoWarning("");
    const remaining = 3 - photos.length;
    if (remaining <= 0) {
      setPhotoWarning("Somente 3 fotos são aceitas.");
      return;
    }

    if (files.length > remaining) {
      setPhotoWarning("Somente 3 fotos são aceitas.");
    }

    setUploadingPhoto(true);
    setPhotoStatus("Comprimindo em 720p...");
    try {
      const added: string[] = [];
      let lastSize = 0;
      for (const file of files.slice(0, remaining)) {
        const compressed = await compressImageClientSide(file, {
          maxDimension: 1280,
          quality: 0.78,
        });
        lastSize = compressed.sizeBytes;
        const uploaded = await uploadCompressedImage(compressed, "photo");
        added.push(uploaded.url);
      }
      if (added.length > 0) {
        setPhotos((prev) => [...prev, ...added].slice(0, 3));
        setPhotoStatus(`720p · ${formatFileSize(lastSize)}`);
      }
    } catch {
      setPhotoStatus("Erro ao processar imagem.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setPhotoSourceOpen(false);
    await processPhotoFiles(files);
  }

  function removePhoto(index: number) {
    setPhotoWarning("");
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");
    setSaving(true);

    try {
      const cleanedItems = items
        .filter((item) => item.description.trim() || item.unitPrice > 0)
        .map((item) => ({
          ...item,
          description: item.description.trim() || "Serviço",
          quantity: Math.max(1, Number(item.quantity) || 1),
          unitPrice: Math.max(0, Number(item.unitPrice) || 0),
        }));

      const payload = {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        itemTitle: itemTitle.trim(),
        itemDetails: itemDetails.trim() || undefined,
        reportedIssue: reportedIssue.trim(),
        technicalNotes: technicalNotes.trim() || undefined,
        status,
        estimatedDelivery: estimatedDelivery || undefined,
        warrantyDays: Math.max(0, Number(warrantyDays) || 0),
        discount: Math.max(0, Number(discount) || 0),
        paid,
        paymentMethod: paymentMethod || undefined,
        installments:
          paymentMethod === "Cartão de Crédito" ? installments : undefined,
        cardFeePercent:
          paymentMethod === "Cartão de Crédito" ? cardFeePercent : undefined,
        assignedTo: assignedTo.trim() || undefined,
        photos: photos.length > 0 ? photos : undefined,
        items: cleanedItems,
      };

      if (loadedOrder) {
        const changes = pickChangedFields<typeof payload>(loadedOrder, payload);
        // Salvar sem mudança também chama o servidor: é o que libera a nota travada.
        await updateOrder(loadedOrder.id, changes);
        router.push(`/os/${loadedOrder.id}`);
      } else {
        const created = await createOrder(payload);
        router.push(`/os/${created.id}?criada=1`);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Não foi possível salvar a OS."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!existingOrder) return;
    if (
      window.confirm(
        `Deseja excluir a OS #${existingOrder.number}?`
      )
    ) {
      setDeleteError("");
      try {
        await deleteOrder(existingOrder.id);
        router.push("/app");
      } catch (err) {
        setDeleteError(
          err instanceof Error ? err.message : "Não foi possível excluir a OS."
        );
      }
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href={existingOrder ? `/os/${existingOrder.id}` : "/app"}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </Link>

        {existingOrder && (
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.06] hover:text-[#1b191a]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Excluir
          </button>
        )}
      </div>

      {deleteError && (
        <p
          role="alert"
          className="rounded-lg bg-[#f5e6e8]/90 px-4 py-2.5 text-xs font-medium text-[#7d434a]"
        >
          {deleteError}
        </p>
      )}

      <h1 className="px-1 text-2xl font-semibold tracking-tight text-[#1b191a]">
        {existingOrder
          ? `Editar OS #${String(existingOrder.number).padStart(4, "0")}`
          : "Nova ordem"}
      </h1>

      {/* Essencial: Cliente + Serviço + Valor */}
      <section className="glass-card space-y-5 rounded-xl p-5 sm:p-6">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <CustomerNameField
            customers={customers}
            value={customerName}
            onChange={setCustomerName}
            onSelect={(name, phone) => {
              setCustomerName(name);
              // Cliente sem WhatsApp mantém o número já digitado.
              if (phone) setCustomerPhone(phone);
            }}
          />
          <div>
            <label className="block text-xs font-medium text-[#5c5758]">
              WhatsApp
            </label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={15}
              value={customerPhone}
              onChange={(e) =>
                setCustomerPhone(formatPhoneInput(e.target.value))
              }
              placeholder="(11) 99999-9999"
              className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="space-y-3.5 border-t border-[#1b191a]/[0.06] pt-5">
          <div>
            <label className="block text-xs font-medium text-[#5c5758]">
              Item ou serviço *
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="Ex: iPhone 13, Notebook Dell, Ar-condicionado..."
              className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5c5758]">
              Descrição / defeito *
            </label>
            <textarea
              required
              rows={2}
              maxLength={500}
              value={reportedIssue}
              onChange={(e) => setReportedIssue(e.target.value)}
              placeholder="O que precisa ser feito?"
              className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-[#1b191a]/[0.06] pt-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5c5758]">Valores</span>
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[#5c5758] transition hover:bg-[#1b191a]/[0.05] hover:text-[#1b191a]"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar item
            </button>
          </div>

          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-12 items-center gap-2"
              >
                <input
                  type="text"
                  maxLength={100}
                  value={item.description}
                  onChange={(e) =>
                    updateItem(item.id, { description: e.target.value })
                  }
                  placeholder="Serviço ou peça"
                  className="glass-input col-span-7 rounded-lg px-3.5 py-2.5 text-sm sm:col-span-7"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={item.unitPrice || ""}
                  onChange={(e) =>
                    updateItem(item.id, {
                      unitPrice: Number(e.target.value) || 0,
                    })
                  }
                  placeholder="R$ 0,00"
                  className="glass-input col-span-4 rounded-lg px-3.5 py-2.5 text-right text-sm sm:col-span-4"
                />
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    disabled={items.length <= 1}
                    className="rounded-lg p-2 text-[#858081] transition hover:bg-[#1b191a]/[0.06] hover:text-[#1b191a] disabled:opacity-25"
                    aria-label="Remover item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[#858081]">
              {paymentMethod === "Cartão de Crédito" && installments > 1
                ? `${installments}x de ${formatCurrency(installmentValue)}`
                : "Total estimado"}
            </span>
            <span className="text-lg font-semibold text-[#1b191a]">
              {formatCurrency(total)}
            </span>
          </div>
        </div>

        {/* Responsável automático + botão Trocar */}
        <div className="border-t border-[#1b191a]/[0.06] pt-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#858081]" />
              <span className="text-xs text-[#858081]">Responsável:</span>
              <span className="truncate text-xs font-medium text-[#1b191a]">
                {assignedTo || "Não definido"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setEditingAssignee((v) => !v)}
              className="btn-glass shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium text-[#5c5758] hover:text-[#1b191a]"
            >
              {editingAssignee ? "Fechar" : "Trocar"}
            </button>
          </div>

          {editingAssignee && (
            <div className="mt-3 space-y-2.5 rounded-lg bg-[#1b191a]/[0.03] p-3">
              {technicians.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {technicians.map((tech) => {
                    const selected = assignedTo === tech;
                    return (
                      <button
                        key={tech}
                        type="button"
                        onClick={() => {
                          setAssignedTo(tech);
                          setEditingAssignee(false);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                          selected
                            ? "bg-[#201d1e] text-[#f4f7fc]"
                            : "bg-[#f6f9fe] text-[#5c5758] ring-1 ring-[#1b191a]/[0.08] hover:text-[#1b191a]"
                        }`}
                      >
                        {tech}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Ou digite outro nome..."
                  className="glass-input flex-1 rounded-lg px-3 py-1.5 text-xs"
                />
                <Link
                  href="/configuracoes"
                  className="shrink-0 text-[11px] font-medium text-[#858081] underline-offset-2 hover:text-[#1b191a] hover:underline"
                >
                  Gerenciar equipe
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Fotos 720p (opcional, até 3) */}
        <div className="border-t border-[#1b191a]/[0.06] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Camera className="h-3.5 w-3.5 text-[#858081]" />
              <span className="text-xs text-[#858081]">
                Fotos ({photos.length}/3)
              </span>
              {photoStatus && (
                <span className="text-[11px] text-[#5c5758]">
                  · {photoStatus}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {photos.length >= 3 ? (
                <button
                  type="button"
                  onClick={() => setPhotoWarning("Somente 3 fotos são aceitas.")}
                  className="btn-glass rounded-md px-2.5 py-1 text-[11px] font-medium text-[#858081]"
                >
                  Limite atingido (3/3)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => setPhotoSourceOpen(true)}
                  className="btn-ink inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>{uploadingPhoto ? "Enviando..." : "Adicionar foto"}</span>
                </button>
              )}
            </div>
          </div>

          {photoWarning && (
            <p className="mt-2 rounded-lg bg-[#f5e6e8]/90 px-3 py-1.5 text-xs font-medium text-[#7d434a]">
              {photoWarning}
            </p>
          )}

          {photos.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {photos.map((src, idx) => (
                <div
                  key={`${src.slice(0, 32)}-${idx}`}
                  className="relative aspect-4/3 overflow-hidden rounded-lg border border-[#1b191a]/[0.08] bg-[#eef2f7]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`Foto ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removePhoto(idx)}
                    aria-label={`Remover foto ${idx + 1}`}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-[#201d1e]/80 text-[#f4f7fc] transition hover:bg-[#201d1e]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Mais opções (escondidas por padrão) */}
      <section className="glass-panel rounded-xl">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-xs font-medium text-[#5c5758] transition hover:text-[#1b191a]"
        >
          <span>Mais opções (detalhes, prazo, garantia, desconto, pago)</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${
              showAdvanced ? "rotate-180" : ""
            }`}
          />
        </button>

        {showAdvanced && (
          <div className="space-y-4 border-t border-[#1b191a]/[0.06] px-5 pb-5 pt-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#5c5758]">
                  Detalhes do item
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={itemDetails}
                  onChange={(e) => setItemDetails(e.target.value)}
                  placeholder="Cor, série, placa, acessórios..."
                  className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5c5758]">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                  className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
                >
                  {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {ORDER_STATUS_META[st].label}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5c5758]">
                Diagnóstico / observação técnica
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={technicalNotes}
                onChange={(e) => setTechnicalNotes(e.target.value)}
                placeholder="Resumo do que será ou foi executado"
                className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#5c5758]">
                  Previsão
                </label>
                <input
                  type="date"
                  value={estimatedDelivery}
                  onChange={(e) => setEstimatedDelivery(e.target.value)}
                  className="glass-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5c5758]">
                  Garantia (dias)
                </label>
                <input
                  type="number"
                  min={0}
                  value={warrantyDays}
                  onChange={(e) => setWarrantyDays(Number(e.target.value) || 0)}
                  className="glass-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5c5758]">
                  Desconto (R$)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discount || ""}
                  onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                  placeholder="0,00"
                  className="glass-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-[#1b191a]/[0.06] pt-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-xs font-medium text-[#5c5758]">
                    Forma de pagamento
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => handlePaymentMethodChange(e.target.value)}
                    className="glass-input mt-1.5 w-full rounded-lg px-3.5 py-2 text-xs"
                  >
                    <option value="">A combinar</option>
                    <option value="PIX">PIX</option>
                    <option value="Cartão de Crédito">Cartão de Crédito</option>
                    <option value="Cartão de Débito">Cartão de Débito</option>
                    <option value="Dinheiro">Dinheiro</option>
                  </select>
                </div>

                <label className="mt-5 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#454142]">
                  <input
                    type="checkbox"
                    checked={paid}
                    onChange={(e) => setPaid(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#201d1e]"
                  />
                  Já foi pago
                </label>
              </div>

              {paymentMethod === "Cartão de Crédito" && (
                <div className="grid gap-3 rounded-lg bg-[#1b191a]/[0.03] p-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[#5c5758]">
                      Parcelas no crédito
                    </label>
                    <select
                      value={installments}
                      onChange={(e) =>
                        handleInstallmentsChange(Number(e.target.value))
                      }
                      className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-xs"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                        <option key={n} value={n}>
                          {n}x
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#5c5758]">
                      Taxa da maquininha (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={cardFeePercent || ""}
                      onChange={(e) =>
                        setCardFeePercent(
                          Math.max(0, Math.min(100, Number(e.target.value) || 0))
                        )
                      }
                      placeholder="0%"
                      className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-xs"
                    />
                  </div>

                  <p className="text-xs font-medium text-[#1b191a] sm:col-span-2">
                    {installments}x de {formatCurrency(installmentValue)}
                    {cardFeePercent > 0
                      ? ` · Total com taxa (${cardFeePercent}%): ${formatCurrency(total)}`
                      : " (sem juros)"}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {submitError && (
        <p
          role="alert"
          className="rounded-lg bg-[#f5e6e8]/90 px-4 py-2.5 text-xs font-medium text-[#7d434a]"
        >
          {submitError}
        </p>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2 pb-24 sm:pb-12">
        <Link
          href={existingOrder ? `/os/${existingOrder.id}` : "/app"}
          className="btn-glass rounded-lg px-5 py-2.5 text-sm font-medium"
        >
          Cancelar
        </Link>
        <button
          type="submit"
          disabled={saving}
          className="btn-ink rounded-lg px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
        >
          {saving ? "Salvando..." : existingOrder ? "Salvar" : "Criar OS"}
        </button>
      </div>

      <ActionFeedbackOverlay
        visible={saving}
        title={existingOrder ? "Salvando alterações..." : "Criando seu pedido..."}
        subtitle="Registrando os dados e atualizando o selo de garantia..."
      />

      {photoSourceOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#1b191a]/60 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setPhotoSourceOpen(false)}
        >
          <div
            className="glass-card w-full max-w-sm overflow-hidden rounded-2xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#1b191a]">
                  Adicionar foto
                </h3>
                <p className="text-[11px] text-[#5c5758]">
                  Use a câmera do celular ou escolha da galeria ({photos.length}/3)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoSourceOpen(false)}
                aria-label="Fechar opções de foto"
                className="btn-glass flex h-8 w-8 items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-2">
              <label className="btn-ink flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-left">
                <Smartphone className="h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold">Câmera do celular</div>
                  <div className="text-[11px] opacity-80">
                    Tirar foto agora com a câmera do aparelho
                  </div>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploadingPhoto}
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => {
                  setPhotoSourceOpen(false);
                  setCameraOpen(true);
                }}
                className="btn-glass flex items-center gap-3 rounded-xl px-4 py-3 text-left text-[#1b191a]"
              >
                <Camera className="h-4 w-4 shrink-0 text-[#5c5758]" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold">Câmera ao vivo (app)</div>
                  <div className="text-[11px] text-[#5c5758]">
                    Abrir câmera direto na tela do aplicativo
                  </div>
                </div>
              </button>

              <label className="btn-glass flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-left text-[#1b191a]">
                <ImageIcon className="h-4 w-4 shrink-0 text-[#5c5758]" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold">Galeria</div>
                  <div className="text-[11px] text-[#5c5758]">
                    Escolher fotos salvas no celular
                  </div>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingPhoto}
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {cameraOpen && (
        <CameraCaptureModal
          onClose={() => setCameraOpen(false)}
          onCapture={(file) => {
            setCameraOpen(false);
            void processPhotoFiles([file]);
          }}
          onSelectFiles={(files) => {
            setCameraOpen(false);
            void processPhotoFiles(files);
          }}
        />
      )}
    </form>
  );
}
