import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findBestNodeForQuery } from "@/lib/assistant-kb";

describe("@/lib/assistant-kb", () => {
  it("returns relevant nodes for known keywords (case-insensitive and accent-insensitive)", () => {
    const fallback = findBestNodeForQuery("xyzqwerty123");

    const queries = ["whatsapp", "garantia", "foto", "logo", "pix", "orcamento", "ORÇAMENTO"];
    for (const q of queries) {
      const node = findBestNodeForQuery(q);
      assert.equal(typeof node.id, "string");
      assert.ok(node.id.length > 0);
      assert.equal(typeof node.title, "string");
      assert.ok(node.title.length > 0);
      assert.equal(typeof node.answer, "string");
      assert.ok(node.answer.length > 0);
      assert.ok(Array.isArray(node.options));
      assert.notEqual(node.id, fallback.id);
    }
  });

  it("returns a friendly fallback node with navigation options for unmatched or empty queries", () => {
    for (const q of ["xyzqwerty123", ""]) {
      const node = findBestNodeForQuery(q);
      assert.equal(typeof node.id, "string");
      assert.ok(node.title.length > 0);
      assert.ok(node.answer.length > 0);
      assert.ok(Array.isArray(node.options));
      assert.ok(node.options.length > 0);
    }
  });
});
