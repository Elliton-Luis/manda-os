import { NextResponse } from "next/server";
import { clearSession } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/security";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }
  await clearSession();
  return NextResponse.json({ ok: true });
}
