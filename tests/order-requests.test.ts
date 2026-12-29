import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendOrderDeletion, sendOrderUpdate, sendShopUpdate } from "@/lib/order-requests";
import type { ShopProfile } from "@/types/os";

const PROFILE: ShopProfile = {
  name: "Oficina",
  tagline: "",
  phone: "",
  address: "",
  document: "",
  defaultWarrantyDays: 90,
  terms: "",
  accentColor: "slate",
  technicians: ["Ana"],
};

const fetchDouble = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchDouble.mockReset();
  vi.stubGlobal("fetch", fetchDouble);
});

afterEach(() => vi.unstubAllGlobals());

function answer(status: number, body: string): void {
  fetchDouble.mockResolvedValue(new Response(body, { status }));
}

function sentRequest() {
  expect(fetchDouble).toHaveBeenCalledTimes(1);
  const [url, init] = fetchDouble.mock.calls[0];
  return {
    url: String(url),
    method: init?.method,
    contentType: new Headers(init?.headers).get("content-type"),
    body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
  };
}

const CALLS = [
  {
    name: "sendOrderUpdate",
    send: () => sendOrderUpdate("os-1", { paid: true }),
    fallback: "Não foi possível salvar a OS.",
  },
  {
    name: "sendOrderDeletion",
    send: () => sendOrderDeletion("os-1"),
    fallback: "Não foi possível excluir a OS.",
  },
  {
    name: "sendShopUpdate",
    send: () => sendShopUpdate(PROFILE),
    fallback: "Não foi possível salvar os dados da loja.",
  },
];

describe("sendOrderUpdate", () => {
  it("comp. 1: faz PATCH com o id codificado e devolve order", async () => {
    answer(200, JSON.stringify({ order: { id: "a/b ?#", number: 1001 } }));

    const order = await sendOrderUpdate("a/b ?#", { customerName: "Bia" });

    expect(order).toEqual({ id: "a/b ?#", number: 1001 });
    expect(sentRequest()).toEqual({
      url: "/api/orders/a%2Fb%20%3F%23",
      method: "PATCH",
      contentType: expect.stringContaining("application/json"),
      body: { customerName: "Bia" },
    });
  });

  it("comp. 2 e 3: undefined presente vira null e chave ausente fica ausente", async () => {
    answer(200, JSON.stringify({ order: {} }));

    await sendOrderUpdate("os-1", {
      itemDetails: undefined,
      assignedTo: undefined,
      technicalNotes: "",
      discount: 0,
      paid: false,
    });

    expect(sentRequest().body).toStrictEqual({
      itemDetails: null,
      assignedTo: null,
      technicalNotes: "",
      discount: 0,
      paid: false,
    });
  });

  it("comp. 2: undefined abaixo do primeiro nível não vira null", async () => {
    answer(200, JSON.stringify({ order: {} }));
    const item = { id: "1", description: "Troca", quantity: 1, unitPrice: 10, note: undefined };

    await sendOrderUpdate("os-1", { items: [item] });

    expect(sentRequest().body).toStrictEqual({
      items: [{ id: "1", description: "Troca", quantity: 1, unitPrice: 10 }],
    });
  });

  it("N3: photos undefined presente vai como null", async () => {
    answer(200, JSON.stringify({ order: {} }));

    await sendOrderUpdate("os-1", { photos: undefined });

    expect(sentRequest().body).toStrictEqual({ photos: null });
  });
});

describe("sendOrderDeletion", () => {
  it("comp. 4: faz DELETE com o id codificado e termina sem valor", async () => {
    answer(200, JSON.stringify({ ok: true }));

    const result = await sendOrderDeletion("a/b ?#");

    expect(result).toBeUndefined();
    expect(sentRequest()).toMatchObject({ url: "/api/orders/a%2Fb%20%3F%23", method: "DELETE" });
  });

  it.each([
    ["JSON", JSON.stringify({ error: "Ordem não encontrada." })],
    ["sem JSON", "<html>"],
  ])("comp. 5: 404 (%s) termina sem erro", async (_kind, body) => {
    answer(404, body);

    await expect(sendOrderDeletion("os-1")).resolves.toBeUndefined();
  });
});

describe("sendShopUpdate", () => {
  it("comp. 6: faz PUT do perfil e devolve shop", async () => {
    answer(200, JSON.stringify({ shop: { ...PROFILE, name: "Oficina Nova" } }));

    const shop = await sendShopUpdate(PROFILE);

    expect(shop).toEqual({ ...PROFILE, name: "Oficina Nova" });
    expect(sentRequest()).toEqual({
      url: "/api/shop",
      method: "PUT",
      contentType: expect.stringContaining("application/json"),
      body: PROFILE,
    });
  });
});

describe("falhas", () => {
  it.each(CALLS)("comp. 7: $name lança o texto de error", async ({ send }) => {
    answer(500, JSON.stringify({ error: "Erro do servidor." }));

    await expect(send()).rejects.toThrow(new Error("Erro do servidor."));
  });

  it("comp. 7: editar OS já excluída mostra a mensagem do 404", async () => {
    answer(404, JSON.stringify({ error: "Ordem não encontrada." }));

    await expect(sendOrderUpdate("os-1", { paid: true })).rejects.toThrow(
      new Error("Ordem não encontrada."),
    );
  });

  it("comp. 7: status 299 é sucesso", async () => {
    answer(299, JSON.stringify({ order: { id: "os-1" } }));

    await expect(sendOrderUpdate("os-1", {})).resolves.toEqual({ id: "os-1" });
  });

  it("comp. 7: status 300 é falha", async () => {
    answer(300, JSON.stringify({ error: "Fora da faixa." }));

    await expect(sendOrderUpdate("os-1", {})).rejects.toThrow(new Error("Fora da faixa."));
  });

  const UNUSABLE_BODIES = [
    { kind: "sem JSON", body: "<html>" },
    { kind: "corpo vazio", body: "" },
    { kind: "JSON null", body: "null" },
    { kind: "sem error", body: "{}" },
    { kind: "error vazio", body: '{"error":""}' },
    { kind: "error que não é texto", body: '{"error":{"code":1}}' },
  ];

  describe.each(CALLS)("comp. 8: $name", ({ send, fallback }) => {
    it.each(UNUSABLE_BODIES)("usa a mensagem padrão com $kind", async ({ body }) => {
      answer(500, body);

      await expect(send()).rejects.toThrow(new Error(fallback));
    });
  });

  it.each(CALLS)("comp. 9: $name sem conexão", async ({ send }) => {
    fetchDouble.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(send()).rejects.toThrow(
      new Error("Sem conexão. Verifique a internet e tente novamente."),
    );
  });
});
