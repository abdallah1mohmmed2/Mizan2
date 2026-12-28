"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Barcode, Percent, Plus, Printer, RefreshCw, Tag, Trash2 } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  SEASON_LABELS,
  applySeasonDiscount,
  buildFashionExchangeEntryInput,
  computeFashionExchange,
  findStagnantAndLowVariants,
  generateVariantMatrix,
  type FashionOpsState,
  type FashionSeason,
  type FashionVariantRecord,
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

export function ClothingTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [modelCode, setModelCode] = useState("SHU-305");
  const [modelName, setModelName] = useState("حذاء رياضي كاجوال");
  const [season, setSeason] = useState<FashionSeason>("summer");
  const [sizesText, setSizesText] = useState("40, 41, 42, 43");
  const [colorsText, setColorsText] = useState("أبيض, أسود");
  const [basePrice, setBasePrice] = useState("14500");
  const [initQty, setInitQty] = useState("6");

  const [discSeason, setDiscSeason] = useState<FashionSeason>("winter");
  const [discPct, setDiscPct] = useState("20");

  const [exInv, setExInv] = useState("INV-2084");
  const [exDays, setExDays] = useState("2");
  const [exRetId, setExRetId] = useState(state.variants[0]?.id ?? "");
  const [exRepId, setExRepId] = useState(state.variants[2]?.id ?? state.variants[0]?.id ?? "");
  const [hangTag, setHangTag] = useState<FashionVariantRecord | null>(null);

  const alerts = useMemo(() => findStagnantAndLowVariants(state.variants), [state.variants]);
  const retVariant = state.variants.find((v) => v.id === exRetId) ?? state.variants[0];
  const repVariant = state.variants.find((v) => v.id === exRepId) ?? state.variants[0];
  const exCalc = useMemo(
    () =>
      computeFashionExchange({
        returnedAmount: retVariant?.price ?? 0,
        replacementAmount: repVariant?.price ?? 0,
        daysSincePurchase: Number(exDays) || 0,
        maxExchangeDays: 3,
      }),
    [retVariant, repVariant, exDays],
  );

  const totalPieces = state.variants.reduce((s, v) => s + v.qty, 0);

  const handleGenerateMatrix = () => {
    const sizes = sizesText.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
    const colors = colorsText.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
    if (!modelName.trim() || sizes.length === 0 || colors.length === 0) {
      toast("error", "أدخل اسم الموديل ومقاساً ولوناً واحداً على الأقل.");
      return;
    }
    const generated = generateVariantMatrix({
      modelCode,
      modelName,
      season,
      sizes,
      colors,
      basePrice: Number(basePrice) || 0,
      initialQtyPerVariant: Number(initQty) || 0,
      startBarcodeSeq: 1001 + state.variants.length,
    });
    persist({ ...state, variants: [...generated, ...state.variants] });
    toast("success", `تم توليد ${generated.length} متغيرات بباركود مستقل لكل مقاس ولون.`);
  };

  const handleSeasonDiscount = () => {
    const pct = Number(discPct) || 0;
    if (pct <= 0 || pct >= 95) {
      toast("error", "أدخل نسبة خصم صحيحة بين 1 و 90.");
      return;
    }
    const count = state.variants.filter((v) => v.season === discSeason).length;
    if (count === 0) {
      toast("warn", "لا توجد أصناف مسجلة لهذا الموسم.");
      return;
    }
    persist({ ...state, variants: applySeasonDiscount(state.variants, discSeason, pct) });
    toast("success", `تم تطبيق خصم ${pct}% على ${count} متغير من موسم (${SEASON_LABELS[discSeason]}).`);
  };

  const handleExchange = () => {
    if (!retVariant || !repVariant) return;
    if (!exCalc.eligible) {
      toast("error", "انتهت مهلة الاستبدال المسموح بها (3 أيام من تاريخ الفاتورة).");
      return;
    }
    if (repVariant.qty <= 0) {
      toast("error", "المتغير البديل غير متوفر في المخزون.");
      return;
    }
    const nextVariants = state.variants.map((v) => {
      if (v.id === retVariant.id && v.id === repVariant.id) return v;
      if (v.id === retVariant.id) return { ...v, qty: v.qty + 1 };
      if (v.id === repVariant.id) return { ...v, qty: Math.max(0, v.qty - 1), soldQty: v.soldQty + 1 };
      return v;
    });
    const entry = buildFashionExchangeEntryInput({
      date: today,
      desc: `استبدال فاتورة ${exInv}: ${retVariant.modelName} (${retVariant.size}) ↔ ${repVariant.modelName} (${repVariant.size})`,
      netDifference: exCalc.netDifference,
      cur,
      rate,
    });
    let refText = "";
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل قيد الاستبدال.");
        return;
      }
      refText = res.entry?.no ? ` (قيد ${res.entry.no})` : "";
    }
    persist({
      ...state,
      variants: nextVariants,
      exchanges: [
        {
          id: makeId("EX"),
          date: today,
          origInvoiceNo: exInv,
          daysSincePurchase: Number(exDays) || 0,
          returnedLabel: `${retVariant.modelName} - ${retVariant.size} / ${retVariant.color}`,
          returnedAmount: retVariant.price,
          replacementLabel: `${repVariant.modelName} - ${repVariant.size} / ${repVariant.color}`,
          replacementAmount: repVariant.price,
          netDifference: exCalc.netDifference,
        },
        ...state.exchanges,
      ],
    });
    toast("success", `تم تنفيذ الاستبدال المباشر بنجاح${refText}.`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">إجمالي المتغيرات</div>
          <div className="mt-1 text-2xl font-extrabold text-ink">{state.variants.length}</div>
          <div className="text-xs text-muted">باركود مستقل لكل مقاس ولون</div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">إجمالي القطع بالمخزون</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700">{totalPieces}</div>
          <div className="text-xs text-muted">قطعة جاهزة للبيع</div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">مقاسات قاربت على النفاد</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600">{alerts.lowSizes.length}</div>
          <div className="text-xs text-muted">رصيد 2 قطعة أو أقل</div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">أصناف راكدة (+45 يوم)</div>
          <div className="mt-1 text-2xl font-extrabold text-rose-600">{alerts.stagnant.length}</div>
          <div className="text-xs text-muted">مقترح تصفية موسمية</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Tag className="h-5 w-5 text-blue-600" />
              توليد مصفوفة المتغيرات (مقاس × لون)
            </h2>
            <Badge tone="blue">Hang Tags</Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="كود الموديل">
              <input className={inputCls} value={modelCode} onChange={(e) => setModelCode(e.target.value)} />
            </Field>
            <Field label="اسم الموديل">
              <input className={inputCls} value={modelName} onChange={(e) => setModelName(e.target.value)} />
            </Field>
            <Field label="الموسم">
              <select className={inputCls} value={season} onChange={(e) => setSeason(e.target.value as FashionSeason)}>
                {Object.entries(SEASON_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="المقاسات (مفصولة بفاصلة)">
              <input className={inputCls} value={sizesText} onChange={(e) => setSizesText(e.target.value)} />
            </Field>
            <Field label="الألوان (مفصولة بفاصلة)">
              <input className={inputCls} value={colorsText} onChange={(e) => setColorsText(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="سعر البيع">
                <input type="number" className={inputCls} value={basePrice} onChange={(e) => setBasePrice(e.target.value)} />
              </Field>
              <Field label="الكمية لكل متغير">
                <input type="number" className={inputCls} value={initQty} onChange={(e) => setInitQty(e.target.value)} />
              </Field>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-muted">تصفية موسمية سريعة:</span>
              <select className="h-9 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink" value={discSeason} onChange={(e) => setDiscSeason(e.target.value as FashionSeason)}>
                {Object.entries(SEASON_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <input type="number" className="h-9 w-20 rounded-xl border border-line bg-surface px-2.5 text-xs font-bold text-ink" value={discPct} onChange={(e) => setDiscPct(e.target.value)} aria-label="نسبة الخصم الموسمي" />
              <Btn variant="secondary" size="sm" onClick={handleSeasonDiscount}>
                <Percent className="h-3.5 w-3.5" /> خصم موسمي
              </Btn>
            </div>
            <Btn variant="primary" size="sm" onClick={handleGenerateMatrix}>
              <Plus className="h-4 w-4" /> توليد المتغيرات بالباركود
            </Btn>
          </div>
        </section>

        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <RefreshCw className="h-5 w-5 text-emerald-600" />
              الاستبدال المباشر (مهلة 3 أيام)
            </h2>
            <Badge tone={exCalc.eligible ? "green" : "red"}>
              {exCalc.eligible ? "ضمن المهلة" : "خارج المهلة"}
            </Badge>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="رقم الفاتورة الأصلية">
                <input className={inputCls} value={exInv} onChange={(e) => setExInv(e.target.value)} />
              </Field>
              <Field label="عدد الأيام منذ الشراء">
                <input type="number" min={0} className={inputCls} value={exDays} onChange={(e) => setExDays(e.target.value)} />
              </Field>
            </div>
            <Field label="القطعة المرتجعة">
              <select className={inputCls} value={exRetId} onChange={(e) => setExRetId(e.target.value)}>
                {state.variants.map((v) => (
                  <option key={v.id} value={v.id}>{v.modelName} ({v.size} / {v.color}) — {money(v.price)}</option>
                ))}
              </select>
            </Field>
            <Field label="القطعة البديلة">
              <select className={inputCls} value={exRepId} onChange={(e) => setExRepId(e.target.value)}>
                {state.variants.map((v) => (
                  <option key={v.id} value={v.id}>{v.modelName} ({v.size} / {v.color}) — {money(v.price)} [{v.qty}]</option>
                ))}
              </select>
            </Field>
            <div className="rounded-2xl border border-line bg-slate-50/80 p-3 text-sm">
              <div className="flex items-center justify-between font-bold text-ink">
                <span>
                  {exCalc.direction === "charge"
                    ? "فرق يُحصّل من الزبون"
                    : exCalc.direction === "refund"
                      ? "فرق يُسترد للزبون"
                      : "استبدال متعادل بدون فرق"}
                </span>
                <span className={exCalc.direction === "charge" ? "text-emerald-700" : exCalc.direction === "refund" ? "text-rose-700" : "text-muted"}>
                  {money(Math.abs(round2(exCalc.netDifference)))}
                </span>
              </div>
            </div>
            <Btn variant="success" className="w-full" onClick={handleExchange}>
              تنفيذ الاستبدال وترحيل الفرق
            </Btn>
          </div>
        </section>
      </div>

      {hangTag && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-dashed border-blue-300 bg-white/95 p-4 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-28 flex-col items-center justify-center rounded-xl border border-slate-300 bg-white p-2 text-center shadow-sm">
              <Barcode className="h-7 w-full text-slate-900" />
              <div className="font-mono text-[10px] font-bold text-slate-700">{hangTag.barcode}</div>
            </div>
            <div>
              <div className="text-sm font-extrabold text-ink">{hangTag.modelName}</div>
              <div className="text-xs font-semibold text-muted">المقاس: {hangTag.size} · اللون: {hangTag.color} · {SEASON_LABELS[hangTag.season]}</div>
              <div className="mt-1 text-base font-extrabold text-blue-700">{money(hangTag.price)}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Btn variant="primary" size="sm" onClick={() => toast("info", `تم إرسال ملصق Hang Tag (${hangTag.barcode}) للطابعة الحرارية.`)}>
              <Printer className="h-4 w-4" /> طباعة الملصق
            </Btn>
            <Btn variant="ghost" size="sm" onClick={() => setHangTag(null)}>إغلاق</Btn>
          </div>
        </div>
      )}

      <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <h3 className="text-sm font-extrabold text-ink">جدول المتغيرات والمقاسات والباركود</h3>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" /> يتم تمييز المقاسات المنخفضة والراكدة تلقائياً
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50/80 text-xs font-bold text-muted">
              <tr>
                <th className="px-4 py-3">الموديل</th>
                <th className="px-4 py-3">المقاس / اللون</th>
                <th className="px-4 py-3">الموسم</th>
                <th className="px-4 py-3">الباركود</th>
                <th className="px-4 py-3">الرصيد</th>
                <th className="px-4 py-3">السعر</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {state.variants.map((v) => {
                const isLow = v.qty <= 2;
                const isStagnant = v.qty > 0 && v.daysInStock >= 45 && v.soldQty <= 2;
                return (
                  <tr key={v.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-bold text-ink">
                      {v.modelName}
                      <div className="text-[11px] font-normal text-muted">{v.sku}</div>
                    </td>
                    <td className="px-4 py-3">{v.size} / {v.color}</td>
                    <td className="px-4 py-3"><Badge tone="gray">{SEASON_LABELS[v.season]}</Badge></td>
                    <td className="px-4 py-3 font-mono text-xs">{v.barcode}</td>
                    <td className="px-4 py-3 font-bold">{v.qty}</td>
                    <td className="px-4 py-3 font-bold text-blue-700">{money(v.price)}</td>
                    <td className="px-4 py-3">
                      {isStagnant ? <Badge tone="red">راكد ({v.daysInStock} يوم)</Badge> : isLow ? <Badge tone="amber">مقاس منخفض</Badge> : <Badge tone="green">نشط</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <Btn variant="secondary" size="sm" onClick={() => setHangTag(v)} aria-label={`طباعة ملصق ${v.sku}`}>
                          <Barcode className="h-3.5 w-3.5" />
                        </Btn>
                        <Btn variant="ghost" size="sm" onClick={() => persist({ ...state, variants: state.variants.filter((x) => x.id !== v.id) })} aria-label={`حذف ${v.sku}`}>
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {state.exchanges.length > 0 && (
        <section className="rounded-3xl border border-line/90 bg-white/90 p-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
          <h3 className="mb-3 text-sm font-extrabold text-ink">سجل عمليات الاستبدال المباشر</h3>
          <div className="space-y-2 text-xs">
            {state.exchanges.map((ex) => (
              <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2">
                <div>
                  <span className="font-bold text-ink">{ex.origInvoiceNo}</span> · {ex.returnedLabel} ↔ {ex.replacementLabel}
                </div>
                <Badge tone={ex.netDifference > 0 ? "green" : ex.netDifference < 0 ? "red" : "gray"}>
                  {ex.netDifference > 0 ? `تحصيل ${money(ex.netDifference)}` : ex.netDifference < 0 ? `استرداد ${money(Math.abs(ex.netDifference))}` : "متعادل"}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
