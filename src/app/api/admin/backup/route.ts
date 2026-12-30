import { NextResponse } from "next/server";
import { connection } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { ensureSchema, isTursoConfigured, logAdminAudit } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isTotpConfigured, verifyAdminTotp } from "@/lib/totp";

export async function GET(request: Request) {
  await connection();

  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`admin-backup:${ip}`, 10, 3600);
  if (!allowed) {
    await logAdminAudit({
      action: "backup_download",
      status: "denied",
      ip,
      detail: "Rate limit de backups atingido",
    });
    return NextResponse.json(
      { error: "Limite de backups por hora atingido." },
      { status: 429 }
    );
  }

  // Step-up 2FA: exige código TOTP fresco para baixar backup quando 2FA está ativo
  if (isTotpConfigured()) {
    const allowedGlobalTotp = await checkRateLimit("admin-backup-totp:global", 8, 900);
    if (!allowedGlobalTotp) {
      return NextResponse.json(
        { error: "Muitas tentativas de 2FA no backup. Aguarde 15 minutos." },
        { status: 429 }
      );
    }
    const totpHeader = (request.headers.get("x-admin-totp") || "").trim();
    const okTotp = await verifyAdminTotp(totpHeader, "backup");
    if (!okTotp) {
      await logAdminAudit({
        action: "backup_download",
        status: "denied",
        ip,
        detail: "Código TOTP ausente ou inválido no download de backup",
      });
      return NextResponse.json(
        { error: "Confirme o código de 6 dígitos do autenticador para baixar o backup." },
        { status: 403 }
      );
    }
  }

  if (!isTursoConfigured()) {
    return NextResponse.json(
      { error: "Aguardando conexão." },
      { status: 503 }
    );
  }

  try {
    const db = await ensureSchema();

    // Exporta usuários SEM password_hash, lojas, ordens (telefones continuam criptografados em AES-256-GCM), fotos e settings
    const [usersRes, shopsRes, ordersRes, photosRes, settingsRes, customersRes] =
      await Promise.all([
        db.execute("SELECT id, email, approval_status, created_at FROM users ORDER BY created_at ASC"),
        db.execute("SELECT * FROM shops ORDER BY updated_at DESC"),
        db.execute("SELECT * FROM service_orders ORDER BY created_at DESC"),
        db.execute("SELECT * FROM order_photos ORDER BY order_id, position ASC"),
        db.execute("SELECT * FROM app_settings"),
        db.execute("SELECT * FROM customers ORDER BY shop_id, created_at ASC"),
      ]);

    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      counts: {
        users: usersRes.rows.length,
        shops: shopsRes.rows.length,
        orders: ordersRes.rows.length,
        photos: photosRes.rows.length,
        customers: customersRes.rows.length,
      },
      users: usersRes.rows,
      shops: shopsRes.rows,
      service_orders: ordersRes.rows,
      order_photos: photosRes.rows,
      app_settings: settingsRes.rows,
      customers: customersRes.rows,
    };

    const dateTag = new Date().toISOString().slice(0, 10);
    const json = JSON.stringify(payload, null, 2);

    await logAdminAudit({
      action: "backup_download",
      status: "ok",
      ip,
      detail: `${usersRes.rows.length} usuários, ${shopsRes.rows.length} lojas, ${ordersRes.rows.length} OS`,
    });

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
