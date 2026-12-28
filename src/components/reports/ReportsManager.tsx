"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle, BookOpen, CheckCircle2, Download, LockKeyhole, Package, Printer, Receipt, Scale,
  Search, TrendingUp, Unlock, Users,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Panel, inputCls } from "@/components/ui/ui";
import {
  buildAgingReport, buildBalanceSheet, buildGeneralLedger, buildIncomeStatement,
  buildInventoryValuation, buildTrialBalance, buildVatReport, downloadCsv,
} from "@/lib/reports";
import { buildVatRateBreakdown, encodeTlvQrBase64 } from "@/lib/tax-utils";
import { TYPE_LABEL } from "@/lib/accounting";
import { CURRENCIES, fmtDate, fmtNum, localISODate } from "@/lib/format";

type TabKey = "tb" | "pnl" | "bs" | "gl" | "aging" | "inv" | "vat";

const TABS: { key: TabKey; label: string; icon: typeof Scale }[] = [
  { key: "tb", label: "ميزان المراجعة", icon: Scale },
  { key: "pnl", label: "قائمة الدخل", icon: TrendingUp },
  { key: "bs", label: "الميزانية العمومية", icon: BookOpen },
  { key: "gl", label: "دفتر الأستاذ العام", icon: BookOpen },
  { key: "aging", label: "أعمار الديون", icon: Users },
  { key: "inv", label: "تقييم المخزون", icon: Package },
  { key: "vat", label: "ضريبة القيمة المضافة", icon: Receipt },
];

