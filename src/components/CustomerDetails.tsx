"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus } from "lucide-react";
import { CustomerEditForm } from "@/components/CustomerEditForm";
import { calculateTotal, formatCurrency, formatOrderNumber } from "@/lib/format";
import { Customer, ORDER_STATUS_META, ServiceOrder } from "@/types/os";

function HistoryRow({ order }: { order: ServiceOrder }) {
  const meta = ORDER_STATUS_META[order.status];

  return (
    <li>
      <Link
        href={`/os/${order.id}`}
        className="flex items-center justify-between gap-3 rounded-lg bg-[#1b191a]/[0.03] px-3 py-2 transition hover:bg-[#1b191a]/[0.07]"
      >
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-[#1b191a]">
            {formatOrderNumber(order.number)} · {order.itemTitle}
          </p>
          <p className="text-[11px] text-[#858081]">
            {meta.shortLabel} ·{" "}
            {new Date(order.createdAt).toLocaleDateString("pt-BR")}
          </p>
        </div>
        <span className="shrink-0 text-xs font-semibold text-[#1b191a]">
          {formatCurrency(calculateTotal(order))}
        </span>
      </Link>
    </li>
  );
}

function CustomerActions({
  customerId,
  onEdit,
}: {
  customerId: string;
  onEdit: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onEdit}
        className="btn-glass inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium"
      >
        <Pencil className="h-3.5 w-3.5" />
        Editar
      </button>
      <Link
        href={`/nova?cliente=${encodeURIComponent(customerId)}`}
        className="btn-ink inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
      >
        <Plus className="h-3.5 w-3.5" />
        Nova OS
      </Link>
    </div>
  );
}

interface CustomerDetailsProps {
  customer: Customer;
  orders: ServiceOrder[];
  onSaved: (customer: Customer) => void;
}

export function CustomerDetails({
  customer,
  orders,
  onSaved,
}: CustomerDetailsProps) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <CustomerEditForm
        customer={customer}
        onCancel={() => setEditing(false)}
        onSaved={(saved) => {
          onSaved(saved);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <div className="space-y-3">
      {customer.notes && (
        <p className="whitespace-pre-line break-words text-xs text-[#5c5758]">
          {customer.notes}
        </p>
      )}
      <CustomerActions customerId={customer.id} onEdit={() => setEditing(true)} />
      <ul className="space-y-1.5">
        {orders.map((order) => (
          <HistoryRow key={order.id} order={order} />
        ))}
      </ul>
    </div>
  );
}
