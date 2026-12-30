import { describe, expect, it } from "vitest";
import { searchCustomers } from "@/lib/customer-search";

function customer(id: string, name: string, phone: string) {
  const at = "2026-12-01T00:00:00.000Z";
  return { id, name, phone, createdAt: at, updatedAt: at };
}

const CUSTOMERS = [
  customer("1", "Zé Antônio", "(47) 98765-8317"),
  customer("2", "Ana Lima", ""),
  customer("3", "Mariana", "(11) 91234-5678"),
];

function idsFor(query: string): string[] {
  return searchCustomers(CUSTOMERS, query).map((each) => each.id);
}

describe("comp. 16: busca de clientes", () => {
  it("consulta vazia devolve todos na ordem de entrada", () => {
    expect(idsFor("")).toEqual(["1", "2", "3"]);
  });

  it.each([
    ["parte do nome sem acento", "antonio", ["1"]],
    ["acento e maiúsculas na consulta", "ZÉ", ["1"]],
    ["no meio do nome, na ordem de entrada", "ana", ["2", "3"]],
    ["3 dígitos no meio do telefone", "765", ["1"]],
    ["dígitos que atravessam a máscara", "658317", ["1"]],
    ["2 dígitos não buscam no telefone", "47", []],
    ["nada encontrado", "xyz", []],
  ])("%s", (_case, query, ids) => {
    expect(idsFor(query)).toEqual(ids);
  });
});
