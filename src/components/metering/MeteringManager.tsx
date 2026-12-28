"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Eye, Pencil, Plus, Printer, Ruler, Search, Share2, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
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
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, CUR_CODES, fmtDate, fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";

const makeMeteringId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function MeteringManager() {
  const { activeCompanyId, company, parties, rates, submitEntry, toast, businessProfile } = useApp();
  const [mAccounts, setMAccounts] = useState<MeteringAccount[]>(() => loadMeteringAccounts(activeCompanyId));
  const [invoices, setInvoices] = useState<MeteringInvoice[]>(() => loadMeteringInvoices(activeCompanyId));
  const [tab, setTab] = useState<"invoice" | "accounts">("invoice");
  const [errors, setErrors] = useState<string[]>([]);

  // Metering Account form (add/edit)
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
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
  const [discount, setDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState(() => String(company.defaultTaxRate ?? 0));
  const [invNote, setInvNote] = useState("");
  const [dim1, setDim1] = useState("1");
  const [dim2, setDim2] = useState("1");
  const [qty, setQty] = useState("1");
  const [pricePerMeter, setPricePerMeter] = useState("0");
  const [lineNote, setLineNote] = useState("");
  const [lines, setLines] = useState<MeteringLine[]>([]);

  // Saved invoices filters & modal
  const [invSearch, setInvSearch] = useState("");
  const [invStatus, setInvStatus] = useState<"all" | "posted" | "draft">("all");
  const [invAccFilter, setInvAccFilter] = useState("all");
  const [invFrom, setInvFrom] = useState("");
  const [invTo, setInvTo] = useState("");
  const [viewingInv, setViewingInv] = useState<MeteringInvoice | null>(null);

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
  const subtotal = round2(lines.reduce((s, l) => s + l.lineTotal, 0));
  const discountVal = round2(Math.min(subtotal, Math.max(0, Number(discount) || 0)));
  const taxRateVal = Math.min(100, Math.max(0, Number(taxRate) || 0));
  const taxable = round2(Math.max(0, subtotal - discountVal));
  const taxAmount = taxRateVal > 0 ? round2((taxable * taxRateVal) / 100) : 0;
  const totalAmount = round2(taxable + taxAmount);

  const resetAccForm = () => {
    setEditingAccId(null);
    setAccName("");
    setAccNote("");
    setAccFormula("lxw");
    setAccDim1("الطول");
    setAccDim2("العرض");
  };

  const saveAccount = () => {
    if (!accName.trim()) { setErrors(["أدخل اسم حساب التمتير."]); return; }
    let updated: MeteringAccount[];
    if (editingAccId) {
      updated = mAccounts.map((a) => a.id === editingAccId ? {
        ...a,
        name: accName.trim(),
        note: accNote.trim(),
        formula: accFormula,
        dim1Label: accDim1.trim() || "البعد الأول",
        dim2Label: accDim2.trim() || "البعد الثاني",
      } : a);
      toast("success", "تم تحديث حساب التمتير");
    } else {
      const next: MeteringAccount = {
        id: makeMeteringId("MA"),
        name: accName.trim(),
        note: accNote.trim(),
        formula: accFormula,
        dim1Label: accDim1.trim() || "البعد الأول",
        dim2Label: accDim2.trim() || "البعد الثاني",
      };
      updated = [...mAccounts, next];
      toast("success", "تمت إضافة حساب التمتير");
    }
    setMAccounts(updated);
    saveMeteringAccounts(activeCompanyId, updated);
    resetAccForm();
    setErrors([]);
  };

  const startEditAccount = (a: MeteringAccount) => {
    setEditingAccId(a.id);
    setAccName(a.name);
    setAccNote(a.note);
    setAccFormula(a.formula);
    setAccDim1(a.dim1Label);
    setAccDim2(a.dim2Label);
  };

  const deleteAccount = (a: MeteringAccount) => {
    if (mAccounts.length <= 1) { toast("warn", "يجب إبقاء حساب تمتير واحد على الأقل"); return; }
    const updated = mAccounts.filter((x) => x.id !== a.id);
    setMAccounts(updated);
    saveMeteringAccounts(activeCompanyId, updated);
    if (selectedAccId === a.id) setSelectedAccId(updated[0].id);
    if (editingAccId === a.id) resetAccForm();
    toast("info", "تم حذف حساب التمتير", a.name);
  };

  const addLine = () => {
    if (liveCalc.totalMeters <= 0) { setErrors(["أدخل أبعاداً وكمية أكبر من صفر."]); return; }
    setErrors([]);
    setLines((prev) => [
      ...prev,
      {
        id: makeMeteringId("ML"),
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

  const postEntryForInvoice = (inv: MeteringInvoice): { ok: true; entryNo: string } | { ok: false; errors: string[] } => {
    const rate = inv.cur === company.baseCurrency ? 1 : rates[inv.cur];
    const netRevenue = round2((inv.subtotal ?? inv.totalAmount) - (inv.discount ?? 0));
    const vat = round2(inv.taxAmount ?? 0);
    const entryLines = [
      { acc: inv.partyId ? "1121" : "1101", dr: inv.totalAmount, cr: 0, party: inv.partyId || undefined, memo: inv.no },
      { acc: "4101", dr: 0, cr: netRevenue > 0 ? netRevenue : inv.totalAmount, memo: `${inv.totalMeters} متر` },
      ...(vat > 0 ? [{ acc: "2103", dr: 0, cr: vat, memo: `ضريبة تمتير (${inv.taxRate ?? 0}%)` }] : []),
    ];
    const res = submitEntry(
      {
        date: inv.date,
        type: "sales",
        cur: inv.cur,
        rate,
        auto: false,
        desc: `فاتورة تمتير ومقاسات ${inv.no} — ${inv.customerName}${inv.jobName ? ` (${inv.jobName})` : ""}`,
        lines: entryLines,
      },
      "post",
    );
    if (!res.ok || !res.entry) return { ok: false, errors: res.errors };
    return { ok: true, entryNo: res.entry.no };
  };

  const saveAndPostInvoice = (postEntry: boolean) => {
    if (lines.length === 0) { setErrors(["أضف سطر مقاسات واحد على الأقل."]); return; }
    const cust = customerName.trim() || parties.find((p) => p.id === partyId)?.name || "عميل نقدي";
    const no = `MTR-${String(invoices.length + 1).padStart(4, "0")}`;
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
      subtotal,
      discount: discountVal,
      taxRate: taxRateVal,
      taxAmount,
      totalAmount,
      note: invNote.trim() || undefined,
    };

    if (postEntry) {
      const posted = postEntryForInvoice(inv);
      if (!posted.ok) { setErrors(posted.errors); return; }
      inv.postedEntryNo = posted.entryNo;
    }

    const next = [inv, ...invoices];
    setInvoices(next);
    saveMeteringInvoices(activeCompanyId, next);
    setLines([]);
    setJobName("");
    setDiscount("0");
    setInvNote("");
    setErrors([]);
    toast("success", postEntry ? "تم حفظ وترحيل فاتورة التمتير" : "تم حفظ مسودة التمتير", inv.postedEntryNo || no);
  };

  const postSavedDraft = (inv: MeteringInvoice) => {
    if (inv.postedEntryNo) return;
    const posted = postEntryForInvoice(inv);
    if (!posted.ok) { toast("error", "تعذر ترحيل المسودة", posted.errors[0]); return; }
    const next = invoices.map((r) => r.id === inv.id ? { ...r, postedEntryNo: posted.entryNo } : r);
    setInvoices(next);
    saveMeteringInvoices(activeCompanyId, next);
    if (viewingInv?.id === inv.id) setViewingInv({ ...inv, postedEntryNo: posted.entryNo });
    toast("success", "تم ترحيل فاتورة التمتير للحسابات", posted.entryNo);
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
    if (viewingInv?.id === inv.id) setViewingInv(null);
    toast("info", "نُقلت إلى سلة المحذوفات", inv.no);
  };

  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return invoices
      .filter((inv) => (invStatus === "all" ? true : invStatus === "posted" ? Boolean(inv.postedEntryNo) : !inv.postedEntryNo))
      .filter((inv) => (invAccFilter === "all" ? true : inv.accountId === invAccFilter))
      .filter((inv) => (!invFrom || inv.date >= invFrom) && (!invTo || inv.date <= invTo))
      .filter((inv) => !q || `${inv.no} ${inv.customerName} ${inv.jobName} ${inv.note ?? ""}`.toLowerCase().includes(q));
  }, [invoices, invSearch, invStatus, invAccFilter, invFrom, invTo]);

  const exportInvoicesCsv = () => {
    downloadCsv(
      `metering-invoices-${localISODate()}`,
      ["الرقم", "التاريخ", "الحساب", "الزبون", "العمل", "الأمتار", "القطع", "المجموع", "الخصم", "الضريبة", "الإجمالي", "العملة", "القيد"],
      filteredInvoices.map((inv) => [
        inv.no,
        inv.date,
        mAccounts.find((a) => a.id === inv.accountId)?.name ?? inv.accountId,
        inv.customerName,
        inv.jobName,
        inv.totalMeters,
        inv.totalQty,
        inv.subtotal ?? inv.totalAmount,
        inv.discount ?? 0,
        inv.taxAmount ?? 0,
        inv.totalAmount,
        inv.cur,
        inv.postedEntryNo ?? "مسودة",
      ]),
    );
  };

  const getWhatsAppHref = (inv: MeteringInvoice) => {
    const p = parties.find((x) => x.id === inv.partyId);
    const ps = loadPrintSettings();
    const txt = `فاتورة تمتير ومقاسات ${inv.no}\nالعميل: ${inv.customerName}\nالعمل: ${inv.jobName || "—"}\nإجمالي الأمتار: ${inv.totalMeters} م²\nعدد القطع: ${inv.totalQty}\nالإجمالي: ${fmtMoney(inv.totalAmount, inv.cur)}\n${company.name}`;
    return buildWhatsAppUrl(p?.phone || "", txt, ps.whatsappCountryCode);
  };

  const accNameById = (id: string) => mAccounts.find((a) => a.id === id)?.name ?? "—";

  if (businessProfile.sectorId === "stations_energy_water") {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="surface-card space-y-3 p-6 text-center">
          <h1 className="text-lg font-extrabold text-navy-900">
            قراءات العدادات والطرمبات مدمجة في شاشة نشاطك
          </h1>
          <p className="text-xs text-muted">
            هذه الشاشة مخصصة للتمتير بالأبعاد (الطول × العرض). لإدارة عدادات المياه والكهرباء والطرمبات وخزانات الغاز الخاصة بـ <strong>{businessProfile.name}</strong> انتقل مباشرة إلى شاشة عمليات المحطة.
          </p>
          <div className="pt-2">
            <Link
              href="/stations-ops"
              className="btn-3d-primary inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-xs font-bold"
            >
              فتح عمليات {businessProfile.name}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (
    businessProfile.id === "building_materials" ||
    businessProfile.id === "plumbing_paint" ||
    businessProfile.id === "contracting"
  ) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="surface-card space-y-3 p-6 text-center">
          <h1 className="text-lg font-extrabold text-navy-900">
            عمليات نشاطك مدمجة في شاشة البناء والمقاولات
          </h1>
          <p className="text-xs text-muted">
            هذه الشاشة مخصصة للتمتير بالأبعاد (الطول × العرض). لإدارة عمليات <strong>{businessProfile.name}</strong> (القلابات والتسليم الجزئي، خلط الدهانات وفواتير الفنيين، أو المشاريع والمستخلصات وBOQ) انتقل مباشرة إلى شاشة عمليات البناء والمقاولات.
          </p>
          <div className="pt-2">
            <Link
              href="/construction-ops"
              className="btn-3d-primary inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-xs font-bold"
            >
              فتح عمليات {businessProfile.name}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        {company.logoDataUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={company.logoDataUrl} alt={company.name} className="mx-auto mb-1 h-12 object-contain" />
        )}
        <div className="text-lg font-extrabold">{company.name} — سجل فواتير التمتير والمقاسات</div>
        <div className="text-xs">عدد الفواتير: {filteredInvoices.length}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">المبيعات والمشتريات / <span className="font-bold text-navy-800">{businessProfile.labels.metering}</span></nav>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">{businessProfile.labels.metering}</h1>
            {businessProfile.features.meterReadings && (
              <span className="glass-badge border border-accent/25 bg-blue-soft/85 px-2.5 py-0.5 text-[11px] font-bold text-accent">قراءات العدادات</span>
            )}
            {businessProfile.features.operatingHours && (
              <span className="glass-badge border border-warn-border bg-warn-soft px-2.5 py-0.5 text-[11px] font-bold text-warn">ساعات التشغيل</span>
            )}
          </div>
          <p className="text-xs text-muted">
            {businessProfile.features.meterReadings
              ? "تسجيل القراءات وحساب الاستهلاك والفوترة والترحيل الفوري إلى الحسابات."
              : "تخصيص صيغ الأبعاد، الخصم والضريبة، تقريب أقل من متر إلى متر، معاينة وطباعة الفواتير المفردة، وترحيل فوري إلى الحسابات."}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn size="sm" variant={tab === "invoice" ? "primary" : "ghost"} onClick={() => setTab("invoice")}>فاتورة مقاسات</Btn>
          <Btn size="sm" variant={tab === "accounts" ? "primary" : "ghost"} onClick={() => setTab("accounts")}>حسابات التمتير ({mAccounts.length})</Btn>
          <Btn size="sm" onClick={exportInvoicesCsv} disabled={filteredInvoices.length === 0}><Download size={14} /> تصدير</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
        </div>
      </header>

      <ErrorList errors={errors} />

      {tab === "accounts" && (
        <Panel title={editingAccId ? "تعديل حساب / صيغة تمتير" : "إضافة حساب / صيغة تمتير جديدة"} icon={<Ruler size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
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
            <div className="flex gap-1.5">
              <Btn variant="primary" onClick={saveAccount} className="flex-1"><Plus size={14} /> {editingAccId ? "حفظ" : "إضافة"}</Btn>
              {editingAccId && <Btn onClick={resetAccForm}>إلغاء</Btn>}
            </div>
          </div>
          <Field label="ملاحظة"><input value={accNote} onChange={(e) => setAccNote(e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {mAccounts.map((a) => (
              <div key={a.id} className={`rounded-lg border p-3 ${editingAccId === a.id ? "border-blue-mid bg-blue-soft/30" : "border-line bg-slate-50"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-navy-900">{a.name}</div>
                    <div className="mt-1 text-xs text-muted">{a.dim1Label} × {a.dim2Label}</div>
                    {a.note && <div className="mt-1 text-[11px] text-muted">{a.note}</div>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Btn size="sm" variant="ghost" onClick={() => startEditAccount(a)} title="تعديل"><Pencil size={13} /></Btn>
                    <Btn size="sm" variant="ghost" onClick={() => deleteAccount(a)} title="حذف"><Trash2 size={13} className="text-bad" /></Btn>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === "invoice" && (
        <>
          <Panel className="no-print" title="مقاس / فاتورة تمتير جديدة" icon={<Ruler size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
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
              <Field label={`خصم الفاتورة (${CURRENCIES[cur].symbol})`}>
                <input type="number" step="any" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="ضريبة القيمة المضافة (%)">
                <input type="number" step="0.5" min="0" max="100" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="ملاحظة عامة" className="sm:col-span-2">
                <input value={invNote} onChange={(e) => setInvNote(e.target.value)} className={inputCls} placeholder="شروط التركيب أو التسليم…" />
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
              <>
                <div className="divide-y divide-line rounded border border-line md:hidden">
                  {lines.map((l) => (
                    <div key={l.id} className="space-y-1 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="num font-bold text-navy-900">{l.dim1} × {l.dim2} {unit} (عدد {l.qty})</span>
                        <button type="button" onClick={() => setLines(lines.filter((x) => x.id !== l.id))} aria-label="حذف السطر" className="text-bad"><Trash2 size={14} /></button>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                        <span>الأمتار: <b className="num text-blue-mid">{l.totalMeters} م²</b></span>
                        <span>سعر المتر: <b className="num">{fmtMoney(l.pricePerMeter, cur)}</b></span>
                        <span className="num font-extrabold text-navy-900">{fmtMoney(l.lineTotal, cur)}</span>
                      </div>
                      {l.note && <div className="text-[11px] text-muted">{l.note}</div>}
                    </div>
                  ))}
                </div>
                <div className="scroll-thin hidden overflow-x-auto rounded border border-line md:block">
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
                          <td className="p-2 text-center"><button type="button" onClick={() => setLines(lines.filter((x) => x.id !== l.id))} aria-label="حذف السطر" className="text-bad"><Trash2 size={13} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-navy-50 p-3">
              <div className="flex flex-wrap gap-3 text-xs font-bold text-navy-900">
                <span>الأمتار: <span className="num text-blue-mid">{totalMeters} م²</span></span>
                <span>المجموع: <span className="num">{fmtMoney(subtotal, cur)}</span></span>
                {discountVal > 0 && <span>الخصم: <span className="num text-bad">-{fmtMoney(discountVal, cur)}</span></span>}
                {taxAmount > 0 && <span>الضريبة ({taxRateVal}%): <span className="num text-warn">{fmtMoney(taxAmount, cur)}</span></span>}
                <span className="text-sm">الصافي: <span className="num text-ok">{fmtMoney(totalAmount, cur)}</span></span>
              </div>
              <div className="flex gap-2">
                <Btn size="sm" onClick={() => saveAndPostInvoice(false)}>حفظ كمسودة</Btn>
                <Btn size="sm" variant="primary" onClick={() => saveAndPostInvoice(true)}>حفظ وترحيل للحسابات</Btn>
              </div>
            </div>
          </Panel>

          <Panel title={`فواتير التمتير المحفوظة (${filteredInvoices.length})`}>
            <div className="no-print grid grid-cols-1 gap-2 border-b border-line p-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
                <input value={invSearch} onChange={(e) => setInvSearch(e.target.value)} placeholder="بحث بالرقم، الزبون، العمل، أو الملاحظة…" className={`${inputCls} h-9 ps-8`} />
              </div>
              <select value={invAccFilter} onChange={(e) => setInvAccFilter(e.target.value)} className={`${inputCls} h-9`}>
                <option value="all">كل حسابات التمتير</option>
                {mAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <select value={invStatus} onChange={(e) => setInvStatus(e.target.value as "all" | "posted" | "draft")} className={`${inputCls} h-9`}>
                <option value="all">كل الحالات</option>
                <option value="posted">مرحّلة</option>
                <option value="draft">مسودة</option>
              </select>
              <div className="flex gap-1.5">
                <input type="date" value={invFrom} onChange={(e) => setInvFrom(e.target.value)} aria-label="من تاريخ" className={`${inputCls} h-9 text-xs`} />
                <input type="date" value={invTo} onChange={(e) => setInvTo(e.target.value)} aria-label="إلى تاريخ" className={`${inputCls} h-9 text-xs`} />
              </div>
            </div>

            <div className="divide-y divide-line md:hidden">
              {filteredInvoices.map((inv) => (
                <div key={inv.id} className="space-y-1.5 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="num font-bold text-blue-mid">{inv.no}</span>
                    {inv.postedEntryNo ? <Badge tone="green">{inv.postedEntryNo}</Badge> : <Badge tone="gray">مسودة</Badge>}
                  </div>
                  <div className="font-bold text-navy-900">{inv.customerName}{inv.jobName && <span className="font-normal text-muted"> • {inv.jobName}</span>}</div>
                  <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                    <span>{fmtDate(inv.date)} • {accNameById(inv.accountId)}</span>
                    <span className="num">{inv.totalMeters} م² ({inv.totalQty})</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="num font-extrabold text-navy-900">{fmtMoney(inv.totalAmount, inv.cur)}</span>
                    <div className="flex items-center gap-1">
                      <Btn size="sm" variant="ghost" onClick={() => setViewingInv(inv)} title="معاينة وطباعة"><Eye size={14} /></Btn>
                      {!inv.postedEntryNo && <Btn size="sm" variant="ghost" onClick={() => postSavedDraft(inv)} title="ترحيل للحسابات"><CheckCircle2 size={14} className="text-ok" /></Btn>}
                      <a href={getWhatsAppHref(inv)} target="_blank" rel="noopener noreferrer" title="مشاركة واتساب" className="rounded p-1.5 text-ok hover:bg-ok-soft"><Share2 size={14} /></a>
                      <Btn size="sm" variant="ghost" onClick={() => deleteInvoice(inv)} title="نقل لسلة المحذوفات"><Trash2 size={14} className="text-bad" /></Btn>
                    </div>
                  </div>
                </div>
              ))}
              {filteredInvoices.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد فواتير تمتير مطابقة.</div>}
            </div>

            <div className="scroll-thin hidden overflow-x-auto md:block print:block">
              <table className="w-full min-w-[780px] text-[13px]">
                <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                  <tr>
                    <th className="px-3 py-2 text-start">الرقم</th>
                    <th className="px-3 py-2 text-start">التاريخ</th>
                    <th className="px-3 py-2 text-start">الحساب</th>
                    <th className="px-3 py-2 text-start">الزبون / العمل</th>
                    <th className="px-3 py-2 text-center">الأمتار</th>
                    <th className="px-3 py-2 text-end">الإجمالي</th>
                    <th className="px-3 py-2 text-center">القيد</th>
                    <th className="no-print px-3 py-2 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="border-t border-line hover:bg-blue-soft/30">
                      <td className="num px-3 py-2 font-bold text-blue-mid">{inv.no}</td>
                      <td className="num px-3 py-2 text-xs">{fmtDate(inv.date)}</td>
                      <td className="px-3 py-2 text-xs text-muted">{accNameById(inv.accountId)}</td>
                      <td className="px-3 py-2 font-semibold">{inv.customerName} {inv.jobName && <span className="text-xs text-muted">• {inv.jobName}</span>}</td>
                      <td className="num px-3 py-2 text-center">{inv.totalMeters} م² ({inv.totalQty})</td>
                      <td className="num px-3 py-2 text-end font-bold">{fmtMoney(inv.totalAmount, inv.cur)}</td>
                      <td className="px-3 py-2 text-center">{inv.postedEntryNo ? <Badge tone="green">{inv.postedEntryNo}</Badge> : <Badge tone="gray">مسودة</Badge>}</td>
                      <td className="no-print px-3 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <Btn size="sm" variant="ghost" onClick={() => setViewingInv(inv)} title="معاينة وطباعة"><Eye size={14} /></Btn>
                          {!inv.postedEntryNo && (
                            <Btn size="sm" variant="ghost" onClick={() => postSavedDraft(inv)} title="ترحيل للحسابات"><CheckCircle2 size={14} className="text-ok" /></Btn>
                          )}
                          <a href={getWhatsAppHref(inv)} target="_blank" rel="noopener noreferrer" title="مشاركة واتساب" className="rounded p-1.5 text-ok hover:bg-ok-soft"><Share2 size={14} /></a>
                          <Btn size="sm" variant="ghost" onClick={() => deleteInvoice(inv)} title="نقل لسلة المحذوفات"><Trash2 size={14} className="text-bad" /></Btn>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredInvoices.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">لا توجد فواتير تمتير مطابقة.</td></tr>}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {viewingInv && (
        <Modal
          title={`فاتورة تمتير: ${viewingInv.no}`}
          subtitle={`${viewingInv.customerName} • ${fmtDate(viewingInv.date)} • ${accNameById(viewingInv.accountId)}`}
          onClose={() => setViewingInv(null)}
          size="lg"
          headerExtra={<Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>}
          footer={
            <div className="no-print flex w-full items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {!viewingInv.postedEntryNo && <Btn variant="primary" size="sm" onClick={() => postSavedDraft(viewingInv)}><CheckCircle2 size={14} /> ترحيل للحسابات</Btn>}
                <a href={getWhatsAppHref(viewingInv)} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-3 text-xs font-bold text-ok hover:bg-ok-soft"><Share2 size={13} /> واتساب</a>
              </div>
              <Btn size="sm" onClick={() => setViewingInv(null)}>إغلاق</Btn>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-slate-50 p-3 text-xs">
              <div>
                <div className="font-bold text-navy-900">{company.name}</div>
                {viewingInv.jobName && <div className="text-muted">المشروع / العمل: {viewingInv.jobName}</div>}
              </div>
              <div className="text-end">
                {viewingInv.postedEntryNo ? <Badge tone="green">مرحّلة: {viewingInv.postedEntryNo}</Badge> : <Badge tone="gray">مسودة</Badge>}
                <div className="mt-1 text-muted">الوحدة: {viewingInv.unit === "cm" ? "سنتيمتر" : "متر"}</div>
              </div>
            </div>
            <div className="scroll-thin overflow-x-auto rounded border border-line">
              <table className="w-full min-w-[540px] text-xs">
                <thead className="bg-navy-50 font-bold">
                  <tr>
                    <th className="p-2 text-center">البعد الأول</th>
                    <th className="p-2 text-center">البعد الثاني</th>
                    <th className="p-2 text-center">العدد</th>
                    <th className="p-2 text-center">الأمتار</th>
                    <th className="p-2 text-end">سعر المتر</th>
                    <th className="p-2 text-end">الإجمالي</th>
                    <th className="p-2 text-start">ملاحظة</th>
                  </tr>
                </thead>
                <tbody>
                  {viewingInv.lines.map((l) => (
                    <tr key={l.id} className="border-t border-line">
                      <td className="num p-2 text-center">{l.dim1} {viewingInv.unit}</td>
                      <td className="num p-2 text-center">{l.dim2} {viewingInv.unit}</td>
                      <td className="num p-2 text-center">{l.qty}</td>
                      <td className="num p-2 text-center font-bold">{l.totalMeters} م²</td>
                      <td className="num p-2 text-end">{fmtMoney(l.pricePerMeter, viewingInv.cur)}</td>
                      <td className="num p-2 text-end font-bold">{fmtMoney(l.lineTotal, viewingInv.cur)}</td>
                      <td className="p-2 text-muted">{l.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-navy-50/50 p-3 text-xs sm:grid-cols-4">
              <div><span className="text-muted">إجمالي الأمتار:</span> <b className="num">{viewingInv.totalMeters} م²</b></div>
              <div><span className="text-muted">المجموع:</span> <b className="num">{fmtMoney(viewingInv.subtotal ?? viewingInv.totalAmount, viewingInv.cur)}</b></div>
              <div><span className="text-muted">الخصم / الضريبة:</span> <b className="num">{fmtMoney(viewingInv.discount ?? 0, viewingInv.cur)} / {fmtMoney(viewingInv.taxAmount ?? 0, viewingInv.cur)}</b></div>
              <div><span className="text-muted">الإجمالي النهائي:</span> <b className="num text-ok">{fmtMoney(viewingInv.totalAmount, viewingInv.cur)}</b></div>
            </div>
            {viewingInv.note && <div className="text-xs text-muted"><b>ملاحظة:</b> {viewingInv.note}</div>}
            {company.invoiceFooter && <div className="border-t border-line pt-2 text-center text-[11px] text-muted">{company.invoiceFooter}</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}
