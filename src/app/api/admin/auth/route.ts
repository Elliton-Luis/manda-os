import { NextResponse } from "next/server";
import {
  clearAdminCookie,
  createAdminCookie,
  createAdminPendingCookie,
  isAdminAuthenticated,
  isSecretFallbackAllowed,
  verifyAdminEntryAccess,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";
import { isTotpConfigured } from "@/lib/totp";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  if (!isSecretFallbackAllowed()) {
    return NextResponse.json(
      { error: "Login por chave desativado. Use o botão Entrar com Google." },
      { status: 403 }
    );
  }

  const ip = getClientIp(request);

  try {
    // Rate limit rígido: 5 tentativas a cada 15 minutos
    const allowed = await checkRateLimit(`admin-login:${ip}`, 5, 900);
    if (!allowed) {
      await logAdminAudit({
        action: "secret_login",
        status: "denied",
        ip,
        detail: "Rate limit atingido",
      });
      return NextResponse.json(
        { error: "Muitas tentativas. Aguarde 15 minutos." },
        { status: 429 }
      );
    }

    const parsed = await readJsonWithLimit<{
      secret?: unknown;
      entryKey?: unknown;
    }>(request, 4 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;

    const entryKey =
      typeof parsed.data?.entryKey === "string" ? parsed.data.entryKey : "";
    if (!(await verifyAdminEntryAccess(entryKey))) {
      await logAdminAudit({
        action: "secret_login",
        status: "denied",
        ip,
        detail: "Token de entrada stealth inválido",
      });
      return NextResponse.json({ error: "Acesso negado." }, { status: 404 });
    }

    const provided =
      typeof parsed.data?.secret === "string" ? parsed.data.secret.trim() : "";

    if (!provided || provided.length > 512 || !verifyAdminPassword(provided)) {
      await logAdminAudit({
        action: "secret_login",
        status: "denied",
        ip,
        detail: "Chave admin inválida",
      });
      return NextResponse.json({ error: "Chave inválida." }, { status: 401 });
    }

    if (isTotpConfigured()) {
      await createAdminPendingCookie("secret-admin");
      await logAdminAudit({
        action: "secret_login",
        status: "ok",
        ip,
        detail: "1º fator chave OK — aguardando TOTP",
      });
      return NextResponse.json({ ok: true, requiresTotp: true });
    }

    await createAdminCookie();
    await logAdminAudit({
      action: "secret_login",
      status: "ok",
      ip,
      detail: "Login admin via chave concluído (2h)",
    });
    return NextResponse.json({ ok: true, requiresTotp: false });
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
  if (wasAdmin) {
    await logAdminAudit({
      action: "admin_logout",
      status: "ok",
      ip: getClientIp(request),
      detail: "Sessões administrativas revogadas",
    });
  }
  return NextResponse.json({ ok: true });
}
