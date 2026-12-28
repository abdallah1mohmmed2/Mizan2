"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CalendarClock,
  Copy,
  MessageCircle,
  Plus,
  Search,
  ShieldAlert,
  Sprout,
  Trash2,
} from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { CUR_CODES, round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import type { Party } from "@/lib/demo-data";
import {
  buildSeasonalPaymentEntryInput,
  computeSeasonalDebtBalance,
  findAgriAlternatives,
  type AgriOpsState,
  type AgriProductRecord,
  type FarmerSeasonalDebt,
  type PestCategory,
} from "@/lib/agri-ops";
import {
  buildAgriWasteEntryInput,
  buildSprayGuidanceText,
  classifySeasonalDebtAging,
  computeSprayPlan,
  getExpiryStatus,
  sortProductsByFefo,
  type AreaUnit,
} from "@/lib/agri-pro-suite";
import { buildSeasonalDeferredReceiptEntry, findMatchingCustomerPartyId } from "@/lib/sector-deep-links";
import { buildWhatsAppUrl } from "@/lib/app-prefs";

const CARD =
  "rounded-3xl border border-line/90 bg-white/95 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

interface Props {
  state: AgriOpsState;
  persist: (next: AgriOpsState) => void;
  today: string;
  companyName?: string;
  cur?: CurCode;
  money: (n: number) => string;
  parties?: Party[];
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const PEST_CATEGORIES: PestCategory[] = ["حشري", "فطري", "عشبي", "تغذية وبذور"];
const AREA_UNITS: AreaUnit[] = ["لبنة", "معاد", "فدان", "هكتار", "م²"];

export function AgriSuppliesTab({
  state,
  persist,
  today,
  companyName = "المحل الزراعي",
  cur = "YER",
  parties = [],
  submitEntry,
  toast,
}: Props) {
  const [query, setQuery] = useState("");
  const [payInputs, setPayInputs] = useState<Record<string, string>>({});
  const [partyLinks, setPartyLinks] = useState<Record<string, string>>({});
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showAddDebt, setShowAddDebt] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [agingFilter, setAgingFilter] = useState<"all" | "overdue" | "dueSoon" | "upcoming" | "paid">("all");

  // New Product Form (strictly empty initial values)
  const [pName, setPName] = useState("");
  const [pIngredient, setPIngredient] = useState("");
  const [pCrop, setPCrop] = useState("");
  const [pPest, setPPest] = useState<PestCategory>("حشري");
  const [pPhi, setPPhi] = useState("");
  const [pBatch, setPBatch] = useState("");
  const [pExpiry, setPExpiry] = useState("");
  const [pUnit, setPUnit] = useState("لتر");
  const [pQty, setPQty] = useState("");
  const [pCost, setPCost] = useState("");
  const [pPrice, setPPrice] = useState("");
  const [pCur, setPCur] = useState<CurCode>(cur);
  const [pRestricted, setPRestricted] = useState(false);
  const [pDosage, setPDosage] = useState("");

  // New Seasonal Debt Form (strictly empty initial values)
  const [dFarmer, setDFarmer] = useState("");
  const [dPartyId, setDPartyId] = useState("");
  const [dPhone, setDPhone] = useState("");
  const [dSeason, setDSeason] = useState("");
  const [dCrop, setDCrop] = useState("");
  const [dDue, setDDue] = useState("");
  const [dTotal, setDTotal] = useState("");
  const [dPaid, setDPaid] = useState("");
  const [dCur, setDCur] = useState<CurCode>(cur);
  const [dNotes, setDNotes] = useState("");

  // Spray / Dosage Calculator State
  const [calcProductId, setCalcProductId] = useState("");
  const [calcArea, setCalcArea] = useState("");
  const [calcAreaUnit, setCalcAreaUnit] = useState<AreaUnit>("معاد");
  const [calcWaterHa, setCalcWaterHa] = useState("400");
  const [calcTankSize, setCalcTankSize] = useState("20");
  const [calcDose, setCalcDose] = useState("20");
  const [calcDoseUnit, setCalcDoseUnit] = useState<"مل" | "جم">("مل");

  const customers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);

  const fefoProducts = useMemo(() => sortProductsByFefo(state.products), [state.products]);
  const searchRes = useMemo(() => findAgriAlternatives(fefoProducts, query), [fefoProducts, query]);

  const expiryAlerts = useMemo(() => {
    let expired = 0;
    let expiring = 0;
    for (const p of state.products) {
      const st = getExpiryStatus(p.expiryDate, today);
      if (st === "expired") expired++;
      else if (st === "expiring") expiring++;
    }
    return { expired, expiring };
  }, [state.products, today]);

  const calcProduct = useMemo(
    () => state.products.find((p) => p.id === calcProductId) ?? state.products[0],
    [state.products, calcProductId],
  );

  const sprayPlan = useMemo(
    () =>
      computeSprayPlan({
        area: Number(calcArea) || 0,
        areaUnit: calcAreaUnit,
        waterPerHectareLiters: Number(calcWaterHa) || 400,
        tankSizeLiters: Number(calcTankSize) || 20,
        dosePerTank: Number(calcDose) || 0,
        productUnitPrice: calcProduct?.unitPrice ?? 0,
        pricePerQtyUnit: 1000,
      }),
    [calcArea, calcAreaUnit, calcWaterHa, calcTankSize, calcDose, calcProduct],
  );

  const handleAddProduct = () => {
    if (!pName.trim()) {
      toast("error", "أدخل اسم الصنف الزراعي.");
      return;
    }
    const nextProd: AgriProductRecord = {
      id: makeId("AG"),
      name: pName.trim(),
      activeIngredient: pIngredient.trim(),
      cropType: pCrop.trim(),
      pestType: pPest,
      phiDays: Math.max(0, Number(pPhi) || 0),
      batchNo: pBatch.trim(),
      expiryDate: pExpiry,
      unitLabel: pUnit.trim() || "لتر",
      qty: Math.max(0, Number(pQty) || 0),
      costPrice: Math.max(0, Number(pCost) || 0) || undefined,
      unitPrice: Math.max(0, Number(pPrice) || 0),
      currency: pCur,
      restricted: pRestricted,
      dosageNote: pDosage.trim() || undefined,
    };
    persist({ ...state, products: [nextProd, ...state.products] });
    setPName("");
    setPIngredient("");
    setPCrop("");
    setPPhi("");
    setPBatch("");
    setPExpiry("");
    setPQty("");
    setPCost("");
    setPPrice("");
    setPDosage("");
    setPRestricted(false);
    setShowAddProduct(false);
    toast("success", `تم إضافة الصنف الزراعي «${nextProd.name}».`);
  };

  const handleWriteOffExpired = (p: AgriProductRecord) => {
    const unitCost = p.costPrice ?? round2(p.unitPrice * 0.7);
    if (p.qty <= 0 || unitCost <= 0) {
      toast("warn", "لا يوجد رصيد أو تكلفة لشطب هذا الصنف.");
      return;
    }
    const entry = buildAgriWasteEntryInput({
      date: today,
      productName: p.name,
      qty: p.qty,
      unitCost,
      reason: getExpiryStatus(p.expiryDate, today) === "expired" ? "منتهي الصلاحية" : "تالف",
      cur: p.currency,
      rate: 1,
    });
    if (!entry) return;
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل سند الإتلاف.");
      return;
    }
    persist({
      ...state,
      products: state.products.map((it) => (it.id === p.id ? { ...it, qty: 0 } : it)),
    });
    toast("success", `تم ترحيل قيد إتلاف ${p.qty} ${p.unitLabel} من «${p.name}» (${res.entry?.no ?? ""}).`);
  };

  const handleDeleteProduct = (id: string) => {
    persist({ ...state, products: state.products.filter((p) => p.id !== id) });
    toast("info", "تم حذف الصنف من القائمة الزراعية.");
  };

  const handleAddDebt = () => {
    const linked = customers.find((c) => c.id === dPartyId);
    const farmer = dFarmer.trim() || linked?.name || "";
    const total = round2(Math.max(0, Number(dTotal) || 0));
    const paid = round2(Math.min(total, Math.max(0, Number(dPaid) || 0)));
    if (!farmer || !dSeason.trim() || total <= 0) {
      toast("error", "أدخل اسم المزارع واسم الموسم وإجمالي المشتريات.");
      return;
    }
    const rec: FarmerSeasonalDebt = {
      id: makeId("SD"),
      farmerName: farmer,
      partyId: dPartyId || undefined,
      phone: dPhone.trim() || linked?.phone || undefined,
      seasonName: dSeason.trim(),
      cropName: dCrop.trim() || undefined,
      harvestDueDate: dDue,
      currency: dCur,
      totalPurchases: total,
      paidAmount: paid,
      notes: dNotes.trim(),
      createdAt: today,
    };
    persist({ ...state, seasonalDebts: [rec, ...state.seasonalDebts] });
    setDFarmer("");
    setDPartyId("");
    setDPhone("");
    setDSeason("");
    setDCrop("");
    setDDue("");
    setDTotal("");
    setDPaid("");
    setDNotes("");
    setShowAddDebt(false);
    toast("success", `تم تسجيل الدين الموسمي للمزارع ${farmer}.`);
  };

  const handlePaySeasonal = (id: string) => {
    const debt = state.seasonalDebts.find((d) => d.id === id);
    if (!debt) return;
    const balance = computeSeasonalDebtBalance(debt);
    const payAmt = Number(payInputs[id] ?? balance) || 0;
    if (payAmt <= 0 || payAmt > balance) {
      toast("error", "أدخل مبلغ سداد صحيحاً لا يتجاوز المتبقي.");
      return;
    }
    // Fixed accounting bug: always pass resolvedPartyId so AR 1121 closes instead of double-counting revenue 4101.
    const resolvedPartyId =
      partyLinks[id] ?? debt.partyId ?? findMatchingCustomerPartyId(parties, debt.farmerName);
    const entry = buildSeasonalPaymentEntryInput({
      date: today,
      farmerName: debt.farmerName,
      seasonName: debt.seasonName,
      amount: payAmt,
      partyId: resolvedPartyId || undefined,
      cur: debt.currency as CurCode,
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل سند السداد.");
      return;
    }
    persist({
      ...state,
      seasonalDebts: state.seasonalDebts.map((d) =>
        d.id === id
          ? { ...d, paidAmount: round2(d.paidAmount + payAmt), partyId: resolvedPartyId || d.partyId }
          : d,
      ),
    });
    toast(
      "success",
      `تم سداد ${payAmt.toLocaleString("en-US")} ${debt.currency} لحساب ${debt.farmerName}${resolvedPartyId ? " وإقفال ذمة العميل (1121)" : ""}.`,
    );
  };

  const handleDeleteDebt = (id: string) => {
    persist({ ...state, seasonalDebts: state.seasonalDebts.filter((d) => d.id !== id) });
    toast("info", "تم حذف السجل الموسمي.");
  };

  const filteredDebts = useMemo(() => {
    if (agingFilter === "all") return state.seasonalDebts;
    return state.seasonalDebts.filter((d) => classifySeasonalDebtAging(d, today) === agingFilter);
  }, [state.seasonalDebts, agingFilter, today]);

  const debtTotalsByBucket = useMemo(() => {
    const out = { overdue: 0, dueSoon: 0, upcoming: 0, paid: 0 };
    for (const d of state.seasonalDebts) {
      out[classifySeasonalDebtAging(d, today)]++;
    }
    return out;
  }, [state.seasonalDebts, today]);

  const handleCopyGuidance = async () => {
    if (!calcProduct) return;
    const text = buildSprayGuidanceText({
      companyName,
      product: calcProduct,
      today,
      areaLabel: `${calcArea || 0} ${calcAreaUnit}`,
      tanksCount: sprayPlan.tanksCount,
      dosePerTank: Number(calcDose) || 0,
      doseUnit: calcDoseUnit,
    });
    try {
      await navigator.clipboard.writeText(text);
      toast("success", "تم نسخ إرشاد الرش وفترة الأمان بنجاح.");
    } catch {
      toast("info", "تعذر النسخ التلقائي — يمكنك استخدام زر واتساب.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Expiry & Alert KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-muted">الأصناف المسجلة</div>
          <div className="num mt-0.5 text-xl font-extrabold text-ink">{state.products.length}</div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-rose-700">منتهي الصلاحية</div>
          <div className="num mt-0.5 text-xl font-extrabold text-rose-700">{expiryAlerts.expired}</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-amber-800">قريب الانتهاء (60 يوم)</div>
          <div className="num mt-0.5 text-xl font-extrabold text-amber-800">{expiryAlerts.expiring}</div>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-blue-800">ديون موسمية متأخرة</div>
          <div className="num mt-0.5 text-xl font-extrabold text-blue-900">{debtTotalsByBucket.overdue}</div>
        </div>
      </div>

      {/* Products + FEFO + Alternatives */}
      <section className={`${CARD} p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Sprout className="h-5 w-5 text-emerald-600" />
            الأصناف الزراعية والبدائل (مرتّبة بالأقرب انتهاءً FEFO)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-muted" />
              <input
                className="h-10 w-full rounded-xl border border-line bg-surface pr-9 pl-3 text-xs font-semibold text-ink focus:border-blue-400 focus:outline-none"
                placeholder="مادة فعالة / آفة / محصول / تشغيلة..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <Btn variant="outline" size="sm" onClick={() => setShowCalc((v) => !v)}>
              <Calculator className="h-4 w-4" /> حاسبة الرش
            </Btn>
            <Btn variant="primary" size="sm" onClick={() => setShowAddProduct((v) => !v)}>
              <Plus className="h-4 w-4" /> إضافة صنف
            </Btn>
          </div>
        </div>

        {/* Add Product Form */}
        {showAddProduct && (
          <div className="mb-5 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
            <div className="text-sm font-extrabold text-emerald-900">تسجيل مبيد / سماد / بذور جديدة</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="اسم الصنف *">
                <input className={inputCls} value={pName} onChange={(e) => setPName(e.target.value)} placeholder="مثال: مبيد فطري أزوكسي" />
              </Field>
              <Field label="المادة الفعالة">
                <input className={inputCls} value={pIngredient} onChange={(e) => setPIngredient(e.target.value)} placeholder="Azoxystrobin" />
              </Field>
              <Field label="المحصول المستهدف">
                <input className={inputCls} value={pCrop} onChange={(e) => setPCrop(e.target.value)} placeholder="طماطم / قمح / عنب" />
              </Field>
              <Field label="نوع الآفة">
                <select className={inputCls} value={pPest} onChange={(e) => setPPest(e.target.value as PestCategory)}>
                  {PEST_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="فترة الأمان PHI (يوم)">
                <input type="number" className={inputCls} value={pPhi} onChange={(e) => setPPhi(e.target.value)} placeholder="0" />
              </Field>
              <Field label="رقم التشغيلة">
                <input className={inputCls} value={pBatch} onChange={(e) => setPBatch(e.target.value)} placeholder="BATCH-..." />
              </Field>
              <Field label="تاريخ الانتهاء">
                <input type="date" className={inputCls} value={pExpiry} onChange={(e) => setPExpiry(e.target.value)} />
              </Field>
              <Field label="الوحدة">
                <input className={inputCls} value={pUnit} onChange={(e) => setPUnit(e.target.value)} placeholder="لتر / ربع لتر / شوال" />
              </Field>
              <Field label="الرصيد">
                <input type="number" className={inputCls} value={pQty} onChange={(e) => setPQty(e.target.value)} placeholder="0" />
              </Field>
              <Field label="التكلفة للوحدة">
                <input type="number" className={inputCls} value={pCost} onChange={(e) => setPCost(e.target.value)} placeholder="اختياري" />
              </Field>
              <Field label="سعر البيع">
                <input type="number" className={inputCls} value={pPrice} onChange={(e) => setPPrice(e.target.value)} placeholder="0" />
              </Field>
              <Field label="العملة">
                <select className={inputCls} value={pCur} onChange={(e) => setPCur(e.target.value as CurCode)}>
                  {CUR_CODES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field label="إرشاد الجرعة">
                  <input className={inputCls} value={pDosage} onChange={(e) => setPDosage(e.target.value)} placeholder="مثال: 20 مل لكل رشاشة 20 لتر" />
                </Field>
              </div>
              <label className="mt-6 flex items-center gap-2 text-xs font-bold text-rose-700">
                <input type="checkbox" checked={pRestricted} onChange={(e) => setPRestricted(e.target.checked)} />
                مبيد مقيد / شديد السمية
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn variant="success" size="sm" onClick={handleAddProduct}>حفظ الصنف</Btn>
              <Btn variant="ghost" size="sm" onClick={() => setShowAddProduct(false)}>إلغاء</Btn>
            </div>
          </div>
        )}

        {/* Spray & Dilution Calculator */}
        {showCalc && (
          <div className="mb-5 space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-blue-900">حاسبة الجرعات والتخفيف وإرشاد الرش للمزارع</div>
              {calcProduct && (
                <div className="flex flex-wrap gap-2">
                  <Btn variant="outline" size="sm" onClick={handleCopyGuidance}>
                    <Copy className="h-3.5 w-3.5" /> نسخ الإرشاد
                  </Btn>
                  <a
                    href={buildWhatsAppUrl(
                      "",
                      buildSprayGuidanceText({
                        companyName,
                        product: calcProduct,
                        today,
                        areaLabel: `${calcArea || 0} ${calcAreaUnit}`,
                        tanksCount: sprayPlan.tanksCount,
                        dosePerTank: Number(calcDose) || 0,
                        doseUnit: calcDoseUnit,
                      }),
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> واتساب للمزارع
                  </a>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <Field label="الصنف الزراعي">
                <select className={inputCls} value={calcProduct?.id ?? ""} onChange={(e) => setCalcProductId(e.target.value)}>
                  {state.products.length === 0 && <option value="">لا توجد أصناف</option>}
                  {state.products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="المساحة">
                <input type="number" className={inputCls} value={calcArea} onChange={(e) => setCalcArea(e.target.value)} placeholder="مثال: 5" />
              </Field>
              <Field label="وحدة المساحة">
                <select className={inputCls} value={calcAreaUnit} onChange={(e) => setCalcAreaUnit(e.target.value as AreaUnit)}>
                  {AREA_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </Field>
              <Field label="حجم الرشاشة (لتر)">
                <input type="number" className={inputCls} value={calcTankSize} onChange={(e) => setCalcTankSize(e.target.value)} />
              </Field>
              <Field label="الجرعة لكل رشاشة">
                <input type="number" className={inputCls} value={calcDose} onChange={(e) => setCalcDose(e.target.value)} />
              </Field>
              <Field label="وحدة الجرعة">
                <select className={inputCls} value={calcDoseUnit} onChange={(e) => setCalcDoseUnit(e.target.value as "مل" | "جم")}>
                  <option value="مل">مل</option>
                  <option value="جم">جم</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-blue-200 bg-white p-3 text-xs sm:grid-cols-4">
              <div><span className="text-muted">المساحة بالمتر²:</span><div className="num font-extrabold">{sprayPlan.areaSqm} م²</div></div>
              <div><span className="text-muted">إجمالي الماء:</span><div className="num font-extrabold">{sprayPlan.totalWaterLiters} لتر</div></div>
              <div><span className="text-muted">عدد الرشاشات:</span><div className="num font-extrabold text-blue-700">{sprayPlan.tanksCount}</div></div>
              <div><span className="text-muted">الكمية المطلوبة:</span><div className="num font-extrabold text-emerald-700">{sprayPlan.totalProductQty} {calcDoseUnit}</div></div>
            </div>
          </div>
        )}

        {/* Products Table */}
        {state.products.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-slate-50/70 p-8 text-center">
            <Sprout className="mx-auto mb-2 h-8 w-8 text-emerald-500/70" />
            <div className="text-sm font-extrabold text-ink">لا توجد مبيدات أو أسمدة أو بذور مسجلة بعد</div>
            <p className="mt-1 text-xs text-muted">اضغط «إضافة صنف» للبدء بتسجيل المواد الفعالة وفترات الأمان وأرقام التشغيلات.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-3 py-2.5">الصنف الزراعي</th>
                  <th className="px-3 py-2.5">المادة الفعالة</th>
                  <th className="px-3 py-2.5">الآفة / المحصول</th>
                  <th className="px-3 py-2.5">فترة الأمان</th>
                  <th className="px-3 py-2.5">التشغيلة والانتهاء</th>
                  <th className="px-3 py-2.5">الرصيد</th>
                  <th className="px-3 py-2.5">السعر</th>
                  <th className="px-3 py-2.5">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {searchRes.matches.map((p) => {
                  const exp = getExpiryStatus(p.expiryDate, today);
                  return (
                    <tr key={p.id}>
                      <td className="px-3 py-3 font-bold text-ink">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{p.name}</span>
                          {p.restricted && (
                            <Badge tone="red">
                              <AlertTriangle className="inline h-3 w-3" /> مقيد
                            </Badge>
                          )}
                        </div>
                        <div className="text-[11px] font-normal text-muted">
                          {p.unitLabel}
                          {p.dosageNote ? ` · ${p.dosageNote}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs">{p.activeIngredient || "—"}</td>
                      <td className="px-3 py-3">
                        <Badge tone="blue">{p.pestType}</Badge>
                        <div className="text-[11px] text-muted">{p.cropType || "عام"}</div>
                      </td>
                      <td className="px-3 py-3">
                        {p.phiDays > 0 ? (
                          <Badge tone="amber">
                            <ShieldAlert className="inline h-3 w-3" /> {p.phiDays} يوم
                          </Badge>
                        ) : (
                          <Badge tone="green">بدون تحريم</Badge>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs">
                        <div className="font-mono">{p.batchNo || "—"}</div>
                        <div className={exp === "expired" ? "font-bold text-rose-700" : exp === "expiring" ? "font-bold text-amber-700" : "text-muted"}>
                          {p.expiryDate || "غير محدد"}
                          {exp === "expired" ? " (منتهي)" : exp === "expiring" ? " (قريب)" : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-bold">{p.qty === 0 ? <Badge tone="red">نفد</Badge> : p.qty}</td>
                      <td className="px-3 py-3 font-extrabold text-blue-700">
                        {p.unitPrice.toLocaleString("en-US")} {p.currency}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          {exp === "expired" && p.qty > 0 && (
                            <Btn variant="danger" size="sm" onClick={() => handleWriteOffExpired(p)}>
                              إتلاف
                            </Btn>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p.id)}
                            aria-label={`حذف ${p.name}`}
                            className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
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
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/75 p-3 text-xs">
            <div className="mb-1.5 font-extrabold text-emerald-800">بدائل متوفرة بنفس المادة الفعالة:</div>
            <div className="flex flex-wrap gap-2">
              {searchRes.alternatives.map((alt) => (
                <Badge key={alt.id} tone="green">
                  {alt.name} — متوفر {alt.qty} {alt.unitLabel}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Seasonal Farmer Debts */}
      <section className={`${CARD} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <CalendarClock className="h-4 w-4 text-blue-600" />
            الديون الموسمية للمزارعين (آجل حتى الحصاد — متعدد العملات)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "overdue", "dueSoon", "upcoming", "paid"] as const).map((k) => {
              const labels = {
                all: `الكل (${state.seasonalDebts.length})`,
                overdue: `متأخر (${debtTotalsByBucket.overdue})`,
                dueSoon: `خلال 30 يوم (${debtTotalsByBucket.dueSoon})`,
                upcoming: `مستقبلي (${debtTotalsByBucket.upcoming})`,
                paid: `مسدد (${debtTotalsByBucket.paid})`,
              };
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAgingFilter(k)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    agingFilter === k ? "bg-blue-600 text-white" : "bg-slate-100 text-ink hover:bg-slate-200"
                  }`}
                >
                  {labels[k]}
                </button>
              );
            })}
            <Btn variant="primary" size="sm" onClick={() => setShowAddDebt((v) => !v)}>
              <Plus className="h-3.5 w-3.5" /> تسجيل دين موسمي
            </Btn>
          </div>
        </div>

        {showAddDebt && (
          <div className="space-y-3 border-b border-line bg-blue-50/40 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="ربط بحساب عميل (1121)">
                <select className={inputCls} value={dPartyId} onChange={(e) => setDPartyId(e.target.value)}>
                  <option value="">بدون ربط مسبق</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="اسم المزارع *">
                <input className={inputCls} value={dFarmer} onChange={(e) => setDFarmer(e.target.value)} placeholder="الاسم الكامل" />
              </Field>
              <Field label="رقم الهاتف (واتساب)">
                <input className={inputCls} value={dPhone} onChange={(e) => setDPhone(e.target.value)} placeholder="77..." />
              </Field>
              <Field label="اسم الموسم *">
                <input className={inputCls} value={dSeason} onChange={(e) => setDSeason(e.target.value)} placeholder="مثال: موسم البطاطس الشتوي" />
              </Field>
              <Field label="المحصول">
                <input className={inputCls} value={dCrop} onChange={(e) => setDCrop(e.target.value)} placeholder="اختياري" />
              </Field>
              <Field label="موعد الحصاد / الاستحقاق">
                <input type="date" className={inputCls} value={dDue} onChange={(e) => setDDue(e.target.value)} />
              </Field>
              <Field label="إجمالي المشتريات *">
                <input type="number" className={inputCls} value={dTotal} onChange={(e) => setDTotal(e.target.value)} placeholder="0" />
              </Field>
              <Field label="المدفوع مقدماً / العملة">
                <div className="flex gap-2">
                  <input type="number" className={inputCls} value={dPaid} onChange={(e) => setDPaid(e.target.value)} placeholder="0" />
                  <select className="h-10 rounded-lg border border-line bg-surface px-2 text-xs font-bold" value={dCur} onChange={(e) => setDCur(e.target.value as CurCode)}>
                    {CUR_CODES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </Field>
            </div>
            <Field label="ملاحظات">
              <input className={inputCls} value={dNotes} onChange={(e) => setDNotes(e.target.value)} placeholder="تفاصيل البذور والمبيدات والشروط..." />
            </Field>
            <div className="flex gap-2">
              <Btn variant="success" size="sm" onClick={handleAddDebt}>حفظ الدين الموسمي</Btn>
              <Btn variant="ghost" size="sm" onClick={() => setShowAddDebt(false)}>إلغاء</Btn>
            </div>
          </div>
        )}

        {filteredDebts.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted">
            لا توجد ديون موسمية ضمن هذا الفلتر. اضغط «تسجيل دين موسمي» لإضافة حساب مزارع.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filteredDebts.map((d) => {
              const bal = computeSeasonalDebtBalance(d);
              const aging = classifySeasonalDebtAging(d, today);
              const resolvedPartyId =
                partyLinks[d.id] ?? d.partyId ?? findMatchingCustomerPartyId(parties, d.farmerName);
              const linkedCust = customers.find((c) => c.id === resolvedPartyId);
              const waMsg = `السلام عليكم ${d.farmerName}، تذكير ودي برصيدكم المتبقي لموسم (${d.seasonName}): ${bal.toLocaleString("en-US")} ${d.currency}${d.harvestDueDate ? `، موعد الحصاد المتوقع: ${d.harvestDueDate}` : ""}. مع تحيات ${companyName}.`;
              return (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-ink">{d.farmerName} — {d.seasonName}</span>
                      {aging === "overdue" && <Badge tone="red">متأخر</Badge>}
                      {aging === "dueSoon" && <Badge tone="amber">يستحق خلال 30 يوم</Badge>}
                      {linkedCust && <Badge tone="green">ذمة عميل 1121: {linkedCust.name}</Badge>}
                    </div>
                    <div className="text-muted">
                      {d.cropName ? `المحصول: ${d.cropName} · ` : ""}
                      {d.notes ? `${d.notes} · ` : ""}
                      موعد الحصاد/السداد: <strong>{d.harvestDueDate || "غير محدد"}</strong>
                    </div>
                    {customers.length > 0 && bal > 0 && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] font-bold text-sub">ربط بحساب العميل (1121):</span>
                        <select
                          value={resolvedPartyId}
                          onChange={(e) => setPartyLinks((p) => ({ ...p, [d.id]: e.target.value }))}
                          className="h-7 rounded-lg border border-line bg-surface px-2 text-[11px] font-bold"
                        >
                          <option value="">بدون ربط (إيراد مباشر)</option>
                          {customers.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="gray">المشتريات: {d.totalPurchases.toLocaleString("en-US")} {d.currency}</Badge>
                    <Badge tone={bal > 0 ? "red" : "green"}>
                      {bal > 0 ? `المتبقي: ${bal.toLocaleString("en-US")} ${d.currency}` : "مسدد بالكامل"}
                    </Badge>
                    {bal > 0 && (
                      <>
                        <input
                          type="number"
                          className="h-8 w-28 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                          value={payInputs[d.id] ?? String(bal)}
                          onChange={(e) => setPayInputs((p) => ({ ...p, [d.id]: e.target.value }))}
                          aria-label={`مبلغ سداد ${d.farmerName}`}
                        />
                        <Btn variant="success" size="sm" onClick={() => handlePaySeasonal(d.id)}>
                          سداد حصاد ({(Number(payInputs[d.id] ?? bal) || 0).toLocaleString("en-US")} {d.currency})
                        </Btn>
                        <Btn
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            const payAmt = Number(payInputs[d.id] ?? bal) || 0;
                            const entry = buildSeasonalDeferredReceiptEntry({
                              date: today,
                              dueDate: d.harvestDueDate || today,
                              farmerName: d.farmerName,
                              seasonName: d.seasonName,
                              amount: payAmt,
                              cur: d.currency as CurCode,
                              rate: 1,
                              partyId: resolvedPartyId || undefined,
                            });
                            if (!entry) {
                              toast("warn", "أدخل مبلغاً أكبر من صفر لإصدار سند قبض آجل.");
                              return;
                            }
                            const res = submitEntry(entry, "post");
                            if (!res.ok) {
                              toast("error", res.errors[0] || "تعذر ترحيل سند القبض الآجل.");
                              return;
                            }
                            toast(
                              "success",
                              `تم إصدار سند قبض آجل مجدول (${res.entry?.no ?? ""}) ${linkedCust ? `على ذمة ${linkedCust.name} (1121)` : ""}.`,
                            );
                          }}
                        >
                          سند قبض آجل
                        </Btn>
                        <a
                          href={buildWhatsAppUrl(d.phone ?? "", waMsg)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`تذكير واتساب ${d.farmerName}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteDebt(d.id)}
                      aria-label={`حذف دين ${d.farmerName}`}
                      className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
