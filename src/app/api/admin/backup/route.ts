import { NextResponse } from "next/server";
import { connection } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/kv";

export async function GET(request: Request) {
  await connection();

  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`admin-backup:${ip}`, 10, 3600);
  if (!allowed) {
    return NextResponse.json(
      { error: "Limite de backups por hora atingido." },
      { status: 429 }
    );
  }

  if (!isTursoConfigured()) {
    return NextResponse.json(
      { error: "Turso não configurado." },
      { status: 503 }
    );
  }

  try {
    const db = await ensureSchema();

    // Exporta usuários SEM password_hash, lojas, ordens (telefones continuam criptografados em AES-256-GCM) e settings
    const [usersRes, shopsRes, ordersRes, settingsRes] = await Promise.all([
      db.execute("SELECT id, email, created_at FROM users ORDER BY created_at ASC"),
      db.execute("SELECT * FROM shops ORDER BY updated_at DESC"),
      db.execute("SELECT * FROM service_orders ORDER BY created_at DESC"),
      db.execute("SELECT * FROM app_settings"),
    ]);

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      counts: {
        users: usersRes.rows.length,
        shops: shopsRes.rows.length,
        orders: ordersRes.rows.length,
      },
      users: usersRes.rows,
      shops: shopsRes.rows,
      service_orders: ordersRes.rows,
      app_settings: settingsRes.rows,
    };

    const dateTag = new Date().toISOString().slice(0, 10);
    const json = JSON.stringify(payload, null, 2);

    return new NextResponse(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="mandaos-backup-${dateTag}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/admin/backup error:", error);
    return NextResponse.json(
      { error: "Erro ao gerar backup." },
      { status: 500 }
    );
  }
}
