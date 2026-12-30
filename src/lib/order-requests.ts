import { ServiceOrder, ShopProfile } from "@/types/os";

type OrderChanges = Partial<
  Omit<ServiceOrder, "id" | "number" | "createdAt" | "updatedAt">
>;

const OFFLINE_MESSAGE =
  "Sem conexão. Verifique a internet e tente novamente.";
const SAVE_ORDER_MESSAGE = "Não foi possível salvar a OS.";
const DELETE_ORDER_MESSAGE = "Não foi possível excluir a OS.";
const SAVE_SHOP_MESSAGE = "Não foi possível salvar os dados da loja.";

export async function sendRequest(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error(OFFLINE_MESSAGE);
  }
}

export async function readFailure(
  response: Response,
  defaultMessage: string
): Promise<Error> {
  const body = (await response.json().catch(() => null)) as {
    error?: unknown;
  } | null;
  const message = body?.error;
  return new Error(
    typeof message === "string" && message ? message : defaultMessage
  );
}

export async function sendJson<Body>(
  url: string,
  method: "PATCH" | "PUT",
  payload: unknown,
  defaultMessage: string
): Promise<Body> {
  const response = await sendRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await readFailure(response, defaultMessage);
  return (await response.json().catch(() => {
    throw new Error(defaultMessage);
  })) as Body;
}

// JSON.stringify descarta `undefined`; o servidor só apaga um campo com `null`.
function markClearedFields(changes: OrderChanges) {
  return Object.fromEntries(
    Object.entries(changes).map(([key, value]) => [
      key,
      value === undefined ? null : value,
    ])
  );
}

interface OrdersPage {
  orders: ServiceOrder[];
  nextCursor: string | null;
}

async function fetchOrdersPage(
  cursor: string | null
): Promise<OrdersPage | null> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const response = await fetch(`/api/orders${query}`, { cache: "no-store" });
  if (!response.ok) return null;
  return (await response.json()) as OrdersPage;
}

/** Lê todas as páginas; se uma página depois da primeira falhar, devolve as já lidas. */
export async function fetchAllOrders(): Promise<{
  orders: ServiceOrder[];
  incomplete: boolean;
}> {
  const firstPage = await fetchOrdersPage(null);
  if (!firstPage) return { orders: [], incomplete: false };

  const orders = [...(firstPage.orders || [])];
  let cursor = firstPage.nextCursor;
  while (cursor) {
    const page = await fetchOrdersPage(cursor).catch(() => null);
    if (!page) return { orders, incomplete: true };
    orders.push(...page.orders);
    cursor = page.nextCursor;
  }
  return { orders, incomplete: false };
}

export async function sendOrderUpdate(
  orderId: string,
  changes: OrderChanges
): Promise<ServiceOrder> {
  const body = await sendJson<{ order: ServiceOrder }>(
    `/api/orders/${encodeURIComponent(orderId)}`,
    "PATCH",
    markClearedFields(changes),
    SAVE_ORDER_MESSAGE
  );
  return body.order;
}

export async function sendOrderDeletion(orderId: string): Promise<void> {
  const response = await sendRequest(
    `/api/orders/${encodeURIComponent(orderId)}`,
    { method: "DELETE" }
  );
  if (response.ok || response.status === 404) return;
  throw await readFailure(response, DELETE_ORDER_MESSAGE);
}

export async function sendShopUpdate(
  profile: ShopProfile
): Promise<ShopProfile> {
  const body = await sendJson<{ shop: ShopProfile }>(
    "/api/shop",
    "PUT",
    profile,
    SAVE_SHOP_MESSAGE
  );
  return body.shop;
}
