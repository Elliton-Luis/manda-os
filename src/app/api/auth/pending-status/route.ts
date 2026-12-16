import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  clearPendingApprovalToken,
  createSession,
  getPendingApprovalPayload,
  PENDING_COOKIE_NAME,
} from "@/lib/auth";
import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { checkRateLimit, getClientIp, hashToken } from "@/lib/kv";
import { isSameOriginRequest } from "@/lib/security";

/**
 * GET somente leitura: verifica o status da conta em análise sem efeitos colaterais.
 */
export async function GET(request: Request) {
  await connection();

  if (!isTursoConfigured()) {
    return NextResponse.json({ status: "none" });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`pending-status:${ip}`, 60, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas verificações. Aguarde um momento." },
      { status: 429 }
    );
  }

  const pending = await getPendingApprovalPayload();
  if (!pending) {
    return NextResponse.json({ status: "none" });
  }

  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: `
        SELECT u.email, COALESCE(u.approval_status, 'approved') AS approval_status,
               u.created_at, s.name AS shop_name
        FROM users u
        LEFT JOIN shops s ON s.user_id = u.id
        WHERE u.id = ?
        LIMIT 1
      `,
      args: [pending.userId],
    });

    if (res.rows.length === 0) {
      await clearPendingApprovalToken();
      return NextResponse.json({ status: "none" });
    }

    const row = res.rows[0];
    const approvalStatus = String(row.approval_status || "approved");
    const email = String(row.email || "");
    const shopName = row.shop_name ? String(row.shop_name) : "";

    if (approvalStatus === "approved") {
      return NextResponse.json({
        status: "approved",
        email,
        shopName,
      });
    }

    if (approvalStatus === "rejected") {
      await clearPendingApprovalToken();
      return NextResponse.json({
        status: "rejected",
        email,
        shopName,
      });
    }

    return NextResponse.json({
      status: "pending",
      email,
      shopName,
      createdAt: String(row.created_at),
      expiresAt: new Date(pending.expMs).toISOString(),
    });
  } catch {
    return NextResponse.json({ status: "none" });
  }
}

/**
 * POST de uso único: converte o token de espera (mandaos_pending) em sessão real
 * (Access 15m + Refresh 90d) assim que a conta é aprovada pelo admin.
 */
export async function POST(request: Request) {
  await connection();

  if (!isTursoConfigured()) {
    return NextResponse.json(
      { error: "Banco não configurado." },
      { status: 503 }
    );
  }

  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`pending-claim:${ip}`, 10, 900);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas tentativas. Aguarde alguns minutos." },
      { status: 429 }
    );
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PENDING_COOKIE_NAME)?.value;
  const pending = await getPendingApprovalPayload();
  if (!rawToken || !pending) {
    return NextResponse.json(
      { error: "Token de espera inválido ou expirado." },
      { status: 401 }
    );
  }

  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT COALESCE(approval_status, 'approved') AS approval_status FROM users WHERE id = ? LIMIT 1",
      args: [pending.userId],
    });

    if (
      res.rows.length === 0 ||
      String(res.rows[0].approval_status) !== "approved"
    ) {
      return NextResponse.json(
        { error: "Conta ainda não aprovada." },
        { status: 403 }
      );
    }

    // Consumo atômico de uso único (impede replay do token de espera por 48h)
    const tokenKey = `pending-used:${hashToken(rawToken).slice(0, 24)}`;
    const firstUse = await checkRateLimit(tokenKey, 1, 48 * 60 * 60);
    if (!firstUse) {
      await clearPendingApprovalToken();
      return NextResponse.json(
        { error: "Este acesso já foi utilizado. Faça login normalmente." },
        { status: 401 }
      );
    }

    await createSession(pending.userId, {
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Erro ao liberar sessão." },
      { status: 500 }
    );
  }
}
