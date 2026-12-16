"use client";

import { useEffect, useRef, useState } from "react";
import { Move, X, ZoomIn } from "lucide-react";
import { CompressedImage } from "@/lib/image-compress";

interface LogoCropModalProps {
  file: File;
  onCancel: () => void;
  onConfirm: (compressed: CompressedImage) => void;
}

const VIEWPORT_SIZE = 240;
const OUTPUT_SIZE = 320;

export function LogoCropModal({
  file,
  onCancel,
  onConfirm,
}: LogoCropModalProps) {
  const [imageUrl, setImageUrl] = useState("");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    null
  );
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ dragging: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Escala base para preencher o quadrado (cover) sem sobrar nenhuma borda
  const baseScale = naturalSize
    ? Math.max(VIEWPORT_SIZE / naturalSize.w, VIEWPORT_SIZE / naturalSize.h)
    : 1;
  const displayWidth = naturalSize ? naturalSize.w * baseScale * zoom : VIEWPORT_SIZE;
  const displayHeight = naturalSize ? naturalSize.h * baseScale * zoom : VIEWPORT_SIZE;

  function clampOffset(x: number, y: number, nextZoom = zoom) {
    if (!naturalSize) return { x: 0, y: 0 };
    const w = naturalSize.w * baseScale * nextZoom;
    const h = naturalSize.h * baseScale * nextZoom;
    const maxX = Math.max(0, (w - VIEWPORT_SIZE) / 2);
    const maxY = Math.max(0, (h - VIEWPORT_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(
      clampOffset(dragRef.current.originX + dx, dragRef.current.originY + dy)
    );
  }

  function handlePointerUp() {
    dragRef.current.dragging = false;
  }

  function handleZoomChange(nextZoom: number) {
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
  }

  async function handleConfirmCrop() {
    if (!imgRef.current || !naturalSize) return;
    setExporting(true);

    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const totalScale = baseScale * zoom;
      // Posição do canto superior esquerdo do viewport em coordenadas da imagem original
      const imgLeftInViewport = (VIEWPORT_SIZE - displayWidth) / 2 + offset.x;
      const imgTopInViewport = (VIEWPORT_SIZE - displayHeight) / 2 + offset.y;

      const sx = Math.max(0, -imgLeftInViewport / totalScale);
      const sy = Math.max(0, -imgTopInViewport / totalScale);
      const sSize = VIEWPORT_SIZE / totalScale;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        imgRef.current,
        sx,
        sy,
        sSize,
        sSize,
        0,
        0,
        OUTPUT_SIZE,
        OUTPUT_SIZE
      );

      let mimeType = "image/webp";
      let blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mimeType, 0.85)
      );
      if (!blob || blob.type !== "image/webp") {
        mimeType = "image/jpeg";
        blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, mimeType, 0.85)
        );
      }
      if (!blob) return;

      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ""));
        reader.readAsDataURL(blob);
      });

      onConfirm({
        blob,
        dataUrl,
        mimeType,
        width: OUTPUT_SIZE,
        height: OUTPUT_SIZE,
        sizeBytes: blob.size,
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1b191a]/60 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="glass-card w-full max-w-xs rounded-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#1b191a]">
            Ajustar logo (1:1)
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar"
            className="rounded-md p-1 text-[#858081] hover:bg-[#1b191a]/[0.06] hover:text-[#1b191a]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1 flex items-center gap-1 text-[11px] text-[#5c5758]">
          <Move className="h-3 w-3" />
          Arraste para enquadrar sem bordas
        </p>

        {/* Área quadrada de recorte */}
        <div className="mt-4 flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
            className="relative cursor-grab touch-none overflow-hidden rounded-xl border-2 border-[#201d1e]/25 bg-[#eef2f7] active:cursor-grabbing"
          >
            {imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Prévia da logo"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({
                    w: target.naturalWidth || 1,
                    h: target.naturalHeight || 1,
                  });
                  setOffset({ x: 0, y: 0 });
                  setZoom(1);
                }}
                style={{
                  width: `${displayWidth}px`,
                  height: `${displayHeight}px`,
                  left: `${(VIEWPORT_SIZE - displayWidth) / 2 + offset.x}px`,
                  top: `${(VIEWPORT_SIZE - displayHeight) / 2 + offset.y}px`,
                }}
                className="pointer-events-none absolute max-w-none select-none"
              />
            )}
          </div>
        </div>

        {/* Controle de Zoom */}
        <div className="mt-4 flex items-center gap-2.5">
          <ZoomIn className="h-4 w-4 shrink-0 text-[#5c5758]" />
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            aria-label="Zoom da logo"
            className="w-full accent-[#201d1e]"
          />
          <span className="w-9 text-right font-mono text-[11px] text-[#5c5758]">
            {zoom.toFixed(1)}x
          </span>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="btn-glass rounded-lg px-3.5 py-2 text-xs font-medium"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={exporting || !naturalSize}
            onClick={handleConfirmCrop}
            className="btn-ink rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
          >
            {exporting ? "Aplicando..." : "Usar logo"}
          </button>
        </div>
      </div>
    </div>
  );
}
