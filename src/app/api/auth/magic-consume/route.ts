import { NextResponse } from "next/server";
import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { checkRateLimit, getClientIp, hashToken } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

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

  try {
    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`magic-consume:${ip}`, 10, 900);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas. Aguarde 15 minutos." },
        { status: 429 }
      );
    }

    const parsed = await readJsonWithLimit<{
      token?: unknown;
      newPassword?: unknown;
    }>(request, 4 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;

    const rawToken =
      typeof parsed.data?.token === "string" ? parsed.data.token.trim() : "";
    const newPassword =
      typeof parsed.data?.newPassword === "string"
        ? parsed.data.newPassword
        : "";

    if (!rawToken || rawToken.length < 20 || rawToken.length > 200) {
      return NextResponse.json(
        { error: "Link inválido ou expirado." },
        { status: 400 }
      );
    }

    if (
      newPassword &&
      (newPassword.trim().length < 6 || newPassword.length > 100)
    ) {
      return NextResponse.json(
        { error: "A nova senha deve ter entre 6 e 100 caracteres." },
        { status: 400 }
      );
    }

    const db = await ensureSchema();
    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();

    // Consumo atômico de uso único (impede corrida / replay)
    const consumeRes = await db.execute({
      sql: `
        UPDATE auth_email_tokens
        SET used_at = ?
        WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
        RETURNING user_id
      `,
      args: [nowIso, tokenHash, nowIso],
    });

    if (consumeRes.rows.length === 0) {
      return NextResponse.json(
        {
          error:
            "Este link já foi usado ou expirou. Solicite um novo link em Esqueci minha senha.",
        },
        { status: 401 }
      );
    }

    const userId = String(consumeRes.rows[0].user_id);

    const userRes = await db.execute({
      sql: "SELECT email, COALESCE(approval_status, 'approved') AS approval_status FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });

    if (userRes.rows.length === 0) {
      return NextResponse.json(
        { error: "Conta não encontrada." },
        { status: 404 }
      );
    }

    const email = String(userRes.rows[0].email || "").toLowerCase();
    const approvalStatus = String(userRes.rows[0].approval_status || "approved");
    if (email === "demo@mandaos.com.br" || approvalStatus !== "approved") {
      return NextResponse.json(
        { error: "Esta conta não está liberada para acesso." },
        { status: 403 }
      );
    }

    // Se o usuário escolheu definir nova senha, atualiza hash e encerra sessões antigas
    if (newPassword) {
      const nextHash = hashPassword(newPassword);
      await db.execute({
        sql: "UPDATE users SET password_hash = ? WHERE id = ?",
        args: [nextHash, userId],
      });
      await db.execute({
        sql: "DELETE FROM sessions WHERE user_id = ?",
        args: [userId],
      });
    }

    // Já cria a sessão (Access 15m + Refresh 90d) e loga o usuário na hora
    await createSession(userId, {
      ip,
      userAgent: request.headers.get("user-agent") || undefined,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/auth/magic-consume error:", error);
    return NextResponse.json(
      { error: "Não foi possível validar o link." },
      { status: 500 }
    );
  }
}
