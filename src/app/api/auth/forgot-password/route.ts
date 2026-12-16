import crypto from "crypto";
import { NextResponse } from "next/server";
import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { isBrevoConfigured, sendMagicAccessEmail } from "@/lib/email";
import { checkRateLimit, getClientIp, hashToken } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

const TOKEN_TTL_MINUTES = 20;

function resolveBaseOrigin(request: Request): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "")
    .trim()
    .replace(/\/$/, "");
  if (configured) return configured;
  const proto = request.headers.get("x-forwarded-proto") || "https";
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

export async function POST(request: Request) {
  if (!isTursoConfigured()) {
    return NextResponse.json(
      { error: "Banco Turso não configurado." },
      { status: 503 }
    );
  }

  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }

  if (!isBrevoConfigured()) {
    return NextResponse.json(
      {
        error:
          "Envio de e-mail ainda não foi ativado pelo administrador. Fale com o suporte para recuperar seu acesso.",
      },
      { status: 503 }
    );
  }

  try {
    const ip = getClientIp(request);
    const allowedIp = await checkRateLimit(`forgot-ip:${ip}`, 5, 900);
    if (!allowedIp) {
      return NextResponse.json(
        { error: "Muitas solicitações. Aguarde 15 minutos." },
        { status: 429 }
      );
    }

    const parsed = await readJsonWithLimit<{ email?: unknown }>(
      request,
      4 * 1024
    );
    if (parsed.errorResponse) return parsed.errorResponse;

    const email =
      typeof parsed.data?.email === "string"
        ? parsed.data.email.trim().toLowerCase()
        : "";
    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json(
        { error: "Informe um e-mail válido." },
        { status: 400 }
      );
    }

    const allowedEmail = await checkRateLimit(
      `forgot-email:${hashToken(email).slice(0, 16)}`,
      3,
      900
    );
    if (!allowedEmail) {
      return NextResponse.json(
        { error: "Já enviamos um link recentemente. Verifique sua caixa de entrada ou spam." },
        { status: 429 }
      );
    }

    const genericSuccess = NextResponse.json({
      ok: true,
      message:
        "Se existir uma conta ativa com este e-mail, enviamos um link de acesso válido por 20 minutos. Confira também a pasta de spam.",
    });

    if (email === "demo@mandaos.com.br") {
      return genericSuccess;
    }

    const db = await ensureSchema();
    const res = await db.execute({
      sql: `
        SELECT u.id, COALESCE(u.approval_status, 'approved') AS approval_status, s.name AS shop_name
        FROM users u
        LEFT JOIN shops s ON s.user_id = u.id
        WHERE u.email = ?
        LIMIT 1
      `,
      args: [email],
    });

    if (res.rows.length === 0) {
      return genericSuccess;
    }

    const row = res.rows[0];
    if (String(row.approval_status) !== "approved") {
      return genericSuccess;
    }

    const userId = String(row.id);
    const shopName = row.shop_name ? String(row.shop_name) : "sua loja";
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + TOKEN_TTL_MINUTES * 60 * 1000
    ).toISOString();

    // Limpa tokens antigos não usados deste usuário
    await db.execute({
      sql: "DELETE FROM auth_email_tokens WHERE user_id = ? AND used_at IS NULL",
      args: [userId],
    });

    await db.execute({
      sql: `
        INSERT INTO auth_email_tokens (token_hash, user_id, purpose, expires_at, created_at)
        VALUES (?, ?, 'magic_reset', ?, ?)
      `,
      args: [tokenHash, userId, expiresAt, now.toISOString()],
    });

    const actionUrl = `${resolveBaseOrigin(request)}/redefinir-senha?token=${encodeURIComponent(rawToken)}`;
    await sendMagicAccessEmail({
      toEmail: email,
      shopName,
      actionUrl,
    });

    return genericSuccess;
  } catch (error) {
    console.error("POST /api/auth/forgot-password error:", error);
    return NextResponse.json(
      { error: "Não foi possível processar a solicitação." },
      { status: 500 }
    );
  }
}
