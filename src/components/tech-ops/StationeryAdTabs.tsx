"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, BookOpen, Camera, Printer, Ruler } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import {
  PRINT_STAGE_LABELS,
  computeAdBannerQuote,
  computeCopierAudit,
  hasPhotographerConflict,
  type PrintStage,
  type TechOpsState,
} from "@/lib/tech-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

interface Props {
  state: TechOpsState;
  persist: (next: TechOpsState) => void;
  today: string;
  money: (n: number) => string;
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function StationeryTab({ state, persist, today, money, toast }: Props) {
  const [machine, setMachine] = useState("Canon iR-4545");
  const [prevM, setPrevM] = useState("129150");
  const [currM, setCurrM] = useState("129800");
  const [rateCopy, setRateCopy] = useState("30");
  const [actualCash, setActualCash] = useState("19000");

  const auditPreview = useMemo(
    () =>
      computeCopierAudit({
        prevMeter: Number(prevM) || 0,
        currMeter: Number(currM) || 0,
        pricePerCopy: Number(rateCopy) || 0,
        actualCash: Number(actualCash) || 0,
      }),
    [prevM, currM, rateCopy, actualCash],
  );

  const handleSaveAudit = () => {
    if (!auditPreview.ok) {
      toast("error", auditPreview.error || "قراءة العداد غير صحيحة.");
      return;
    }
    persist({
      ...state,
      copierAudits: [
        {
          id: makeId("CA"),
          date: today,
          machineName: machine,
          prevMeter: Number(prevM) || 0,
          currMeter: Number(currM) || 0,
          pricePerCopy: Number(rateCopy) || 0,
          copies: auditPreview.copies,
          expectedCash: auditPreview.expectedCash,
          actualCash: Number(actualCash) || 0,
          variance: auditPreview.variance,
        },
        ...state.copierAudits,
      ],
    });
    toast(auditPreview.variance < 0 ? "warn" : "success", `تم تسجيل قراءة العداد (${auditPreview.copies} ورقة).`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className={`${CARD} p-5`}>
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Printer className="h-5 w-5 text-blue-600" />
            تدقيق عداد آلة التصوير اليومي ومنع التسرب
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="الآلة"><input className={inputCls} value={machine} onChange={(e) => setMachine(e.target.value)} /></Field>
            <Field label="سعر الورقة الواحدة"><input type="number" className={inputCls} value={rateCopy} onChange={(e) => setRateCopy(e.target.value)} /></Field>
            <Field label="العداد السابق"><input type="number" className={inputCls} value={prevM} onChange={(e) => setPrevM(e.target.value)} /></Field>
            <Field label="العداد الحالي"><input type="number" className={inputCls} value={currM} onChange={(e) => setCurrM(e.target.value)} /></Field>
            <div className="sm:col-span-2">
              <Field label="النقد الفعلي بالصندوق"><input type="number" className={inputCls} value={actualCash} onChange={(e) => setActualCash(e.target.value)} /></Field>
            </div>
          </div>
          {auditPreview.ok && (
            <div className="mt-3 rounded-2xl border border-line bg-slate-50/80 p-3 text-xs">
              <div className="flex justify-between"><span>عدد الأوراق المطبوعة:</span><strong>{auditPreview.copies}</strong></div>
              <div className="mt-1 flex justify-between"><span>الإيراد المتوقع:</span><strong>{money(auditPreview.expectedCash)}</strong></div>
              <div className="mt-1 flex justify-between font-extrabold">
                <span>الفارق (عجز / زيادة):</span>
                <span className={auditPreview.variance < 0 ? "text-rose-600" : "text-emerald-700"}>
                  {auditPreview.variance < 0
                    ? `عجز ${money(Math.abs(auditPreview.variance))}`
                    : auditPreview.variance > 0
                      ? `زيادة ${money(auditPreview.variance)}`
                      : "متطابق (0)"}
                </span>
              </div>
            </div>
          )}
          <Btn variant="primary" className="mt-3 w-full" onClick={handleSaveAudit}>حفظ جرد العداد اليومي</Btn>
        </section>

        <section className={`${CARD} overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4 text-sm font-extrabold text-ink">
            <BookOpen className="h-4 w-4 text-emerald-600" /> أوامر المطابع التجارية (أوفست / ديجيتال)
          </div>
          <div className="divide-y divide-line">
            {state.printOrders.map((po) => (
              <div key={po.id} className="space-y-2 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-extrabold text-ink">{po.orderNo} — {po.jobTitle}</div>
                  <Badge tone="blue">{PRINT_STAGE_LABELS[po.stage]}</Badge>
                </div>
                <div className="text-muted">العميل: {po.customerName} · الورق: {po.paperGsm} · العدد: {po.copies}</div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-ink">الإجمالي: {money(po.totalPrice)} (عربون {money(po.depositPaid)})</span>
                  <select
                    className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                    value={po.stage}
                    onChange={(e) => persist({ ...state, printOrders: state.printOrders.map((x) => (x.id === po.id ? { ...x, stage: e.target.value as PrintStage } : x)) })}
                  >
                    {Object.entries(PRINT_STAGE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function AdStudioTab({ state, persist, today, money, toast }: Props) {
  const [cust, setCust] = useState("مطاعم الخليج");
  const [material, setMaterial] = useState<"بنر" | "فلكس" | "إستيكر" | "لوحة LED">("بنر");
  const [lenM, setLenM] = useState("4");
  const [widM, setWidM] = useState("1.5");
  const [qty, setQty] = useState("2");
  const [rateSqm, setRateSqm] = useState("4500");
  const [designFee, setDesignFee] = useState("8000");
  const [installFee, setInstallFee] = useState("15000");

  const [bDate, setBDate] = useState("2026-12-28");
  const [bTime, setBTime] = useState("17:00");
  const [bPhoto, setBPhoto] = useState("عدنان المصور");
  const [bCust, setBCust] = useState("");
  const [bPkg, setBPkg] = useState("جلسة تصوير منتجات + مونتاج");
  const [bDep, setBDep] = useState("20000");

  const quote = useMemo(
    () =>
      computeAdBannerQuote({
        lengthM: Number(lenM) || 0,
        widthM: Number(widM) || 0,
        qty: Number(qty) || 1,
        ratePerSqm: Number(rateSqm) || 0,
        designFee: Number(designFee) || 0,
        frameFee: 0,
        ledFee: 0,
        installFee: Number(installFee) || 0,
      }),
    [lenM, widM, qty, rateSqm, designFee, installFee],
  );

  const conflict = hasPhotographerConflict(state.studioBookings, { date: bDate, timeSlot: bTime, photographer: bPhoto });

  const handleAddAdJob = () => {
    persist({
      ...state,
      adJobs: [
        {
          id: makeId("AD"),
          date: today,
          customerName: cust.trim() || "عميل",
          material,
          lengthM: Number(lenM) || 0,
          widthM: Number(widM) || 0,
          qty: Number(qty) || 1,
          ratePerSqm: Number(rateSqm) || 0,
          addonsTotal: quote.addonsTotal,
          areaSqm: quote.areaSqm,
          totalPrice: quote.totalPrice,
        },
        ...state.adJobs,
      ],
    });
    toast("success", `تم حفظ طلب ${material} بمساحة ${quote.areaSqm} م² وإجمالي ${money(quote.totalPrice)}.`);
  };

  const handleAddBooking = () => {
    if (conflict) {
      toast("error", "يوجد تضارب في جدول هذا المصور في نفس التاريخ والوقت.");
      return;
    }
    if (!bCust.trim()) {
      toast("error", "أدخل اسم العميل.");
      return;
    }
    persist({
      ...state,
      studioBookings: [
        {
          id: makeId("SB"),
          date: bDate,
          timeSlot: bTime,
          photographer: bPhoto,
          customerName: bCust.trim(),
          packageName: bPkg,
          totalPrice: Math.max(Number(bDep) || 0, 45000),
          depositPaid: Number(bDep) || 0,
          deliveryDate: bDate,
        },
        ...state.studioBookings,
      ],
    });
    setBCust("");
    toast("success", "تم تثبيت حجز الاستوديو بدون تضارب.");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className={`${CARD} p-5`}>
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Ruler className="h-5 w-5 text-blue-600" />
            تمتير اللوحات والبنرات والإستيكر (م²)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="العميل"><input className={inputCls} value={cust} onChange={(e) => setCust(e.target.value)} /></Field>
            <Field label="الخامة">
              <select className={inputCls} value={material} onChange={(e) => setMaterial(e.target.value as "بنر" | "فلكس" | "إستيكر" | "لوحة LED")}>
                <option value="بنر">بنر</option>
                <option value="فلكس">فلكس</option>
                <option value="إستيكر">إستيكر</option>
                <option value="لوحة LED">لوحة LED</option>
              </select>
            </Field>
            <Field label="الطول (م)"><input type="number" step="0.1" className={inputCls} value={lenM} onChange={(e) => setLenM(e.target.value)} /></Field>
            <Field label="العرض (م)"><input type="number" step="0.1" className={inputCls} value={widM} onChange={(e) => setWidM(e.target.value)} /></Field>
            <Field label="العدد"><input type="number" min={1} className={inputCls} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
            <Field label="سعر المتر المربع"><input type="number" className={inputCls} value={rateSqm} onChange={(e) => setRateSqm(e.target.value)} /></Field>
            <Field label="أجر التصميم"><input type="number" className={inputCls} value={designFee} onChange={(e) => setDesignFee(e.target.value)} /></Field>
            <Field label="أجر التركيب"><input type="number" className={inputCls} value={installFee} onChange={(e) => setInstallFee(e.target.value)} /></Field>
          </div>
          <div className="mt-3 flex items-center justify-between rounded-2xl border border-line bg-slate-50/80 p-3 text-sm font-extrabold">
            <span>المساحة: {quote.areaSqm} م²</span>
            <span className="text-blue-700">الإجمالي: {money(quote.totalPrice)}</span>
          </div>
          <Btn variant="primary" className="mt-3 w-full" onClick={handleAddAdJob}>حفظ أمر الطباعة واللوحة</Btn>
        </section>

        <section className={`${CARD} p-5`}>
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Camera className="h-5 w-5 text-emerald-600" />
            حجوزات استوديو التصوير (منع التضارب)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="التاريخ"><input type="date" className={inputCls} value={bDate} onChange={(e) => setBDate(e.target.value)} /></Field>
            <Field label="الوقت"><input type="time" className={inputCls} value={bTime} onChange={(e) => setBTime(e.target.value)} /></Field>
            <Field label="المصور">
              <select className={inputCls} value={bPhoto} onChange={(e) => setBPhoto(e.target.value)}>
                <option value="عدنان المصور">عدنان المصور</option>
                <option value="هيثم للمونتاج">هيثم للمونتاج</option>
              </select>
            </Field>
            <Field label="اسم العميل"><input className={inputCls} value={bCust} onChange={(e) => setBCust(e.target.value)} placeholder="شركة الرواد" /></Field>
            <Field label="الباقة"><input className={inputCls} value={bPkg} onChange={(e) => setBPkg(e.target.value)} /></Field>
            <Field label="العربون"><input type="number" className={inputCls} value={bDep} onChange={(e) => setBDep(e.target.value)} /></Field>
          </div>
          {conflict && (
            <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
              <AlertTriangle className="h-4 w-4" /> تنبيه: {bPhoto} محجوز بالفعل في {bDate} الساعة {bTime}!
            </div>
          )}
          <Btn variant="success" className="mt-3 w-full" onClick={handleAddBooking} disabled={conflict}>
            تثبيت الموعد وتسجيل العربون
          </Btn>
          <div className="mt-4 space-y-2 text-xs">
            {state.studioBookings.map((sb) => (
              <div key={sb.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-slate-50 px-3 py-2">
                <span><strong>{sb.customerName}</strong> · {sb.photographer} ({sb.date} {sb.timeSlot})</span>
                <Badge tone="green">عربون {money(sb.depositPaid)}</Badge>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
