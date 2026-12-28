"use client";

import { useMemo, useState } from "react";
import { Beaker, FlaskConical, PackageMinus, Sparkles } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  buildTesterExpenseEntryInput,
  computePerfumeCompoundCost,
  type FashionOpsState,
} from "@/lib/fashion-ops";

interface Props {
  state: FashionOpsState;
  persist: (next: FashionOpsState) => void;
  today: string;
  cur: CurCode;
  rate: number;
  money: (n: number) => string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function PerfumesTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [sizeMl, setSizeMl] = useState("50");
  const [oilPct, setOilPct] = useState("30");
  const [customerName, setCustomerName] = useState("ماجد العزاني");
  const [blendName, setBlendName] = useState("مسك وعود ملكي");
  const [salePrice, setSalePrice] = useState("9800");

  const [testerItemId, setTesterItemId] = useState(state.cosmeticBatches[0]?.id ?? "");
  const [testerNote, setTesterNote] = useState("عينة تجربة للزبائن على الكاونتر");

  const oil = state.perfumeMaterials.find((m) => m.kind === "oil");
  const alcohol = state.perfumeMaterials.find((m) => m.kind === "alcohol");
  const bottle = state.perfumeMaterials.find((m) => m.kind === "bottle");
  const box = state.perfumeMaterials.find((m) => m.kind === "box");

  const calc = useMemo(
    () =>
      computePerfumeCompoundCost({
        sizeMl: Number(sizeMl) || 50,
        oilPct: Number(oilPct) || 30,
        oilCostPerMl: oil?.unitCost ?? 0,
        alcoholCostPerMl: alcohol?.unitCost ?? 0,
        bottleCost: bottle?.unitCost ?? 0,
        boxCost: box?.unitCost ?? 0,
      }),
    [sizeMl, oilPct, oil, alcohol, bottle, box],
  );

  const handleCompoundAndSave = () => {
    if (!oil || !alcohol || !bottle || !box) return;
    if (oil.qtyOnHand < calc.oilMl || alcohol.qtyOnHand < calc.alcoholMl || bottle.qtyOnHand < 1 || box.qtyOnHand < 1) {
      toast("error", "رصيد المواد الخام غير كافٍ لإتمام التعبئة.");
      return;
    }
    const nextMaterials = state.perfumeMaterials.map((m) => {
      if (m.id === oil.id) return { ...m, qtyOnHand: round2(m.qtyOnHand - calc.oilMl) };
      if (m.id === alcohol.id) return { ...m, qtyOnHand: round2(m.qtyOnHand - calc.alcoholMl) };
      if (m.id === bottle.id || m.id === box.id) return { ...m, qtyOnHand: m.qtyOnHand - 1 };
      return m;
    });
    persist({
      ...state,
      perfumeMaterials: nextMaterials,
      perfumeBlends: [
        {
          id: makeId("PB"),
          customerName: customerName.trim() || "زبون نقدي",
          blendName: blendName.trim() || "توليفة خاصة",
          sizeMl: Number(sizeMl) || 50,
          oilPct: Number(oilPct) || 30,
          oilName: oil.name,
          salePrice: Number(salePrice) || 0,
        },
        ...state.perfumeBlends,
      ],
    });
    toast("success", `تم خصم ${calc.oilMl} مل زيت + ${calc.alcoholMl} مل كحول + زجاجة وعلبة بتكلفة ${money(calc.totalCost)}.`);
  };

