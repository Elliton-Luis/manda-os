import { NextResponse } from "next/server";
import { pingRedis } from "@/lib/kv";

export async function GET() {
  const status = await pingRedis();
  return NextResponse.json(status, {
    status: status.pingOk ? 200 : 503,
  });
}
