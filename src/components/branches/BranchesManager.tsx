"use client";

import { useState } from "react";
import { ArrowLeftRight, BarChart3, Building2, CheckCircle2, Download, Edit3, GitBranch, Plus, Printer, ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { CURRENCIES, fmtMoney, localISODate, type CurCode } from "@/lib/format";
import { readLocalSnapshot } from "@/lib/local-store";
import { buildConsolidatedReport, type ConsolidatedReport } from "@/lib/consolidation";
import { downloadCsv } from "@/lib/reports";
import type { Branch } from "@/lib/demo-data";

export function BranchesManager() {
  const {
    company, branches, workspaceCompanyId: activeCompanyId, companies,
    addBranch, updateBranch, setBranchActive, switchBranch,
    createCompanyWorkspace, switchCompanyWorkspace, deleteCompanyWorkspace,
    toast,
  } = useApp();

  const [coName, setCoName] = useState("");
  const [coActivity, setCoActivity] = useState("تجارة عامة");
  const [coBranch, setCoBranch] = useState("الفرع الرئيسي");
  const [coCur, setCoCur] = useState<CurCode>("YER");
  const [coFiscal, setCoFiscal] = useState(localISODate().slice(0, 4) + "-01-01");
  const [busyCo, setBusyCo] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [brCode, setBrCode] = useState("");
  const [brName, setBrName] = useState("");
  const [brCity, setBrCity] = useState("");
  const [brPhone, setBrPhone] = useState("");

  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editPhone, setEditPhone] = useState("");

  const [consCur, setConsCur] = useState<CurCode>(company.baseCurrency);
  const [consFrom, setConsFrom] = useState(company.fiscalYearStart);
  const [consTo, setConsTo] = useState(localISODate);
  const [consFx, setConsFx] = useState<Record<CurCode, number>>({ YER: 0.000625, SAR: 0.2667, USD: 1 });
  const [elimSales, setElimSales] = useState("");
  const [elimBalances, setElimBalances] = useState("");
  const [consLoading, setConsLoading] = useState(false);
  const [consReport, setConsReport] = useState<ConsolidatedReport | null>(null);

  const defaultFxForTarget = (target: CurCode): Record<CurCode, number> => {
    if (target === "YER") return { YER: 1, SAR: 425, USD: 1600 };
    if (target === "SAR") return { YER: 1 / 425, SAR: 1, USD: 3.75 };
    return { YER: 1 / 1600, SAR: 1 / 3.75, USD: 1 };
  };

  const openEditBranch = (br: Branch) => {
    setEditingBranch(br);
    setEditCode(br.code);
    setEditName(br.name);
    setEditCity(br.city);
    setEditPhone(br.phone);
  };

  const saveEditBranch = () => {
    if (!editingBranch) return;
    const res = updateBranch(editingBranch.id, {
      code: editCode.trim(),
      name: editName.trim(),
      city: editCity.trim(),
      phone: editPhone.trim(),
    });
    if (!res.ok) {
      toast("error", "تعذر تعديل الفرع", res.error);
      return;
    }
    toast("success", "تم تحديث بيانات الفرع", editName.trim());
    setEditingBranch(null);
  };

  const exportDirectoryCsv = () => {
    downloadCsv(
      `companies-branches-${localISODate()}`,
      ["النوع", "الاسم / الرمز", "الشركة / المدينة", "الهاتف / العملة", "الحالة"],
      [
        ...companies.map((c) => ["شركة", c.name, c.id, c.baseCurrency, c.id === activeCompanyId ? "نشطة" : "معزولة"]),
        ...branches.map((b) => ["فرع", `${b.name} (${b.code})`, b.city || "—", b.phone || "—", b.active ? (b.name === company.branch ? "نشط - حالي" : "نشط") : "موقوف"]),
      ],
    );
  };

  const exportCompaniesCsv = () => {
    downloadCsv(
      `companies-${localISODate()}`,
      ["المعرّف", "اسم الشركة", "العملة الأساسية", "تاريخ الإنشاء", "الحالة"],
      companies.map((c) => [c.id, c.name, c.baseCurrency, c.createdAt.slice(0, 10), c.id === activeCompanyId ? "نشطة" : "معزولة"]),
    );
  };

  const exportBranchesCsv = () => {
    downloadCsv(
      `branches-${localISODate()}`,
      ["الرمز", "اسم الفرع", "المدينة", "الهاتف", "الحالة"],
      branches.map((b) => [b.code, b.name, b.city || "—", b.phone || "—", b.active ? (b.name === company.branch ? "نشط - حالي" : "نشط") : "موقوف"]),
    );
  };

  const runConsolidation = async () => {
    setConsLoading(true);
    try {
      const snaps = await Promise.all(
        companies.map(async (c) => ({
          companyId: c.id,
          fallbackName: c.name,
          fallbackCurrency: c.baseCurrency,
          snapshot: await readLocalSnapshot(c.id),
        })),
      );
      const salesNum = Math.max(0, Number(elimSales) || 0);
      const balNum = Math.max(0, Number(elimBalances) || 0);
      setConsReport(
        buildConsolidatedReport(
          snaps,
          consCur,
          consFx,
          { from: consFrom, to: consTo },
          { intercompanySales: salesNum, intercompanyBalances: balNum },
        ),
      );
    } catch (error) {
      toast("error", "تعذر توليد التقرير الموحّد", error instanceof Error ? error.message : "خطأ غير متوقع.");
    } finally {
      setConsLoading(false);
    }
  };

  const exportConsolidationCsv = () => {
    if (!consReport) return;
    downloadCsv(
      `consolidated-report-${consReport.targetCurrency}-${consFrom}-${consTo}`,
      ["الشركة", "العملة الأصلية", "معامل التحويل", "القيود المرحّلة", "صافي المبيعات", "تكلفة المبيعات", "المصروفات", "صافي الربح", "إجمالي الأصول", "الالتزامات", "حقوق الملكية", "النقدية", "الضريبة المستحقة"],
      [
        ...consReport.rows.map((r) => [r.companyName, r.baseCurrency, r.fxToTarget, r.entriesCount, r.netSales, r.cogs, r.opex, r.netProfit, r.totalAssets, r.totalLiabilities, r.totalEquity, r.cashBalance, r.vatPayable]),
        ["استبعاد مبيعات بينية", consReport.targetCurrency, 1, 0, -consReport.eliminations.intercompanySales, -consReport.eliminations.intercompanySales, 0, 0, 0, 0, 0, 0, 0],
        ["استبعاد أرصدة بينية", consReport.targetCurrency, 1, 0, 0, 0, 0, 0, -consReport.eliminations.intercompanyBalances, -consReport.eliminations.intercompanyBalances, 0, 0, 0],
        ["الإجمالي الموحّد", consReport.targetCurrency, 1, consReport.totals.entriesCount, consReport.totals.netSales, consReport.totals.cogs, consReport.totals.opex, consReport.totals.netProfit, consReport.totals.totalAssets, consReport.totals.totalLiabilities, consReport.totals.totalEquity, consReport.totals.cashBalance, consReport.totals.vatPayable],
      ],
    );
  };

  const handleCreateCompany = async () => {
    setBusyCo(true);
    try {
      const res = await createCompanyWorkspace({
        name: coName,
        activity: coActivity,
        branch: coBranch,
        baseCurrency: coCur,
        fiscalYearStart: coFiscal,
      });
      if (!res.ok) { toast("error", "تعذر إنشاء الشركة", res.error); return; }
      toast("success", "تم إنشاء الشركة المعزولة", "يمكنك التبديل إليها فوراً ببيانات مستقلة تماماً.");
      setCoName("");
      setCoBranch("الفرع الرئيسي");
    } finally {
      setBusyCo(false);
    }
  };

  const handleSwitchCompany = async (id: string, name: string) => {
    setBusyCo(true);
    try {
      const res = await switchCompanyWorkspace(id);
      if (!res.ok) { toast("error", "تعذر التبديل", res.error); return; }
      toast("success", "تم التبديل إلى الشركة", name);
    } finally {
      setBusyCo(false);
    }
  };

  const handleDeleteCompany = async (id: string) => {
    setBusyCo(true);
    try {
      const res = await deleteCompanyWorkspace(id);
      if (!res.ok) { toast("error", "تعذر الحذف", res.error); return; }
      setConfirmDeleteId(null);
      toast("success", "تم حذف مساحة الشركة", "أُزيلت بياناتها المحلية من هذا الجهاز.");
    } finally {
      setBusyCo(false);
    }
  };

  const handleAddBranch = () => {
    const res = addBranch({ code: brCode, name: brName, city: brCity, phone: brPhone });
    if (!res.ok) { toast("error", "تعذر إضافة الفرع", res.error); return; }
    toast("success", "تمت إضافة الفرع", brName);
    setBrCode("");
    setBrName("");
    setBrCity("");
    setBrPhone("");
  };

  const hasEliminations =
    !!consReport && (consReport.eliminations.intercompanySales > 0 || consReport.eliminations.intercompanyBalances > 0);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — دليل الشركات والفروع</div>
        <div className="text-xs text-muted">عدد الشركات: {companies.length} • عدد الفروع: {branches.length} • الفرع النشط: {company.branch}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">الفروع والمؤسسات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الفروع والمؤسسات (عزل محلي كامل)</h1>
          <p className="text-xs text-muted">أدر عدة شركات ببيانات محاسبية معزولة كلياً داخل IndexedDB، وأضف الفروع والتقرير المالي الموحّد مع استبعادات بينية.</p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn size="sm" onClick={exportDirectoryCsv}><Download size={14} /> تصدير الدليل CSV</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة الدليل</Btn>
        </div>
      </header>

      <div className="no-print flex items-start gap-2 rounded-lg border border-accent/30 bg-blue-soft p-3 text-xs leading-relaxed text-navy-900">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-blue-mid" />
        كل شركة تحصل على مساحة تخزين مستقلة تماماً (دليل حسابات، عملاء، أصناف، مستودعات، قيود يومية، عملة أساسية). لا تختلط الأرقام بين الشركات. هذه البيانات محلية على هذا الجهاز.
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel
          title="الشركات المسجلة على الجهاز"
          actions={
            <div className="no-print flex items-center gap-1.5">
              <Badge tone="navy">{companies.length} شركة</Badge>
              <Btn size="sm" variant="ghost" onClick={exportCompaniesCsv} title="تصدير الشركات CSV" aria-label="تصدير الشركات CSV"><Download size={13} /></Btn>
            </div>
          }
          bodyClass="p-4 space-y-4"
        >
          <div className="divide-y divide-line rounded-lg border border-line">
            {companies.map((c) => {
              const isActive = c.id === activeCompanyId;
              return (
                <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 p-3 ${isActive ? "bg-navy-50" : "bg-white"}`}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${isActive ? "bg-accent text-accent-ink" : "bg-paper text-navy-800"}`}>
                      <Building2 size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-bold text-navy-900">{c.name}</span>
                        {isActive && <Badge tone="green"><CheckCircle2 size={11} className="me-1" />نشطة</Badge>}
                      </div>
                      <div className="text-[11px] text-muted">
                        العملة الأساسية: {CURRENCIES[c.baseCurrency].name} ({c.baseCurrency}) • المعرّف: <span className="font-mono" dir="ltr">{c.id}</span>
                      </div>
                    </div>
                  </div>
                  <div className="no-print flex items-center gap-1.5">
                    {!isActive && (
                      <Btn size="sm" variant="primary" disabled={busyCo} onClick={() => void handleSwitchCompany(c.id, c.name)}>
                        <ArrowLeftRight size={13} /> فتح الشركة
                      </Btn>
                    )}
                    {!isActive && c.id !== "primary" && (
                      confirmDeleteId === c.id ? (
                        <div className="flex items-center gap-1">
                          <Btn size="sm" variant="danger" disabled={busyCo} onClick={() => void handleDeleteCompany(c.id)}>تأكيد الحذف</Btn>
                          <Btn size="sm" onClick={() => setConfirmDeleteId(null)}>إلغاء</Btn>
                        </div>
                      ) : (
                        <Btn size="sm" variant="ghost" disabled={busyCo} onClick={() => setConfirmDeleteId(c.id)} aria-label="حذف الشركة">
                          <Trash2 size={14} className="text-bad" />
                        </Btn>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="no-print space-y-3 rounded-lg border border-dashed border-navy-200 bg-paper p-3.5">
            <h3 className="text-sm font-extrabold text-navy-900">إنشاء شركة جديدة معزولة</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="اسم الشركة *"><input value={coName} onChange={(e) => setCoName(e.target.value)} placeholder="مثال: مؤسسة النور للتجارة" className={inputCls} /></Field>
              <Field label="النشاط التجاري"><input value={coActivity} onChange={(e) => setCoActivity(e.target.value)} className={inputCls} /></Field>
              <Field label="اسم الفرع الرئيسي"><input value={coBranch} onChange={(e) => setCoBranch(e.target.value)} className={inputCls} /></Field>
              <Field label="العملة الأساسية">
                <select value={coCur} onChange={(e) => setCoCur(e.target.value as CurCode)} className={inputCls}>
                  <option value="YER">ريال يمني (YER)</option>
                  <option value="SAR">ريال سعودي (SAR)</option>
                  <option value="USD">دولار أمريكي (USD)</option>
                </select>
              </Field>
              <Field label="بداية السنة المالية" className="sm:col-span-2"><input type="date" value={coFiscal} onChange={(e) => setCoFiscal(e.target.value)} className={inputCls} /></Field>
            </div>
            <Btn variant="primary" disabled={busyCo || !coName.trim()} onClick={() => void handleCreateCompany()}>
              <Plus size={15} /> إنشاء مساحة شركة جديدة
            </Btn>
          </div>
        </Panel>

        <Panel
          title={`فروع الشركة النشطة: ${company.name}`}
          actions={
            <div className="no-print flex items-center gap-1.5">
              <Badge tone="navy">{branches.length} فرع</Badge>
              <Btn size="sm" variant="ghost" onClick={exportBranchesCsv} title="تصدير الفروع CSV" aria-label="تصدير الفروع CSV"><Download size={13} /></Btn>
            </div>
          }
          bodyClass="p-4 space-y-4"
        >
          <div className="divide-y divide-line rounded-lg border border-line">
            {branches.map((br) => {
              const isCurrent = br.name === company.branch;
              return (
                <div key={br.id} className={`flex flex-wrap items-center justify-between gap-2 p-3 ${isCurrent ? "bg-ok-soft" : "bg-white"}`}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${isCurrent ? "bg-ok-btn text-white" : "bg-paper text-navy-800"}`}>
                      <GitBranch size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-bold text-navy-900">{br.name}</span>
                        <span className="font-mono text-[11px] text-muted">{br.code}</span>
                        {isCurrent && <Badge tone="green">الحالي</Badge>}
                        {!br.active && <Badge tone="red">موقوف</Badge>}
                      </div>
                      <div className="text-[11px] text-muted">{br.city || "—"} {br.phone ? `• ${br.phone}` : ""}</div>
                    </div>
                  </div>
                  <div className="no-print flex flex-wrap items-center gap-1.5">
                    {!isCurrent && br.active && (
                      <Btn size="sm" variant="primary" onClick={() => {
                        const r = switchBranch(br.id);
                        if (!r.ok) toast("error", "تعذر التبديل", r.error);
                        else toast("success", "تم تفعيل الفرع", br.name);
                      }}>تعيين كفرع نشط</Btn>
                    )}
                    <Btn size="sm" variant="ghost" onClick={() => openEditBranch(br)} aria-label={`تعديل الفرع ${br.name}`} title="تعديل الفرع">
                      <Edit3 size={14} className="text-blue-mid" />
                    </Btn>
                    <Btn size="sm" onClick={() => {
                      const r = setBranchActive(br.id, !br.active);
                      if (!r.ok) toast("error", "تعذر التعديل", r.error);
                    }}>{br.active ? "إيقاف" : "تفعيل"}</Btn>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="no-print space-y-3 rounded-lg border border-dashed border-navy-200 bg-paper p-3.5">
            <h3 className="text-sm font-extrabold text-navy-900">إضافة فرع جديد</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="رمز الفرع *"><input value={brCode} onChange={(e) => setBrCode(e.target.value)} placeholder="مثال: ADEN" className={inputCls} dir="ltr" /></Field>
              <Field label="اسم الفرع *"><input value={brName} onChange={(e) => setBrName(e.target.value)} placeholder="مثال: فرع عدن" className={inputCls} /></Field>
              <Field label="المدينة"><input value={brCity} onChange={(e) => setBrCity(e.target.value)} placeholder="عدن" className={inputCls} /></Field>
              <Field label="الهاتف"><input value={brPhone} onChange={(e) => setBrPhone(e.target.value)} className={inputCls} dir="ltr" /></Field>
            </div>
            <Btn variant="primary" disabled={!brCode.trim() || !brName.trim()} onClick={handleAddBranch}>
              <Plus size={15} /> إضافة الفرع
            </Btn>
          </div>
        </Panel>
      </div>

      <Panel
        title="التقرير المالي الموحّد المجمّع (Consolidation)"
        icon={<BarChart3 size={17} className="text-blue-mid" />}
        actions={consReport ? (
          <div className="no-print flex flex-wrap gap-1.5">
            <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
            <Btn size="sm" onClick={exportConsolidationCsv}><Download size={14} /> تصدير CSV</Btn>
          </div>
        ) : undefined}
        bodyClass="space-y-4 p-4"
      >
        <p className="text-xs text-muted">يجمع نتائج جميع الشركات المعزولة على الجهاز ويحوّلها للعرض فقط إلى عملة التقرير المختارة مع إمكانية إدخال استبعادات المعاملات البينية دون المساس بسجلات أي شركة.</p>
        <div className="no-print grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="عملة التقرير">
            <select value={consCur} onChange={(e) => {
              const next = e.target.value as CurCode;
              setConsCur(next);
              setConsFx(defaultFxForTarget(next));
              setConsReport(null);
            }} className={inputCls}>
              <option value="YER">ريال يمني (YER)</option>
              <option value="SAR">ريال سعودي (SAR)</option>
              <option value="USD">دولار أمريكي (USD)</option>
            </select>
          </Field>
          <Field label="من تاريخ"><input type="date" value={consFrom} onChange={(e) => setConsFrom(e.target.value)} className={inputCls} /></Field>
          <Field label="إلى تاريخ"><input type="date" value={consTo} onChange={(e) => setConsTo(e.target.value)} className={inputCls} /></Field>
          {(["YER", "SAR", "USD"] as CurCode[]).filter((c) => c !== consCur).map((cur) => (
            <Field key={cur} label={`1 ${cur} = ? ${consCur}`}>
              <input type="number" step="any" min="0.000001" value={consFx[cur]} onChange={(e) => setConsFx((prev) => ({ ...prev, [cur]: Number(e.target.value) || 0 }))} className={`${inputCls} num`} dir="ltr" />
            </Field>
          ))}
          <Field label={`استبعاد مبيعات بينية (${consCur})`}>
            <input type="number" step="any" min="0" value={elimSales} onChange={(e) => setElimSales(e.target.value)} placeholder="0" className={`${inputCls} num`} dir="ltr" />
          </Field>
          <Field label={`استبعاد أرصدة بينية (${consCur})`}>
            <input type="number" step="any" min="0" value={elimBalances} onChange={(e) => setElimBalances(e.target.value)} placeholder="0" className={`${inputCls} num`} dir="ltr" />
          </Field>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <Btn variant="primary" disabled={consLoading} onClick={() => void runConsolidation()}>
            <BarChart3 size={15} /> {consLoading ? "جارٍ التجميع…" : "توليد التقرير الموحّد"}
          </Btn>
          {hasEliminations && (
            <Badge tone="amber">
              استبعادات مطبّقة — مبيعات: {fmtMoney(consReport.eliminations.intercompanySales, consReport.targetCurrency)} • أرصدة: {fmtMoney(consReport.eliminations.intercompanyBalances, consReport.targetCurrency)}
            </Badge>
          )}
        </div>

        {consReport && (
          <>
            <div className="print-only border-b-2 border-accent pb-2 text-center">
              <div className="text-base font-extrabold">التقرير المالي الموحّد المجمّع ({consReport.targetCurrency})</div>
              <div className="text-[11px] text-muted">من {consFrom} إلى {consTo}</div>
              {hasEliminations && (
                <div className="text-[11px] text-muted">
                  استبعاد مبيعات بينية: {fmtMoney(consReport.eliminations.intercompanySales, consReport.targetCurrency)} • استبعاد أرصدة بينية: {fmtMoney(consReport.eliminations.intercompanyBalances, consReport.targetCurrency)}
                </div>
              )}
            </div>
            <div className="divide-y divide-line rounded-lg border border-line md:hidden">
              {consReport.rows.map((r) => (
                <div key={r.companyId} className="space-y-2 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{r.companyName} <span className="text-[11px] font-normal text-muted">({r.entriesCount} قيد)</span></span>
                    <Badge tone="gray">{r.baseCurrency}</Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <span className="text-muted">المبيعات: <b className="num text-ink">{fmtMoney(r.netSales, consReport.targetCurrency)}</b></span>
                    <span className="text-muted">التكلفة: <b className="num text-ink">{fmtMoney(r.cogs, consReport.targetCurrency)}</b></span>
                    <span className="text-muted">المصروفات: <b className="num text-ink">{fmtMoney(r.opex, consReport.targetCurrency)}</b></span>
                    <span className="text-muted">صافي الربح: <b className={`num ${r.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{fmtMoney(r.netProfit, consReport.targetCurrency)}</b></span>
                    <span className="text-muted">الأصول: <b className="num text-ink">{fmtMoney(r.totalAssets, consReport.targetCurrency)}</b></span>
                    <span className="text-muted">الالتزامات: <b className="num text-ink">{fmtMoney(r.totalLiabilities, consReport.targetCurrency)}</b></span>
                    <span className="text-muted">حقوق الملكية: <b className="num text-ink">{fmtMoney(r.totalEquity, consReport.targetCurrency)}</b></span>
                    <span className="text-muted">النقدية: <b className="num text-ink">{fmtMoney(r.cashBalance, consReport.targetCurrency)}</b></span>
                    <span className="col-span-2 text-muted">الضريبة (2103): <b className="num text-ink">{fmtMoney(r.vatPayable, consReport.targetCurrency)}</b></span>
                  </div>
                </div>
              ))}
              {hasEliminations && (
                <div className="bg-warn-soft p-3 text-[11px] text-warn">
                  استبعادات بينية: مبيعات/تكلفة <b className="num">-{fmtMoney(consReport.eliminations.intercompanySales, consReport.targetCurrency)}</b> • أصول/التزامات <b className="num">-{fmtMoney(consReport.eliminations.intercompanyBalances, consReport.targetCurrency)}</b>
                </div>
              )}
              <div className="space-y-1 bg-navy-50 p-3 text-xs font-extrabold">
                <div>الإجمالي الموحّد ({consReport.targetCurrency})</div>
                <div className="grid grid-cols-2 gap-1 text-[11px] font-bold">
                  <span>المبيعات: <b className="num">{fmtMoney(consReport.totals.netSales, consReport.targetCurrency)}</b></span>
                  <span>الربح: <b className={`num ${consReport.totals.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{fmtMoney(consReport.totals.netProfit, consReport.targetCurrency)}</b></span>
                  <span>الأصول: <b className="num">{fmtMoney(consReport.totals.totalAssets, consReport.targetCurrency)}</b></span>
                  <span>حقوق الملكية: <b className="num">{fmtMoney(consReport.totals.totalEquity, consReport.targetCurrency)}</b></span>
                </div>
              </div>
            </div>
            <div className="scroll-thin hidden overflow-x-auto rounded-lg border border-line md:block print:block">
              <table className="w-full min-w-[1040px] text-[13px]">
                <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                  <tr>
                    <th className="px-3 py-2 text-start">الشركة</th>
                    <th className="px-2 py-2 text-center">العملة</th>
                    <th className="px-2 py-2 text-end">المبيعات</th>
                    <th className="px-2 py-2 text-end">التكلفة</th>
                    <th className="px-2 py-2 text-end">المصروفات</th>
                    <th className="px-2 py-2 text-end">صافي الربح</th>
                    <th className="px-2 py-2 text-end">الأصول</th>
                    <th className="px-2 py-2 text-end">الالتزامات</th>
                    <th className="px-2 py-2 text-end">حقوق الملكية</th>
                    <th className="px-2 py-2 text-end">النقدية</th>
                    <th className="px-2 py-2 text-end">الضريبة (2103)</th>
                  </tr>
                </thead>
                <tbody>
                  {consReport.rows.map((r) => (
                    <tr key={r.companyId} className="border-t border-line">
                      <td className="px-3 py-2 font-bold text-navy-900">{r.companyName} <span className="text-[11px] font-normal text-muted">({r.entriesCount} قيد)</span></td>
                      <td className="px-2 py-2 text-center"><Badge tone="gray">{r.baseCurrency}</Badge></td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.netSales, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.cogs, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.opex, consReport.targetCurrency)}</td>
                      <td className={`num px-2 py-2 text-end font-bold ${r.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{fmtMoney(r.netProfit, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.totalAssets, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.totalLiabilities, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.totalEquity, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.cashBalance, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">{fmtMoney(r.vatPayable, consReport.targetCurrency)}</td>
                    </tr>
                  ))}
                  {hasEliminations && (
                    <tr className="border-t border-warn-border bg-warn-soft text-xs font-semibold text-warn">
                      <td colSpan={2} className="px-3 py-2">استبعادات المعاملات البينية</td>
                      <td className="num px-2 py-2 text-end">-{fmtMoney(consReport.eliminations.intercompanySales, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">-{fmtMoney(consReport.eliminations.intercompanySales, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">—</td>
                      <td className="num px-2 py-2 text-end">—</td>
                      <td className="num px-2 py-2 text-end">-{fmtMoney(consReport.eliminations.intercompanyBalances, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">-{fmtMoney(consReport.eliminations.intercompanyBalances, consReport.targetCurrency)}</td>
                      <td className="num px-2 py-2 text-end">—</td>
                      <td className="num px-2 py-2 text-end">—</td>
                      <td className="num px-2 py-2 text-end">—</td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="border-t-2 border-navy-200 bg-navy-50 font-extrabold">
                  <tr>
                    <td colSpan={2} className="px-3 py-2.5">الإجمالي الموحّد ({consReport.targetCurrency})</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.netSales, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.cogs, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.opex, consReport.targetCurrency)}</td>
                    <td className={`num px-2 py-2.5 text-end ${consReport.totals.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{fmtMoney(consReport.totals.netProfit, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.totalAssets, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.totalLiabilities, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.totalEquity, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.cashBalance, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.vatPayable, consReport.targetCurrency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </Panel>

      {editingBranch && (
        <Modal
          onClose={() => setEditingBranch(null)}
          title={`تعديل الفرع: ${editingBranch.name}`}
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setEditingBranch(null)}>إلغاء</Btn>
              <Btn variant="primary" disabled={!editName.trim()} onClick={saveEditBranch}>حفظ التعديلات</Btn>
            </div>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="رمز الفرع"><input value={editCode} onChange={(e) => setEditCode(e.target.value)} className={inputCls} dir="ltr" /></Field>
            <Field label="اسم الفرع *"><input value={editName} onChange={(e) => setEditName(e.target.value)} className={inputCls} /></Field>
            <Field label="المدينة"><input value={editCity} onChange={(e) => setEditCity(e.target.value)} className={inputCls} /></Field>
            <Field label="الهاتف"><input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className={inputCls} dir="ltr" /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
