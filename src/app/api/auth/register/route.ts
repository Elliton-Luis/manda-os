import crypto from "crypto";
import { NextResponse } from "next/server";
import { ensureSchema, getRegistrationEnabled, isTursoConfigured } from "@/lib/db";
import {
  createPendingApprovalToken,
  getPendingApprovalPayload,
  hashPassword,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

const RESERVED_EMAILS = new Set(["demo@mandaos.com.br"]);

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
    const allowed = await checkRateLimit(`register:${ip}`, 3, 3600);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas de cadastro. Aguarde antes de tentar novamente." },
        { status: 429 }
      );
    }

    // Bloqueia quem já tem um cadastro pendente de análise (impede criar múltiplas contas)
    const existingPending = await getPendingApprovalPayload();
    if (existingPending) {
      const dbCheck = await ensureSchema();
      const pendingRes = await dbCheck.execute({
        sql: "SELECT COALESCE(approval_status, 'approved') AS approval_status FROM users WHERE id = ? LIMIT 1",
        args: [existingPending.userId],
      });
      if (
        pendingRes.rows.length > 0 &&
        String(pendingRes.rows[0].approval_status) === "pending"
      ) {
        return NextResponse.json(
          {
            error:
              "Você já possui um cadastro aguardando aprovação. Aguarde a análise do administrador.",
            redirectTo: "/aguardando",
          },
          { status: 403 }
        );
      }
    }

    const registrationEnabled = await getRegistrationEnabled();
    if (!registrationEnabled) {
      return NextResponse.json(
        {
          error:
            "A criação de novas contas está fechada no momento. Fale com o suporte para liberar seu acesso.",
        },
        { status: 403 }
      );
    }

    const parsed = await readJsonWithLimit<{
      email?: unknown;
      password?: unknown;
      shopName?: unknown;
      ownerName?: unknown;
    }>(request, 16 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data!;

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const shopName =
      typeof body.shopName === "string" ? body.shopName.trim().slice(0, 80) : "";
    const ownerName =
      typeof body.ownerName === "string"
        ? body.ownerName.trim().slice(0, 60)
        : "";

    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json({ error: "E-mail inválido." }, { status: 400 });
    }
    if (RESERVED_EMAILS.has(email)) {
      return NextResponse.json(
        { error: "Este e-mail é reservado pelo sistema." },
        { status: 403 }
      );
    }
    if (password.trim().length < 6 || password.length > 100) {
      return NextResponse.json(
        { error: "A senha deve ter entre 6 e 100 caracteres." },
        { status: 400 }
      );
    }
    if (!shopName) {
      return NextResponse.json(
        { error: "Informe o nome do estabelecimento." },
        { status: 400 }
      );
    }

    const db = await ensureSchema();
    const existing = await db.execute({
      sql: "SELECT id FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });
    if (existing.rows.length > 0) {
      return NextResponse.json(
        { error: "Já existe uma conta com este e-mail." },
        { status: 409 }
      );
    }

    const userId = crypto.randomUUID();
    const shopId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const passwordHash = hashPassword(password);
    const initialTechs = ownerName ? [ownerName] : [];
    const trialEnd = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const tx = await db.transaction("write");
    try {
      await tx.execute({
        sql: "INSERT INTO users (id, email, password_hash, approval_status, created_at) VALUES (?, ?, ?, 'pending', ?)",
        args: [userId, email, passwordHash, nowIso],
      });

      await tx.execute({
        sql: `
          INSERT INTO shops (
            id, user_id, name, tagline, phone, address, document,
            default_warranty_days, terms, technicians_json, plan_status,
            paid_until, next_order_number, updated_at
          ) VALUES (?, ?, ?, '', '', '', '', 90, ?, ?, 'pending', ?, 1001, ?)
        `,
        args: [
          shopId,
          userId,
          shopName,
          "Garantia válida para o serviço executado e peças substituídas.",
          JSON.stringify(initialTechs),
          trialEnd,
          nowIso,
        ],
      });
      await tx.commit();
    } catch (err) {
      await tx.rollback();
      throw err;
    }

    await createPendingApprovalToken(userId);

    return NextResponse.json(
      {
        pendingApproval: true,
        redirectTo: "/aguardando",
        message:
          "Cadastro enviado! Assim que o administrador aprovar sua conta, você já poderá entrar.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json(
      { error: "Não foi possível criar a conta." },
      { status: 500 }
    );
  }
}
