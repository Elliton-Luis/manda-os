import { NextResponse } from "next/server";
import { saveSharedOrder, StoredShareRecord } from "@/lib/kv";
import { ServiceOrder, ShopProfile } from "@/types/os";

const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

function generateShortCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * CODE_ALPHABET.length);
    code += CODE_ALPHABET[idx];
  }
  return code;
}

function isValidCode(code?: string): code is string {
  return Boolean(code && /^[a-z0-9_-]{4,16}$/i.test(code));
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      code?: string;
      order?: ServiceOrder;
      shop?: ShopProfile;
    };

    if (!body?.order?.id || !body?.order?.customerName || !body?.shop?.name) {
      return NextResponse.json(
        { error: "Dados da ordem de serviço incompletos." },
        { status: 400 }
      );
    }

    const code = isValidCode(body.code)
      ? body.code.toLowerCase()
      : isValidCode(body.order.shareCode)
        ? body.order.shareCode.toLowerCase()
        : generateShortCode(6);

    const record: StoredShareRecord = {
      order: {
        ...body.order,
        shareCode: code,
      },
      shop: {
        name: body.shop.name,
        phone: body.shop.phone || "",
        address: body.shop.address || "",
        document: body.shop.document || "",
        terms: body.shop.terms || "",
      },
      updatedAt: new Date().toISOString(),
    };

    const { persistent } = await saveSharedOrder(code, record);

    return NextResponse.json({ code, persistent });
  } catch (error) {
    console.error("POST /api/os error:", error);
    return NextResponse.json(
      { error: "Não foi possível salvar o link compartilhável." },
      { status: 500 }
    );
  }
}
