export interface CompressedImage {
  blob: Blob;
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Não foi possível ler a imagem."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Erro ao converter imagem."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Comprime qualquer foto client-side para 720p (máx 1280px no lado maior) em WebP (~50-90 KB).
 */
export async function compressImageClientSide(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedImage> {
  const maxDimension = options?.maxDimension ?? 1280; // 720p (1280x720)
  const quality = options?.quality ?? 0.78;

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas não disponível neste navegador.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Tenta WebP primeiro; se o navegador não suportar, cai para JPEG
  let mimeType = "image/webp";
  let blob = await canvasToBlob(canvas, mimeType, quality);
  if (!blob || blob.type !== "image/webp") {
    mimeType = "image/jpeg";
    blob = await canvasToBlob(canvas, mimeType, quality);
  }
  if (!blob) {
    throw new Error("Falha ao comprimir imagem.");
  }

  const dataUrl = await blobToDataUrl(blob);

  return {
    blob,
    dataUrl,
    mimeType,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: blob.size,
  };
}

export async function uploadCompressedImage(
  compressed: CompressedImage,
  kind: "photo" | "logo"
): Promise<{ url: string; storage: "r2" | "inline" }> {
  try {
    const ext = compressed.mimeType === "image/webp" ? "webp" : "jpg";
    const formData = new FormData();
    formData.append(
      "file",
      new File([compressed.blob], `${kind}.${ext}`, {
        type: compressed.mimeType,
      })
    );
    formData.append("kind", kind);

    const res = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    });

    if (res.ok) {
      const data = (await res.json()) as { url?: string };
      if (data.url) {
        return { url: data.url, storage: "r2" };
      }
    }
  } catch {
    // Fallback para dataUrl comprimida se R2 ainda não estiver configurado
  }

  return { url: compressed.dataUrl, storage: "inline" };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}
