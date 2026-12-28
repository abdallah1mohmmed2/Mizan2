"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Barcode, Pencil, Percent, Plus, Printer, RefreshCw, Search, Tag, Trash2 } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  SEASON_LABELS,
  applySeasonDiscount,
  buildFashionExchangeEntryInput,
  computeFashionExchange,
  computeNextBarcodeSeq,
  findStagnantAndLowVariants,
  generateVariantMatrix,
  type FashionPaymentMethod,
  type FashionSeason,
  type FashionVariantRecord,
} from "@/lib/fashion-ops";
import type { FashionTabProps } from "./FashionOpsManager";
import { PaymentControls, makeFashionId } from "./FashionShared";

export function ClothingTab({ state, persist, today, cur, rate, customers, money, submitEntry, toast }: FashionTabProps) {
  const [modelCode, setModelCode] = useState("");
  const [modelName, setModelName] = useState("");
  const [season, setSeason] = useState<FashionSeason>("all_season");
  const [sizesText, setSizesText] = useState("M, L, XL");
  const [colorsText, setColorsText] = useState("أبيض, أسود");
  const [basePrice, setBasePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [initQty, setInitQty] = useState("5");
  const [reorderLevel, setReorderLevel] = useState("2");
  const [supplier, setSupplier] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [seasonFilter, setSeasonFilter] = useState<"all" | FashionSeason>("all");
  const [discSeason, setDiscSeason] = useState<FashionSeason>("winter");
  const [discPct, setDiscPct] = useState("20");

  const [exInv, setExInv] = useState("");
  const [exDays, setExDays] = useState("0");
  const [maxDaysDraft, setMaxDaysDraft] = useState(String(state.maxExchangeDays));
  const [exRetId, setExRetId] = useState("");
  const [exRepId, setExRepId] = useState("");
  const [exMethod, setExMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [exPartyId, setExPartyId] = useState("");

  const [hangTag, setHangTag] = useState<FashionVariantRecord | null>(null);
  const [editing, setEditing] = useState<FashionVariantRecord | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editCost, setEditCost] = useState("");
  const [editQty, setEditQty] = useState("");
  const [editReorder, setEditReorder] = useState("");

  const alerts = useMemo(() => findStagnantAndLowVariants(state.variants), [state.variants]);
  const filteredVariants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.variants.filter((v) => {
      if (seasonFilter !== "all" && v.season !== seasonFilter) return false;
      if (!q) return true;
      return `${v.modelName} ${v.modelCode} ${v.sku} ${v.barcode} ${v.size} ${v.color} ${v.supplier ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [state.variants, searchQuery, seasonFilter]);

  const retVariant = state.variants.find((v) => v.id === exRetId) ?? state.variants[0];
  const repVariant = state.variants.find((v) => v.id === exRepId) ?? state.variants[1] ?? state.variants[0];
  const exCalc = useMemo(
    () =>
      computeFashionExchange({
        returnedAmount: retVariant?.price ?? 0,
        replacementAmount: repVariant?.price ?? 0,
        daysSincePurchase: Number(exDays) || 0,
        maxExchangeDays: state.maxExchangeDays,
      }),
    [retVariant, repVariant, exDays, state.maxExchangeDays],
  );

  const totalPieces = state.variants.reduce((s, v) => s + v.qty, 0);

  const handleGenerateMatrix = () => {
    const sizes = sizesText.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
    const colors = colorsText.split(/[،,]/).map((c) => c.trim()).filter(Boolean);
    const price = Number(basePrice) || 0;
    if (!modelName.trim() || sizes.length === 0 || colors.length === 0 || price <= 0) {
      toast("error", "أدخل اسم الموديل والمقاسات والألوان وسعر بيع صحيح أكبر من صفر.");
      return;
    }
    const generated = generateVariantMatrix({
      modelCode: modelCode.trim() || modelName.trim().slice(0, 4),
      modelName: modelName.trim(),
      season,
      sizes,
      colors,
      basePrice: price,
      costPrice: costPrice.trim() ? Number(costPrice) || 0 : undefined,
      reorderLevel: Number(reorderLevel) || 0,
      supplier: supplier.trim() || undefined,
      initialQtyPerVariant: Number(initQty) || 0,
      startBarcodeSeq: computeNextBarcodeSeq(state.variants),
    });
    persist({ ...state, variants: [...generated, ...state.variants] });
    setModelCode("");
    setModelName("");
    setBasePrice("");
    setCostPrice("");
    toast("success", `تم توليد ${generated.length} متغيرات بباركود EAN-13 مستقل لكل مقاس ولون.`);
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

  const handleSaveMaxDays = () => {
    const d = Math.max(0, Math.floor(Number(maxDaysDraft) || 0));
    persist({ ...state, maxExchangeDays: d });
    toast("success", `تم تحديث مهلة الاستبدال إلى ${d} يوم.`);
  };

  const handleExchange = () => {
    if (!retVariant || !repVariant) {
      toast("error", "أضف متغيرين على الأقل لتنفيذ الاستبدال.");
      return;
    }
    if (retVariant.id === repVariant.id) {
      toast("error", "اختر قطعة بديلة مختلفة عن القطعة المرتجعة.");
      return;
    }
    if (!exInv.trim()) {
      toast("error", "أدخل رقم الفاتورة الأصلية.");
      return;
    }
    if (!exCalc.eligible) {
      toast("error", `انتهت مهلة الاستبدال المسموح بها (${state.maxExchangeDays} يوم من تاريخ الفاتورة).`);
      return;
    }
    if (repVariant.qty <= 0) {
      toast("error", "المتغير البديل غير متوفر في المخزون.");
      return;
    }
    if (exMethod === "credit" && exCalc.netDifference !== 0 && !exPartyId) {
      toast("error", "اختر العميل لإتمام قيد الآجل.");
      return;
    }

    const costDelta =
      retVariant.costPrice !== undefined && repVariant.costPrice !== undefined
        ? round2(repVariant.costPrice - retVariant.costPrice)
        : 0;

    const entry = buildFashionExchangeEntryInput({
      date: today,
      desc: `استبدال فاتورة ${exInv.trim()}: ${retVariant.modelName} (${retVariant.size}) ↔ ${repVariant.modelName} (${repVariant.size})`,
      netDifference: exCalc.netDifference,
      costDelta,
      paymentMethod: exMethod,
      partyId: exMethod === "credit" ? exPartyId : undefined,
      cur,
      rate,
    });
    let entryNo = "";
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل قيد الاستبدال.");
        return;
      }
      entryNo = res.entry?.no ?? "";
    }

    const nextVariants = state.variants.map((v) => {
      if (v.id === retVariant.id) return { ...v, qty: v.qty + 1 };
      if (v.id === repVariant.id) return { ...v, qty: Math.max(0, v.qty - 1), soldQty: v.soldQty + 1 };
      return v;
    });
    persist({
      ...state,
      variants: nextVariants,
      exchanges: [
        {
          id: makeFashionId("EX"),
          date: today,
          origInvoiceNo: exInv.trim(),
          daysSincePurchase: Number(exDays) || 0,
          returnedLabel: `${retVariant.modelName} - ${retVariant.size} / ${retVariant.color}`,
          returnedAmount: retVariant.price,
          replacementLabel: `${repVariant.modelName} - ${repVariant.size} / ${repVariant.color}`,
          replacementAmount: repVariant.price,
          netDifference: exCalc.netDifference,
          paymentMethod: exMethod,
          entryNo: entryNo || undefined,
        },
        ...state.exchanges,
      ],
    });
    setExInv("");
    toast("success", `تم تنفيذ الاستبدال المباشر بنجاح${entryNo ? ` (قيد ${entryNo})` : ""}.`);
  };

  const openEdit = (v: FashionVariantRecord) => {
    setEditing(v);
    setEditPrice(String(v.price));
    setEditCost(v.costPrice !== undefined ? String(v.costPrice) : "");
    setEditQty(String(v.qty));
    setEditReorder(String(v.reorderLevel ?? 2));
  };

  const saveEdit = () => {
    if (!editing) return;
    const price = Number(editPrice) || 0;
    const qty = Math.max(0, Math.floor(Number(editQty) || 0));
    if (price <= 0) {
      toast("error", "أدخل سعر بيع صالح.");
      return;
    }
    persist({
      ...state,
      variants: state.variants.map((v) =>
        v.id === editing.id
          ? {
              ...v,
              price: round2(price),
              costPrice: editCost.trim() ? round2(Math.max(0, Number(editCost) || 0)) : undefined,
              qty,
              reorderLevel: Math.max(0, Math.floor(Number(editReorder) || 0)),
            }
          : v,
      ),
    });
    setEditing(null);
    toast("success", "تم تحديث بيانات المتغير.");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">إجمالي المتغيرات</div>
          <div className="mt-1 text-2xl font-extrabold text-navy-900 num">{state.variants.length}</div>
          <div className="text-xs text-muted">باركود EAN-13 مستقل</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">إجمالي القطع بالمخزون</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700 num">{totalPieces}</div>
          <div className="text-xs text-muted">قطعة جاهزة للبيع</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">مقاسات منخفضة</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600 num">{alerts.lowSizes.length}</div>
          <div className="text-xs text-muted">وصلت لحد إعادة الطلب</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">أصناف راكدة (+45 يوم)</div>
          <div className="mt-1 text-2xl font-extrabold text-rose-600 num">{alerts.stagnant.length}</div>
          <div className="text-xs text-muted">مقترح تصفية موسمية</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="surface-card p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
              <Tag className="h-5 w-5 text-blue-600" />
              توليد مصفوفة المتغيرات (مقاس × لون)
            </h2>
            <Badge tone="blue">EAN-13 / Hang Tags</Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="كود الموديل">
              <input className={inputCls} value={modelCode} onChange={(e) => setModelCode(e.target.value)} placeholder="SHU-305" />
            </Field>
            <Field label="اسم الموديل *">
              <input className={inputCls} value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder="حذاء رياضي كاجوال" />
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
            <Field label="المورد (اختياري)">
              <input className={inputCls} value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="اسم المورد أو الماركة" />
            </Field>
            <Field label="سعر البيع *">
              <input type="number" min="0" className={`${inputCls} num`} value={basePrice} onChange={(e) => setBasePrice(e.target.value)} placeholder="0" />
            </Field>
            <Field label="سعر التكلفة (للهامش)">
              <input type="number" min="0" className={`${inputCls} num`} value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="اختياري" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="الكمية">
                <input type="number" min="0" className={`${inputCls} num`} value={initQty} onChange={(e) => setInitQty(e.target.value)} />
              </Field>
              <Field label="حد الطلب">
                <input type="number" min="0" className={`${inputCls} num`} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
              </Field>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-muted">تصفية موسمية:</span>
              <div className="w-32 shrink-0">
                <select className={inputCls} value={discSeason} onChange={(e) => setDiscSeason(e.target.value as FashionSeason)} aria-label="الموسم للتصفية">
                  {Object.entries(SEASON_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <input type="number" min="1" max="90" className="h-10 w-20 rounded-xl border border-line bg-surface px-2.5 text-xs font-bold text-navy-900 num" value={discPct} onChange={(e) => setDiscPct(e.target.value)} aria-label="نسبة الخصم الموسمي" />
              <Btn variant="secondary" size="sm" onClick={handleSeasonDiscount}>
                <Percent className="h-3.5 w-3.5" /> خصم موسمي
              </Btn>
            </div>
            <Btn variant="primary" size="sm" onClick={handleGenerateMatrix}>
              <Plus className="h-4 w-4" /> توليد المتغيرات بالباركود
            </Btn>
          </div>
        </section>

        <section className="surface-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
              <RefreshCw className="h-5 w-5 text-emerald-600" />
              الاستبدال المباشر
            </h2>
            <Badge tone={exCalc.eligible ? "green" : "red"}>
              {exCalc.eligible ? `ضمن ${state.maxExchangeDays} أيام` : "خارج المهلة"}
            </Badge>
          </div>
          <div className="flex items-end gap-2 rounded-xl border border-line bg-slate-50/70 p-2.5">
            <Field label="مهلة الاستبدال (أيام)" className="flex-1">
              <input type="number" min={0} className={`${inputCls} num h-9`} value={maxDaysDraft} onChange={(e) => setMaxDaysDraft(e.target.value)} />
            </Field>
            <Btn variant="secondary" size="sm" onClick={handleSaveMaxDays}>حفظ المهلة</Btn>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="رقم الفاتورة الأصلية *">
              <input className={inputCls} value={exInv} onChange={(e) => setExInv(e.target.value)} placeholder="مثال: INV-101" />
            </Field>
            <Field label="الأيام منذ الشراء">
              <input type="number" min={0} className={`${inputCls} num`} value={exDays} onChange={(e) => setExDays(e.target.value)} />
            </Field>
          </div>
          <Field label="القطعة المرتجعة">
            <select className={inputCls} value={retVariant?.id ?? ""} onChange={(e) => setExRetId(e.target.value)}>
              {state.variants.length === 0 && <option value="">لا توجد متغيرات</option>}
              {state.variants.map((v) => (
                <option key={v.id} value={v.id}>{v.modelName} ({v.size} / {v.color}) — {money(v.price)}</option>
              ))}
            </select>
          </Field>
          <Field label="القطعة البديلة">
            <select className={inputCls} value={repVariant?.id ?? ""} onChange={(e) => setExRepId(e.target.value)}>
              {state.variants.length === 0 && <option value="">لا توجد متغيرات</option>}
              {state.variants.map((v) => (
                <option key={v.id} value={v.id}>{v.modelName} ({v.size} / {v.color}) — {money(v.price)} [{v.qty}]</option>
              ))}
            </select>
          </Field>
          <PaymentControls
            method={exMethod}
            setMethod={setExMethod}
            partyId={exPartyId}
            setPartyId={setExPartyId}
            customers={customers}
            cur={cur}
          />
          <div className="rounded-xl border border-line bg-slate-50/80 p-3 text-sm">
            <div className="flex items-center justify-between font-bold text-navy-900">
              <span>
                {exCalc.direction === "charge"
                  ? "فرق يُحصّل من الزبون"
                  : exCalc.direction === "refund"
                    ? "فرق يُسترد للزبون"
                    : "استبدال متعادل بدون فرق"}
              </span>
              <span className={`num ${exCalc.direction === "charge" ? "text-emerald-700" : exCalc.direction === "refund" ? "text-rose-700" : "text-muted"}`}>
                {money(Math.abs(round2(exCalc.netDifference)))}
              </span>
            </div>
          </div>
          <Btn variant="success" className="w-full justify-center" onClick={handleExchange} disabled={state.variants.length < 2}>
            تنفيذ الاستبدال وترحيل الفرق
          </Btn>
        </section>
      </div>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-extrabold text-navy-900">جدول المتغيرات والمقاسات والباركود</h3>
            <span className="hidden items-center gap-1 text-xs font-semibold text-amber-700 sm:inline-flex">
              <AlertTriangle className="h-3.5 w-3.5" /> تمييز المنخفض والراكد تلقائياً
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                className={`${inputCls} h-9 pr-8 text-xs`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالموديل / الباركود / المقاس…"
              />
            </div>
            <div className="w-32 shrink-0">
              <select className={`${inputCls} h-9 text-xs`} value={seasonFilter} onChange={(e) => setSeasonFilter(e.target.value as "all" | FashionSeason)} aria-label="فلترة حسب الموسم">
                <option value="all">كل المواسم</option>
                {Object.entries(SEASON_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
        {filteredVariants.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">
            {state.variants.length === 0
              ? "لا توجد متغيرات مضافة بعد — استخدم نموذج التوليد أعلاه لإنشاء مصفوفة المقاسات والألوان."
              : "لا توجد نتائج مطابقة للبحث أو الفلتر."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-3">الموديل</th>
                  <th className="px-4 py-3">المقاس / اللون</th>
                  <th className="px-4 py-3">الموسم</th>
                  <th className="px-4 py-3">باركود EAN-13</th>
                  <th className="px-4 py-3">الرصيد</th>
                  <th className="px-4 py-3">التكلفة / البيع</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredVariants.map((v) => {
                  const isLow = v.qty <= (v.reorderLevel ?? 2);
                  const isStagnant = v.qty > 0 && v.daysInStock >= 45 && v.soldQty <= 2;
                  const margin = v.costPrice && v.costPrice > 0 ? round2(v.price - v.costPrice) : null;
                  return (
                    <tr key={v.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-bold text-navy-900">
                        {v.modelName}
                        <div className="text-[11px] font-normal text-muted">{v.sku}{v.supplier ? ` · ${v.supplier}` : ""}</div>
                      </td>
                      <td className="px-4 py-3">{v.size} / {v.color}</td>
                      <td className="px-4 py-3"><Badge tone="gray">{SEASON_LABELS[v.season]}</Badge></td>
                      <td className="px-4 py-3 font-mono text-xs" dir="ltr">{v.barcode}</td>
                      <td className="px-4 py-3 font-bold num">{v.qty} <span className="text-[10px] font-normal text-muted">(حد {v.reorderLevel ?? 2})</span></td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-blue-700 num">{money(v.price)}</div>
                        {v.costPrice !== undefined && (
                          <div className="text-[10px] text-muted num">
                            تكلفة: {money(v.costPrice)}{margin !== null ? ` · هامش: ${money(margin)}` : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isStagnant ? <Badge tone="red">راكد ({v.daysInStock} يوم)</Badge> : isLow ? <Badge tone="amber">مقاس منخفض</Badge> : <Badge tone="green">نشط</Badge>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <Btn variant="secondary" size="sm" onClick={() => setHangTag(v)} aria-label={`طباعة ملصق ${v.sku}`}>
                            <Barcode className="h-3.5 w-3.5" />
                          </Btn>
                          <Btn variant="ghost" size="sm" onClick={() => openEdit(v)} aria-label={`تعديل ${v.sku}`}>
                            <Pencil className="h-3.5 w-3.5 text-blue-600" />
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
        )}
      </section>

      {state.exchanges.length > 0 && (
        <section className="surface-card p-5">
          <h3 className="mb-3 text-sm font-extrabold text-navy-900">سجل عمليات الاستبدال المباشر</h3>
          <div className="space-y-2 text-xs">
            {state.exchanges.map((ex) => (
              <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2">
                <div>
                  <span className="font-bold text-navy-900">{ex.origInvoiceNo}</span> · {ex.returnedLabel} ↔ {ex.replacementLabel}
                  {ex.entryNo && <span className="mr-2 font-mono text-[10px] text-muted">({ex.entryNo})</span>}
                </div>
                <Badge tone={ex.netDifference > 0 ? "green" : ex.netDifference < 0 ? "red" : "gray"}>
                  {ex.netDifference > 0 ? `تحصيل ${money(ex.netDifference)}` : ex.netDifference < 0 ? `استرداد ${money(Math.abs(ex.netDifference))}` : "متعادل"}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      )}

      {hangTag && (
        <Modal
          onClose={() => setHangTag(null)}
          title="ملصق Hang Tag — جاهز للطباعة الحرارية"
          size="sm"
          footer={
            <>
              <Btn onClick={() => setHangTag(null)}>إغلاق</Btn>
              <Btn variant="primary" onClick={() => printModal(true)}>
                <Printer className="h-4 w-4" /> طباعة الملصق
              </Btn>
            </>
          }
        >
          <div className="mx-auto max-w-[240px] space-y-2 rounded-xl border-2 border-dashed border-slate-800 bg-white p-4 text-center text-slate-900">
            <div className="text-sm font-black">{hangTag.modelName}</div>
            <div className="text-xs font-bold text-slate-600">{hangTag.size} · {hangTag.color} · {SEASON_LABELS[hangTag.season]}</div>
            <div className="text-lg font-black text-blue-700 num">{money(hangTag.price)}</div>
            <div className="mx-auto flex flex-col items-center rounded border border-slate-300 bg-slate-50 px-3 py-2">
              <Barcode className="h-9 w-full text-slate-900" />
              <div className="font-mono text-xs font-bold tracking-widest" dir="ltr">{hangTag.barcode}</div>
            </div>
            <div className="text-[10px] text-slate-500">SKU: {hangTag.sku} · الاستبدال خلال {state.maxExchangeDays} أيام</div>
          </div>
        </Modal>
      )}

      {editing && (
        <Modal
          onClose={() => setEditing(null)}
          title={`تعديل المتغير — ${editing.sku}`}
          size="sm"
          footer={
            <>
              <Btn onClick={() => setEditing(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={saveEdit}>حفظ التعديلات</Btn>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="سعر البيع">
              <input type="number" min="0" className={`${inputCls} num`} value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
            </Field>
            <Field label="سعر التكلفة">
              <input type="number" min="0" className={`${inputCls} num`} value={editCost} onChange={(e) => setEditCost(e.target.value)} />
            </Field>
            <Field label="الكمية بالمخزون">
              <input type="number" min="0" className={`${inputCls} num`} value={editQty} onChange={(e) => setEditQty(e.target.value)} />
            </Field>
            <Field label="حد إعادة الطلب">
              <input type="number" min="0" className={`${inputCls} num`} value={editReorder} onChange={(e) => setEditReorder(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
