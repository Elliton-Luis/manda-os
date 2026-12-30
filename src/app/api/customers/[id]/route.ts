import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth";
import { CustomerUpdateResult, updateCustomer } from "@/lib/customers";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isSameOriginRequest, readJsonWithLimit } from "@/lib/security";

const MAX_BODY_BYTES = 16 * 1024;

function fail(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status });
}

function respond(result: CustomerUpdateResult): NextResponse {
  if (result.outcome === "saved") {
    return NextResponse.json({ customer: result.customer });
  }
  if (result.outcome === "missing") return fail("Cliente não encontrado.", 404);
  return fail(result.message, result.outcome === "invalid" ? 400 : 409);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginRequest(request)) return fail("Origem não permitida.", 403);

  const auth = await getAuthenticatedContext();
  if (!auth) return fail("Não autenticado.", 401);

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`customers-patch:${ip}`, 60, 60);
  if (!allowed) {
    return fail("Muitas atualizações em sequência. Aguarde um momento.", 429);
  }

  if (!auth.user.isDemo && auth.shop.planStatus === "paused") {
    return fail("Conta pausada no momento. Fale com o suporte para reativar.", 402);
  }

  try {
    const parsed = await readJsonWithLimit<Record<string, unknown>>(
      request,
      MAX_BODY_BYTES
    );
    if (parsed.errorResponse) return parsed.errorResponse;
    const { id } = await context.params;
    return respond(await updateCustomer(auth.shop.id, id, parsed.data || {}));
  } catch (error) {
    console.error("PATCH /api/customers/[id] error:", error);
    return fail("Erro ao atualizar cliente.", 500);
  }
}
