"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Plus, Trash2 } from "lucide-react";
import { useOS } from "@/context/OSContext";
import {
  ORDER_STATUS_META,
  OrderItem,
  OrderStatus,
  ServiceOrder,
} from "@/types/os";
import { calculateTotal, formatCurrency } from "@/lib/format";

interface OrderFormProps {
  existingOrder?: ServiceOrder;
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

export function OrderForm({ existingOrder }: OrderFormProps) {
  const router = useRouter();
  const { shop, createOrder, updateOrder, deleteOrder } = useOS();

  const [customerName, setCustomerName] = useState(
    existingOrder?.customerName ?? ""
  );
  const [customerPhone, setCustomerPhone] = useState(
    existingOrder?.customerPhone ?? ""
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
    existingOrder?.paymentMethod ?? "PIX"
  );
  const [items, setItems] = useState<OrderItem[]>(
    existingOrder?.items?.length ? existingOrder.items : [INITIAL_EMPTY_ITEM]
  );

  const [showAdvanced, setShowAdvanced] = useState(Boolean(existingOrder));

  const total = calculateTotal({ items, discount });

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

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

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
      paymentMethod: paid ? paymentMethod : undefined,
      items: cleanedItems,
    };

    if (existingOrder) {
      updateOrder(existingOrder.id, payload);
      router.push(`/os/${existingOrder.id}`);
    } else {
      const created = createOrder(payload);
      router.push(`/os/${created.id}?criada=1`);
    }
  }

  function handleDelete() {
    if (!existingOrder) return;
    if (
      window.confirm(
        `Deseja excluir a OS #${existingOrder.number}?`
      )
    ) {
      deleteOrder(existingOrder.id);
      router.push("/");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href={existingOrder ? `/os/${existingOrder.id}` : "/"}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#625658] transition hover:bg-[#1e1819]/[0.05] hover:text-[#1e1819]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </Link>

        {existingOrder && (
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#625658] transition hover:bg-[#1e1819]/[0.06] hover:text-[#1e1819]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Excluir
          </button>
        )}
      </div>

      <h1 className="px-1 text-2xl font-semibold tracking-tight text-[#1e1819]">
        {existingOrder
          ? `Editar OS #${String(existingOrder.number).padStart(4, "0")}`
          : "Nova ordem"}
      </h1>

      {/* Essencial: Cliente + Serviço + Valor */}
      <section className="glass-card space-y-5 rounded-3xl p-5 sm:p-6">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#625658]">
              Cliente *
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nome do cliente"
              className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#625658]">
              WhatsApp
            </label>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="(11) 99999-9999"
              className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="space-y-3.5 border-t border-[#1e1819]/[0.06] pt-5">
          <div>
            <label className="block text-xs font-medium text-[#625658]">
              Item ou serviço *
            </label>
            <input
              type="text"
              required
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="Ex: iPhone 13, Notebook Dell, Ar-condicionado..."
              className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#625658]">
              Descrição / defeito *
            </label>
            <textarea
              required
              rows={2}
              value={reportedIssue}
              onChange={(e) => setReportedIssue(e.target.value)}
              placeholder="O que precisa ser feito?"
              className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-[#1e1819]/[0.06] pt-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#625658]">Valores</span>
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[#625658] transition hover:bg-[#1e1819]/[0.05] hover:text-[#1e1819]"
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
                  value={item.description}
                  onChange={(e) =>
                    updateItem(item.id, { description: e.target.value })
                  }
                  placeholder="Serviço ou peça"
                  className="glass-input col-span-7 rounded-2xl px-3.5 py-2.5 text-sm sm:col-span-7"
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
                  className="glass-input col-span-4 rounded-2xl px-3.5 py-2.5 text-right text-sm sm:col-span-4"
                />
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    disabled={items.length <= 1}
                    className="rounded-full p-2 text-[#8c7f81] transition hover:bg-[#1e1819]/[0.06] hover:text-[#1e1819] disabled:opacity-25"
                    aria-label="Remover item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[#8c7f81]">Total estimado</span>
            <span className="text-lg font-semibold text-[#1e1819]">
              {formatCurrency(total)}
            </span>
          </div>
        </div>
      </section>

      {/* Mais opções (escondidas por padrão) */}
      <section className="glass-panel rounded-3xl">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-xs font-medium text-[#625658] transition hover:text-[#1e1819]"
        >
          <span>Mais opções (detalhes, prazo, garantia, desconto, pago)</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${
              showAdvanced ? "rotate-180" : ""
            }`}
          />
        </button>

        {showAdvanced && (
          <div className="space-y-4 border-t border-[#1e1819]/[0.06] px-5 pb-5 pt-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#625658]">
                  Detalhes do item
                </label>
                <input
                  type="text"
                  value={itemDetails}
                  onChange={(e) => setItemDetails(e.target.value)}
                  placeholder="Cor, série, placa, acessórios..."
                  className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#625658]">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                  className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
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
              <label className="block text-xs font-medium text-[#625658]">
                Diagnóstico / observação técnica
              </label>
              <textarea
                rows={2}
                value={technicalNotes}
                onChange={(e) => setTechnicalNotes(e.target.value)}
                placeholder="Resumo do que será ou foi executado"
                className="glass-input mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#625658]">
                  Previsão
                </label>
                <input
                  type="date"
                  value={estimatedDelivery}
                  onChange={(e) => setEstimatedDelivery(e.target.value)}
                  className="glass-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#625658]">
                  Garantia (dias)
                </label>
                <input
                  type="number"
                  min={0}
                  value={warrantyDays}
                  onChange={(e) => setWarrantyDays(Number(e.target.value) || 0)}
                  className="glass-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#625658]">
                  Desconto (R$)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discount || ""}
                  onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                  placeholder="0,00"
                  className="glass-input mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#4a3f41]">
                <input
                  type="checkbox"
                  checked={paid}
                  onChange={(e) => setPaid(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#231b1d]"
                />
                Já foi pago
              </label>

              {paid && (
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="glass-input rounded-full px-3.5 py-1.5 text-xs"
                >
                  <option value="PIX">PIX</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Cartão de Débito">Cartão de Débito</option>
                  <option value="Dinheiro">Dinheiro</option>
                </select>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="flex items-center justify-end gap-2.5 pt-2 pb-10">
        <Link
          href={existingOrder ? `/os/${existingOrder.id}` : "/"}
          className="btn-glass rounded-full px-5 py-2.5 text-sm font-medium"
        >
          Cancelar
        </Link>
        <button
          type="submit"
          className="btn-ink rounded-full px-6 py-2.5 text-sm font-semibold"
        >
          {existingOrder ? "Salvar" : "Criar OS"}
        </button>
      </div>
    </form>
  );
}
