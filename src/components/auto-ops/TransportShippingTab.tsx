"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Bus,
  CheckCircle2,
  MessageCircle,
  PackageCheck,
  Plus,
  Printer,
  Search,
  Trash2,
  Truck,
  Users,
  XCircle,
} from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import { round2 } from "@/lib/format";
import {
  WAYBILL_STATUS_LABELS,
  buildBranchClearingEntryInput,
  buildTripSettlementEntryInput,
  buildWaybillEntryInput,
  computeNetBranchClearingSummary,
  computeTripSettlement,
  nextWaybillNo,
  nextWaybillStatus,
  type FleetVehicleRecord,
  type SettlementMethod,
  type TransportTripRecord,
  type WaybillRecord,
  type WaybillStatus,
} from "@/lib/auto-ops";
import { PAYMENT_METHOD_LABELS, SummaryTile, makeId, type AutoTabCommonProps } from "./shared";

type SubView = "waybills" | "trips" | "fleet";

export function TransportShippingTab({
  today,
  baseCurrency,
  companyName,
  state,
  persist,
  submitEntry,
  money,
  toast,
}: AutoTabCommonProps) {
  const printSettings = useMemo(() => loadPrintSettings(), []);
  const [subView, setSubView] = useState<SubView>("waybills");

  // Waybill form & filters
  const [wbQuery, setWbQuery] = useState("");
  const [wbStatusFilter, setWbStatusFilter] = useState<"all" | WaybillStatus>("all");
  const [wbFrom, setWbFrom] = useState("");
  const [wbTo, setWbTo] = useState("");
  const [wbSender, setWbSender] = useState("");
  const [wbSenderPhone, setWbSenderPhone] = useState("");
  const [wbReceiver, setWbReceiver] = useState("");
  const [wbReceiverPhone, setWbReceiverPhone] = useState("");
  const [wbDesc, setWbDesc] = useState("");
  const [wbWeight, setWbWeight] = useState("1");
  const [wbAmt, setWbAmt] = useState("");
  const [wbPay, setWbPay] = useState<"prepaid" | "cod">("prepaid");
  const [wbTripId, setWbTripId] = useState("");
  const [wbPostEntry, setWbPostEntry] = useState(true);

  const [printWb, setPrintWb] = useState<WaybillRecord | null>(null);
  const [podWb, setPodWb] = useState<WaybillRecord | null>(null);
  const [podNote, setPodNote] = useState("");

  // Trip form
  const [tpRoute, setTpRoute] = useState("");
  const [tpBus, setTpBus] = useState("");
  const [tpDriver, setTpDriver] = useState("");
  const [tpSeatsTotal, setTpSeatsTotal] = useState("45");
  const [tpSeatsBooked, setTpSeatsBooked] = useState("0");
  const [tpTickets, setTpTickets] = useState("0");
  const [tpCargo, setTpCargo] = useState("0");
  const [tpDiesel, setTpDiesel] = useState("0");
  const [tpTolls, setTpTolls] = useState("0");
  const [tpMaint, setTpMaint] = useState("0");
  const [tpDriverPay, setTpDriverPay] = useState("0");
  const [tpPayMode, setTpPayMode] = useState<SettlementMethod>("cash");

  const [manifestTripId, setManifestTripId] = useState<string | null>(null);
  const [paxSeat, setPaxSeat] = useState("1");
  const [paxName, setPaxName] = useState("");
  const [paxPhone, setPaxPhone] = useState("");
  const [paxIdNo, setPaxIdNo] = useState("");
  const [paxFare, setPaxFare] = useState("");
  const [paxPaid, setPaxPaid] = useState(true);
  const [printTrip, setPrintTrip] = useState<TransportTripRecord | null>(null);

  // Fleet form
  const [flPlate, setFlPlate] = useState("");
  const [flLabel, setFlLabel] = useState("");
  const [flKind, setFlKind] = useState<FleetVehicleRecord["kind"]>("bus");
  const [flCap, setFlCap] = useState("");
  const [flDriver, setFlDriver] = useState("");

  const netClearing = useMemo(() => computeNetBranchClearingSummary(state.waybills), [state.waybills]);

  const filteredWaybills = useMemo(() => {
    const q = wbQuery.trim().toLowerCase();
    return state.waybills.filter((w) => {
      if (wbStatusFilter !== "all" && w.status !== wbStatusFilter) return false;
      if (!q) return true;
      return `${w.waybillNo} ${w.senderName} ${w.receiverName} ${w.fromBranch} ${w.toBranch} ${w.parcelDesc}`.toLowerCase().includes(q);
    });
  }, [state.waybills, wbQuery, wbStatusFilter]);

  const manifestTrip = manifestTripId ? state.trips.find((t) => t.id === manifestTripId) ?? null : null;

  const totalTripProfit = round2(state.trips.reduce((s, t) => s + computeTripSettlement(t).netProfit, 0));
  const pendingCodTotal = round2(
    state.waybills
      .filter((w) => w.payMode === "cod" && w.status !== "delivered" && w.status !== "cancelled")
      .reduce((s, w) => s + w.amount, 0),
  );
  const activeWaybillsCount = state.waybills.filter((w) => w.status !== "delivered" && w.status !== "cancelled").length;

  const handleIssueWaybill = () => {
    const amt = round2(Number(wbAmt) || 0);
    if (!wbFrom.trim() || !wbTo.trim() || !wbSender.trim() || !wbReceiver.trim() || amt <= 0) {
      toast("warn", "أدخل الفرعين والمرسل والمستلم وأجرة الشحن.");
      return;
    }
    const waybillNo = nextWaybillNo(state.waybills);
    let entryNo: string | undefined;
    if (wbPostEntry) {
      const entry = buildWaybillEntryInput({
        date: today,
        desc: `بوليصة شحن ${waybillNo} (${wbFrom.trim()} ← ${wbTo.trim()}) — ${wbReceiver.trim()}`,
        amount: amt,
        payMode: wbPay,
        cur: baseCurrency,
      });
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل قيد البوليصة", res.errors.join(" — "));
        return;
      }
      entryNo = res.entry?.no;
    }
    const rec: WaybillRecord = {
      id: makeId("WB"),
      waybillNo,
      date: today,
      tripId: wbTripId || undefined,
      senderName: wbSender.trim(),
      senderPhone: wbSenderPhone.trim() || undefined,
      receiverName: wbReceiver.trim(),
      receiverPhone: wbReceiverPhone.trim() || undefined,
      fromBranch: wbFrom.trim(),
      toBranch: wbTo.trim(),
      parcelDesc: wbDesc.trim() || "طرد",
      weightKg: Math.max(0.1, Number(wbWeight) || 1),
      amount: amt,
      payMode: wbPay,
      status: "in_office",
      entryNo,
    };
    persist({ ...state, waybills: [rec, ...state.waybills] });
    setWbSender(""); setWbSenderPhone(""); setWbReceiver(""); setWbReceiverPhone(""); setWbDesc(""); setWbAmt("");
    toast("success", entryNo ? `تم إصدار البوليصة ${waybillNo} وترحيل القيد (#${entryNo}).` : `تم إصدار البوليصة ${waybillNo}.`);
  };

  const handleSettleClearing = (row: ReturnType<typeof computeNetBranchClearingSummary>[number], direction: "pay" | "receive") => {
    if (row.netAmount <= 0) return;
    const entry = buildBranchClearingEntryInput({
      date: today,
      debtorBranch: row.debtorBranch,
      creditorBranch: row.creditorBranch,
      amount: row.netAmount,
      direction,
      paymentMode: "cash",
      cur: baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل تسوية المقاصة", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      clearingSettlements: [
        {
          id: makeId("BCS"),
          date: today,
          branchA: row.debtorBranch,
          branchB: row.creditorBranch,
          amount: row.netAmount,
          directionNote: direction === "pay" ? "سداد" : "تحصيل",
          entryNo: res.entry?.no,
        },
        ...state.clearingSettlements,
      ],
    });
    toast("success", `تم ترحيل تسوية مقاصة الفروع (#${res.entry?.no ?? ""}).`);
  };

  const handleCreateTrip = () => {
    if (!tpRoute.trim() || !tpBus.trim()) {
      toast("warn", "أدخل خط السير والباص أو الشاحنة.");
      return;
    }
    const rec: TransportTripRecord = {
      id: makeId("TP"),
      date: today,
      route: tpRoute.trim(),
      busOrTruck: tpBus.trim(),
      driverName: tpDriver.trim() || "السائق",
      seatsTotal: Math.max(1, Math.floor(Number(tpSeatsTotal) || 45)),
      seatsBooked: Math.max(0, Math.floor(Number(tpSeatsBooked) || 0)),
      ticketRevenue: Math.max(0, Number(tpTickets) || 0),
      cargoRevenue: Math.max(0, Number(tpCargo) || 0),
      dieselCost: Math.max(0, Number(tpDiesel) || 0),
      tollsAndTips: Math.max(0, Number(tpTolls) || 0),
      roadMaintenance: Math.max(0, Number(tpMaint) || 0),
      driverAssistantPay: Math.max(0, Number(tpDriverPay) || 0),
      paymentMode: tpPayMode,
      passengers: [],
      settled: false,
    };
    persist({ ...state, trips: [rec, ...state.trips] });
    setTpRoute(""); setTpTickets("0"); setTpCargo("0"); setTpDiesel("0"); setTpTolls("0"); setTpMaint("0"); setTpDriverPay("0"); setTpSeatsBooked("0");
    toast("success", "تم فتح الرحلة — يمكنك إدارة كشف الركاب والشحن ثم ترحيل التصفية.");
  };

  const handleSettleTrip = (trip: TransportTripRecord) => {
    if (trip.settled) {
      toast("warn", "تم ترحيل تصفية هذه الرحلة مسبقاً.");
      return;
    }
    const s = computeTripSettlement(trip);
    if (s.totalRevenue <= 0 && s.totalExpenses <= 0) {
      toast("warn", "لا توجد إيرادات أو مصاريف لتصفيتها.");
      return;
    }
    const entry = buildTripSettlementEntryInput({
      date: today,
      desc: `تصفية رحلة ${trip.route} (${trip.busOrTruck}) — ${trip.driverName}`,
      totalRevenue: s.totalRevenue,
      totalExpenses: s.totalExpenses,
      driverAssistantPay: trip.driverAssistantPay,
      paymentMode: trip.paymentMode ?? "cash",
      cur: baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل تصفية الرحلة", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      trips: state.trips.map((t) => (t.id === trip.id ? { ...t, settled: true, settledEntryNo: res.entry?.no } : t)),
    });
    toast("success", `تم ترحيل تصفية الرحلة (#${res.entry?.no ?? ""}).`);
  };

  const handleAddPassenger = () => {
    if (!manifestTrip || !paxName.trim()) {
      toast("warn", "أدخل اسم الراكب.");
      return;
    }
    const seatNo = Math.max(1, Math.floor(Number(paxSeat) || 1));
    const fare = Math.max(0, Number(paxFare) || 0);
    const paxList = [
      ...(manifestTrip.passengers ?? []),
      { id: makeId("PX"), seatNo, name: paxName.trim(), phone: paxPhone.trim() || undefined, idNo: paxIdNo.trim() || undefined, fare, paid: paxPaid },
    ];
    const totalTickets = round2(paxList.reduce((s, p) => s + p.fare, 0));
    persist({
      ...state,
      trips: state.trips.map((t) =>
        t.id === manifestTrip.id
          ? { ...t, passengers: paxList, seatsBooked: paxList.length, ticketRevenue: totalTickets > 0 ? totalTickets : t.ticketRevenue }
          : t,
      ),
    });
    setPaxSeat(String(seatNo + 1));
    setPaxName(""); setPaxPhone(""); setPaxIdNo("");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryTile label="بوالص قيد المتابعة" value={String(activeWaybillsCount)} tone="blue" />
        <SummaryTile label="مبالغ COD قيد التحصيل" value={money(pendingCodTotal)} tone={pendingCodTotal > 0 ? "amber" : "neutral"} />
        <SummaryTile label="صافي ربح الرحلات" value={money(totalTripProfit)} tone={totalTripProfit >= 0 ? "ok" : "bad"} />
        <SummaryTile label="مركبات الأسطول" value={String(state.fleet.length)} tone="indigo" />
      </div>

      <div className="pill-tabs flex flex-wrap gap-2">
        <button type="button" onClick={() => setSubView("waybills")} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${subView === "waybills" ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"}`}>
          <PackageCheck size={14} /> بوالص الشحن والمقاصة ({state.waybills.length})
        </button>
        <button type="button" onClick={() => setSubView("trips")} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${subView === "trips" ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"}`}>
          <Bus size={14} /> الرحلات وكشف الركاب ({state.trips.length})
        </button>
        <button type="button" onClick={() => setSubView("fleet")} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${subView === "fleet" ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"}`}>
          <Truck size={14} /> الأسطول والسائقون ({state.fleet.length})
        </button>
      </div>

      {subView === "waybills" && (
        <div className="space-y-5">
          <div className="surface-card space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <PackageCheck size={16} className="text-sky-600" /> إصدار بوليصة شحن جديدة (بترقيم آمن وقيد محاسبي)
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="من فرع *"><input className={inputCls} value={wbFrom} onChange={(e) => setWbFrom(e.target.value)} placeholder="صنعاء" /></Field>
              <Field label="إلى فرع *"><input className={inputCls} value={wbTo} onChange={(e) => setWbTo(e.target.value)} placeholder="عدن" /></Field>
              <Field label="طريقة الدفع">
                <select className={inputCls} value={wbPay} onChange={(e) => setWbPay(e.target.value as "prepaid" | "cod")}>
                  <option value="prepaid">مدفوع مقدماً</option>
                  <option value="cod">تحصيل عند الاستلام (COD)</option>
                </select>
              </Field>
              <Field label="ربط برحلة (اختياري)">
                <select className={inputCls} value={wbTripId} onChange={(e) => setWbTripId(e.target.value)}>
                  <option value="">— غير مرتبط —</option>
                  {state.trips.map((t) => <option key={t.id} value={t.id}>{t.route} ({t.date})</option>)}
                </select>
              </Field>
              <Field label="المُرسل *"><input className={inputCls} value={wbSender} onChange={(e) => setWbSender(e.target.value)} /></Field>
              <Field label="هاتف المرسل"><input className={inputCls} value={wbSenderPhone} onChange={(e) => setWbSenderPhone(e.target.value)} dir="ltr" /></Field>
              <Field label="المُستلم *"><input className={inputCls} value={wbReceiver} onChange={(e) => setWbReceiver(e.target.value)} /></Field>
              <Field label="هاتف المستلم"><input className={inputCls} value={wbReceiverPhone} onChange={(e) => setWbReceiverPhone(e.target.value)} dir="ltr" /></Field>
              <Field label="وصف الطرد" className="col-span-2"><input className={inputCls} value={wbDesc} onChange={(e) => setWbDesc(e.target.value)} placeholder="كرتون بضاعة..." /></Field>
              <Field label="الوزن (كجم)"><input type="number" min="0.1" step="any" className={`${inputCls} num`} value={wbWeight} onChange={(e) => setWbWeight(e.target.value)} /></Field>
              <Field label="أجرة الشحن *"><input type="number" min="0" className={`${inputCls} num font-bold`} value={wbAmt} onChange={(e) => setWbAmt(e.target.value)} /></Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={wbPostEntry} onChange={(e) => setWbPostEntry(e.target.checked)} />
                ترحيل قيد البوليصة تلقائياً (مقدم نقداً / COD ذمة)
              </label>
              <Btn variant="primary" onClick={handleIssueWaybill}>
                <Plus size={14} /> إصدار بوليصة الشحن
              </Btn>
            </div>
          </div>

          <div className="surface-card space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
                <input className={`${inputCls} h-9 pr-9 text-xs`} value={wbQuery} onChange={(e) => setWbQuery(e.target.value)} placeholder="ابحث برقم البوليصة، المرسل، المستلم أو الفرع..." />
              </div>
              <div className="w-36 shrink-0">
                <select aria-label="تصفية حالة البوليصة" className={`${inputCls} h-9 text-xs`} value={wbStatusFilter} onChange={(e) => setWbStatusFilter(e.target.value as typeof wbStatusFilter)}>
                  <option value="all">كل الحالات</option>
                  {Object.entries(WAYBILL_STATUS_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                </select>
              </div>
            </div>

            {filteredWaybills.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted">لا توجد بوالص شحن مسجلة.</p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {filteredWaybills.map((w) => {
                  const isClosed = w.status === "delivered" || w.status === "cancelled";
                  const nextSt = nextWaybillStatus(w.status);
                  return (
                    <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <strong className="font-mono">{w.waybillNo}</strong> ({w.fromBranch} ← {w.toBranch}) — {w.receiverName}
                        <div className="text-[10px] text-muted">
                          {w.parcelDesc} · {w.weightKg} كجم · {w.payMode === "prepaid" ? "مدفوع مقدماً" : "COD"}
                          {w.entryNo ? ` · قيد #${w.entryNo}` : ""}
                          {w.podNote ? ` · تسليم: ${w.podNote}` : ""}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="num text-sky-700">{money(w.amount)}</strong>
                        <Badge tone={w.status === "delivered" ? "green" : w.status === "cancelled" ? "red" : w.status === "in_transit" ? "amber" : "blue"}>
                          {WAYBILL_STATUS_LABELS[w.status]}
                        </Badge>
                        {!isClosed && nextSt !== "delivered" && (
                          <Btn size="sm" variant="ghost" onClick={() => persist({ ...state, waybills: state.waybills.map((x) => (x.id === w.id ? { ...x, status: nextSt } : x)) })}>
                            {WAYBILL_STATUS_LABELS[nextSt]}
                          </Btn>
                        )}
                        {!isClosed && (
                          <Btn size="sm" variant="secondary" onClick={() => { setPodWb(w); setPodNote(""); }}>
                            تسليم (POD)
                          </Btn>
                        )}
                        <button type="button" aria-label={`طباعة بوليصة ${w.waybillNo}`} onClick={() => setPrintWb(w)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-navy-900"><Printer size={14} /></button>
                        {w.receiverPhone && (
                          <button
                            type="button"
                            aria-label={`واتساب ${w.receiverName}`}
                            onClick={() => {
                              const msg = `مرحباً ${w.receiverName}،\nبخصوص الطرد رقم ${w.waybillNo} (${w.fromBranch} ← ${w.toBranch})\nالحالة: ${WAYBILL_STATUS_LABELS[w.status]}${w.payMode === "cod" ? `\nالمبلغ عند الاستلام: ${money(w.amount)}` : ""}`;
                              const url = buildWhatsAppUrl(w.receiverPhone!, msg, printSettings.whatsappCountryCode);
                              if (url) window.open(url, "_blank", "noopener,noreferrer");
                            }}
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                          >
                            <MessageCircle size={14} />
                          </button>
                        )}
                        {!isClosed && (
                          <button
                            type="button"
                            aria-label={`إلغاء بوليصة ${w.waybillNo}`}
                            onClick={() => persist({ ...state, waybills: state.waybills.map((x) => (x.id === w.id ? { ...x, status: "cancelled" } : x)) })}
                            className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-700"
                          >
                            <XCircle size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {netClearing.length > 0 && (
            <div className="surface-card space-y-3 p-5">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-indigo-900">
                <ArrowLeftRight size={16} className="text-indigo-600" /> صافي مقاصة الفروع ثنائية الاتجاه (A ↔ B)
              </h3>
              <div className="divide-y divide-line text-xs">
                {netClearing.map((c, idx) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <strong>{c.branchA} ↔ {c.branchB}</strong>
                      <div className="text-[11px] text-muted">
                        مدين: <strong>{c.debtorBranch}</strong> لصالح <strong>{c.creditorBranch}</strong> — صافي: <strong className="num text-indigo-700">{money(c.netAmount)}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Btn size="sm" variant="secondary" onClick={() => handleSettleClearing(c, "receive")}>تحصيل</Btn>
                      <Btn size="sm" variant="ghost" onClick={() => handleSettleClearing(c, "pay")}>سداد</Btn>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subView === "trips" && (
        <div className="space-y-5">
          <div className="surface-card space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Bus size={16} className="text-emerald-600" /> فتح رحلة وتفاصيل الإيرادات والمصاريف
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <Field label="خط السير *"><input className={inputCls} value={tpRoute} onChange={(e) => setTpRoute(e.target.value)} placeholder="صنعاء ← عدن" /></Field>
              <Field label="الباص / الشاحنة *">
                <input list="auto-fleet-list" className={inputCls} value={tpBus} onChange={(e) => setTpBus(e.target.value)} placeholder="باص 408" />
                <datalist id="auto-fleet-list">
                  {state.fleet.map((f) => <option key={f.id} value={`${f.label} (${f.plateNo})`} />)}
                </datalist>
              </Field>
              <Field label="السائق"><input className={inputCls} value={tpDriver} onChange={(e) => setTpDriver(e.target.value)} /></Field>
              <Field label="طريقة التسوية">
                <select className={inputCls} value={tpPayMode} onChange={(e) => setTpPayMode(e.target.value as SettlementMethod)}>
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                </select>
              </Field>
              <Field label="السعة الكلية (مقاعد)"><input type="number" min="1" className={`${inputCls} num`} value={tpSeatsTotal} onChange={(e) => setTpSeatsTotal(e.target.value)} /></Field>
              <Field label="المقاعد المحجوزة"><input type="number" min="0" className={`${inputCls} num`} value={tpSeatsBooked} onChange={(e) => setTpSeatsBooked(e.target.value)} /></Field>
              <Field label="إيراد التذاكر"><input type="number" min="0" className={`${inputCls} num`} value={tpTickets} onChange={(e) => setTpTickets(e.target.value)} /></Field>
              <Field label="إيراد الشحن"><input type="number" min="0" className={`${inputCls} num`} value={tpCargo} onChange={(e) => setTpCargo(e.target.value)} /></Field>
              <Field label="ديزل ومحروقات"><input type="number" min="0" className={`${inputCls} num`} value={tpDiesel} onChange={(e) => setTpDiesel(e.target.value)} /></Field>
              <Field label="نقاط وإكراميات"><input type="number" min="0" className={`${inputCls} num`} value={tpTolls} onChange={(e) => setTpTolls(e.target.value)} /></Field>
              <Field label="صيانة طريق وإطارات"><input type="number" min="0" className={`${inputCls} num`} value={tpMaint} onChange={(e) => setTpMaint(e.target.value)} /></Field>
              <Field label="أجرة سائق ومعاون"><input type="number" min="0" className={`${inputCls} num`} value={tpDriverPay} onChange={(e) => setTpDriverPay(e.target.value)} /></Field>
            </div>
            <div className="flex justify-end">
              <Btn variant="primary" onClick={handleCreateTrip}><Plus size={14} /> إنشاء الرحلة</Btn>
            </div>
          </div>

          <div className="space-y-3">
            {state.trips.length === 0 ? (
              <div className="surface-card p-6 text-center text-xs text-muted">لا توجد رحلات مسجلة بعد.</div>
            ) : (
              state.trips.map((t) => {
                const s = computeTripSettlement(t);
                const linkedWaybills = state.waybills.filter((w) => w.tripId === t.id && w.status !== "cancelled");
                return (
                  <div key={t.id} className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-navy-900">{t.route}</strong>
                        <Badge tone="navy">{t.busOrTruck}</Badge>
                        <Badge tone={t.settled ? "green" : "amber"}>{t.settled ? `مُصفاة (#${t.settledEntryNo})` : "مفتوحة"}</Badge>
                      </div>
                      <div className="mt-1 text-[11px] text-muted">
                        {t.date} · السائق: {t.driverName} · مقاعد: {t.seatsBooked}/{t.seatsTotal} · طرود مرتبطة: {linkedWaybills.length}
                      </div>
                      <div className="mt-1 text-[11px]">
                        الإيراد: <strong>{money(s.totalRevenue)}</strong> · المصاريف: <strong className="text-amber-700">{money(s.totalExpenses)}</strong> · الصافي: <strong className={s.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(s.netProfit)}</strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Btn size="sm" variant="secondary" onClick={() => setManifestTripId(t.id)}>
                        <Users size={12} /> كشف الركاب ({t.passengers?.length ?? 0})
                      </Btn>
                      {!t.settled && (
                        <Btn size="sm" variant="primary" onClick={() => handleSettleTrip(t)}>
                          <CheckCircle2 size={12} /> تصفية وترحيل
                        </Btn>
                      )}
                      <button type="button" aria-label={`طباعة تصفية ${t.route}`} onClick={() => setPrintTrip(t)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-navy-900"><Printer size={14} /></button>
                      <button
                        type="button"
                        aria-label={`حذف رحلة ${t.route}`}
                        onClick={() => persist({ ...state, trips: state.trips.filter((x) => x.id !== t.id) })}
                        className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subView === "fleet" && (
        <div className="space-y-5">
          <div className="surface-card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Truck size={16} className="text-indigo-600" /> تسجيل باص / شاحنة في الأسطول
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Field label="الاسم / الرقم *"><input className={inputCls} value={flLabel} onChange={(e) => setFlLabel(e.target.value)} placeholder="باص VIP 408" /></Field>
              <Field label="رقم اللوحة *"><input className={inputCls} value={flPlate} onChange={(e) => setFlPlate(e.target.value)} /></Field>
              <Field label="النوع">
                <select className={inputCls} value={flKind} onChange={(e) => setFlKind(e.target.value as FleetVehicleRecord["kind"])}>
                  <option value="bus">باص ركاب</option>
                  <option value="truck">شاحنة بضائع</option>
                  <option value="van">فان توصيل</option>
                </select>
              </Field>
              <Field label="السعة (مقاعد / طن)"><input className={inputCls} value={flCap} onChange={(e) => setFlCap(e.target.value)} placeholder="45 راكب" /></Field>
              <Field label="السائق الافتراضي"><input className={inputCls} value={flDriver} onChange={(e) => setFlDriver(e.target.value)} /></Field>
            </div>
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                if (!flLabel.trim() || !flPlate.trim()) {
                  toast("warn", "أدخل اسم المركبة ورقم اللوحة.");
                  return;
                }
                persist({
                  ...state,
                  fleet: [
                    { id: makeId("FL"), plateNo: flPlate.trim(), label: flLabel.trim(), kind: flKind, seatsOrCapacity: flCap.trim() || "—", defaultDriver: flDriver.trim() || "—", status: "active" },
                    ...state.fleet,
                  ],
                });
                setFlLabel(""); setFlPlate(""); setFlCap(""); setFlDriver("");
                toast("success", "تمت إضافة المركبة للأسطول.");
              }}
            >
              <Plus size={14} /> إضافة للأسطول
            </Btn>
          </div>
          {state.fleet.length > 0 && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {state.fleet.map((f) => {
                const matchingTrips = state.trips.filter((t) => t.busOrTruck.includes(f.label) || t.busOrTruck.includes(f.plateNo));
                const profit = round2(matchingTrips.reduce((s, t) => s + computeTripSettlement(t).netProfit, 0));
                return (
                  <div key={f.id} className="surface-card flex items-center justify-between gap-3 p-4 text-xs">
                    <div>
                      <strong className="text-sm text-navy-900">{f.label}</strong>
                      <div className="text-[11px] text-muted">لوحة: {f.plateNo} · سعة: {f.seatsOrCapacity} · السائق: {f.defaultDriver}</div>
                      <div className="mt-1 text-[11px]">الرحلات: <strong>{matchingTrips.length}</strong> · صافي الربحية: <strong className={profit >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(profit)}</strong></div>
                    </div>
                    <button type="button" aria-label={`حذف مركبة ${f.label}`} onClick={() => persist({ ...state, fleet: state.fleet.filter((x) => x.id !== f.id) })} className="text-muted hover:text-bad">
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* POD Delivery Modal */}
      {podWb && (
        <Modal
          title={`تأكيد تسليم البوليصة ${podWb.waybillNo} (POD)`}
          onClose={() => setPodWb(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setPodWb(null)}>إلغاء</Btn>
              <Btn
                variant="primary"
                onClick={() => {
                  persist({
                    ...state,
                    waybills: state.waybills.map((w) =>
                      w.id === podWb.id ? { ...w, status: "delivered", deliveredAt: today, podNote: podNote.trim() || `استلم: ${w.receiverName}` } : w,
                    ),
                  });
                  setPodWb(null);
                  toast("success", "تم توثيق تسليم البوليصة.");
                }}
              >
                تأكيد التسليم
              </Btn>
            </div>
          }
        >
          <Field label="ملاحظة التسليم / اسم المستلم ورقم هويته">
            <input className={inputCls} value={podNote} onChange={(e) => setPodNote(e.target.value)} placeholder={`استلم ${podWb.receiverName} — هوية...`} />
          </Field>
        </Modal>
      )}

      {/* Passenger Manifest Modal */}
      {manifestTrip && (
        <Modal
          size="lg"
          title={`كشف الركاب (Manifest) — ${manifestTrip.route} (${manifestTrip.busOrTruck})`}
          onClose={() => setManifestTripId(null)}
          footer={<Btn variant="ghost" onClick={() => setManifestTripId(null)}>إغلاق</Btn>}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-surface-2/40 p-3 sm:grid-cols-6">
              <Field label="مقعد #"><input type="number" min="1" className={`${inputCls} num`} value={paxSeat} onChange={(e) => setPaxSeat(e.target.value)} /></Field>
              <Field label="اسم الراكب *" className="col-span-2"><input className={inputCls} value={paxName} onChange={(e) => setPaxName(e.target.value)} /></Field>
              <Field label="الهاتف"><input className={inputCls} value={paxPhone} onChange={(e) => setPaxPhone(e.target.value)} dir="ltr" /></Field>
              <Field label="رقم الهوية"><input className={inputCls} value={paxIdNo} onChange={(e) => setPaxIdNo(e.target.value)} /></Field>
              <Field label="سعر التذكرة"><input type="number" min="0" className={`${inputCls} num`} value={paxFare} onChange={(e) => setPaxFare(e.target.value)} /></Field>
              <label className="col-span-2 flex items-center gap-2 font-semibold"><input type="checkbox" checked={paxPaid} onChange={(e) => setPaxPaid(e.target.checked)} />مدفوعة</label>
              <div className="col-span-2 flex justify-end sm:col-span-4">
                <Btn size="sm" variant="primary" onClick={handleAddPassenger}><Plus size={14} /> إضافة راكب</Btn>
              </div>
            </div>
            {(manifestTrip.passengers?.length ?? 0) === 0 ? (
              <p className="text-center text-muted">لم يُضف ركاب بعد.</p>
            ) : (
              <div className="divide-y divide-line">
                {(manifestTrip.passengers ?? []).map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 py-2">
                    <span><strong>مقعد {p.seatNo}</strong> — {p.name} {p.phone ? `(${p.phone})` : ""} {p.idNo ? `· هوية: ${p.idNo}` : ""}</span>
                    <div className="flex items-center gap-2">
                      <Badge tone={p.paid ? "green" : "amber"}>{p.paid ? "مدفوع" : "آجل"}</Badge>
                      <strong className="num">{money(p.fare)}</strong>
                      <button
                        type="button"
                        aria-label={`حذف راكب ${p.name}`}
                        onClick={() => {
                          const nextPax = (manifestTrip.passengers ?? []).filter((x) => x.id !== p.id);
                          persist({
                            ...state,
                            trips: state.trips.map((t) =>
                              t.id === manifestTrip.id ? { ...t, passengers: nextPax, seatsBooked: nextPax.length } : t,
                            ),
                          });
                        }}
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
        </Modal>
      )}

      {/* Printable Waybill */}
      {printWb && (
        <Modal title={`بوليصة شحن — ${printWb.waybillNo}`} onClose={() => setPrintWb(null)} footer={<Btn variant="primary" onClick={() => printModal()}><Printer size={14} /> طباعة البوليصة</Btn>}>
          <div id="auto-wb-print" className="space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
            <h3 className="border-b border-slate-300 pb-2 text-center text-base font-extrabold">{companyName} — بوليصة شحن ({printWb.waybillNo})</h3>
            <div className="grid grid-cols-2 gap-2">
              <div><strong>من فرع:</strong> {printWb.fromBranch}</div>
              <div><strong>إلى فرع:</strong> {printWb.toBranch}</div>
              <div><strong>المرسل:</strong> {printWb.senderName}</div>
              <div><strong>المستلم:</strong> {printWb.receiverName}</div>
              <div><strong>الوصف:</strong> {printWb.parcelDesc} ({printWb.weightKg} كجم)</div>
              <div><strong>الأجرة:</strong> {money(printWb.amount)} ({printWb.payMode === "prepaid" ? "مدفوع" : "COD"})</div>
            </div>
            <div className="flex justify-between pt-8 text-[11px] text-slate-600">
              <span>توقيع المرسل: ________________</span>
              <span>توقيع المستلم: ________________</span>
            </div>
          </div>
        </Modal>
      )}

      {/* Printable Trip Settlement */}
      {printTrip && (
        <Modal size="lg" title={`كشف تصفية رحلة — ${printTrip.route}`} onClose={() => setPrintTrip(null)} footer={<Btn variant="primary" onClick={() => printModal()}><Printer size={14} /> طباعة التصفية</Btn>}>
          {(() => {
            const s = computeTripSettlement(printTrip);
            const linkedWbs = state.waybills.filter((w) => w.tripId === printTrip.id && w.status !== "cancelled");
            return (
              <div id="auto-trip-print" className="space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
                <h3 className="border-b border-slate-300 pb-2 text-center text-base font-extrabold">{companyName} — كشف تصفية رحلة ({printTrip.route})</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div><strong>التاريخ:</strong> {printTrip.date}</div>
                  <div><strong>المركبة:</strong> {printTrip.busOrTruck}</div>
                  <div><strong>السائق:</strong> {printTrip.driverName}</div>
                  <div><strong>إيراد التذاكر:</strong> {money(printTrip.ticketRevenue)}</div>
                  <div><strong>إيراد الشحن:</strong> {money(printTrip.cargoRevenue)}</div>
                  <div><strong>إجمالي المصاريف:</strong> {money(s.totalExpenses)}</div>
                </div>
                <div className="text-sm font-extrabold">صافي ربح الرحلة: {money(s.netProfit)}</div>
                {linkedWbs.length > 0 && (
                  <div className="border-t border-slate-200 pt-2">
                    <strong className="block mb-1">بيان الحمولة (Cargo Manifest):</strong>
                    {linkedWbs.map((w) => (
                      <div key={w.id} className="flex justify-between py-0.5">
                        <span>{w.waybillNo} — {w.receiverName} ({w.parcelDesc})</span>
                        <span>{money(w.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}
