import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  getSharedOrder,
  hashToken,
  saveSharedOrder,
  StoredShareRecord,
  toPublicRecord,
} from "@/lib/kv";
import {
  ensureSchema,
  getOrderPhotos,
  isTursoConfigured,
  rowToOrder,
  rowToShop,
} from "@/lib/db";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

async function loadFromTursoByCode(
  code: string
): Promise<StoredShareRecord | null> {
  if (!isTursoConfigured()) return null;
  try {
    const db = await ensureSchema();
    // Uma transação só: a troca do nome da loja não mistura dados novos e antigos.
    const [res, shopRes] = await db.batch(
      [
        {
          sql: "SELECT * FROM service_orders WHERE share_code = ? LIMIT 1",
          args: [code.toLowerCase()],
        },
        {
          sql: `
            SELECT * FROM shops
            WHERE id = (SELECT shop_id FROM service_orders WHERE share_code = ?)
            LIMIT 1
          `,
          args: [code.toLowerCase()],
        },
      ],
      "read"
    );
    if (res.rows.length === 0 || shopRes.rows.length === 0) return null;

    const orderRow = res.rows[0] as unknown as Record<string, unknown>;

    const orderBase = rowToOrder(orderRow);
    const photos = await getOrderPhotos(orderBase.id, orderRow.photos_json);
    const order = {
      ...orderBase,
      photos: photos.length > 0 ? photos : undefined,
    };
    const shop = rowToShop(
      shopRes.rows[0] as unknown as Record<string, unknown>
    );

    const record: StoredShareRecord = {
      order,
      shop: {
        name: shop.name,
        phone: shop.phone,
        address: shop.address,
        document: shop.document,
        terms: shop.terms,
        logoUrl: shop.logoUrl,
      },
      // Token aleatório nunca exposto ao cliente (impede mutação externa do cache)
      ownerTokenHash: hashToken(crypto.randomBytes(32).toString("hex")),
      updatedAt: order.updatedAt,
    };

    void saveSharedOrder(code, record).catch(() => {});
    return record;
  } catch {
    return null;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`get:${ip}`, 60, 60);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas requisições. Tente novamente em instantes." },
        { status: 429 }
      );
    }

    const { code } = await context.params;
    if (!code || !/^[a-z0-9_-]{8,16}$/i.test(code)) {
      return NextResponse.json({ error: "Código inválido." }, { status: 400 });
    }

    let record = await getSharedOrder(code);
    if (!record) {
      record = await loadFromTursoByCode(code);
    }

    if (!record) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json(toPublicRecord(record));
  } catch (error) {
    console.error("GET /api/os/[code] error:", error);
    return NextResponse.json(
      { error: "Erro ao carregar a ordem de serviço." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
    }

    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`patch:${ip}`, 10, 60);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitas requisições. Tente novamente em instantes." },
        { status: 429 }
      );
    }

    const { code } = await context.params;
    if (!code || !/^[a-z0-9_-]{8,16}$/i.test(code)) {
      return NextResponse.json({ error: "Código inválido." }, { status: 400 });
    }

    const parsed = await readJsonWithLimit<{ action?: unknown }>(request, 4 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;
    const body = parsed.data || {};
    if (body.action !== "approve") {
      return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }

    let existing = await getSharedOrder(code);
    if (!existing) {
      existing = await loadFromTursoByCode(code);
    }

    if (!existing) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    if (existing.order.status !== "orcamento") {
      return NextResponse.json(
        { error: "Esta ordem não está mais aguardando aprovação." },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();

    // Atualiza primeiro no Turso (fonte oficial) e só atualiza Redis se confirmar rowsAffected > 0
    if (isTursoConfigured()) {
      const db = await ensureSchema();
      const result = await db.execute({
        sql: "UPDATE service_orders SET status = 'aprovada', updated_at = ? WHERE share_code = ? AND status = 'orcamento'",
        args: [nowIso, code.toLowerCase()],
      });
      if ((result.rowsAffected ?? 0) === 0) {
        return NextResponse.json(
          { error: "Esta ordem não está mais aguardando aprovação." },
          { status: 409 }
        );
      }
    }

    const updated: StoredShareRecord = {
      ...existing,
      order: {
        ...existing.order,
        status: "aprovada" as const,
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    };

    await saveSharedOrder(code, updated).catch((error) => {
      // Com o banco, a aprovação já foi gravada: o cache é descartável.
      if (!isTursoConfigured()) throw error;
    });
    return NextResponse.json(toPublicRecord(updated));
  } catch (error) {
    console.error("PATCH /api/os/[code] error:", error);
    return NextResponse.json(
      { error: "Erro ao aprovar orçamento." },
      { status: 500 }
    );
  }
}
