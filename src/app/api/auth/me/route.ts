import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  getDemoEnabled,
  getRegistrationEnabled,
  isTursoConfigured,
} from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";

export async function GET() {
  await connection();
  const dbConfigured = isTursoConfigured();
  if (!dbConfigured) {
    return NextResponse.json({
      dbConfigured: false,
      demoEnabled: true,
      registrationEnabled: true,
      user: null,
      shop: null,
    });
  }

  const [auth, demoEnabled, registrationEnabled] = await Promise.all([
    getAuthenticatedContext(),
    getDemoEnabled(),
    getRegistrationEnabled(),
  ]);

  return NextResponse.json({
    dbConfigured: true,
    demoEnabled,
    registrationEnabled,
    user: auth?.user ?? null,
    shop: auth?.shop ?? null,
  });
}
