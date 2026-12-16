import crypto from "crypto";
import { NextResponse } from "next/server";
import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";

export async function POST(request: Request) {
  if (!isTursoConfigured()) {
    return NextResponse.json(
      { error: "Banco Turso ainda não configurado." },
      { status: 503 }
    );
  }

  try {
    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`register:${ip}`, 10, 600);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas. Aguarde alguns minutos." },
        { status: 429 }
      );
    }

    const body = (await request.json()) as {
      email?: string;
      password?: string;
      shopName?: string;
      ownerName?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const shopName = (body.shopName || "").trim().slice(0, 80);
    const ownerName = (body.ownerName || "").trim().slice(0, 60);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "E-mail inválido." }, { status: 400 });
    }
    if (password.length < 6 || password.length > 100) {
      return NextResponse.json(
        { error: "A senha deve ter pelo menos 6 caracteres." },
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

    await db.execute({
      sql: "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
      args: [userId, email, passwordHash, nowIso],
    });

    const trialEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await db.execute({
      sql: `
        INSERT INTO shops (
          id, user_id, name, tagline, phone, address, document,
          default_warranty_days, terms, technicians_json, plan_status,
          paid_until, next_order_number, updated_at
        ) VALUES (?, ?, ?, '', '', '', '', 90, ?, ?, 'trial', ?, 1001, ?)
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

    await createSession(userId);

    return NextResponse.json({
      user: { id: userId, email },
      shop: {
        id: shopId,
        name: shopName,
        tagline: "",
        phone: "",
        address: "",
        document: "",
        defaultWarrantyDays: 90,
        terms: "Garantia válida para o serviço executado e peças substituídas.",
        accentColor: "slate",
        technicians: initialTechs,
      },
    });
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json(
      { error: "Não foi possível criar a conta." },
      { status: 500 }
    );
  }
}
