let nextClient = 0;

/** Cada pedido usa um IP próprio, para o limite de requisições não interferir. */
export function jsonRequest(method: string, body?: unknown, path = "/api"): Request {
  nextClient += 1;
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "Content-Type": "application/json", "x-real-ip": `10.0.0.${nextClient}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function routeFor<Key extends "id" | "code">(key: Key, value: string) {
  return { params: Promise.resolve({ [key]: value } as Record<Key, string>) };
}