  const handleIssueTester = () => {
    const item = state.cosmeticBatches.find((b) => b.id === testerItemId);
    if (!item || item.qty <= 0) {
      toast("error", "المنتج غير متوفر في المخزون.");
      return;
    }
    const entry = buildTesterExpenseEntryInput({
      date: today,
      itemName: `${item.name} (${item.shade})`,
      costAmount: item.unitCost,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل سند التستر.");
      return;
    }
    persist({
      ...state,
      cosmeticBatches: state.cosmeticBatches.map((b) => (b.id === item.id ? { ...b, qty: b.qty - 1 } : b)),
      testers: [
        { id: makeId("TS"), date: today, itemName: `${item.name} - ${item.shade}`, qty: 1, costAmount: item.unitCost, note: testerNote },
        ...state.testers,
      ],
    });
    toast("success", `تم إصدار سند التستر وتحميل ${money(item.unitCost)} كمصروف تسويقي${res.entry?.no ? ` (قيد ${res.entry.no})` : ""}.`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <FlaskConical className="h-5 w-5 text-blue-600" />
            تعبئة وتركيب العطور بالمل
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="حجم الزجاجة (مل)"><input type="number" className={inputCls} value={sizeMl} onChange={(e) => setSizeMl(e.target.value)} /></Field>
            <Field label="نسبة الزيت العطري %"><input type="number" className={inputCls} value={oilPct} onChange={(e) => setOilPct(e.target.value)} /></Field>
            <Field label="اسم الزبون"><input className={inputCls} value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field>
            <Field label="اسم التوليفة"><input className={inputCls} value={blendName} onChange={(e) => setBlendName(e.target.value)} /></Field>
            <Field label="سعر البيع للزبون"><input type="number" className={inputCls} value={salePrice} onChange={(e) => setSalePrice(e.target.value)} /></Field>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-line bg-slate-50/80 p-3 text-center text-xs">
            <div><div className="text-muted">الزيت العطري</div><div className="text-sm font-extrabold text-ink">{calc.oilMl} مل</div></div>
            <div><div className="text-muted">الكحول</div><div className="text-sm font-extrabold text-ink">{calc.alcoholMl} مل</div></div>
            <div><div className="text-muted">التكلفة الفعلية</div><div className="text-sm font-extrabold text-blue-700">{money(calc.totalCost)}</div></div>
          </div>
          <Btn variant="primary" className="mt-4 w-full" onClick={handleCompoundAndSave}>
            <Beaker className="h-4 w-4" /> خصم المكونات وحفظ توليفة الزبون
          </Btn>
        </section>

        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <PackageMinus className="h-5 w-5 text-amber-600" />
            سند التستر (عينات التجربة — مصروف تسويقي)
          </h2>
          <div className="space-y-3">
            <Field label="العبوة المسحوبة للتجربة">
              <select className={inputCls} value={testerItemId} onChange={(e) => setTesterItemId(e.target.value)}>
                {state.cosmeticBatches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.shade}) — تكلفة {money(b.unitCost)} [رصيد {b.qty}]</option>
                ))}
              </select>
            </Field>
            <Field label="ملاحظة">
              <input className={inputCls} value={testerNote} onChange={(e) => setTesterNote(e.target.value)} />
            </Field>
            <Btn variant="secondary" className="w-full" onClick={handleIssueTester}>
              <Sparkles className="h-4 w-4 text-amber-600" /> تحويل إلى تستر وترحيل قيد التسويق (5205)
            </Btn>
          </div>
          {state.testers.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
              {state.testers.map((ts) => (
                <div key={ts.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                  <span className="font-bold text-ink">{ts.itemName}</span>
                  <Badge tone="amber">{money(ts.costAmount)}</Badge>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md overflow-hidden rounded-3xl">
          <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-ink">مخزون الزيوت والكحول والزجاجات</div>
          <div className="divide-y divide-line">
            {state.perfumeMaterials.map((m) => (
              <div key={m.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <span className="font-bold text-ink">{m.name}</span>
                <span className="font-bold text-blue-700">{m.qtyOnHand} {m.unit === "ml" ? "مل" : "قطعة"}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md overflow-hidden rounded-3xl">
          <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-ink">مستحضرات التجميل (الدرجة + الدفعة + الصلاحية)</div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-2.5">المنتج / الدرجة</th>
                  <th className="px-4 py-2.5">الدفعة</th>
                  <th className="px-4 py-2.5">الانتهاء</th>
                  <th className="px-4 py-2.5">الرصيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.cosmeticBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5 font-bold text-ink">{b.name} <div className="text-[11px] font-normal text-muted">{b.brand} · {b.shade}</div></td>
                    <td className="px-4 py-2.5 font-mono text-xs">{b.batchCode}</td>
                    <td className="px-4 py-2.5"><Badge tone="amber">{b.expiryDate}</Badge></td>
                    <td className="px-4 py-2.5 font-bold">{b.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
