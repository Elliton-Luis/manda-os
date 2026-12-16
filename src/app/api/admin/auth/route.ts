import { NextResponse } from "next/server";
import {
  clearAdminCookie,
  createAdminCookie,
  isAdminSecretConfigured,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";

export async function POST(request: Request) {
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

    const body = (await request.json()) as { secret?: string };
    const provided = (body.secret || "").trim();

    if (!verifyAdminPassword(provided)) {
      return NextResponse.json({ error: "Chave inválida." }, { status: 401 });
    }

    await createAdminCookie();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Erro ao autenticar." }, { status: 500 });
  }
}

export async function DELETE() {
  await clearAdminCookie();
  return NextResponse.json({ ok: true });
}
