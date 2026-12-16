import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  clearPendingApprovalToken,
  createSession,
  getPendingApprovalPayload,
} from "@/lib/auth";
import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { getClientIp } from "@/lib/kv";

export async function GET(request: Request) {
  await connection();

  if (!isTursoConfigured()) {
    return NextResponse.json({ status: "none" });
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
      // Conta aprovada: já cria Access + Refresh Token (e desativa o token de espera) para entrar direto no /app
      await createSession(pending.userId, {
        ip: getClientIp(request),
        userAgent: request.headers.get("user-agent") || undefined,
      });
      return NextResponse.json({
        status: "approved",
        autoLoggedIn: true,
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
