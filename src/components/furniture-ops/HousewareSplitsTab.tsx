"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Boxes, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import {
  buildHousewareBreakageEntry,
  computeSetSplitPlan,
  type HousewareSetSplitRecord,
  type SetSplitComponentInput,
} from "@/lib/furniture-ops";
import type { FurnitureTabProps } from "./CustomOrdersTab";

const makeComp = (name: string, qtyPerSet: number, unit: string, retailUnitPrice: number): SetSplitComponentInput => ({
  id: `C-${Math.random().toString(36).slice(2, 8)}`,
  name,
  qtyPerSet,
  unit,
  retailUnitPrice,
});

export function HousewareSplitsTab({ state, persist, today, cur, rate, money, submitEntry, toast }: FurnitureTabProps) {
  const [sourceSetName, setSourceSetName] = useState("طقم قدور جرانيت تركي 10 قطع");
  const [setsOpened, setSetsOpened] = useState("1");
  const [costPerSet, setCostPerSet] = useState("48000");
  const [brokenQty, setBrokenQty] = useState("0");
  const [brokenLossCost, setBrokenLossCost] = useState("0");
  const [components, setComponents] = useState<SetSplitComponentInput[]>([
    makeComp("قدر كبير 28 سم", 1, "قطعة", 18000),
    makeComp("قدر وسط 24 سم", 1, "قطعة", 14000),
    makeComp("قدر صغير 20 سم", 1, "قطعة", 11000),
    makeComp("مقلاة تيفال 26 سم", 1, "قطعة", 10000),
    makeComp("أغطية زجاجية", 4, "حبة", 2500),
  ]);

  const plan = useMemo(
    () =>
      computeSetSplitPlan({
        setsOpened: Number(setsOpened) || 0,
        costPerSet: Number(costPerSet) || 0,
        components,
      }),
    [setsOpened, costPerSet, components],
  );

  const handleSave = () => {
    if (!sourceSetName.trim()) {
      toast("warn", "أدخل اسم الطقم الرئيسي.");
      return;
    }
    if (!plan.ok) {
      toast("warn", plan.error ?? "تحقق من بيانات القطع الناتجة.");
      return;
    }
    const brQty = Math.max(0, Math.floor(Number(brokenQty) || 0));
    const brCost = Math.max(0, Number(brokenLossCost) || 0);
    let breakageEntryNo: string | undefined;
    if (brQty > 0 && brCost > 0) {
      const entry = buildHousewareBreakageEntry({
        date: today,
        sourceSetName: sourceSetName.trim(),
        brokenQty: brQty,
        brokenLossCost: brCost,
        cur,
        rate,
      });
      if (entry) {
        const res = submitEntry(entry, "post");
        if (!res.ok) {
          toast("error", "تعذر ترحيل قيد الكسر/التالف", res.errors.join(" — "));
          return;
        }
        breakageEntryNo = res.entry?.no;
      }
    }

    const summary = plan.components
      .map((c) => `${c.name}: ${c.totalQty} ${c.unit} (${money(c.allocatedUnitCost)}/${c.unit})`)
      .join(" · ");

    const rec: HousewareSetSplitRecord = {
      id: `SP-${Date.now().toString(36).toUpperCase()}`,
      date: today,
      sourceSetName: sourceSetName.trim(),
      setsOpened: plan.setsOpened,
      costPerSet: Number(costPerSet) || 0,
      totalSetCost: plan.totalInputCost,
      totalOutputUnits: plan.totalOutputUnits,
      totalRetailValue: plan.totalRetailValue,
      brokenQty: brQty,
      brokenLossCost: brCost,
      summary,
      components: plan.components,
      breakageEntryNo,
    };
    persist({ ...state, setSplits: [rec, ...state.setSplits] });
    setBrokenQty("0");
    setBrokenLossCost("0");
    toast("success", "تم حفظ تفكيك الطقم وتوزيع التكلفة", breakageEntryNo ? `قيد الكسر: ${breakageEntryNo}` : undefined);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_0.8fr]">
      <section className="space-y-4 rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Boxes size={16} className="text-blue-mid" /> تفكيك الأطقم إلى قطع مفردة (توزيع التكلفة العادل)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="اسم الطقم / الكرتون الرئيسي" className="sm:col-span-3">
            <input value={sourceSetName} onChange={(e) => setSourceSetName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="عدد الأطقم المفتوحة">
            <input type="number" min="1" step="1" value={setsOpened} onChange={(e) => setSetsOpened(e.target.value)} className={`${inputCls} num`} />
          </Field>
          <Field label="تكلفة الطقم الواحد">
            <input type="number" min="0" step="any" value={costPerSet} onChange={(e) => setCostPerSet(e.target.value)} className={`${inputCls} num`} />
          </Field>
          <Field label="كسر/تالف أثناء الفتح">
            <div className="grid grid-cols-2 gap-1.5">
              <input type="number" min="0" value={brokenQty} onChange={(e) => setBrokenQty(e.target.value)} className={`${inputCls} num`} placeholder="عدد" aria-label="عدد القطع المكسورة" />
              <input type="number" min="0" value={brokenLossCost} onChange={(e) => setBrokenLossCost(e.target.value)} className={`${inputCls} num`} placeholder="تكلفة" aria-label="قيمة الكسر" />
            </div>
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-navy-900">القطع الناتجة لكل طقم</span>
            <Btn
              size="sm"
              variant="outline"
              onClick={() => setComponents((prev) => [...prev, makeComp("", 1, "قطعة", 1000)])}
            >
              <Plus size={13} /> إضافة قطعة
            </Btn>
          </div>
          <div className="space-y-2">
            {components.map((c, idx) => (
              <div key={c.id} className="grid grid-cols-[1.4fr_0.6fr_0.7fr_0.8fr_auto] items-center gap-1.5 rounded-xl border border-line bg-paper p-2">
                <input
                  value={c.name}
                  placeholder="اسم القطعة"
                  onChange={(e) => setComponents((p) => p.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))}
                  className={`${inputCls} h-8 text-xs`}
                />
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={c.qtyPerSet}
                  aria-label="الكمية لكل طقم"
                  onChange={(e) => setComponents((p) => p.map((r, i) => (i === idx ? { ...r, qtyPerSet: Number(e.target.value) || 0 } : r)))}
                  className={`${inputCls} num h-8 text-xs`}
                />
                <input
                  value={c.unit}
                  placeholder="الوحدة"
                  onChange={(e) => setComponents((p) => p.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r)))}
                  className={`${inputCls} h-8 text-xs`}
                />
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={c.retailUnitPrice}
                  aria-label="سعر بيع القطعة"
                  onChange={(e) => setComponents((p) => p.map((r, i) => (i === idx ? { ...r, retailUnitPrice: Number(e.target.value) || 0 } : r)))}
                  className={`${inputCls} num h-8 text-xs`}
                />
                <button
                  type="button"
                  aria-label="حذف"
                  onClick={() => setComponents((p) => p.filter((_, i) => i !== idx))}
                  className="rounded-lg p-1.5 text-bad hover:bg-bad-soft"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {!plan.ok ? (
          <div className="rounded-xl border border-bad-border bg-bad-soft p-3 text-xs font-bold text-bad">{plan.error}</div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-slate-50 p-2.5 text-xs">
                <div className="text-[10px] text-muted">تكلفة الأطقم</div>
                <div className="num font-extrabold text-navy-900">{money(plan.totalInputCost)}</div>
              </div>
              <div className="rounded-xl border border-line bg-slate-50 p-2.5 text-xs">
                <div className="text-[10px] text-muted">إجمالي القطع</div>
                <div className="num font-extrabold text-blue-700">{plan.totalOutputUnits}</div>
              </div>
              <div className="rounded-xl border border-line bg-slate-50 p-2.5 text-xs">
                <div className="text-[10px] text-muted">القيمة البيعية</div>
                <div className="num font-extrabold text-navy-900">{money(plan.totalRetailValue)}</div>
              </div>
              <div className="rounded-xl border border-line bg-slate-50 p-2.5 text-xs">
                <div className="text-[10px] text-muted">الربح المتوقع</div>
                <div className={`num font-extrabold ${plan.projectedProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(plan.projectedProfit)}</div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[520px] text-right text-xs">
                <thead className="bg-navy-50 text-[11px] font-bold text-navy-800">
                  <tr>
                    <th className="px-3 py-2">القطعة</th>
                    <th className="px-3 py-2">الكمية</th>
                    <th className="px-3 py-2">تكلفة القطعة</th>
                    <th className="px-3 py-2">سعر البيع</th>
                    <th className="px-3 py-2">الهامش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {plan.components.map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2 font-bold text-navy-900">{c.name}</td>
                      <td className="num px-3 py-2">{c.totalQty} {c.unit}</td>
                      <td className="num px-3 py-2 font-bold text-blue-700">{money(c.allocatedUnitCost)}</td>
                      <td className="num px-3 py-2">{money(c.retailUnitPrice)}</td>
                      <td className="px-3 py-2">
                        <Badge tone={c.unitMarginPct >= 0 ? "green" : "red"}>{c.unitMarginPct}%</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {(Number(brokenQty) || 0) > 0 && (Number(brokenLossCost) || 0) > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-warn-border bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
            <AlertTriangle size={14} /> سيتم ترحيل قيد كسر/تالف تلقائياً: مدين 5210 / دائن 1131 بمبلغ {money(Number(brokenLossCost) || 0)}.
          </div>
        )}

        <Btn variant="primary" onClick={handleSave} disabled={!plan.ok} className="w-full justify-center">
          <CheckCircle2 size={16} /> حفظ عملية التفكيك وتوزيع التكلفة
        </Btn>
      </section>

      <section className="space-y-3 rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <h3 className="text-sm font-extrabold text-navy-900">سجل عمليات التفكيك ({state.setSplits.length})</h3>
        {state.setSplits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line p-8 text-center text-xs text-muted">
            لم تُسجّل عمليات تفكيك أطقم بعد. استخدم النموذج لتحويل أي طقم أوانٍ إلى قطع مفردة بتكلفة عادلة.
          </div>
        ) : (
          <div className="space-y-2.5">
            {state.setSplits.map((s) => (
              <div key={s.id} className="rounded-2xl border border-line bg-paper/60 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-navy-900">{s.sourceSetName}</span>
                  <span className="num text-[11px] text-muted">{s.date}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone="blue">{s.setsOpened} طقم ← {s.totalOutputUnits} قطعة</Badge>
                  <Badge tone="navy">التكلفة: {money(s.totalSetCost)}</Badge>
                  {s.brokenQty > 0 && <Badge tone="red">كسر: {s.brokenQty} ({money(s.brokenLossCost)})</Badge>}
                  {s.breakageEntryNo && <Badge tone="amber">قيد {s.breakageEntryNo}</Badge>}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-sub">{s.summary}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
