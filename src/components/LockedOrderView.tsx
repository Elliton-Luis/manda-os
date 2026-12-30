import { NoteUnlockForm } from "@/components/NoteUnlockForm";
import { OrderProgressBar } from "@/components/OrderProgressBar";
import type { LockedShareRecord } from "@/lib/kv";
import { formatOrderNumber } from "@/lib/format";
import { SharedOrderRecord } from "@/lib/share";
import { ORDER_STATUS_META } from "@/types/os";

interface LockedOrderViewProps {
  code: string;
  record: LockedShareRecord;
  onUnlocked: (record: SharedOrderRecord) => void;
}

function LockedOrderHeader({
  shop,
  orderNumber,
}: {
  shop: LockedShareRecord["shop"];
  orderNumber: number;
}) {
  return (
    <header className="flex items-center justify-between gap-4 bg-[#201d1e] px-6 py-5 text-[#f4f7fc]">
      <div className="flex min-w-0 items-center gap-3">
        {shop.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={shop.logoUrl}
            alt={shop.name}
            className="h-11 w-11 shrink-0 rounded-lg object-cover"
          />
        )}
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{shop.name}</h1>
          {shop.phone && (
            <p className="mt-1 text-xs text-[#f4f7fc]/65">{shop.phone}</p>
          )}
        </div>
      </div>
      <p className="shrink-0 font-mono text-lg font-semibold">
        {formatOrderNumber(orderNumber)}
      </p>
    </header>
  );
}

export function LockedOrderView({
  code,
  record,
  onUnlocked,
}: LockedOrderViewProps) {
  const { order, shop } = record;
  const statusMeta = ORDER_STATUS_META[order.status];

  return (
    <main className="mx-auto min-h-screen w-full min-w-0 max-w-md px-4 py-10">
      <article className="glass-card overflow-hidden rounded-xl">
        <LockedOrderHeader shop={shop} orderNumber={order.number} />

        <div className="space-y-6 p-6">
          <section>
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${statusMeta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
              {statusMeta.label}
            </span>
            <OrderProgressBar status={order.status} />
          </section>

          <section className="border-t border-[#1b191a]/[0.07] pt-5">
            <NoteUnlockForm
              code={code}
              canUnlock={record.canUnlock}
              shopPhone={shop.phone}
              orderNumber={order.number}
              onUnlocked={onUnlocked}
            />
          </section>
        </div>
      </article>
    </main>
  );
}
