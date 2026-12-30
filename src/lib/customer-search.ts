import { Customer } from "@/types/os";

const MIN_PHONE_QUERY_DIGITS = 3;

export function normalizeCustomerName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Só os dígitos, sem o 55 do país. */
export function toNationalPhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const hasCountryCode =
    digits.startsWith("55") && (digits.length === 12 || digits.length === 13);
  return hasCountryCode ? digits.slice(2) : digits;
}

export function compareCustomersByName(a: Customer, b: Customer): number {
  return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
}

export function searchCustomers(
  customers: Customer[],
  query: string
): Customer[] {
  const text = normalizeCustomerName(query);
  if (!text) return customers;
  const digits = query.replace(/\D/g, "");
  const searchesPhone = digits.length >= MIN_PHONE_QUERY_DIGITS;

  return customers.filter(
    (customer) =>
      normalizeCustomerName(customer.name).includes(text) ||
      (searchesPhone && customer.phone.replace(/\D/g, "").includes(digits))
  );
}
