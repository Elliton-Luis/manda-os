import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  pingRedis,
  timingSafeSecretCompare,
} from "@/lib/kv";
import { pingTurso } from "@/lib/db";
import { getR2Status } from "@/lib/r2";

function isAuthorized(request: Request): boolean {
  const expected =
    process.env.HEALTH_SECRET || process.env.WARRANTY_SIGNING_SECRET || "";
  if (!expected) return false;

  // Aceita apenas via header (nunca via query string, que vaza em logs/Referer)
  const provided = request.headers.get("x-health-secret") || "";
  return timingSafeSecretCompare(provided, expected);
}

export async function GET(request: Request) {
  await connection();

  if (!isAuthorized(request)) {
    return NextResponse.json({ ok: true });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`health:${ip}`, 20, 60);
  if (!allowed) {
    return NextResponse.json({ error: "Rate limit." }, { status: 429 });
  }

  const [redis, turso] = await Promise.all([pingRedis(), pingTurso()]);
  const r2 = getR2Status();
  const ok = redis.pingOk || turso.pingOk;

  return NextResponse.json(
    {
      ok,
      redis: {
        configured: redis.configured,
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