export function ReportsManager() {
  const { entries, accounts, parties, items, warehouses, company, money, openModal, updateClosedThrough, toast } = useApp();
  const [tab, setTab] = useState<TabKey>("tb");
  const [from, setFrom] = useState(company.fiscalYearStart);
  const [to, setTo] = useState(localISODate);
  const [glAccountCode, setGlAccountCode] = useState(() => accounts.find((a) => a.leaf)?.code ?? "");
  const [agingKind, setAgingKind] = useState<"customer" | "supplier">("customer");
  const [tableSearch, setTableSearch] = useState("");
  const [lockDate, setLockDate] = useState(company.closedThrough ?? "");

  const range = useMemo(() => ({ from, to }), [from, to]);
  const tb = useMemo(() => buildTrialBalance(entries, accounts, range), [entries, accounts, range]);
  const pnl = useMemo(() => buildIncomeStatement(entries, accounts, range), [entries, accounts, range]);
  const bs = useMemo(() => buildBalanceSheet(entries, accounts, to), [entries, accounts, to]);
  const selectedAcc = useMemo(() => accounts.find((a) => a.code === glAccountCode), [accounts, glAccountCode]);
  const gl = useMemo(() => buildGeneralLedger(entries, selectedAcc, range), [entries, selectedAcc, range]);
  const aging = useMemo(() => buildAgingReport(entries, parties, agingKind, to), [entries, parties, agingKind, to]);
  const invVal = useMemo(() => buildInventoryValuation(entries, items, warehouses), [entries, items, warehouses]);
  const vat = useMemo(() => buildVatReport(entries, accounts, range, company.defaultTaxRate ?? 0), [entries, accounts, range, company.defaultTaxRate]);
  const vatBreakdown = useMemo(() => buildVatRateBreakdown(entries, accounts, range, company.defaultTaxRate ?? 0), [entries, accounts, range, company.defaultTaxRate]);
  const needle = tableSearch.trim().toLowerCase();
  const tbRows = useMemo(() => !needle ? tb.rows : tb.rows.filter((r) => `${r.code} ${r.name}`.toLowerCase().includes(needle)), [tb.rows, needle]);
  const glRows = useMemo(() => !needle ? gl.rows : gl.rows.filter((r) => `${r.no} ${r.desc} ${TYPE_LABEL[r.type]}`.toLowerCase().includes(needle)), [gl.rows, needle]);
  const agingRows = useMemo(() => !needle ? aging.rows : aging.rows.filter((r) => r.name.toLowerCase().includes(needle)), [aging.rows, needle]);
  const invRows = useMemo(() => !needle ? invVal.rows : invVal.rows.filter((r) => `${r.code} ${r.name}`.toLowerCase().includes(needle)), [invVal.rows, needle]);
  const vatRows = useMemo(() => !needle ? vat.movements : vat.movements.filter((m) => `${m.no} ${m.desc} ${TYPE_LABEL[m.type]}`.toLowerCase().includes(needle)), [vat.movements, needle]);
  const tlvSample = useMemo(() => {
    if (!company.taxNumber?.trim()) return "";
    try {
      return encodeTlvQrBase64({
        sellerName: company.name,
        taxNumber: company.taxNumber,
        timestamp: `${to}T23:59:59Z`,
        totalWithVat: vat.netSales + vat.outputVat,
        vatAmount: vat.outputVat,
      });
    } catch { return ""; }
  }, [company.taxNumber, company.name, to, vat.netSales, vat.outputVat]);
  const baseDec = CURRENCIES[company.baseCurrency].dec;
  const baseSym = CURRENCIES[company.baseCurrency].symbol;

  const exportCurrentCsv = () => {
    if (tab === "tb") {
      downloadCsv(
        `trial-balance-${from}-${to}`,
        ["الحساب", "الاسم", "افتتاحي مدين", "افتتاحي دائن", "حركة مدين", "حركة دائن", "ختامي مدين", "ختامي دائن"],
        [
          ...tb.rows.map((r) => [r.code, r.name, r.openingDr, r.openingCr, r.periodDr, r.periodCr, r.closingDr, r.closingCr]),
          ["", "الإجمالي", tb.totals.openingDr, tb.totals.openingCr, tb.totals.periodDr, tb.totals.periodCr, tb.totals.closingDr, tb.totals.closingCr],
        ],
      );
    } else if (tab === "pnl") {
      downloadCsv(
        `income-statement-${from}-${to}`,
        ["القسم", "الحساب", "البيان", `المبلغ (${baseSym})`],
        [
          ...pnl.sales.map((l) => ["المبيعات", l.code, l.name, l.amount]),
          ...pnl.returns.map((l) => ["مردودات المبيعات", l.code, l.name, -l.amount]),
          ["ملخص", "", "صافي المبيعات", pnl.netSales],
          ...pnl.cogs.map((l) => ["تكلفة المبيعات", l.code, l.name, l.amount]),
          ["ملخص", "", "مجمل الربح", pnl.grossProfit],
          ...pnl.opex.map((l) => ["المصروفات التشغيلية", l.code, l.name, l.amount]),
          ...pnl.otherIncome.map((l) => ["إيرادات أخرى", l.code, l.name, l.amount]),
          ["ملخص", "", "صافي الربح", pnl.netProfit],
        ],
      );
    } else if (tab === "bs") {
      downloadCsv(
        `balance-sheet-${to}`,
        ["القسم", "الحساب", "البيان", `المبلغ (${baseSym})`],
        [
          ...bs.assets.map((l) => ["الأصول", l.code, l.name, l.amount]),
          ["ملخص", "", "إجمالي الأصول", bs.totalAssets],
          ...bs.liabilities.map((l) => ["الالتزامات", l.code, l.name, l.amount]),
          ["ملخص", "", "إجمالي الالتزامات", bs.totalLiabilities],
          ...bs.equity.map((l) => ["حقوق الملكية", l.code, l.name, l.amount]),
          ["ملخص", "", "صافي ربح الفترة", bs.currentPeriodNetProfit],
          ["ملخص", "", "إجمالي الالتزامات وحقوق الملكية", bs.totalLiabilitiesAndEquity],
        ],
      );
    } else if (tab === "gl") {
      downloadCsv(
        `general-ledger-${glAccountCode}-${from}-${to}`,
        ["التاريخ", "رقم القيد", "النوع", "البيان", "مدين", "دائن", "الرصيد الجاري"],
        gl.rows.map((r) => [r.date, r.no, TYPE_LABEL[r.type], r.desc, r.baseDr, r.baseCr, r.runningBalance]),
      );
    } else if (tab === "aging") {
      downloadCsv(
        `aging-${agingKind}-${to}`,
        ["الطرف", "0-30 يوماً", "31-60 يوماً", "61-90 يوماً", "+90 يوماً", "الإجمالي", "دفعات مقدمة"],
        aging.rows.map((r) => [r.name, r.b0_30, r.b31_60, r.b61_90, r.b90plus, r.total, r.advance]),
      );
    } else if (tab === "inv") {
      downloadCsv(
        `inventory-valuation-${to}`,
        ["الكود", "الصنف", "الوحدة", "الكمية", "تكلفة الوحدة", "القيمة"],
        invVal.rows.map((r) => [r.code, r.name, r.unit, r.qty, r.unitCost, r.value]),
      );
    } else if (tab === "vat") {
      downloadCsv(
        `vat-report-${from}-${to}`,
        ["التاريخ", "رقم القيد", "النوع", "البيان", `ضريبة المخرجات (${baseSym})`, `تسويات/توريد (${baseSym})`, `الرصيد المستحق (${baseSym})`],
        [
          ...vat.movements.map((m) => [m.date, m.no, TYPE_LABEL[m.type], m.desc, m.outputVat, m.inputOrAdjustment, m.runningBalance]),
          ["", "", "", "الإجمالي للفترة", vat.outputVat, vat.inputOrAdjustment, vat.netVatPayable],
        ],
      );
    }
  };

  const applyPeriodLock = () => {
    const res = updateClosedThrough(lockDate.trim() || undefined);
    if (!res.ok) { toast("error", "تعذر تحديث الإقفال", res.error); return; }
    toast("success", lockDate ? "تم إقفال الفترة المالية" : "تم فتح الفترة المالية", lockDate ? `لن يُسمح بترحيل قيود بتاريخ ${lockDate} أو قبله.` : "أصبح الترحيل متاحاً دون تاريخ إقفال.");
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — {TABS.find((t) => t.key === tab)?.label}</div>
        <div className="text-xs">الفترة: {fmtDate(from)} إلى {fmtDate(to)} • العملة الأساسية: {CURRENCIES[company.baseCurrency].name}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">التقارير / <span className="font-bold text-navy-800">التقارير المالية</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">التقارير المالية</h1>
          <p className="text-xs text-muted">جميع الأرقام مستخرجة مباشرة من القيود المرحّلة في دفتر الأستاذ • العملة الأساسية: {CURRENCIES[company.baseCurrency].name} ({baseSym})</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Btn onClick={exportCurrentCsv}><Download size={15} /> تصدير CSV</Btn>
          <Btn variant="primary" onClick={() => window.print()}><Printer size={15} /> طباعة / PDF</Btn>
        </div>
      </header>

      <div className="no-print flex flex-wrap gap-1.5 rounded-[22px] border border-line bg-surface/80 p-1.5 shadow-[0_6px_22px_-10px_rgba(15,23,42,0.08)] backdrop-blur-md">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all ${active ? "pill-tab-active" : "text-sub hover:bg-surface-2 hover:text-ink"}`}>
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      <Panel className="no-print" bodyClass="p-3 md:p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="من تاريخ"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></Field>
          <Field label={tab === "bs" || tab === "aging" || tab === "inv" ? "كما في تاريخ" : "إلى تاريخ"}><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></Field>
          {tab === "gl" && (
            <Field label="الحساب" className="sm:col-span-2">
              <select value={glAccountCode} onChange={(e) => setGlAccountCode(e.target.value)} className={inputCls}>
                {accounts.filter((a) => a.leaf).map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </Field>
          )}
          {tab === "aging" && (
            <Field label="نوع الأطراف">
              <select value={agingKind} onChange={(e) => setAgingKind(e.target.value as "customer" | "supplier")} className={inputCls}>
                <option value="customer">العملاء (الذمم المدينة)</option>
                <option value="supplier">الموردون (الذمم الدائنة)</option>
              </select>
            </Field>
          )}
          {(tab === "tb" || tab === "gl" || tab === "aging" || tab === "inv" || tab === "vat") && (
            <Field label="بحث في التقرير" className={tab === "gl" ? "sm:col-span-2 lg:col-span-4" : ""}>
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
                <input value={tableSearch} onChange={(e) => setTableSearch(e.target.value)} placeholder="ابحث بالاسم أو الكود أو رقم القيد…" className={`${inputCls} ps-8`} />
              </div>
            </Field>
          )}
        </div>
      </Panel>

      {tab === "tb" && (
        <Panel title="ميزان المراجعة بالمجاميع والأرصدة" actions={tb.balanced ? <Badge tone="green"><CheckCircle2 size={12} className="me-1" />متوازن</Badge> : <Badge tone="red"><AlertTriangle size={12} className="me-1" />غير متوازن</Badge>}>
          <div className="divide-y divide-line md:hidden">
            {tbRows.map((r) => (
              <button key={r.code} type="button" onClick={() => { setGlAccountCode(r.code); setTab("gl"); }} className="block w-full space-y-1.5 p-3.5 text-start text-xs hover:bg-surface-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-navy-900">{r.name}</span>
                  <span className="font-mono text-[11px] font-bold text-blue-mid" dir="ltr">{r.code}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px]">
                  <span className="text-muted">حركة مدين: <b className="num text-ink">{fmtNum(r.periodDr, baseDec)}</b></span>
                  <span className="text-muted">حركة دائن: <b className="num text-ink">{fmtNum(r.periodCr, baseDec)}</b></span>
                  <span className="text-muted">ختامي مدين: <b className="num text-navy-900">{fmtNum(r.closingDr, baseDec)}</b></span>
                  <span className="text-muted">ختامي دائن: <b className="num text-navy-900">{fmtNum(r.closingCr, baseDec)}</b></span>
                </div>
              </button>
            ))}
            {tbRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد حركات مطابقة.</div>}
          </div>
          <div className="scroll-thin hidden overflow-x-auto md:block print:block">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                <tr>
                  <th rowSpan={2} className="px-3 py-2 text-start">الحساب</th>
                  <th rowSpan={2} className="px-3 py-2 text-start">اسم الحساب</th>
                  <th colSpan={2} className="border-s border-line px-3 py-1.5 text-center">الرصيد الافتتاحي</th>
                  <th colSpan={2} className="border-s border-line px-3 py-1.5 text-center">حركة الفترة</th>
                  <th colSpan={2} className="border-s border-line px-3 py-1.5 text-center">الرصيد الختامي</th>
                </tr>
                <tr className="border-t border-line">
                  <th className="border-s border-line px-2 py-1 text-end">مدين</th><th className="px-2 py-1 text-end">دائن</th>
                  <th className="border-s border-line px-2 py-1 text-end">مدين</th><th className="px-2 py-1 text-end">دائن</th>
                  <th className="border-s border-line px-2 py-1 text-end">مدين</th><th className="px-2 py-1 text-end">دائن</th>
                </tr>
              </thead>
              <tbody>
                {tbRows.map((r) => (
                  <tr key={r.code} className="cursor-pointer border-t border-line hover:bg-surface-2" onClick={() => { setGlAccountCode(r.code); setTab("gl"); }}>
                    <td className="num px-3 py-2 font-mono text-xs text-blue-mid">{r.code}</td>
                    <td className="px-3 py-2 font-semibold">{r.name}</td>
                    <td className="num border-s border-line px-2 py-2 text-end">{r.openingDr ? fmtNum(r.openingDr, baseDec) : "—"}</td>
                    <td className="num px-2 py-2 text-end">{r.openingCr ? fmtNum(r.openingCr, baseDec) : "—"}</td>
                    <td className="num border-s border-line px-2 py-2 text-end">{r.periodDr ? fmtNum(r.periodDr, baseDec) : "—"}</td>
                    <td className="num px-2 py-2 text-end">{r.periodCr ? fmtNum(r.periodCr, baseDec) : "—"}</td>
                    <td className="num border-s border-line px-2 py-2 text-end font-bold">{r.closingDr ? fmtNum(r.closingDr, baseDec) : "—"}</td>
                    <td className="num px-2 py-2 text-end font-bold">{r.closingCr ? fmtNum(r.closingCr, baseDec) : "—"}</td>
                  </tr>
                ))}
                {tbRows.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-muted">لا توجد حركات مرحّلة مطابقة في الفترة المحددة.</td></tr>}
              </tbody>
              <tfoot className="border-t-2 border-navy-200 bg-navy-50 font-extrabold">
                <tr>
                  <td colSpan={2} className="px-3 py-2.5">الإجمالي ({baseSym})</td>
                  <td className="num border-s border-line px-2 py-2.5 text-end">{fmtNum(tb.totals.openingDr, baseDec)}</td>
                  <td className="num px-2 py-2.5 text-end">{fmtNum(tb.totals.openingCr, baseDec)}</td>
                  <td className="num border-s border-line px-2 py-2.5 text-end">{fmtNum(tb.totals.periodDr, baseDec)}</td>
                  <td className="num px-2 py-2.5 text-end">{fmtNum(tb.totals.periodCr, baseDec)}</td>
                  <td className="num border-s border-line px-2 py-2.5 text-end">{fmtNum(tb.totals.closingDr, baseDec)}</td>
                  <td className="num px-2 py-2.5 text-end">{fmtNum(tb.totals.closingCr, baseDec)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="border-t border-line px-4 py-2 text-[11px] text-muted">انقر على أي حساب لفتح دفتر الأستاذ العام التفصيلي له.</p>
        </Panel>
      )}

      {tab === "pnl" && (
        <Panel title="قائمة الدخل" actions={<Badge tone={pnl.netProfit >= 0 ? "green" : "red"}>هامش الصافي: {fmtNum(pnl.netMarginPct, 1)}%</Badge>} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-line bg-navy-50 p-3"><div className="text-xs text-muted">صافي المبيعات</div><div className="num mt-1 text-lg font-extrabold text-navy-900">{money(pnl.netSales)}</div></div>
            <div className="rounded-lg border border-line bg-slate-50 p-3"><div className="text-xs text-muted">مجمل الربح</div><div className="num mt-1 text-lg font-extrabold text-navy-900">{money(pnl.grossProfit)}</div><div className="text-[11px] text-muted">هامش {fmtNum(pnl.grossMarginPct, 1)}%</div></div>
            <div className="rounded-lg border border-line bg-slate-50 p-3"><div className="text-xs text-muted">المصروفات التشغيلية</div><div className="num mt-1 text-lg font-extrabold text-warn">{money(pnl.totalOpex)}</div></div>
            <div className={`rounded-lg border p-3 ${pnl.netProfit >= 0 ? "border-ok-border bg-ok-soft" : "border-bad-border bg-bad-soft"}`}><div className="text-xs text-muted">صافي الربح / الخسارة</div><div className={`num mt-1 text-lg font-extrabold ${pnl.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(pnl.netProfit)}</div></div>
          </div>

          <div className="divide-y divide-line rounded-lg border border-line text-sm">
            {[
              { title: "إيرادات المبيعات", lines: pnl.sales, total: pnl.totalSales },
              { title: "يُخصم: مردودات المبيعات", lines: pnl.returns.map((l) => ({ ...l, amount: -l.amount })), total: -pnl.totalReturns },
              { title: "يُخصم: تكلفة البضاعة المباعة", lines: pnl.cogs, total: pnl.totalCogs },
              { title: "المصروفات التشغيلية", lines: pnl.opex, total: pnl.totalOpex },
              { title: "إيرادات أخرى (فروق عملة وتسويات)", lines: pnl.otherIncome, total: pnl.totalOtherIncome },
            ].map((section) => (
              <div key={section.title} className="p-3">
                <div className="mb-1.5 flex items-center justify-between font-bold text-navy-900">
                  <span>{section.title}</span>
                  <span className="num">{money(section.total)}</span>
                </div>
                {section.lines.length > 0 ? (
                  <ul className="space-y-1 text-xs">
                    {section.lines.map((l) => (
                      <li key={l.code} className="flex items-center justify-between ps-3 text-ink">
                        <span><span className="font-mono text-muted">{l.code}</span> {l.name}</span>
                        <span className="num font-semibold">{money(l.amount)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="ps-3 text-xs text-muted">لا توجد حركات.</p>}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === "bs" && (
        <Panel title={`الميزانية العمومية كما في ${fmtDate(to)}`} actions={bs.balanced ? <Badge tone="green"><CheckCircle2 size={12} className="me-1" />متوازنة</Badge> : <Badge tone="red"><AlertTriangle size={12} className="me-1" />فرق: {money(bs.difference)}</Badge>} bodyClass="p-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-line">
              <div className="flex items-center justify-between bg-navy-50 px-4 py-2.5 text-sm font-extrabold text-navy-900"><span>الأصول</span><span className="num">{money(bs.totalAssets)}</span></div>
              <ul className="divide-y divide-line text-sm">
                {bs.assets.map((l) => <li key={l.code} className="flex items-center justify-between px-4 py-2"><span><span className="font-mono text-xs text-muted">{l.code}</span> {l.name}</span><span className="num font-semibold">{money(l.amount)}</span></li>)}
                {bs.assets.length === 0 && <li className="px-4 py-6 text-center text-xs text-muted">لا توجد أرصدة أصول.</li>}
              </ul>
            </div>
            <div className="space-y-4">
              <div className="rounded-lg border border-line">
                <div className="flex items-center justify-between bg-navy-50 px-4 py-2.5 text-sm font-extrabold text-navy-900"><span>الالتزامات (الخصوم)</span><span className="num">{money(bs.totalLiabilities)}</span></div>
                <ul className="divide-y divide-line text-sm">
                  {bs.liabilities.map((l) => <li key={l.code} className="flex items-center justify-between px-4 py-2"><span><span className="font-mono text-xs text-muted">{l.code}</span> {l.name}</span><span className="num font-semibold">{money(l.amount)}</span></li>)}
                  {bs.liabilities.length === 0 && <li className="px-4 py-4 text-center text-xs text-muted">لا توجد أرصدة التزامات.</li>}
                </ul>
              </div>
              <div className="rounded-lg border border-line">
                <div className="flex items-center justify-between bg-navy-50 px-4 py-2.5 text-sm font-extrabold text-navy-900"><span>حقوق الملكية</span><span className="num">{money(bs.totalEquity)}</span></div>
                <ul className="divide-y divide-line text-sm">
                  {bs.equity.map((l) => <li key={l.code} className="flex items-center justify-between px-4 py-2"><span><span className="font-mono text-xs text-muted">{l.code}</span> {l.name}</span><span className="num font-semibold">{money(l.amount)}</span></li>)}
                  <li className="flex items-center justify-between bg-slate-50 px-4 py-2 font-bold"><span>صافي ربح / خسارة الفترة الحالية</span><span className="num">{money(bs.currentPeriodNetProfit)}</span></li>
                </ul>
                <div className="flex items-center justify-between border-t-2 border-navy-200 bg-navy-50 px-4 py-2.5 text-sm font-extrabold text-navy-900"><span>إجمالي الالتزامات وحقوق الملكية</span><span className="num">{money(bs.totalLiabilitiesAndEquity)}</span></div>
              </div>
            </div>
          </div>
        </Panel>
      )}

      {tab === "gl" && (
        <Panel title={selectedAcc ? `دفتر الأستاذ: ${selectedAcc.code} — ${selectedAcc.name}` : "دفتر الأستاذ العام"} actions={<span className="text-xs font-bold text-muted">الرصيد الختامي: <b className="num text-navy-900">{money(gl.closingBalance)}</b></span>}>
          <div className="divide-y divide-line md:hidden">
            <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2 text-xs font-bold">
              <span>الرصيد الافتتاحي</span>
              <span className="num">{fmtNum(gl.openingBalance, baseDec)}</span>
            </div>
            {glRows.map((r, i) => (
              <div key={`${r.entryId}-${i}`} onClick={() => openModal({ kind: "entry", id: r.entryId })} className="space-y-1 p-3.5 text-xs active:bg-blue-soft/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-blue-mid" dir="ltr">{r.no}</span>
                  <Badge tone="navy">{TYPE_LABEL[r.type]}</Badge>
                </div>
                <div className="font-semibold text-navy-900">{r.desc}</div>
                <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                  <span>{fmtDate(r.date)}</span>
                  <span>مدين: <b className="num text-ok">{r.baseDr ? fmtNum(r.baseDr, baseDec) : "—"}</b> • دائن: <b className="num text-bad">{r.baseCr ? fmtNum(r.baseCr, baseDec) : "—"}</b></span>
                </div>
                <div className="text-end text-[11px] font-extrabold text-navy-900">الرصيد: <span className="num">{fmtNum(r.runningBalance, baseDec)}</span></div>
              </div>
            ))}
            {glRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد حركات مطابقة.</div>}
          </div>
          <div className="scroll-thin hidden overflow-x-auto md:block print:block">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                <tr>
                  <th className="px-3 py-2 text-start">التاريخ</th>
                  <th className="px-3 py-2 text-start">رقم القيد</th>
                  <th className="px-3 py-2 text-start">النوع</th>
                  <th className="px-3 py-2 text-start">البيان</th>
                  <th className="px-3 py-2 text-end">مدين ({baseSym})</th>
                  <th className="px-3 py-2 text-end">دائن ({baseSym})</th>
                  <th className="px-3 py-2 text-end">الرصيد الجاري</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-line bg-slate-50 font-semibold">
                  <td colSpan={6} className="px-3 py-2">الرصيد الافتتاحي قبل {fmtDate(from)}</td>
                  <td className="num px-3 py-2 text-end font-bold">{fmtNum(gl.openingBalance, baseDec)}</td>
                </tr>
                {glRows.map((r, i) => (
                  <tr key={`${r.entryId}-${i}`} onClick={() => openModal({ kind: "entry", id: r.entryId })} className="cursor-pointer border-t border-line hover:bg-blue-soft/40">
                    <td className="num whitespace-nowrap px-3 py-2 text-xs">{fmtDate(r.date)}</td>
                    <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{r.no}</td>
                    <td className="px-3 py-2"><Badge tone="navy">{TYPE_LABEL[r.type]}</Badge></td>
                    <td className="px-3 py-2">{r.desc}</td>
                    <td className="num px-3 py-2 text-end">{r.baseDr ? fmtNum(r.baseDr, baseDec) : "—"}</td>
                    <td className="num px-3 py-2 text-end">{r.baseCr ? fmtNum(r.baseCr, baseDec) : "—"}</td>
                    <td className="num px-3 py-2 text-end font-bold">{fmtNum(r.runningBalance, baseDec)}</td>
                  </tr>
                ))}
                {glRows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد حركات مطابقة على هذا الحساب خلال الفترة المحددة.</td></tr>}
              </tbody>
              <tfoot className="border-t-2 border-navy-200 bg-navy-50 font-extrabold">
                <tr>
                  <td colSpan={4} className="px-3 py-2">إجمالي حركة الفترة</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(gl.totalDr, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(gl.totalCr, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(gl.closingBalance, baseDec)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>
      )}

      {tab === "aging" && (
        <Panel title={`أعمار ديون ${agingKind === "customer" ? "العملاء" : "الموردين"} حتى ${fmtDate(to)}`}>
          <div className="divide-y divide-line md:hidden">
            {agingRows.map((r) => (
              <div key={r.partyId} className="space-y-1.5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-navy-900">{r.name}</span>
                  <span className="num font-extrabold text-navy-900">{fmtNum(r.total, baseDec)}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] text-muted">
                  <span>0–30: <b className="num text-ink">{fmtNum(r.b0_30, baseDec)}</b></span>
                  <span>31–60: <b className="num text-ink">{fmtNum(r.b31_60, baseDec)}</b></span>
                  <span>61–90: <b className="num text-warn">{fmtNum(r.b61_90, baseDec)}</b></span>
                  <span>+90: <b className="num text-bad">{fmtNum(r.b90plus, baseDec)}</b></span>
                </div>
                {r.advance > 0 && <div className="text-[11px] text-muted">دفعات مقدمة: <b className="num">{fmtNum(r.advance, baseDec)}</b></div>}
              </div>
            ))}
            {agingRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد أرصدة مطابقة.</div>}
          </div>
          <div className="scroll-thin hidden overflow-x-auto md:block print:block">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                <tr>
                  <th className="px-3 py-2 text-start">الطرف</th>
                  <th className="px-3 py-2 text-end">0–30 يوماً</th>
                  <th className="px-3 py-2 text-end">31–60 يوماً</th>
                  <th className="px-3 py-2 text-end">61–90 يوماً</th>
                  <th className="px-3 py-2 text-end">+90 يوماً</th>
                  <th className="px-3 py-2 text-end">الإجمالي المفتوح</th>
                  <th className="px-3 py-2 text-end">دفعات مقدمة / فائض</th>
                </tr>
              </thead>
              <tbody>
                {agingRows.map((r) => (
                  <tr key={r.partyId} className="border-t border-line hover:bg-surface-2">
                    <td className="px-3 py-2 font-bold text-navy-900">{r.name}</td>
                    <td className="num px-3 py-2 text-end">{fmtNum(r.b0_30, baseDec)}</td>
                    <td className="num px-3 py-2 text-end">{fmtNum(r.b31_60, baseDec)}</td>
                    <td className="num px-3 py-2 text-end text-warn">{fmtNum(r.b61_90, baseDec)}</td>
                    <td className="num px-3 py-2 text-end font-bold text-bad">{fmtNum(r.b90plus, baseDec)}</td>
                    <td className="num px-3 py-2 text-end font-extrabold">{fmtNum(r.total, baseDec)}</td>
                    <td className="num px-3 py-2 text-end text-muted">{r.advance ? fmtNum(r.advance, baseDec) : "—"}</td>
                  </tr>
                ))}
                {agingRows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد أرصدة مفتوحة مطابقة حتى تاريخ {fmtDate(to)}.</td></tr>}
              </tbody>
              <tfoot className="border-t-2 border-navy-200 bg-navy-50 font-extrabold">
                <tr>
                  <td className="px-3 py-2">الإجمالي ({baseSym})</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(aging.totals.b0_30, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(aging.totals.b31_60, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(aging.totals.b61_90, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(aging.totals.b90plus, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(aging.totals.total, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(aging.totals.advance, baseDec)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>
      )}

      {tab === "inv" && (
        <Panel title="تقييم المخزون ومطابقته مع الأستاذ العام (1131)" actions={Math.abs(invVal.variance) < 0.05 ? <Badge tone="green">مطابق للأستاذ</Badge> : <Badge tone="amber">فرق: {money(invVal.variance)}</Badge>} bodyClass="space-y-3 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-navy-50 p-3"><div className="text-xs text-muted">إجمالي تقييم الأصناف (حسب التكلفة)</div><div className="num mt-1 text-lg font-extrabold text-navy-900">{money(invVal.totalValue)}</div></div>
            <div className="rounded-lg border border-line bg-slate-50 p-3"><div className="text-xs text-muted">رصيد حساب المخزون بالأستاذ (1131)</div><div className="num mt-1 text-lg font-extrabold text-navy-900">{money(invVal.glInventoryBalance)}</div></div>
            <div className="rounded-lg border border-line bg-slate-50 p-3"><div className="text-xs text-muted">الفرق للمطابقة</div><div className={`num mt-1 text-lg font-extrabold ${Math.abs(invVal.variance) < 0.05 ? "text-ok" : "text-warn"}`}>{money(invVal.variance)}</div></div>
          </div>
          <div className="divide-y divide-line rounded-lg border border-line md:hidden">
            {invRows.map((r) => (
              <div key={r.code} className="space-y-1 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-navy-900">{r.name}</span>
                  <span className="font-mono text-[11px] text-muted">{r.code}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                  <span>الكمية: <b className="num text-ink">{fmtNum(r.qty, 2)} {r.unit}</b></span>
                  <span>التكلفة: <b className="num text-ink">{fmtNum(r.unitCost, baseDec)}</b></span>
                  <span>القيمة: <b className="num text-navy-900">{fmtNum(r.value, baseDec)}</b></span>
                </div>
              </div>
            ))}
            {invRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد أصناف مطابقة.</div>}
          </div>
          <div className="scroll-thin hidden overflow-x-auto rounded-lg border border-line md:block print:block">
            <table className="w-full min-w-[680px] text-[13px]">
              <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                <tr><th className="px-3 py-2 text-start">الكود</th><th className="px-3 py-2 text-start">الصنف</th><th className="px-3 py-2 text-end">الكمية المتاحة</th><th className="px-3 py-2 text-end">تكلفة الوحدة</th><th className="px-3 py-2 text-end">القيمة ({baseSym})</th></tr>
              </thead>
              <tbody>
                {invRows.map((r) => (
                  <tr key={r.code} className="border-t border-line">
                    <td className="px-3 py-2 font-mono text-xs">{r.code}</td>
                    <td className="px-3 py-2 font-semibold">{r.name} <span className="text-xs text-muted">({r.unit})</span></td>
                    <td className="num px-3 py-2 text-end">{fmtNum(r.qty, 2)}</td>
                    <td className="num px-3 py-2 text-end">{fmtNum(r.unitCost, baseDec)}</td>
                    <td className="num px-3 py-2 text-end font-bold">{fmtNum(r.value, baseDec)}</td>
                  </tr>
                ))}
                {invRows.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted">لا توجد أصناف مطابقة.</td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "vat" && (
        <Panel
          title="تقرير وإقرار ضريبة القيمة المضافة (حساب 2103)"
          actions={<Badge tone={vat.closingVatBalance > 0 ? "amber" : "green"}>{vat.closingVatBalance > 0 ? "رصيد مستحق للتوريد" : "لا يوجد التزام مستحق"}</Badge>}
          bodyClass="space-y-4 p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-line bg-navy-50 p-3">
              <div className="text-xs text-muted">صافي المبيعات للفترة (4101−4102)</div>
              <div className="num mt-1 text-lg font-extrabold text-navy-900">{money(vat.netSales)}</div>
              <div className="text-[11px] text-muted">النسبة الافتراضية: {fmtNum(vat.defaultRate, 2)}%</div>
            </div>
            <div className="rounded-lg border border-line bg-slate-50 p-3">
              <div className="text-xs text-muted">ضريبة المخرجات المحصّلة (دائن 2103)</div>
              <div className="num mt-1 text-lg font-extrabold text-navy-900">{money(vat.outputVat)}</div>
              <div className="text-[11px] text-muted">النسبة الفعلية: {fmtNum(vat.impliedRatePct, 2)}%</div>
            </div>
            <div className="rounded-lg border border-line bg-slate-50 p-3">
              <div className="text-xs text-muted">التسويات والمرتجعات والتوريد (مدين 2103)</div>
              <div className="num mt-1 text-lg font-extrabold text-ok">{money(vat.inputOrAdjustment)}</div>
            </div>
            <div className={`rounded-lg border p-3 ${vat.closingVatBalance > 0 ? "border-warn-border bg-warn-soft" : "border-ok-border bg-ok-soft"}`}>
              <div className="text-xs text-muted">صافي الضريبة المستحقة (الختامي)</div>
              <div className={`num mt-1 text-lg font-extrabold ${vat.closingVatBalance > 0 ? "text-warn" : "text-ok"}`}>{money(vat.closingVatBalance)}</div>
              <div className="text-[11px] text-muted">صافي الفترة: {money(vat.netVatPayable)}</div>
            </div>
          </div>

          <div className="divide-y divide-line rounded-lg border border-line md:hidden">
            {vatRows.map((m, idx) => (
              <div key={`${m.entryId}-${idx}`} onClick={() => openModal({ kind: "entry", id: m.entryId })} className="space-y-1 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-blue-mid" dir="ltr">{m.no}</span>
                  <Badge tone="navy">{TYPE_LABEL[m.type]}</Badge>
                </div>
                <div className="font-semibold text-navy-900">{m.desc}</div>
                <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                  <span>{fmtDate(m.date)}</span>
                  <span>مخرجات: <b className="num text-ink">{m.outputVat ? fmtNum(m.outputVat, baseDec) : "—"}</b> • تسوية: <b className="num text-ink">{m.inputOrAdjustment ? fmtNum(m.inputOrAdjustment, baseDec) : "—"}</b></span>
                </div>
                <div className="text-end text-[11px] font-extrabold text-navy-900">الرصيد: <span className="num">{fmtNum(m.runningBalance, baseDec)}</span></div>
              </div>
            ))}
            {vatRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد حركات ضريبية مطابقة.</div>}
          </div>
          <div className="scroll-thin hidden overflow-x-auto rounded-lg border border-line md:block print:block">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                <tr>
                  <th className="px-3 py-2 text-start">التاريخ</th>
                  <th className="px-3 py-2 text-start">رقم القيد</th>
                  <th className="px-3 py-2 text-start">النوع</th>
                  <th className="px-3 py-2 text-start">البيان</th>
                  <th className="px-3 py-2 text-end">مخرجات / دائن ({baseSym})</th>
                  <th className="px-3 py-2 text-end">تسوية / مدين ({baseSym})</th>
                  <th className="px-3 py-2 text-end">الرصيد المستحق</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-line bg-slate-50 font-semibold">
                  <td colSpan={6} className="px-3 py-2">الرصيد الافتتاحي قبل {fmtDate(from)}</td>
                  <td className="num px-3 py-2 text-end font-bold">{fmtNum(vat.openingVatBalance, baseDec)}</td>
                </tr>
                {vatRows.map((m, idx) => (
                  <tr key={`${m.entryId}-${idx}`} onClick={() => openModal({ kind: "entry", id: m.entryId })} className="cursor-pointer border-t border-line hover:bg-blue-soft/40">
                    <td className="num whitespace-nowrap px-3 py-2 text-xs">{fmtDate(m.date)}</td>
                    <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{m.no}</td>
                    <td className="px-3 py-2"><Badge tone="navy">{TYPE_LABEL[m.type]}</Badge></td>
                    <td className="px-3 py-2">{m.desc}</td>
                    <td className="num px-3 py-2 text-end">{m.outputVat ? fmtNum(m.outputVat, baseDec) : "—"}</td>
                    <td className="num px-3 py-2 text-end">{m.inputOrAdjustment ? fmtNum(m.inputOrAdjustment, baseDec) : "—"}</td>
                    <td className="num px-3 py-2 text-end font-bold">{fmtNum(m.runningBalance, baseDec)}</td>
                  </tr>
                ))}
                {vatRows.length === 0 && (
                  <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد حركات ضريبية مطابقة على حساب 2103 خلال الفترة المحددة.</td></tr>
                )}
              </tbody>
              <tfoot className="border-t-2 border-navy-200 bg-navy-50 font-extrabold">
                <tr>
                  <td colSpan={4} className="px-3 py-2">الإجمالي للفترة ({baseSym})</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(vat.outputVat, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(vat.inputOrAdjustment, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(vat.closingVatBalance, baseDec)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {vatBreakdown.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-extrabold text-navy-900">ملخص الشرائح الضريبية (Multi-Rate Breakdown)</h3>
              <div className="scroll-thin overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[520px] text-[13px]">
                  <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                    <tr>
                      <th className="px-3 py-2 text-start">الشريحة الضريبية</th>
                      <th className="px-3 py-2 text-center">عدد الحركات</th>
                      <th className="px-3 py-2 text-end">مخرجات ({baseSym})</th>
                      <th className="px-3 py-2 text-end">تسويات ({baseSym})</th>
                      <th className="px-3 py-2 text-end">الصافي ({baseSym})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vatBreakdown.map((b) => (
                      <tr key={b.rateLabel} className="border-t border-line">
                        <td className="px-3 py-2 font-bold text-navy-900">{b.rateLabel}</td>
                        <td className="num px-3 py-2 text-center">{b.count}</td>
                        <td className="num px-3 py-2 text-end">{fmtNum(b.outputVat, baseDec)}</td>
                        <td className="num px-3 py-2 text-end">{fmtNum(b.adjustments, baseDec)}</td>
                        <td className="num px-3 py-2 text-end font-bold">{fmtNum(b.netVat, baseDec)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tlvSample && (
            <div className="rounded-lg border border-accent/30 bg-blue-soft/60 p-3 text-xs">
              <div className="font-bold text-navy-900">حمولة QR الضريبية (TLV Base64 متوافقة مع ZATCA) — الرقم الضريبي: <span className="font-mono" dir="ltr">{company.taxNumber}</span></div>
              <code className="mt-1 block break-all rounded bg-white p-2 font-mono text-[11px] text-ink" dir="ltr">{tlvSample}</code>
            </div>
          )}

          <p className="text-[11px] text-muted">ملاحظة: يعتمد هذا التقرير على القيود المرحّلة في حساب «ضريبة القيمة المضافة المستحقة (2103)». الإرسال المباشر لبوابات الفوترة الإلكترونية الحكومية يتطلب اعتماداً خارجياً وشهادات API رسمية.</p>
        </Panel>
      )}

      <Panel className="no-print" title="إقفال الفترة المالية" icon={company.closedThrough ? <LockKeyhole size={16} className="text-warn" /> : <Unlock size={16} className="text-muted" />} bodyClass="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="إغلاق الترحيل حتى تاريخ (شامل)" hint={company.closedThrough ? `الفترة مغلقة حالياً حتى ${fmtDate(company.closedThrough)}` : "لا يوجد إقفال مفعّل حالياً"} className="min-w-60">
            <input type="date" value={lockDate} onChange={(e) => setLockDate(e.target.value)} className={inputCls} />
          </Field>
          <Btn variant="primary" onClick={applyPeriodLock}><LockKeyhole size={15} /> {lockDate ? "تطبيق الإقفال" : "إزالة الإقفال"}</Btn>
          {company.closedThrough && (
            <Btn variant="secondary" onClick={() => { setLockDate(""); updateClosedThrough(undefined); toast("info", "تم فتح الفترات المالية", "أصبح الترحيل مسموحاً لجميع التواريخ."); }}>
              <Unlock size={15} /> فتح الفترات
            </Btn>
          )}
        </div>
      </Panel>
    </div>
  );
}
