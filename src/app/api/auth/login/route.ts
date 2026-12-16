import { NextResponse } from "next/server";
import { ensureSchema, isTursoConfigured, rowToShop } from "@/lib/db";
import { createSession, verifyPassword } from "@/lib/auth";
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
    const allowed = await checkRateLimit(`login:${ip}`, 15, 300);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas tentativas de login. Aguarde 5 minutos." },
        { status: 429 }
      );
    }

    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Informe e-mail e senha." },
        { status: 400 }
      );
    }

    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT id, email, password_hash FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });

    if (res.rows.length === 0) {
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

    const userId = String(row.id);
    await createSession(userId);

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
