"use client";

import { useState } from "react";
import { BookOpen, MessageCircle, Package, Plus, Printer, ShoppingBag, Trash2 } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  PRINT_STAGE_LABELS,
  buildCopierAuditEntryInput,
  buildPrintDeliveryEntryInput,
  buildPrintDepositEntryInput,
  buildPrintRefundEntryInput,
  buildSchoolBundleSaleEntryInput,
  buildTechWhatsAppUrl,
  computeCopierAudit,
  type PrintPressOrder,
  type PrintStage,
  type TechPaymentMethod,
} from "@/lib/tech-ops";
import type { TechTabProps } from "./TechOpsManager";
import { PaymentControls, makeTechId } from "./TechShared";

export function StationeryTab({ state, persist, today, cur, rate, customers, companyName, whatsappCountryCode, money, submitEntry, toast }: TechTabProps) {
  const defaultMethod: TechPaymentMethod = cur === "YER" ? "cash" : "bank";

  // Copier audit
  const [machine, setMachine] = useState("");
  const [colorMode, setColorMode] = useState<"bw" | "color">("bw");
  const [duplex, setDuplex] = useState(false);
  const [prevM, setPrevM] = useState("");
  const [currM, setCurrM] = useState("");
  const [rateCopy, setRateCopy] = useState("");
  const [actualCash, setActualCash] = useState("");
  const [copierMethod, setCopierMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");

  // Print order create
  const [poCust, setPoCust] = useState("");
  const [poPhone, setPoPhone] = useState("");
  const [poTitle, setPoTitle] = useState("");
  const [poGsm, setPoGsm] = useState("");
  const [poCopies, setPoCopies] = useState("");
  const [poTotal, setPoTotal] = useState("");
  const [poDep, setPoDep] = useState("");
  const [poDue, setPoDue] = useState(today);
  const [poDepMethod, setPoDepMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");

  // Print order delivery modal & print
  const [deliverOrder, setDeliverOrder] = useState<PrintPressOrder | null>(null);
  const [delivMethod, setDelivMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [delivPartyId, setDelivPartyId] = useState("");
  const [printOrder, setPrintOrder] = useState<PrintPressOrder | null>(null);

  // School bundles
  const [bndName, setBndName] = useState("");
  const [bndGrade, setBndGrade] = useState("");
  const [bndItems, setBndItems] = useState("");
  const [bndPrice, setBndPrice] = useState("");
  const [bndCost, setBndCost] = useState("");
  const [bndMethod, setBndMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [bndPartyId, setBndPartyId] = useState("");

  const auditPreview = computeCopierAudit({
    prevMeter: Number(prevM) || 0,
    currMeter: Number(currM) || 0,
    pricePerCopy: Number(rateCopy) || 0,
    actualCash: Number(actualCash) || 0,
  });

  const handleSaveAudit = () => {
    if (!machine.trim() || !prevM.trim() || !currM.trim() || !rateCopy.trim()) {
      toast("error", "أدخل اسم الآلة والقراءتين وسعر الورقة.");
      return;
    }
    if (!auditPreview.ok) {
      toast("error", auditPreview.error || "قراءة العداد غير صحيحة.");
      return;
    }
    const entry = buildCopierAuditEntryInput({
      date: today,
      machineName: machine.trim(),
      copies: auditPreview.copies,
      expectedCash: auditPreview.expectedCash,
      actualCash: Number(actualCash) || 0,
      paymentMethod: copierMethod,
      cur,
      rate,
    });
    let entryNo = "";
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل جرد العداد.");
        return;
      }
      entryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      copierAudits: [
        {
          id: makeTechId("CA"),
          date: today,
          machineName: machine.trim(),
          colorMode,
          duplex,
          prevMeter: Number(prevM) || 0,
          currMeter: Number(currM) || 0,
          pricePerCopy: Number(rateCopy) || 0,
          copies: auditPreview.copies,
          expectedCash: auditPreview.expectedCash,
          actualCash: Number(actualCash) || 0,
          variance: auditPreview.variance,
          paymentMethod: copierMethod,
          entryNo: entryNo || undefined,
        },
        ...state.copierAudits,
      ],
    });
    setPrevM(currM);
    setCurrM("");
    setActualCash("");
    toast(auditPreview.variance < 0 ? "warn" : "success", `تم تسجيل وترحيل جرد العداد (${auditPreview.copies} ورقة)${entryNo ? ` — قيد ${entryNo}` : ""}.`);
  };

  const handleAddPrintOrder = () => {
    const total = round2(Number(poTotal) || 0);
    const dep = round2(Math.min(total, Math.max(0, Number(poDep) || 0)));
    if (!poCust.trim() || !poTitle.trim() || total <= 0) {
      toast("error", "أدخل العميل وعنوان الطلب والسعر الإجمالي.");
      return;
    }
    const orderNo = `PR-${301 + state.printOrders.length}`;
    let depEntryNo = "";
    if (dep > 0) {
      const res = submitEntry(
        buildPrintDepositEntryInput({ date: today, desc: `عربون أمر مطبعة ${orderNo} — ${poCust.trim()}`, deposit: dep, paymentMethod: poDepMethod, cur, rate }),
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
      printOrders: [
        {
          id: makeTechId("PO"),
          orderNo,
          date: today,
          dueDate: poDue || undefined,
          customerName: poCust.trim(),
          customerPhone: poPhone.trim() || undefined,
          jobTitle: poTitle.trim(),
          paperGsm: poGsm.trim() || "—",
          copies: Math.max(1, Math.floor(Number(poCopies) || 1)),
          totalPrice: total,
          depositPaid: dep,
          stage: "design",
          depositEntryNo: depEntryNo || undefined,
        },
        ...state.printOrders,
      ],
    });
    setPoCust("");
    setPoPhone("");
    setPoTitle("");
    setPoGsm("");
    setPoCopies("");
    setPoTotal("");
    setPoDep("");
    toast("success", `تم إنشاء أمر المطبعة ${orderNo}${depEntryNo ? ` (قيد عربون ${depEntryNo})` : ""}.`);
  };

  const handleConfirmDeliverOrder = () => {
    if (!deliverOrder) return;
    const balance = round2(Math.max(0, deliverOrder.totalPrice - deliverOrder.depositPaid));
    if (balance > 0 && delivMethod === "credit" && !delivPartyId) {
      toast("error", "اختر العميل لترحيل المتبقي بالآجل.");
      return;
    }
    const res = submitEntry(
      buildPrintDeliveryEntryInput({
        date: today,
        desc: `تسليم أمر مطبعة ${deliverOrder.orderNo} — ${deliverOrder.customerName}`,
        totalPrice: deliverOrder.totalPrice,
        depositPaid: deliverOrder.depositPaid,
        paymentMethod: delivMethod,
        partyId: delivPartyId || undefined,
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
      printOrders: state.printOrders.map((o) =>
        o.id === deliverOrder.id ? { ...o, stage: "delivered", deliveryEntryNo: res.entry?.no, paymentMethod: delivMethod } : o,
      ),
    });
    setDeliverOrder(null);
    toast("success", `تم تسليم ${deliverOrder.orderNo} وترحيل القيد (${res.entry?.no ?? ""}).`);
  };

  const handleCancelOrder = (po: PrintPressOrder) => {
    let refundEntryNo = "";
    if (po.depositPaid > 0 && po.stage !== "delivered") {
      const res = submitEntry(
        buildPrintRefundEntryInput({ date: today, desc: `رد عربون أمر ملغي ${po.orderNo}`, deposit: po.depositPaid, paymentMethod: poDepMethod, cur, rate }),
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
      printOrders: state.printOrders.map((o) =>
        o.id === po.id ? { ...o, stage: "cancelled", refundEntryNo: refundEntryNo || undefined } : o,
      ),
    });
    toast("success", `تم إلغاء الطلب ${po.orderNo}${refundEntryNo ? ` ورد العربون (${refundEntryNo})` : ""}.`);
  };

  const handleAddBundle = () => {
    const price = round2(Number(bndPrice) || 0);
    if (!bndName.trim() || price <= 0) {
      toast("error", "أدخل اسم الباقة المدرسية وسعرها.");
      return;
    }
    persist({
      ...state,
      schoolBundles: [
        {
          id: makeTechId("SB"),
          name: bndName.trim(),
          gradeLabel: bndGrade.trim() || "عام",
          itemsSummary: bndItems.trim() || "—",
          price,
          costPrice: bndCost.trim() ? round2(Math.max(0, Number(bndCost) || 0)) : undefined,
          soldCount: 0,
        },
        ...state.schoolBundles,
      ],
    });
    setBndName("");
    setBndGrade("");
    setBndItems("");
    setBndPrice("");
    setBndCost("");
    toast("success", "تمت إضافة الباقة المدرسية.");
  };

  const handleSellBundle = (id: string) => {
    const b = state.schoolBundles.find((x) => x.id === id);
    if (!b) return;
    if (bndMethod === "credit" && !bndPartyId) {
      toast("error", "اختر العميل للبيع الآجل.");
      return;
    }
    const res = submitEntry(
      buildSchoolBundleSaleEntryInput({
        date: today,
        bundleName: b.name,
        qty: 1,
        unitPrice: b.price,
        unitCost: b.costPrice,
        paymentMethod: bndMethod,
        partyId: bndPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل بيع الباقة.");
      return;
    }
    persist({
      ...state,
      schoolBundles: state.schoolBundles.map((x) => (x.id === id ? { ...x, soldCount: x.soldCount + 1 } : x)),
    });
    toast("success", `تم بيع باقة ${b.name} (${res.entry?.no ?? ""}).`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Copier audit */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Printer className="h-5 w-5 text-blue-600" />
            تدقيق عداد آلة التصوير اليومي (وترحيل العجز / الزيادة)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم الآلة *"><input className={inputCls} value={machine} onChange={(e) => setMachine(e.target.value)} placeholder="مثال: Canon iR-4545" /></Field>
            <Field label="النوع">
              <select className={inputCls} value={colorMode} onChange={(e) => setColorMode(e.target.value as "bw" | "color")}>
                <option value="bw">أبيض وأسود</option>
                <option value="color">ملوّن</option>
              </select>
            </Field>
            <Field label="العداد السابق *"><input type="number" min="0" className={`${inputCls} num`} value={prevM} onChange={(e) => setPrevM(e.target.value)} /></Field>
            <Field label="العداد الحالي *"><input type="number" min="0" className={`${inputCls} num`} value={currM} onChange={(e) => setCurrM(e.target.value)} /></Field>
            <Field label="سعر الورقة *"><input type="number" min="0" className={`${inputCls} num`} value={rateCopy} onChange={(e) => setRateCopy(e.target.value)} /></Field>
            <Field label="النقد الفعلي بالصندوق"><input type="number" min="0" className={`${inputCls} num`} value={actualCash} onChange={(e) => setActualCash(e.target.value)} /></Field>
            <Field label="طريقة الإيداع">
              <select className={inputCls} value={copierMethod} onChange={(e) => setCopierMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
                {cur === "YER" && <option value="cash">نقدي (الصندوق)</option>}
                <option value="bank">بنكي / تحويل</option>
              </select>
            </Field>
            <Field label="خيار الطباعة">
              <label className="flex h-[42px] items-center gap-2 rounded-xl border border-line bg-slate-50 px-3 text-xs font-bold">
                <input type="checkbox" checked={duplex} onChange={(e) => setDuplex(e.target.checked)} /> طباعة وجهين (Duplex)
              </label>
            </Field>
          </div>
          {auditPreview.ok && (prevM || currM) && (
            <div className="rounded-2xl border border-line bg-slate-50 p-3 text-xs num space-y-1">
              <div className="flex justify-between"><span>عدد الأوراق:</span><strong>{auditPreview.copies}</strong></div>
              <div className="flex justify-between"><span>الإيراد المتوقع:</span><strong>{money(auditPreview.expectedCash)}</strong></div>
              <div className="flex justify-between font-extrabold">
                <span>الفارق:</span>
                <span className={auditPreview.variance < 0 ? "text-rose-600" : "text-emerald-700"}>
                  {auditPreview.variance < 0 ? `عجز ${money(Math.abs(auditPreview.variance))}` : auditPreview.variance > 0 ? `زيادة ${money(auditPreview.variance)}` : "متطابق"}
                </span>
              </div>
            </div>
          )}
          <Btn variant="primary" className="w-full justify-center" onClick={handleSaveAudit}>حفظ وترحيل جرد العداد</Btn>
        </section>

        {/* Add Print Order */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <BookOpen className="h-5 w-5 text-emerald-600" />
            أمر مطبعة جديد (أوفست / ديجيتال)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم العميل *"><input className={inputCls} value={poCust} onChange={(e) => setPoCust(e.target.value)} /></Field>
            <Field label="الجوال (واتساب)"><input className={inputCls} value={poPhone} onChange={(e) => setPoPhone(e.target.value)} /></Field>
            <Field label="عنوان المهمة *" className="sm:col-span-2"><input className={inputCls} value={poTitle} onChange={(e) => setPoTitle(e.target.value)} placeholder="مثال: 50 دفتر فواتير A5 كربوني" /></Field>
            <Field label="نوع الورق / GSM"><input className={inputCls} value={poGsm} onChange={(e) => setPoGsm(e.target.value)} placeholder="80 جرام + كرتون 250" /></Field>
            <Field label="الكمية / النسخ"><input type="number" min="1" className={`${inputCls} num`} value={poCopies} onChange={(e) => setPoCopies(e.target.value)} /></Field>
            <Field label="السعر الإجمالي *"><input type="number" min="0" className={`${inputCls} num`} value={poTotal} onChange={(e) => setPoTotal(e.target.value)} /></Field>
            <Field label="العربون (2102)"><input type="number" min="0" className={`${inputCls} num`} value={poDep} onChange={(e) => setPoDep(e.target.value)} /></Field>
            <Field label="تاريخ التسليم"><input type="date" className={inputCls} value={poDue} onChange={(e) => setPoDue(e.target.value)} /></Field>
            <Field label="قبض العربون">
              <select className={inputCls} value={poDepMethod} onChange={(e) => setPoDepMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
                {cur === "YER" && <option value="cash">نقدي</option>}
                <option value="bank">بنكي</option>
              </select>
            </Field>
          </div>
          <Btn variant="success" className="w-full justify-center" onClick={handleAddPrintOrder}><Plus className="h-4 w-4" /> حفظ أمر المطبعة</Btn>
        </section>
      </div>

      {/* Copier Audit History */}
      <section className="surface-card overflow-hidden">
        <div className="border-b border-line px-5 py-3 text-sm font-extrabold text-ink">سجل جرد العدادات السابقة ({state.copierAudits.length})</div>
        {state.copierAudits.length === 0 ? (
          <div className="p-5 text-center text-xs text-muted">لا توجد قراءات عداد مسجّلة بعد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 font-bold text-muted">
                <tr>
                  <th className="px-4 py-2">التاريخ</th>
                  <th className="px-4 py-2">الآلة</th>
                  <th className="px-4 py-2">القراءة (من ← إلى)</th>
                  <th className="px-4 py-2">الأوراق</th>
                  <th className="px-4 py-2">المتوقع / الفعلي</th>
                  <th className="px-4 py-2">الفارق</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.copierAudits.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 num">{c.date}</td>
                    <td className="px-4 py-2 font-bold">{c.machineName} <span className="text-muted">({c.colorMode === "color" ? "ملوّن" : "أبيض وأسود"})</span></td>
                    <td className="px-4 py-2 num">{c.prevMeter} ← {c.currMeter}</td>
                    <td className="px-4 py-2 num">{c.copies}</td>
                    <td className="px-4 py-2 num">{money(c.expectedCash)} / {money(c.actualCash)}</td>
                    <td className={`px-4 py-2 font-bold num ${c.variance < 0 ? "text-rose-600" : "text-emerald-700"}`}>
                      {c.variance < 0 ? `عجز ${money(Math.abs(c.variance))}` : money(c.variance)}
                    </td>
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => persist({ ...state, copierAudits: state.copierAudits.filter((x) => x.id !== c.id) })}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Print Orders & School Bundles */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-extrabold text-ink">أوامر المطابع ({state.printOrders.length})</div>
          {state.printOrders.length === 0 ? (
            <div className="p-5 text-center text-xs text-muted">لا توجد أوامر مطبعة مسجّلة.</div>
          ) : (
            <div className="divide-y divide-line">
              {state.printOrders.map((po) => {
                const waUrl = po.customerPhone
                  ? buildTechWhatsAppUrl(
                      po.customerPhone,
                      `مرحباً ${po.customerName}، حالة طلب المطبعة ${po.orderNo} (${po.jobTitle}): ${PRINT_STAGE_LABELS[po.stage]}. المتبقي: ${money(Math.max(0, po.totalPrice - po.depositPaid))}.`,
                      whatsappCountryCode,
                    )
                  : null;
                return (
                  <div key={po.id} className="space-y-2 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-ink">{po.orderNo} — {po.jobTitle}</span>
                      <Badge tone={po.stage === "delivered" ? "green" : po.stage === "cancelled" ? "red" : "blue"}>{PRINT_STAGE_LABELS[po.stage]}</Badge>
                    </div>
                    <div className="text-muted">العميل: {po.customerName} · الورق: {po.paperGsm} · العدد: {po.copies} {po.dueDate ? `· التسليم: ${po.dueDate}` : ""}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold num">الإجمالي: {money(po.totalPrice)} · عربون: {money(po.depositPaid)}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {po.stage !== "delivered" && po.stage !== "cancelled" && (
                          <>
                            <select
                              className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                              value={po.stage}
                              onChange={(e) => persist({ ...state, printOrders: state.printOrders.map((x) => (x.id === po.id ? { ...x, stage: e.target.value as PrintStage } : x)) })}
                            >
                              {Object.entries(PRINT_STAGE_LABELS).filter(([k]) => k !== "delivered" && k !== "cancelled").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                            <Btn size="sm" variant="success" onClick={() => setDeliverOrder(po)}>تسليم</Btn>
                            <Btn size="sm" variant="danger" onClick={() => handleCancelOrder(po)}>إلغاء</Btn>
                          </>
                        )}
                        {waUrl && <a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-emerald-700"><MessageCircle className="h-3.5 w-3.5" /></a>}
                        <button type="button" onClick={() => setPrintOrder(po)} className="text-blue-600"><Printer className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="surface-card p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <Package className="h-4 w-4 text-blue-600" /> الباقات المدرسية والقرطاسية (Bundles)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input className={`${inputCls} h-9 text-xs`} placeholder="اسم الباقة *" value={bndName} onChange={(e) => setBndName(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs`} placeholder="الصف / المرحلة" value={bndGrade} onChange={(e) => setBndGrade(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs col-span-2`} placeholder="محتويات الباقة" value={bndItems} onChange={(e) => setBndItems(e.target.value)} />
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="سعر البيع *" value={bndPrice} onChange={(e) => setBndPrice(e.target.value)} />
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="التكلفة (اختياري)" value={bndCost} onChange={(e) => setBndCost(e.target.value)} />
          </div>
          <Btn size="sm" variant="primary" className="w-full justify-center" onClick={handleAddBundle}><Plus className="h-3.5 w-3.5" /> إضافة باقة</Btn>
          {state.schoolBundles.length > 0 && (
            <>
              <PaymentControls label="طريقة بيع الباقة" method={bndMethod} setMethod={setBndMethod} partyId={bndPartyId} setPartyId={setBndPartyId} customers={customers} cur={cur} />
              <div className="space-y-2 text-xs">
                {state.schoolBundles.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-slate-50 p-3">
                    <div>
                      <div className="font-bold text-ink">{b.name} ({b.gradeLabel})</div>
                      <div className="text-muted">{b.itemsSummary} · مباع: {b.soldCount}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="blue">{money(b.price)}</Badge>
                      <Btn size="sm" variant="success" onClick={() => handleSellBundle(b.id)}><ShoppingBag className="h-3 w-3" /> بيع</Btn>
                      <button type="button" onClick={() => persist({ ...state, schoolBundles: state.schoolBundles.filter((x) => x.id !== b.id) })}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Deliver print order modal */}
      {deliverOrder && (
        <Modal onClose={() => setDeliverOrder(null)} title={`تسليم ${deliverOrder.orderNo}`}>
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 text-xs num">
              الإجمالي: <strong>{money(deliverOrder.totalPrice)}</strong> · العربون: <strong>{money(deliverOrder.depositPaid)}</strong> · المتبقي: <strong className="text-emerald-700">{money(Math.max(0, deliverOrder.totalPrice - deliverOrder.depositPaid))}</strong>
            </div>
            <PaymentControls method={delivMethod} setMethod={setDelivMethod} partyId={delivPartyId} setPartyId={setDelivPartyId} customers={customers} cur={cur} />
            <Btn variant="success" className="w-full justify-center" onClick={handleConfirmDeliverOrder}>تأكيد التسليم والترحيل</Btn>
          </div>
        </Modal>
      )}

      {/* Print Job Card Modal */}
      {printOrder && (
        <Modal onClose={() => setPrintOrder(null)} title={`أمر مطبعة ${printOrder.orderNo}`}>
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-xs">
              <div className="text-center text-base font-extrabold">{companyName || "المطبعة والقرطاسية"}</div>
              <div className="text-center text-muted">أمر عمل مطبعة — {printOrder.orderNo}</div>
              <hr className="border-line" />
              <div className="grid grid-cols-2 gap-2">
                <div><strong>العميل:</strong> {printOrder.customerName}</div>
                <div><strong>الجوال:</strong> {printOrder.customerPhone || "—"}</div>
                <div className="col-span-2"><strong>العمل:</strong> {printOrder.jobTitle}</div>
                <div><strong>الورق:</strong> {printOrder.paperGsm}</div>
                <div><strong>العدد:</strong> {printOrder.copies}</div>
                <div className="num"><strong>الإجمالي:</strong> {money(printOrder.totalPrice)}</div>
                <div className="num"><strong>العربون:</strong> {money(printOrder.depositPaid)}</div>
              </div>
              <div className="pt-4 text-[11px] text-muted">توقيع العميل: ______________</div>
            </div>
            <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة الأمر</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
