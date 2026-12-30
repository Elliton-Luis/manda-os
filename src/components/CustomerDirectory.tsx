"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { CustomerCard } from "@/components/CustomerCard";
import { Pagination } from "@/components/Pagination";
import { useCustomers } from "@/components/useCustomers";
import { useOS } from "@/context/OSContext";
import { searchCustomers } from "@/lib/customer-search";
import { Customer, ServiceOrder } from "@/types/os";

const PAGE_SIZE = 10;

function useOrdersByCustomer(): Map<string, ServiceOrder[]> {
  const { orders } = useOS();
  return useMemo(() => {
    const byCustomer = new Map<string, ServiceOrder[]>();
    const newestFirst = [...orders].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    for (const order of newestFirst) {
      if (!order.customerId) continue;
      const history = byCustomer.get(order.customerId) ?? [];
      byCustomer.set(order.customerId, [...history, order]);
    }
    return byCustomer;
  }, [orders]);
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="glass-card rounded-xl p-8 text-center text-sm text-[#5c5758]">
      {children}
    </p>
  );
}

function CustomerSearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#858081]" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Buscar cliente"
        placeholder="Buscar por nome ou WhatsApp..."
        className="glass-input w-full rounded-lg py-2.5 pl-10 pr-4 text-sm"
      />
    </div>
  );
}

function IncompleteOrdersNotice() {
  const { ordersIncomplete } = useOS();
  if (!ordersIncomplete) return null;

  return (
    <p
      role="alert"
      className="rounded-lg bg-[#f5e6e8]/85 px-3.5 py-2.5 text-xs font-medium text-[#7d434a]"
    >
      Não foi possível carregar todas as ordens. Atualize a página.
    </p>
  );
}

function CustomerList({ customers, onSaved }: {
  customers: Customer[];
  onSaved: (customer: Customer) => void;
}) {
  const ordersByCustomer = useOrdersByCustomer();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const found = searchCustomers(customers, search);
  const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;

  return (
    <section className="mt-5 space-y-2.5">
      <IncompleteOrdersNotice />
      <CustomerSearchInput
        value={search}
        onChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
      />
      {found.length === 0 && <Notice>Nenhum cliente encontrado.</Notice>}
      {found.slice(start, start + PAGE_SIZE).map((customer) => (
        <CustomerCard
          key={customer.id}
          customer={customer}
          orders={ordersByCustomer.get(customer.id) ?? []}
          onSaved={onSaved}
        />
      ))}
      <Pagination
        page={safePage}
        totalPages={totalPages}
        totalLabel={`${found.length} clientes`}
        onChange={setPage}
      />
    </section>
  );
}

export function CustomerDirectory() {
  const { customers, failed, replaceCustomer } = useCustomers();

  if (!customers) {
    return (
      <div className="mt-5">
        <Notice>
          {failed
            ? "Não foi possível carregar os clientes. Atualize a página."
            : "Carregando..."}
        </Notice>
      </div>
    );
  }
  if (customers.length === 0) {
    return (
      <div className="mt-5">
        <Notice>
          Seus clientes aparecem aqui quando você cria a primeira OS.
        </Notice>
      </div>
    );
  }
  return <CustomerList customers={customers} onSaved={replaceCustomer} />;
}
