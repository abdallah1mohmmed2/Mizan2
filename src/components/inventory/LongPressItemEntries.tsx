"use client";

import type { ReactNode } from "react";
import { useLongPress } from "@/hooks/useLongPress";

interface LongPressProps {
  onLongPress: () => void;
  className?: string;
  title?: string;
  children: ReactNode;
}

/** Table row wrapper with touch/mouse long-press editing that ignores action buttons inside the row. */
export function LongPressTableRow({ onLongPress, className = "", title, children }: LongPressProps) {
  const { handlers, isPressing } = useLongPress(onLongPress, { ignoreInteractiveChildren: true });
  return (
    <tr
      {...handlers}
      title={title}
      className={`${className} select-none transition-colors ${isPressing ? "bg-blue-soft/60" : ""}`}
    >
      {children}
    </tr>
  );
}

/** Mobile card wrapper with touch/mouse long-press editing that ignores action buttons inside the card. */
export function LongPressCard({ onLongPress, className = "", title, children }: LongPressProps) {
  const { handlers, isPressing } = useLongPress(onLongPress, { ignoreInteractiveChildren: true });
  return (
    <div
      {...handlers}
      title={title}
      className={`${className} select-none transition-colors ${isPressing ? "bg-blue-soft/60" : ""}`}
    >
      {children}
    </div>
  );
}
