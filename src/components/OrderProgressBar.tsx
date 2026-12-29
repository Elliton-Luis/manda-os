import { ORDER_STATUS_META, OrderStatus, PROGRESS_STEPS } from "@/types/os";

export function OrderProgressBar({ status }: { status: OrderStatus }) {
  if (status === "cancelada") return null;
  const { stepIndex } = ORDER_STATUS_META[status];
  return (
    <div className="mt-4 grid grid-cols-5 gap-1.5">
      {PROGRESS_STEPS.map((step, idx) => (
        <div
          key={step}
          className={`h-1 rounded-full transition ${
            idx <= stepIndex ? "bg-[#201d1e]" : "bg-[#1b191a]/[0.1]"
          }`}
        />
      ))}
    </div>
  );
}
