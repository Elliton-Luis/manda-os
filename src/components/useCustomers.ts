"use client";

import { useCallback, useEffect, useState } from "react";
import { useOS } from "@/context/OSContext";
import { fetchCustomers } from "@/lib/customer-requests";
import { compareCustomersByName } from "@/lib/customer-search";
import { Customer } from "@/types/os";

/** Clientes da loja. Sem banco não há cadastro: a lista fica `null`. */
export function useCustomers() {
  const { hydrated, dbConfigured, user } = useOS();
  const enabled = dbConfigured && Boolean(user);
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchCustomers()
      .then((loaded) => {
        if (!active) return;
        setCustomers(loaded);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  const replaceCustomer = useCallback((saved: Customer) => {
    setCustomers((list) =>
      (list ?? [])
        .map((customer) => (customer.id === saved.id ? saved : customer))
        .sort(compareCustomersByName)
    );
  }, []);

  // Antes de o contexto carregar, ainda não se sabe se há cadastro.
  const loading = !customers && !failed && (!hydrated || enabled);

  return { customers, loading, failed, replaceCustomer };
}
