import { NextResponse } from "next/server";
import {
  clearAdminPendingCookie,
  createAdminCookie,
  getValidAdminPendingSubject,
} from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";
import { isTotpConfigured, verifyAdminTotp } from "@/lib/totp";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  if (!isTotpConfigured()) {
    return NextResponse.json(
      { error: "TOTP não configurado no servidor." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const [allowedIp, allowedGlobal] = await Promise.all([
    checkRateLimit(`admin-totp:${ip}`, 5, 900),
    checkRateLimit("admin-totp:global", 8, 900),
  ]);
  if (!allowedIp || !allowedGlobal) {
    await logAdminAudit({
      action: "totp_login",
      status: "denied",
      ip,
      detail: "Rate limit atingido no 2FA",
    });
    return NextResponse.json(
      { error: "Muitas tentativas. Aguarde 15 minutos." },
      { status: 429 }
    );
  }

  const pendingSubject = await getValidAdminPendingSubject();
  if (!pendingSubject) {
    return NextResponse.json(
      { error: "Etapa de login expirada. Faça o 1º fator novamente." },
      { status: 401 }
    );
  }

  const parsed = await readJsonWithLimit<{ code?: unknown }>(request, 4 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;
  const code = typeof parsed.data?.code === "string" ? parsed.data.code.trim() : "";

  const valid = await verifyAdminTotp(code, "login");
  if (!valid) {
    await logAdminAudit({
      action: "totp_login",
      status: "denied",
      ip,
      detail: "Código TOTP inválido ou já utilizado",
    });
    return NextResponse.json(
      { error: "Código de 6 dígitos inválido ou expirado." },
      { status: 401 }
    );
  }

  await clearAdminPendingCookie();
  await createAdminCookie();
  await logAdminAudit({
    action: "totp_login",
    status: "ok",
    ip,
    detail: "2FA TOTP validado — sessão admin de 2h criada",
  });

  return NextResponse.json({ ok: true });
}
