import { NextResponse } from "next/server";
import { isTursoConfigured } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isR2Configured, uploadToR2 } from "@/lib/r2";

const MAX_UPLOAD_BYTES = 500 * 1024; // 500 KB (fotos já vêm comprimidas em 720p ~60 KB)
const ALLOWED_MIME = new Map<string, string>([
  ["image/webp", "webp"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
]);

export async function POST(request: Request) {
  if (!isR2Configured()) {
    return NextResponse.json(
      { error: "Cloudflare R2 ainda não configurado." },
      { status: 503 }
    );
  }

  try {
    const ip = getClientIp(request);
    const allowed = await checkRateLimit(`upload:${ip}`, 30, 60);
    if (!allowed) {
      return NextResponse.json(
        { error: "Muitos uploads em sequência. Aguarde um momento." },
        { status: 429 }
      );
    }

    let folder = "public";
    if (isTursoConfigured()) {
      const auth = await getAuthenticatedContext();
      if (!auth) {
        return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
      }
      folder = `shops/${auth.shop.id}`;
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const kind = String(formData.get("kind") || "photo") === "logo" ? "logo" : "photo";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Arquivo de imagem ausente." },
        { status: 400 }
      );
    }

    const ext = ALLOWED_MIME.get(file.type);
    if (!ext) {
      return NextResponse.json(
        { error: "Formato inválido. Use WebP, JPG ou PNG." },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Imagem excede o limite de 500 KB." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const url = await uploadToR2({
      buffer,
      contentType: file.type,
      folder: `${folder}/${kind}`,
      ext,
    });

    if (!url) {
      return NextResponse.json(
        { error: "Falha ao enviar para o R2." },
        { status: 500 }
      );
    }

    return NextResponse.json({ url });
  } catch (error) {
    console.error("POST /api/upload error:", error);
    return NextResponse.json(
      { error: "Erro ao processar upload." },
      { status: 500 }
    );
  }
}
