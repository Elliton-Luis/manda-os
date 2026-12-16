import { NextResponse } from "next/server";
import { connection } from "next/server";
import { isTursoConfigured } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";

export async function GET() {
  await connection();
  const dbConfigured = isTursoConfigured();
  if (!dbConfigured) {
    return NextResponse.json({
      dbConfigured: false,
      user: null,
      shop: null,
    });
  }

  const auth = await getAuthenticatedContext();
  return NextResponse.json({
    dbConfigured: true,
    user: auth?.user ?? null,
    shop: auth?.shop ?? null,
  });
}
