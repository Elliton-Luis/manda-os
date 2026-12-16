import { NextResponse } from "next/server";
import { pingRedis } from "@/lib/kv";
import { pingTurso } from "@/lib/db";
import { getR2Status } from "@/lib/r2";

export async function GET() {
  const [redis, turso] = await Promise.all([pingRedis(), pingTurso()]);
  const r2 = getR2Status();
  const ok = redis.pingOk || turso.pingOk;

  return NextResponse.json(
    {
      redis,
      turso,
      r2,
    },
    { status: ok ? 200 : 503 }
  );
}
