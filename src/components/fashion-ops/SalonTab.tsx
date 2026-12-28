"use client";

import { useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, MessageCircle, Plus, Printer, Scissors, Trash2, Users } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import { buildWhatsAppUrl } from "@/lib/app-prefs";
import {
  aggregateSalonStaffDues,
  buildSalonAppointmentDepositEntryInput,
  buildSalonAppointmentRefundEntryInput,
  buildSalonConsumableEntryInput,
  buildSalonInvoiceEntryInput,
  buildSalonStaffSettlementEntryInput,
  computeSalonCommissionSplit,
  hasSalonAppointmentConflict,
  type FashionPaymentMethod,
  type SalonInvoiceLine,
  type SalonServiceItem,
} from "@/lib/fashion-ops";
import type { FashionTabProps } from "./FashionOpsManager";
import { PaymentControls, makeFashionId } from "./FashionShared";

export function SalonTab({ state, persist, today, cur, rate, customers, whatsappCountryCode, companyName, money, submitEntry, toast }: FashionTabProps) {
  const [selectedStaff, setSelectedStaff] = useState("");
  const [cartLines, setCartLines] = useState<{ serviceId: string; name: string; staffName: string; price: number; pct: number }[]>([]);
  const [tipAmount, setTipAmount] = useState("0");
  const [invMethod, setInvMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [invPartyId, setInvPartyId] = useState("");
  const [settleMethod, setSettleMethod] = useState<"cash" | "bank">(cur === "YER" ? "cash" : "bank");

  // Staff CRUD
  const [staffName, setStaffName] = useState("");
  const [staffRole, setStaffRole] = useState("حلاق / مختص");
  const [staffPct, setStaffPct] = useState("45");

  // Service CRUD
  const [svcName, setSvcName] = useState("");
  const [svcKind, setSvcKind] = useState<SalonServiceItem["kind"]>("service");
  const [svcPrice, setSvcPrice] = useState("");
  const [svcPct, setSvcPct] = useState("45");
  const [svcDur, setSvcDur] = useState("30");

  // Appointments
  const [apptCust, setApptCust] = useState("");
  const [apptPhone, setApptPhone] = useState("");
  const [apptDate, setApptDate] = useState(today);
  const [apptTime, setApptTime] = useState("18:00");
  const [apptDur, setApptDur] = useState("45");
  const [apptChair, setApptChair] = useState("");
  const [apptService, setApptService] = useState("");
  const [apptDeposit, setApptDeposit] = useState("");
  const [apptMethod, setApptMethod] = useState<"cash" | "bank">(cur === "YER" ? "cash" : "bank");

  // Consumables
  const [consName, setConsName] = useState("");
  const [consCost, setConsCost] = useState("");
  const [consMethod, setConsMethod] = useState<"cash" | "bank">(cur === "YER" ? "cash" : "bank");

  const [printReceipt, setPrintReceipt] = useState<{ lines: SalonInvoiceLine[]; total: number; tip: number; entryNo?: string } | null>(null);

  const activeStaff = state.salonStaff.filter((s) => s.active);
  const currentStaffObj = activeStaff.find((s) => s.name === selectedStaff) ?? activeStaff[0];
  const staffDues = useMemo(() => aggregateSalonStaffDues(state.salonInvoices), [state.salonInvoices]);
  const cartTotal = round2(cartLines.reduce((s, c) => s + c.price, 0));

  const handleAddStaff = () => {
    if (!staffName.trim()) {
      toast("error", "أدخل اسم الموظف.");
      return;
    }
    persist({
      ...state,
      salonStaff: [
        {
          id: makeFashionId("ST"),
          name: staffName.trim(),
          role: staffRole.trim() || "مختص",
          defaultCommissionPct: Math.max(0, Math.min(100, Number(staffPct) || 0)),
          active: true,
        },
        ...state.salonStaff,
      ],
    });
    if (!selectedStaff) setSelectedStaff(staffName.trim());
    setStaffName("");
    toast("success", "تمت إضافة الموظف.");
  };

  const handleAddService = () => {
    const price = round2(Number(svcPrice) || 0);
    if (!svcName.trim() || price <= 0) {
      toast("error", "أدخل اسم الخدمة/الباقة والسعر.");
      return;
    }
    persist({
      ...state,
      salonServices: [
        {
          id: makeFashionId("SS"),
          name: svcName.trim(),
          kind: svcKind,
          price,
          defaultCommissionPct: Math.max(0, Math.min(100, Number(svcPct) || 0)),
          durationMin: Math.max(10, Number(svcDur) || 30),
        },
        ...state.salonServices,
      ],
    });
    setSvcName("");
    setSvcPrice("");
    toast("success", "تمت إضافة الخدمة إلى قائمة الصالون.");
  };

  const addServiceToCart = (id: string) => {
    const svc = state.salonServices.find((x) => x.id === id);
    if (!svc) return;
    if (!currentStaffObj) {
      toast("error", "أضف موظفاً واحداً على الأقل لتخصيص الخدمة والنسبة.");
      return;
    }
    setCartLines((prev) => [
      ...prev,
      {
        serviceId: svc.id,
        name: svc.name,
        staffName: currentStaffObj.name,
        price: svc.price,
        pct: svc.defaultCommissionPct || currentStaffObj.defaultCommissionPct,
      },
    ]);
  };

  const handleCheckoutSalon = () => {
    if (cartLines.length === 0) {
      toast("error", "أضف خدمة واحدة على الأقل إلى الفاتورة.");
      return;
    }
    if (invMethod === "credit" && !invPartyId) {
      toast("error", "اختر العميل لبيع الآجل.");
      return;
    }
    const tip = round2(Math.max(0, Number(tipAmount) || 0));
    const created: SalonInvoiceLine[] = cartLines.map((line, i) => {
      const split = computeSalonCommissionSplit(line.price, line.pct);
      return {
        id: makeFashionId("SI"),
        date: today,
        serviceName: line.name,
        staffName: line.staffName,
        price: line.price,
        tipAmount: i === 0 ? tip : 0,
        commissionPct: line.pct,
        staffShare: split.staffShare,
        salonShare: split.salonShare,
        paymentMethod: invMethod,
        settled: false,
      };
    });
    const staffShareTotal = round2(created.reduce((s, x) => s + x.staffShare, 0));
    const entry = buildSalonInvoiceEntryInput({
      date: today,
      desc: `فاتورة صالون (${created.map((x) => x.serviceName).join("، ")})`,
      totalRevenue: cartTotal,
      staffShareTotal,
      tipAmount: tip,
      paymentMethod: invMethod,
      partyId: invMethod === "credit" ? invPartyId : undefined,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل فاتورة الصالون.");
      return;
    }
    const stamped = created.map((c) => ({ ...c, entryNo: res.entry?.no }));
    persist({ ...state, salonInvoices: [...stamped, ...state.salonInvoices] });
    setPrintReceipt({ lines: stamped, total: cartTotal, tip, entryNo: res.entry?.no });
    setCartLines([]);
    setTipAmount("0");
    toast("success", `تم إصدار الفاتورة وتوزيع النسب (${money(cartTotal + tip)})${res.entry?.no ? ` — قيد ${res.entry.no}` : ""}.`);
  };

  const handleSettleStaff = (name: string, services: number, amount: number) => {
    const entry = buildSalonStaffSettlementEntryInput({
      date: today,
      staffName: name,
      amount,
      servicesCount: services,
      paymentMethod: settleMethod,
      cur,
      rate,
    });
    let entryNo = "";
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل تسوية العمولة.");
        return;
      }
      entryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      salonInvoices: state.salonInvoices.map((l) =>
        l.staffName === name && !l.settled ? { ...l, settled: true, settledEntryNo: entryNo || undefined } : l,
      ),
    });
    toast("success", `تم تسوية وإقفال مستحقات ${name} من حساب 2102 (${money(amount)})${entryNo ? ` — قيد ${entryNo}` : ""}.`);
  };

  const handleAddAppointment = () => {
    if (!apptCust.trim() || !currentStaffObj) {
      toast("error", "أدخل اسم العميل وأضف موظفاً أولاً.");
      return;
    }
    const dur = Math.max(15, Number(apptDur) || 30);
    const conflict = hasSalonAppointmentConflict(state.salonAppointments, {
      date: apptDate,
      time: apptTime,
      durationMin: dur,
      staffName: currentStaffObj.name,
      chairLabel: apptChair.trim() || undefined,
    });
    if (conflict) {
      toast("error", `تعارض موعد! ${conflict.staffName} محجوز الساعة ${conflict.time} للعميل ${conflict.customerName}.`);
      return;
    }
    const dep = round2(Math.max(0, Number(apptDeposit) || 0));
    let depositEntryNo = "";
    if (dep > 0) {
      const entry = buildSalonAppointmentDepositEntryInput({
        date: today,
        customerName: apptCust.trim(),
        serviceLabel: apptService.trim() || "حجز صالون",
        depositAmount: dep,
        paymentMethod: apptMethod,
        cur,
        rate,
      });
      if (entry) {
        const res = submitEntry(entry, "post");
        if (!res.ok) {
          toast("error", res.errors[0] || "تعذر ترحيل عربون الحجز.");
          return;
        }
        depositEntryNo = res.entry?.no ?? "";
      }
    }
    persist({
      ...state,
      salonAppointments: [
        {
          id: makeFashionId("SA"),
          date: apptDate,
          time: apptTime,
          durationMin: dur,
          chairLabel: apptChair.trim() || undefined,
          customerName: apptCust.trim(),
          phone: apptPhone.trim() || undefined,
          serviceLabel: apptService.trim() || "حجز صالون",
          staffName: currentStaffObj.name,
          depositAmount: dep,
          totalEstimate: dep,
          depositEntryNo: depositEntryNo || undefined,
          status: "booked",
        },
        ...state.salonAppointments,
      ],
    });
    setApptCust("");
    setApptPhone("");
    setApptService("");
    setApptDeposit("");
    toast("success", `تم تثبيت الموعد${depositEntryNo ? ` وترحيل العربون (${depositEntryNo})` : ""}.`);
  };

  const handleUpdateApptStatus = (id: string, status: "completed" | "cancelled") => {
    const appt = state.salonAppointments.find((a) => a.id === id);
    if (!appt) return;
    let refundEntryNo = appt.refundEntryNo;
    if (status === "cancelled" && appt.depositAmount > 0 && !appt.refundEntryNo) {
      const entry = buildSalonAppointmentRefundEntryInput({
        date: today,
        customerName: appt.customerName,
        depositAmount: appt.depositAmount,
        paymentMethod: apptMethod,
        cur,
        rate,
      });
      if (entry) {
        const res = submitEntry(entry, "post");
        if (!res.ok) {
          toast("error", res.errors[0] || "تعذر ترحيل رد العربون.");
          return;
        }
        refundEntryNo = res.entry?.no;
      }
    }
    persist({
      ...state,
      salonAppointments: state.salonAppointments.map((a) => (a.id === id ? { ...a, status, refundEntryNo } : a)),
    });
    toast("success", status === "cancelled" ? "تم إلغاء الموعد ورد العربون." : "تم إنهاء الموعد بنجاح.");
  };

  const handleRecordConsumable = () => {
    const cost = round2(Number(consCost) || 0);
    if (!consName.trim() || cost <= 0) {
      toast("error", "أدخل اسم المادة والتكلفة.");
      return;
    }
    const entry = buildSalonConsumableEntryInput({
      date: today,
      itemName: consName.trim(),
      cost,
      paymentMethod: consMethod,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل مصروف المستهلكات.");
      return;
    }
    persist({
      ...state,
      salonConsumables: [
        { id: makeFashionId("SC"), date: today, itemName: consName.trim(), cost, paymentMethod: consMethod, entryNo: res.entry?.no },
        ...state.salonConsumables,
      ],
    });
    setConsName("");
    setConsCost("");
    toast("success", `تم تسجيل استهلاك المواد (${money(cost)})${res.entry?.no ? ` — قيد ${res.entry.no}` : ""}.`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="surface-card p-5 xl:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
              <Scissors className="h-5 w-5 text-blue-600" />
              كاشير الصالون السريع (خدمات + باقات + منتجات)
            </h2>
            <div className="w-44 shrink-0">
              <select
                className={`${inputCls} h-9 text-xs font-bold`}
                value={currentStaffObj?.name ?? ""}
                onChange={(e) => setSelectedStaff(e.target.value)}
                aria-label="الموظف المنفذ للخدمة"
              >
                {activeStaff.length === 0 && <option value="">أضف موظفاً أولاً</option>}
                {activeStaff.map((s) => (
                  <option key={s.id} value={s.name}>{s.name} ({s.defaultCommissionPct}%)</option>
                ))}
              </select>
            </div>
          </div>

          {state.salonServices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
              لا توجد خدمات مضافة بعد — أضف خدماتك وباقاتك في القسم أدناه.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {state.salonServices.map((svc) => (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => addServiceToCart(svc.id)}
                  className="flex flex-col items-start rounded-xl border border-line bg-surface p-3 text-right transition hover:border-blue-400"
                >
                  <Badge tone={svc.kind === "package" ? "blue" : svc.kind === "product" ? "green" : "gray"}>
                    {svc.kind === "package" ? "باقة" : svc.kind === "product" ? "منتج" : "خدمة"}
                  </Badge>
                  <div className="mt-2 text-sm font-extrabold text-navy-900">{svc.name}</div>
                  <div className="mt-1 text-xs font-bold text-blue-700 num">{money(svc.price)} · {svc.defaultCommissionPct}%</div>
                </button>
              ))}
            </div>
          )}

          {cartLines.length > 0 && (
            <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
              <div className="space-y-1.5">
                {cartLines.map((c, idx) => (
                  <div key={`${c.serviceId}-${idx}`} className="flex items-center justify-between text-xs">
                    <span className="font-bold text-navy-900">{c.name} — <span className="text-muted">{c.staffName} ({c.pct}%)</span></span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-blue-700 num">{money(c.price)}</span>
                      <button type="button" onClick={() => setCartLines((p) => p.filter((_, i) => i !== idx))} aria-label={`إزالة ${c.name}`}>
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Field label="إكرامية للكادر (Tip)">
                  <input type="number" min="0" className={`${inputCls} h-9 num`} value={tipAmount} onChange={(e) => setTipAmount(e.target.value)} />
                </Field>
                <PaymentControls method={invMethod} setMethod={setInvMethod} partyId={invPartyId} setPartyId={setInvPartyId} customers={customers} cur={cur} />
              </div>
              <div className="flex items-center justify-between border-t border-blue-200 pt-2">
                <span className="text-sm font-extrabold text-navy-900 num">الإجمالي: {money(cartTotal + (Number(tipAmount) || 0))}</span>
                <Btn variant="primary" size="sm" onClick={handleCheckoutSalon}>إصدار الفاتورة وتوزيع النسب</Btn>
              </div>
            </div>
          )}
        </section>

        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
            <Users className="h-5 w-5 text-emerald-600" />
            تسوية عمولات الكادر (إقفال 2102)
          </h2>
          <Field label="طريقة الصرف">
            <select className={inputCls} value={settleMethod} onChange={(e) => setSettleMethod(e.target.value as "cash" | "bank")}>
              {cur === "YER" && <option value="cash">نقدي (الصندوق)</option>}
              <option value="bank">بنكي / تحويل</option>
            </select>
          </Field>
          {staffDues.length === 0 ? (
            <div className="text-xs text-muted">لا توجد مستحقات معلقة حالياً.</div>
          ) : (
            <div className="space-y-2.5">
              {staffDues.map((d) => (
                <div key={d.staffName} className="rounded-xl border border-line bg-slate-50/80 p-3">
                  <div className="flex items-center justify-between text-sm font-bold text-navy-900">
                    <span>{d.staffName}</span>
                    <span className="text-emerald-700 num">{money(d.staffTotal)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted num">
                    <span>{d.services} خدمات{d.tipsTotal > 0 ? ` · إكراميات ${money(d.tipsTotal)}` : ""}</span>
                    <span>حصة الصالون: {money(d.salonTotal)}</span>
                  </div>
                  <Btn variant="success" size="sm" className="mt-2 w-full justify-center" onClick={() => handleSettleStaff(d.staffName, d.services, d.staffTotal)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> صرف العمولة وترحيل القيد
                  </Btn>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Staff & Services Management */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-navy-900">إدارة الكادر والموظفين</h3>
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
            <Field label="الاسم *">
              <input className={`${inputCls} h-9 text-xs`} placeholder="اسم الموظف" value={staffName} onChange={(e) => setStaffName(e.target.value)} />
            </Field>
            <Field label="الدور">
              <input className={`${inputCls} h-9 text-xs`} placeholder="حلاق / مختص" value={staffRole} onChange={(e) => setStaffRole(e.target.value)} />
            </Field>
            <Field label="العمولة %">
              <input type="number" min="0" max="100" className={`${inputCls} h-9 text-xs num`} placeholder="45" value={staffPct} onChange={(e) => setStaffPct(e.target.value)} />
            </Field>
            <Btn size="sm" variant="primary" className="h-9 justify-center" onClick={handleAddStaff}><Plus className="h-3.5 w-3.5" /> إضافة</Btn>
          </div>
          {state.salonStaff.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {state.salonStaff.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2">
                  <span><strong>{s.name}</strong> · {s.role} ({s.defaultCommissionPct}%)</span>
                  <button type="button" onClick={() => persist({ ...state, salonStaff: state.salonStaff.filter((x) => x.id !== s.id) })} aria-label={`حذف ${s.name}`}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="surface-card p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-navy-900">إدارة الخدمات والباقات ومنتجات العناية</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <input className={`${inputCls} h-9 text-xs`} placeholder="اسم الخدمة *" value={svcName} onChange={(e) => setSvcName(e.target.value)} />
            <select className={`${inputCls} h-9 text-xs`} value={svcKind} onChange={(e) => setSvcKind(e.target.value as SalonServiceItem["kind"])}>
              <option value="service">خدمة</option>
              <option value="package">باقة</option>
              <option value="product">منتج بيع</option>
            </select>
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="السعر *" value={svcPrice} onChange={(e) => setSvcPrice(e.target.value)} />
            <input type="number" min="0" max="100" className={`${inputCls} h-9 text-xs num`} placeholder="نسبة الموظف %" value={svcPct} onChange={(e) => setSvcPct(e.target.value)} />
            <input type="number" min="10" className={`${inputCls} h-9 text-xs num`} placeholder="المدة (دقيقة)" value={svcDur} onChange={(e) => setSvcDur(e.target.value)} />
            <Btn size="sm" variant="primary" onClick={handleAddService}><Plus className="h-3.5 w-3.5" /> إضافة</Btn>
          </div>
          {state.salonServices.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {state.salonServices.map((sv) => (
                <div key={sv.id} className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2">
                  <span className="num"><strong>{sv.name}</strong> · {money(sv.price)} · {sv.defaultCommissionPct}%</span>
                  <button type="button" onClick={() => persist({ ...state, salonServices: state.salonServices.filter((x) => x.id !== sv.id) })} aria-label={`حذف ${sv.name}`}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Appointments & Consumables */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <CalendarClock className="h-4 w-4 text-blue-600" /> حجوزات المواعيد والعربون (مع منع التعارض)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <Field label="اسم العميل *"><input className={inputCls} value={apptCust} onChange={(e) => setApptCust(e.target.value)} /></Field>
            <Field label="الجوال"><input className={inputCls} value={apptPhone} onChange={(e) => setApptPhone(e.target.value)} /></Field>
            <Field label="التاريخ"><input type="date" className={inputCls} value={apptDate} onChange={(e) => setApptDate(e.target.value)} /></Field>
            <Field label="الوقت"><input type="time" className={inputCls} value={apptTime} onChange={(e) => setApptTime(e.target.value)} /></Field>
            <Field label="المدة (دقيقة)"><input type="number" min="15" className={`${inputCls} num`} value={apptDur} onChange={(e) => setApptDur(e.target.value)} /></Field>
            <Field label="الكرسي / الغرفة"><input className={inputCls} value={apptChair} onChange={(e) => setApptChair(e.target.value)} placeholder="كرسي 1" /></Field>
            <Field label="الخدمة"><input className={inputCls} value={apptService} onChange={(e) => setApptService(e.target.value)} placeholder="تجهيز عريس" /></Field>
            <Field label="العربون"><input type="number" min="0" className={`${inputCls} num`} value={apptDeposit} onChange={(e) => setApptDeposit(e.target.value)} /></Field>
            <Field label="طريقة تحصيل العربون" className="col-span-2">
              <select className={inputCls} value={apptMethod} onChange={(e) => setApptMethod(e.target.value as "cash" | "bank")}>
                {cur === "YER" && <option value="cash">نقدي</option>}
                <option value="bank">بنكي / تحويل</option>
              </select>
            </Field>
          </div>
          <Btn variant="primary" size="sm" onClick={handleAddAppointment}>تثبيت الموعد وترحيل العربون</Btn>
          <div className="space-y-2 text-xs">
            {state.salonAppointments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2">
                <div>
                  <strong>{a.customerName}</strong> — {a.serviceLabel} ({a.date} {a.time}) · {a.staffName}{a.chairLabel ? ` · ${a.chairLabel}` : ""}
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge tone={a.status === "completed" ? "green" : a.status === "cancelled" ? "red" : "blue"}>
                    {a.status === "completed" ? "مكتمل" : a.status === "cancelled" ? "ملغى" : `عربون ${money(a.depositAmount)}`}
                  </Badge>
                  {a.phone && a.status === "booked" && (
                    <a
                      href={buildWhatsAppUrl(a.phone, `تذكير بموعدكم في ${companyName} يوم ${a.date} الساعة ${a.time} (${a.serviceLabel}).`, whatsappCountryCode)}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-emerald-200 bg-emerald-50 p-1 text-emerald-700"
                      aria-label={`تذكير واتساب ${a.customerName}`}
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {a.status === "booked" && (
                    <>
                      <Btn size="sm" variant="secondary" onClick={() => handleUpdateApptStatus(a.id, "completed")}>تم</Btn>
                      <Btn size="sm" variant="ghost" onClick={() => handleUpdateApptStatus(a.id, "cancelled")}>إلغاء</Btn>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="surface-card p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-navy-900">استهلاك المواد التشغيلية للصالون</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="المستهلكات"><input className={inputCls} value={consName} onChange={(e) => setConsName(e.target.value)} placeholder="شفرات / صبغات / كريمات" /></Field>
            <Field label="التكلفة"><input type="number" min="0" className={`${inputCls} num`} value={consCost} onChange={(e) => setConsCost(e.target.value)} /></Field>
            <Field label="طريقة الصرف" className="sm:col-span-2">
              <select className={inputCls} value={consMethod} onChange={(e) => setConsMethod(e.target.value as "cash" | "bank")}>
                {cur === "YER" && <option value="cash">نقدي</option>}
                <option value="bank">بنكي / تحويل</option>
              </select>
            </Field>
          </div>
          <Btn variant="secondary" size="sm" onClick={handleRecordConsumable}>ترحيل مصروف مستهلكات (5208)</Btn>
          {state.salonConsumables.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {state.salonConsumables.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="font-bold text-navy-900">{c.itemName}{c.entryNo ? ` · ${c.entryNo}` : ""}</span>
                  <Badge tone="gray">{money(c.cost)}</Badge>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {printReceipt && (
        <Modal
          onClose={() => setPrintReceipt(null)}
          title={`إيصال صالون${printReceipt.entryNo ? ` — ${printReceipt.entryNo}` : ""}`}
          size="sm"
          footer={<><Btn onClick={() => setPrintReceipt(null)}>إغلاق</Btn><Btn variant="primary" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة</Btn></>}
        >
          <div className="mx-auto max-w-[260px] space-y-2 rounded-xl border-2 border-dashed border-slate-800 bg-white p-4 text-xs text-slate-900">
            <div className="text-center border-b border-slate-300 pb-2">
              <div className="font-black text-sm">{companyName}</div>
              <div className="text-[10px] text-slate-600">{today}</div>
            </div>
            <div className="space-y-1">
              {printReceipt.lines.map((l) => (
                <div key={l.id} className="flex justify-between">
                  <span>{l.serviceName} ({l.staffName})</span>
                  <strong className="num">{money(l.price)}</strong>
                </div>
              ))}
              {printReceipt.tip > 0 && (
                <div className="flex justify-between text-emerald-700"><span>إكرامية:</span><strong className="num">{money(printReceipt.tip)}</strong></div>
              )}
            </div>
            <div className="border-t border-slate-300 pt-2 flex justify-between text-sm font-black num">
              <span>الإجمالي:</span><span>{money(printReceipt.total + printReceipt.tip)}</span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
