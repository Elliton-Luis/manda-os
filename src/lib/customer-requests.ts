import { readFailure, sendJson, sendRequest } from "@/lib/order-requests";
import { Customer } from "@/types/os";

const LOAD_CUSTOMERS_MESSAGE = "Não foi possível carregar os clientes.";
const SAVE_CUSTOMER_MESSAGE = "Não foi possível salvar o cliente.";

export async function fetchCustomers(): Promise<Customer[]> {
  const response = await sendRequest("/api/customers", { cache: "no-store" });
  if (!response.ok) {
    throw await readFailure(response, LOAD_CUSTOMERS_MESSAGE);
  }
  const body = (await response.json()) as { customers: Customer[] };
  return body.customers;
}

export async function sendCustomerUpdate(
  customerId: string,
  changes: Partial<{ name: string; phone: string; notes: string }>
): Promise<Customer> {
  const body = await sendJson<{ customer: Customer }>(
    `/api/customers/${encodeURIComponent(customerId)}`,
    "PATCH",
    changes,
    SAVE_CUSTOMER_MESSAGE
  );
  return body.customer;
}
