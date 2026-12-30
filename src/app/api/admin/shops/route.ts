import { NextResponse } from "next/server";
import { connection } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  ensureSchema,
  getDemoEnabled,
  getMonthlyPlanPrice,
  getRecentAdminAuditLogs,
  getRegistrationEnabled,
  isTursoConfigured,
  logAdminAudit,
  pingTurso,
  setDemoEnabled,
  setMonthlyPlanPrice,
  setRegistrationEnabled,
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
  "toggle_registration",
  "approve_user",
  "reject_user",
  "revoke_session",
  "revoke_user_sessions",
  "set_monthly_price",
]);

export async function GET() {
  await connection();

  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const [redis, turso, demoEnabled, registrationEnabled, monthlyPrice, auditLogs] =
    await Promise.all([
      pingRedis(),
      pingTurso(),
      getDemoEnabled(),
      getRegistrationEnabled(),
      getMonthlyPlanPrice(),
      getRecentAdminAuditLogs(30),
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
      registrationEnabled,
      totpEnabled,
      revenue: {
        monthlyPrice,
        totalMonthsSold: 0,
        presumedTotal: 0,
        activeShopsCount: 0,
        estimatedMrr: 0,
      },
      auditLogs,
      shops: [],
      sessions: [],
    });
  }

  try {
    const db = await ensureSchema();
    const nowIso = new Date().toISOString();

    const [shopsRes, sessionsRes, revenueAggRes] = await Promise.all([
      db.execute(`
        SELECT
          s.id,
          s.user_id,
          s.name,
          s.plan_status,
          s.paid_until,
          s.renewals_count,
          u.email AS owner_email,
          COALESCE(u.approval_status, 'approved') AS approval_status,
          u.created_at,
          (SELECT COUNT(*) FROM service_orders o WHERE o.shop_id = s.id) AS orders_count
        FROM shops s
        INNER JOIN users u ON u.id = s.user_id
        ORDER BY u.created_at DESC
        LIMIT 200
      `),
      db.execute({
        sql: `
          SELECT
            COALESCE(se.id, SUBSTR(se.token_hash, 1, 16)) AS session_key,
            se.user_id,
            u.email AS user_email,
            sh.name AS shop_name,
            se.ip,
            se.user_agent,
            se.last_used_at,
            se.created_at,
            se.expires_at
          FROM sessions se
          INNER JOIN users u ON u.id = se.user_id
          LEFT JOIN shops sh ON sh.user_id = u.id
          WHERE se.expires_at > ?
          ORDER BY COALESCE(se.last_used_at, se.created_at) DESC
          LIMIT 200
        `,
        args: [nowIso],
      }),
      // Agregação SQL real sem LIMIT 200 (imune a truncamento por contas pendentes)
      db.execute(`
        SELECT
          COALESCE(SUM(CASE WHEN s.renewals_count > 0 THEN s.renewals_count ELSE 0 END), 0) AS total_months,
          COALESCE(SUM(CASE WHEN s.plan_status = 'active' THEN 1 ELSE 0 END), 0) AS active_count
        FROM shops s
        INNER JOIN users u ON u.id = s.user_id
        WHERE LOWER(u.email) != 'demo@mandaos.com.br'
          AND COALESCE(u.approval_status, 'approved') = 'approved'
      `),
    ]);

    const shops = shopsRes.rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      ownerEmail: String(r.owner_email),
      approvalStatus: String(r.approval_status || "approved"),
      planStatus: String(r.plan_status || "trial"),
      paidUntil: r.paid_until ? String(r.paid_until) : null,
      renewalsCount: Number(r.renewals_count ?? 0),
      ordersCount: Number(r.orders_count ?? 0),
      createdAt: String(r.created_at),
    }));

    const sessions = sessionsRes.rows.map((r) => ({
      sessionKey: String(r.session_key),
      userId: String(r.user_id),
      userEmail: String(r.user_email),
      shopName: r.shop_name ? String(r.shop_name) : "—",
      ip: r.ip ? String(r.ip) : null,
      userAgent: r.user_agent ? String(r.user_agent) : null,
      lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
      createdAt: String(r.created_at),
      expiresAt: String(r.expires_at),
    }));

    // Cálculo seguro via agregação SQL (não trunca com LIMIT 200)
    const aggRow = revenueAggRes.rows[0];
    const totalMonthsSold = Number(aggRow?.total_months ?? 0);
    const activeShopsCount = Number(aggRow?.active_count ?? 0);
    const presumedTotal = Math.round(totalMonthsSold * monthlyPrice * 100) / 100;
    const estimatedMrr = Math.round(activeShopsCount * monthlyPrice * 100) / 100;

    return NextResponse.json({
      health: {
        redis: redis.pingOk,
        turso: turso.pingOk,
        r2: r2.configured,
      },
      demoEnabled,
      registrationEnabled,
      totpEnabled,
      revenue: {
        monthlyPrice,
        totalMonthsSold,
        presumedTotal,
        activeShopsCount,
        estimatedMrr,
      },
      auditLogs,
      shops,
      sessions,
    });
  } catch (error) {
    console.error("GET /api/admin/shops error:", error);
    return NextResponse.json(
      { error: "Erro ao listar dados administrativos." },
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
      { error: "Aguardando conexão." },
      { status: 503 }
    );
  }

  try {
    const parsed = await readJsonWithLimit<{
      shopId?: string;
      userId?: string;
      sessionKey?: string;
      action?: string;
      enabled?: boolean;
      monthlyPrice?: number;
    }>(request, 16 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data || {};

    if (!body.action || !VALID_ADMIN_ACTIONS.has(body.action)) {
      return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }

    const ip = getClientIp(request);

    if (body.action === "set_monthly_price") {
      const price = Number(body.monthlyPrice);
      if (!Number.isFinite(price) || price < 0 || price > 100000) {
        return NextResponse.json({ error: "Valor mensal inválido." }, { status: 400 });
      }
      await setMonthlyPlanPrice(price);
      await logAdminAudit({
        action: "set_monthly_price",
        status: "ok",
        ip,
        detail: `Mensalidade base ajustada para R$ ${price.toFixed(2)}`,
      });
      return NextResponse.json({ ok: true, monthlyPrice: price });
    }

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

    if (body.action === "toggle_registration") {
      await setRegistrationEnabled(Boolean(body.enabled));
      await logAdminAudit({
        action: "toggle_registration",
        status: "ok",
        ip,
        detail: body.enabled
          ? "Criação de novas contas liberada"
          : "Criação de novas contas fechada",
      });
      return NextResponse.json({
        ok: true,
        registrationEnabled: Boolean(body.enabled),
      });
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
        sql: `
          DELETE FROM customers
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

    const db = await ensureSchema();
    const nowIso = new Date().toISOString();

    if (body.action === "revoke_session") {
      const sessionKey =
        typeof body.sessionKey === "string" ? body.sessionKey.trim() : "";
      if (!sessionKey) {
        return NextResponse.json({ error: "Sessão inválida." }, { status: 400 });
      }
      await db.execute({
        sql: "DELETE FROM sessions WHERE id = ? OR SUBSTR(token_hash, 1, 16) = ?",
        args: [sessionKey, sessionKey],
      });
      await logAdminAudit({
        action: "revoke_session",
        status: "ok",
        ip,
        detail: `Sessão ${sessionKey.slice(0, 8)} encerrada`,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "revoke_user_sessions") {
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!userId) {
        return NextResponse.json({ error: "Usuário inválido." }, { status: 400 });
      }
      await db.execute({
        sql: "DELETE FROM sessions WHERE user_id = ?",
        args: [userId],
      });
      await logAdminAudit({
        action: "revoke_user_sessions",
        status: "ok",
        ip,
        detail: `Todas as sessões do usuário ${userId.slice(0, 8)} encerradas`,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "approve_user" || body.action === "reject_user") {
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!userId) {
        return NextResponse.json({ error: "Usuário inválido." }, { status: 400 });
      }
      const nextStatus =
        body.action === "approve_user" ? "approved" : "rejected";
      await db.execute({
        sql: "UPDATE users SET approval_status = ? WHERE id = ?",
        args: [nextStatus, userId],
      });
      if (body.action === "approve_user") {
        await db.execute({
          sql: `
            UPDATE shops
            SET plan_status = CASE WHEN plan_status = 'pending' THEN 'trial' ELSE plan_status END,
                updated_at = ?
            WHERE user_id = ?
          `,
          args: [nowIso, userId],
        });
      } else {
        await db.execute({
          sql: "UPDATE shops SET plan_status = 'paused', updated_at = ? WHERE user_id = ?",
          args: [nowIso, userId],
        });
        await db.execute({
          sql: "DELETE FROM sessions WHERE user_id = ?",
          args: [userId],
        });
      }
      await logAdminAudit({
        action: body.action,
        status: "ok",
        ip,
        detail: `Usuário ${userId.slice(0, 8)} -> ${nextStatus}`,
      });
      return NextResponse.json({ ok: true });
    }

    const shopId = typeof body.shopId === "string" ? body.shopId.trim() : "";
    const action = body.action;

    if (!shopId) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }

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

    if (action === "add_30d") {
      const existingUntil = current.rows[0].paid_until
        ? new Date(String(current.rows[0].paid_until)).getTime()
        : 0;
      const baseMs = existingUntil > nowMs ? existingUntil : nowMs;
      const nextUntil = new Date(
        baseMs + 30 * 24 * 60 * 60 * 1000
      ).toISOString();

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
