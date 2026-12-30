import { beforeAll, describe, expect, it } from "vitest";
import { createWarrantySeal, verifyWarrantySeal } from "@/lib/warranty";
import type { ServiceOrder } from "@/types/os";
import { TEST_SIGNING_SECRET } from "./support/legacy-seal";
import { buildSignedFields, EXPIRES_AT, ISSUED_AT, signStoredSeal } from "./support/stored-orders";

beforeAll(() => {
  process.env.WARRANTY_SIGNING_SECRET = TEST_SIGNING_SECRET;
});

const SHOP = { name: "Loja Antiga", document: "11.111.111/0001-11" };
const RENAMED = { name: "Loja Nova", document: "22.222.222/0001-22" };

const ORDER: ServiceOrder = {
  ...buildSignedFields("abcdefgh2345"),
  items: [{ id: "0", description: "Troca", quantity: 2, unitPrice: 50 }],
  id: "os-1",
  createdAt: ISSUED_AT,
  updatedAt: ISSUED_AT,
  status: "pronta",
  customerPhone: "",
  reportedIssue: "Não liga",
  paid: false,
};

function sealedWith(shop: { name: string; document: string }): ServiceOrder {
  return { ...ORDER, warrantySeal: createWarrantySeal(ORDER, shop) };
}

describe("selo", () => {
  it("comp. 5 e N1: assinatura, código e expiresAt são os de antes da tarefa", () => {
    const seal = createWarrantySeal(ORDER, SHOP);

    expect(seal).toMatchObject(signStoredSeal("abcdefgh2345", SHOP));
    expect(seal.expiresAt).toBe(EXPIRES_AT);
  });

  it.each([
    ["com documento", SHOP, "Loja Antiga", "11.111.111/0001-11"],
    ["sem documento", { name: "Loja Antiga", document: "" }, "Loja Antiga", ""],
  ])("comp. 11: grava nome e documento da loja, %s", (_case, shop, shopName, shopDocument) => {
    const seal = createWarrantySeal(ORDER, shop);

    expect(seal).toMatchObject({ shopName, shopDocument });
  });

  it.each([
    ["com documento", SHOP],
    ["com documento vazio", { name: "Loja Antiga", document: "" }],
  ])("comp. 12: selo com shopName verifica depois da troca da loja, %s", (_case, shop) => {
    expect(verifyWarrantySeal(sealedWith(shop), RENAMED)).toBe(true);
  });

  it.each([
    ["nos dados atuais iguais aos assinados", SHOP, true],
    ["depois da troca da loja", RENAMED, false],
  ])("comp. 12: selo antigo, sem shopName, usa os dados atuais: %s", (_case, current, expected) => {
    const order = { ...ORDER, warrantySeal: signStoredSeal("abcdefgh2345", SHOP) };

    expect(verifyWarrantySeal(order, current)).toBe(expected);
  });

  it.each<[string, Partial<ServiceOrder>]>([
    ["no nome", { customerName: "Outro" }],
    ["no item", { itemTitle: "Celular" }],
    ["no valor", { items: [{ id: "0", description: "Troca", quantity: 2, unitPrice: 51 }] }],
  ])("N4: alteração %s não passa, em selo novo nem antigo", (_case, change) => {
    const legacy = { ...ORDER, warrantySeal: signStoredSeal("abcdefgh2345", SHOP) };

    expect(verifyWarrantySeal({ ...sealedWith(SHOP), ...change }, SHOP)).toBe(false);
    expect(verifyWarrantySeal({ ...legacy, ...change }, SHOP)).toBe(false);
  });
});
