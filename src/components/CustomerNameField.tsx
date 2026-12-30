"use client";

import { useId, useLayoutEffect, useState } from "react";
import { CustomerSuggestionList } from "@/components/CustomerSuggestionList";
import { searchCustomers, toNationalPhoneDigits } from "@/lib/customer-search";
import { formatPhoneInput } from "@/lib/format";
import { Customer } from "@/types/os";

const MIN_QUERY_LENGTH = 2;
const MAX_SUGGESTIONS = 5;

interface CustomerNameFieldProps {
  customers: Customer[] | null;
  value: string;
  onChange: (name: string) => void;
  onSelect: (name: string, phone: string) => void;
}

function useSuggestions({
  customers,
  value,
  onSelect,
}: CustomerNameFieldProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const matches =
    open && value.trim().length >= MIN_QUERY_LENGTH
      ? searchCustomers(customers ?? [], value).slice(0, MAX_SUGGESTIONS)
      : [];

  // A tela escondida pelo Next não pode voltar com a lista aberta.
  useLayoutEffect(() => () => setOpen(false), []);

  function show(visible: boolean) {
    setOpen(visible);
    setActiveIndex(-1);
  }

  function select(customer: Customer) {
    const digits = toNationalPhoneDigits(customer.phone);
    onSelect(customer.name, formatPhoneInput(digits));
    show(false);
  }

  function move(step: 1 | -1) {
    const count = matches.length;
    const start = activeIndex < 0 && step < 0 ? 0 : activeIndex;
    setActiveIndex((start + step + count) % count);
  }

  return { matches, activeIndex, show, select, move };
}

function handleSuggestionKeys(
  event: React.KeyboardEvent,
  { matches, activeIndex, show, select, move }: Suggestions
) {
  if (!matches.length) {
    // Reabre a lista fechada pelo Esc.
    if (event.key === "ArrowDown") {
      event.preventDefault();
      show(true);
    }
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    move(event.key === "ArrowDown" ? 1 : -1);
  } else if (event.key === "Enter" && matches[activeIndex]) {
    event.preventDefault();
    select(matches[activeIndex]);
  } else if (event.key === "Escape") {
    event.preventDefault();
    show(false);
  }
}

type Suggestions = ReturnType<typeof useSuggestions>;

function SuggestionInput({
  inputId,
  listId,
  suggestions,
  value,
  onChange,
}: {
  inputId: string;
  listId: string;
  suggestions: Suggestions;
  value: string;
  onChange: (name: string) => void;
}) {
  const { matches, activeIndex, show } = suggestions;
  const activeId = matches[activeIndex] && `${listId}-${activeIndex}`;

  return (
    <input
      id={inputId}
      type="text"
      required
      maxLength={80}
      autoComplete="off"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={matches.length > 0}
      aria-controls={listId}
      aria-activedescendant={activeId}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
        show(true);
      }}
      onBlur={() => show(false)}
      onKeyDown={(event) => handleSuggestionKeys(event, suggestions)}
      placeholder="Nome do cliente"
      className="glass-input mt-1.5 w-full rounded-lg px-4 py-2.5 text-sm"
    />
  );
}

export function CustomerNameField(props: CustomerNameFieldProps) {
  const inputId = useId();
  const listId = useId();
  const suggestions = useSuggestions(props);

  return (
    <div className="relative">
      <label htmlFor={inputId} className="block text-xs font-medium text-[#5c5758]">
        Cliente *
      </label>
      <SuggestionInput
        inputId={inputId}
        listId={listId}
        suggestions={suggestions}
        value={props.value}
        onChange={props.onChange}
      />
      <CustomerSuggestionList
        listId={listId}
        matches={suggestions.matches}
        activeIndex={suggestions.activeIndex}
        onSelect={suggestions.select}
      />
    </div>
  );
}
