import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth";
import { linkOrdersWithoutCustomer, listCustomers } from "@/lib/customers";
import { checkRateLimit, getClientIp } from "@/lib/kv";

function fail(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status });
}

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth) return fail("Não autenticado.", 401);

  const ip = getClientIp(request);
  const allowed = await checkRateLimit(`customers-get:${ip}`, 120, 60);
  if (!allowed) return fail("Muitas requisições. Aguarde um momento.", 429);

  try {
    try {
      await linkOrdersWithoutCustomer(auth.shop.id);
    } catch (error) {
      console.error("GET /api/customers link error:", error);
    }
    const customers = await listCustomers(auth.shop.id);
    return NextResponse.json({ customers });
  } catch (error) {
    console.error("GET /api/customers error:", error);
    return fail("Erro ao carregar clientes.", 500);
  }
}
