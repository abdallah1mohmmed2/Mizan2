"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Bus, Car, CheckCircle2, Cog, FileSpreadsheet, Gauge,
  KeyRound, MapPin, PackageCheck, Plus, Search, ShieldCheck, Trash2, Truck,
  Undo2, Users, Wrench,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar } from "@/components/shared/SectorStockAndDocsBar";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { localISODate, round2 } from "@/lib/format";
import {
  JOB_STAGE_LABELS,
  PART_ORIGIN_LABELS,
  WAYBILL_STATUS_LABELS,
  buildJobCardEntryInput,
  buildTripSettlementEntryInput,
  computeBranchClearingSummary,
  computeConsignmentSale,
  computeInstallmentPlan,
  computeJobCardBilling,
  computeRentalSettlement,
  computeTripSettlement,
  computeVehicleLandedCost,
  loadAutoState,
  saveAutoState,
  searchAutoPartsWithAlternatives,
  type AutoOpsState,
  type JobCardStage,
  type PartOrigin,
  type WaybillStatus,
} from "@/lib/auto-ops";

type TabId = "parts" | "workshop" | "showroom" | "transport";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Car }> = {
  parts: { id: "parts", label: "قطع الغيار والتوافق والبدائل", icon: Cog },
  workshop: { id: "workshop", label: "كروت الصيانة ونسب الفنيين", icon: Wrench },
  showroom: { id: "showroom", label: "المعارض والأقساط والتأجير", icon: Car },
  transport: { id: "transport", label: "بوالص الشحن وتصفية الرحلات", icon: Truck },
};

