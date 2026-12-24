"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRightLeft, Coins, Download, Printer, RefreshCw } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Panel } from "@/components/ui/ui";
import { buildFxRevaluation, downloadCsv } from "@/lib/reports";
import { CURRENCIES, CUR_CODES, fmtMoney, fmtNum, localISODate, round2 } from "@/lib/format";

export function CurrenciesManager() {
  const { company, rates, setRate, displayCur, setDisplayCur, entries, accounts, submitEntry, toast } = useApp();
  const [date, setDate] = useState(localISODate);
  const revalRows = useMemo(
    () => buildFxRevaluation(entries, accounts, rates, company.baseCurrency),
    [entries, accounts, rates, company.baseCurrency],
  );
  const totalDiff = round2(revalRows.reduce((s, r) => s + r.difference, 0));
  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const baseDec = CURRENCIES[company.baseCurrency].dec;

  const postRevaluation = () => {
    const actionable = revalRows.filter((r) => Math.abs(r.difference) >= 0.01);
    if (!actionable.length) { toast("info", "لا توجد فروق عملة للترحيل", "الأرصدة الدفترية مطابقة للأسعار الحالية."); return; }
    const lines = actionable.flatMap((r) => {
      const abs = round2(Math.abs(r.difference));
      if (r.difference > 0) {
        return [
          { acc: r.accountCode, dr: abs, cr: 0 },
          { acc: "4201", dr: 0, cr: abs },
        ];
      }
      return [
        { acc: "5209", dr: abs, cr: 0 },
        { acc: r.accountCode, dr: 0, cr: abs },
      ];
    });
    const res = submitEntry({
      date,
      desc: `إعادة تقييم أرصدة العملات الأجنبية مقابل ${CURRENCIES[company.baseCurrency].name}`,
      type: "fx",
      cur: company.baseCurrency,
      rate: 1,
      auto: false,
      lines,
    }, "post");
    if (!res.ok) { toast("error", "تعذر ترحيل فروق العملة", res.errors[0]); return; }
    toast("success", "تم ترحيل قيد فروق العملة", `رقم القيد ${res.entry?.no}`);
  };

  const exportRevalCsv = () => {
    downloadCsv(
      `fx-revaluation-${localISODate()}`,
      ["الحساب", "الاسم", "العملة", "الرصيد الأصلي", `الدفتري (${baseSym})`, "السعر الحالي", `المعاد تقييمه (${baseSym})`, "فرق العملة"],
      revalRows.map((r) => [r.accountCode, r.accountName, r.currency, r.originalBalance, r.bookBaseBalance, r.currentRate, r.revaluedBaseBalance, r.difference]),
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — تقرير إعادة تقييم العملات الأجنبية</div>
        <div className="text-xs">الصافي: {fmtMoney(totalDiff, company.baseCurrency)}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">العملات وأسعار الصرف</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">العملات وأسعار الصرف</h1>
          <p className="text-xs text-muted">إدارة أسعار الصرف الحالية وإعادة تقييم أرصدة الحسابات الأجنبية دون تعديل الأسعار التاريخية.</p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn size="sm" onClick={exportRevalCsv} disabled={revalRows.length === 0}><Download size={14} /> تصدير</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
          <Link href="/company" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-xs font-bold text-navy-800 hover:bg-surface-2">
            <ArrowRightLeft size={14} /> ترحيل العملة الأساسية
          </Link>
        </div>
      </header>

      <Panel title="أسعار الصرف المعتمدة" icon={<Coins size={17} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {CUR_CODES.map((code) => {
            const isBase = code === company.baseCurrency;
            return (
              <div key={code} className={`rounded-xl border p-4 ${isBase ? "border-accent bg-navy-50/50" : "border-line bg-white"}`}>
                <div className="flex items-center justify-between">
                  <div className="font-extrabold text-navy-900">{CURRENCIES[code].name}</div>
                  {isBase ? <Badge tone="navy">الأساسية</Badge> : <Badge tone="blue">{code}</Badge>}
                </div>
                <label className="mt-3 block text-xs font-semibold text-muted">
                  1 {code} مقابل {baseSym}
                  <input type="number" min="0.0000001" step="any" disabled={isBase}
                    value={isBase ? 1 : rates[code]}
                    onChange={(e) => setRate(code, Number(e.target.value) || 0)}
                    className="num mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm font-bold text-navy-900 disabled:bg-slate-100" />
                </label>
                <button onClick={() => setDisplayCur(code)}
                  className={`mt-3 w-full rounded-md border py-1.5 text-xs font-bold ${displayCur === code ? "border-accent bg-accent text-accent-ink" : "border-line text-navy-800 hover:bg-surface-2"}`}>
                  {displayCur === code ? "عملة العرض الحالية" : "اعتماد كعملة عرض"}
                </button>
              </div>
            );
          })}
        </div>
        <p className="rounded-md bg-blue-soft p-3 text-xs leading-relaxed text-blue-mid">
          تعديل أسعار الصرف هنا يؤثر على المعاملات الجديدة وعملة العرض فقط؛ القيود التاريخية تحتفظ بسعر الصرف المحفوظ لحظة تسجيلها ولا تتغير أبداً.
        </p>
      </Panel>

      <Panel title="إعادة تقييم فروق العملة (غير المحققة)" icon={<RefreshCw size={16} className="text-blue-mid" />}
        actions={<span className={`num text-xs font-bold ${totalDiff >= 0 ? "text-ok" : "text-bad"}`}>الصافي: {fmtMoney(totalDiff, company.baseCurrency)}</span>}
        bodyClass="p-4 space-y-3">
        <div className="divide-y divide-line rounded-lg border border-line md:hidden">
          {revalRows.map((r) => (
            <div key={r.accountCode} className="space-y-1 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-navy-900">{r.accountName}</span>
                <span className="font-mono text-[11px] text-muted">{r.accountCode}</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-muted">
                <span>الأصلي: <b className="num text-ink">{fmtMoney(r.originalBalance, r.currency)}</b></span>
                <span>الدفتري: <b className="num text-ink">{fmtNum(r.bookBaseBalance, baseDec)}</b></span>
                <span>المعاد تقييمه: <b className="num text-ink">{fmtNum(r.revaluedBaseBalance, baseDec)}</b></span>
                <span>الفرق: <b className={`num ${r.difference >= 0 ? "text-ok" : "text-bad"}`}>{fmtNum(r.difference, baseDec)}</b></span>
              </div>
            </div>
          ))}
          {revalRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد أرصدة نقدية أو بنكية بعملات أجنبية حالياً.</div>}
        </div>
        <div className="scroll-thin hidden overflow-x-auto rounded-lg border border-line md:block print:block">
          <table className="w-full min-w-[680px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr><th className="px-3 py-2 text-start">الحساب</th><th className="px-3 py-2 text-end">الرصيد الأصلي</th><th className="px-3 py-2 text-end">الدفتري ({baseSym})</th><th className="px-3 py-2 text-end">السعر الحالي</th><th className="px-3 py-2 text-end">المعاد تقييمه ({baseSym})</th><th className="px-3 py-2 text-end">فرق العملة</th></tr>
            </thead>
            <tbody>
              {revalRows.map((r) => (
                <tr key={r.accountCode} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold"><span className="font-mono text-xs text-muted">{r.accountCode}</span> {r.accountName}</td>
                  <td className="num px-3 py-2 text-end">{fmtMoney(r.originalBalance, r.currency)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(r.bookBaseBalance, baseDec)}</td>
                  <td className="num px-3 py-2 text-end">{fmtNum(r.currentRate, 4)}</td>
                  <td className="num px-3 py-2 text-end font-semibold">{fmtNum(r.revaluedBaseBalance, baseDec)}</td>
                  <td className={`num px-3 py-2 text-end font-bold ${r.difference >= 0 ? "text-ok" : "text-bad"}`}>{fmtNum(r.difference, baseDec)}</td>
                </tr>
              ))}
              {revalRows.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted">لا توجد أرصدة نقدية أو بنكية بعملات أجنبية حالياً.</td></tr>}
            </tbody>
          </table>
        </div>
        {revalRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="text-xs font-semibold text-muted">تاريخ قيد التقييم <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="ms-2 h-9 rounded-md border border-line px-2 text-sm text-ink" /></label>
            <Btn variant="primary" onClick={postRevaluation} disabled={revalRows.every((r) => Math.abs(r.difference) < 0.01)}>
              ترحيل قيد فروق العملة (4201 / 5209)
            </Btn>
          </div>
        )}
      </Panel>
    </div>
  );
}
