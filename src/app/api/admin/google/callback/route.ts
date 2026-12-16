import { NextResponse } from "next/server";
import {
  consumeAdminOAuthCookie,
  createAdminCookie,
  createAdminPendingCookie,
  isAllowedAdminEmail,
  isGoogleAdminConfigured,
} from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db";
import { checkRateLimit, getClientIp, timingSafeSecretCompare } from "@/lib/kv";
import { isTotpConfigured } from "@/lib/totp";

function resolveBaseOrigin(request: Request): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const proto = request.headers.get("x-forwarded-proto") || "https";
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

export async function GET(request: Request) {
  const baseOrigin = resolveBaseOrigin(request);
  const ip = getClientIp(request);

  if (!isGoogleAdminConfigured()) {
    return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
  }

  const allowed = await checkRateLimit(`admin-oauth-cb:${ip}`, 15, 900);
  if (!allowed) {
    await logAdminAudit({
      action: "google_login",
      status: "denied",
      ip,
      detail: "Rate limit atingido no callback OAuth",
    });
    return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
  }

  const oauthCookie = await consumeAdminOAuthCookie();
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const oauthError = url.searchParams.get("error");

  if (
    oauthError ||
    !oauthCookie ||
    !code ||
    !state ||
    !timingSafeSecretCompare(state, oauthCookie.state)
  ) {
    await logAdminAudit({
      action: "google_login",
      status: "denied",
      ip,
      detail: "State OAuth inválido ou expirado",
    });
    return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
  }

  try {
    const redirectUri = `${baseOrigin}/api/admin/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: oauthCookie.codeVerifier,
      }),
      cache: "no-store",
    });

    if (!tokenRes.ok) {
      await logAdminAudit({
        action: "google_login",
        status: "error",
        ip,
        detail: `Troca de token Google falhou (${tokenRes.status})`,
      });
      return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      await logAdminAudit({
        action: "google_login",
        status: "error",
        ip,
        detail: "Access token ausente na resposta do Google",
      });
      return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
    }

    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        cache: "no-store",
      }
    );

    if (!userRes.ok) {
      await logAdminAudit({
        action: "google_login",
        status: "error",
        ip,
        detail: `Userinfo Google falhou (${userRes.status})`,
      });
      return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
    }

    const profile = (await userRes.json()) as {
      email?: string;
      email_verified?: boolean;
    };

    const email = (profile.email || "").trim().toLowerCase();
    if (!profile.email_verified || !isAllowedAdminEmail(email)) {
      await logAdminAudit({
        action: "google_login",
        status: "denied",
        ip,
        detail: `Conta não autorizada (${email || "sem email"})`,
      });
      return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
    }

    if (isTotpConfigured()) {
      await createAdminPendingCookie(email);
      await logAdminAudit({
        action: "google_login",
        status: "ok",
        ip,
        detail: "1º fator Google OK — aguardando TOTP",
      });
      return NextResponse.redirect(`${baseOrigin}/admin?stage=totp`, {
        status: 302,
      });
    }

    await createAdminCookie();
    await logAdminAudit({
      action: "google_login",
      status: "ok",
      ip,
      detail: "Login admin via Google concluído",
    });
    return NextResponse.redirect(`${baseOrigin}/admin`, { status: 302 });
  } catch {
    await logAdminAudit({
      action: "google_login",
      status: "error",
      ip,
      detail: "Exceção no fluxo OAuth Google",
    });
    return NextResponse.redirect(`${baseOrigin}/`, { status: 302 });
  }
}
