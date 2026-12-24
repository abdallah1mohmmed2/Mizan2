"use client";

import { useEffect, useState } from "react";
import { Plus, Printer, Ruler, Share2, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import {
  computeMeteringLine,
  loadMeteringAccounts,
  loadMeteringInvoices,
  pushToTrash,
  saveMeteringAccounts,
  saveMeteringInvoices,
  type MeteringAccount,
  type MeteringInvoice,
  type MeteringLine,
} from "@/lib/extra-modules-store";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import { CURRENCIES, CUR_CODES, fmtDate, fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";

const makeMeteringId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function MeteringManager() {
  const { activeCompanyId, company, parties, rates, submitEntry, toast } = useApp();
  const [mAccounts, setMAccounts] = useState<MeteringAccount[]>(() => loadMeteringAccounts(activeCompanyId));
  const [invoices, setInvoices] = useState<MeteringInvoice[]>(() => loadMeteringInvoices(activeCompanyId));
  const [tab, setTab] = useState<"invoice" | "accounts">("invoice");
  const [errors, setErrors] = useState<string[]>([]);

  // New Metering Account
  const [accName, setAccName] = useState("");
  const [accNote, setAccNote] = useState("");
  const [accFormula, setAccFormula] = useState<"lxw" | "axh" | "custom">("lxw");
  const [accDim1, setAccDim1] = useState("الطول");
  const [accDim2, setAccDim2] = useState("العرض");

  // New Metering Invoice
  const [selectedAccId, setSelectedAccId] = useState(() => loadMeteringAccounts(activeCompanyId)[0]?.id ?? "MA-1");
  const [customerName, setCustomerName] = useState("");
  const [partyId, setPartyId] = useState("");
  const [jobName, setJobName] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [unit, setUnit] = useState<"m" | "cm">("m");
  const [roundUnderOne, setRoundUnderOne] = useState(true);
  const [dim1, setDim1] = useState("1");
  const [dim2, setDim2] = useState("1");
  const [qty, setQty] = useState("1");
  const [pricePerMeter, setPricePerMeter] = useState("0");
  const [lineNote, setLineNote] = useState("");
  const [lines, setLines] = useState<MeteringLine[]>([]);

  useEffect(() => {
    let cancel = false;
    const id = window.setTimeout(() => {
      if (cancel) return;
      const accs = loadMeteringAccounts(activeCompanyId);
      setMAccounts(accs);
      setInvoices(loadMeteringInvoices(activeCompanyId));
      setSelectedAccId(accs[0]?.id ?? "MA-1");
    }, 0);
    return () => { cancel = true; window.clearTimeout(id); };
  }, [activeCompanyId]);

  const activeAcc = mAccounts.find((a) => a.id === selectedAccId) ?? mAccounts[0];
  const liveCalc = computeMeteringLine({
    dim1: Number(dim1) || 0,
    dim2: Number(dim2) || 0,
    qty: Number(qty) || 0,
    pricePerMeter: Number(pricePerMeter) || 0,
    unit,
    roundUnderMeterToOne: roundUnderOne,
  });

  const totalMeters = round2(lines.reduce((s, l) => s + l.totalMeters, 0));
  const totalQty = round2(lines.reduce((s, l) => s + l.qty, 0));
  const totalAmount = round2(lines.reduce((s, l) => s + l.lineTotal, 0));

  const addAccount = () => {
    if (!accName.trim()) { setErrors(["أدخل اسم حساب التمتير."]); return; }
    const next: MeteringAccount = {
      id: `MA-${Date.now()}`,
      name: accName.trim(),
      note: accNote.trim(),
      formula: accFormula,
      dim1Label: accDim1.trim() || "البعد الأول",
      dim2Label: accDim2.trim() || "البعد الثاني",
    };
    const updated = [...mAccounts, next];
    setMAccounts(updated);
    saveMeteringAccounts(activeCompanyId, updated);
    setAccName("");
    setAccNote("");
    setErrors([]);
    toast("success", "تمت إضافة حساب التمتير");
  };

  const addLine = () => {
    if (liveCalc.totalMeters <= 0) { setErrors(["أدخل أبعاداً وكمية أكبر من صفر."]); return; }
    setErrors([]);
    setLines((prev) => [
      ...prev,
      {
        id: `ML-${Date.now()}-${prev.length}`,
        dim1: Number(dim1) || 0,
        dim2: Number(dim2) || 0,
        qty: Number(qty) || 0,
        pricePerMeter: Number(pricePerMeter) || 0,
        note: lineNote.trim(),
        ...liveCalc,
      },
    ]);
    setLineNote("");
  };

  const saveAndPostInvoice = (postEntry: boolean) => {
    if (lines.length === 0) { setErrors(["أضف سطر مقاسات واحد على الأقل."]); return; }
    const cust = customerName.trim() || parties.find((p) => p.id === partyId)?.name || "عميل نقدي";
    const no = `MTR-${String(invoices.length + 1).padStart(4, "0")}`;
    let postedEntryNo: string | undefined;

    if (postEntry) {
      const rate = cur === company.baseCurrency ? 1 : rates[cur];
      const res = submitEntry(
        {
          date: localISODate(),
          type: "sales",
          cur,
          rate,
          auto: false,
          desc: `فاتورة تمتير ومقاسات ${no} — ${cust}${jobName ? ` (${jobName})` : ""}`,
          lines: [
            { acc: partyId ? "1121" : "1101", dr: totalAmount, cr: 0, party: partyId || undefined, memo: no },
            { acc: "4101", dr: 0, cr: totalAmount, memo: `${totalMeters} متر` },
          ],
        },
        "post",
      );
      if (!res.ok) { setErrors(res.errors); return; }
      postedEntryNo = res.entry?.no;
    }

    const inv: MeteringInvoice = {
      id: makeMeteringId("MI"),
      no,
      date: localISODate(),
      accountId: activeAcc?.id ?? "MA-1",
      customerName: cust,
      partyId: partyId || undefined,
      jobName: jobName.trim(),
      cur,
      unit,
      roundUnderMeterToOne: roundUnderOne,
      lines,
      totalMeters,
      totalQty,
      totalAmount,
      postedEntryNo,
    };
    const next = [inv, ...invoices];
    setInvoices(next);
    saveMeteringInvoices(activeCompanyId, next);
    setLines([]);
    setJobName("");
    setErrors([]);
    toast("success", postEntry ? "تم حفظ وترحيل فاتورة التمتير" : "تم حفظ مسودة التمتير", postedEntryNo || no);
  };

  const deleteInvoice = (inv: MeteringInvoice) => {
    pushToTrash(activeCompanyId, {
      kind: "metering",
      title: `فاتورة تمتير ${inv.no} (${inv.jobName})`,
      partyName: inv.customerName,
      amount: inv.totalAmount,
      cur: inv.cur,
      payload: inv,
    });
    const next = invoices.filter((r) => r.id !== inv.id);
    setInvoices(next);
    saveMeteringInvoices(activeCompanyId, next);
    toast("info", "نُقلت إلى سلة المحذوفات", inv.no);
  };

  const shareWhatsApp = (inv: MeteringInvoice) => {
    const p = parties.find((x) => x.id === inv.partyId);
    const ps = loadPrintSettings();
    const txt = `فاتورة تمتير ومقاسات ${inv.no}\nالعميل: ${inv.customerName}\nالعمل: ${inv.jobName || "—"}\nإجمالي الأمتار: ${inv.totalMeters} م²\nعدد القطع: ${inv.totalQty}\nالإجمالي: ${fmtMoney(inv.totalAmount, inv.cur)}\n${company.name}`;
    window.open(buildWhatsAppUrl(p?.phone || "", txt, ps.whatsappCountryCode), "_blank", "noopener,noreferrer");
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المبيعات والمشتريات / <span className="font-bold text-navy-800">التمتير والمقاسات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">وحدة التمتير والمقاسات</h1>
          <p className="text-xs text-muted">تخصيص صيغ الأبعاد (طول × عرض / مساحة × ارتفاع / أخرى)، قاعدة تقريب أقل من متر إلى متر، وترحيل فوري إلى الحسابات.</p>
        </div>
        <div className="flex gap-1.5">
          <Btn size="sm" variant={tab === "invoice" ? "primary" : "ghost"} onClick={() => setTab("invoice")}>فاتورة مقاسات</Btn>
          <Btn size="sm" variant={tab === "accounts" ? "primary" : "ghost"} onClick={() => setTab("accounts")}>حسابات التمتير</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
        </div>
      </header>

      <ErrorList errors={errors} />

      {tab === "accounts" && (
        <Panel title="إضافة حساب / صيغة تمتير جديدة" icon={<Ruler size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
            <Field label="اسم الحساب"><input value={accName} onChange={(e) => setAccName(e.target.value)} className={inputCls} placeholder="رخام، ألمنيوم، زجاج…" /></Field>
            <Field label="صيغة الأبعاد">
              <select value={accFormula} onChange={(e) => {
                const f = e.target.value as "lxw" | "axh" | "custom";
                setAccFormula(f);
                if (f === "lxw") { setAccDim1("الطول"); setAccDim2("العرض"); }
                else if (f === "axh") { setAccDim1("المساحة"); setAccDim2("الارتفاع"); }
              }} className={inputCls}>
                <option value="lxw">طول × عرض</option>
                <option value="axh">مساحة × ارتفاع</option>
                <option value="custom">أخرى (مسميات مخصصة)</option>
              </select>
            </Field>
            <Field label="مسمى البعد الأول"><input value={accDim1} onChange={(e) => setAccDim1(e.target.value)} className={inputCls} /></Field>
            <Field label="مسمى البعد الثاني"><input value={accDim2} onChange={(e) => setAccDim2(e.target.value)} className={inputCls} /></Field>
            <Btn variant="primary" onClick={addAccount}><Plus size={14} /> إضافة الحساب</Btn>
          </div>
          <Field label="ملاحظة"><input value={accNote} onChange={(e) => setAccNote(e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {mAccounts.map((a) => (
              <div key={a.id} className="rounded-lg border border-line bg-slate-50 p-3">
                <div className="font-bold text-navy-900">{a.name}</div>
                <div className="mt-1 text-xs text-muted">{a.dim1Label} × {a.dim2Label}</div>
                {a.note && <div className="mt-1 text-[11px] text-muted">{a.note}</div>}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === "invoice" && (
        <>
          <Panel title="مقاس / فاتورة تمتير جديدة" icon={<Ruler size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="مجموعة / حساب التمتير">
                <select value={selectedAccId} onChange={(e) => setSelectedAccId(e.target.value)} className={inputCls}>
                  {mAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="العميل المسجل (اختياري)">
                <select value={partyId} onChange={(e) => {
                  setPartyId(e.target.value);
                  const found = parties.find((p) => p.id === e.target.value);
                  if (found) setCustomerName(found.name);
                }} className={inputCls}>
                  <option value="">— نقدي / حر —</option>
                  {parties.filter((p) => p.kind === "customer").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="اسم الزبون"><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={inputCls} /></Field>
              <Field label="اسم العمل / المشروع"><input value={jobName} onChange={(e) => setJobName(e.target.value)} className={inputCls} placeholder="مطبخ، واجهة، أبواب…" /></Field>
              <Field label="العملة">
                <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
                </select>
              </Field>
              <Field label="وحدة القياس">
                <select value={unit} onChange={(e) => setUnit(e.target.value as "m" | "cm")} className={inputCls}>
                  <option value="m">متر (m)</option>
                  <option value="cm">سنتيمتر (cm)</option>
                </select>
              </Field>
              <label className="flex items-center gap-2 self-end rounded-md border border-line bg-slate-50 px-3 py-2 text-xs font-bold sm:col-span-2">
                <input type="checkbox" checked={roundUnderOne} onChange={(e) => setRoundUnderOne(e.target.checked)} />
                أقل من المتر يُحسب متراً كاملاً؟
              </label>
            </div>

            <div className="rounded-lg border border-line bg-slate-50 p-3 space-y-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 items-end">
                <Field label={`${activeAcc?.dim1Label ?? "الطول"} (${unit})`}><input type="number" step="any" min="0" value={dim1} onChange={(e) => setDim1(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label={`${activeAcc?.dim2Label ?? "العرض"} (${unit})`}><input type="number" step="any" min="0" value={dim2} onChange={(e) => setDim2(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="العدد"><input type="number" step="any" min="1" value={qty} onChange={(e) => setQty(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="سعر المتر"><input type="number" step="any" min="0" value={pricePerMeter} onChange={(e) => setPricePerMeter(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="ملاحظة السطر"><input value={lineNote} onChange={(e) => setLineNote(e.target.value)} className={inputCls} /></Field>
                <Btn variant="primary" onClick={addLine}><Plus size={14} /> إضافة المقاس</Btn>
              </div>
              <div className="flex flex-wrap gap-3 text-xs font-bold text-navy-900">
                <span>مساحة القطعة: <span className="num text-blue-mid">{liveCalc.unitArea} م²</span></span>
                <span>إجمالي الأمتار: <span className="num text-blue-mid">{liveCalc.totalMeters} م²</span></span>
                <span>قيمة السطر: <span className="num text-ok">{fmtMoney(liveCalc.lineTotal, cur)}</span></span>
              </div>
            </div>

            {lines.length > 0 && (
              <div className="scroll-thin overflow-x-auto rounded border border-line">
                <table className="w-full min-w-[640px] text-xs">
                  <thead className="bg-navy-50 font-bold">
                    <tr>
                      <th className="p-2 text-center">{activeAcc?.dim1Label}</th>
                      <th className="p-2 text-center">{activeAcc?.dim2Label}</th>
                      <th className="p-2 text-center">العدد</th>
                      <th className="p-2 text-center">الأمتار</th>
                      <th className="p-2 text-end">سعر المتر</th>
                      <th className="p-2 text-end">الإجمالي</th>
                      <th className="p-2 text-start">ملاحظة</th>
                      <th className="p-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.id} className="border-t border-line">
                        <td className="num p-2 text-center">{l.dim1} {unit}</td>
                        <td className="num p-2 text-center">{l.dim2} {unit}</td>
                        <td className="num p-2 text-center">{l.qty}</td>
                        <td className="num p-2 text-center font-bold">{l.totalMeters} م²</td>
                        <td className="num p-2 text-end">{fmtMoney(l.pricePerMeter, cur)}</td>
                        <td className="num p-2 text-end font-bold">{fmtMoney(l.lineTotal, cur)}</td>
                        <td className="p-2 text-muted">{l.note || "—"}</td>
                        <td className="p-2 text-center"><button onClick={() => setLines(lines.filter((x) => x.id !== l.id))} className="text-bad"><Trash2 size={13} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-navy-50 p-3">
              <div className="flex flex-wrap gap-4 text-xs font-bold text-navy-900">
                <span>إجمالي الأمتار: <span className="num text-blue-mid">{totalMeters} م²</span></span>
                <span>إجمالي العدد: <span className="num">{totalQty}</span></span>
                <span className="text-sm">إجمالي الفاتورة: <span className="num text-ok">{fmtMoney(totalAmount, cur)}</span></span>
              </div>
              <div className="flex gap-2">
                <Btn size="sm" onClick={() => saveAndPostInvoice(false)}>حفظ كمسودة</Btn>
                <Btn size="sm" variant="primary" onClick={() => saveAndPostInvoice(true)}>حفظ وترحيل للحسابات</Btn>
              </div>
            </div>
          </Panel>

          <Panel title={`فواتير التمتير المحفوظة (${invoices.length})`}>
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[700px] text-[13px]">
                <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                  <tr>
                    <th className="px-3 py-2 text-start">الرقم</th>
                    <th className="px-3 py-2 text-start">التاريخ</th>
                    <th className="px-3 py-2 text-start">الزبون / العمل</th>
                    <th className="px-3 py-2 text-center">الأمتار</th>
                    <th className="px-3 py-2 text-end">الإجمالي</th>
                    <th className="px-3 py-2 text-center">القيد</th>
                    <th className="px-3 py-2 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="border-t border-line">
                      <td className="num px-3 py-2 font-bold text-blue-mid">{inv.no}</td>
                      <td className="num px-3 py-2 text-xs">{fmtDate(inv.date)}</td>
                      <td className="px-3 py-2 font-semibold">{inv.customerName} {inv.jobName && <span className="text-xs text-muted">• {inv.jobName}</span>}</td>
                      <td className="num px-3 py-2 text-center">{inv.totalMeters} م² ({inv.totalQty})</td>
                      <td className="num px-3 py-2 text-end font-bold">{fmtMoney(inv.totalAmount, inv.cur)}</td>
                      <td className="px-3 py-2 text-center">{inv.postedEntryNo ? <Badge tone="green">{inv.postedEntryNo}</Badge> : <Badge tone="gray">مسودة</Badge>}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <Btn size="sm" variant="ghost" onClick={() => shareWhatsApp(inv)} title="مشاركة واتساب"><Share2 size={14} className="text-ok" /></Btn>
                          <Btn size="sm" variant="ghost" onClick={() => deleteInvoice(inv)} title="نقل لسلة المحذوفات"><Trash2 size={14} className="text-bad" /></Btn>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {invoices.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">لا توجد فواتير تمتير محفوظة بعد.</td></tr>}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