const JOB_STAGES: JobCardStage[] = ["inspecting", "waiting_parts", "repairing", "ready"];
const WB_STAGES: WaybillStatus[] = ["in_office", "in_transit", "arrived_branch", "delivered"];

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function AutoOpsManager() {
  const { activeCompanyId, businessProfile, company, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<AutoOpsState>(() => loadAutoState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadAutoState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: AutoOpsState) => {
    setState(next);
    saveAutoState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.autoPartsFitment || businessProfile.id === "auto_parts") ids.push("parts");
    if (f.autoJobCards || businessProfile.id === "auto_workshop") ids.push("workshop");
    if (f.carFleetRental || businessProfile.id === "car_showroom") ids.push("showroom");
    if (f.transportWaybills || businessProfile.id === "transport_shipping") ids.push("transport");
    if (ids.length === 0) ids.push("parts", "workshop", "showroom", "transport");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "parts");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "parts");

  // ---------- 1. AUTO PARTS ----------
  const [partQuery, setPartQuery] = useState("");
  const [partYear, setPartYear] = useState("");
  const searchRes = useMemo(
    () => searchAutoPartsWithAlternatives(state.parts, partQuery, Number(partYear) || undefined),
    [state.parts, partQuery, partYear],
  );
  const [npName, setNpName] = useState("");
  const [npOem, setNpOem] = useState("");
  const [npOrigin, setNpOrigin] = useState<PartOrigin>("japanese");
  const [npMake, setNpMake] = useState("تويوتا");
  const [npModel, setNpModel] = useState("هايلكس");
  const [npBin, setNpBin] = useState("ممر 3 - رف A");
  const [npPrice, setNpPrice] = useState("18000");
  const [npQty, setNpQty] = useState("5");

  const [retMech, setRetMech] = useState("");
  const [retOem, setRetOem] = useState("04465-0K240-JP");
  const [retPart, setRetPart] = useState("فحمات فرامل أمامية");
  const [retCond, setRetCond] = useState<"intact" | "opened" | "defective">("intact");
  const [retAmt, setRetAmt] = useState("26500");

  // ---------- 2. AUTO WORKSHOP ----------
  const [jcPlate, setJcPlate] = useState("");
  const [jcVeh, setJcVeh] = useState("");
  const [jcVin, setJcVin] = useState("");
  const [jcOdo, setJcOdo] = useState("95000");
  const [jcCust, setJcCust] = useState("");
  const [jcTech, setJcTech] = useState("");
  const [jcComplaint, setJcComplaint] = useState("");
  const [jcParts, setJcParts] = useState("35000");
  const [jcLabor, setJcLabor] = useState("20000");
  const [jcPct, setJcPct] = useState("35");
  const [jcServiceItems, setJcServiceItems] = useState("زيت 5W30 + فلتر");
  const jcPreview = useMemo(
    () => computeJobCardBilling({ partsAmount: Number(jcParts) || 0, laborAmount: Number(jcLabor) || 0, techCommissionPct: Number(jcPct) || 0 }),
    [jcParts, jcLabor, jcPct],
  );

  // ---------- 3. CAR SHOWROOM & RENTAL ----------
  const [salePrice, setSalePrice] = useState("12500");
  const [commPct, setCommPct] = useState("3");
  const consRes = useMemo(() => computeConsignmentSale(Number(salePrice) || 0, Number(commPct) || 0), [salePrice, commPct]);

  const [instTotal, setInstTotal] = useState("60000");
  const [instDown, setInstDown] = useState("15000");
  const [instMonths, setInstMonths] = useState("24");
  const instRes = useMemo(
    () => computeInstallmentPlan({ totalPrice: Number(instTotal) || 0, downPayment: Number(instDown) || 0, months: Number(instMonths) || 1 }),
    [instTotal, instDown, instMonths],
  );

  const [rcVeh, setRcVeh] = useState("تويوتا كورولا 2022");
  const [rcRenter, setRcRenter] = useState("");
  const [rcDays, setRcDays] = useState("3");
  const [rcRate, setRcRate] = useState("22000");
  const [rcOdoOut, setRcOdoOut] = useState("31200");
  const [rcDeposit, setRcDeposit] = useState("80000");

  // ---------- 4. TRANSPORT & SHIPPING ----------
  const [wbFrom, setWbFrom] = useState("صنعاء");
  const [wbTo, setWbTo] = useState("عدن");
  const [wbSender, setWbSender] = useState("");
  const [wbReceiver, setWbReceiver] = useState("");
  const [wbDesc, setWbDesc] = useState("");
  const [wbWeight, setWbWeight] = useState("10");
  const [wbAmt, setWbAmt] = useState("8500");
  const [wbPay, setWbPay] = useState<"prepaid" | "cod">("prepaid");

  const branchClearing = useMemo(() => computeBranchClearingSummary(state.waybills), [state.waybills]);

  const [tpRoute, setTpRoute] = useState("صنعاء ← تعز");
  const [tpBus, setTpBus] = useState("باص 212");
  const [tpDriver, setTpDriver] = useState("");
  const [tpSeats, setTpSeats] = useState("30");
  const [tpTickets, setTpTickets] = useState("480000");
  const [tpCargo, setTpCargo] = useState("90000");
  const [tpDiesel, setTpDiesel] = useState("145000");
  const [tpTolls, setTpTolls] = useState("25000");
  const [tpMaint, setTpMaint] = useState("0");
  const [tpPay, setTpPay] = useState("65000");

  const tpPreview = useMemo(
    () =>
      computeTripSettlement({
        ticketRevenue: Number(tpTickets) || 0,
        cargoRevenue: Number(tpCargo) || 0,
        dieselCost: Number(tpDiesel) || 0,
        tollsAndTips: Number(tpTolls) || 0,
        roadMaintenance: Number(tpMaint) || 0,
        driverAssistantPay: Number(tpPay) || 0,
      }),
    [tpTickets, tpCargo, tpDiesel, tpTolls, tpMaint, tpPay],
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-500/20">
            <Car className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">
              قطاع السيارات والنقل — {businessProfile.name}
            </h1>
            <p className="text-xs text-slate-500">
              أرقام القطع والتوافق والبدائل، كروت الصيانة ونسب الفنيين، المعارض والأقساط والتأجير، وبوالص الشحن وتصفية الرحلات
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/quotes" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
            <FileSpreadsheet className="h-3.5 w-3.5" /> عروض الأسعار
          </Link>
          <Link href="/parties" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
            <Users className="h-3.5 w-3.5" /> العملاء والموردون
          </Link>
          <Link href="/returns" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
            <Undo2 className="h-3.5 w-3.5" /> المرتجعات
          </Link>
        </div>
      </div>

      {/* Pill Tabs */}
      {visibleTabs.length > 1 && (
        <div className="pill-tabs flex flex-wrap gap-2">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== TAB 1: AUTO PARTS ==================== */}
      {currentTab === "parts" && (
        <div className="space-y-5">
          <div className="surface-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Search className="h-4 w-4 text-sky-600" /> البحث برقم القطعة (OEM) أو الموديل ومحرك البدائل
              </h2>
              <Badge tone="blue">{searchRes.matches.length} نتيجة</Badge>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="relative sm:col-span-3">
                <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  className={`${inputCls} pr-9`}
                  value={partQuery}
                  onChange={(e) => setPartQuery(e.target.value)}
                  placeholder="ابحث برقم OEM أو اسم السيارة (هايلكس، لاندكروزر...) أو المحرك..."
                />
              </div>
              <input type="number" className={inputCls} value={partYear} onChange={(e) => setPartYear(e.target.value)} placeholder="سنة الصنع (2020)" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="py-2">القطعة / OEM</th>
                    <th className="py-2">المنشأ</th>
                    <th className="py-2">التوافقية</th>
                    <th className="py-2">الموقع</th>
                    <th className="py-2">الكمية / الضمان</th>
                    <th className="py-2">السعر</th>
                  </tr>
                </thead>
                <tbody>
                  {searchRes.matches.map((p) => (
                    <tr key={p.id} className="border-b border-slate-50">
                      <td className="py-2.5">
                        <strong className="text-slate-900">{p.name}</strong>
                        <div className="font-mono text-[10px] text-slate-500">{p.oemNumber} • {p.altNumber}</div>
                      </td>
                      <td className="py-2.5">
                        <Badge tone={p.origin === "oem_agency" ? "navy" : p.origin === "japanese" ? "green" : p.origin === "korean" ? "blue" : "amber"}>
                          {PART_ORIGIN_LABELS[p.origin]}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-slate-700">{p.fitmentMake} {p.fitmentModel} ({p.yearFrom}–{p.yearTo})</td>
                      <td className="py-2.5 text-slate-600"><span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {p.binLocation}</span></td>
                      <td className="py-2.5">
                        <Badge tone={p.qty > 0 ? "green" : "red"}>{p.qty > 0 ? `متوفر ${p.qty}` : "نفد"}</Badge>
                        {p.warrantyMonths > 0 && <span className="mr-1.5 text-[10px] text-slate-500">ضمان {p.warrantyMonths}ش</span>}
                      </td>
                      <td className="py-2.5 font-extrabold text-sky-700">{money(p.unitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {searchRes.alternatives.length > 0 && (
              <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-3 text-xs">
                <div className="mb-1 flex items-center gap-1.5 font-extrabold text-amber-800">
                  <AlertTriangle className="h-4 w-4" /> بدائل متوافقة مقترحة تلقائياً:
                </div>
                {searchRes.alternatives.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-0.5 text-amber-900">
                    <span>{a.name} ({PART_ORIGIN_LABELS[a.origin]}) — {a.binLocation}</span>
                    <strong>{money(a.unitPrice)} ({a.qty} متاح)</strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="surface-card space-y-3 p-5">
              <h3 className="text-sm font-extrabold text-slate-900">إضافة قطعة غيار بتوافقية وموقع رف</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="اسم القطعة"><input className={inputCls} value={npName} onChange={(e) => setNpName(e.target.value)} /></Field>
                <Field label="رقم OEM"><input className={inputCls} value={npOem} onChange={(e) => setNpOem(e.target.value)} /></Field>
                <Field label="المنشأ">
                  <select className={inputCls} value={npOrigin} onChange={(e) => setNpOrigin(e.target.value as PartOrigin)}>
                    {Object.entries(PART_ORIGIN_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                </Field>
                <Field label="الشركة"><input className={inputCls} value={npMake} onChange={(e) => setNpMake(e.target.value)} /></Field>
                <Field label="الموديل"><input className={inputCls} value={npModel} onChange={(e) => setNpModel(e.target.value)} /></Field>
                <Field label="موقع الرف/الدرج"><input className={inputCls} value={npBin} onChange={(e) => setNpBin(e.target.value)} /></Field>
                <Field label="السعر"><input type="number" className={inputCls} value={npPrice} onChange={(e) => setNpPrice(e.target.value)} /></Field>
                <Field label="الكمية"><input type="number" className={inputCls} value={npQty} onChange={(e) => setNpQty(e.target.value)} /></Field>
              </div>
              <Btn
                variant="primary"
                onClick={() => {
                  if (!npName.trim() || !npOem.trim()) { toast("warn", "أدخل اسم القطعة ورقم OEM."); return; }
                  persist({
                    ...state,
                    parts: [
                      {
                        id: makeId("AP"), name: npName.trim(), oemNumber: npOem.trim(), altNumber: "—",
                        origin: npOrigin, fitmentMake: npMake.trim(), fitmentModel: npModel.trim(),
                        yearFrom: 2016, yearTo: 2026, engine: "متعدد", binLocation: npBin.trim() || "—",
                        qty: Number(npQty) || 0, unitPrice: Number(npPrice) || 0, warrantyMonths: npOrigin === "oem_agency" ? 6 : 3,
                      },
                      ...state.parts,
                    ],
                  });
                  setNpName("");
                  setNpOem("");
                  toast("success", "تمت إضافة قطعة الغيار.");
                }}
              >
                <Plus className="h-4 w-4" /> حفظ القطعة
              </Btn>
            </div>

            <div className="surface-card space-y-3 p-5">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Undo2 className="h-4 w-4 text-amber-600" /> مرتجعات الميكانيكيين وحالة القطعة
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <Field label="الميكانيكي / العميل"><input className={inputCls} value={retMech} onChange={(e) => setRetMech(e.target.value)} /></Field>
                <Field label="رقم القطعة"><input className={inputCls} value={retOem} onChange={(e) => setRetOem(e.target.value)} /></Field>
                <Field label="القطعة"><input className={inputCls} value={retPart} onChange={(e) => setRetPart(e.target.value)} /></Field>
                <Field label="الحالة">
                  <select className={inputCls} value={retCond} onChange={(e) => setRetCond(e.target.value as "intact" | "opened" | "defective")}>
                    <option value="intact">سليمة بالكرتون</option>
                    <option value="opened">مفتوحة / مجربة</option>
                    <option value="defective">معيبة (ضمان)</option>
                  </select>
                </Field>
                <Field label="مبلغ الإرجاع"><input type="number" className={inputCls} value={retAmt} onChange={(e) => setRetAmt(e.target.value)} /></Field>
              </div>
              <Btn
                variant="secondary"
                onClick={() => {
                  if (!retMech.trim()) { toast("warn", "أدخل اسم الميكانيكي أو العميل."); return; }
                  persist({
                    ...state,
                    partReturns: [
                      { id: makeId("PR"), date: today, mechanicOrCustomer: retMech.trim(), oemNumber: retOem.trim(), partName: retPart.trim(), condition: retCond, qty: 1, refundAmount: Number(retAmt) || 0 },
                      ...state.partReturns,
                    ],
                  });
                  setRetMech("");
                  toast("success", "تم تسجيل مرتجع القطعة.");
                }}
              >
                تسجيل مرتجع
              </Btn>
              {state.partReturns.length > 0 && (
                <div className="max-h-36 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {state.partReturns.map((r) => (
                    <div key={r.id} className="flex items-center justify-between border-b border-slate-50 py-1.5">
                      <span><strong>{r.mechanicOrCustomer}</strong> — {r.partName}</span>
                      <strong className="text-amber-700">{money(r.refundAmount)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: AUTO WORKSHOP ==================== */}
      {currentTab === "workshop" && (
        <div className="space-y-5">
          <div className="surface-card space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Wrench className="h-4 w-4 text-sky-600" /> فتح كرت صيانة وفصل القطع عن أجور اليد
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <Field label="رقم اللوحة"><input className={inputCls} value={jcPlate} onChange={(e) => setJcPlate(e.target.value)} placeholder="1-54820" /></Field>
              <Field label="نوع السيارة والموديل"><input className={inputCls} value={jcVeh} onChange={(e) => setJcVeh(e.target.value)} /></Field>
              <Field label="رقم الشاصي (VIN)"><input className={inputCls} value={jcVin} onChange={(e) => setJcVin(e.target.value)} /></Field>
              <Field label="قراءة العداد (كم)"><input type="number" className={inputCls} value={jcOdo} onChange={(e) => setJcOdo(e.target.value)} /></Field>
              <Field label="اسم العميل"><input className={inputCls} value={jcCust} onChange={(e) => setJcCust(e.target.value)} /></Field>
              <Field label="الفني / الميكانيكي"><input className={inputCls} value={jcTech} onChange={(e) => setJcTech(e.target.value)} /></Field>
              <Field label="قيمة قطع الغيار"><input type="number" className={inputCls} value={jcParts} onChange={(e) => setJcParts(e.target.value)} /></Field>
              <Field label="أجور اليد (المصنعية)"><input type="number" className={inputCls} value={jcLabor} onChange={(e) => setJcLabor(e.target.value)} /></Field>
              <Field label="نسبة الفني من المصنعية %"><input type="number" className={inputCls} value={jcPct} onChange={(e) => setJcPct(e.target.value)} /></Field>
              <Field label="بنود الصيانة/الزيوت"><input className={inputCls} value={jcServiceItems} onChange={(e) => setJcServiceItems(e.target.value)} /></Field>
              <Field label="وصف العطل / الشكوى"><input className={inputCls} value={jcComplaint} onChange={(e) => setJcComplaint(e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-sky-100 bg-sky-50/70 p-3 text-center text-xs sm:grid-cols-4">
              <div><span className="block text-[10px] text-slate-500">القطع</span><strong>{money(jcPreview.partsAmount)}</strong></div>
              <div><span className="block text-[10px] text-slate-500">أجور اليد</span><strong>{money(jcPreview.laborAmount)}</strong></div>
              <div><span className="block text-[10px] text-slate-500">الإجمالي</span><strong className="text-sky-700">{money(jcPreview.totalAmount)}</strong></div>
              <div><span className="block text-[10px] text-slate-500">عمولة الفني</span><strong className="text-emerald-700">{money(jcPreview.techCommission)}</strong></div>
            </div>
            <Btn
              variant="primary"
              onClick={() => {
                if (!jcPlate.trim() || !jcVeh.trim()) { toast("warn", "أدخل رقم اللوحة ونوع السيارة."); return; }
                const card = {
                  id: makeId("JC"), date: today, plateNo: jcPlate.trim(), vehicleLabel: jcVeh.trim(),
                  vin: jcVin.trim() || "—", odometerKm: Number(jcOdo) || 0, customerName: jcCust.trim() || "عميل نقدي",
                  complaint: jcComplaint.trim() || "فحص وصيانة", technicianName: jcTech.trim() || "فني الورشة",
                  partsAmount: jcPreview.partsAmount, laborAmount: jcPreview.laborAmount, techCommissionPct: Number(jcPct) || 0,
                  stage: "inspecting" as JobCardStage, nextServiceKm: (Number(jcOdo) || 0) + 5000, serviceItems: jcServiceItems.trim(),
                };
                persist({ ...state, jobCards: [card, ...state.jobCards] });
                const entry = buildJobCardEntryInput({
                  date: today,
                  desc: `كرت صيانة ${card.plateNo} (${card.vehicleLabel})`,
                  totalAmount: jcPreview.totalAmount,
                  paymentMode: "cash",
                  cur: company.baseCurrency,
                });
                const res = submitEntry(entry, "post");
                setJcPlate("");
                setJcVeh("");
                if (res.ok) toast("success", `تم فتح الكرت وترحيل القيد #${res.entry?.no ?? ""}`);
                else toast("success", "تم فتح كرت الصيانة.");
              }}
            >
              <Plus className="h-4 w-4" /> فتح كرت الصيانة وترحيل الفاتورة
            </Btn>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {state.jobCards.map((jc) => {
              const bill = computeJobCardBilling(jc);
              const next = JOB_STAGES[(JOB_STAGES.indexOf(jc.stage) + 1) % JOB_STAGES.length];
              return (
                <div key={jc.id} className="surface-card space-y-2.5 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sm text-slate-900">{jc.vehicleLabel} — لوحة {jc.plateNo}</strong>
                    <button
                      type="button"
                      onClick={() => persist({ ...state, jobCards: state.jobCards.map((x) => x.id === jc.id ? { ...x, stage: next } : x) })}
                    >
                      <Badge tone={jc.stage === "ready" ? "green" : jc.stage === "waiting_parts" ? "amber" : "blue"}>
                        {JOB_STAGE_LABELS[jc.stage]} ↻
                      </Badge>
                    </button>
                  </div>
                  <div className="text-slate-600">
                    <Gauge className="ml-1 inline h-3.5 w-3.5" /> العداد: {jc.odometerKm} كم • التذكير القادم: {jc.nextServiceKm ?? jc.odometerKm + 5000} كم • الفني: {jc.technicianName}
                  </div>
                  <div className="text-[11px] text-slate-500">{jc.serviceItems || jc.complaint}</div>
                  <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2 text-center">
                    <div><span className="block text-[10px] text-slate-500">قطع + مصنعية</span><strong>{money(bill.totalAmount)}</strong></div>
                    <div><span className="block text-[10px] text-slate-500">عمولة الفني</span><strong className="text-emerald-700">{money(bill.techCommission)}</strong></div>
                    <div><span className="block text-[10px] text-slate-500">العميل</span><strong className="text-slate-700">{jc.customerName}</strong></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: CAR SHOWROOM & RENTAL ==================== */}
      {currentTab === "showroom" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {state.vehicles.map((v) => {
              const landed = computeVehicleLandedCost(v);
              return (
                <div key={v.id} className="surface-card space-y-2.5 p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">{v.makeModel}</h3>
                      <div className="font-mono text-[10px] text-slate-500">VIN: {v.vin} • لوحة: {v.plateNo}</div>
                    </div>
                    <Badge tone={v.ownership === "consignment" ? "amber" : "navy"}>
                      {v.ownership === "consignment" ? `وساطة (${v.ownerName})` : "ملك المعرض"}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/80 p-2.5 text-center">
                    <div><span className="block text-[10px] text-slate-500">التكلفة الفعلية</span><strong>{landed > 0 ? `$${landed}` : "—"}</strong></div>
                    <div><span className="block text-[10px] text-slate-500">سعر العرض</span><strong className="text-sky-700">${v.askingPrice}</strong></div>
                    <div><span className="block text-[10px] text-slate-500">الجمارك</span><strong>{v.customsStatus === "cleared" ? "مجمّركة" : v.customsStatus === "local" ? "محلية" : "قيد التخليص"}</strong></div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Brokerage & Installment Calculator */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> البيع بالعمولة (الدلالة) وجدول الأقساط
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <Field label="سعر بيع السيارة بالعمولة ($)"><input type="number" className={inputCls} value={salePrice} onChange={(e) => setSalePrice(e.target.value)} /></Field>
                <Field label="نسبة عمولة المعرض (%)"><input type="number" className={inputCls} value={commPct} onChange={(e) => setCommPct(e.target.value)} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-emerald-50/70 p-3 text-center text-xs">
                <div><span className="block text-[10px] text-slate-500">عمولة المعرض</span><strong className="text-emerald-700">${consRes.brokerageFee}</strong></div>
                <div><span className="block text-[10px] text-slate-500">صافي المالك</span><strong>${consRes.ownerPayout}</strong></div>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <h3 className="mb-2 text-xs font-extrabold text-slate-800">حاسبة الأقساط الشهرية والكمبيالات</h3>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="الإجمالي"><input type="number" className={inputCls} value={instTotal} onChange={(e) => setInstTotal(e.target.value)} /></Field>
                  <Field label="المقدمة"><input type="number" className={inputCls} value={instDown} onChange={(e) => setInstDown(e.target.value)} /></Field>
                  <Field label="الأشهر"><input type="number" className={inputCls} value={instMonths} onChange={(e) => setInstMonths(e.target.value)} /></Field>
                </div>
                <div className="mt-2 rounded-xl bg-sky-50/70 p-2.5 text-center text-xs">
                  المتبقي: <strong>${instRes.financedAmount}</strong> — القسط الشهري: <strong className="text-sky-700">${instRes.monthlyInstallment}</strong>
                </div>
              </div>
            </div>

            {/* Rental Contracts */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <KeyRound className="h-4 w-4 text-amber-600" /> عقود التأجير وحساب الكيلومترات الزائدة والتأمين
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="السيارة"><input className={inputCls} value={rcVeh} onChange={(e) => setRcVeh(e.target.value)} /></Field>
                <Field label="المستأجر"><input className={inputCls} value={rcRenter} onChange={(e) => setRcRenter(e.target.value)} /></Field>
                <Field label="عدد الأيام"><input type="number" className={inputCls} value={rcDays} onChange={(e) => setRcDays(e.target.value)} /></Field>
                <Field label="الإيجار اليومي"><input type="number" className={inputCls} value={rcRate} onChange={(e) => setRcRate(e.target.value)} /></Field>
                <Field label="عداد الخروج"><input type="number" className={inputCls} value={rcOdoOut} onChange={(e) => setRcOdoOut(e.target.value)} /></Field>
                <Field label="التأمين المسترد"><input type="number" className={inputCls} value={rcDeposit} onChange={(e) => setRcDeposit(e.target.value)} /></Field>
              </div>
              <Btn
                variant="primary"
                onClick={() => {
                  if (!rcRenter.trim()) { toast("warn", "أدخل اسم المستأجر."); return; }
                  persist({
                    ...state,
                    rentals: [
                      {
                        id: makeId("RC"), dateOut: today, dueDate: today, vehicleLabel: rcVeh.trim(),
                        plateNo: "جديد", renterName: rcRenter.trim(), period: "daily",
                        ratePerPeriod: Number(rcRate) || 0, periodsCount: Number(rcDays) || 1,
                        odometerOut: Number(rcOdoOut) || 0, odometerIn: Number(rcOdoOut) || 0,
                        allowedKm: (Number(rcDays) || 1) * 150, excessKmRate: 150, fuelLevel: "Full",
                        depositAmount: Number(rcDeposit) || 0, returned: false,
                      },
                      ...state.rentals,
                    ],
                  });
                  setRcRenter("");
                  toast("success", "تم فتح عقد الإيجار بنجاح.");
                }}
              >
                فتح عقد إيجار
              </Btn>
              <div className="space-y-2 border-t border-slate-100 pt-2 text-xs">
                {state.rentals.map((r) => {
                  const s = computeRentalSettlement(r);
                  return (
                    <div key={r.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong>{r.vehicleLabel} — {r.renterName}</strong>
                        <Badge tone={r.returned ? "green" : "amber"}>{r.returned ? "مرتجعة" : `موعد: ${r.dueDate}`}</Badge>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-600">
                        إيجار: {money(s.baseRental)} • زائد: {s.excessKm} كم ({money(s.excessCharge)}) • مسترد من التأمين: <strong>{money(s.refundFromDeposit)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: TRANSPORT & SHIPPING ==================== */}
      {currentTab === "transport" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Parcel Waybills */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <PackageCheck className="h-4 w-4 text-sky-600" /> بوالص الشحن ومقاصة الفروع
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="من فرع"><input className={inputCls} value={wbFrom} onChange={(e) => setWbFrom(e.target.value)} /></Field>
                <Field label="إلى فرع"><input className={inputCls} value={wbTo} onChange={(e) => setWbTo(e.target.value)} /></Field>
                <Field label="الدفع">
                  <select className={inputCls} value={wbPay} onChange={(e) => setWbPay(e.target.value as "prepaid" | "cod")}>
                    <option value="prepaid">مدفوع مقدماً</option>
                    <option value="cod">عند الاستلام (COD)</option>
                  </select>
                </Field>
                <Field label="المُرسل"><input className={inputCls} value={wbSender} onChange={(e) => setWbSender(e.target.value)} /></Field>
                <Field label="المُستلم"><input className={inputCls} value={wbReceiver} onChange={(e) => setWbReceiver(e.target.value)} /></Field>
                <Field label="أجرة الشحن"><input type="number" className={inputCls} value={wbAmt} onChange={(e) => setWbAmt(e.target.value)} /></Field>
                <Field label="وصف الطرد"><input className={inputCls} value={wbDesc} onChange={(e) => setWbDesc(e.target.value)} /></Field>
                <Field label="الوزن (كجم)"><input type="number" className={inputCls} value={wbWeight} onChange={(e) => setWbWeight(e.target.value)} /></Field>
                <div className="flex items-end">
                  <Btn
                    variant="primary"
                    className="w-full justify-center"
                    onClick={() => {
                      if (!wbSender.trim() || !wbReceiver.trim()) { toast("warn", "أدخل المرسل والمستلم."); return; }
                      const no = `WB-${9050 + state.waybills.length}`;
                      persist({
                        ...state,
                        waybills: [
                          {
                            id: makeId("WB"), waybillNo: no, date: today,
                            senderName: wbSender.trim(), receiverName: wbReceiver.trim(),
                            fromBranch: wbFrom.trim() || "صنعاء", toBranch: wbTo.trim() || "عدن",
                            parcelDesc: wbDesc.trim() || "طرد", weightKg: Number(wbWeight) || 1,
                            amount: Number(wbAmt) || 0, payMode: wbPay, status: "in_office",
                          },
                          ...state.waybills,
                        ],
                      });
                      setWbSender("");
                      setWbReceiver("");
                      toast("success", `تم إصدار بوليصة ${no}`);
                    }}
                  >
                    إصدار بوليصة
                  </Btn>
                </div>
              </div>
              <div className="space-y-2 border-t border-slate-100 pt-2 text-xs">
                {state.waybills.map((w) => {
                  const nextSt = WB_STAGES[(WB_STAGES.indexOf(w.status) + 1) % WB_STAGES.length];
                  return (
                    <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                      <div>
                        <strong>{w.waybillNo}</strong> ({w.fromBranch} ← {w.toBranch}) — {w.receiverName}
                        <div className="text-[10px] text-slate-500">{w.parcelDesc} • {w.payMode === "prepaid" ? "مدفوع مقدماً" : "عند الاستلام"}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="text-sky-700">{money(w.amount)}</strong>
                        <button
                          type="button"
                          onClick={() => persist({ ...state, waybills: state.waybills.map((x) => x.id === w.id ? { ...x, status: nextSt } : x) })}
                        >
                          <Badge tone={w.status === "delivered" ? "green" : w.status === "in_transit" ? "amber" : "blue"}>
                            {WAYBILL_STATUS_LABELS[w.status]} ↻
                          </Badge>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs">
                <strong className="block text-indigo-900">ملخص مقاصة الفروع:</strong>
                {branchClearing.map((c, idx) => (
                  <div key={idx} className="flex items-center justify-between py-0.5 text-indigo-800">
                    <span>{c.fromBranch} ← {c.toBranch}</span>
                    <span>مقدم: {money(c.prepaidTotal)} | عند الاستلام: {money(c.codTotal)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Bus Trip Settlement */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Bus className="h-4 w-4 text-emerald-600" /> رحلات الباصات والمنفست وتصفية الرحلة
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="خط السير"><input className={inputCls} value={tpRoute} onChange={(e) => setTpRoute(e.target.value)} /></Field>
                <Field label="الباص / الشاحنة"><input className={inputCls} value={tpBus} onChange={(e) => setTpBus(e.target.value)} /></Field>
                <Field label="السائق"><input className={inputCls} value={tpDriver} onChange={(e) => setTpDriver(e.target.value)} /></Field>
                <Field label="المقاعد المحجوزة"><input type="number" className={inputCls} value={tpSeats} onChange={(e) => setTpSeats(e.target.value)} /></Field>
                <Field label="إيراد التذاكر"><input type="number" className={inputCls} value={tpTickets} onChange={(e) => setTpTickets(e.target.value)} /></Field>
                <Field label="إيراد الشحن"><input type="number" className={inputCls} value={tpCargo} onChange={(e) => setTpCargo(e.target.value)} /></Field>
                <Field label="ديزل"><input type="number" className={inputCls} value={tpDiesel} onChange={(e) => setTpDiesel(e.target.value)} /></Field>
                <Field label="نقاط وإكراميات"><input type="number" className={inputCls} value={tpTolls} onChange={(e) => setTpTolls(e.target.value)} /></Field>
                <Field label="أجرة سائق ومعاون"><input type="number" className={inputCls} value={tpPay} onChange={(e) => setTpPay(e.target.value)} /></Field>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3 text-center text-xs">
                <div><span className="block text-[10px] text-slate-500">إجمالي الإيراد</span><strong>{money(tpPreview.totalRevenue)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">المصاريف</span><strong className="text-amber-700">{money(tpPreview.totalExpenses)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">صافي ربح الرحلة</span><strong className={tpPreview.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(tpPreview.netProfit)}</strong></div>
              </div>
              <Btn
                variant="primary"
                onClick={() => {
                  const rec = {
                    id: makeId("TP"), date: today, route: tpRoute.trim(), busOrTruck: tpBus.trim(),
                    driverName: tpDriver.trim() || "السائق", seatsTotal: 45, seatsBooked: Number(tpSeats) || 0,
                    ticketRevenue: Number(tpTickets) || 0, cargoRevenue: Number(tpCargo) || 0,
                    dieselCost: Number(tpDiesel) || 0, tollsAndTips: Number(tpTolls) || 0,
                    roadMaintenance: Number(tpMaint) || 0, driverAssistantPay: Number(tpPay) || 0,
                  };
                  persist({ ...state, trips: [rec, ...state.trips] });
                  const entry = buildTripSettlementEntryInput({
                    date: today,
                    desc: `تصفية رحلة ${rec.route} (${rec.busOrTruck})`,
                    totalRevenue: tpPreview.totalRevenue,
                    totalExpenses: tpPreview.totalExpenses,
                    cur: company.baseCurrency,
                  });
                  const res = submitEntry(entry, "post");
                  if (res.ok) toast("success", `تم ترحيل تصفية الرحلة #${res.entry?.no ?? ""}`);
                  else toast("success", "تم حفظ تصفية الرحلة.");
                }}
              >
                <CheckCircle2 className="h-4 w-4" /> تصفية وترحيل الرحلة
              </Btn>
              <div className="space-y-2 border-t border-slate-100 pt-2 text-xs">
                {state.trips.map((t) => {
                  const s = computeTripSettlement(t);
                  return (
                    <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-50 py-1.5">
                      <span><strong>{t.route}</strong> — {t.busOrTruck} ({t.seatsBooked}/{t.seatsTotal})</span>
                      <div className="flex items-center gap-2">
                        <strong className={s.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(s.netProfit)}</strong>
                        <button
                          type="button"
                          aria-label="حذف"
                          onClick={() => persist({ ...state, trips: state.trips.filter((x) => x.id !== t.id) })}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <SectorStockAndDocsBar sector="auto" title="أرشيف كروت الصيانة وعقود السيارات وبوالص الشحن" />
    </div>
  );
}
