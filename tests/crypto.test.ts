import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { encryptPii, decryptPii } from "@/lib/crypto";

describe("@/lib/crypto", () => {
  it("returns empty string for empty, null, or undefined inputs", () => {
    assert.equal(encryptPii(""), "");
    assert.equal(encryptPii(null), "");
    assert.equal(encryptPii(undefined), "");

    assert.equal(decryptPii(""), "");
    assert.equal(decryptPii(null), "");
    assert.equal(decryptPii(undefined), "");
  });

  it("encrypts with enc:v2: prefix and non-deterministic IV", () => {
    const plain = "11987654321";
    const c1 = encryptPii(plain);
    const c2 = encryptPii(plain);

    assert.ok(c1.startsWith("enc:v2:"));
    assert.ok(c2.startsWith("enc:v2:"));
    assert.notEqual(c1, plain);
    assert.notEqual(c1, c2);
  });

  it("roundtrips ASCII, Portuguese accents, emojis, and special characters", () => {
    const samples = [
      "João da Silva",
      "Atenção: endereço com ç, ã, é, ü!",
      "Cliente VIP 🔧📱✅",
      '{"cpf":"123.456.789-00","notes":"line1\nline2"}',
    ];
    for (const sample of samples) {
      const encrypted = encryptPii(sample);
      assert.equal(decryptPii(encrypted), sample);
    }
  });

  it("returns legacy plaintext as-is when not prefixed", () => {
    assert.equal(decryptPii("Maria Oliveira"), "Maria Oliveira");
    assert.equal(decryptPii("11999998888"), "11999998888");
  });

  it("returns empty string without throwing on corrupted, truncated, or tampered payloads", () => {
    const valid = encryptPii("dado sensível");
    const tampered = valid.slice(0, -2) + (valid.endsWith("AA") ? "BB" : "AA");
    const truncated = valid.slice(0, 18);

    assert.doesNotThrow(() => decryptPii(tampered));
    assert.equal(decryptPii(tampered), "");

    assert.doesNotThrow(() => decryptPii(truncated));
    assert.equal(decryptPii(truncated), "");

    assert.equal(decryptPii("enc:v2:invalid:payload"), "");
    assert.equal(decryptPii("enc:v1:corrupted"), "");
  });
});
