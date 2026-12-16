import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  ensureSchema,
  getDemoEnabled,
  getRegistrationEnabled,
  isTursoConfigured,
} from "@/lib/db";
import {
  clearPendingApprovalToken,
  getAuthenticatedContext,
  getPendingApprovalPayload,
} from "@/lib/auth";

export async function GET() {
  await connection();
  const dbConfigured = isTursoConfigured();
  if (!dbConfigured) {
    return NextResponse.json({
      dbConfigured: false,
      demoEnabled: true,
      registrationEnabled: true,
      pendingApproval: false,
      user: null,
      shop: null,
    });
  }

  const [auth, demoEnabled, registrationEnabled] = await Promise.all([
    getAuthenticatedContext(),
    getDemoEnabled(),
    getRegistrationEnabled(),
  ]);

  let pendingApproval = false;
  if (!auth) {
    const pending = await getPendingApprovalPayload();
    if (pending) {
      try {
        const db = await ensureSchema();
        const res = await db.execute({
          sql: "SELECT COALESCE(approval_status, 'approved') AS approval_status FROM users WHERE id = ? LIMIT 1",
          args: [pending.userId],
        });
        if (
          res.rows.length > 0 &&
          String(res.rows[0].approval_status) === "pending"
        ) {
          pendingApproval = true;
        } else {
          await clearPendingApprovalToken();
        }
      } catch {
        // ignore
      }
    }
  }

  return NextResponse.json({
    dbConfigured: true,
    demoEnabled,
    registrationEnabled,
    pendingApproval,
    user: auth?.user ?? null,
    shop: auth?.shop ?? null,
  });
}
