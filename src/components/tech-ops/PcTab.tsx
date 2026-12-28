"use client";

import { useState } from "react";
import { CheckCircle2, Cpu, FileCheck2, FileSpreadsheet, Plus, Printer, ShoppingBag, Trash2 } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  QUOTE_STATUS_LABELS,
  addMonthsIso,
  buildMaintenanceContractEntryInput,
  buildPcBuildSaleEntryInput,
  computeCorporateQuoteTotals,
  computePcBuildTotal,
  type CorporateQuoteRecord,
  type PcBuildRecord,
  type PcPartItem,
  type QuoteStatus,
  type TechPaymentMethod,
} from "@/lib/tech-ops";
import type { TechTabProps } from "./TechOpsManager";
import { PaymentControls, makeTechId } from "./TechShared";

export function PcTab({ state, persist, today, cur, rate, customers, companyName, money, submitEntry, toast }: TechTabProps) {
  const defaultMethod: TechPaymentMethod = cur === "YER" ? "cash" : "bank";

  // New PC build composer
  const [buildName, setBuildName] = useState("");
  const [assemblyFee, setAssemblyFee] = useState("");
  const [partsDraft, setPartsDraft] = useState<PcPartItem[]>([]);
  const [ptType, setPtType] = useState<PcPartItem["partType"]>("CPU");
  const [ptName, setPtName] = useState("");
  const [ptSerial, setPtSerial] = useState("");
  const [ptWarranty, setPtWarranty] = useState("12");
  const [ptPrice, setPtPrice] = useState("");
  const [ptCost, setPtCost] = useState("");

  // Sell PC Build modal
  const [sellingBuild, setSellingBuild] = useState<PcBuildRecord | null>(null);
  const [sellCust, setSellCust] = useState("");
  const [sellMethod, setSellMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [sellPartyId, setSellPartyId] = useState("");
  const [printBuild, setPrintBuild] = useState<PcBuildRecord | null>(null);

  // Corporate quote form
  const [quoteCompany, setQuoteCompany] = useState("");
  const [quoteSpecs, setQuoteSpecs] = useState("");
  const [quoteQty, setQuoteQty] = useState("1");
  const [quoteUnit, setQuoteUnit] = useState("");
  const [quoteTax, setQuoteTax] = useState("0");
  const [quoteValid, setQuoteValid] = useState(() => addMonthsIso(today, 1));
  const [printQuote, setPrintQuote] = useState<CorporateQuoteRecord | null>(null);

  // Convert quote modal
  const [convertingQuote, setConvertingQuote] = useState<CorporateQuoteRecord | null>(null);
  const [convMethod, setConvMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [convPartyId, setConvPartyId] = useState("");

  // SLA Maintenance contracts
  const [slaClient, setSlaClient] = useState("");
  const [slaPhone, setSlaPhone] = useState("");
  const [slaDevices, setSlaDevices] = useState("10");
  const [slaFee, setSlaFee] = useState("");
  const [slaMonths, setSlaMonths] = useState("12");
  const [slaMethod, setSlaMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [slaPartyId, setSlaPartyId] = useState("");

  const draftTotal = computePcBuildTotal(partsDraft, Number(assemblyFee) || 0);
  const quoteCalc = computeCorporateQuoteTotals(Number(quoteQty) || 1, Number(quoteUnit) || 0, Number(quoteTax) || 0);

  const handleAddPartDraft = () => {
    if (!ptName.trim() || (Number(ptPrice) || 0) <= 0) {
      toast("error", "أدخل اسم القطعة وسعرها.");
      return;
    }
    setPartsDraft((prev) => [
      ...prev,
      {
        id: makeTechId("PT"),
        partType: ptType,
        name: ptName.trim(),
        serialNo: ptSerial.trim() || "—",
        warrantyMonths: Math.max(0, Math.floor(Number(ptWarranty) || 0)),
        price: round2(Number(ptPrice) || 0),
        costPrice: ptCost.trim() ? round2(Math.max(0, Number(ptCost) || 0)) : undefined,
      },
    ]);
    setPtName("");
    setPtSerial("");
    setPtPrice("");
    setPtCost("");
  };

  const handleSaveBuild = () => {
    if (!buildName.trim() || partsDraft.length === 0) {
      toast("error", "أدخل اسم التجميعة وأضف قطعة واحدة على الأقل.");
      return;
    }
    const fee = round2(Math.max(0, Number(assemblyFee) || 0));
    const costTotal = round2(partsDraft.reduce((s, p) => s + (p.costPrice ?? 0), 0));
    persist({
      ...state,
      pcBuilds: [
        {
          id: makeTechId("PB"),
          buildName: buildName.trim(),
          parts: partsDraft,
          assemblyFee: fee,
          totalPrice: computePcBuildTotal(partsDraft, fee),
          costTotal: costTotal > 0 ? costTotal : undefined,
        },
        ...state.pcBuilds,
      ],
    });
    setBuildName("");
    setAssemblyFee("");
    setPartsDraft([]);
    toast("success", "تم حفظ تجميعة الكمبيوتر بالسيريالات.");
  };

  const handleConfirmSellBuild = () => {
    if (!sellingBuild) return;
    if (sellMethod === "credit" && !sellPartyId) {
      toast("error", "اختر العميل للبيع الآجل.");
      return;
    }
    const cust =
      sellCust.trim() ||
      (sellMethod === "credit" ? customers.find((c) => c.id === sellPartyId)?.name : "") ||
      "عميل نقدي";
    const total = computePcBuildTotal(sellingBuild.parts, sellingBuild.assemblyFee);
    const res = submitEntry(
      buildPcBuildSaleEntryInput({
        date: today,
        desc: `بيع تجميعة ${sellingBuild.buildName} — ${cust}`,
        total,
        costTotal: sellingBuild.costTotal,
        paymentMethod: sellMethod,
        partyId: sellPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل بيع التجميعة.");
      return;
    }
    persist({
      ...state,
      pcBuilds: state.pcBuilds.map((b) =>
        b.id === sellingBuild.id ? { ...b, sold: true, soldDate: today, customerName: cust, entryNo: res.entry?.no } : b,
      ),
    });
    setSellingBuild(null);
    setSellCust("");
    toast("success", `تم بيع التجميعة وترحيل القيد${res.entry?.no ? ` (${res.entry.no})` : ""}.`);
  };

  const handleAddQuote = () => {
    if (!quoteCompany.trim() || !quoteSpecs.trim() || (Number(quoteUnit) || 0) <= 0) {
      toast("error", "أدخل اسم الجهة والمواصفات وسعر الوحدة.");
      return;
    }
    const qty = Math.max(1, Math.floor(Number(quoteQty) || 1));
    const unitPrice = round2(Number(quoteUnit) || 0);
    const taxRate = Math.max(0, Math.min(50, Number(quoteTax) || 0));
    const totals = computeCorporateQuoteTotals(qty, unitPrice, taxRate);
    persist({
      ...state,
      corporateQuotes: [
        {
          id: makeTechId("CQ"),
          quoteNo: `QT-${801 + state.corporateQuotes.length}`,
          date: today,
          validUntil: quoteValid || undefined,
          companyName: quoteCompany.trim(),
          specsSummary: quoteSpecs.trim(),
          qty,
          unitPrice,
          taxRate,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          total: totals.total,
          status: "draft",
        },
        ...state.corporateQuotes,
      ],
    });
    setQuoteCompany("");
    setQuoteSpecs("");
    setQuoteUnit("");
    setQuoteQty("1");
    toast("success", "تم إنشاء عرض السعر الرسمي.");
  };

  const handleConvertQuote = () => {
    if (!convertingQuote) return;
    if (convMethod === "credit" && !convPartyId) {
      toast("error", "اختر العميل لتحويل العرض إلى فاتورة آجلة.");
      return;
    }
    const res = submitEntry(
      buildPcBuildSaleEntryInput({
        date: today,
        desc: `تنفيذ عرض سعر ${convertingQuote.quoteNo} — ${convertingQuote.companyName}`,
        total: convertingQuote.total,
        paymentMethod: convMethod,
        partyId: convPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر تحويل عرض السعر إلى بيع.");
      return;
    }
    persist({
      ...state,
      corporateQuotes: state.corporateQuotes.map((q) =>
        q.id === convertingQuote.id ? { ...q, status: "accepted", convertedEntryNo: res.entry?.no } : q,
      ),
    });
    setConvertingQuote(null);
    toast("success", `تم اعتماد عرض السعر وترحيل الفاتورة (${res.entry?.no ?? ""}).`);
  };

  const handleAddSlaContract = () => {
    const fee = round2(Number(slaFee) || 0);
    if (!slaClient.trim() || fee <= 0) {
      toast("error", "أدخل اسم العميل وقيمة العقد.");
      return;
    }
    if (slaMethod === "credit" && !slaPartyId) {
      toast("error", "اختر العميل لترحيل العقد بالآجل.");
      return;
    }
    const res = submitEntry(
      buildMaintenanceContractEntryInput({
        date: today,
        clientName: slaClient.trim(),
        amount: fee,
        paymentMethod: slaMethod,
        partyId: slaPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل عقد الصيانة.");
      return;
    }
    const months = Math.max(1, Math.floor(Number(slaMonths) || 12));
    persist({
      ...state,
      maintenanceContracts: [
        {
          id: makeTechId("SLA"),
          contractNo: `SLA-${101 + state.maintenanceContracts.length}`,
          clientName: slaClient.trim(),
          phone: slaPhone.trim() || undefined,
          devicesCount: Math.max(1, Math.floor(Number(slaDevices) || 1)),
          monthlyFee: fee,
          startDate: today,
          endDate: addMonthsIso(today, months),
          status: "active",
          entryNo: res.entry?.no,
        },
        ...state.maintenanceContracts,
      ],
    });
    setSlaClient("");
    setSlaPhone("");
    setSlaFee("");
    toast("success", `تم تسجيل عقد الصيانة وترحيل القيد${res.entry?.no ? ` (${res.entry.no})` : ""}.`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* PC Build Composer */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Cpu className="h-5 w-5 text-blue-600" /> إنشاء تجميعة كمبيوتر (BOM) بالضمان والسيريال
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم التجميعة *"><input className={inputCls} value={buildName} onChange={(e) => setBuildName(e.target.value)} placeholder="مثال: Gaming RTX 4060" /></Field>
            <Field label="أجور التجميع والاختبار"><input type="number" min="0" className={`${inputCls} num`} value={assemblyFee} onChange={(e) => setAssemblyFee(e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-slate-50 p-3 sm:grid-cols-3">
            <Field label="النوع">
              <select className={`${inputCls} h-9 text-xs`} value={ptType} onChange={(e) => setPtType(e.target.value as PcPartItem["partType"])}>
                <option value="CPU">CPU</option>
                <option value="Motherboard">Motherboard</option>
                <option value="RAM">RAM</option>
                <option value="SSD">SSD</option>
                <option value="GPU">GPU</option>
                <option value="Case/PSU">Case/PSU</option>
                <option value="Monitor">Monitor</option>
                <option value="Other">أخرى</option>
              </select>
            </Field>
            <Field label="اسم القطعة *">
              <input className={`${inputCls} h-9 text-xs`} placeholder="مثال: Core i5" value={ptName} onChange={(e) => setPtName(e.target.value)} />
            </Field>
            <Field label="السيريال SN">
              <input className={`${inputCls} h-9 text-xs font-mono`} placeholder="SN" value={ptSerial} onChange={(e) => setPtSerial(e.target.value)} />
            </Field>
            <Field label="الضمان (شهر)">
              <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="12" value={ptWarranty} onChange={(e) => setPtWarranty(e.target.value)} />
            </Field>
            <Field label="سعر البيع *">
              <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="0" value={ptPrice} onChange={(e) => setPtPrice(e.target.value)} />
            </Field>
            <Field label="التكلفة (COGS)">
              <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="اختياري" value={ptCost} onChange={(e) => setPtCost(e.target.value)} />
            </Field>
            <Btn size="sm" variant="secondary" className="col-span-2 h-9 justify-center sm:col-span-3" onClick={handleAddPartDraft}>
              <Plus className="h-3.5 w-3.5" /> إضافة قطعة للتجميعة
            </Btn>
          </div>
          {partsDraft.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {partsDraft.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-1.5">
                  <span><strong>{p.partType}:</strong> {p.name} ({p.serialNo}) · ضمان {p.warrantyMonths} ش</span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold num">{money(p.price)}</span>
                    <button type="button" onClick={() => setPartsDraft((prev) => prev.filter((x) => x.id !== p.id))}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                  </div>
                </div>
              ))}
              <div className="flex justify-between px-1 text-xs font-extrabold num">
                <span>الإجمالي مع أجور التجميع:</span>
                <span className="text-blue-700">{money(draftTotal)}</span>
              </div>
            </div>
          )}
          <Btn variant="primary" size="sm" className="w-full justify-center" onClick={handleSaveBuild}>حفظ التجميعة</Btn>
        </section>

        {/* Corporate Quotes */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            عروض أسعار الشركات والمنظمات (قابلة للطباعة والتحويل)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم الجهة / الشركة *"><input className={inputCls} value={quoteCompany} onChange={(e) => setQuoteCompany(e.target.value)} placeholder="اسم الشركة" /></Field>
            <Field label="صلاحية العرض حتى"><input type="date" className={inputCls} value={quoteValid} onChange={(e) => setQuoteValid(e.target.value)} /></Field>
            <Field label="الكمية"><input type="number" min="1" className={`${inputCls} num`} value={quoteQty} onChange={(e) => setQuoteQty(e.target.value)} /></Field>
            <Field label="سعر الوحدة *"><input type="number" min="0" className={`${inputCls} num`} value={quoteUnit} onChange={(e) => setQuoteUnit(e.target.value)} /></Field>
            <Field label="نسبة الضريبة %"><input type="number" min="0" max="50" className={`${inputCls} num`} value={quoteTax} onChange={(e) => setQuoteTax(e.target.value)} /></Field>
            <div className="flex items-end">
              <div className="w-full rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-bold num">الإجمالي: <span className="text-emerald-700">{money(quoteCalc.total)}</span></div>
            </div>
            <Field label="المواصفات الفنية *" className="sm:col-span-2">
              <input className={inputCls} value={quoteSpecs} onChange={(e) => setQuoteSpecs(e.target.value)} placeholder="المعالج / الرام / التخزين / الشاشة" />
            </Field>
          </div>
          <Btn variant="primary" size="sm" className="w-full justify-center" onClick={handleAddQuote}>إصدار عرض السعر الرسمي</Btn>
        </section>
      </div>

      {/* Saved Builds */}
      <section className="surface-card p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-ink">التجميعات المحفوظة ({state.pcBuilds.length})</h3>
        {state.pcBuilds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">لا توجد تجميعات محفوظة بعد.</div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {state.pcBuilds.map((b) => {
              const total = computePcBuildTotal(b.parts, b.assemblyFee);
              return (
                <div key={b.id} className="rounded-2xl border border-line bg-surface p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-ink">{b.buildName}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={b.sold ? "green" : "blue"}>{b.sold ? "مباعة" : money(total)}</Badge>
                      {!b.sold && (
                        <button type="button" onClick={() => setSellingBuild(b)} className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-50" aria-label={`بيع ${b.buildName}`}>
                          <ShoppingBag className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button type="button" onClick={() => setPrintBuild(b)} className="rounded-lg p-1 text-blue-600 hover:bg-blue-50" aria-label={`طباعة ${b.buildName}`}>
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => persist({ ...state, pcBuilds: state.pcBuilds.filter((x) => x.id !== b.id) })} className="rounded-lg p-1 text-rose-500 hover:bg-rose-50" aria-label={`حذف ${b.buildName}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="divide-y divide-line">
                    {b.parts.map((pt) => (
                      <div key={pt.id} className="flex justify-between py-1">
                        <span><strong>{pt.partType}:</strong> {pt.name} <span className="font-mono text-muted">({pt.serialNo})</span></span>
                        <span className="num">ضمان {pt.warrantyMonths} ش · {money(pt.price)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 font-bold num">
                    <span>{b.sold ? `المشتري: ${b.customerName} (${b.soldDate})` : `أجور التجميع: ${money(b.assemblyFee)}`}</span>
                    <span className="text-blue-700">{money(total)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quotes List & SLA Contracts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-ink">سجل عروض الأسعار ({state.corporateQuotes.length})</h3>
          {state.corporateQuotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">لا توجد عروض أسعار مسجّلة.</div>
          ) : (
            <div className="space-y-2 text-xs">
              {state.corporateQuotes.map((q) => (
                <div key={q.id} className="space-y-2 rounded-xl border border-line bg-slate-50/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-ink">{q.quoteNo} — {q.companyName}</span>
                    <Badge tone={q.status === "accepted" ? "green" : q.status === "rejected" ? "red" : "blue"}>{QUOTE_STATUS_LABELS[q.status]}</Badge>
                  </div>
                  <div className="text-muted">{q.specsSummary} (×{q.qty}) · الإجمالي: <strong className="text-ink num">{money(q.total)}</strong></div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!q.convertedEntryNo && (
                      <>
                        <select
                          className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                          value={q.status}
                          onChange={(e) => persist({ ...state, corporateQuotes: state.corporateQuotes.map((x) => (x.id === q.id ? { ...x, status: e.target.value as QuoteStatus } : x)) })}
                        >
                          {Object.entries(QUOTE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        <Btn size="sm" variant="success" onClick={() => setConvertingQuote(q)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> تحويل لبيع
                        </Btn>
                      </>
                    )}
                    <button type="button" onClick={() => setPrintQuote(q)} className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50" aria-label={`طباعة ${q.quoteNo}`}>
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => persist({ ...state, corporateQuotes: state.corporateQuotes.filter((x) => x.id !== q.id) })} className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50" aria-label={`حذف ${q.quoteNo}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="surface-card p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <FileCheck2 className="h-4 w-4 text-emerald-600" /> عقود الصيانة الدورية للشركات (SLA)
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="الجهة / العميل *"><input className={`${inputCls} h-9 text-xs`} value={slaClient} onChange={(e) => setSlaClient(e.target.value)} /></Field>
            <Field label="الجوال"><input className={`${inputCls} h-9 text-xs`} value={slaPhone} onChange={(e) => setSlaPhone(e.target.value)} /></Field>
            <Field label="عدد الأجهزة"><input type="number" min="1" className={`${inputCls} h-9 text-xs num`} value={slaDevices} onChange={(e) => setSlaDevices(e.target.value)} /></Field>
            <Field label="الرسوم / القيمة *"><input type="number" min="0" className={`${inputCls} h-9 text-xs num`} value={slaFee} onChange={(e) => setSlaFee(e.target.value)} /></Field>
            <Field label="المدة (شهور)" className="sm:col-span-2"><input type="number" min="1" className={`${inputCls} h-9 text-xs num`} value={slaMonths} onChange={(e) => setSlaMonths(e.target.value)} /></Field>
          </div>
          <PaymentControls method={slaMethod} setMethod={setSlaMethod} partyId={slaPartyId} setPartyId={setSlaPartyId} customers={customers} cur={cur} />
          <Btn size="sm" variant="primary" className="w-full justify-center" onClick={handleAddSlaContract}>تسجيل وترحيل العقد</Btn>
          {state.maintenanceContracts.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {state.maintenanceContracts.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-slate-50 px-3 py-2">
                  <span><strong>{c.contractNo} — {c.clientName}</strong> · {c.devicesCount} جهاز · حتى {c.endDate}</span>
                  <div className="flex items-center gap-2">
                    <Badge tone={c.endDate < today ? "red" : "green"}>{money(c.monthlyFee)}</Badge>
                    <button type="button" onClick={() => persist({ ...state, maintenanceContracts: state.maintenanceContracts.filter((x) => x.id !== c.id) })}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Sell Build Modal */}
      {sellingBuild && (
        <Modal onClose={() => setSellingBuild(null)} title={`بيع تجميعة ${sellingBuild.buildName}`}>
          <div className="space-y-3">
            <Field label="اسم المشتري"><input className={inputCls} value={sellCust} onChange={(e) => setSellCust(e.target.value)} placeholder="عميل نقدي" /></Field>
            <PaymentControls method={sellMethod} setMethod={setSellMethod} partyId={sellPartyId} setPartyId={setSellPartyId} customers={customers} cur={cur} />
            <Btn variant="success" className="w-full justify-center" onClick={handleConfirmSellBuild}>تأكيد البيع وترحيل القيد</Btn>
          </div>
        </Modal>
      )}

      {/* Convert Quote Modal */}
      {convertingQuote && (
        <Modal onClose={() => setConvertingQuote(null)} title={`تحويل ${convertingQuote.quoteNo} لفاتورة بيع`}>
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 text-xs num">الجهة: <strong>{convertingQuote.companyName}</strong> · الإجمالي: <strong>{money(convertingQuote.total)}</strong></div>
            <PaymentControls method={convMethod} setMethod={setConvMethod} partyId={convPartyId} setPartyId={setConvPartyId} customers={customers} cur={cur} />
            <Btn variant="success" className="w-full justify-center" onClick={handleConvertQuote}>اعتماد وترحيل الفاتورة</Btn>
          </div>
        </Modal>
      )}

      {/* Print PC Build Warranty Modal */}
      {printBuild && (
        <Modal onClose={() => setPrintBuild(null)} title="شهادة ضمان تجميعة PC">
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-xs">
              <div className="text-center text-base font-extrabold">{companyName || "مركز الكمبيوتر والشبكات"}</div>
              <div className="text-center text-muted">{printBuild.buildName} {printBuild.customerName ? `— العميل: ${printBuild.customerName}` : ""}</div>
              <table className="w-full border border-line text-right">
                <thead className="bg-slate-50"><tr><th className="p-1.5">القطعة</th><th className="p-1.5">السيريال</th><th className="p-1.5">الضمان</th><th className="p-1.5">السعر</th></tr></thead>
                <tbody>
                  {printBuild.parts.map((pt) => (
                    <tr key={pt.id} className="border-t border-line">
                      <td className="p-1.5">{pt.partType}: {pt.name}</td>
                      <td className="p-1.5 font-mono">{pt.serialNo}</td>
                      <td className="p-1.5">{pt.warrantyMonths} شهر</td>
                      <td className="p-1.5 num">{money(pt.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-between font-extrabold pt-2 num"><span>أجور التجميع: {money(printBuild.assemblyFee)}</span><span>الإجمالي: {money(computePcBuildTotal(printBuild.parts, printBuild.assemblyFee))}</span></div>
            </div>
            <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة الشهادة</Btn>
          </div>
        </Modal>
      )}

      {/* Print Corporate Quote Modal */}
      {printQuote && (
        <Modal onClose={() => setPrintQuote(null)} title={`عرض سعر ${printQuote.quoteNo}`}>
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-xs">
              <div className="text-center text-base font-extrabold">{companyName || "شركة الكمبيوتر والشبكات"}</div>
              <div className="text-center text-muted">عرض سعر رسمي — {printQuote.quoteNo} · التاريخ: {printQuote.date}</div>
              <hr className="border-line" />
              <div><strong>إلى السادة:</strong> {printQuote.companyName}</div>
              <div><strong>المواصفات:</strong> {printQuote.specsSummary}</div>
              <div className="grid grid-cols-2 gap-2 num pt-2">
                <div><strong>الكمية:</strong> {printQuote.qty}</div>
                <div><strong>سعر الوحدة:</strong> {money(printQuote.unitPrice)}</div>
                <div><strong>الضريبة ({printQuote.taxRate ?? 0}%):</strong> {money(printQuote.taxAmount ?? 0)}</div>
                <div className="font-extrabold"><strong>الإجمالي:</strong> {money(printQuote.total)}</div>
              </div>
              {printQuote.validUntil && <div className="text-muted">صالح حتى: {printQuote.validUntil}</div>}
              <div className="pt-4 text-[11px] text-muted">توقيع وختم المنشأة: ______________</div>
            </div>
            <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة عرض السعر</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
