import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAllOrders } from "@/lib/order-requests";

const fetchDouble = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchDouble.mockReset();
  vi.stubGlobal("fetch", fetchDouble);
});

afterEach(() => vi.unstubAllGlobals());

function page(id: string, nextCursor: string | null): Response {
  return Response.json({ orders: [{ id }], nextCursor });
}

describe("comp. 25: fetchAllOrders", () => {
  it("com as duas páginas, junta as ordens e não marca incompleto", async () => {
    fetchDouble.mockResolvedValueOnce(page("os-1", "c2")).mockResolvedValueOnce(page("os-2", null));

    const result = await fetchAllOrders();

    expect(result).toEqual({ orders: [{ id: "os-1" }, { id: "os-2" }], incomplete: false });
  });

  it("segunda página com erro devolve as já lidas e incomplete", async () => {
    fetchDouble
      .mockResolvedValueOnce(page("os-1", "c2"))
      .mockResolvedValueOnce(new Response("", { status: 500 }));

    const result = await fetchAllOrders();

    expect(result).toEqual({ orders: [{ id: "os-1" }], incomplete: true });
  });

  it("segunda página com fetch rejeitado devolve as já lidas e incomplete", async () => {
    fetchDouble
      .mockResolvedValueOnce(page("os-1", "c2"))
      .mockRejectedValueOnce(new TypeError("fetch failed"));

    const result = await fetchAllOrders();

    expect(result).toEqual({ orders: [{ id: "os-1" }], incomplete: true });
  });
});
