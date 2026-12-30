"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { formatOrderNumber, sanitizePhone } from "@/lib/format";
import { SharedOrderRecord, unlockSharedOrder } from "@/lib/share";

interface NoteUnlockFormProps {
  code: string;
  canUnlock: boolean;
  shopPhone: string;
  orderNumber: number;
  onUnlocked: (record: SharedOrderRecord) => void;
}

function ContactShop({
  shopPhone,
  orderNumber,
}: Pick<NoteUnlockFormProps, "shopPhone" | "orderNumber">) {
  const phone = sanitizePhone(shopPhone || "");
  const text = encodeURIComponent(
    `Olá! Gostaria de ver a OS ${formatOrderNumber(orderNumber)}.`
  );
  return (
    <div className="space-y-3 text-center">
      <p className="text-xs text-[#454142]">
        Para ver a nota completa, fale com a loja.
      </p>
      {phone && (
        <a
          href={`https://wa.me/${phone}?text=${text}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-ink inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Falar com a loja
        </a>
      )}
    </div>
  );
}

function useNoteUnlock(
  code: string,
  onUnlocked: NoteUnlockFormProps["onUnlocked"]
) {
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [opening, setOpening] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setOpening(true);
    try {
      onUnlocked(await unlockSharedOrder(code, digits));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível abrir a nota."
      );
    } finally {
      setOpening(false);
    }
  }

  return { digits, setDigits, error, opening, handleSubmit };
}

function DigitsInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (digits: string) => void;
}) {
  return (
    <input
      id="phone-last-digits"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={4}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      className="glass-input w-28 rounded-lg px-3.5 py-2 text-center font-mono text-sm tracking-widest"
    />
  );
}

function PhoneDigitsForm({
  code,
  onUnlocked,
}: Pick<NoteUnlockFormProps, "code" | "onUnlocked">) {
  const { digits, setDigits, error, opening, handleSubmit } = useNoteUnlock(
    code,
    onUnlocked
  );
  return (
    <form onSubmit={handleSubmit} className="no-print space-y-3">
      <label
        htmlFor="phone-last-digits"
        className="block text-xs font-medium text-[#454142]"
      >
        Para ver a nota completa, digite os 4 últimos números do seu WhatsApp
      </label>
      <div className="flex gap-2">
        <DigitsInput value={digits} onChange={setDigits} />
        <button
          type="submit"
          disabled={opening}
          className="btn-ink rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
        >
          {opening ? "Abrindo..." : "Abrir nota"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-[#7d434a]">
          {error}
        </p>
      )}
    </form>
  );
}

export function NoteUnlockForm({
  code,
  canUnlock,
  shopPhone,
  orderNumber,
  onUnlocked,
}: NoteUnlockFormProps) {
  if (!canUnlock) {
    return <ContactShop shopPhone={shopPhone} orderNumber={orderNumber} />;
  }
  return <PhoneDigitsForm code={code} onUnlocked={onUnlocked} />;
}
