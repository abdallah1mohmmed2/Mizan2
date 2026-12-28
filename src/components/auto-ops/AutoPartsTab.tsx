"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ClipboardList,
  Edit3,
  MapPin,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  PART_ORIGIN_LABELS,
  buildPartReturnEntryInput,
  buildStarterAutoParts,
  computePartMargin,
  searchAutoPartsWithAlternatives,
  type AutoPartRecord,
  type PartOrigin,
  type SettlementMethod,
} from "@/lib/auto-ops";
import { SummaryTile, makeId, type AutoTabCommonProps } from "./shared";

type PartFormState = {
  id?: string;
  name: string;
  oemNumber: string;
  altNumber: string;
  brand: string;
  barcode: string;
  origin: PartOrigin;
  fitmentMake: string;
  fitmentModel: string;
  yearFrom: string;
  yearTo: string;
  engine: string;
  binLocation: string;
  qty: string;
  minQty: string;
  costPrice: string;
  unitPrice: string;
  workshopPrice: string;
  wholesalePrice: string;
  warrantyMonths: string;
  altGroupKey: string;
  invItemCode: string;
};

const EMPTY_FORM: PartFormState = {
  name: "",
  oemNumber: "",
  altNumber: "",
  brand: "",
  barcode: "",
  origin: "japanese",
  fitmentMake: "",
  fitmentModel: "",
  yearFrom: "",
  yearTo: "",
  engine: "",
  binLocation: "",
  qty: "0",
  minQty: "2",
  costPrice: "",
  unitPrice: "",
  workshopPrice: "",
  wholesalePrice: "",
  warrantyMonths: "3",
  altGroupKey: "",
  invItemCode: "",
};

const SPECIAL_ORDER_LABELS = {
  pending: "قيد المتابعة",
  ordered: "تم الطلب",
  arrived: "وصلت",
  delivered: "سُلّمت",
  cancelled: "ملغاة",
} as const;

const CLAIM_LABELS = {
  open: "مفتوحة",
  replaced: "تم الاستبدال",
  refunded: "تم التعويض",
  rejected: "مرفوضة",
} as const;

