import { NextResponse } from "next/server";
import { pingRedis } from "@/lib/kv";
import { pingTurso } from "@/lib/db";

export async function GET() {
  const [redis, turso] = await Promise.all([pingRedis(), pingTurso()]);
  const ok = redis.pingOk || turso.pingOk;

  return NextResponse.json(
    {
      redis,
      turso,
    },
    { status: ok ? 200 : 503 }
  );
}
