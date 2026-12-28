"use client";

import { useState } from "react";
import { AlertTriangle, Camera, MessageCircle, Plus, Printer, Ruler, Trash2, Users } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  AD_JOB_STATUS_LABELS,
  STUDIO_BOOKING_STATUS_LABELS,
  buildAdOrStudioDeliveryEntryInput,
  buildAdOrStudioDepositEntryInput,
  buildAdOrStudioRefundEntryInput,
  buildTechWhatsAppUrl,
  computeAdBannerQuote,
  hasPhotographerConflict,
  type AdBannerJob,
  type AdJobStatus,
  type StudioBookingRecord,
  type TechPaymentMethod,
} from "@/lib/tech-ops";
import type { TechTabProps } from "./TechOpsManager";
import { PaymentControls, makeTechId } from "./TechShared";

export function AdStudioTab({ state, persist, today, cur, rate, customers, companyName, whatsappCountryCode, money, submitEntry, toast }: TechTabProps) {
  const defaultMethod: TechPaymentMethod = cur === "YER" ? "cash" : "bank";

  // Ad Banner Job form (ALL 4 add-ons enabled!)
  const [cust, setCust] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [material, setMaterial] = useState<AdBannerJob["material"]>("بنر");
  const [lenM, setLenM] = useState("");
  const [widM, setWidM] = useState("");
  const [qty, setQty] = useState("1");
  const [rateSqm, setRateSqm] = useState("");
  const [designFee, setDesignFee] = useState("0");
  const [frameFee, setFrameFee] = useState("0");
  const [ledFee, setLedFee] = useState("0");
  const [installFee, setInstallFee] = useState("0");
  const [adDep, setAdDep] = useState("");
  const [adDue, setAdDue] = useState(today);
  const [adDepMethod, setAdDepMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");

  // Ad job delivery & print
  const [deliverAd, setDeliverAd] = useState<AdBannerJob | null>(null);
  const [adDelivMethod, setAdDelivMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [adDelivPartyId, setAdDelivPartyId] = useState("");
  const [printAd, setPrintAd] = useState<AdBannerJob | null>(null);

  // Studio photographers CRUD
  const [staffName, setStaffName] = useState("");
  const [staffRole, setStaffRole] = useState("مصور");
  const [staffPhone, setStaffPhone] = useState("");

  // Studio booking form (explicit Total Price!)
  const [bDate, setBDate] = useState(today);
  const [bTime, setBTime] = useState("17:00");
  const [bPhoto, setBPhoto] = useState("");
  const [bCust, setBCust] = useState("");
  const [bPhone, setBPhone] = useState("");
  const [bPkg, setBPkg] = useState("");
  const [bTotal, setBTotal] = useState("");
  const [bDep, setBDep] = useState("");
  const [bDelivDate, setBDelivDate] = useState(today);
  const [bDepMethod, setBDepMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");

  // Complete booking & print
  const [completeBooking, setCompleteBooking] = useState<StudioBookingRecord | null>(null);
  const [bkDelivMethod, setBkDelivMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [bkDelivPartyId, setBkDelivPartyId] = useState("");
  const [printBooking, setPrintBooking] = useState<StudioBookingRecord | null>(null);

  const selectedPhotographer = bPhoto || state.studioStaff[0]?.name || "";
  const quote = computeAdBannerQuote({
    lengthM: Number(lenM) || 0,
    widthM: Number(widM) || 0,
    qty: Number(qty) || 1,
    ratePerSqm: Number(rateSqm) || 0,
    designFee: Number(designFee) || 0,
    frameFee: Number(frameFee) || 0,
    ledFee: Number(ledFee) || 0,
    installFee: Number(installFee) || 0,
  });

  const conflict =
    !!selectedPhotographer &&
    hasPhotographerConflict(state.studioBookings, { date: bDate, timeSlot: bTime, photographer: selectedPhotographer });

  const handleAddAdJob = () => {
    if (!cust.trim() || quote.totalPrice <= 0) {
      toast("error", "أدخل اسم العميل والأبعاد وسعر المتر أو الإضافات.");
      return;
    }
    const dep = round2(Math.min(quote.totalPrice, Math.max(0, Number(adDep) || 0)));
    let depEntryNo = "";
    if (dep > 0) {
      const res = submitEntry(
        buildAdOrStudioDepositEntryInput({ date: today, desc: `عربون لوحة ${material} — ${cust.trim()}`, deposit: dep, paymentMethod: adDepMethod, cur, rate }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل عربون اللوحة.");
        return;
      }
      depEntryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      adJobs: [
        {
          id: makeTechId("AD"),
          date: today,
          dueDate: adDue || undefined,
          customerName: cust.trim(),
          customerPhone: custPhone.trim() || undefined,
          material,
          lengthM: Number(lenM) || 0,
          widthM: Number(widM) || 0,
          qty: Math.max(1, Number(qty) || 1),
          ratePerSqm: Number(rateSqm) || 0,
          designFee: Number(designFee) || 0,
          frameFee: Number(frameFee) || 0,
          ledFee: Number(ledFee) || 0,
          installFee: Number(installFee) || 0,
          addonsTotal: quote.addonsTotal,
          areaSqm: quote.areaSqm,
          totalPrice: quote.totalPrice,
          depositPaid: dep,
          status: "draft",
          depositEntryNo: depEntryNo || undefined,
        },
        ...state.adJobs,
      ],
    });
    setCust("");
    setCustPhone("");
    setLenM("");
    setWidM("");
    setRateSqm("");
    setDesignFee("0");
    setFrameFee("0");
    setLedFee("0");
    setInstallFee("0");
    setAdDep("");
    toast("success", `تم حفظ طلب ${material} (${quote.areaSqm} م² · ${money(quote.totalPrice)}).`);
  };

  const handleConfirmDeliverAd = () => {
    if (!deliverAd) return;
    const dep = deliverAd.depositPaid ?? 0;
    const balance = round2(Math.max(0, deliverAd.totalPrice - dep));
    if (balance > 0 && adDelivMethod === "credit" && !adDelivPartyId) {
      toast("error", "اختر العميل لترحيل المتبقي بالآجل.");
      return;
    }
    const res = submitEntry(
      buildAdOrStudioDeliveryEntryInput({
        date: today,
        desc: `تسليم لوحة ${deliverAd.material} — ${deliverAd.customerName}`,
        label: "إيراد دعاية وإعلان ولوحات",
        totalPrice: deliverAd.totalPrice,
        depositPaid: dep,
        paymentMethod: adDelivMethod,
        partyId: adDelivPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل التسليم.");
      return;
    }
    persist({
      ...state,
      adJobs: state.adJobs.map((j) =>
        j.id === deliverAd.id ? { ...j, status: "delivered", deliveryEntryNo: res.entry?.no, paymentMethod: adDelivMethod } : j,
      ),
    });
    setDeliverAd(null);
    toast("success", `تم تسليم طلب اللوحة وترحيل القيد (${res.entry?.no ?? ""}).`);
  };

  const handleCancelAd = (j: AdBannerJob) => {
    let refundEntryNo = "";
    if ((j.depositPaid ?? 0) > 0 && j.status !== "delivered") {
      const res = submitEntry(
        buildAdOrStudioRefundEntryInput({ date: today, desc: `رد عربون لوحة ملغية — ${j.customerName}`, deposit: j.depositPaid ?? 0, paymentMethod: adDepMethod, cur, rate }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر رد العربون.");
        return;
      }
      refundEntryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      adJobs: state.adJobs.map((x) => (x.id === j.id ? { ...x, status: "cancelled", refundEntryNo: refundEntryNo || undefined } : x)),
    });
    toast("success", `تم إلغاء الطلب${refundEntryNo ? ` ورد العربون (${refundEntryNo})` : ""}.`);
  };

  const handleAddStaff = () => {
    if (!staffName.trim()) {
      toast("error", "أدخل اسم المصور / المصمم.");
      return;
    }
    const id = makeTechId("ST");
    persist({
      ...state,
      studioStaff: [{ id, name: staffName.trim(), role: staffRole.trim() || "مصور", phone: staffPhone.trim() || undefined }, ...state.studioStaff],
    });
    if (!bPhoto) setBPhoto(staffName.trim());
    setStaffName("");
    setStaffPhone("");
    toast("success", "تمت إضافة عضو الفريق.");
  };

  const handleAddBooking = () => {
    if (!selectedPhotographer) {
      toast("error", "أضف مصوراً في فريق الاستوديو أولاً.");
      return;
    }
    if (conflict) {
      toast("error", "يوجد تضارب في جدول هذا المصور في نفس التاريخ والوقت.");
      return;
    }
    const total = round2(Number(bTotal) || 0);
    const dep = round2(Math.min(total, Math.max(0, Number(bDep) || 0)));
    if (!bCust.trim() || !bPkg.trim() || total <= 0) {
      toast("error", "أدخل اسم العميل والباقة والسعر الإجمالي.");
      return;
    }
    let depEntryNo = "";
    if (dep > 0) {
      const res = submitEntry(
        buildAdOrStudioDepositEntryInput({ date: today, desc: `عربون حجز تصوير — ${bCust.trim()}`, deposit: dep, paymentMethod: bDepMethod, cur, rate }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل العربون.");
        return;
      }
      depEntryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      studioBookings: [
        {
          id: makeTechId("SB"),
          date: bDate,
          timeSlot: bTime,
          photographer: selectedPhotographer,
          customerName: bCust.trim(),
          customerPhone: bPhone.trim() || undefined,
          packageName: bPkg.trim(),
          totalPrice: total,
          depositPaid: dep,
          deliveryDate: bDelivDate || bDate,
          status: "booked",
          depositEntryNo: depEntryNo || undefined,
        },
        ...state.studioBookings,
      ],
    });
    setBCust("");
    setBPhone("");
    setBPkg("");
    setBTotal("");
    setBDep("");
    toast("success", `تم تثبيت الحجز بدون تضارب${depEntryNo ? ` (قيد عربون ${depEntryNo})` : ""}.`);
  };

  const handleConfirmCompleteBooking = () => {
    if (!completeBooking) return;
    const balance = round2(Math.max(0, completeBooking.totalPrice - completeBooking.depositPaid));
    if (balance > 0 && bkDelivMethod === "credit" && !bkDelivPartyId) {
      toast("error", "اختر العميل لترحيل المتبقي بالآجل.");
      return;
    }
    const res = submitEntry(
      buildAdOrStudioDeliveryEntryInput({
        date: today,
        desc: `إتمام حجز تصوير — ${completeBooking.customerName}`,
        label: "إيراد جلسات تصوير ومونتاج",
        totalPrice: completeBooking.totalPrice,
        depositPaid: completeBooking.depositPaid,
        paymentMethod: bkDelivMethod,
        partyId: bkDelivPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل إتمام الحجز.");
      return;
    }
    persist({
      ...state,
      studioBookings: state.studioBookings.map((b) =>
        b.id === completeBooking.id ? { ...b, status: "completed", deliveryEntryNo: res.entry?.no, paymentMethod: bkDelivMethod } : b,
      ),
    });
    setCompleteBooking(null);
    toast("success", `تم إنهاء الحجز وترحيل القيد (${res.entry?.no ?? ""}).`);
  };

  const handleCancelBooking = (sb: StudioBookingRecord) => {
    let refundEntryNo = "";
    if (sb.depositPaid > 0 && sb.status !== "completed") {
      const res = submitEntry(
        buildAdOrStudioRefundEntryInput({ date: today, desc: `رد عربون حجز ملغي — ${sb.customerName}`, deposit: sb.depositPaid, paymentMethod: bDepMethod, cur, rate }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر رد العربون.");
        return;
      }
      refundEntryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      studioBookings: state.studioBookings.map((b) =>
        b.id === sb.id ? { ...b, status: "cancelled", refundEntryNo: refundEntryNo || undefined } : b,
      ),
    });
    toast("success", `تم إلغاء الحجز${refundEntryNo ? ` ورد العربون (${refundEntryNo})` : ""}.`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Banner & LED Metering */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Ruler className="h-5 w-5 text-blue-600" />
            تمتير اللوحات والبنرات والإستيكر (م² + كافة الإضافات)
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="العميل *"><input className={inputCls} value={cust} onChange={(e) => setCust(e.target.value)} /></Field>
            <Field label="الجوال (واتساب)"><input className={inputCls} value={custPhone} onChange={(e) => setCustPhone(e.target.value)} /></Field>
            <Field label="الخامة">
              <select className={inputCls} value={material} onChange={(e) => setMaterial(e.target.value as AdBannerJob["material"])}>
                <option value="بنر">بنر</option>
                <option value="فلكس">فلكس</option>
                <option value="إستيكر">إستيكر</option>
                <option value="لوحة LED">لوحة LED</option>
              </select>
            </Field>
            <Field label="الطول (م)"><input type="number" step="0.1" min="0" className={`${inputCls} num`} value={lenM} onChange={(e) => setLenM(e.target.value)} /></Field>
            <Field label="العرض (م)"><input type="number" step="0.1" min="0" className={`${inputCls} num`} value={widM} onChange={(e) => setWidM(e.target.value)} /></Field>
            <Field label="العدد"><input type="number" min="1" className={`${inputCls} num`} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
            <Field label="سعر المتر²"><input type="number" min="0" className={`${inputCls} num`} value={rateSqm} onChange={(e) => setRateSqm(e.target.value)} /></Field>
            <Field label="أجر التصميم"><input type="number" min="0" className={`${inputCls} num`} value={designFee} onChange={(e) => setDesignFee(e.target.value)} /></Field>
            <Field label="هيكل حديد / فريم"><input type="number" min="0" className={`${inputCls} num`} value={frameFee} onChange={(e) => setFrameFee(e.target.value)} /></Field>
            <Field label="إضاءة LED"><input type="number" min="0" className={`${inputCls} num`} value={ledFee} onChange={(e) => setLedFee(e.target.value)} /></Field>
            <Field label="أجر التركيب"><input type="number" min="0" className={`${inputCls} num`} value={installFee} onChange={(e) => setInstallFee(e.target.value)} /></Field>
            <Field label="تاريخ التسليم"><input type="date" className={inputCls} value={adDue} onChange={(e) => setAdDue(e.target.value)} /></Field>
            <Field label="العربون (2102)"><input type="number" min="0" className={`${inputCls} num`} value={adDep} onChange={(e) => setAdDep(e.target.value)} /></Field>
            <Field label="طريقة قبض العربون" className="col-span-2">
              <select className={inputCls} value={adDepMethod} onChange={(e) => setAdDepMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
                {cur === "YER" && <option value="cash">نقدي (الصندوق)</option>}
                <option value="bank">بنكي / تحويل</option>
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-slate-50 p-3 text-xs font-extrabold num">
            <span>المساحة: {quote.areaSqm} م² · الإضافات: {money(quote.addonsTotal)}</span>
            <span className="text-blue-700 text-sm">الإجمالي: {money(quote.totalPrice)}</span>
          </div>
          <Btn variant="primary" className="w-full justify-center" onClick={handleAddAdJob}>حفظ أمر الطباعة واللوحة</Btn>
        </section>

        {/* Studio Team & Bookings */}
        <section className="surface-card p-5 space-y-4">
          <div className="space-y-2 border-b border-line pb-3">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
              <Users className="h-4 w-4 text-blue-600" /> فريق المصورين والمونتاج
            </h3>
            <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
              <Field label="الاسم *"><input className={`${inputCls} h-9 text-xs`} value={staffName} onChange={(e) => setStaffName(e.target.value)} /></Field>
              <Field label="الدور"><input className={`${inputCls} h-9 text-xs`} value={staffRole} onChange={(e) => setStaffRole(e.target.value)} /></Field>
              <Field label="الجوال"><input className={`${inputCls} h-9 text-xs`} value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} /></Field>
              <Btn size="sm" variant="secondary" className="h-9 justify-center" onClick={handleAddStaff}><Plus className="h-3.5 w-3.5" /> إضافة</Btn>
            </div>
            {state.studioStaff.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
                {state.studioStaff.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-slate-50 px-2.5 py-1 font-bold">
                    {s.name} ({s.role})
                    <button type="button" onClick={() => persist({ ...state, studioStaff: state.studioStaff.filter((x) => x.id !== s.id) })}><Trash2 className="h-3 w-3 text-rose-500" /></button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Camera className="h-5 w-5 text-emerald-600" /> حجز جلسة تصوير (منع التضارب)
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="التاريخ"><input type="date" className={inputCls} value={bDate} onChange={(e) => setBDate(e.target.value)} /></Field>
              <Field label="الوقت"><input type="time" className={inputCls} value={bTime} onChange={(e) => setBTime(e.target.value)} /></Field>
              <Field label="المصور">
                <select className={inputCls} value={selectedPhotographer} onChange={(e) => setBPhoto(e.target.value)}>
                  {state.studioStaff.length === 0 && <option value="">أضف مصوراً أولاً</option>}
                  {state.studioStaff.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="اسم العميل *"><input className={inputCls} value={bCust} onChange={(e) => setBCust(e.target.value)} /></Field>
              <Field label="جوال العميل"><input className={inputCls} value={bPhone} onChange={(e) => setBPhone(e.target.value)} /></Field>
              <Field label="الباقة *"><input className={inputCls} value={bPkg} onChange={(e) => setBPkg(e.target.value)} placeholder="جلسة منتجات + مونتاج" /></Field>
              <Field label="السعر الإجمالي *"><input type="number" min="0" className={`${inputCls} num`} value={bTotal} onChange={(e) => setBTotal(e.target.value)} /></Field>
              <Field label="العربون (2102)"><input type="number" min="0" className={`${inputCls} num`} value={bDep} onChange={(e) => setBDep(e.target.value)} /></Field>
              <Field label="تاريخ تسليم الصور"><input type="date" className={inputCls} value={bDelivDate} onChange={(e) => setBDelivDate(e.target.value)} /></Field>
              <Field label="قبض العربون">
                <select className={inputCls} value={bDepMethod} onChange={(e) => setBDepMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
                  {cur === "YER" && <option value="cash">نقدي</option>}
                  <option value="bank">بنكي</option>
                </select>
              </Field>
            </div>
            {conflict && (
              <div className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                <AlertTriangle className="h-4 w-4" /> تنبيه: {selectedPhotographer} محجوز بالفعل في {bDate} الساعة {bTime}!
              </div>
            )}
            <Btn variant="success" className="w-full justify-center" onClick={handleAddBooking} disabled={conflict}>تثبيت الحجز وتسجيل العربون</Btn>
          </div>
        </section>
      </div>

      {/* Ad Jobs Table & Studio Bookings Table */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-extrabold text-ink">أوامر اللوحات والبنرات ({state.adJobs.length})</div>
          {state.adJobs.length === 0 ? (
            <div className="p-5 text-center text-xs text-muted">لا توجد أوامر لوحات مسجّلة بعد.</div>
          ) : (
            <div className="divide-y divide-line">
              {state.adJobs.map((j) => {
                const st = j.status ?? "draft";
                const waUrl = j.customerPhone
                  ? buildTechWhatsAppUrl(
                      j.customerPhone,
                      `مرحباً ${j.customerName}، حالة أمر اللوحة (${j.material} · ${j.areaSqm} م²): ${AD_JOB_STATUS_LABELS[st]}. المتبقي: ${money(Math.max(0, j.totalPrice - (j.depositPaid ?? 0)))}.`,
                      whatsappCountryCode,
                    )
                  : null;
                return (
                  <div key={j.id} className="space-y-2 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-ink">{j.customerName} — {j.material} ({j.areaSqm} م²)</span>
                      <Badge tone={st === "delivered" ? "green" : st === "cancelled" ? "red" : "blue"}>{AD_JOB_STATUS_LABELS[st]}</Badge>
                    </div>
                    <div className="text-muted num">الإجمالي: {money(j.totalPrice)} · الإضافات: {money(j.addonsTotal)} · عربون: {money(j.depositPaid ?? 0)}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {st !== "delivered" && st !== "cancelled" && (
                        <>
                          <select
                            className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                            value={st}
                            onChange={(e) => persist({ ...state, adJobs: state.adJobs.map((x) => (x.id === j.id ? { ...x, status: e.target.value as AdJobStatus } : x)) })}
                          >
                            <option value="draft">طلب جديد</option>
                            <option value="in_production">قيد التنفيذ</option>
                          </select>
                          <Btn size="sm" variant="success" onClick={() => setDeliverAd(j)}>تسليم</Btn>
                          <Btn size="sm" variant="danger" onClick={() => handleCancelAd(j)}>إلغاء</Btn>
                        </>
                      )}
                      {waUrl && <a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-emerald-700"><MessageCircle className="h-3.5 w-3.5" /></a>}
                      <button type="button" onClick={() => setPrintAd(j)} className="text-blue-600"><Printer className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => persist({ ...state, adJobs: state.adJobs.filter((x) => x.id !== j.id) })}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-extrabold text-ink">حجوزات استوديو التصوير ({state.studioBookings.length})</div>
          {state.studioBookings.length === 0 ? (
            <div className="p-5 text-center text-xs text-muted">لا توجد حجوزات تصوير مسجّلة بعد.</div>
          ) : (
            <div className="divide-y divide-line">
              {state.studioBookings.map((sb) => {
                const st = sb.status ?? "booked";
                const waUrl = sb.customerPhone
                  ? buildTechWhatsAppUrl(
                      sb.customerPhone,
                      `مرحباً ${sb.customerName}، تذكير بموعد التصوير (${sb.packageName}) مع ${sb.photographer} يوم ${sb.date} الساعة ${sb.timeSlot}. المتبقي: ${money(Math.max(0, sb.totalPrice - sb.depositPaid))}.`,
                      whatsappCountryCode,
                    )
                  : null;
                return (
                  <div key={sb.id} className="space-y-2 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-ink">{sb.customerName} · {sb.photographer}</span>
                      <Badge tone={st === "completed" ? "green" : st === "cancelled" ? "red" : "blue"}>{STUDIO_BOOKING_STATUS_LABELS[st]}</Badge>
                    </div>
                    <div className="text-muted num">{sb.packageName} · {sb.date} {sb.timeSlot} · الإجمالي: {money(sb.totalPrice)} · عربون: {money(sb.depositPaid)}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {st === "booked" && (
                        <>
                          <Btn size="sm" variant="success" onClick={() => setCompleteBooking(sb)}>إتمام وتسوية</Btn>
                          <Btn size="sm" variant="danger" onClick={() => handleCancelBooking(sb)}>إلغاء</Btn>
                        </>
                      )}
                      {waUrl && <a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-emerald-700"><MessageCircle className="h-3.5 w-3.5" /></a>}
                      <button type="button" onClick={() => setPrintBooking(sb)} className="text-blue-600"><Printer className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Deliver Ad Modal */}
      {deliverAd && (
        <Modal onClose={() => setDeliverAd(null)} title="تسليم أمر لوحة إعلانية">
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 text-xs num">
              العميل: <strong>{deliverAd.customerName}</strong> · المتبقي: <strong className="text-emerald-700">{money(Math.max(0, deliverAd.totalPrice - (deliverAd.depositPaid ?? 0)))}</strong>
            </div>
            <PaymentControls method={adDelivMethod} setMethod={setAdDelivMethod} partyId={adDelivPartyId} setPartyId={setAdDelivPartyId} customers={customers} cur={cur} />
            <Btn variant="success" className="w-full justify-center" onClick={handleConfirmDeliverAd}>تأكيد التسليم والترحيل</Btn>
          </div>
        </Modal>
      )}

      {/* Complete Booking Modal */}
      {completeBooking && (
        <Modal onClose={() => setCompleteBooking(null)} title="إتمام وتسوية حجز تصوير">
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 text-xs num">
              العميل: <strong>{completeBooking.customerName}</strong> · المتبقي: <strong className="text-emerald-700">{money(Math.max(0, completeBooking.totalPrice - completeBooking.depositPaid))}</strong>
            </div>
            <PaymentControls method={bkDelivMethod} setMethod={setBkDelivMethod} partyId={bkDelivPartyId} setPartyId={setBkDelivPartyId} customers={customers} cur={cur} />
            <Btn variant="success" className="w-full justify-center" onClick={handleConfirmCompleteBooking}>تأكيد الإتمام والترحيل</Btn>
          </div>
        </Modal>
      )}

      {/* Print Ad Job Modal */}
      {printAd && (
        <Modal onClose={() => setPrintAd(null)} title="أمر عمل لوحة إعلانية">
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-xs">
              <div className="text-center text-base font-extrabold">{companyName || "وكالة الدعاية والإعلان"}</div>
              <hr className="border-line" />
              <div className="grid grid-cols-2 gap-2 num">
                <div><strong>العميل:</strong> {printAd.customerName}</div>
                <div><strong>الخامة:</strong> {printAd.material}</div>
                <div><strong>الأبعاد:</strong> {printAd.lengthM}×{printAd.widthM} (×{printAd.qty})</div>
                <div><strong>المساحة:</strong> {printAd.areaSqm} م²</div>
                <div><strong>الإجمالي:</strong> {money(printAd.totalPrice)}</div>
                <div><strong>العربون:</strong> {money(printAd.depositPaid ?? 0)}</div>
              </div>
            </div>
            <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة الأمر</Btn>
          </div>
        </Modal>
      )}

      {/* Print Booking Contract Modal */}
      {printBooking && (
        <Modal onClose={() => setPrintBooking(null)} title="عقد حجز جلسة تصوير">
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-xs">
              <div className="text-center text-base font-extrabold">{companyName || "استوديو التصوير"}</div>
              <hr className="border-line" />
              <div className="grid grid-cols-2 gap-2 num">
                <div><strong>العميل:</strong> {printBooking.customerName}</div>
                <div><strong>المصور:</strong> {printBooking.photographer}</div>
                <div><strong>الموعد:</strong> {printBooking.date} {printBooking.timeSlot}</div>
                <div><strong>الباقة:</strong> {printBooking.packageName}</div>
                <div><strong>الإجمالي:</strong> {money(printBooking.totalPrice)}</div>
                <div><strong>العربون:</strong> {money(printBooking.depositPaid)}</div>
              </div>
            </div>
            <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة العقد</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
