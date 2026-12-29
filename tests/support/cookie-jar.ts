export interface StoredCookie {
  value: string;
  options: Record<string, unknown>;
}

export const cookieJar = new Map<string, StoredCookie>();

const cookieStore = {
  get(name: string) {
    const stored = cookieJar.get(name);
    return stored ? { name, value: stored.value } : undefined;
  },
  getAll() {
    return [...cookieJar].map(([name, stored]) => ({ name, value: stored.value }));
  },
  has(name: string) {
    return cookieJar.has(name);
  },
  set(first: string | Record<string, unknown>, value?: string, options?: Record<string, unknown>) {
    if (typeof first === "string") {
      cookieJar.set(first, { value: String(value), options: { ...options } });
      return;
    }
    const { name, value: objectValue, ...rest } = first;
    cookieJar.set(String(name), { value: String(objectValue), options: rest });
  },
  delete(name: string) {
    cookieJar.delete(name);
  },
};

/** Dublê de `next/headers`: `vi.mock("next/headers", async () => (await import(...)).nextHeadersDouble)`. */
export const nextHeadersDouble = {
  cookies: async () => cookieStore,
  headers: async () => new Headers(),
};
