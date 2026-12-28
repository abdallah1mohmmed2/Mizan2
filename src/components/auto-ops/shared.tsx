"use client";

import type { EntryInput } from "@/lib/accounting";
import type { JEntry } from "@/lib/demo-data";
import type { CurCode } from "@/lib/format";
import type { AutoOpsState, SettlementMethod } from "@/lib/auto-ops";

export const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export const PAYMENT_METHOD_LABELS: Record<SettlementMethod, string> = {
  cash: "نقدي (الصندوق 1101)",
  bank: "تحويل / بنك (1111)",
  credit: "آجل (العملاء 1121)",
};

export interface AutoTabCommonProps {
  today: string;
  baseCurrency: CurCode;
  companyName: string;
  state: AutoOpsState;
  persist: (next: AutoOpsState) => void;
  submitEntry: (
    input: EntryInput,
    mode: "draft" | "post",
  ) => { ok: boolean; errors: string[]; entry?: JEntry };
  money: (n: number) => string;
  toast: (
    kind: "success" | "warn" | "error" | "info",
    title: string,
    detail?: string,
  ) => void;
}

export function SummaryTile({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "blue" | "indigo" | "ok" | "amber" | "bad" | "neutral";
}) {
  const toneClass: Record<typeof tone, string> = {
    blue: "border-blue-200 bg-blue-50/70 text-blue-900",
    indigo: "border-indigo-200 bg-indigo-50/70 text-indigo-900",
    ok: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
    amber: "border-amber-200 bg-amber-50/70 text-amber-900",
    bad: "border-rose-200 bg-rose-50/70 text-rose-900",
    neutral: "border-line bg-surface-2/50 text-navy-900",
  };
  return (
    <div className={`rounded-xl border p-3 ${toneClass[tone]}`}>
      <div className="text-[11px] font-semibold opacity-75">{label}</div>
      <div className="num mt-1 truncate text-sm font-extrabold tabular-nums sm:text-base">
        {value}
      </div>
    </div>
  );
}
