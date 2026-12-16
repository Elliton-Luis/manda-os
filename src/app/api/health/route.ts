import crypto from "crypto";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { pingRedis } from "@/lib/kv";
import { pingTurso } from "@/lib/db";
import { getR2Status } from "@/lib/r2";

function isAuthorized(request: Request): boolean {
  const expected =
    process.env.HEALTH_SECRET || process.env.WARRANTY_SIGNING_SECRET || "";
  if (!expected) return false;

  const url = new URL(request.url);
  const provided =
    request.headers.get("x-health-secret") ||
    url.searchParams.get("secret") ||
    "";

  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  await connection();

  // Público: não vaza detalhes de infraestrutura nem consome cota de Redis/Turso
  if (!isAuthorized(request)) {
    return NextResponse.json({ ok: true });
  }

  const [redis, turso] = await Promise.all([pingRedis(), pingTurso()]);
  const r2 = getR2Status();
  const ok = redis.pingOk || turso.pingOk;

  return NextResponse.json(
    {
      ok,
      redis: {
        configured: redis.configured,
        source: redis.source,
        pingOk: redis.pingOk,
      },
      turso: {
        configured: turso.configured,
        pingOk: turso.pingOk,
      },
      r2: {
        configured: r2.configured,
      },
    },
    { status: ok ? 200 : 503 }
  );
}
