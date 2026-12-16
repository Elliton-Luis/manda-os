import { NextResponse } from "next/server";
import {
  clearAdminCookie,
  createAdminCookie,
  isAdminAuthenticated,
  isAdminSecretConfigured,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  if (!isAdminSecretConfigured()) {
    return NextResponse.json(
      { error: "ADMIN_SECRET não configurado no servidor." },
      { status: 503 }
    );
  }

  try {
    const ip = getClientIp(request);
    // Rate limit rígido: 5 tentativas a cada 15 minutos
    const allowed = await checkRateLimit(`admin-login:${ip}`, 5, 900);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas. Aguarde 15 minutos." },
        { status: 429 }
      );
    }

    const parsed = await readJsonWithLimit<{ secret?: unknown }>(request, 4 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;
    const provided =
      typeof parsed.data?.secret === "string" ? parsed.data.secret.trim() : "";

    if (!provided || provided.length > 512 || !verifyAdminPassword(provided)) {
      return NextResponse.json({ error: "Chave inválida." }, { status: 401 });
    }

    await createAdminCookie();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Erro ao autenticar." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }
  const wasAdmin = await isAdminAuthenticated();
  await clearAdminCookie(wasAdmin);
  return NextResponse.json({ ok: true });
}
