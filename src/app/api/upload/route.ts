import { NextResponse } from "next/server";
import { isTursoConfigured } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/kv";
import { isR2Configured, uploadToR2 } from "@/lib/r2";
import { detectImageFormat, isSameOriginRequest } from "@/lib/security";

const MAX_UPLOAD_BYTES = 500 * 1024; // 500 KB (fotos já vêm comprimidas em 720p ~60 KB)

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  }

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
    if (isTursoConfigured() || process.env.NODE_ENV === "production") {
      const auth = await getAuthenticatedContext();
      if (!auth) {
        return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
      }
      if (!auth.user.isDemo && auth.shop.planStatus === "paused") {
        return NextResponse.json(
          { error: "Conta pausada no momento." },
          { status: 402 }
        );
      }
      folder = `shops/${auth.shop.id}`;
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_UPLOAD_BYTES + 64 * 1024) {
      return NextResponse.json(
        { error: "Imagem excede o limite de 500 KB." },
        { status: 413 }
      );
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

    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Imagem inválida ou excede o limite de 500 KB." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Validação real de magic bytes (não confia no header Content-Type/file.type enviado pelo cliente)
    const detected = detectImageFormat(buffer);
    if (!detected) {
      return NextResponse.json(
        { error: "Arquivo não é uma imagem WebP, JPG ou PNG válida." },
        { status: 400 }
      );
    }

    const url = await uploadToR2({
      buffer,
      contentType: detected.mime,
      folder: `${folder}/${kind}`,
      ext: detected.ext,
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
