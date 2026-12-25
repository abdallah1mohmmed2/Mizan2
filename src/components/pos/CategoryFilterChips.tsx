"use client";

import { useRef } from "react";
import { Check } from "lucide-react";

interface CategoryFilterChipsProps {
  categories: string[];
  selected: string;
  onSelect: (category: string) => void;
}

export function CategoryFilterChips({ categories, selected, onSelect }: CategoryFilterChipsProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startScrollLeft: number;
  }>({ active: false, moved: false, startX: 0, startScrollLeft: 0 });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !scrollerRef.current) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startScrollLeft: scrollerRef.current.scrollLeft,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag.active || !el) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      el.scrollLeft = drag.startScrollLeft - dx;
    }
  };

  const endDrag = () => {
    dragRef.current.active = false;
  };

  const handleChipClick = (value: string, e: React.MouseEvent<HTMLButtonElement>) => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      e.preventDefault();
      return;
    }
    onSelect(value);
    e.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  };

  const chips = [{ value: "", label: "الكل" }, ...categories.map((c) => ({ value: c, label: c }))];

  return (
    <div
      ref={scrollerRef}
      dir="rtl"
      role="group"
      aria-label="تصفية التصنيفات"
      data-testid="pos-category-chips"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
      className="no-scrollbar flex touch-pan-x select-none items-center gap-1.5 overflow-x-auto overscroll-x-contain scroll-smooth py-0.5"
    >
      {chips.map(({ value, label }) => {
        const active = selected === value;
        return (
          <button
            key={value || "__all__"}
            type="button"
            aria-pressed={active}
            onClick={(e) => handleChipClick(value, e)}
            className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition-colors ${
              active
                ? "border-accent bg-accent text-accent-ink shadow-xs"
                : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2"
            }`}
          >
            {active && <Check size={13} strokeWidth={2.75} aria-hidden="true" className="shrink-0" />}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
