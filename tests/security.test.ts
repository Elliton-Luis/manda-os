import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeMediaUrl,
  sanitizePhotosArray,
  detectImageFormat,
  readJsonWithLimit,
  isSameOriginRequest,
  resolveSafeBaseOrigin,
} from "@/lib/security";

const ORIGINAL_R2 = process.env.R2_PUBLIC_URL;
const ORIGINAL_APP_URL = process.env.NEXT_PUBLIC_APP_URL;

afterEach(() => {
  if (ORIGINAL_R2 === undefined) delete process.env.R2_PUBLIC_URL;
  else process.env.R2_PUBLIC_URL = ORIGINAL_R2;

  if (ORIGINAL_APP_URL === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
  else process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
});

describe("@/lib/security", () => {
  describe("sanitizeMediaUrl & sanitizePhotosArray", () => {
    it("rejects non-string, empty, and dangerous URLs", () => {
      assert.equal(sanitizeMediaUrl(null), null);
      assert.equal(sanitizeMediaUrl(undefined), null);
      assert.equal(sanitizeMediaUrl(123), null);
      assert.equal(sanitizeMediaUrl(""), null);
      assert.equal(sanitizeMediaUrl("javascript:alert(1)"), null);
      assert.equal(sanitizeMediaUrl("data:image/svg+xml;base64,PHN2Zz4="), null);
      assert.equal(sanitizeMediaUrl("data:text/html;base64,PGgxPg=="), null);
      assert.equal(sanitizeMediaUrl("https://evil.com/x.png"), null);
      assert.equal(sanitizeMediaUrl("http://evil.com/x.png"), null);
    });

    it("accepts allowed image data URLs within maxDataUrlLength and rejects oversized ones", () => {
      const png = "data:image/png;base64,iVBORw0KGgo=";
      const jpeg = "data:image/jpeg;base64,/9j/4AAQ";
      const webp = "data:image/webp;base64,UklGRh4AAABXRUJQ";

      assert.equal(sanitizeMediaUrl(png), png);
      assert.equal(sanitizeMediaUrl(jpeg), jpeg);
      assert.equal(sanitizeMediaUrl(webp), webp);
      assert.equal(sanitizeMediaUrl(png, undefined, 10), null);
    });

    it("validates R2_PUBLIC_URL paths, extensions, traversal, query/hash, and shopId", () => {
      process.env.R2_PUBLIC_URL = "https://cdn.mandaos.test";
      const shopA = "11111111-1111-4111-8111-111111111111";
      const shopB = "22222222-2222-4222-8222-222222222222";
      const fileId = "33333333-3333-4333-8333-333333333333";

      const validPhoto = `https://cdn.mandaos.test/shops/${shopA}/photo/${fileId}.webp`;
      const validLogo = `https://cdn.mandaos.test/shops/${shopA}/logo/${fileId}.png`;

      assert.equal(sanitizeMediaUrl(validPhoto, shopA), validPhoto);
      assert.equal(sanitizeMediaUrl(validLogo, shopA), validLogo);
      assert.equal(sanitizeMediaUrl(validPhoto, shopB), null);
      assert.equal(sanitizeMediaUrl(`${validPhoto}?v=1`, shopA), null);
      assert.equal(sanitizeMediaUrl(`${validPhoto}#frag`, shopA), null);
      assert.equal(
        sanitizeMediaUrl(`https://cdn.mandaos.test/shops/${shopA}/photo/../${fileId}.webp`, shopA),
        null
      );
      assert.equal(
        sanitizeMediaUrl(`https://cdn.mandaos.test/shops/${shopA}/photo/${fileId}.svg`, shopA),
        null
      );
    });

    it("sanitizePhotosArray returns [] for non-array and caps at 5 valid URLs", () => {
      assert.deepEqual(sanitizePhotosArray("not-array"), []);
      assert.deepEqual(sanitizePhotosArray(null), []);

      const valid = "data:image/png;base64,iVBORw0KGgo=";
      const input = [
        "https://evil.com/1.png",
        valid,
        valid,
        "data:image/svg+xml;base64,PHN2Zz4=",
        valid,
        valid,
        valid,
        valid,
      ];
      const result = sanitizePhotosArray(input);
      assert.equal(result.length, 5);
      assert.ok(result.every((u) => u === valid));
    });
  });

  describe("detectImageFormat", () => {
    it("detects PNG, JPEG, and WebP by magic bytes", () => {
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
      const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
      const webp = Buffer.from("RIFF\x00\x00\x00\x00WEBP", "binary");

      assert.deepEqual(detectImageFormat(png), { mime: "image/png", ext: "png" });
      assert.deepEqual(detectImageFormat(jpg), { mime: "image/jpeg", ext: "jpg" });
      assert.deepEqual(detectImageFormat(webp), { mime: "image/webp", ext: "webp" });
    });

    it("returns null for short buffers, SVG/HTML, GIF, or PDF", () => {
      assert.equal(detectImageFormat(Buffer.from([0x89, 0x50, 0x4e])), null);
      assert.equal(detectImageFormat(Buffer.from("<svg><script>alert(1)</script></svg>")), null);
      assert.equal(detectImageFormat(Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00")), null);
      assert.equal(detectImageFormat(Buffer.from("%PDF-1.7\n1 0 obj")), null);
    });
  });

  describe("readJsonWithLimit", () => {
    it("parses valid JSON within limit", async () => {
      const req = new Request("https://app.test/api", {
        method: "POST",
        body: JSON.stringify({ ok: true }),
      });
      const res = await readJsonWithLimit<{ ok: boolean }>(req, 1024);
      assert.deepEqual(res.data, { ok: true });
      assert.equal(res.errorResponse, undefined);
    });

    it("returns 400 on invalid JSON", async () => {
      const req = new Request("https://app.test/api", {
        method: "POST",
        body: "{invalid",
      });
      const res = await readJsonWithLimit(req, 1024);
      assert.equal(res.data, undefined);
      assert.equal(res.errorResponse?.status, 400);
    });

    it("returns 413 when Content-Length or UTF-8 byte length exceeds maxBytes", async () => {
      const reqByHeader = new Request("https://app.test/api", {
        method: "POST",
        headers: { "content-length": "500" },
        body: JSON.stringify({ a: 1 }),
      });
      const r1 = await readJsonWithLimit(reqByHeader, 100);
      assert.equal(r1.errorResponse?.status, 413);

      const multiByte = JSON.stringify({ text: "😀😀😀😀😀" }); // > 20 UTF-8 bytes
      const reqByBody = new Request("https://app.test/api", {
        method: "POST",
        body: multiByte,
      });
      const r2 = await readJsonWithLimit(reqByBody, 20);
      assert.equal(r2.errorResponse?.status, 413);
    });
  });

  describe("isSameOriginRequest & resolveSafeBaseOrigin", () => {
    it("allows requests without origin or with matching host (case-insensitive)", () => {
      const noOrigin = new Request("https://app.test/api", {
        headers: { host: "app.test" },
      });
      assert.equal(isSameOriginRequest(noOrigin), true);

      const sameOrigin = new Request("https://app.test/api", {
        headers: { host: "App.Test", origin: "https://app.test" },
      });
      assert.equal(isSameOriginRequest(sameOrigin), true);

      const forwarded = new Request("https://internal/api", {
        headers: { "x-forwarded-host": "public.test", origin: "https://public.test" },
      });
      assert.equal(isSameOriginRequest(forwarded), true);
    });

    it("rejects cross-origin, malformed origin, or missing host", () => {
      const cross = new Request("https://app.test/api", {
        headers: { host: "app.test", origin: "https://evil.test" },
      });
      assert.equal(isSameOriginRequest(cross), false);

      const malformed = new Request("https://app.test/api", {
        headers: { host: "app.test", origin: "not a url" },
      });
      assert.equal(isSameOriginRequest(malformed), false);

      const noHost = new Request("https://app.test/api", {
        headers: { origin: "https://app.test" },
      });
      assert.equal(isSameOriginRequest(noHost), false);
    });

    it("resolveSafeBaseOrigin rejects Host Header Injection and prioritizes NEXT_PUBLIC_APP_URL", () => {
      delete process.env.NEXT_PUBLIC_APP_URL;

      const injected = new Request("https://fallback.test/api", {
        headers: { host: "evil.com/path", "x-forwarded-host": "user@evil.com" },
      });
      const safe = resolveSafeBaseOrigin(injected);
      assert.match(safe, /^https?:\/\/[^/\s@]+$/);
      assert.ok(!safe.includes("evil.com"));

      process.env.NEXT_PUBLIC_APP_URL = "https://official.mandaos.test/some/path";
      const req = new Request("http://localhost:3000/api", {
        headers: { host: "localhost:3000" },
      });
      assert.equal(resolveSafeBaseOrigin(req), "https://official.mandaos.test");
    });
  });
});
