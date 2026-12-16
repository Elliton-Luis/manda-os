import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  isGoogleAdminConfigured,
  setAdminOAuthCookie,
  verifyAdminEntryAccess,
} from "@/lib/admin-auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

function resolveBaseOrigin(request: Request): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const proto = request.headers.get("x-forwarded-proto") || "https";
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  if (!isGoogleAdminConfigured()) {
    return NextResponse.json(
      { error: "Google Auth do admin ainda não está configurado." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`admin-oauth-start:${ip}`, 10, 900);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas tentativas. Aguarde 15 minutos." },
      { status: 429 }
    );
  }

  const parsed = await readJsonWithLimit<{ entryKey?: unknown }>(request, 4 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;

  const entryKey =
    typeof parsed.data?.entryKey === "string" ? parsed.data.entryKey : "";
  if (!(await verifyAdminEntryAccess(entryKey))) {
    return NextResponse.json({ error: "Acesso negado." }, { status: 404 });
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  await setAdminOAuthCookie(state, codeVerifier);

  const redirectUri = `${resolveBaseOrigin(request)}/api/admin/google/callback`;
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  return NextResponse.json({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  });
}
