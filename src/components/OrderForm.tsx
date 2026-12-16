"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, Save, Trash2 } from "lucide-react";
import { useOS } from "@/context/OSContext";
import {
  ACCENT_THEMES,
  ORDER_STATUS_META,
  OrderItem,
  OrderStatus,
  ServiceOrder,
} from "@/types/os";
import { calculateSubtotal, calculateTotal, formatCurrency } from "@/lib/format";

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
  const theme = ACCENT_THEMES[shop.accentColor] || ACCENT_THEMES.blue;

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

  const subtotal = calculateSubtotal({ items });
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
        description: item.description.trim() || "Serviço executado",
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
        `Tem certeza que deseja excluir a OS #${existingOrder.number}?`
      )
    ) {
      deleteOrder(existingOrder.id);
      router.push("/");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={existingOrder ? `/os/${existingOrder.id}` : "/"}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Link>

        {existingOrder && (
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Excluir OS
          </button>
        )}
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {existingOrder
            ? `Editar OS #${String(existingOrder.number).padStart(4, "0")}`
            : "Nova Ordem de Serviço"}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Preencha o essencial em poucos segundos e envie o comprovante direto
          no WhatsApp do cliente.
        </p>
      </div>

      {/* 1. Cliente */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          1. Dados do Cliente
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Nome do cliente *
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Ex: João da Silva"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              WhatsApp do cliente
            </label>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="(11) 99999-9999"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
        </div>
      </section>

      {/* 2. Item / Serviço */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          2. Equipamento ou Serviço
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Equipamento / Item / Serviço *
            </label>
            <input
              type="text"
              required
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="Ex: iPhone 13, Notebook Dell, Honda Civic, Ar-condicionado..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Detalhes (cor, série, placa, acessórios)
            </label>
            <input
              type="text"
              value={itemDetails}
              onChange={(e) => setItemDetails(e.target.value)}
              placeholder="Ex: Cor preta, com carregador"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">
              Defeito relatado / Solicitação *
            </label>
            <textarea
              required
              rows={2}
              value={reportedIssue}
              onChange={(e) => setReportedIssue(e.target.value)}
              placeholder="Descreva o problema relatado ou o serviço solicitado pelo cliente..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">
              Diagnóstico / Serviço executado (opcional)
            </label>
            <textarea
              rows={2}
              value={technicalNotes}
              onChange={(e) => setTechnicalNotes(e.target.value)}
              placeholder="Observações técnicas ou resumo do que será/foi feito..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
        </div>
      </section>

      {/* 3. Valores e Peças */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            3. Serviços, Peças e Valores
          </h2>
          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar item
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="grid grid-cols-12 items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
            >
              <div className="col-span-12 sm:col-span-6">
                <label className="block text-xs font-medium text-slate-600">
                  Descrição {idx + 1}
                </label>
                <input
                  type="text"
                  value={item.description}
                  onChange={(e) =>
                    updateItem(item.id, { description: e.target.value })
                  }
                  placeholder="Ex: Mão de obra, troca de tela, peça..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400"
                />
              </div>
              <div className="col-span-4 sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600">
                  Qtd
                </label>
                <input
                  type="number"
                  min={1}
                  value={item.quantity}
                  onChange={(e) =>
                    updateItem(item.id, {
                      quantity: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400"
                />
              </div>
              <div className="col-span-6 sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600">
                  Valor unit. (R$)
                </label>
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
                  placeholder="0,00"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400"
                />
              </div>
              <div className="col-span-2 sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  disabled={items.length <= 1}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                  title="Remover item"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:w-44">
            <label className="block text-xs font-medium text-slate-600">
              Desconto (R$)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={discount || ""}
              onChange={(e) => setDiscount(Number(e.target.value) || 0)}
              placeholder="0,00"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400"
            />
          </div>

          <div className="rounded-xl bg-slate-50 px-4 py-3 text-right">
            <p className="text-xs text-slate-500">
              Subtotal: {formatCurrency(subtotal)}
            </p>
            <p className="text-lg font-bold text-slate-900">
              Total: {formatCurrency(total)}
            </p>
          </div>
        </div>
      </section>

      {/* 4. Status, Prazo e Pagamento */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          4. Status, Prazo e Pagamento
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Status inicial
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-slate-400"
            >
              {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                <option key={st} value={st}>
                  {ORDER_STATUS_META[st].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Previsão de entrega
            </label>
            <input
              type="date"
              value={estimatedDelivery}
              onChange={(e) => setEstimatedDelivery(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Garantia (dias)
            </label>
            <input
              type="number"
              min={0}
              value={warrantyDays}
              onChange={(e) => setWarrantyDays(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-slate-400"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={paid}
              onChange={(e) => setPaid(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Serviço já pago
          </label>

          {paid && (
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none"
            >
              <option value="PIX">PIX</option>
              <option value="Cartão de Crédito">Cartão de Crédito</option>
              <option value="Cartão de Débito">Cartão de Débito</option>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Transferência">Transferência</option>
            </select>
          )}
        </div>
      </section>

      <div className="flex items-center justify-end gap-3 pb-8">
        <Link
          href={existingOrder ? `/os/${existingOrder.id}` : "/"}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancelar
        </Link>
        <button
          type="submit"
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-sm transition ${theme.primaryBtn}`}
        >
          <Save className="h-4 w-4" />
          {existingOrder ? "Salvar alterações" : "Criar OS e gerar comprovante"}
        </button>
      </div>
    </form>
  );
}
