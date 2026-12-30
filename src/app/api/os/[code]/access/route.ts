import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  getPhoneLastDigits,
  timingSafeSecretCompare,
  StoredShareRecord,
  toPublicRecord,
} from "@/lib/kv";
import {
  countUnlockAttempt,
  grantNoteAccess,
  resetShortUnlockLimit,
} from "@/lib/note-access";
import {
  isSameOriginRequest,
  readJsonWithLimit,
  withNoStore,
} from "@/lib/security";
import { loadCurrentSharedOrder } from "@/lib/shared-order-store";

type RouteContext = { params: Promise<{ code: string }> };

function fail(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status });
}

async function compareAndOpen(
  code: string,
  typed: string,
  record: StoredShareRecord
): Promise<NextResponse> {
  const expected = getPhoneLastDigits(record.order.customerPhone);
  if (!expected) {
    return fail("Esta nota não tem WhatsApp cadastrado. Fale com a loja.", 409);
  }

  const blocked = await countUnlockAttempt(code);
  if (blocked) return fail(blocked, 429);
  if (!timingSafeSecretCompare(typed, expected)) {
    return fail(
      "Números incorretos. Confira os 4 últimos números do WhatsApp.",
      403
    );
  }

  await resetShortUnlockLimit(code);
  await grantNoteAccess(code, expected);
  return NextResponse.json(toPublicRecord(record));
}

async function unlockOrder(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) return fail("Origem não permitida.", 403);

  const allowed = await checkRateLimit(
    `note-access-ip:${getClientIp(request)}`,
    30,
    60
  );
  if (!allowed) {
    return fail("Muitas requisições. Tente novamente em instantes.", 429);
  }

  const { code } = await context.params;
  if (!code || !/^[a-z0-9_-]{8,16}$/i.test(code)) {
    return fail("Código inválido.", 400);
  }

  const parsed = await readJsonWithLimit<{ phoneLastDigits?: unknown }>(
    request,
    1024
  );
  if (parsed.errorResponse) return parsed.errorResponse;
  const typed = parsed.data?.phoneLastDigits;
  if (typeof typed !== "string" || !/^\d{4}$/.test(typed)) {
    return fail("Digite os 4 últimos números do WhatsApp.", 400);
  }

  const record = await loadCurrentSharedOrder(code);
  if (!record) return fail("Ordem não encontrada.", 404);
  return compareAndOpen(code, typed, record);
}

export async function POST(request: Request, context: RouteContext) {
  try {
    return withNoStore(await unlockOrder(request, context));
  } catch (error) {
    console.error("POST /api/os/[code]/access error:", error);
    return withNoStore(fail("Erro ao abrir a nota.", 500));
  }
}
