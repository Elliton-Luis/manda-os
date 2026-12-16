import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getDemoEnabled, isTursoConfigured } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";

export async function GET() {
  await connection();
  const dbConfigured = isTursoConfigured();
  if (!dbConfigured) {
    return NextResponse.json({
      dbConfigured: false,
      demoEnabled: true,
      user: null,
      shop: null,
    });
  }

  const [auth, demoEnabled] = await Promise.all([
    getAuthenticatedContext(),
    getDemoEnabled(),
  ]);

  return NextResponse.json({
    dbConfigured: true,
    demoEnabled,
    user: auth?.user ?? null,
    shop: auth?.shop ?? null,
  });
}
