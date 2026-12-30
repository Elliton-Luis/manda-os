"use client";

import { useState } from "react";
import { sendCustomerUpdate } from "@/lib/customer-requests";
import { toNationalPhoneDigits } from "@/lib/customer-search";
import { formatPhoneInput } from "@/lib/format";
import { pickChangedFields } from "@/lib/order-changes";
import { Customer } from "@/types/os";

interface CustomerEditFormProps {
  customer: Customer;
  onSaved: (customer: Customer) => void;
  onCancel: () => void;
}

const INPUT_CLASS = "glass-input mt-1 w-full rounded-lg px-3 py-2 text-sm";
const LABEL_CLASS = "block text-[11px] font-medium text-[#858081]";

function useCustomerDraft({ customer, onSaved }: CustomerEditFormProps) {
  // Como o formulário abriu: só o que mudar daqui é enviado.
  const [opened] = useState(() => ({
    name: customer.name,
    phone: formatPhoneInput(toNationalPhoneDigits(customer.phone)),
    notes: customer.notes ?? "",
  }));
  const [name, setName] = useState(opened.name);
  const [phone, setPhone] = useState(opened.phone);
  const [notes, setNotes] = useState(opened.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const changes = pickChangedFields(opened, { name, phone, notes });
      onSaved(await sendCustomerUpdate(customer.id, changes));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return { name, setName, phone, setPhone, notes, setNotes, saving, error, save };
}

type CustomerDraft = ReturnType<typeof useCustomerDraft>;

function DraftFields({ draft }: { draft: CustomerDraft }) {
  return (
    <>
      <label className={LABEL_CLASS}>
        Nome
        <input
          type="text"
          required
          maxLength={80}
          value={draft.name}
          onChange={(e) => draft.setName(e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
      <label className={LABEL_CLASS}>
        WhatsApp
        <input
          type="tel"
          inputMode="numeric"
          maxLength={15}
          value={draft.phone}
          onChange={(e) => draft.setPhone(formatPhoneInput(e.target.value))}
          className={INPUT_CLASS}
        />
      </label>
      <label className={LABEL_CLASS}>
        Observação
        <textarea
          rows={2}
          maxLength={300}
          value={draft.notes}
          onChange={(e) => draft.setNotes(e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
    </>
  );
}

export function CustomerEditForm(props: CustomerEditFormProps) {
  const draft = useCustomerDraft(props);

  return (
    <form onSubmit={draft.save} className="space-y-3">
      <DraftFields draft={draft} />
      {draft.error && (
        <p role="alert" className="text-xs font-medium text-[#7d434a]">
          {draft.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={props.onCancel}
          className="btn-glass rounded-lg px-3 py-2 text-xs font-medium"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={draft.saving}
          className="btn-ink rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
        >
          {draft.saving ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </form>
  );
}
