"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Image as ImageIcon, RefreshCw, Smartphone, X } from "lucide-react";

interface CameraCaptureModalProps {
  onCapture: (file: File) => void;
  onSelectFiles: (files: File[]) => void;
  onClose: () => void;
}

export function CameraCaptureModal({
  onCapture,
  onSelectFiles,
  onClose,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    async function startCamera() {
      setReady(false);
      setError("");

      // Para stream anterior antes de abrir o novo
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        if (active) {
          setError(
            "Câmera ao vivo indisponível neste navegador. Use a câmera do celular ou a galeria abaixo."
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setReady(true);
        }
      } catch {
        if (active) {
          setError(
            "Não foi possível abrir a câmera ao vivo. Você pode usar a câmera nativa do aparelho abaixo."
          );
        }
      }
    }

    void startCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode]);

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length > 0) {
      onSelectFiles(files);
    }
  }

  function handleSnap() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        onCapture(file);
      },
      "image/jpeg",
      0.92
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1b191a]/80 p-4 backdrop-blur-sm">
      <div className="glass-card w-full max-w-md overflow-hidden rounded-xl">
        <div className="flex items-center justify-between border-b border-[#1b191a]/[0.08] px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1b191a]">
            <Camera className="h-4 w-4 text-[#5c5758]" />
            <span>Câmera</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) =>
                  prev === "environment" ? "user" : "environment"
                )
              }
              title="Trocar câmera (traseira/frontal)"
              className="btn-glass flex h-8 w-8 items-center justify-center rounded-lg"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar câmera"
              className="btn-glass flex h-8 w-8 items-center justify-center rounded-lg"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative aspect-[4/3] w-full bg-[#1b191a]">
          {error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-[#f4f7fc]/85">
              <p>{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#f4f7fc] px-3.5 py-2 text-xs font-semibold text-[#1b191a]">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Câmera do celular</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileInput}
                    className="sr-only"
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#f4f7fc]/30 bg-[#f4f7fc]/10 px-3.5 py-2 text-xs font-medium text-[#f4f7fc]">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Galeria</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileInput}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <button
            type="button"
            onClick={onClose}
            className="btn-glass rounded-lg px-4 py-2.5 text-xs font-medium"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!ready || Boolean(error)}
            onClick={handleSnap}
            className="btn-ink inline-flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            <Camera className="h-4 w-4" />
            <span>Capturar foto</span>
          </button>
        </div>
      </div>
    </div>
  );
}
