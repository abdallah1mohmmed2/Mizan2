"use client";

import { useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Btn, Field, inputCls } from "@/components/ui/ui";
import {
  buildHospitalityWasteEntryInput,
  type HospitalityOpsState,
  type HospitalityWasteLogRecord,
} from "@/lib/hospitality-ops";
import type { CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import type { JEntry } from "@/lib/demo-data";

export const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export const currentHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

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
      <div className="num mt-1 truncate text-sm font-extrabold tabular-nums sm:text-base">{value}</div>
    </div>
  );
}

export function WasteLoggerPanel({
  scope,
  title,
  today,
  baseCurrency,
  state,
  persist,
  submitEntry,
  money,
  toast,
}: {
  scope: "restaurant" | "cafe";
  title: string;
  today: string;
  baseCurrency: CurCode;
  state: HospitalityOpsState;
  persist: (next: HospitalityOpsState) => void;
  submitEntry: (input: EntryInput, mode: "draft" | "post") => { ok: boolean; errors: string[]; entry?: JEntry };
  money: (n: number) => string;
  toast: (kind: "success" | "warn" | "error" | "info", title: string, detail?: string) => void;
}) {
  const [itemName, setItemName] = useState("");
  const [qty, setQty] = useState("1");
  const [unitLabel, setUnitLabel] = useState(scope === "cafe" ? "لتر / كيلو" : "وجبة / كيلو");
  const [cost, setCost] = useState("");
  const [reason, setReason] = useState("");

  const logs = state.wasteLogs.filter((w) => w.scope === scope);
  const totalLoss = logs.reduce((s, w) => s + w.estimatedCost, 0);

  const handleLog = () => {
    const qtyNum = Number(qty) || 0;
    const costNum = Number(cost) || 0;
    if (!itemName.trim() || qtyNum <= 0 || costNum <= 0) {
      toast("warn", "أدخل اسم الصنف والكمية والتكلفة التقديرية.");
      return;
    }
    const entryInp = buildHospitalityWasteEntryInput({
      date: today,
      scope,
      itemName,
      quantity: qtyNum,
      unitLabel: unitLabel.trim() || "وحدة",
      estimatedCost: costNum,
      reason: reason.trim() || "تالف يومي",
      baseCurrency,
    });
    let entryNo: string | undefined;
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل قيد الهالك", res.errors.join(" — "));
        return;
      }
      entryNo = res.entry?.no;
    }
    const rec: HospitalityWasteLogRecord = {
      id: makeId("WST"),
      scope,
      date: today,
      itemName: itemName.trim(),
      quantity: qtyNum,
      unitLabel: unitLabel.trim() || "وحدة",
      estimatedCost: costNum,
      reason: reason.trim() || "تالف يومي",
      entryNo,
    };
    persist({ ...state, wasteLogs: [rec, ...state.wasteLogs] });
    setItemName("");
    setQty("1");
    setCost("");
    setReason("");
    toast("success", entryNo ? `تم تسجيل التالف وترحيل القيد (#${entryNo})` : "تم تسجيل التالف");
  };

  return (
    <div className="surface-card space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <AlertTriangle size={16} className="text-amber-600" /> {title}
        </h3>
        <span className="num text-xs font-bold text-rose-700 tabular-nums">
          إجمالي الفاقد: {money(totalLoss)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Field label="الصنف / الخامة" className="col-span-2 sm:col-span-1">
          <input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={scope === "cafe" ? "حليب، مانجو..." : "أرز، لحم..."} className={`${inputCls} h-9 text-xs`} />
        </Field>
        <Field label="الكمية">
          <input type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} className={`${inputCls} num h-9 text-xs`} />
        </Field>
        <Field label="الوحدة">
          <input value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} className={`${inputCls} h-9 text-xs`} />
        </Field>
        <Field label="التكلفة المقدرة">
          <input type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} />
        </Field>
        <Field label="السبب">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="انتهاء صلاحية / تلف" className={`${inputCls} h-9 text-xs`} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Btn size="sm" variant="primary" onClick={handleLog} className="whitespace-nowrap">
          تسجيل وترحيل قيد هالك
        </Btn>
      </div>
      {logs.length > 0 ? (
        <div className="divide-y divide-line border-t border-line pt-2 text-xs">
          {logs.slice(0, 6).map((w) => (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <span className="font-bold text-navy-900">{w.itemName}</span>
                <span className="mx-1.5 text-muted">·</span>
                <span className="num text-muted">{w.quantity} {w.unitLabel}</span>
                <span className="mx-1.5 text-muted">·</span>
                <span className="text-muted">{w.reason}</span>
                {w.entryNo && (
                  <>
                    <span className="mx-1.5 text-muted">·</span>
                    <span className="num text-emerald-700">قيد #{w.entryNo}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="num font-bold text-rose-700 tabular-nums">{money(w.estimatedCost)}</span>
                <button
                  type="button"
                  aria-label={`حذف سجل تالف ${w.itemName}`}
                  onClick={() => persist({ ...state, wasteLogs: state.wasteLogs.filter((x) => x.id !== w.id) })}
                  className="text-muted hover:text-bad"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted">لا توجد سجلات تالف مضافة بعد. عند الحفظ يُرحّل قيد تلقائي (5210 مدين / 1131 دائن).</p>
      )}
    </div>
  );
}
