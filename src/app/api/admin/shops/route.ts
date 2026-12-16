import { NextResponse } from "next/server";
import { connection } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  ensureSchema,
  getDemoEnabled,
  getRecentAdminAuditLogs,
  isTursoConfigured,
  logAdminAudit,
  pingTurso,
  setDemoEnabled,
} from "@/lib/db";
import { deleteSharedOrder, getClientIp, pingRedis } from "@/lib/kv";
import { getR2Status } from "@/lib/r2";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";
import { isTotpConfigured } from "@/lib/totp";

const VALID_ADMIN_ACTIONS = new Set([
  "add_30d",
  "pause",
  "activate",
  "toggle_demo",
  "delete_demo",
]);

export async function GET() {
  await connection();

  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const [redis, turso, demoEnabled, auditLogs] = await Promise.all([
    pingRedis(),
    pingTurso(),
    getDemoEnabled(),
    getRecentAdminAuditLogs(25),
  ]);
  const r2 = getR2Status();
  const totpEnabled = isTotpConfigured();

  if (!isTursoConfigured()) {
    return NextResponse.json({
      health: {
        redis: redis.pingOk,
        turso: turso.pingOk,
        r2: r2.configured,
      },
      demoEnabled,
      totpEnabled,
      auditLogs,
      shops: [],
    });
  }

  try {
    const db = await ensureSchema();
    const res = await db.execute(`
      SELECT
        s.id,
        s.name,
        s.plan_status,
        s.paid_until,
        s.renewals_count,
        u.email AS owner_email,
        u.created_at,
        (SELECT COUNT(*) FROM service_orders o WHERE o.shop_id = s.id) AS orders_count
      FROM shops s
      INNER JOIN users u ON u.id = s.user_id
      ORDER BY u.created_at DESC
      LIMIT 200
    `);

    const shops = res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      ownerEmail: String(r.owner_email),
      planStatus: String(r.plan_status || "trial"),
      paidUntil: r.paid_until ? String(r.paid_until) : null,
      renewalsCount: Number(r.renewals_count ?? 0),
      ordersCount: Number(r.orders_count ?? 0),
      createdAt: String(r.created_at),
    }));

    return NextResponse.json({
      health: {
        redis: redis.pingOk,
        turso: turso.pingOk,
        r2: r2.configured,
      },
      demoEnabled,
      totpEnabled,
      auditLogs,
      shops,
    });
  } catch (error) {
    console.error("GET /api/admin/shops error:", error);
    return NextResponse.json(
      { error: "Erro ao listar lojas." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  await connection();

  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  if (!isTursoConfigured()) {
    return NextResponse.json(
      { error: "Turso não configurado." },
      { status: 503 }
    );
  }

  try {
    const parsed = await readJsonWithLimit<{
      shopId?: string;
      action?: string;
      enabled?: boolean;
    }>(request, 16 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data || {};

    if (!body.action || !VALID_ADMIN_ACTIONS.has(body.action)) {
      return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }

    const ip = getClientIp(request);

    if (body.action === "toggle_demo") {
      await setDemoEnabled(Boolean(body.enabled));
      await logAdminAudit({
        action: "toggle_demo",
        status: "ok",
        ip,
        detail: body.enabled ? "Conta demo ativada" : "Conta demo desativada",
      });
      return NextResponse.json({ ok: true, demoEnabled: Boolean(body.enabled) });
    }

    // Exclusão travada no servidor EXCLUSIVAMENTE para a conta demo@mandaos.com.br
    if (body.action === "delete_demo") {
      const db = await ensureSchema();
      await setDemoEnabled(false);

      const demoCodesRes = await db.execute({
        sql: `
          SELECT share_code FROM service_orders
          WHERE shop_id IN (
            SELECT s.id FROM shops s
            INNER JOIN users u ON u.id = s.user_id
            WHERE u.email = 'demo@mandaos.com.br'
          )
        `,
        args: [],
      });

      await db.execute({
        sql: `
          DELETE FROM service_orders
          WHERE shop_id IN (
            SELECT s.id FROM shops s
            INNER JOIN users u ON u.id = s.user_id
            WHERE u.email = 'demo@mandaos.com.br'
          )
        `,
        args: [],
      });
      await db.execute({
        sql: "DELETE FROM shops WHERE user_id IN (SELECT id FROM users WHERE email = 'demo@mandaos.com.br')",
        args: [],
      });
      await db.execute({
        sql: "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = 'demo@mandaos.com.br')",
        args: [],
      });
      await db.execute({
        sql: "DELETE FROM users WHERE email = 'demo@mandaos.com.br'",
        args: [],
      });

      const demoCodes = demoCodesRes.rows
        .map((r) => (r.share_code ? String(r.share_code) : null))
        .filter((c): c is string => Boolean(c));
      if (demoCodes.length > 0) {
        await Promise.allSettled(demoCodes.map((c) => deleteSharedOrder(c)));
      }

      await logAdminAudit({
        action: "delete_demo",
        status: "ok",
        ip,
        detail: `Conta demo excluída (${demoCodes.length} OS removidas do cache)`,
      });

      return NextResponse.json({ ok: true });
    }

    const shopId = typeof body.shopId === "string" ? body.shopId.trim() : "";
    const action = body.action;

    if (!shopId) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }

    const db = await ensureSchema();
    const current = await db.execute({
      sql: "SELECT plan_status, paid_until FROM shops WHERE id = ? LIMIT 1",
      args: [shopId],
    });

    if (current.rows.length === 0) {
      return NextResponse.json(
        { error: "Loja não encontrada." },
        { status: 404 }
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (action === "add_30d") {
      const existingUntil = current.rows[0].paid_until
        ? new Date(String(current.rows[0].paid_until)).getTime()
        : 0;
      const baseMs = existingUntil > nowMs ? existingUntil : nowMs;
      const nextUntil = new Date(baseMs + 30 * 24 * 60 * 60 * 1000).toISOString();

      await db.execute({
        sql: `
          UPDATE shops
          SET plan_status = 'active',
              paid_until = ?,
              renewals_count = COALESCE(renewals_count, 0) + 1,
              updated_at = ?
          WHERE id = ?
        `,
        args: [nextUntil, nowIso, shopId],
      });
    } else if (action === "pause") {
      await db.execute({
        sql: "UPDATE shops SET plan_status = 'paused', updated_at = ? WHERE id = ?",
        args: [nowIso, shopId],
      });
    } else if (action === "activate") {
      await db.execute({
        sql: "UPDATE shops SET plan_status = 'active', updated_at = ? WHERE id = ?",
        args: [nowIso, shopId],
      });
    }

    await logAdminAudit({
      action: `shop_${action}`,
      status: "ok",
      ip,
      detail: `Loja ${shopId.slice(0, 8)}`,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("PATCH /api/admin/shops error:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar loja." },
      { status: 500 }
    );
  }
}
