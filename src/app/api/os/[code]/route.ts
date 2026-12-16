import { NextResponse } from "next/server";
import { getSharedOrder, saveSharedOrder } from "@/lib/kv";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    if (!code || !/^[a-z0-9_-]{4,16}$/i.test(code)) {
      return NextResponse.json({ error: "Código inválido." }, { status: 400 });
    }

    const record = await getSharedOrder(code);
    if (!record) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json(record);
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
    const { code } = await context.params;
    if (!code || !/^[a-z0-9_-]{4,16}$/i.test(code)) {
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
    return NextResponse.json(updated);
  } catch (error) {
    console.error("PATCH /api/os/[code] error:", error);
    return NextResponse.json(
      { error: "Erro ao aprovar orçamento." },
      { status: 500 }
    );
  }
}
