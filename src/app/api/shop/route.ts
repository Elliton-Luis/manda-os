import { NextResponse } from "next/server";
import { ensureSchema, rowToShop } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";
import { deleteFromR2ByUrl } from "@/lib/r2";

function clampStr(val: unknown, max: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}

function sanitizeImageUrl(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith("https://") && trimmed.length <= 500) ||
    (trimmed.startsWith("data:image/") && trimmed.length <= 250000)
  ) {
    return trimmed;
  }
  return null;
}

export async function PUT(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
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
      )) {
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
    const logoUrl = sanitizeImageUrl(body.logoUrl);

    const db = await ensureSchema();
    const nowIso = new Date().toISOString();
    const previousLogoUrl = auth.shop.logoUrl;

    await db.execute({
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
    });

    const updated = await db.execute({
      sql: "SELECT * FROM shops WHERE id = ? LIMIT 1",
      args: [auth.shop.id],
    });

    // Deleta a logo antiga do R2 caso tenha sido trocada ou removida
    if (previousLogoUrl && previousLogoUrl !== logoUrl) {
      void deleteFromR2ByUrl(previousLogoUrl, auth.shop.id);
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
