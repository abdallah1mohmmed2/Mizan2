"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Search, ShieldCheck, Trash2, Truck, Tv } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import {
  buildApplianceServiceEntry,
  computeInstallmentPlan,
  computeWarrantyExpiry,
  getWarrantyStatus,
  validateApplianceSerial,
  type ApplianceDispatchRecord,
  type ApplianceStatus,
  type WarrantyKind,
} from "@/lib/furniture-ops";
import type { FurnitureTabProps } from "./CustomOrdersTab";

const STATUS_META: Record<ApplianceStatus, { label: string; tone: "amber" | "blue" | "navy" | "green" | "red" }> = {
  sold: { label: "مُباع (بانتظار جدولة)", tone: "amber" },
  scheduled: { label: "مجدول للتوصيل", tone: "blue" },
  delivered: { label: "تم التوصيل", tone: "navy" },
  installed: { label: "تم التركيب والتشغيل", tone: "green" },
  warranty_claim: { label: "بلاغ ضمان", tone: "red" },
};

const WARRANTY_KIND_LABEL: Record<WarrantyKind, string> = {
  agent: "ضمان وكيل",
  store: "ضمان محل",
  check: "ضمان فحص",
};

export function AppliancesTab({ state, persist, today, cur, rate, money, submitEntry, toast }: FurnitureTabProps) {
  const [serialNo, setSerialNo] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [warrantyMonths, setWarrantyMonths] = useState("12");
  const [warrantyKind, setWarrantyKind] = useState<WarrantyKind>("agent");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [scheduledDate, setScheduledDate] = useState(today);
  const [technicianName, setTechnicianName] = useState("");
  const [price, setPrice] = useState("0");
  const [deliveryFee, setDeliveryFee] = useState("0");
  const [installFee, setInstallFee] = useState("0");
  const [useInstallments, setUseInstallments] = useState(false);
  const [downPayment, setDownPayment] = useState("0");
  const [instMonths, setInstMonths] = useState("6");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");

  const previewExpiry = useMemo(
    () => computeWarrantyExpiry(today, Number(warrantyMonths) || 0),
    [today, warrantyMonths],
  );
  const previewPlan = useMemo(
    () => (useInstallments ? computeInstallmentPlan(Number(price) || 0, Number(downPayment) || 0, Number(instMonths) || 0) : null),
    [useInstallments, price, downPayment, instMonths],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return state.appliances;
    return state.appliances.filter((a) =>
      `${a.ticketNo} ${a.serialNo} ${a.brand} ${a.model} ${a.customerName} ${a.phone}`.toLowerCase().includes(q),
    );
  }, [state.appliances, search]);

  const activeWarrantyCount = useMemo(
    () => state.appliances.filter((a) => getWarrantyStatus(a.warrantyExpiry, today).state !== "expired").length,
    [state.appliances, today],
  );

  const handleAdd = () => {
    const ser = validateApplianceSerial(serialNo, state.appliances);
    if (!ser.ok) {
      toast("warn", ser.error);
      return;
    }
    if (!model.trim() || !customerName.trim()) {
      toast("warn", "أدخل موديل الجهاز واسم العميل.");
      return;
    }
    const ticketNo = `AP-${2001 + state.appliances.length}`;
    const rec: ApplianceDispatchRecord = {
      id: `AP-${Date.now().toString(36).toUpperCase()}`,
      ticketNo,
      serialNo: ser.serial,
      brand: brand.trim() || "عام",
      model: model.trim(),
      customerName: customerName.trim(),
      phone: phone.trim(),
      saleDate: today,
      warrantyMonths: Math.max(0, Math.floor(Number(warrantyMonths) || 0)),
      warrantyExpiry: previewExpiry,
      warrantyKind,
      deliveryAddress: deliveryAddress.trim(),
      scheduledDate,
      technicianName: technicianName.trim(),
      price: Math.max(0, Number(price) || 0),
      deliveryFee: Math.max(0, Number(deliveryFee) || 0),
      installFee: Math.max(0, Number(installFee) || 0),
      status: deliveryAddress.trim() || technicianName.trim() ? "scheduled" : "sold",
      ...(previewPlan ? { installmentPlan: previewPlan } : {}),
      notes: notes.trim(),
      currency: cur,
      date: today,
      servicePosted: false,
    };
    persist({ ...state, appliances: [rec, ...state.appliances] });
    setSerialNo("");
    setModel("");
    setCustomerName("");
    setPhone("");
    setDeliveryAddress("");
    setNotes("");
    toast("success", `تم تسجيل الجهاز ${ser.serial}`, `ينتهي الضمان في ${rec.warrantyExpiry}`);
  };

  const updateStatus = (id: string, status: ApplianceStatus) => {
    persist({
      ...state,
      appliances: state.appliances.map((a) => (a.id === id ? { ...a, status } : a)),
    });
  };

  const postServiceFees = (rec: ApplianceDispatchRecord) => {
    if (rec.servicePosted) return;
    const entry = buildApplianceServiceEntry({
      date: today,
      ticketNo: rec.ticketNo,
      customerName: rec.customerName,
      deliveryFee: rec.deliveryFee,
      installFee: rec.installFee,
      cur,
      rate,
    });
    if (!entry) {
      toast("info", "لا توجد أجور توصيل أو تركيب لترحيلها.");
      return;
    }
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل أجور التوصيل والتركيب", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      appliances: state.appliances.map((a) => (a.id === rec.id ? { ...a, servicePosted: true } : a)),
    });
    toast("success", `تم ترحيل أجور التوصيل والتركيب (${rec.ticketNo})`, res.entry?.no ? `قيد ${res.entry.no}` : undefined);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">إجمالي الأجهزة المسجلة</div>
          <div className="num mt-1 text-xl font-extrabold text-navy-900">{state.appliances.length}</div>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">أجهزة تحت الضمان</div>
          <div className="num mt-1 text-xl font-extrabold text-ok">{activeWarrantyCount}</div>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">بانتظار التوصيل/التركيب</div>
          <div className="num mt-1 text-xl font-extrabold text-blue-700">
            {state.appliances.filter((a) => a.status === "sold" || a.status === "scheduled").length}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">بلاغات ضمان مفتوحة</div>
          <div className="num mt-1 text-xl font-extrabold text-bad">
            {state.appliances.filter((a) => a.status === "warranty_claim").length}
          </div>
        </div>
      </div>

      <section className="rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Tv size={16} className="text-blue-mid" /> تسجيل جهاز كهربائي (سيريال إلزامي + ضمان + توصيل وتركيب)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="الرقم التسلسلي (Serial) *">
            <input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} className={`${inputCls} num`} dir="ltr" placeholder="LG-AC-998811" />
          </Field>
          <Field label="الماركة">
            <input value={brand} onChange={(e) => setBrand(e.target.value)} className={inputCls} placeholder="LG / Samsung / Gree" />
          </Field>
          <Field label="الموديل / نوع الجهاز *">
            <input value={model} onChange={(e) => setModel(e.target.value)} className={inputCls} placeholder="ثلاجة 18 قدم / مكيف سبليت" />
          </Field>
          <Field label="اسم العميل *">
            <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={inputCls} placeholder="اسم المشتري" />
          </Field>

          <Field label="رقم الجوال">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputCls} num`} dir="ltr" placeholder="777000111" />
          </Field>
          <Field label="مدة الضمان (أشهر)">
            <input type="number" min="0" step="1" value={warrantyMonths} onChange={(e) => setWarrantyMonths(e.target.value)} className={`${inputCls} num`} />
          </Field>
          <Field label="نوع الضمان">
            <select value={warrantyKind} onChange={(e) => setWarrantyKind(e.target.value as WarrantyKind)} className={inputCls}>
              {(Object.keys(WARRANTY_KIND_LABEL) as WarrantyKind[]).map((k) => (
                <option key={k} value={k}>{WARRANTY_KIND_LABEL[k]}</option>
              ))}
            </select>
          </Field>
          <Field label="موعد التوصيل والتركيب">
            <input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className={inputCls} />
          </Field>

          <Field label="عنوان التوصيل">
            <input value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} className={inputCls} placeholder="الحي، الشارع، رقم الشقة" />
          </Field>
          <Field label="فني التركيب / السائق">
            <input value={technicianName} onChange={(e) => setTechnicianName(e.target.value)} className={inputCls} placeholder="اسم الفني" />
          </Field>
          <Field label="سعر الجهاز">
            <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} className={`${inputCls} num`} />
          </Field>
          <Field label="أجرة التوصيل / التركيب">
            <div className="grid grid-cols-2 gap-1.5">
              <input type="number" min="0" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} className={`${inputCls} num`} placeholder="توصيل" aria-label="أجرة التوصيل" />
              <input type="number" min="0" value={installFee} onChange={(e) => setInstallFee(e.target.value)} className={`${inputCls} num`} placeholder="تركيب" aria-label="أجرة التركيب" />
            </div>
          </Field>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-paper p-3 text-xs">
          <label className="flex cursor-pointer items-center gap-2 font-bold text-navy-900">
            <input type="checkbox" checked={useInstallments} onChange={(e) => setUseInstallments(e.target.checked)} />
            تفعيل خطة تقسيط للجهاز
          </label>
          {useInstallments && (
            <>
              <input type="number" min="0" value={downPayment} onChange={(e) => setDownPayment(e.target.value)} className={`${inputCls} num h-8 w-32`} placeholder="الدفعة الأولى" />
              <input type="number" min="1" value={instMonths} onChange={(e) => setInstMonths(e.target.value)} className={`${inputCls} num h-8 w-24`} placeholder="عدد الأشهر" />
              {previewPlan && (
                <span className="font-bold text-blue-700">
                  القسط الشهري: <b className="num">{money(previewPlan.monthlyAmount)}</b> × {previewPlan.months} شهر
                </span>
              )}
            </>
          )}
          <span className="ms-auto inline-flex items-center gap-1 font-bold text-ok">
            <ShieldCheck size={14} /> نهاية الضمان: <b className="num" dir="ltr">{previewExpiry}</b>
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} max-w-md`} placeholder="ملاحظات الفحص أو تمديد النحاس..." />
          <Btn variant="primary" onClick={handleAdd}>
            <CheckCircle2 size={15} /> حفظ وتوثيق السيريال
          </Btn>
        </div>
      </section>

      <section className="space-y-3 rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Truck size={16} className="text-blue-mid" /> التحقق الفوري من السيريال والضمان والتوصيل ({filtered.length})
          </h3>
          <div className="relative w-full sm:w-72">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بالسيريال أو العميل أو الموديل..." className={`${inputCls} h-9 ps-8 text-xs`} />
          </div>
        </div>

        <div className="space-y-2.5">
          {filtered.map((rec) => {
            const ws = getWarrantyStatus(rec.warrantyExpiry, today);
            const feeTotal = rec.deliveryFee + rec.installFee;
            return (
              <div key={rec.id} className="rounded-2xl border border-line bg-paper/60 p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="num rounded bg-navy-50 px-2 py-0.5 font-mono font-bold text-navy-900" dir="ltr">{rec.serialNo}</span>
                      <span className="font-extrabold text-navy-900">{rec.brand} — {rec.model}</span>
                      <Badge tone={ws.tone}>{ws.label} ({WARRANTY_KIND_LABEL[rec.warrantyKind]})</Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
                      <span>العميل: <b className="text-ink">{rec.customerName}</b></span>
                      <span>ينتهي الضمان: <b className="num" dir="ltr">{rec.warrantyExpiry}</b></span>
                      <span>التوصيل: <b className="num">{rec.scheduledDate}</b></span>
                      {rec.technicianName && <span>الفني: <b>{rec.technicianName}</b></span>}
                      {rec.deliveryAddress && <span>العنوان: <b>{rec.deliveryAddress}</b></span>}
                    </div>
                    {rec.installmentPlan && (
                      <div className="mt-1 text-[11px] font-bold text-blue-700">
                        تقسيط: مقدم {money(rec.installmentPlan.downPayment)} · قسط {money(rec.installmentPlan.monthlyAmount)} × {rec.installmentPlan.months} شهر
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <select
                      value={rec.status}
                      onChange={(e) => updateStatus(rec.id, e.target.value as ApplianceStatus)}
                      className="h-8 rounded-lg border border-line bg-white px-2 text-[11px] font-bold"
                    >
                      {(Object.keys(STATUS_META) as ApplianceStatus[]).map((s) => (
                        <option key={s} value={s}>{STATUS_META[s].label}</option>
                      ))}
                    </select>
                    {feeTotal > 0 && (
                      <span className="num text-[11px] text-muted">توصيل+تركيب: {money(feeTotal)}</span>
                    )}
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-line pt-2">
                  {feeTotal > 0 && !rec.servicePosted && (
                    <Btn size="sm" variant="outline" onClick={() => postServiceFees(rec)}>ترحيل أجور التوصيل/التركيب</Btn>
                  )}
                  {rec.servicePosted && <Badge tone="green">الأجور مرحّلة</Badge>}
                  <button
                    type="button"
                    onClick={() => persist({ ...state, appliances: state.appliances.filter((a) => a.id !== rec.id) })}
                    className="rounded-lg p-1.5 text-bad hover:bg-bad-soft"
                    aria-label="حذف"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="rounded-2xl border border-dashed border-line p-8 text-center text-xs text-muted">
              لا توجد أجهزة مطابقة لبحثك.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
