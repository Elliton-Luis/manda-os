"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { ServiceOrder } from "@/types/os";
import { formatDate } from "@/lib/format";
import { buildVerifyUrl } from "@/lib/share";

interface WarrantyBadgeProps {
  order: Omit<ServiceOrder, "ownerToken">;
  onGenerateSeal?: () => Promise<void>;
  generating?: boolean;
}

export function WarrantyBadge({
  order,
  onGenerateSeal,
  generating,
}: WarrantyBadgeProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const seal = order.warrantySeal;
  const code = order.shareCode;

  const verifyPath = code ? `/verificar/${code}` : "";

  useEffect(() => {
    if (!seal || !code || typeof window === "undefined") return;
    const url = buildVerifyUrl(window.location.origin, code);
    let active = true;

    QRCode.toDataURL(url, {
      width: 140,
      margin: 1,
      color: {
        dark: "#201d1e",
        light: "#f6f9fe",
      },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        // ignore QR generation errors
      });

    return () => {
      active = false;
    };
  }, [seal, code]);

  if (!seal || !code) {
    if (!onGenerateSeal) return null;
    return (
      <div className="no-print mt-4 flex items-center justify-between gap-3 rounded-lg bg-[#1b191a]/[0.03] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-[#5c5758]">
          <ShieldCheck className="h-4 w-4 text-[#858081]" />
          <span>Gerar selo antifalsificação com QR Code para garantia</span>
        </div>
        <button
          type="button"
          onClick={onGenerateSeal}
          disabled={generating}
          className="btn-glass shrink-0 rounded-md px-3 py-1 text-[11px] font-medium disabled:opacity-60"
        >
          {generating ? "Assinando..." : "Gerar selo"}
        </button>
      </div>
    );
  }

  const isExpired = seal.expiresAt
    ? new Date(seal.expiresAt).getTime() < Date.now()
    : false;

  return (
    <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-[#1b191a]/[0.08] bg-[#f6f9fe]/80 p-3.5">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-[#e2f1e8]/90 px-2 py-0.5 text-[11px] font-medium text-[#285e40] ring-1 ring-[#9dcbb0]/55">
            <ShieldCheck className="h-3 w-3" />
            Nota autenticada
          </span>

          {seal.expiresAt && (
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                isExpired
                  ? "bg-[#f5e6e8]/85 text-[#7d434a] ring-1 ring-[#dcb3b8]/45"
                  : "bg-[#1b191a]/[0.05] text-[#454142]"
              }`}
            >
              {isExpired
                ? `Garantia expirada em ${formatDate(seal.expiresAt)}`
                : `Válida até ${formatDate(seal.expiresAt)}`}
            </span>
          )}
        </div>

        <p className="font-mono text-xs font-semibold tracking-wide text-[#1b191a]">
          {seal.authCode}
        </p>

        <p className="text-[11px] text-[#858081]">
          Escaneie o QR Code ou{" "}
          <Link
            href={verifyPath}
            className="text-[#454142] underline underline-offset-2 hover:text-[#1b191a]"
          >
            verifique a autenticidade
          </Link>{" "}
          desta nota de garantia.
        </p>
      </div>

      {qrDataUrl && (
        <Link
          href={verifyPath}
          title="Verificar autenticidade da garantia"
          className="shrink-0 overflow-hidden rounded-lg border border-[#1b191a]/[0.08] bg-[#f6f9fe] p-1"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`QR Code de verificação ${seal.authCode}`}
            width={68}
            height={68}
            className="h-[68px] w-[68px]"
          />
        </Link>
      )}
    </div>
  );
}
