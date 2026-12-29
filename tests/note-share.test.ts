import { afterEach, describe, expect, it, vi } from "vitest";
import { canSendOrderLink, buildWhatsAppMessage } from "@/lib/format";
import { approveSharedOrder, fetchSharedOrder, unlockSharedOrder } from "@/lib/share";
import type { ServiceOrder, ShopProfile } from "@/types/os";

const CODE = "abcdefgh2345";
const LINK = `https://mandaos.invalid/os/${CODE}`;
const LINK_HINT = "Para abrir, digite os 4 últimos números do seu WhatsApp.";
const VERSION = "2026-12-29T12:00:00.000Z";
const NO_CONNECTION = "Sem conexão. Verifique a internet e tente novamente.";
const LOCKED = { locked: true, canUnlock: true };
const OPEN = { locked: false, order: { number: 1001 } };

afterEach(() => vi.unstubAllGlobals());

function answerWith(response: () => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return response();
  });
  return calls;
}

function failNetwork() {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("fetch failed");
  });
}

function buildOrder(customerPhone: string): ServiceOrder {
  return {
    id: "os-1",
    number: 1001,
    createdAt: "2026-12-29T12:00:00.000Z",
    updatedAt: "2026-12-29T12:00:00.000Z",
    status: "orcamento",
    customerName: "Cliente",
    customerPhone,
    itemTitle: "Notebook",
    reportedIssue: "Não liga",
    items: [],
    discount: 0,
    warrantyDays: 90,
    paid: false,
  };
}

describe("cliente: unlockSharedOrder", () => {
  it("envia os números no corpo, nunca na URL (N4), e devolve o registro aberto", async () => {
    const calls = answerWith(() => Response.json(OPEN));

    const record = await unlockSharedOrder(CODE, "8317");

    expect(record).toEqual(OPEN);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`/api/os/${CODE}/access`);
    expect(calls[0].init?.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ phoneLastDigits: "8317" });
  });
});

describe("comp. 33: approveSharedOrder", () => {
  it("envia a versão da tela", async () => {
    const calls = answerWith(() => Response.json(OPEN));

    await approveSharedOrder(CODE, VERSION);

    expect(calls[0].init?.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ action: "approve", updatedAt: VERSION });
  });
});

describe.each([
  ["unlockSharedOrder", () => unlockSharedOrder(CODE, "8317"), "Não foi possível abrir a nota."],
  ["approveSharedOrder", () => approveSharedOrder(CODE, VERSION), "Não foi possível aprovar o orçamento."],
])("cliente: falhas de %s", (_name, call, fallback) => {
  it("lança a mensagem do servidor", async () => {
    answerWith(() => Response.json({ error: "Mensagem do servidor." }, { status: 429 }));

    await expect(call()).rejects.toBeInstanceOf(Error);
    await expect(call()).rejects.toHaveProperty("message", "Mensagem do servidor.");
  });

  it("sem o campo error, lança a mensagem padrão", async () => {
    answerWith(() => Response.json({}, { status: 500 }));

    await expect(call()).rejects.toBeInstanceOf(Error);
    await expect(call()).rejects.toHaveProperty("message", fallback);
  });

  it("sem rede, lança o aviso de conexão", async () => {
    failNetwork();

    await expect(call()).rejects.toBeInstanceOf(Error);
    await expect(call()).rejects.toHaveProperty("message", NO_CONNECTION);
  });
});

describe("cliente: fetchSharedOrder e approveSharedOrder", () => {
  it("devolvem o registro bloqueado ou aberto", async () => {
    answerWith(() => Response.json(LOCKED));
    const locked = await fetchSharedOrder(CODE);
    answerWith(() => Response.json(OPEN));
    const approved = await approveSharedOrder(CODE, VERSION);

    expect(locked).toEqual(LOCKED);
    expect(approved).toEqual(OPEN);
  });

  it("fetchSharedOrder continua a devolver null na falha", async () => {
    answerWith(() => Response.json({ error: "Ordem não encontrada." }, { status: 404 }));
    const refused = await fetchSharedOrder(CODE);
    failNetwork();
    const offline = await fetchSharedOrder(CODE);

    expect(refused).toBeNull();
    expect(offline).toBeNull();
  });
});

describe("comp. 24: canSendOrderLink", () => {
  it.each([
    ["vazio", "", false],
    ["9 dígitos", "479876583", false],
    ["9 dígitos com máscara", "(47) 9876-583", false],
    ["10 dígitos", "4798765831", true],
    ["11 dígitos com máscara", "(47) 98765-8317", true],
  ])("telefone %s", (_case, phone, expected) => {
    expect(canSendOrderLink(buildOrder(phone))).toBe(expected);
  });
});

describe("comp. 26: mensagem do WhatsApp", () => {
  const shop = { name: "Loja" } as ShopProfile;

  it("com link, avisa na linha depois do link", () => {
    const lines = buildWhatsAppMessage(buildOrder("(47) 98765-8317"), shop, LINK).split("\n");

    expect(lines[lines.indexOf(LINK) + 1]).toBe(LINK_HINT);
  });

  it("sem link, não traz o aviso", () => {
    const message = buildWhatsAppMessage(buildOrder("(47) 98765-8317"), shop);

    expect(message).not.toContain(LINK_HINT);
  });
});
