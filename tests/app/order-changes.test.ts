import { describe, expect, it } from "vitest";
import { pickChangedFields } from "@/lib/order-changes";

interface Fields {
  customerName?: string;
  itemDetails?: string;
  discount?: number;
  paid?: boolean;
  photos?: string[];
  items?: { description: string; unitPrice: number }[];
  cardRates?: Record<string, number>;
}

describe("comp. 19: pickChangedFields", () => {
  it("devolve só as chaves diferentes, com o valor editado", () => {
    const original: Fields = { customerName: "Ana", discount: 10, paid: true };

    const changed = pickChangedFields(original, { customerName: "Bia", discount: 0, paid: true });

    expect(changed).toStrictEqual({ customerName: "Bia", discount: 0 });
  });

  it("sem mudança, compara listas e objetos pelo conteúdo e devolve vazio", () => {
    const original: Fields = {
      photos: ["foto-1"],
      items: [{ description: "Troca", unitPrice: 50 }],
      cardRates: { "2": 3 },
    };

    const changed = pickChangedFields(original, structuredClone(original));

    expect(changed).toStrictEqual({});
  });

  it("mudança dentro de uma lista devolve a lista editada inteira", () => {
    const original: Fields = { items: [{ description: "Troca", unitPrice: 50 }] };
    const items = [{ description: "Troca", unitPrice: 60 }];

    const changed = pickChangedFields(original, { items });

    expect(changed).toStrictEqual({ items });
  });

  it.each<[string, Fields, Fields]>([
    ["ausente no original", {}, { itemDetails: undefined }],
    ["undefined nos dois", { itemDetails: undefined }, { itemDetails: undefined }],
  ])("trata ausente e undefined como iguais: %s", (_case, original, edited) => {
    expect(pickChangedFields(original, edited)).toStrictEqual({});
  });

  it.each<[string, Fields, Fields]>([
    ["texto", { itemDetails: "Prata" }, { itemDetails: undefined }],
    ["texto vazio", { itemDetails: "" }, { itemDetails: undefined }],
    ["zero", { discount: 0 }, { discount: undefined }],
    ["false", { paid: false }, { paid: undefined }],
    ["fotos", { photos: ["foto-1"] }, { photos: undefined }],
  ])("mantém presente a chave que tinha %s e agora é undefined", (_case, original, edited) => {
    expect(pickChangedFields(original, edited)).toStrictEqual(edited);
  });

  it("ignora a chave que só existe no original", () => {
    const changed = pickChangedFields<Fields>(
      { customerName: "Ana", itemDetails: "Prata" },
      { customerName: "Ana" },
    );

    expect(changed).toStrictEqual({});
  });

  it("não muda os dois parâmetros", () => {
    const original: Fields = { customerName: "Ana", itemDetails: "Prata", photos: ["foto-1"] };
    const edited: Fields = { customerName: "Bia", itemDetails: undefined, photos: ["foto-1"] };

    pickChangedFields(original, edited);

    expect(original).toStrictEqual({ customerName: "Ana", itemDetails: "Prata", photos: ["foto-1"] });
    expect(edited).toStrictEqual({ customerName: "Bia", itemDetails: undefined, photos: ["foto-1"] });
  });
});
