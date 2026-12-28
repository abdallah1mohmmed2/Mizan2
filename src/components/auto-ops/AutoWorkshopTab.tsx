"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  Users,
  Wrench,
  XCircle,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import { round2 } from "@/lib/format";
import {
  JOB_STAGE_LABELS,
  buildJobCardEntryInput,
  buildTechCommissionPayoutEntryInput,
  computeJobCardBilling,
  computeJobCardTotalsFromLines,
  computeTechCommissionSummary,
  nextJobStage,
  type AutoJobCardRecord,
  type JobCardLineItem,
  type JobCardLineKind,
  type JobCardStage,
  type SettlementMethod,
} from "@/lib/auto-ops";
import { PAYMENT_METHOD_LABELS, SummaryTile, makeId, type AutoTabCommonProps } from "./shared";

const LINE_KIND_LABELS: Record<JobCardLineKind, string> = {
  part: "قطعة غيار",
  labor: "أجرة يد / مصنعية",
  oil_consumable: "زيت / مستهلك",
  external: "عمل خارجي (Sublet)",
};

export function AutoWorkshopTab({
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
  const printSettings = useMemo(() => loadPrintSettings(), []);

  const [searchQ, setSearchQ] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | JobCardStage>("all");

  // New Job Card form (NO premature ledger posting!)
  const [jcPlate, setJcPlate] = useState("");
  const [jcVeh, setJcVeh] = useState("");
  const [jcVin, setJcVin] = useState("");
  const [jcOdo, setJcOdo] = useState("");
  const [jcCust, setJcCust] = useState("");
  const [jcPhone, setJcPhone] = useState("");
  const [jcTech, setJcTech] = useState("");
  const [jcBay, setJcBay] = useState("");
  const [jcFuel, setJcFuel] = useState("1/2");
  const [jcBodyNotes, setJcBodyNotes] = useState("");
  const [jcBelongings, setJcBelongings] = useState("");
  const [jcComplaint, setJcComplaint] = useState("");
  const [jcPct, setJcPct] = useState("30");
  const [jcEstimate, setJcEstimate] = useState("");

  // Active modals
  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const [lineKind, setLineKind] = useState<JobCardLineKind>("part");
  const [lineDesc, setLineDesc] = useState("");
  const [lineQty, setLineQty] = useState("1");
  const [linePrice, setLinePrice] = useState("");
  const [lineCost, setLineCost] = useState("");
  const [lineInvCode, setLineInvCode] = useState("");

  const [settleCardId, setSettleCardId] = useState<string | null>(null);
  const [settlePayMode, setSettlePayMode] = useState<SettlementMethod>("cash");
  const [settleTaxPct, setSettleTaxPct] = useState("0");
  const [settleNextKm, setSettleNextKm] = useState("");

  const [cancelCardId, setCancelCardId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const [printCardId, setPrintCardId] = useState<string | null>(null);

  const detailCard = detailCardId ? state.jobCards.find((c) => c.id === detailCardId) ?? null : null;
  const settleCard = settleCardId ? state.jobCards.find((c) => c.id === settleCardId) ?? null : null;
  const printCard = printCardId ? state.jobCards.find((c) => c.id === printCardId) ?? null : null;

  const filteredCards = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return state.jobCards.filter((c) => {
      if (stageFilter !== "all" && c.stage !== stageFilter) return false;
      if (!q) return true;
      return `${c.plateNo} ${c.vehicleLabel} ${c.vin} ${c.customerName} ${c.technicianName} ${c.cardNo ?? ""}`.toLowerCase().includes(q);
    });
  }, [state.jobCards, searchQ, stageFilter]);

  const commSummary = useMemo(() => computeTechCommissionSummary(state.jobCards), [state.jobCards]);

  const openCardsCount = state.jobCards.filter((c) => c.stage !== "delivered" && c.stage !== "cancelled").length;
  const readyCount = state.jobCards.filter((c) => c.stage === "ready").length;
  const unpaidCommTotal = round2(commSummary.reduce((s, c) => s + c.unpaidCommission, 0));
  const deliveredTotal = round2(
    state.jobCards
      .filter((c) => c.stage === "delivered")
      .reduce((s, c) => s + computeJobCardBilling(c).totalAmount, 0),
  );

  const handleOpenJobCard = () => {
    if (!jcPlate.trim() || !jcVeh.trim()) {
      toast("warn", "أدخل رقم اللوحة ونوع السيارة.");
      return;
    }
    const odo = Math.max(0, Number(jcOdo) || 0);
    const nextNo = `JC-${String(state.jobCards.length + 1).padStart(4, "0")}`;
    const card: AutoJobCardRecord = {
      id: makeId("JC"),
      cardNo: nextNo,
      date: today,
      plateNo: jcPlate.trim(),
      vehicleLabel: jcVeh.trim(),
      vin: jcVin.trim() || "—",
      odometerKm: odo,
      customerName: jcCust.trim() || "عميل نقدي",
      customerPhone: jcPhone.trim() || undefined,
      complaint: jcComplaint.trim() || "فحص وصيانة",
      bayName: jcBay.trim() || undefined,
      technicianName: jcTech.trim() || "فني الورشة",
      intakeFuelLevel: jcFuel,
      intakeBodyNotes: jcBodyNotes.trim() || undefined,
      intakeBelongings: jcBelongings.trim() || undefined,
      estimatedAmount: Number(jcEstimate) || 0,
      customerApproved: false,
      items: [],
      partsAmount: 0,
      laborAmount: 0,
      externalAmount: 0,
      techCommissionPct: Math.min(100, Math.max(0, Number(jcPct) || 0)),
      stage: "inspecting",
      nextServiceKm: odo > 0 ? odo + 5000 : undefined,
    };
    persist({ ...state, jobCards: [card, ...state.jobCards] });
    setJcPlate(""); setJcVeh(""); setJcVin(""); setJcOdo(""); setJcCust("");
    setJcPhone(""); setJcComplaint(""); setJcBodyNotes(""); setJcBelongings(""); setJcEstimate("");
    toast("success", `تم فتح كرت الصيانة ${nextNo} — يُرحَّل القيد عند التسليم والتحصيل فقط.`);
  };

  const handleAddLine = () => {
    if (!detailCard) return;
    const qty = Math.max(0.01, Number(lineQty) || 1);
    const price = Math.max(0, Number(linePrice) || 0);
    if (!lineDesc.trim() || price <= 0) {
      toast("warn", "أدخل وصف البند والسعر.");
      return;
    }
    const newItem: JobCardLineItem = {
      id: makeId("JCL"),
      kind: lineKind,
      desc: lineDesc.trim(),
      qty,
      unitPrice: price,
      unitCost: lineCost ? Math.max(0, Number(lineCost) || 0) : undefined,
      invItemCode: lineInvCode || undefined,
    };
    const nextItems = [...(detailCard.items ?? []), newItem];
    const totals = computeJobCardTotalsFromLines(nextItems);
    persist({
      ...state,
      jobCards: state.jobCards.map((c) =>
        c.id === detailCard.id
          ? {
              ...c,
              items: nextItems,
              partsAmount: totals.partsAmount,
              laborAmount: totals.laborAmount,
              externalAmount: totals.externalAmount,
            }
          : c,
      ),
    });
    setLineDesc(""); setLineQty("1"); setLinePrice(""); setLineCost(""); setLineInvCode("");
  };

  const handleRemoveLine = (card: AutoJobCardRecord, lineId: string) => {
    const nextItems = (card.items ?? []).filter((l) => l.id !== lineId);
    const totals = computeJobCardTotalsFromLines(nextItems);
    persist({
      ...state,
      jobCards: state.jobCards.map((c) =>
        c.id === card.id
          ? {
              ...c,
              items: nextItems,
              partsAmount: totals.partsAmount,
              laborAmount: totals.laborAmount,
              externalAmount: totals.externalAmount,
            }
          : c,
      ),
    });
  };

  const handleSettle = () => {
    if (!settleCard) return;
    const taxPct = Math.min(100, Math.max(0, Number(settleTaxPct) || 0));
    const bill = computeJobCardBilling({ ...settleCard, taxRate: taxPct });
    if (bill.totalAmount <= 0) {
      toast("warn", "أضف بند قطعة أو أجرة يد واحدة على الأقل قبل التسليم والتحصيل.");
      return;
    }
    const lineTotals = computeJobCardTotalsFromLines(settleCard.items ?? []);
    const entry = buildJobCardEntryInput({
      date: today,
      desc: `تسليم كرت صيانة ${settleCard.cardNo ?? ""} — ${settleCard.plateNo} (${settleCard.vehicleLabel})`,
      totalAmount: bill.totalAmount,
      paymentMode: settlePayMode,
      partsAmount: bill.partsAmount,
      laborAmount: bill.laborAmount,
      externalAmount: bill.externalAmount,
      partsCost: lineTotals.partsCost,
      taxAmount: bill.taxAmount,
      techCommission: bill.techCommission,
      cur: baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل قيد الصيانة", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      jobCards: state.jobCards.map((c) =>
        c.id === settleCard.id
          ? {
              ...c,
              stage: "delivered",
              taxRate: taxPct,
              paymentMode: settlePayMode,
              settledAt: today,
              entryNo: res.entry?.no,
              nextServiceKm: Number(settleNextKm) || c.nextServiceKm,
            }
          : c,
      ),
    });
    setSettleCardId(null);
    toast("success", `تم التسليم وترحيل القيد المتوازن (#${res.entry?.no ?? ""}).`);
  };

  const handlePayTechCommission = (techName: string, amount: number) => {
    if (amount <= 0) return;
    const entry = buildTechCommissionPayoutEntryInput({
      date: today,
      technicianName: techName,
      amount,
      paymentMode: "cash",
      cur: baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل صرف العمولة", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      jobCards: state.jobCards.map((c) =>
        c.stage === "delivered" && !c.commPaid && (c.technicianName.trim() || "فني غير محدد") === techName
          ? { ...c, commPaid: true }
          : c,
      ),
    });
    toast("success", `تم صرف عمولة ${techName} وترحيل القيد (#${res.entry?.no ?? ""}).`);
  };

  const sendReminderWhatsApp = (jc: AutoJobCardRecord) => {
    if (!jc.customerPhone) {
      toast("warn", "لا يوجد رقم هاتف مسجل للعميل.");
      return;
    }
    const msg = `مرحباً ${jc.customerName}،\n${companyName}\nبخصوص مركبتك: ${jc.vehicleLabel} (لوحة ${jc.plateNo})\nالحالة: ${JOB_STAGE_LABELS[jc.stage]}${jc.nextServiceKm ? `\nالصيانة الدورية القادمة عند: ${jc.nextServiceKm} كم` : ""}`;
    const url = buildWhatsAppUrl(jc.customerPhone, msg, printSettings.whatsappCountryCode);
    if (!url) {
      toast("warn", "رقم الهاتف غير صالح.");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryTile label="كروت مفتوحة بالورشة" value={String(openCardsCount)} tone="blue" />
        <SummaryTile label="جاهزة للتسليم" value={String(readyCount)} tone={readyCount > 0 ? "amber" : "neutral"} />
        <SummaryTile label="إيراد الكروت المسلمة" value={money(deliveredTotal)} tone="ok" />
        <SummaryTile label="عمولات فنيين غير مصروفة" value={money(unpaidCommTotal)} tone={unpaidCommTotal > 0 ? "indigo" : "neutral"} />
      </div>

      {/* Intake / Open Job Card (NO premature cash entry!) */}
      <div className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <ClipboardCheck size={16} className="text-sky-600" /> استلام مركبة وفتح كرت صيانة (فحص DVI أولي)
          </h2>
          <span className="text-[11px] font-semibold text-muted">يُرحَّل القيد المحاسبي عند التسليم والتحصيل الفعلي فقط</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <Field label="رقم اللوحة *"><input className={inputCls} value={jcPlate} onChange={(e) => setJcPlate(e.target.value)} placeholder="1-54820" /></Field>
          <Field label="السيارة والموديل *"><input className={inputCls} value={jcVeh} onChange={(e) => setJcVeh(e.target.value)} placeholder="تويوتا برادو 2019" /></Field>
          <Field label="رقم الشاصي (VIN)"><input className={inputCls} value={jcVin} onChange={(e) => setJcVin(e.target.value)} dir="ltr" /></Field>
          <Field label="قراءة العداد (كم)"><input type="number" min="0" className={`${inputCls} num`} value={jcOdo} onChange={(e) => setJcOdo(e.target.value)} /></Field>
          <Field label="اسم العميل"><input className={inputCls} value={jcCust} onChange={(e) => setJcCust(e.target.value)} /></Field>
          <Field label="هاتف العميل"><input className={inputCls} value={jcPhone} onChange={(e) => setJcPhone(e.target.value)} dir="ltr" /></Field>
          <Field label="الفني المسؤول"><input className={inputCls} value={jcTech} onChange={(e) => setJcTech(e.target.value)} /></Field>
          <Field label="نسبة الفني من المصنعية %"><input type="number" min="0" max="100" className={`${inputCls} num`} value={jcPct} onChange={(e) => setJcPct(e.target.value)} /></Field>
          <Field label="الرافعة / الحوض (Bay)"><input className={inputCls} value={jcBay} onChange={(e) => setJcBay(e.target.value)} placeholder="رافعة 1" /></Field>
          <Field label="مستوى الوقود عند الاستلام">
            <select className={inputCls} value={jcFuel} onChange={(e) => setJcFuel(e.target.value)}>
              <option value="فارغ">فارغ (E)</option>
              <option value="1/4">ربع (1/4)</option>
              <option value="1/2">نصف (1/2)</option>
              <option value="3/4">ثلاثة أرباع (3/4)</option>
              <option value="ممتلئ">ممتلئ (F)</option>
            </select>
          </Field>
          <Field label="التكلفة التقديرية"><input type="number" min="0" className={`${inputCls} num`} value={jcEstimate} onChange={(e) => setJcEstimate(e.target.value)} /></Field>
          <Field label="الشكوى / العطل المبلّغ"><input className={inputCls} value={jcComplaint} onChange={(e) => setJcComplaint(e.target.value)} /></Field>
          <Field label="حالة الهيكل والخدوش" className="col-span-2"><input className={inputCls} value={jcBodyNotes} onChange={(e) => setJcBodyNotes(e.target.value)} placeholder="سليم / خدش باب أيمن..." /></Field>
          <Field label="الأمانات والمتعلقات داخل المركبة" className="col-span-2"><input className={inputCls} value={jcBelongings} onChange={(e) => setJcBelongings(e.target.value)} placeholder="لا توجد أمانات مصرح بها" /></Field>
        </div>
        <div className="flex justify-end">
          <Btn variant="primary" onClick={handleOpenJobCard}>
            <Plus size={14} /> فتح كرت استلام وصيانة
          </Btn>
        </div>
      </div>

      {/* Filter & Job Cards */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              className={`${inputCls} h-9 pr-9 text-xs`}
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="ابحث باللوحة، الشاصي، اسم العميل، الفني أو سجل المركبة..."
            />
          </div>
          <div className="w-44 shrink-0">
            <select
              aria-label="تصفية حسب المرحلة"
              className={`${inputCls} h-9 text-xs`}
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as "all" | JobCardStage)}
            >
              <option value="all">جميع الحالات</option>
              {Object.entries(JOB_STAGE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </div>
        </div>

        {filteredCards.length === 0 ? (
          <div className="surface-card p-6 text-center text-xs text-muted">
            لا توجد كروت صيانة مطابقة. افتح كرت صيانة جديداً من النموذج أعلاه للبدء.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredCards.map((jc) => {
              const bill = computeJobCardBilling(jc);
              const isClosed = jc.stage === "delivered" || jc.stage === "cancelled";
              const nextSt = nextJobStage(jc.stage);
              return (
                <div key={jc.id} className="surface-card space-y-3 p-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-sm text-navy-900">{jc.vehicleLabel}</strong>
                        <Badge tone="navy">{jc.plateNo}</Badge>
                        {jc.cardNo && <span className="font-mono text-[10px] text-muted">{jc.cardNo}</span>}
                      </div>
                      <div className="mt-1 text-[11px] text-muted">
                        <Gauge size={12} className="ml-1 inline" /> العداد: {jc.odometerKm} كم
                        {jc.nextServiceKm ? ` · القادم: ${jc.nextServiceKm} كم` : ""}
                        {jc.bayName ? ` · ${jc.bayName}` : ""}
                        {` · الفني: ${jc.technicianName}`}
                      </div>
                    </div>
                    <Badge tone={jc.stage === "delivered" ? "green" : jc.stage === "cancelled" ? "red" : jc.stage === "ready" ? "amber" : "blue"}>
                      {JOB_STAGE_LABELS[jc.stage]}
                    </Badge>
                  </div>

                  <div className="text-[11px] text-slate-600">
                    <strong>الشكوى:</strong> {jc.complaint}
                    {jc.intakeFuelLevel && <span className="mr-2 text-muted">· وقود: {jc.intakeFuelLevel}</span>}
                    {jc.customerApproved && <span className="mr-2 font-bold text-emerald-700">· معتمد من العميل ✓</span>}
                  </div>

                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-surface-2/60 p-2.5 text-center">
                    <div><span className="block text-[10px] text-muted">القطع</span><strong className="num">{money(bill.partsAmount)}</strong></div>
                    <div><span className="block text-[10px] text-muted">أجور اليد</span><strong className="num">{money(bill.laborAmount)}</strong></div>
                    <div><span className="block text-[10px] text-muted">الإجمالي</span><strong className="num text-sky-700">{money(bill.totalAmount)}</strong></div>
                    <div><span className="block text-[10px] text-muted">عمولة الفني</span><strong className="num text-emerald-700">{money(bill.techCommission)}</strong></div>
                  </div>

                  {jc.entryNo && (
                    <div className="text-[10px] font-semibold text-emerald-700">
                      مُسلَّم بتاريخ {jc.settledAt} · قيد #{jc.entryNo} · {jc.paymentMode ? PAYMENT_METHOD_LABELS[jc.paymentMode] : ""}
                    </div>
                  )}
                  {jc.cancelReason && (
                    <div className="text-[10px] font-semibold text-rose-700">سبب الإلغاء: {jc.cancelReason}</div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Btn size="sm" variant="secondary" onClick={() => setDetailCardId(jc.id)}>
                        <Wrench size={12} /> البنود ({jc.items?.length ?? 0})
                      </Btn>
                      {!isClosed && jc.stage !== "ready" && (
                        <Btn
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            persist({
                              ...state,
                              jobCards: state.jobCards.map((x) => (x.id === jc.id ? { ...x, stage: nextSt } : x)),
                            })
                          }
                        >
                          نقل إلى: {JOB_STAGE_LABELS[nextSt]}
                        </Btn>
                      )}
                      {!isClosed && (
                        <Btn
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setSettleCardId(jc.id);
                            setSettlePayMode("cash");
                            setSettleTaxPct(String(jc.taxRate ?? 0));
                            setSettleNextKm(String(jc.nextServiceKm ?? jc.odometerKm + 5000));
                          }}
                        >
                          <CheckCircle2 size={12} /> تسليم وتحصيل
                        </Btn>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`طباعة كرت ${jc.plateNo}`}
                        onClick={() => setPrintCardId(jc.id)}
                        className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-navy-900"
                      >
                        <Printer size={14} />
                      </button>
                      {jc.customerPhone && (
                        <button
                          type="button"
                          aria-label={`واتساب ${jc.customerName}`}
                          onClick={() => sendReminderWhatsApp(jc)}
                          className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                        >
                          <MessageCircle size={14} />
                        </button>
                      )}
                      {!isClosed && (
                        <button
                          type="button"
                          aria-label={`إلغاء كرت ${jc.plateNo}`}
                          onClick={() => { setCancelCardId(jc.id); setCancelReason(""); }}
                          className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-700"
                        >
                          <XCircle size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Technician Commissions Ledger */}
      {commSummary.length > 0 && (
        <div className="surface-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Users size={16} className="text-indigo-600" /> كشف وتصفية عمولات الفنيين (من الكروت المسلمة)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-right text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2">الفني</th>
                  <th className="py-2">الكروت المسلمة</th>
                  <th className="py-2">إجمالي أجور اليد</th>
                  <th className="py-2">إجمالي العمولة</th>
                  <th className="py-2">غير المصروف</th>
                  <th className="py-2 text-center">صرف</th>
                </tr>
              </thead>
              <tbody>
                {commSummary.map((row) => (
                  <tr key={row.technicianName} className="border-b border-line/60">
                    <td className="py-2 font-bold text-navy-900">{row.technicianName}</td>
                    <td className="py-2 num">{row.jobsCount}</td>
                    <td className="py-2 num">{money(row.totalLabor)}</td>
                    <td className="py-2 num font-semibold">{money(row.totalCommission)}</td>
                    <td className="py-2 num font-bold text-indigo-700">{money(row.unpaidCommission)}</td>
                    <td className="py-2 text-center">
                      {row.unpaidCommission > 0 ? (
                        <Btn size="sm" variant="secondary" onClick={() => handlePayTechCommission(row.technicianName, row.unpaidCommission)}>
                          صرف المستحق
                        </Btn>
                      ) : (
                        <Badge tone="green">تم الصرف</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Job Card Line Items Modal */}
      {detailCard && (
        <Modal
          size="lg"
          title={`بنود كرت الصيانة — ${detailCard.vehicleLabel} (${detailCard.plateNo})`}
          onClose={() => setDetailCardId(null)}
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(detailCard.customerApproved)}
                  disabled={detailCard.stage === "delivered" || detailCard.stage === "cancelled"}
                  onChange={(e) =>
                    persist({
                      ...state,
                      jobCards: state.jobCards.map((c) =>
                        c.id === detailCard.id ? { ...c, customerApproved: e.target.checked } : c,
                      ),
                    })
                  }
                />
                موافقة العميل على التكلفة التقديرية
              </label>
              <Btn variant="ghost" onClick={() => setDetailCardId(null)}>إغلاق</Btn>
            </div>
          }
        >
          <div className="space-y-4">
            {detailCard.stage !== "delivered" && detailCard.stage !== "cancelled" && (
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-surface-2/40 p-3 sm:grid-cols-6">
                <Field label="نوع البند">
                  <select className={inputCls} value={lineKind} onChange={(e) => setLineKind(e.target.value as JobCardLineKind)}>
                    {Object.entries(LINE_KIND_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                </Field>
                <Field label="من المخزون (اختياري)" className="col-span-2 sm:col-span-2">
                  <select
                    className={inputCls}
                    value={lineInvCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setLineInvCode(code);
                      const it = items.find((x) => x.code === code);
                      if (it) {
                        setLineDesc(it.name);
                        setLinePrice(String(it.price));
                        setLineCost(String(it.cost || 0));
                      }
                    }}
                  >
                    <option value="">— إدخال يدوي —</option>
                    {items.map((it) => (
                      <option key={it.code} value={it.code}>{it.name} — {money(it.price)}</option>
                    ))}
                  </select>
                </Field>
                <Field label="الوصف *" className="col-span-2 sm:col-span-3">
                  <input className={inputCls} value={lineDesc} onChange={(e) => setLineDesc(e.target.value)} placeholder="تغيير فحمات / زيت 5W30..." />
                </Field>
                <Field label="الكمية"><input type="number" min="0.1" step="any" className={`${inputCls} num`} value={lineQty} onChange={(e) => setLineQty(e.target.value)} /></Field>
                <Field label="سعر البيع *"><input type="number" min="0" className={`${inputCls} num`} value={linePrice} onChange={(e) => setLinePrice(e.target.value)} /></Field>
                <Field label="التكلفة (للمخزون)"><input type="number" min="0" className={`${inputCls} num`} value={lineCost} onChange={(e) => setLineCost(e.target.value)} /></Field>
                <div className="col-span-2 flex items-end sm:col-span-3">
                  <Btn size="sm" variant="primary" className="w-full justify-center" onClick={handleAddLine}>
                    <Plus size={14} /> إضافة البند للكرت
                  </Btn>
                </div>
              </div>
            )}

            {(detailCard.items?.length ?? 0) === 0 ? (
              <p className="text-center text-xs text-muted">لم تُضف بنود بعد.</p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {(detailCard.items ?? []).map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <Badge tone={l.kind === "labor" ? "blue" : l.kind === "external" ? "amber" : "green"}>
                        {LINE_KIND_LABELS[l.kind]}
                      </Badge>
                      <span className="mr-2 font-bold text-navy-900">{l.desc}</span>
                      <span className="mr-2 num text-muted">({l.qty} × {money(l.unitPrice)})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong className="num">{money(round2(l.qty * l.unitPrice))}</strong>
                      {detailCard.stage !== "delivered" && detailCard.stage !== "cancelled" && (
                        <button type="button" aria-label={`حذف بند ${l.desc}`} onClick={() => handleRemoveLine(detailCard, l.id)} className="text-muted hover:text-bad">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Settle & Post Modal */}
      {settleCard && (
        <Modal
          title={`تسليم وتحصيل كرت الصيانة — ${settleCard.plateNo}`}
          onClose={() => setSettleCardId(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setSettleCardId(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={handleSettle}>ترحيل الفاتورة وتسليم المركبة</Btn>
            </div>
          }
        >
          {(() => {
            const taxPct = Math.min(100, Math.max(0, Number(settleTaxPct) || 0));
            const b = computeJobCardBilling({ ...settleCard, taxRate: taxPct });
            return (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2/60 p-3 sm:grid-cols-4 text-center">
                  <div><span className="block text-[10px] text-muted">قطع غيار</span><strong className="num">{money(b.partsAmount)}</strong></div>
                  <div><span className="block text-[10px] text-muted">أجور يد</span><strong className="num">{money(b.laborAmount)}</strong></div>
                  <div><span className="block text-[10px] text-muted">الضريبة</span><strong className="num">{money(b.taxAmount)}</strong></div>
                  <div><span className="block text-[10px] text-muted">الإجمالي المستحق</span><strong className="num text-sky-700">{money(b.totalAmount)}</strong></div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="طريقة التحصيل">
                    <select className={inputCls} value={settlePayMode} onChange={(e) => setSettlePayMode(e.target.value as SettlementMethod)}>
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                    </select>
                  </Field>
                  <Field label="ضريبة القيمة المضافة %">
                    <input type="number" min="0" max="100" className={`${inputCls} num`} value={settleTaxPct} onChange={(e) => setSettleTaxPct(e.target.value)} />
                  </Field>
                  <Field label="تذكير الصيانة القادم (كم)">
                    <input type="number" min="0" className={`${inputCls} num`} value={settleNextKm} onChange={(e) => setSettleNextKm(e.target.value)} />
                  </Field>
                </div>
                <p className="text-[11px] text-muted">
                  سيُرحَّل قيد متوازن يفصل إيراد القطع وأجور اليد وعمولة الفني المستحقة ({money(b.techCommission)}).
                </p>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Cancel Modal */}
      {cancelCardId && (
        <Modal
          title="إلغاء كرت الصيانة"
          onClose={() => setCancelCardId(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setCancelCardId(null)}>تراجع</Btn>
              <Btn
                variant="danger"
                onClick={() => {
                  persist({
                    ...state,
                    jobCards: state.jobCards.map((c) =>
                      c.id === cancelCardId ? { ...c, stage: "cancelled", cancelReason: cancelReason.trim() || "إلغاء بطلب العميل" } : c,
                    ),
                  });
                  setCancelCardId(null);
                  toast("info", "تم إلغاء كرت الصيانة.");
                }}
              >
                تأكيد الإلغاء
              </Btn>
            </div>
          }
        >
          <Field label="سبب الإلغاء">
            <input className={inputCls} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="اعتذر العميل عن التكلفة..." />
          </Field>
        </Modal>
      )}

      {/* Printable Job Card Modal */}
      {printCard && (
        <Modal
          size="lg"
          title={`طباعة كرت صيانة — ${printCard.cardNo ?? printCard.plateNo}`}
          onClose={() => setPrintCardId(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setPrintCardId(null)}>إغلاق</Btn>
              <Btn variant="primary" onClick={() => printModal()}>
                <Printer size={14} /> طباعة الكرت
              </Btn>
            </div>
          }
        >
          {(() => {
            const b = computeJobCardBilling(printCard);
            return (
              <div id="auto-job-card-print" className="space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
                <div className="flex items-start justify-between border-b border-slate-300 pb-3">
                  <div>
                    <h3 className="text-base font-extrabold">{companyName}</h3>
                    <div className="text-[11px] text-slate-500">كرت استلام وفاتورة صيانة مركبة</div>
                  </div>
                  <div className="text-left font-mono text-[11px]">
                    <div>#{printCard.cardNo ?? printCard.id}</div>
                    <div>{printCard.date}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div><strong>العميل:</strong> {printCard.customerName}</div>
                  <div><strong>المركبة:</strong> {printCard.vehicleLabel}</div>
                  <div><strong>اللوحة:</strong> {printCard.plateNo}</div>
                  <div><strong>VIN:</strong> {printCard.vin}</div>
                  <div><strong>العداد:</strong> {printCard.odometerKm} كم</div>
                  <div><strong>الفني:</strong> {printCard.technicianName}</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <strong>الشكوى:</strong> {printCard.complaint} · <strong>الوقود:</strong> {printCard.intakeFuelLevel ?? "—"}
                  {printCard.intakeBodyNotes ? ` · الهيكل: ${printCard.intakeBodyNotes}` : ""}
                </div>
                <table className="w-full border border-slate-200 text-right">
                  <thead className="bg-slate-100">
                    <tr><th className="p-2">البند</th><th className="p-2">النوع</th><th className="p-2">الكمية</th><th className="p-2">الإجمالي</th></tr>
                  </thead>
                  <tbody>
                    {(printCard.items ?? []).map((l) => (
                      <tr key={l.id} className="border-t border-slate-200">
                        <td className="p-2">{l.desc}</td>
                        <td className="p-2">{LINE_KIND_LABELS[l.kind]}</td>
                        <td className="p-2 num">{l.qty}</td>
                        <td className="p-2 num">{money(round2(l.qty * l.unitPrice))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-end gap-6 border-t border-slate-300 pt-2 text-sm font-extrabold">
                  <span>القطع: {money(b.partsAmount)}</span>
                  <span>أجور اليد: {money(b.laborAmount)}</span>
                  {b.taxAmount > 0 && <span>ضريبة: {money(b.taxAmount)}</span>}
                  <span>الإجمالي: {money(b.totalAmount)}</span>
                </div>
                <div className="flex justify-between pt-8 text-[11px] text-slate-600">
                  <span>توقيع مهندس الاستقبال: __________________</span>
                  <span>توقيع العميل: __________________</span>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}
