import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  getSharedOrder,
  saveSharedOrder,
  toPublicRecord,
} from "@/lib/kv";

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
    if (!code || !/^[a-z0-9_-]{6,16}$/i.test(code)) {
      return NextResponse.json({ error: "Código inválido." }, { status: 400 });
    }

    const record = await getSharedOrder(code);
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
    if (!code || !/^[a-z0-9_-]{6,16}$/i.test(code)) {
      return NextResponse.json({ error: "Código inválido." }, { status: 400 });
    }

    const body = (await request.json()) as { action?: string };
    if (body.action !== "approve") {
      return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }

    const existing = await getSharedOrder(code);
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
    const updated = {
      ...existing,
      order: {
        ...existing.order,
        status: "aprovada" as const,
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    };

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
