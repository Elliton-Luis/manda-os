import { ChevronLeft, ChevronRight } from "lucide-react";

const BUTTON_CLASS =
  "btn-glass inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40";

interface PaginationProps {
  page: number;
  totalPages: number;
  totalLabel: string;
  onChange: (page: number) => void;
}

/** Só aparece quando há mais de 1 página. */
export function Pagination({
  page,
  totalPages,
  totalLabel,
  onChange,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <div className="glass-panel mt-4 flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs">
      <span className="text-[#5c5758]">
        Página <strong className="text-[#1b191a]">{page}</strong> de{" "}
        <strong className="text-[#1b191a]">{totalPages}</strong> · {totalLabel}
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className={BUTTON_CLASS}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Anterior</span>
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
          className={BUTTON_CLASS}
        >
          <span>Próxima</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