export function AutoPartsTab({
  today,
  baseCurrency,
  companyName,
  state,
  persist,
  submitEntry,
  money,
  toast,
}: AutoTabCommonProps) {
  const { items } = useApp();

  const [partQuery, setPartQuery] = useState("");
  const [partYear, setPartYear] = useState("");
  const [originFilter, setOriginFilter] = useState<"all" | PartOrigin>("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [showPartModal, setShowPartModal] = useState(false);
  const [form, setForm] = useState<PartFormState>(EMPTY_FORM);
  const [labelPart, setLabelPart] = useState<AutoPartRecord | null>(null);

  // Return form
  const [retPartId, setRetPartId] = useState("");
  const [retMech, setRetMech] = useState("");
  const [retInvRef, setRetInvRef] = useState("");
  const [retOem, setRetOem] = useState("");
  const [retPartName, setRetPartName] = useState("");
  const [retQty, setRetQty] = useState("1");
  const [retCond, setRetCond] = useState<"intact" | "opened" | "defective">("intact");
  const [retAmt, setRetAmt] = useState("");
  const [retPayMode, setRetPayMode] = useState<SettlementMethod>("cash");
  const [retRestock, setRetRestock] = useState(true);

  // Special order (lost sales) form
  const [soCust, setSoCust] = useState("");
  const [soPhone, setSoPhone] = useState("");
  const [soVeh, setSoVeh] = useState("");
  const [soPart, setSoPart] = useState("");
  const [soOem, setSoOem] = useState("");
  const [soDep, setSoDep] = useState("");

  // Warranty claim form
  const [wcCust, setWcCust] = useState("");
  const [wcPart, setWcPart] = useState("");
  const [wcOem, setWcOem] = useState("");
  const [wcSaleDate, setWcSaleDate] = useState(today);
  const [wcMonths, setWcMonths] = useState("6");
  const [wcIssue, setWcIssue] = useState("");

  const searchRes = useMemo(() => {
    const res = searchAutoPartsWithAlternatives(state.parts, partQuery, Number(partYear) || undefined);
    const matches = res.matches.filter((p) => {
      if (originFilter !== "all" && p.origin !== originFilter) return false;
      if (lowStockOnly && p.qty > (p.minQty ?? 2)) return false;
      return true;
    });
    return { matches, alternatives: res.alternatives };
  }, [state.parts, partQuery, partYear, originFilter, lowStockOnly]);

  const lowStockCount = useMemo(
    () => state.parts.filter((p) => p.qty <= (p.minQty ?? 2)).length,
    [state.parts],
  );
  const stockValue = useMemo(
    () => round2(state.parts.reduce((s, p) => s + p.qty * (p.costPrice ?? p.unitPrice), 0)),
    [state.parts],
  );

  const openNewPart = () => {
    setForm(EMPTY_FORM);
    setShowPartModal(true);
  };

  const openEditPart = (p: AutoPartRecord) => {
    setForm({
      id: p.id,
      name: p.name,
      oemNumber: p.oemNumber,
      altNumber: p.altNumber === "—" ? "" : p.altNumber,
      brand: p.brand ?? "",
      barcode: p.barcode ?? "",
      origin: p.origin,
      fitmentMake: p.fitmentMake,
      fitmentModel: p.fitmentModel,
      yearFrom: String(p.yearFrom || ""),
      yearTo: String(p.yearTo || ""),
      engine: p.engine,
      binLocation: p.binLocation === "—" ? "" : p.binLocation,
      qty: String(p.qty),
      minQty: String(p.minQty ?? 2),
      costPrice: p.costPrice !== undefined ? String(p.costPrice) : "",
      unitPrice: String(p.unitPrice),
      workshopPrice: p.workshopPrice !== undefined ? String(p.workshopPrice) : "",
      wholesalePrice: p.wholesalePrice !== undefined ? String(p.wholesalePrice) : "",
      warrantyMonths: String(p.warrantyMonths),
      altGroupKey: p.altGroupKey ?? "",
      invItemCode: p.invItemCode ?? "",
    });
    setShowPartModal(true);
  };

  const savePart = () => {
    if (!form.name.trim() || !form.oemNumber.trim()) {
      toast("warn", "أدخل اسم القطعة ورقم OEM على الأقل.");
      return;
    }
    const unitPrice = Number(form.unitPrice) || 0;
    if (unitPrice <= 0) {
      toast("warn", "أدخل سعر البيع (تجزئة) أكبر من صفر.");
      return;
    }
    const yrFrom = Number(form.yearFrom) || new Date().getFullYear() - 5;
    const yrTo = Number(form.yearTo) || new Date().getFullYear();
    const record: AutoPartRecord = {
      id: form.id ?? makeId("AP"),
      name: form.name.trim(),
      oemNumber: form.oemNumber.trim(),
      altNumber: form.altNumber.trim() || "—",
      brand: form.brand.trim() || undefined,
      barcode: form.barcode.trim() || undefined,
      invItemCode: form.invItemCode || undefined,
      origin: form.origin,
      fitmentMake: form.fitmentMake.trim(),
      fitmentModel: form.fitmentModel.trim(),
      yearFrom: Math.min(yrFrom, yrTo),
      yearTo: Math.max(yrFrom, yrTo),
      engine: form.engine.trim(),
      binLocation: form.binLocation.trim() || "—",
      qty: Math.max(0, Number(form.qty) || 0),
      minQty: Math.max(0, Number(form.minQty) || 0),
      costPrice: form.costPrice ? Math.max(0, Number(form.costPrice) || 0) : undefined,
      unitPrice,
      workshopPrice: form.workshopPrice ? Math.max(0, Number(form.workshopPrice) || 0) : undefined,
      wholesalePrice: form.wholesalePrice ? Math.max(0, Number(form.wholesalePrice) || 0) : undefined,
      warrantyMonths: Math.max(0, Math.floor(Number(form.warrantyMonths) || 0)),
      altGroupKey: form.altGroupKey.trim() || undefined,
    };
    const nextParts = form.id
      ? state.parts.map((x) => (x.id === form.id ? record : x))
      : [record, ...state.parts];
    persist({ ...state, parts: nextParts });
    setShowPartModal(false);
    toast("success", form.id ? "تم تحديث بيانات القطعة." : "تمت إضافة قطعة الغيار بنجاح.");
  };

  const handleReturnSubmit = () => {
    const qtyNum = Math.max(1, Number(retQty) || 1);
    const refundNum = round2(Number(retAmt) || 0);
    if (!retMech.trim() || !retPartName.trim() || refundNum <= 0) {
      toast("warn", "أدخل اسم الميكانيكي/العميل والقطعة ومبلغ الإرجاع.");
      return;
    }
    const linked = retPartId ? state.parts.find((p) => p.id === retPartId) : undefined;
    const shouldRestock = retCond === "intact" && retRestock && Boolean(linked);
    const costRestore = shouldRestock && linked?.costPrice ? round2(linked.costPrice * qtyNum) : 0;

    const entry = buildPartReturnEntryInput({
      date: today,
      desc: `مرتجع قطعة: ${retPartName.trim()} (${retMech.trim()})${retInvRef ? ` — فاتورة ${retInvRef}` : ""}`,
      refundAmount: refundNum,
      costRestore,
      paymentMode: retPayMode,
      cur: baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل قيد المرتجع", res.errors.join(" — "));
      return;
    }

    const nextParts = shouldRestock && linked
      ? state.parts.map((p) => (p.id === linked.id ? { ...p, qty: round2(p.qty + qtyNum) } : p))
      : state.parts;

    persist({
      ...state,
      parts: nextParts,
      partReturns: [
        {
          id: makeId("PR"),
          date: today,
          invoiceRef: retInvRef.trim() || undefined,
          mechanicOrCustomer: retMech.trim(),
          partId: linked?.id,
          oemNumber: retOem.trim() || linked?.oemNumber || "—",
          partName: retPartName.trim(),
          condition: retCond,
          qty: qtyNum,
          refundAmount: refundNum,
          paymentMode: retPayMode,
          restocked: shouldRestock,
          entryNo: res.entry?.no,
        },
        ...state.partReturns,
      ],
    });
    setRetPartId("");
    setRetMech("");
    setRetInvRef("");
    setRetOem("");
    setRetPartName("");
    setRetQty("1");
    setRetAmt("");
    toast("success", `تم تسجيل المرتجع وترحيل القيد (#${res.entry?.no ?? ""})${shouldRestock ? " وإعادة الكمية للمخزون" : ""}`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryTile label="عدد الأصناف المسجلة" value={String(state.parts.length)} tone="blue" />
        <SummaryTile label="قيمة المخزون التقديرية" value={money(stockValue)} tone="ok" />
        <SummaryTile label="أصناف منخفضة الرصيد" value={String(lowStockCount)} tone={lowStockCount > 0 ? "amber" : "neutral"} />
        <SummaryTile label="طلبات خاصة / مطالبات ضمان" value={`${state.specialOrders.filter((o) => o.status !== "delivered" && o.status !== "cancelled").length} / ${state.warrantyClaims.filter((c) => c.status === "open").length}`} tone="indigo" />
      </div>

      {/* Main Search & Catalog */}
      <div className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Search size={16} className="text-sky-600" /> دليل قطع الغيار (OEM / البدائل / موقع الرف)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {state.parts.length === 0 && (
              <Btn
                size="sm"
                variant="ghost"
                onClick={() => {
                  persist({ ...state, parts: buildStarterAutoParts(baseCurrency) });
                  toast("success", "تم تحميل نموذج استرشادي لقطع الغيار (يمكن تعديله أو حذفه).");
                }}
              >
                <Sparkles size={14} /> قالب استرشادي
              </Btn>
            )}
            <Btn size="sm" variant="primary" onClick={openNewPart}>
              <Plus size={14} /> إضافة قطعة
            </Btn>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              className={`${inputCls} h-9 pr-9 text-xs`}
              value={partQuery}
              onChange={(e) => setPartQuery(e.target.value)}
              placeholder="ابحث برقم OEM، الرقم البديل، الباركود، الموديل، المحرك أو موقع الرف..."
            />
          </div>
          <div className="w-28 shrink-0">
            <input
              type="number"
              className={`${inputCls} num h-9 text-xs`}
              value={partYear}
              onChange={(e) => setPartYear(e.target.value)}
              placeholder="سنة الصنع"
            />
          </div>
          <div className="w-36 shrink-0">
            <select
              aria-label="تصفية حسب المنشأ"
              className={`${inputCls} h-9 text-xs`}
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value as "all" | PartOrigin)}
            >
              <option value="all">كل المناشئ</option>
              {Object.entries(PART_ORIGIN_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className={`h-9 shrink-0 rounded-xl border px-3 text-xs font-bold transition ${
              lowStockOnly ? "border-amber-400 bg-amber-50 text-amber-800" : "border-line bg-surface text-muted hover:text-navy-900"
            }`}
          >
            نواقص فقط ({lowStockCount})
          </button>
        </div>

        {state.parts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface-2/40 p-6 text-center text-xs text-muted">
            لا توجد قطع غيار مسجلة بعد. اضغط «إضافة قطعة» للبدء، أو استخدم «قالب استرشادي» لمعاينة ربط البدائل التلقائي.
          </div>
        ) : searchRes.matches.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface-2/30 p-4 text-center text-xs text-muted">
            لا توجد نتائج مطابقة للبحث الحالي.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-right text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 font-bold">القطعة / OEM / البديل</th>
                  <th className="py-2 font-bold">المنشأ / الماركة</th>
                  <th className="py-2 font-bold">التوافقية</th>
                  <th className="py-2 font-bold">الموقع</th>
                  <th className="py-2 font-bold">الكمية / الضمان</th>
                  <th className="py-2 font-bold">الأسعار (تجزئة / ورش / جملة)</th>
                  <th className="py-2 font-bold text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {searchRes.matches.map((p) => {
                  const isLow = p.qty <= (p.minQty ?? 2);
                  const margin = p.costPrice ? computePartMargin(p.costPrice, p.unitPrice) : null;
                  return (
                    <tr key={p.id} className="border-b border-line/60">
                      <td className="py-2.5">
                        <strong className="text-navy-900">{p.name}</strong>
                        <div className="font-mono text-[10px] text-muted" dir="ltr">
                          OEM: {p.oemNumber} {p.altNumber && p.altNumber !== "—" ? `• ALT: ${p.altNumber}` : ""}
                        </div>
                        {p.altGroupKey && (
                          <span className="text-[10px] font-semibold text-indigo-700">مجموعة بدائل: {p.altGroupKey}</span>
                        )}
                      </td>
                      <td className="py-2.5">
                        <Badge tone={p.origin === "oem_agency" ? "navy" : p.origin === "japanese" ? "green" : p.origin === "korean" ? "blue" : "amber"}>
                          {PART_ORIGIN_LABELS[p.origin]}
                        </Badge>
                        {p.brand && <div className="mt-0.5 text-[10px] text-muted">{p.brand}</div>}
                      </td>
                      <td className="py-2.5 text-slate-700">
                        {p.fitmentMake} {p.fitmentModel} ({p.yearFrom}–{p.yearTo})
                        {p.engine && <div className="text-[10px] text-muted">محرك: {p.engine}</div>}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        <span className="inline-flex items-center gap-1"><MapPin size={12} /> {p.binLocation}</span>
                      </td>
                      <td className="py-2.5">
                        <Badge tone={p.qty <= 0 ? "red" : isLow ? "amber" : "green"}>
                          {p.qty <= 0 ? "نفد" : `${p.qty} ${isLow ? "(منخفض)" : ""}`}
                        </Badge>
                        {p.warrantyMonths > 0 && <div className="mt-0.5 text-[10px] text-muted">ضمان {p.warrantyMonths} شهر</div>}
                      </td>
                      <td className="py-2.5">
                        <div className="num font-extrabold text-sky-700 tabular-nums">{money(p.unitPrice)}</div>
                        <div className="num text-[10px] text-muted tabular-nums">
                          {p.workshopPrice ? `ورش: ${money(p.workshopPrice)}` : ""}
                          {p.workshopPrice && p.wholesalePrice ? " · " : ""}
                          {p.wholesalePrice ? `جملة: ${money(p.wholesalePrice)}` : ""}
                        </div>
                        {margin && (
                          <div className="num text-[10px] text-emerald-700">هامش: {margin.marginPct}%</div>
                        )}
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`طباعة ملصق ${p.name}`}
                            onClick={() => setLabelPart(p)}
                            className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-navy-900"
                          >
                            <Printer size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`تعديل ${p.name}`}
                            onClick={() => openEditPart(p)}
                            className="rounded-lg p-1.5 text-muted hover:bg-blue-50 hover:text-blue-700"
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`حذف ${p.name}`}
                            onClick={() => {
                              persist({ ...state, parts: state.parts.filter((x) => x.id !== p.id) });
                              toast("info", "تم حذف القطعة.");
                            }}
                            className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {searchRes.alternatives.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
            <div className="mb-1 flex items-center gap-1.5 font-extrabold text-amber-900">
              <AlertTriangle size={14} /> بدائل متوافقة مقترحة تلقائياً:
            </div>
            <div className="space-y-1">
              {searchRes.alternatives.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-amber-900">
                  <span>{a.name} ({PART_ORIGIN_LABELS[a.origin]}) — <span className="font-mono">{a.oemNumber}</span> — {a.binLocation}</span>
                  <strong className="num tabular-nums">{money(a.unitPrice)} ({a.qty} متاح)</strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Returns + Special Orders + Warranty Claims */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Part Returns with Accounting */}
        <div className="surface-card space-y-3 p-5 h-fit">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Undo2 size={16} className="text-amber-600" /> مرتجعات الميكانيكيين (قيد محاسبي + إعادة للمخزون)
          </h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <Field label="اختر قطعة من الدليل" className="col-span-2 sm:col-span-3">
              <select
                className={inputCls}
                value={retPartId}
                onChange={(e) => {
                  const id = e.target.value;
                  setRetPartId(id);
                  const found = state.parts.find((p) => p.id === id);
                  if (found) {
                    setRetOem(found.oemNumber);
                    setRetPartName(found.name);
                    setRetAmt(String(found.unitPrice * (Number(retQty) || 1)));
                  }
                }}
              >
                <option value="">— إدخال يدوي —</option>
                {state.parts.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.oemNumber}) — {money(p.unitPrice)}</option>
                ))}
              </select>
            </Field>
            <Field label="الميكانيكي / العميل">
              <input className={inputCls} value={retMech} onChange={(e) => setRetMech(e.target.value)} placeholder="الاسم" />
            </Field>
            <Field label="رقم الفاتورة الأصلية">
              <input className={inputCls} value={retInvRef} onChange={(e) => setRetInvRef(e.target.value)} placeholder="اختياري" />
            </Field>
            <Field label="اسم القطعة">
              <input className={inputCls} value={retPartName} onChange={(e) => setRetPartName(e.target.value)} />
            </Field>
            <Field label="الكمية">
              <input type="number" min="1" className={`${inputCls} num`} value={retQty} onChange={(e) => setRetQty(e.target.value)} />
            </Field>
            <Field label="حالة القطعة">
              <select className={inputCls} value={retCond} onChange={(e) => setRetCond(e.target.value as "intact" | "opened" | "defective")}>
                <option value="intact">سليمة بالكرتون</option>
                <option value="opened">مفتوحة / مجربة</option>
                <option value="defective">معيبة (ضمان)</option>
              </select>
            </Field>
            <Field label="طريقة الرد">
              <select className={inputCls} value={retPayMode} onChange={(e) => setRetPayMode(e.target.value as SettlementMethod)}>
                <option value="cash">نقدي</option>
                <option value="bank">بنكي</option>
                <option value="credit">خصم من ذمة العميل</option>
              </select>
            </Field>
            <Field label="مبلغ الإرجاع" className="col-span-2">
              <input type="number" min="0" className={`${inputCls} num font-bold`} value={retAmt} onChange={(e) => setRetAmt(e.target.value)} />
            </Field>
            <label className="col-span-1 flex items-center gap-2 self-end pb-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={retRestock} onChange={(e) => setRetRestock(e.target.checked)} disabled={retCond !== "intact" || !retPartId} />
              إعادة للمخزون
            </label>
          </div>
          <Btn variant="primary" size="sm" onClick={handleReturnSubmit}>
            تسجيل المرتجع وترحيل القيد
          </Btn>
          {state.partReturns.length > 0 && (
            <div className="max-h-48 divide-y divide-line overflow-y-auto border-t border-line pt-2 text-xs">
              {state.partReturns.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <strong>{r.mechanicOrCustomer}</strong> — {r.partName} (×{r.qty})
                    <div className="text-[10px] text-muted">
                      {r.date} {r.entryNo ? `· قيد #${r.entryNo}` : ""} {r.restocked ? "· أعيدت للمخزون" : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <strong className="num text-amber-700">{money(r.refundAmount)}</strong>
                    <button
                      type="button"
                      aria-label={`حذف مرتجع ${r.partName}`}
                      onClick={() => persist({ ...state, partReturns: state.partReturns.filter((x) => x.id !== r.id) })}
                      className="text-muted hover:text-bad"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Special Orders + Warranty Claims stacked */}
        <div className="space-y-5">
          <div className="surface-card space-y-3 p-5">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <ClipboardList size={16} className="text-indigo-600" /> طلبيات القطع الناقصة (الطلبات الخاصة)
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <Field label="العميل"><input className={inputCls} value={soCust} onChange={(e) => setSoCust(e.target.value)} /></Field>
              <Field label="الهاتف"><input className={inputCls} value={soPhone} onChange={(e) => setSoPhone(e.target.value)} dir="ltr" /></Field>
              <Field label="السيارة/الموديل"><input className={inputCls} value={soVeh} onChange={(e) => setSoVeh(e.target.value)} /></Field>
              <Field label="القطعة المطلوبة"><input className={inputCls} value={soPart} onChange={(e) => setSoPart(e.target.value)} /></Field>
              <Field label="رقم OEM"><input className={inputCls} value={soOem} onChange={(e) => setSoOem(e.target.value)} dir="ltr" /></Field>
              <Field label="عربون مستلم"><input type="number" className={`${inputCls} num`} value={soDep} onChange={(e) => setSoDep(e.target.value)} /></Field>
            </div>
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!soCust.trim() || !soPart.trim()) {
                  toast("warn", "أدخل اسم العميل والقطعة المطلوبة.");
                  return;
                }
                persist({
                  ...state,
                  specialOrders: [
                    {
                      id: makeId("SO"),
                      date: today,
                      customerName: soCust.trim(),
                      phone: soPhone.trim() || undefined,
                      vehicleInfo: soVeh.trim() || "—",
                      partDesc: soPart.trim(),
                      oemNumber: soOem.trim() || undefined,
                      depositAmount: Number(soDep) || 0,
                      status: "pending",
                    },
                    ...state.specialOrders,
                  ],
                });
                setSoCust(""); setSoPhone(""); setSoVeh(""); setSoPart(""); setSoOem(""); setSoDep("");
                toast("success", "تم حفظ الطلب الخاص.");
              }}
            >
              <Plus size={14} /> إضافة طلب خاص
            </Btn>
            {state.specialOrders.length > 0 && (
              <div className="divide-y divide-line border-t border-line pt-2 text-xs">
                {state.specialOrders.map((o) => (
                  <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <strong>{o.partDesc}</strong> — {o.customerName} ({o.vehicleInfo})
                      {o.depositAmount > 0 && <span className="mr-1.5 text-emerald-700">· عربون {money(o.depositAmount)}</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="w-28 shrink-0">
                        <select
                          aria-label={`حالة طلب ${o.partDesc}`}
                          className={`${inputCls} h-7 text-[11px]`}
                          value={o.status}
                          onChange={(e) =>
                            persist({
                              ...state,
                              specialOrders: state.specialOrders.map((x) =>
                                x.id === o.id ? { ...x, status: e.target.value as typeof o.status } : x,
                              ),
                            })
                          }
                        >
                          {Object.entries(SPECIAL_ORDER_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>{lbl}</option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        aria-label={`حذف طلب ${o.partDesc}`}
                        onClick={() => persist({ ...state, specialOrders: state.specialOrders.filter((x) => x.id !== o.id) })}
                        className="text-muted hover:text-bad"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card space-y-3 p-5">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <ShieldCheck size={16} className="text-emerald-600" /> مطالبات ضمان القطع
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <Field label="العميل"><input className={inputCls} value={wcCust} onChange={(e) => setWcCust(e.target.value)} /></Field>
              <Field label="القطعة"><input className={inputCls} value={wcPart} onChange={(e) => setWcPart(e.target.value)} /></Field>
              <Field label="OEM"><input className={inputCls} value={wcOem} onChange={(e) => setWcOem(e.target.value)} dir="ltr" /></Field>
              <Field label="تاريخ البيع"><input type="date" className={inputCls} value={wcSaleDate} onChange={(e) => setWcSaleDate(e.target.value)} /></Field>
              <Field label="مدة الضمان (شهر)"><input type="number" className={`${inputCls} num`} value={wcMonths} onChange={(e) => setWcMonths(e.target.value)} /></Field>
              <Field label="العطل/الملاحظة"><input className={inputCls} value={wcIssue} onChange={(e) => setWcIssue(e.target.value)} /></Field>
            </div>
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!wcCust.trim() || !wcPart.trim()) {
                  toast("warn", "أدخل اسم العميل والقطعة.");
                  return;
                }
                persist({
                  ...state,
                  warrantyClaims: [
                    {
                      id: makeId("WC"),
                      date: today,
                      customerName: wcCust.trim(),
                      partName: wcPart.trim(),
                      oemNumber: wcOem.trim() || "—",
                      saleDate: wcSaleDate,
                      warrantyMonths: Number(wcMonths) || 0,
                      issue: wcIssue.trim() || "فحص ضمان",
                      status: "open",
                    },
                    ...state.warrantyClaims,
                  ],
                });
                setWcCust(""); setWcPart(""); setWcOem(""); setWcIssue("");
                toast("success", "تم فتح مطالبة الضمان.");
              }}
            >
              <Plus size={14} /> فتح مطالبة ضمان
            </Btn>
            {state.warrantyClaims.length > 0 && (
              <div className="divide-y divide-line border-t border-line pt-2 text-xs">
                {state.warrantyClaims.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <strong>{c.partName}</strong> — {c.customerName}
                      <div className="text-[10px] text-muted">بيع: {c.saleDate} · ضمان {c.warrantyMonths}ش · {c.issue}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="w-28 shrink-0">
                        <select
                          aria-label={`حالة مطالبة ${c.partName}`}
                          className={`${inputCls} h-7 text-[11px]`}
                          value={c.status}
                          onChange={(e) =>
                            persist({
                              ...state,
                              warrantyClaims: state.warrantyClaims.map((x) =>
                                x.id === c.id ? { ...x, status: e.target.value as typeof c.status } : x,
                              ),
                            })
                          }
                        >
                          {Object.entries(CLAIM_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>{lbl}</option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        aria-label={`حذف مطالبة ${c.partName}`}
                        onClick={() => persist({ ...state, warrantyClaims: state.warrantyClaims.filter((x) => x.id !== c.id) })}
                        className="text-muted hover:text-bad"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Part Modal */}
      {showPartModal && (
        <Modal
          size="lg"
          title={form.id ? "تعديل بيانات قطعة غيار" : "إضافة قطعة غيار جديدة"}
          onClose={() => setShowPartModal(false)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setShowPartModal(false)}>إلغاء</Btn>
              <Btn variant="primary" onClick={savePart}>{form.id ? "حفظ التعديل" : "إضافة القطعة"}</Btn>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="اسم القطعة *" className="col-span-2">
              <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="رقم OEM *">
              <input className={inputCls} value={form.oemNumber} onChange={(e) => setForm({ ...form, oemNumber: e.target.value })} dir="ltr" />
            </Field>
            <Field label="الرقم البديل (ALT)">
              <input className={inputCls} value={form.altNumber} onChange={(e) => setForm({ ...form, altNumber: e.target.value })} dir="ltr" />
            </Field>
            <Field label="المنشأ">
              <select className={inputCls} value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value as PartOrigin })}>
                {Object.entries(PART_ORIGIN_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </Field>
            <Field label="الماركة / المصنّع">
              <input className={inputCls} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Akebono / Denso" />
            </Field>
            <Field label="مفتاح ربط البدائل">
              <input className={inputCls} value={form.altGroupKey} onChange={(e) => setForm({ ...form, altGroupKey: e.target.value })} placeholder="مثال: BRK-HLX" dir="ltr" />
            </Field>
            <Field label="الباركود">
              <input className={inputCls} value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} dir="ltr" />
            </Field>
            <Field label="الشركة المصنعة للسيارة">
              <input className={inputCls} value={form.fitmentMake} onChange={(e) => setForm({ ...form, fitmentMake: e.target.value })} placeholder="تويوتا" />
            </Field>
            <Field label="الموديل">
              <input className={inputCls} value={form.fitmentModel} onChange={(e) => setForm({ ...form, fitmentModel: e.target.value })} placeholder="هايلكس" />
            </Field>
            <Field label="من سنة">
              <input type="number" className={`${inputCls} num`} value={form.yearFrom} onChange={(e) => setForm({ ...form, yearFrom: e.target.value })} placeholder="2016" />
            </Field>
            <Field label="إلى سنة">
              <input type="number" className={`${inputCls} num`} value={form.yearTo} onChange={(e) => setForm({ ...form, yearTo: e.target.value })} placeholder="2024" />
            </Field>
            <Field label="المحرك">
              <input className={inputCls} value={form.engine} onChange={(e) => setForm({ ...form, engine: e.target.value })} placeholder="2.7 / 2.8" />
            </Field>
            <Field label="موقع الرف / الدرج">
              <input className={inputCls} value={form.binLocation} onChange={(e) => setForm({ ...form, binLocation: e.target.value })} placeholder="ممر 2 - رف B" />
            </Field>
            <Field label="الكمية">
              <input type="number" min="0" className={`${inputCls} num`} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
            </Field>
            <Field label="حد إعادة الطلب">
              <input type="number" min="0" className={`${inputCls} num`} value={form.minQty} onChange={(e) => setForm({ ...form, minQty: e.target.value })} />
            </Field>
            <Field label="سعر التكلفة">
              <input type="number" min="0" className={`${inputCls} num`} value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} />
            </Field>
            <Field label="سعر التجزئة *">
              <input type="number" min="0" className={`${inputCls} num font-bold`} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} />
            </Field>
            <Field label="سعر الورش والميكانيك">
              <input type="number" min="0" className={`${inputCls} num`} value={form.workshopPrice} onChange={(e) => setForm({ ...form, workshopPrice: e.target.value })} />
            </Field>
            <Field label="سعر الجملة">
              <input type="number" min="0" className={`${inputCls} num`} value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} />
            </Field>
            <Field label="الضمان (أشهر)">
              <input type="number" min="0" className={`${inputCls} num`} value={form.warrantyMonths} onChange={(e) => setForm({ ...form, warrantyMonths: e.target.value })} />
            </Field>
            <Field label="ربط بصنف المخزون (اختياري)" className="col-span-2 sm:col-span-3">
              <select
                className={inputCls}
                value={form.invItemCode}
                onChange={(e) => {
                  const code = e.target.value;
                  const it = items.find((x) => x.code === code);
                  setForm({
                    ...form,
                    invItemCode: code,
                    name: form.name || it?.name || "",
                    unitPrice: form.unitPrice || (it ? String(it.price) : ""),
                  });
                }}
              >
                <option value="">— غير مرتبط —</option>
                {items.map((it) => (
                  <option key={it.code} value={it.code}>{it.name} ({it.code}) — رصيد {it.stock}</option>
                ))}
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {/* Printable Part Label Modal */}
      {labelPart && (
        <Modal
          title="ملصق رف / قطعة غيار"
          onClose={() => setLabelPart(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setLabelPart(null)}>إغلاق</Btn>
              <Btn variant="primary" onClick={() => printModal()}>
                <Printer size={14} /> طباعة الملصق
              </Btn>
            </div>
          }
        >
          <div id="auto-part-label" className="mx-auto max-w-sm rounded-xl border-2 border-navy-900 bg-white p-5 text-center text-navy-900">
            <div className="text-[11px] font-bold text-slate-500">{companyName}</div>
            <div className="mt-1 text-base font-extrabold">{labelPart.name}</div>
            <div className="mt-2 font-mono text-sm font-bold tracking-wider" dir="ltr">{labelPart.oemNumber}</div>
            {labelPart.altNumber && labelPart.altNumber !== "—" && (
              <div className="font-mono text-xs text-slate-600" dir="ltr">ALT: {labelPart.altNumber}</div>
            )}
            <div className="mt-2 text-xs font-semibold">
              {labelPart.fitmentMake} {labelPart.fitmentModel} ({labelPart.yearFrom}–{labelPart.yearTo})
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-dashed border-slate-400 pt-2 text-xs font-bold">
              <span>الرف: {labelPart.binLocation}</span>
              <span className="num text-base">{money(labelPart.unitPrice)}</span>
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              {PART_ORIGIN_LABELS[labelPart.origin]} · {labelPart.warrantyMonths > 0 ? `ضمان ${labelPart.warrantyMonths} أشهر` : "بدون ضمان"}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
