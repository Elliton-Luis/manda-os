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
import { ensureSchema, isTursoConfigured, rowToOrder, rowToShop } from "@/lib/db";

async function loadFromTursoByCode(
  code: string
): Promise<StoredShareRecord | null> {
  if (!isTursoConfigured()) return null;
  try {
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT * FROM service_orders WHERE share_code = ? LIMIT 1",
      args: [code.toLowerCase()],
    });
    if (res.rows.length === 0) return null;

    const orderRow = res.rows[0] as unknown as Record<string, unknown>;
    const shopId = String(orderRow.shop_id);
    const shopRes = await db.execute({
      sql: "SELECT * FROM shops WHERE id = ? LIMIT 1",
      args: [shopId],
    });
    if (shopRes.rows.length === 0) return null;

    const order = rowToOrder(orderRow);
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
      ownerTokenHash: hashToken(shopId),
      updatedAt: order.updatedAt,
    };

    // Reaquece o cache do Redis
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

    // 1. Tenta cache ultrarrápido no Redis
    let record = await getSharedOrder(code);

    // 2. Fallback para fonte oficial permanente no Turso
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

    const body = (await request.json()) as { action?: string };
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
    const updated: StoredShareRecord = {
      ...existing,
      order: {
        ...existing.order,
        status: "aprovada" as const,
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    };

    // Atualiza no Turso (fonte oficial) se configurado
    if (isTursoConfigured()) {
      try {
        const db = await ensureSchema();
        await db.execute({
          sql: "UPDATE service_orders SET status = 'aprovada', updated_at = ? WHERE share_code = ? AND status = 'orcamento'",
          args: [nowIso, code.toLowerCase()],
        });
      } catch (err) {
        console.error("Turso approve update error:", err);
      }
    }

    // Atualiza no cache Redis
    await saveSharedOrder(code, updated);
    return NextResponse.json(toPublicRecord(updated));
  } catch (error) {
    console.error("PATCH /api/os/[code] error:", error);
    return NextResponse.json(
      { error: "Erro ao aprovar orçamento." },
      { status: 500 }
    );
  }
}
