"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Printer,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import {
  EVENT_SLOT_LABELS,
  SETTLEMENT_METHOD_LABELS,
  buildEventCancellationRefundEntryInput,
  buildEventDepositEntryInput,
  buildEventExpenseEntryInput,
  buildEventSettlementEntryInput,
  buildMonthCalendarDays,
  buildStarterHalls,
  computeEventContractSummary,
  hasEventBookingConflict,
  type EventBookingRecord,
  type EventSlot,
  type HallRecord,
  type HospitalityOpsState,
  type SettlementMethod,
} from "@/lib/hospitality-ops";
import { SummaryTile, makeId } from "./shared";

const WEEKDAYS_AR = ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export function EventHallTab({
  state,
  persist,
  today,
}: {
  state: HospitalityOpsState;
  persist: (next: HospitalityOpsState) => void;
  today: string;
}) {
  const { company, parties, submitEntry, money, toast } = useApp();
  const [subView, setSubView] = useState<"bookings" | "calendar" | "halls">("bookings");

  // Hall CRUD state
  const [hallName, setHallName] = useState("");
  const [hallCap, setHallCap] = useState("");
  const [hallPrice, setHallPrice] = useState("");
  const [hallLoc, setHallLoc] = useState("");

  // Booking / BEO form (NO hardcoded fake prices!)
  const [evHallId, setEvHallId] = useState("");
  const [evDate, setEvDate] = useState(today);
  const [evEndDate, setEvEndDate] = useState("");
  const [evSlot, setEvSlot] = useState<EventSlot>("evening");
  const [evClient, setEvClient] = useState("");
  const [evPhone, setEvPhone] = useState("");
  const [evGuests, setEvGuests] = useState("");
  const [evLayout, setEvLayout] = useState("");
  const [evSupervisor, setEvSupervisor] = useState("");
  const [evBase, setEvBase] = useState("");
  const [evAddons, setEvAddons] = useState("");
  const [evAddonsDesc, setEvAddonsDesc] = useState("");
  const [evBeoNotes, setEvBeoNotes] = useState("");
  const [evTaxRate, setEvTaxRate] = useState("");
  const [evPaid, setEvPaid] = useState("");
  const [evPayMethod, setEvPayMethod] = useState<SettlementMethod>("cash");

  // Active booking modals: payment, expense, settle, cancel, print
  const [payModal, setPayModal] = useState<EventBookingRecord | null>(null);
  const [instAmt, setInstAmt] = useState("");
  const [instMethod, setInstMethod] = useState<SettlementMethod>("cash");
  const [instNote, setInstNote] = useState("");

  const [expModal, setExpModal] = useState<EventBookingRecord | null>(null);
  const [expCat, setExpCat] = useState("كهرباء ومولدات");
  const [expAmt, setExpAmt] = useState("");
  const [expMethod, setExpMethod] = useState<SettlementMethod>("cash");

  const [settleModal, setSettleModal] = useState<EventBookingRecord | null>(null);
  const [settleMethod, setSettleMethod] = useState<SettlementMethod>("cash");
  const [settlePartyId, setSettlePartyId] = useState("");

  const [cancelModal, setCancelModal] = useState<EventBookingRecord | null>(null);
  const [refundAmt, setRefundAmt] = useState("");
  const [refundMethod, setRefundMethod] = useState<SettlementMethod>("cash");

  const [printContract, setPrintContract] = useState<EventBookingRecord | null>(null);

  // Monthly calendar state
  const initDt = new Date(`${today}T00:00:00`);
  const [calYear, setCalYear] = useState(initDt.getFullYear());
  const [calMonth, setCalMonth] = useState(initDt.getMonth());
  const [calHallFilter, setCalHallFilter] = useState("all");

  const customers = useMemo(() => parties.filter((p) => p.kind === "customer"), [parties]);
  const selectedHall = state.halls.find((h) => h.id === evHallId) ?? state.halls[0] ?? null;

  const conflict = useMemo(
    () => hasEventBookingConflict(state.eventBookings, evDate, evSlot, undefined, selectedHall?.id, evEndDate || undefined),
    [state.eventBookings, evDate, evSlot, selectedHall?.id, evEndDate],
  );
  const previewContract = useMemo(
    () =>
      computeEventContractSummary({
        basePrice: Number(evBase) || 0,
        addonsPrice: Number(evAddons) || 0,
        paidAmount: Number(evPaid) || 0,
        eventExpenses: 0,
        taxRate: Number(evTaxRate) || 0,
      }),
    [evBase, evAddons, evPaid, evTaxRate],
  );

  const calDays = useMemo(() => buildMonthCalendarDays(calYear, calMonth), [calYear, calMonth]);
  const leadingBlanks = calDays[0]?.weekday ?? 0;

  const addHall = () => {
    if (!hallName.trim()) {
      toast("warn", "أدخل اسم القاعة أو الصالة.");
      return;
    }
    const next: HallRecord = {
      id: makeId("HALL"),
      name: hallName.trim(),
      capacity: Math.max(10, Math.floor(Number(hallCap) || 100)),
      defaultBasePrice: Number(hallPrice) || 0,
      location: hallLoc.trim() || undefined,
    };
    persist({ ...state, halls: [...state.halls, next] });
    setEvHallId(next.id);
    setHallName(""); setHallCap(""); setHallPrice(""); setHallLoc("");
    toast("success", `تمت إضافة ${next.name}`);
  };

  const addEventBooking = () => {
    if (!evClient.trim()) {
      toast("warn", "أدخل اسم صاحب المناسبة.");
      return;
    }
    if ((Number(evBase) || 0) <= 0 && (Number(evAddons) || 0) <= 0) {
      toast("warn", "أدخل قيمة إيجار القاعة أو الباقة.");
      return;
    }
    if (conflict) {
      toast("error", "تعارض في الحجز!", `التاريخ محجوز مسبقاً باسم: ${conflict.clientName}`);
      return;
    }
    const deposit = Number(evPaid) || 0;
    let depEntryNo: string | undefined;
    if (deposit > 0) {
      const depEntry = buildEventDepositEntryInput({
        date: today,
        clientName: evClient.trim(),
        hallName: selectedHall?.name,
        amount: deposit,
        paymentMethod: evPayMethod,
        label: "عربون حجز قاعة",
        baseCurrency: company.baseCurrency,
      });
      if (depEntry) {
        const res = submitEntry(depEntry, "post");
        if (!res.ok) {
          toast("error", "تعذر ترحيل سند العربون", res.errors.join(" — "));
          return;
        }
        depEntryNo = res.entry?.no;
      }
    }
    const contractNo = `EV-${new Date().getFullYear()}-${String(state.eventBookings.length + 1).padStart(3, "0")}`;
    const rec: EventBookingRecord = {
      id: makeId("EV"),
      contractNo,
      hallId: selectedHall?.id,
      hallName: selectedHall?.name,
      eventDate: evDate,
      endDate: evEndDate && evEndDate >= evDate ? evEndDate : undefined,
      slot: evSlot,
      clientName: evClient.trim(),
      phone: evPhone.trim(),
      guestCount: Number(evGuests) || undefined,
      layoutStyle: evLayout.trim() || undefined,
      supervisor: evSupervisor.trim() || undefined,
      basePrice: Number(evBase) || 0,
      addonsPrice: Number(evAddons) || 0,
      addonsDesc: evAddonsDesc.trim(),
      beoNotes: evBeoNotes.trim() || undefined,
      taxRate: Number(evTaxRate) || 0,
      paidAmount: deposit,
      eventExpenses: 0,
      payments: deposit > 0 ? [{ id: makeId("PAY"), date: today, amount: deposit, method: evPayMethod, note: "عربون التعاقد", entryNo: depEntryNo }] : [],
      expenses: [],
      status: "booked",
    };
    persist({ ...state, eventBookings: [rec, ...state.eventBookings] });
    setEvClient(""); setEvPhone(""); setEvGuests(""); setEvLayout(""); setEvSupervisor("");
    setEvBase(""); setEvAddons(""); setEvAddonsDesc(""); setEvBeoNotes(""); setEvPaid(""); setEvEndDate("");
    toast("success", depEntryNo ? `تم تثبيت العقد ${contractNo} وترحيل العربون (#${depEntryNo})` : `تم تثبيت العقد ${contractNo}`);
  };

  const addInstallment = () => {
    if (!payModal) return;
    const amt = Number(instAmt) || 0;
    if (amt <= 0) { toast("warn", "أدخل مبلغ الدفعة."); return; }
    const entryInp = buildEventDepositEntryInput({
      date: today,
      clientName: payModal.clientName,
      hallName: payModal.hallName,
      amount: amt,
      paymentMethod: instMethod,
      label: instNote.trim() || "دفعة عقد قاعة",
      baseCurrency: company.baseCurrency,
    });
    let entryNo: string | undefined;
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) { toast("error", "تعذر ترحيل الدفعة", res.errors.join(" — ")); return; }
      entryNo = res.entry?.no;
    }
    const payRec = { id: makeId("PAY"), date: today, amount: amt, method: instMethod, note: instNote.trim() || "دفعة إضافية", entryNo };
    persist({
      ...state,
      eventBookings: state.eventBookings.map((b) => {
        if (b.id !== payModal.id) return b;
        const payments = [...(b.payments ?? []), payRec];
        const paidAmount = payments.reduce((s, p) => s + p.amount, 0);
        return { ...b, payments, paidAmount };
      }),
    });
    setPayModal(null); setInstAmt(""); setInstNote("");
    toast("success", entryNo ? `تم تسجيل الدفعة وترحيل القيد (#${entryNo})` : "تم تسجيل الدفعة");
  };

  const addExpense = () => {
    if (!expModal) return;
    const amt = Number(expAmt) || 0;
    if (amt <= 0) { toast("warn", "أدخل مبلغ المصروف."); return; }
    const entryInp = buildEventExpenseEntryInput({
      date: today,
      clientName: expModal.clientName,
      category: expCat,
      amount: amt,
      paymentMethod: expMethod,
      baseCurrency: company.baseCurrency,
    });
    let entryNo: string | undefined;
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) { toast("error", "تعذر ترحيل المصروف", res.errors.join(" — ")); return; }
      entryNo = res.entry?.no;
    }
    const expRec = { id: makeId("EXP"), date: today, category: expCat, amount: amt, method: expMethod, entryNo };
    persist({
      ...state,
      eventBookings: state.eventBookings.map((b) => {
        if (b.id !== expModal.id) return b;
        const expenses = [...(b.expenses ?? []), expRec];
        const eventExpenses = expenses.reduce((s, e) => s + e.amount, 0);
        return { ...b, expenses, eventExpenses };
      }),
    });
    setExpModal(null); setExpAmt("");
    toast("success", entryNo ? `تم قيد مصروف الحفل (#${entryNo})` : "تم تسجيل المصروف");
  };

  const settleBooking = () => {
    if (!settleModal) return;
    const sum = computeEventContractSummary(settleModal);
    const entryInp = buildEventSettlementEntryInput({
      date: today,
      clientName: settleModal.clientName,
      hallName: settleModal.hallName,
      subtotal: sum.subtotal,
      taxAmount: sum.taxAmount,
      paidDeposits: sum.paidAmount,
      paymentMethod: settleMethod,
      partyId: settlePartyId || undefined,
      baseCurrency: company.baseCurrency,
    });
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) { toast("error", "تعذر تصفية العقد", res.errors.join(" — ")); return; }
      toast("success", `تم إتمام الحفل وترحيل الإيراد والتصفية (#${res.entry?.no ?? ""})`);
    }
    persist({
      ...state,
      eventBookings: state.eventBookings.map((b) =>
        b.id === settleModal.id ? { ...b, status: "completed", settledAt: today } : b,
      ),
    });
    setSettleModal(null);
  };

  const confirmCancelBooking = () => {
    if (!cancelModal) return;
    const refund = Number(refundAmt) || 0;
    if (refund > 0) {
      const entryInp = buildEventCancellationRefundEntryInput({
        date: today,
        clientName: cancelModal.clientName,
        refundAmount: refund,
        paymentMethod: refundMethod,
        baseCurrency: company.baseCurrency,
      });
      if (entryInp) {
        const res = submitEntry(entryInp, "post");
        if (!res.ok) { toast("error", "تعذر ترحيل استرداد العربون", res.errors.join(" — ")); return; }
      }
    }
    persist({
      ...state,
      eventBookings: state.eventBookings.map((b) =>
        b.id === cancelModal.id ? { ...b, status: "cancelled", refundAmount: refund } : b,
      ),
    });
    setCancelModal(null); setRefundAmt("");
    toast("info", "تم إلغاء الحجز وتوثيق التسوية");
  };

  const activeBookingsCount = state.eventBookings.filter((b) => b.status === "booked").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface-2/60 p-1">
          <button type="button" onClick={() => setSubView("bookings")} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${subView === "bookings" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}>
            العقود و BEO ({activeBookingsCount})
          </button>
          <button type="button" onClick={() => setSubView("calendar")} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${subView === "calendar" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}>
            التقويم الشهري
          </button>
          <button type="button" onClick={() => setSubView("halls")} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${subView === "halls" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}>
            القاعات ({state.halls.length})
          </button>
        </div>
      </div>

      {/* VIEW 1: BEO CONTRACT BOOKINGS */}
      {subView === "bookings" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <CalendarCheck size={16} className="text-purple-700" /> عقد حجز وأمر تجهيز مناسبة (BEO)
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {state.halls.length > 0 && (
                <Field label="القاعة / الصالة" className="col-span-2">
                  <select
                    value={selectedHall?.id || ""}
                    onChange={(e) => {
                      setEvHallId(e.target.value);
                      const h = state.halls.find((x) => x.id === e.target.value);
                      if (h && !evBase && h.defaultBasePrice > 0) setEvBase(String(h.defaultBasePrice));
                    }}
                    className={`${inputCls} h-9 text-xs`}
                  >
                    {state.halls.map((h) => <option key={h.id} value={h.id}>{h.name} (سعة {h.capacity})</option>)}
                  </select>
                </Field>
              )}
              <Field label="تاريخ البداية"><input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="تاريخ النهاية (متعدد الأيام)"><input type="date" value={evEndDate} min={evDate} onChange={(e) => setEvEndDate(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="الفترة">
                <select value={evSlot} onChange={(e) => setEvSlot(e.target.value as EventSlot)} className={`${inputCls} h-9 text-xs`}>
                  <option value="afternoon">مقيل / غداء</option>
                  <option value="evening">سهرة / عشاء</option>
                  <option value="full_day">يوم كامل</option>
                </select>
              </Field>
              <Field label="عدد الضيوف المتوقع"><input type="number" min="0" value={evGuests} onChange={(e) => setEvGuests(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="صاحب المناسبة"><input value={evClient} onChange={(e) => setEvClient(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="رقم الهاتف"><input value={evPhone} onChange={(e) => setEvPhone(e.target.value)} className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="إيجار القاعة"><input type="number" min="0" value={evBase} onChange={(e) => setEvBase(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="الباقة والإضافات"><input type="number" min="0" value={evAddons} onChange={(e) => setEvAddons(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="وصف الإضافات" className="col-span-2"><input value={evAddonsDesc} onChange={(e) => setEvAddonsDesc(e.target.value)} placeholder="كوشة، صوتيات، ضيافة..." className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="ترتيب الصالة"><input value={evLayout} onChange={(e) => setEvLayout(e.target.value)} placeholder="مأدبة، مسرح، طاولات دائرية" className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="مشرف الحفل"><input value={evSupervisor} onChange={(e) => setEvSupervisor(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="ضريبة %"><input type="number" min="0" value={evTaxRate} onChange={(e) => setEvTaxRate(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="العربون المدفوع الآن"><input type="number" min="0" value={evPaid} onChange={(e) => setEvPaid(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="طريقة قبض العربون" className="col-span-2">
                <select value={evPayMethod} onChange={(e) => setEvPayMethod(e.target.value as SettlementMethod)} className={`${inputCls} h-9 text-xs`}>
                  <option value="cash">{SETTLEMENT_METHOD_LABELS.cash}</option>
                  <option value="bank">{SETTLEMENT_METHOD_LABELS.bank}</option>
                </select>
              </Field>
              <Field label="ملاحظات أمر التجهيز (BEO)" className="col-span-2"><input value={evBeoNotes} onChange={(e) => setEvBeoNotes(e.target.value)} placeholder="مواعيد الفتح، المولدات، تعليمات خاصة" className={`${inputCls} h-9 text-xs`} /></Field>
            </div>
            {conflict && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-800">
                <AlertTriangle size={14} /> تعارض حجز! {conflict.hallName ? `${conflict.hallName} ` : ""}محجوزة مسبقاً ({EVENT_SLOT_LABELS[conflict.slot]}) باسم: {conflict.clientName}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <SummaryTile label="إجمالي العقد" value={money(previewContract.contractTotal)} tone="blue" />
              <SummaryTile label="العربون" value={money(previewContract.paidAmount)} tone="ok" />
              <SummaryTile label="المتبقي" value={money(previewContract.remaining)} tone="amber" />
            </div>
            <Btn variant="primary" disabled={Boolean(conflict)} onClick={addEventBooking} className="w-full justify-center">
              <Plus size={15} /> تثبيت العقد وترحيل العربون
            </Btn>
          </div>

          {/* Bookings List */}
          <div className="surface-card space-y-2.5 p-4 sm:p-5 h-fit">
            <h3 className="text-sm font-extrabold text-navy-900">سجل عقود الحجوزات ({state.eventBookings.length})</h3>
            {state.eventBookings.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted">لا توجد حجوزات قاعات مسجلة بعد.</p>
            ) : (
              <div className="space-y-3">
                {state.eventBookings.map((b) => {
                  const s = computeEventContractSummary(b);
                  const statusLabel = b.status === "completed" ? "مكتمل ومرحل" : b.status === "cancelled" ? "ملغى" : "محجوز";
                  const statusCls = b.status === "completed" ? "text-emerald-700" : b.status === "cancelled" ? "text-rose-700" : "text-blue-700";
                  return (
                    <div key={b.id} className="rounded-xl border border-line bg-surface-2/30 p-3.5 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-extrabold text-navy-900">{b.clientName}</span>
                          {b.contractNo && <span className="mr-1.5 num text-[11px] text-muted">#{b.contractNo}</span>}
                        </div>
                        <span className={`font-bold ${statusCls}`}>{statusLabel}</span>
                      </div>
                      <div className="text-[11px] text-muted">
                        {b.hallName ? `${b.hallName} · ` : ""}<span className="num">{b.eventDate}{b.endDate ? ` ← ${b.endDate}` : ""}</span> · {EVENT_SLOT_LABELS[b.slot]}
                        {b.guestCount ? ` · ${b.guestCount} ضيف` : ""}
                      </div>
                      {b.addonsDesc && <div className="text-[11px] text-sub">{b.addonsDesc}</div>}
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface p-2 text-[11px] border border-line">
                        <div>المدفوع: <strong className="num text-emerald-700">{money(s.paidAmount)}</strong></div>
                        <div>المتبقي: <strong className="num text-amber-700">{money(s.remaining)}</strong></div>
                        <div>صافي الربح: <strong className="num text-navy-900">{money(s.netProfit)}</strong></div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Btn size="sm" onClick={() => setPrintContract(b)}><Printer size={13} /> عقد و BEO</Btn>
                        {b.status === "booked" && (
                          <>
                            <Btn size="sm" onClick={() => { setPayModal(b); setInstAmt(""); setInstNote(""); }}><Wallet size={13} /> + دفعة</Btn>
                            <Btn size="sm" onClick={() => { setExpModal(b); setExpAmt(""); }}>+ مصروف</Btn>
                            <Btn size="sm" variant="primary" onClick={() => setSettleModal(b)}><CheckCircle2 size={13} /> تصفية وإتمام</Btn>
                            <button type="button" onClick={() => { setCancelModal(b); setRefundAmt(String(s.paidAmount)); }} className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
                              <XCircle size={13} /> إلغاء
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: MONTHLY CALENDAR */}
      {subView === "calendar" && (
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button type="button" aria-label="الشهر السابق" onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear((y) => y - 1); } else setCalMonth((m) => m - 1); }} className="rounded-lg border border-line p-1.5 hover:bg-surface-2"><ChevronRight size={14} /></button>
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-navy-900">
                <Calendar size={15} className="text-accent" /> {MONTHS_AR[calMonth]} <span className="num">{calYear}</span>
              </h3>
              <button type="button" aria-label="الشهر التالي" onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear((y) => y + 1); } else setCalMonth((m) => m + 1); }} className="rounded-lg border border-line p-1.5 hover:bg-surface-2"><ChevronLeft size={14} /></button>
            </div>
            {state.halls.length > 0 && (
              <div className="w-44 shrink-0">
                <select value={calHallFilter} onChange={(e) => setCalHallFilter(e.target.value)} aria-label="تصفية القاعة" className={`${inputCls} h-8 text-xs`}>
                  <option value="all">جميع القاعات</option>
                  {state.halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-muted">
            {WEEKDAYS_AR.map((d) => <div key={d} className="py-1">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: leadingBlanks }).map((_, i) => <div key={`b-${i}`} />)}
            {calDays.map((cd) => {
              const hits = state.eventBookings.filter((b) => {
                if (b.status === "cancelled") return false;
                if (calHallFilter !== "all" && b.hallId && b.hallId !== calHallFilter) return false;
                const end = b.endDate && b.endDate >= b.eventDate ? b.endDate : b.eventDate;
                return cd.dateStr >= b.eventDate && cd.dateStr <= end;
              });
              return (
                <button
                  key={cd.dateStr}
                  type="button"
                  onClick={() => { setEvDate(cd.dateStr); setSubView("bookings"); }}
                  className={`min-h-[64px] rounded-xl border p-1.5 text-right text-[11px] transition ${
                    hits.length > 0 ? "border-purple-300 bg-purple-50/70" : "border-line bg-surface hover:border-accent/50"
                  }`}
                >
                  <div className="num font-bold text-navy-900">{cd.day}</div>
                  {hits.slice(0, 2).map((h) => (
                    <div key={h.id} className="mt-0.5 truncate text-[9.5px] font-bold text-purple-900">
                      {h.clientName}
                    </div>
                  ))}
                  {hits.length > 2 && <div className="text-[9px] text-purple-700">+{hits.length - 2} أخرى</div>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: MULTI-HALL CRUD */}
      {subView === "halls" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Building2 size={16} className="text-accent" /> إضافة قاعة / صالة
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="اسم القاعة" className="col-span-2"><input value={hallName} onChange={(e) => setHallName(e.target.value)} placeholder="مثال: قاعة الماسة" className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="السعة (ضيوف)"><input type="number" min="10" value={hallCap} onChange={(e) => setHallCap(e.target.value)} placeholder="300" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="السعر الافتراضي"><input type="number" min="0" value={hallPrice} onChange={(e) => setHallPrice(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="الموقع / الدور" className="col-span-2"><input value={hallLoc} onChange={(e) => setHallLoc(e.target.value)} placeholder="الدور الأرضي / جناح النساء" className={`${inputCls} h-9 text-xs`} /></Field>
            </div>
            <div className="flex gap-2">
              <Btn variant="primary" onClick={addHall} className="flex-1 justify-center">+ إضافة القاعة</Btn>
              {state.halls.length === 0 && (
                <Btn onClick={() => persist({ ...state, halls: buildStarterHalls(company.baseCurrency) })}>قالب بداية</Btn>
              )}
            </div>
          </div>
          <div className="surface-card space-y-2.5 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">القاعات المسجلة ({state.halls.length})</h3>
            {state.halls.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">أضف قاعاتك لمنع التعارض لكل قاعة على حدة.</p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {state.halls.map((h) => (
                  <div key={h.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-bold text-navy-900">{h.name}</div>
                      <div className="text-[11px] text-muted">سعة <span className="num">{h.capacity}</span> ضيف · {h.location || "—"} · <span className="num">{money(h.defaultBasePrice)}</span></div>
                    </div>
                    <button type="button" aria-label={`حذف ${h.name}`} onClick={() => persist({ ...state, halls: state.halls.filter((x) => x.id !== h.id) })} className="text-muted hover:text-bad">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Installment Modal */}
      {payModal && (
        <Modal title="تسجيل دفعة / قسط حجز" subtitle={payModal.clientName} onClose={() => setPayModal(null)} size="sm" footer={<><Btn onClick={() => setPayModal(null)}>إلغاء</Btn><Btn variant="primary" onClick={addInstallment}>ترحيل الدفعة</Btn></>}>
          <div className="space-y-2.5">
            <Field label="مبلغ الدفعة"><input type="number" min="0" value={instAmt} onChange={(e) => setInstAmt(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="طريقة القبض">
              <select value={instMethod} onChange={(e) => setInstMethod(e.target.value as SettlementMethod)} className={inputCls}>
                <option value="cash">{SETTLEMENT_METHOD_LABELS.cash}</option>
                <option value="bank">{SETTLEMENT_METHOD_LABELS.bank}</option>
              </select>
            </Field>
            <Field label="البيان"><input value={instNote} onChange={(e) => setInstNote(e.target.value)} placeholder="دفعة ثانية قبل الحفل" className={inputCls} /></Field>
          </div>
        </Modal>
      )}

      {/* Expense Modal */}
      {expModal && (
        <Modal title="تسجيل مصروف حفل" subtitle={expModal.clientName} onClose={() => setExpModal(null)} size="sm" footer={<><Btn onClick={() => setExpModal(null)}>إلغاء</Btn><Btn variant="primary" onClick={addExpense}>ترحيل المصروف</Btn></>}>
          <div className="space-y-2.5">
            <Field label="بند المصروف">
              <select value={expCat} onChange={(e) => setExpCat(e.target.value)} className={inputCls}>
                <option value="كهرباء ومولدات">كهرباء ومولدات</option>
                <option value="ضيافة وبوفيه">ضيافة وبوفيه</option>
                <option value="عمال وتنظيم">عمال وتنظيم</option>
                <option value="تنظيف وتجهيز">تنظيف وتجهيز</option>
                <option value="صوتيات وإضاءة">صوتيات وإضاءة</option>
                <option value="مصروفات أخرى">مصروفات أخرى</option>
              </select>
            </Field>
            <Field label="المبلغ"><input type="number" min="0" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="طريقة الصرف">
              <select value={expMethod} onChange={(e) => setExpMethod(e.target.value as SettlementMethod)} className={inputCls}>
                <option value="cash">{SETTLEMENT_METHOD_LABELS.cash}</option>
                <option value="bank">{SETTLEMENT_METHOD_LABELS.bank}</option>
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {/* Settle Event Modal */}
      {settleModal && (
        <Modal title="إتمام الحفل وترحيل الإيراد" subtitle={settleModal.clientName} onClose={() => setSettleModal(null)} size="sm" footer={<><Btn onClick={() => setSettleModal(null)}>إلغاء</Btn><Btn variant="primary" onClick={settleBooking}>تصفية وترحيل القيد</Btn></>}>
          {(() => {
            const s = computeEventContractSummary(settleModal);
            return (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl bg-surface-2/60 p-3 space-y-1">
                  <div className="flex justify-between"><span>إجمالي العقد:</span><strong className="num">{money(s.contractTotal)}</strong></div>
                  <div className="flex justify-between"><span>الدفعات السابقة (2102):</span><strong className="num">{money(s.paidAmount)}</strong></div>
                  <div className="flex justify-between border-t border-line pt-1 font-extrabold text-emerald-700"><span>المتبقي للتصفية:</span><span className="num">{money(s.remaining)}</span></div>
                </div>
                <Field label="طريقة تحصيل المتبقي">
                  <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value as SettlementMethod)} className={inputCls}>
                    {(["cash", "bank", "credit"] as SettlementMethod[]).map((m) => <option key={m} value={m}>{SETTLEMENT_METHOD_LABELS[m]}</option>)}
                  </select>
                </Field>
                {settleMethod === "credit" && (
                  <Field label="العميل">
                    <select value={settlePartyId} onChange={(e) => setSettlePartyId(e.target.value)} className={inputCls}>
                      <option value="">اختر العميل</option>
                      {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                )}
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Cancel & Refund Modal */}
      {cancelModal && (
        <Modal title="إلغاء عقد حجز" subtitle={cancelModal.clientName} onClose={() => setCancelModal(null)} size="sm" footer={<><Btn onClick={() => setCancelModal(null)}>تراجع</Btn><Btn variant="danger" onClick={confirmCancelBooking}>تأكيد الإلغاء</Btn></>}>
          <div className="space-y-2.5 text-xs">
            <p className="text-muted">أدخل مبلغ العربون المسترد للعميل لترحيل قيد رد أمانات (2102 مدين / صندوق أو بنك دائن)، أو صفراً لعدم الاسترداد.</p>
            <Field label="المبلغ المسترد"><input type="number" min="0" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="حساب الاسترداد">
              <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as SettlementMethod)} className={inputCls}>
                <option value="cash">{SETTLEMENT_METHOD_LABELS.cash}</option>
                <option value="bank">{SETTLEMENT_METHOD_LABELS.bank}</option>
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {/* Printable Official Contract & BEO Modal */}
      {printContract && (() => {
        const s = computeEventContractSummary(printContract);
        return (
          <Modal title={`عقد حجز وأمر تجهيز ${printContract.contractNo || ""}`} onClose={() => setPrintContract(null)} size="md" footer={<><Btn onClick={() => setPrintContract(null)}>إغلاق</Btn><Btn variant="primary" onClick={() => printModal(false)}><Printer size={14} /> طباعة العقد</Btn></>}>
            <div className="space-y-3 rounded-xl border border-line bg-white p-5 text-xs text-slate-900">
              <div className="flex items-start justify-between border-b border-slate-300 pb-2.5">
                <div>
                  <div className="text-base font-black">{company.name}</div>
                  <div className="text-slate-600">عقد حجز قاعة وأمر تجهيز مناسبة (BEO)</div>
                </div>
                <div className="num text-left text-slate-700">
                  <div>{printContract.contractNo || printContract.id}</div>
                  <div>{printContract.eventDate}{printContract.endDate ? ` ← ${printContract.endDate}` : ""}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>صاحب المناسبة: <strong>{printContract.clientName}</strong></div>
                <div>الهاتف: <span className="num">{printContract.phone || "—"}</span></div>
                <div>القاعة: {printContract.hallName || "القاعة الرئيسية"}</div>
                <div>الفترة: {EVENT_SLOT_LABELS[printContract.slot]}</div>
                <div>الضيوف: <span className="num">{printContract.guestCount || "—"}</span></div>
                <div>الترتيب: {printContract.layoutStyle || "—"}</div>
                <div>المشرف: {printContract.supervisor || "—"}</div>
                <div>الباقة والإضافات: {printContract.addonsDesc || "—"}</div>
              </div>
              {printContract.beoNotes && <div className="rounded bg-slate-100 p-2"><strong>تعليمات التجهيز:</strong> {printContract.beoNotes}</div>}
              <div className="grid grid-cols-3 gap-2 border-t border-b border-slate-300 py-2 font-bold">
                <div>إجمالي العقد: <span className="num">{money(s.contractTotal)}</span></div>
                <div>المدفوع: <span className="num">{money(s.paidAmount)}</span></div>
                <div>المتبقي: <span className="num">{money(s.remaining)}</span></div>
              </div>
              {(printContract.payments ?? []).length > 0 && (
                <div>
                  <div className="font-bold mb-1">سجل الدفعات:</div>
                  {(printContract.payments ?? []).map((p) => (
                    <div key={p.id} className="flex justify-between text-[11px] border-b border-slate-100 py-0.5">
                      <span><span className="num">{p.date}</span> · {p.note || "دفعة"}</span>
                      <span className="num">{money(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4 pt-6 text-center text-[11px] text-slate-600">
                <div>توقيع إدارة القاعة<br />__________________</div>
                <div>توقيع صاحب المناسبة<br />__________________</div>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
