"use client";

import { useState } from "react";
import { BarChart3, Building2, CheckCircle2, Download, GitBranch, Plus, ShieldCheck, Trash2, ArrowLeftRight } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Panel, inputCls } from "@/components/ui/ui";
import { CURRENCIES, fmtMoney, localISODate, type CurCode } from "@/lib/format";
import { readLocalSnapshot } from "@/lib/local-store";
import { buildConsolidatedReport, type ConsolidatedReport } from "@/lib/consolidation";
import { downloadCsv } from "@/lib/reports";

export function BranchesManager() {
  const {
    company, branches, activeCompanyId, companies,
    addBranch, setBranchActive, switchBranch,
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

  const [consCur, setConsCur] = useState<CurCode>(company.baseCurrency);
  const [consFrom, setConsFrom] = useState(company.fiscalYearStart);
  const [consTo, setConsTo] = useState(localISODate);
  const [consFx, setConsFx] = useState<Record<CurCode, number>>({ YER: 0.000625, SAR: 0.2667, USD: 1 });
  const [consLoading, setConsLoading] = useState(false);
  const [consReport, setConsReport] = useState<ConsolidatedReport | null>(null);

  const defaultFxForTarget = (target: CurCode): Record<CurCode, number> => {
    if (target === "YER") return { YER: 1, SAR: 425, USD: 1600 };
    if (target === "SAR") return { YER: 1 / 425, SAR: 1, USD: 3.75 };
    return { YER: 1 / 1600, SAR: 1 / 3.75, USD: 1 };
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
      setConsReport(buildConsolidatedReport(snaps, consCur, consFx, { from: consFrom, to: consTo }));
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

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header>
        <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">الفروع والمؤسسات</span></nav>
        <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الفروع والمؤسسات (عزل محلي كامل)</h1>
        <p className="text-xs text-muted">أدر عدة شركات ببيانات محاسبية معزولة كلياً داخل IndexedDB، وأضف الفروع داخل الشركة النشطة.</p>
      </header>

      <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-soft p-3 text-xs leading-relaxed text-navy-900">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-blue-mid" />
        كل شركة تحصل على مساحة تخزين مستقلة تماماً (دليل حسابات، عملاء، أصناف، مستودعات، قيود يومية، عملة أساسية). لا تختلط الأرقام بين الشركات. هذه البيانات محلية على هذا الجهاز.
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="الشركات المسجلة على الجهاز" actions={<Badge tone="navy">{companies.length} شركة</Badge>} bodyClass="p-4 space-y-4">
          <div className="divide-y divide-line rounded-lg border border-line">
            {companies.map((c) => {
              const isActive = c.id === activeCompanyId;
              return (
                <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 p-3 ${isActive ? "bg-navy-50" : "bg-white"}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${isActive ? "bg-navy-800 text-white" : "bg-paper text-navy-800"}`}>
                      <Building2 size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-bold text-navy-900">{c.name}</span>
                        {isActive && <Badge tone="green"><CheckCircle2 size={11} className="me-1" />نشطة</Badge>}
                      </div>
                      <div className="text-[11px] text-muted">
                        العملة الأساسية: {CURRENCIES[c.baseCurrency].name} ({c.baseCurrency}) • المعرّف: <span className="font-mono" dir="ltr">{c.id}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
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

          <div className="space-y-3 rounded-lg border border-dashed border-navy-200 bg-paper p-3.5">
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

        <Panel title={`فروع الشركة النشطة: ${company.name}`} actions={<Badge tone="navy">{branches.length} فرع</Badge>} bodyClass="p-4 space-y-4">
          <div className="divide-y divide-line rounded-lg border border-line">
            {branches.map((br) => {
              const isCurrent = br.name === company.branch;
              return (
                <div key={br.id} className={`flex flex-wrap items-center justify-between gap-2 p-3 ${isCurrent ? "bg-emerald-50/60" : "bg-white"}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${isCurrent ? "bg-ok text-white" : "bg-paper text-navy-800"}`}>
                      <GitBranch size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-bold text-navy-900">{br.name}</span>
                        <span className="font-mono text-[11px] text-muted">{br.code}</span>
                        {isCurrent && <Badge tone="green">الحالي</Badge>}
                        {!br.active && <Badge tone="red">موقوف</Badge>}
                      </div>
                      <div className="text-[11px] text-muted">{br.city || "—"} {br.phone ? `• ${br.phone}` : ""}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!isCurrent && br.active && (
                      <Btn size="sm" variant="primary" onClick={() => {
                        const r = switchBranch(br.id);
                        if (!r.ok) toast("error", "تعذر التبديل", r.error);
                        else toast("success", "تم تفعيل الفرع", br.name);
                      }}>تعيين كفرع نشط</Btn>
                    )}
                    <Btn size="sm" onClick={() => {
                      const r = setBranchActive(br.id, !br.active);
                      if (!r.ok) toast("error", "تعذر التعديل", r.error);
                    }}>{br.active ? "إيقاف" : "تفعيل"}</Btn>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-3 rounded-lg border border-dashed border-navy-200 bg-paper p-3.5">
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
        actions={consReport ? <Btn size="sm" onClick={exportConsolidationCsv}><Download size={14} /> تصدير CSV</Btn> : undefined}
        bodyClass="space-y-4 p-4"
      >
        <p className="text-xs text-muted">يجمع نتائج جميع الشركات المعزولة على الجهاز ويحوّلها للعرض فقط إلى عملة التقرير المختارة دون المساس بسجلات أي شركة.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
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
        </div>
        <div>
          <Btn variant="primary" disabled={consLoading} onClick={() => void runConsolidation()}>
            <BarChart3 size={15} /> {consLoading ? "جارٍ التجميع…" : "توليد التقرير الموحّد"}
          </Btn>
        </div>

        {consReport && (
          <div className="scroll-thin overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[920px] text-[13px]">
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
                    <td className="num px-2 py-2 text-end">{fmtMoney(r.cashBalance, consReport.targetCurrency)}</td>
                    <td className="num px-2 py-2 text-end">{fmtMoney(r.vatPayable, consReport.targetCurrency)}</td>
                  </tr>
                ))}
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
                  <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.cashBalance, consReport.targetCurrency)}</td>
                  <td className="num px-2 py-2.5 text-end">{fmtMoney(consReport.totals.vatPayable, consReport.targetCurrency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
