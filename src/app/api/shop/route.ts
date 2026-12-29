import { NextResponse } from "next/server";
import { ensureSchema, rowToShop } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { deleteFromR2ByUrl } from "@/lib/r2";
import { buildSealSignerStatements } from "@/lib/shop-seals";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  sanitizeMediaUrl,
} from "@/lib/security";

function clampStr(val: unknown, max: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`shop-put:${ip}`, 40, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas alterações em sequência. Aguarde um momento." },
      { status: 429 }
    );
  }

  if (!auth.user.isDemo && auth.shop.planStatus === "paused") {
    return NextResponse.json(
      {
        error: "Conta pausada no momento. Fale com o suporte para reativar.",
      },
      { status: 402 }
    );
  }

  try {
    const parsed = await readJsonWithLimit<Record<string, unknown>>(
      request,
      350 * 1024
    );
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data || {};
    const name = clampStr(body.name, 80);
    if (!name) {
      return NextResponse.json(
        { error: "Nome do estabelecimento é obrigatório." },
        { status: 400 }
      );
    }

    const tagline = clampStr(body.tagline, 120);
    const phone = clampStr(body.phone, 20);
    const address = clampStr(body.address, 140);
    const document = clampStr(body.document, 30);
    const terms = clampStr(body.terms, 600);
    const defaultWarrantyDays = Math.min(
      3650,
      Math.max(0, Number(body.defaultWarrantyDays) || 0)
    );
    const technicians = Array.isArray(body.technicians)
      ? body.technicians
          .map((t) => clampStr(t, 60))
          .filter(Boolean)
          .slice(0, 50)
      : [];
    const cardRates: Record<string, number> = {};
    if (body.cardRates && typeof body.cardRates === "object") {
      for (const [k, v] of Object.entries(
        body.cardRates as Record<string, unknown>
      ).slice(0, 24)) {
        const inst = Number(k);
        const pct = Number(v);
        if (
          Number.isInteger(inst) &&
          inst >= 1 &&
          inst <= 24 &&
          Number.isFinite(pct) &&
          pct >= 0 &&
          pct <= 100
        ) {
          cardRates[String(inst)] = Math.round(pct * 100) / 100;
        }
      }
    }
    const logoUrl = sanitizeMediaUrl(body.logoUrl, auth.shop.id, 250000);

    const db = await ensureSchema();
    const nowIso = new Date().toISOString();
    const previousLogoUrl = auth.shop.logoUrl;

    const signerChanged =
      name !== auth.shop.name || document !== auth.shop.document;
    const sealStatements = signerChanged
      ? await buildSealSignerStatements(db, auth.shop.id, auth.shop)
      : [];

    const shopStatement = {
      sql: `
        UPDATE shops
        SET name = ?, tagline = ?, phone = ?, address = ?, document = ?,
            default_warranty_days = ?, terms = ?, technicians_json = ?,
            card_rates_json = ?, logo_url = ?, updated_at = ?
        WHERE id = ? AND user_id = ?
      `,
      args: [
        name,
        tagline,
        phone,
        address,
        document,
        defaultWarrantyDays,
        terms,
        JSON.stringify(technicians),
        JSON.stringify(cardRates),
        logoUrl,
        nowIso,
        auth.shop.id,
        auth.user.id,
      ],
    };
    await db.batch([shopStatement, ...sealStatements], "write");

    const updated = await db.execute({
      sql: "SELECT * FROM shops WHERE id = ? LIMIT 1",
      args: [auth.shop.id],
    });

    // Deleta a logo antiga do R2 caso tenha sido trocada ou removida (aguarda concluir no serverless)
    if (previousLogoUrl && previousLogoUrl !== logoUrl) {
      await deleteFromR2ByUrl(previousLogoUrl, auth.shop.id).catch(() => {});
    }

    return NextResponse.json({
      shop: rowToShop(updated.rows[0] as unknown as Record<string, unknown>),
    });
  } catch (error) {
    console.error("PUT /api/shop error:", error);
    return NextResponse.json(
      { error: "Erro ao salvar dados da loja." },
      { status: 500 }
    );
  }
}
