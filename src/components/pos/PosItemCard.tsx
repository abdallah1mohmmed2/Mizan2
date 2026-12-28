"use client";

import { useLongPress } from "@/hooks/useLongPress";
import type { Item } from "@/lib/demo-data";

interface PosItemCardProps {
  item: Item;
  avail: number;
  priceLabel: string;
  imageDataUrl?: string;
  specBadge?: string;
  shelfBadge?: string;
  expiryBadge?: string;
  altUnitsCount?: number;
  allowZeroStock?: boolean;
  onAdd: () => void;
  onLongPressEdit: () => void;
}

/** Compact POS item tile adapting to any active business section (service/stock, specs, shelf, expiry, units). */
export function PosItemCard({
  item,
  avail,
  priceLabel,
  imageDataUrl,
  specBadge,
  shelfBadge,
  expiryBadge,
  altUnitsCount = 0,
  allowZeroStock = false,
  onAdd,
  onLongPressEdit,
}: PosItemCardProps) {
  const { handlers, isPressing } = useLongPress(onLongPressEdit);
  const outOfStock = !allowZeroStock && avail <= 0;
  const stockCls = allowZeroStock && avail <= 0
    ? "bg-blue-soft text-blue-mid"
    : avail > item.reorder
      ? "bg-ok-soft text-ok"
      : avail > 0
        ? "bg-warn-soft text-warn"
        : "bg-bad-soft text-bad";

  return (
    <button
      type="button"
      aria-disabled={outOfStock}
      title={`${item.name} — ${priceLabel}${allowZeroStock && avail <= 0 ? " (خدمة / متاح)" : ` (${avail})`}`}
      {...handlers}
      onClick={() => {
        if (!outOfStock) onAdd();
      }}
      className={`flex min-h-[64px] select-none flex-col justify-between rounded-lg border p-1.5 text-start transition sm:p-2 ${
        isPressing
          ? "scale-[0.97] border-accent bg-blue-soft/60 ring-2 ring-accent/30"
          : outOfStock
            ? "cursor-pointer border-line bg-surface-2/40 opacity-55 hover:border-accent/50"
            : "border-line bg-surface hover:border-accent hover:bg-blue-soft/25"
      }`}
    >
      <div className="space-y-0.5">
        <div className="flex items-start gap-1">
          {imageDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageDataUrl} alt={item.name} draggable={false} className="h-6 w-6 shrink-0 rounded object-cover" />
          )}
          <div className="line-clamp-2 text-[10px] font-bold leading-tight text-ink sm:text-[11px]">
            {item.name}
          </div>
        </div>
        {(specBadge || shelfBadge || expiryBadge || altUnitsCount > 0) && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {specBadge && (
              <span className="max-w-full truncate rounded bg-blue-soft/70 px-1 py-0.5 text-[9px] font-bold leading-none text-blue-mid">
                {specBadge}
              </span>
            )}
            {shelfBadge && (
              <span className="truncate rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold leading-none text-muted">
                {shelfBadge}
              </span>
            )}
            {expiryBadge && (
              <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold leading-none text-amber-800">
                {expiryBadge}
              </span>
            )}
            {altUnitsCount > 0 && (
              <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold leading-none text-navy-800">
                +{altUnitsCount} وحدة
              </span>
            )}
          </div>
        )}
      </div>
      <div className="mt-1 flex items-center justify-between gap-1">
        <span className="num truncate text-[10.5px] font-extrabold text-accent sm:text-[11.5px]">
          {priceLabel}
        </span>
        <span className={`num shrink-0 rounded px-1 py-0.5 text-[9.5px] font-bold leading-none sm:text-[10px] ${stockCls}`}>
          {allowZeroStock && avail <= 0 ? "خدمة" : avail}
        </span>
      </div>
    </button>
  );
}
