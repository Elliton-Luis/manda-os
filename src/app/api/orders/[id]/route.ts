import { NextResponse } from "next/server";
import {
  ensureSchema,
  getOrderPhotos,
  rowToOrder,
} from "@/lib/db";
import { AuthenticatedContext, getAuthenticatedContext } from "@/lib/auth";
import {
  checkRateLimit,
  deleteSharedOrder,
  getClientIp,
} from "@/lib/kv";
import { applySavedEditEffects } from "@/lib/order-edit-effects";
import { OrderEditResult, saveOrderEdit } from "@/lib/order-edit-store";
import { linkOrderCustomer } from "@/lib/customers";
import { deleteFromR2ByUrl } from "@/lib/r2";
import {
  isSameOriginRequest,
  readJsonWithLimit,
} from "@/lib/security";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-one:${ip}`, 120, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas requisições. Aguarde um momento." },
      { status: 429 }
    );
  }

  try {
    const { id } = await context.params;
    const db = await ensureSchema();
    const res = await db.execute({
      sql: "SELECT * FROM service_orders WHERE id = ? AND shop_id = ? LIMIT 1",
      args: [id, auth.shop.id],
    });

    if (res.rows.length === 0) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    const row = res.rows[0] as unknown as Record<string, unknown>;
    const order = rowToOrder(row);
    const photos = await getOrderPhotos(order.id, row.photos_json);
    return NextResponse.json({
      order: { ...order, photos: photos.length > 0 ? photos : undefined },
    });
  } catch (error) {
    console.error("GET /api/orders/[id] error:", error);
    return NextResponse.json(
      { error: "Erro ao carregar ordem." },
      { status: 500 }
    );
  }
}

function fail(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status });
}

// Se a ligação falhar, a OS fica sem cliente e a próxima listagem a liga.
async function tryLinkEditedOrder(
  { previous, updated }: Extract<OrderEditResult, { outcome: "saved" }>,
  shopId: string
): Promise<string | undefined> {
  if (updated.customerId) return updated.customerId;
  try {
    return await linkOrderCustomer(shopId, updated, previous);
  } catch (error) {
    console.error("PATCH /api/orders/[id] customer error:", error);
    return undefined;
  }
}

async function editOrder(
  request: Request,
  orderId: string,
  shop: AuthenticatedContext["shop"]
): Promise<NextResponse> {
  const parsed = await readJsonWithLimit<Record<string, unknown>>(
    request,
    900 * 1024
  );
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data || {};

  const edit = await saveOrderEdit({ orderId, body, shop });
  if (edit.outcome === "missing") return fail("Ordem não encontrada.", 404);
  if (edit.outcome === "conflict") {
    return fail("A OS mudou enquanto era salva. Tente de novo.", 409);
  }
  edit.updated.customerId = await tryLinkEditedOrder(edit, shop.id);
  await applySavedEditEffects(edit, shop, body.photos !== undefined);
  return NextResponse.json({ order: edit.updated });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginRequest(request)) return fail("Origem não permitida.", 403);

  const auth = await getAuthenticatedContext();
  if (!auth) return fail("Não autenticado.", 401);

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-patch:${ip}`, 90, 60);
  if (!allowed) {
    return fail("Muitas atualizações em sequência. Aguarde um momento.", 429);
  }

  if (!auth.user.isDemo && auth.shop.planStatus === "paused") {
    return fail("Conta pausada no momento. Fale com o suporte para reativar.", 402);
  }

  try {
    const { id } = await context.params;
    return await editOrder(request, id, auth.shop);
  } catch (error) {
    console.error("PATCH /api/orders/[id] error:", error);
    return fail("Erro ao atualizar ordem.", 500);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

  const auth = await getAuthenticatedContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`orders-delete:${ip}`, 60, 60);
  if (!allowed) {
    return NextResponse.json(
      { error: "Muitas exclusões em sequência. Aguarde um momento." },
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
    const { id } = await context.params;
    const db = await ensureSchema();

    const existingRes = await db.execute({
      sql: "SELECT share_code, photos_json FROM service_orders WHERE id = ? AND shop_id = ? LIMIT 1",
      args: [id, auth.shop.id],
    });

    const oldPhotos =
      existingRes.rows.length > 0
        ? await getOrderPhotos(id, existingRes.rows[0].photos_json)
        : [];

    await db.execute({
      sql: "DELETE FROM order_photos WHERE order_id = ? AND shop_id = ?",
      args: [id, auth.shop.id],
    });

    const deleteRes = await db.execute({
      sql: "DELETE FROM service_orders WHERE id = ? AND shop_id = ?",
      args: [id, auth.shop.id],
    });

    if (deleteRes.rowsAffected === 0) {
      return NextResponse.json(
        { error: "Ordem não encontrada." },
        { status: 404 }
      );
    }

    if (existingRes.rows.length > 0) {
      const shareCode = existingRes.rows[0].share_code
        ? String(existingRes.rows[0].share_code)
        : null;
      if (shareCode) {
        try {
          await deleteSharedOrder(shareCode);
        } catch {
          // ignore
        }
      }

      if (oldPhotos.length > 0) {
        await Promise.allSettled(
          oldPhotos.map((photo) => deleteFromR2ByUrl(photo, auth.shop.id))
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/orders/[id] error:", error);
    return NextResponse.json(
      { error: "Erro ao excluir ordem." },
      { status: 500 }
    );
  }
}
