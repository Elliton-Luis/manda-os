"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CustomerDetails } from "@/components/CustomerDetails";
import { useOS } from "@/context/OSContext";
import { toNationalPhoneDigits } from "@/lib/customer-search";
import { formatPhoneInput } from "@/lib/format";
import { Customer, ServiceOrder } from "@/types/os";

function CardHeader({
  customer,
  orderCount,
  open,
  onToggle,
}: {
  customer: Customer;
  orderCount: number | null;
  open: boolean;
  onToggle: () => void;
}) {
  const phone = formatPhoneInput(toNationalPhoneDigits(customer.phone));

  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 p-4 text-left sm:px-5"
    >
      <span className="min-w-0">
        <span className="block truncate text-base font-semibold tracking-tight text-[#1b191a]">
          {customer.name}
        </span>
        <span className="block text-xs text-[#5c5758]">
          {phone || "Sem WhatsApp"}
          {orderCount !== null && ` · ${orderCount} OS`}
        </span>
      </span>
      <ChevronDown
        className={`h-4 w-4 shrink-0 text-[#858081] transition-transform ${
          open ? "rotate-180" : ""
        }`}
      />
    </button>
  );
}

export function CustomerCard({
  customer,
  orders,
  onSaved,
}: {
  customer: Customer;
  orders: ServiceOrder[];
  onSaved: (customer: Customer) => void;
}) {
  const [open, setOpen] = useState(false);
  const { hydrated } = useOS();

  return (
    <div className="glass-card rounded-xl">
      <CardHeader
        customer={customer}
        orderCount={hydrated ? orders.length : null}
        open={open}
        onToggle={() => setOpen((v) => !v)}
      />
      {open && (
        <div className="border-t border-[#1b191a]/[0.06] px-4 pb-4 pt-3 sm:px-5">
          <CustomerDetails customer={customer} orders={orders} onSaved={onSaved} />
        </div>
      )}
    </div>
  );
}
