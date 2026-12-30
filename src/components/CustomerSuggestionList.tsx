import { toNationalPhoneDigits } from "@/lib/customer-search";
import { formatPhoneInput } from "@/lib/format";
import { Customer } from "@/types/os";

function SuggestionOption({
  optionId,
  customer,
  active,
  onSelect,
}: {
  optionId: string;
  customer: Customer;
  active: boolean;
  onSelect: (customer: Customer) => void;
}) {
  const phone = formatPhoneInput(toNationalPhoneDigits(customer.phone));

  return (
    <li
      id={optionId}
      role="option"
      aria-selected={active}
      // Sem isto o campo perde o foco e a lista fecha antes do toque.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onSelect(customer)}
      className={`cursor-pointer px-4 py-2.5 ${active ? "bg-[#1b191a]/[0.07]" : ""}`}
    >
      <p className="truncate text-sm font-medium text-[#1b191a]">
        {customer.name}
      </p>
      <p className="text-xs text-[#858081]">{phone || "Sem WhatsApp"}</p>
    </li>
  );
}

export function CustomerSuggestionList({
  listId,
  matches,
  activeIndex,
  onSelect,
}: {
  listId: string;
  matches: Customer[];
  activeIndex: number;
  onSelect: (customer: Customer) => void;
}) {
  return (
    <ul
      id={listId}
      role="listbox"
      aria-label="Clientes cadastrados"
      hidden={matches.length === 0}
      className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-[#1b191a]/[0.1] bg-[#f9fbff] shadow-xl"
    >
      {matches.map((customer, index) => (
        <SuggestionOption
          key={customer.id}
          optionId={`${listId}-${index}`}
          customer={customer}
          active={index === activeIndex}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}
