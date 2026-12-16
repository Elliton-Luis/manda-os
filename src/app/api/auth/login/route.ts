import { NextResponse } from "next/server";
import { ensureSchema, isTursoConfigured, logAdminAudit, rowToShop } from "@/lib/db";
import {
  createPendingApprovalToken,
  createSession,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";
import {
  createAdminGateCookie,
  isAdminEntryGateConfigured,
  isAllowedAdminEmail,
  verifyAdminEntryToken,
} from "@/lib/admin-auth";
import { checkRateLimit, getClientIp, hashToken } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

// Hash dummy para equalizar tempo de resposta quando o e-mail não existe (evita enumeração)
const DUMMY_HASH = hashPassword("mandaos-dummy-timing-equalizer-password");

export async function POST(request: Request) {
  if (!isTursoConfigured()) {
    return NextResponse.json(
      { error: "Banco Turso ainda não configurado." },
      { status: 503 }
    );
  }

  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }

  try {
    const ip = getClientIp(request);
    const allowedIp = await checkRateLimit(`login:${ip}`, 15, 300);
    if (!allowedIp) {
      return NextResponse.json(
        { error: "Muitas tentativas de login. Aguarde 5 minutos." },
        { status: 429 }
      );
    }

    const parsed = await readJsonWithLimit<{
      email?: unknown;
      password?: unknown;
    }>(request, 16 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data!;

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || email.length > 254 || !password || password.length > 256) {
      return NextResponse.json(
        { error: "E-mail ou senha inválidos." },
        { status: 400 }
      );
    }

    // Bloqueia login por senha na conta demo (só via /api/auth/demo quando liberado no /admin)
    if (email === "demo@mandaos.com.br") {
      return NextResponse.json(
        { error: "Use o botão de demonstração para acessar a conta demo." },
        { status: 403 }
      );
    }

    // Rate limit secundário por conta (impede força bruta distribuída)
    const allowedEmail = await checkRateLimit(
      `login-acct:${hashToken(email).slice(0, 16)}`,
      10,
      300
    );
    if (!allowedEmail) {
      return NextResponse.json(
        { error: "Muitas tentativas nesta conta. Aguarde 5 minutos." },
        { status: 429 }
      );
    }

    // Porta discreta para abrir /admin no PWA quando ADMIN_ENTRY_TOKEN estiver configurado (não faz bypass de Google Auth / 2FA)
    if (isAdminEntryGateConfigured() && isAllowedAdminEmail(email)) {
      const gateAllowed = await checkRateLimit(`admin-gate:${ip}`, 5, 900);
      if (gateAllowed && verifyAdminEntryToken(password)) {
        await createAdminGateCookie();
        await logAdminAudit({
          action: "admin_gate_unlock",
          status: "ok",
          ip,
          detail: "Redirecionado para /admin via tela /entrar (PWA)",
        });
        return NextResponse.json({ ok: true, redirectTo: "/admin" });
      }
    }

    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT id, email, password_hash, COALESCE(approval_status, 'approved') AS approval_status FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });

    if (res.rows.length === 0) {
      verifyPassword(password, DUMMY_HASH);
      return NextResponse.json(
        { error: "E-mail ou senha inválidos." },
        { status: 401 }
      );
    }

    const row = res.rows[0];
    const ok = verifyPassword(password, String(row.password_hash));
    if (!ok) {
      return NextResponse.json(
        { error: "E-mail ou senha inválidos." },
        { status: 401 }
      );
    }

    const approvalStatus = String(row.approval_status || "approved");
    if (approvalStatus === "pending") {
      await createPendingApprovalToken(String(row.id));
      return NextResponse.json({
        ok: true,
        pendingApproval: true,
        redirectTo: "/aguardando",
      });
    }
    if (approvalStatus === "rejected") {
      return NextResponse.json(
        { error: "Seu cadastro não foi aprovado. Fale com o suporte." },
        { status: 403 }
      );
    }

    const userId = String(row.id);
    await createSession(userId, {
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    const shopRes = await db.execute({
      sql: "SELECT * FROM shops WHERE user_id = ? LIMIT 1",
      args: [userId],
    });
    const shop =
      shopRes.rows.length > 0
        ? rowToShop(shopRes.rows[0] as unknown as Record<string, unknown>)
        : null;

    return NextResponse.json({
      user: { id: userId, email: String(row.email) },
      shop,
    });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { error: "Erro ao fazer login." },
      { status: 500 }
    );
  }
}
