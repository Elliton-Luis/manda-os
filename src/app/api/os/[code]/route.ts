import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  getPhoneLastDigits,
  saveSharedOrder,
  StoredShareRecord,
  toLockedRecord,
  toPublicRecord,
} from "@/lib/kv";
import { ensureSchema, isTursoConfigured } from "@/lib/db";
import { hasNoteAccess } from "@/lib/note-access";
import { nextUpdatedAt } from "@/lib/order-version";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  withNoStore,
} from "@/lib/security";
import { loadCurrentSharedOrder, loadSharedOrder } from "@/lib/shared-order-store";

type RouteContext = { params: Promise<{ code: string }> };

function fail(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status });
}

async function readOrder(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`get:${ip}`, 60, 60);
  if (!allowed) {
    return fail("Muitas requisições. Tente novamente em instantes.", 429);
  }

  const { code } = await context.params;
  if (!code || !/^[a-z0-9_-]{8,16}$/i.test(code)) {
    return fail("Código inválido.", 400);
  }

  const record = await loadSharedOrder(code);
  if (!record) return fail("Ordem não encontrada.", 404);

  const unlocked = await hasNoteAccess(code, record.order.customerPhone);
  return NextResponse.json(
    unlocked ? toPublicRecord(record) : toLockedRecord(record)
  );
}

const NOT_WAITING = "Esta ordem não está mais aguardando aprovação.";
const NOTE_CHANGED = "A nota mudou. Confira os valores e aprove de novo.";

/** Grava a aprovação no banco e devolve o motivo da recusa, se houver. */
async function writeApproval(
  code: string,
  readUpdatedAt: string,
  nowIso: string
): Promise<string | null> {
  const db = await ensureSchema();
  const result = await db.execute({
    sql: "UPDATE service_orders SET status = 'aprovada', updated_at = ? WHERE share_code = ? AND status = 'orcamento' AND updated_at = ?",
    args: [nowIso, code.toLowerCase(), readUpdatedAt],
  });
  if ((result.rowsAffected ?? 0) > 0) return null;

  const current = await db.execute({
    sql: "SELECT status FROM service_orders WHERE share_code = ? LIMIT 1",
    args: [code.toLowerCase()],
  });
  return current.rows[0]?.status === "orcamento" ? NOTE_CHANGED : NOT_WAITING;
}

async function markApproved(
  code: string,
  existing: StoredShareRecord
): Promise<NextResponse> {
  const nowIso = nextUpdatedAt(existing.updatedAt);

  // Atualiza primeiro no Turso (fonte oficial) e só atualiza Redis se a gravação entrar
  if (isTursoConfigured()) {
    const refusal = await writeApproval(code, existing.updatedAt, nowIso);
    if (refusal) return fail(refusal, 409);
  }

  const updated: StoredShareRecord = {
    ...existing,
    order: { ...existing.order, status: "aprovada", updatedAt: nowIso },
    updatedAt: nowIso,
  };

  await saveSharedOrder(code, updated).catch((error) => {
    // Com o banco, a aprovação já foi gravada: o cache é descartável.
    if (!isTursoConfigured()) throw error;
  });
  return NextResponse.json(toPublicRecord(updated));
}

/** Confere, sobre a OS lida do banco, se este aparelho pode aprovar esta versão. */
async function refuseApproval(
  code: string,
  existing: StoredShareRecord,
  seenVersion: unknown
): Promise<NextResponse | null> {
  if (!getPhoneLastDigits(existing.order.customerPhone)) {
    return fail("Esta nota não tem WhatsApp cadastrado. Fale com a loja.", 409);
  }
  if (!(await hasNoteAccess(code, existing.order.customerPhone))) {
    return fail("Confirme os 4 últimos números do WhatsApp para aprovar.", 401);
  }
  if (existing.order.status !== "orcamento") return fail(NOT_WAITING, 409);
  if (seenVersion !== undefined && seenVersion !== existing.updatedAt) {
    return fail(NOTE_CHANGED, 409);
  }
  return null;
}

async function approveOrder(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) return fail("Origem não permitida.", 403);

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`patch:${ip}`, 10, 60);
  if (!allowed) {
    return fail("Muitas requisições. Tente novamente em instantes.", 429);
  }

  const { code } = await context.params;
  if (!code || !/^[a-z0-9_-]{8,16}$/i.test(code)) {
    return fail("Código inválido.", 400);
  }

  const parsed = await readJsonWithLimit<{
    action?: unknown;
    updatedAt?: unknown;
  }>(request, 4 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;
  if (parsed.data?.action !== "approve") return fail("Ação inválida.", 400);

  const existing = await loadCurrentSharedOrder(code);
  if (!existing) return fail("Ordem não encontrada.", 404);
  const refusal = await refuseApproval(code, existing, parsed.data.updatedAt);
  return refusal ?? markApproved(code, existing);
}

export async function GET(request: Request, context: RouteContext) {
  try {
    return withNoStore(await readOrder(request, context));
  } catch (error) {
    console.error("GET /api/os/[code] error:", error);
    return withNoStore(fail("Erro ao carregar a ordem de serviço.", 500));
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    return withNoStore(await approveOrder(request, context));
  } catch (error) {
    console.error("PATCH /api/os/[code] error:", error);
    return withNoStore(fail("Erro ao aprovar orçamento.", 500));
  }
}
