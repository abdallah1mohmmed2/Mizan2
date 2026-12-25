"use client";

import { useLongPress } from "@/hooks/useLongPress";
import type { Item } from "@/lib/demo-data";

interface PosItemCardProps {
  item: Item;
  avail: number;
  priceLabel: string;
  imageDataUrl?: string;
  onAdd: () => void;
  onLongPressEdit: () => void;
}

/** Compact POS item tile (4×8 = 32 visible per viewport) with tap-to-add and long-press-to-edit. */
export function PosItemCard({
  item,
  avail,
  priceLabel,
  imageDataUrl,
  onAdd,
  onLongPressEdit,
}: PosItemCardProps) {
  const { handlers, isPressing } = useLongPress(onLongPressEdit);
  const outOfStock = avail <= 0;
  const stockCls =
    avail > item.reorder
      ? "bg-ok-soft text-ok"
      : avail > 0
        ? "bg-warn-soft text-warn"
        : "bg-bad-soft text-bad";

  return (
    <button
      type="button"
      aria-disabled={outOfStock}
      title={`${item.name} — ${priceLabel} (${avail})`}
      {...handlers}
      onClick={() => {
        if (!outOfStock) onAdd();
      }}
      className={`flex min-h-[58px] select-none flex-col justify-between rounded-lg border p-1.5 text-start transition sm:p-2 ${
        isPressing
          ? "scale-[0.97] border-accent bg-blue-soft/60 ring-2 ring-accent/30"
          : outOfStock
            ? "cursor-pointer border-line bg-surface-2/40 opacity-55 hover:border-accent/50"
            : "border-line bg-surface hover:border-accent hover:bg-blue-soft/25"
      }`}
    >
      <div className="flex items-start gap-1">
        {imageDataUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageDataUrl} alt={item.name} draggable={false} className="h-6 w-6 shrink-0 rounded object-cover" />
        )}
        <div className="line-clamp-2 text-[10px] font-bold leading-tight text-ink sm:text-[11px]">
          {item.name}
        </div>
      </div>
      <div className="mt-1 flex items-center justify-between gap-1">
        <span className="num truncate text-[10.5px] font-extrabold text-accent sm:text-[11.5px]">
          {priceLabel}
        </span>
        <span className={`num shrink-0 rounded px-1 py-0.5 text-[9.5px] font-bold leading-none sm:text-[10px] ${stockCls}`}>
          {avail}
        </span>
      </div>
    </button>
  );
}
