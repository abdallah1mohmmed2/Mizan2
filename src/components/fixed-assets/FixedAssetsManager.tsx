"use client";

import { useMemo, useState } from "react";
import { Banknote, Calculator, Download, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import {
  assetAccumulatedDepreciation, assetNetBookValue, buildDepreciationPlan, buildDisposalPlan, calculateMonthlyDepreciation,
} from "@/lib/operations-erp";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtDate, fmtNum, localISODate } from "@/lib/format";
import type { FixedAsset } from "@/lib/demo-data";

export function FixedAssetsManager() {
  const { fixedAssets, accounts, costCenters, entries, company, money, addFixedAsset, postMonthlyDepreciation, disposeFixedAsset, openModal, toast } = useApp();
  const assetAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && a.type === "asset" && a.code.startsWith("12") && a.nature !== "cr"),
    [accounts],
  );
  const cashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === company.baseCurrency),
    [accounts, company.baseCurrency],
  );
  const activeCostCenters = useMemo(() => costCenters.filter((c) => c.active), [costCenters]);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("أثاث ومعدات");
  const [assetAccount, setAssetAccount] = useState("1201");
  const [purchaseDate, setPurchaseDate] = useState(localISODate);
  const [cost, setCost] = useState("");
  const [salvageValue, setSalvageValue] = useState("0");
  const [usefulLifeMonths, setUsefulLifeMonths] = useState("60");
  const [accumulatedOpening, setAccumulatedOpening] = useState("0");
  const [location, setLocation] = useState("");
  const [costCenter, setCostCenter] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const [period, setPeriod] = useState(() => localISODate().slice(0, 7));
  const [deprDate, setDeprDate] = useState(localISODate);

  const [disposing, setDisposing] = useState<FixedAsset | null>(null);
  const [disposalDate, setDisposalDate] = useState(localISODate);
  const [proceeds, setProceeds] = useState("0");
  const [cashAcc, setCashAcc] = useState(() => cashAccounts[0]?.code ?? "1101");

  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const baseDec = CURRENCIES[company.baseCurrency].dec;

  const plan = useMemo(() => buildDepreciationPlan(fixedAssets, entries, period), [fixedAssets, entries, period]);
  const activeAssets = fixedAssets.filter((a) => a.status === "active");
  const totalCost = activeAssets.reduce((s, a) => s + a.cost, 0);
  const totalAccum = activeAssets.reduce((s, a) => s + assetAccumulatedDepreciation(a, entries), 0);
  const totalNbv = activeAssets.reduce((s, a) => s + assetNetBookValue(a, entries), 0);

  const disposalPreview = useMemo(
    () => (disposing ? buildDisposalPlan(disposing, entries, Number(proceeds) || 0, cashAcc) : null),
    [disposing, entries, proceeds, cashAcc],
  );

  const submitAdd = () => {
    const res = addFixedAsset({
      code,
      name,
      category,
      assetAccount: assetAccount || assetAccounts[0]?.code || "1201",
      purchaseDate,
      cost: Number(cost),
      salvageValue: Number(salvageValue) || 0,
      usefulLifeMonths: Number(usefulLifeMonths),
      method: "straightLine",
      accumulatedOpening: Number(accumulatedOpening) || 0,
      location,
      costCenter: costCenter || undefined,
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة الأصل."]); return; }
    setErrors([]);
    setCode("");
    setName("");
    setCost("");
    setSalvageValue("0");
    setAccumulatedOpening("0");
    setLocation("");
    setCostCenter("");
    toast("success", "تم تسجيل الأصل الثابت", "سيتم حساب إهلاكه الشهري بالقسط الثابت تلقائياً عند تشغيل قيد الإهلاك.");
  };

  const runDepreciation = () => {
    const res = postMonthlyDepreciation(period, deprDate);
    if (!res.ok) { toast("error", "تعذر ترحيل الإهلاك", res.error); return; }
    toast("success", "تم ترحيل قيد الإهلاك الشهري", `رقم القيد ${res.entryNo} – الإجمالي ${money(res.total ?? 0)}`);
  };

  const confirmDispose = () => {
    if (!disposing) return;
    const p = Number(proceeds) || 0;
    const res = disposeFixedAsset(disposing.id, disposalDate, p, p > 0 ? cashAcc : undefined);
    if (!res.ok) { toast("error", "تعذر استبعاد الأصل", res.error); return; }
    const gl = res.gainLoss ?? 0;
    toast(
      "success",
      "تم استبعاد الأصل وترحيل القيد",
      `القيد ${res.entryNo} – ${gl >= 0 ? `ربح ${money(gl)}` : `خسارة ${money(-gl)}`}`,
    );
    setDisposing(null);
  };

  const exportCsv = () => {
    downloadCsv(
      `fixed-assets-${localISODate()}.csv`,
      ["الرمز", "الأصل", "الفئة", "الحساب", "تاريخ الشراء", `التكلفة (${baseSym})`, `الخردة (${baseSym})`, "العمر (شهر)", `مجمع الإهلاك (${baseSym})`, `صافي القيمة الدفترية (${baseSym})`, "الحالة"],
      fixedAssets.map((a) => [
        a.code, a.name, a.category, a.assetAccount, a.purchaseDate,
        fmtNum(a.cost, baseDec), fmtNum(a.salvageValue, baseDec), String(a.usefulLifeMonths),
        fmtNum(assetAccumulatedDepreciation(a, entries), baseDec),
        fmtNum(assetNetBookValue(a, entries), baseDec),
        a.status === "active" ? "نشط" : "مستبعد",
      ]),
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">الموارد والأصول / <span className="font-bold text-navy-800">الأصول الثابتة والإهلاك</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الأصول الثابتة والإهلاك</h1>
          <p className="text-xs text-muted">إدارة سجل الأصول الثابتة وحساب الإهلاك الشهري بالقسط الثابت وترحيل قيود الإهلاك والاستبعاد إلى الحسابات (5206 / 1209).</p>
        </div>
        <Btn onClick={exportCsv} disabled={fixedAssets.length === 0}><Download size={15} /> تصدير CSV</Btn>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">الأصول النشطة</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{activeAssets.length}</div>
          <div className="mt-1 text-[11px] text-muted">المستبعدة: {fixedAssets.length - activeAssets.length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">إجمالي التكلفة التاريخية</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{money(totalCost)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">مجمع الإهلاك</div>
          <div className="num mt-1 text-2xl font-extrabold text-warn">{money(totalAccum)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">صافي القيمة الدفترية (NBV)</div>
          <div className="num mt-1 text-2xl font-extrabold text-ok">{money(totalNbv)}</div>
        </div>
      </div>

      <Panel title="تسجيل أصل ثابت جديد" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="رمز الأصل"><input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} num`} placeholder="FA-001" /></Field>
          <Field label="اسم الأصل"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="مثال: سيارة توصيل تويوتا" /></Field>
          <Field label="الفئة"><input value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} /></Field>
          <Field label="حساب الأصل">
            <select value={assetAccount} onChange={(e) => setAssetAccount(e.target.value)} className={inputCls}>
              {assetAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
            </select>
          </Field>
          <Field label="تاريخ الشراء"><input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={inputCls} /></Field>
          <Field label={`التكلفة (${baseSym})`}><input type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
          <Field label={`قيمة الخردة (${baseSym})`}><input type="number" min="0" step="any" value={salvageValue} onChange={(e) => setSalvageValue(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="العمر الإنتاجي (بالأشهر)"><input type="number" min="1" step="1" value={usefulLifeMonths} onChange={(e) => setUsefulLifeMonths(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label={`مجمع إهلاك افتتاحي (${baseSym})`}><input type="number" min="0" step="any" value={accumulatedOpening} onChange={(e) => setAccumulatedOpening(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="مركز التكلفة (اختياري)">
            <select value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className={inputCls}>
              <option value="">بدون</option>
              {activeCostCenters.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="الموقع / العهدة (اختياري)" className="min-w-[240px] flex-1">
            <input value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls} placeholder="مثال: المقر الرئيسي – الطابق الثاني" />
          </Field>
          <Btn variant="primary" onClick={submitAdd}><Plus size={15} /> إضافة الأصل للسجل</Btn>
        </div>
        <p className="text-[11px] text-muted">ملاحظة: تسجيل الأصل يضيفه لجدول الأصول الثابتة فقط؛ لإثبات شرائه محاسبياً سجّل فاتورة/قيد الشراء على الحساب المقابل (1201/1202) حتى لا يتكرر الأثر المالي.</p>
      </Panel>

      <Panel title="تشغيل قيد الإهلاك الشهري (القسط الثابت)" icon={<Calculator size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="شهر الإهلاك"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="تاريخ القيد"><input type="date" value={deprDate} onChange={(e) => setDeprDate(e.target.value)} className={inputCls} /></Field>
          <div className="rounded-md border border-line bg-navy-50/60 px-4 py-2 text-sm">
            <span className="text-muted">المستحق لهذا الشهر ({plan.items.length} أصل): </span>
            <b className="num text-navy-900">{money(plan.total)}</b>
          </div>
          <Btn variant="primary" disabled={plan.total <= 0} onClick={runDepreciation}>ترحيل قيد الإهلاك (مدين 5206 / دائن 1209)</Btn>
        </div>
        {plan.items.length > 0 && (
          <div className="rounded-lg border border-line bg-slate-50/60 p-3 text-xs">
            <div className="mb-1.5 font-bold text-navy-900">تفاصيل الإهلاك المقترح لشهر {period}:</div>
            <div className="flex flex-wrap gap-2">
              {plan.items.map((it) => (
                <Badge key={it.assetId} tone="navy">{it.code} – {it.name}: {money(it.amount)}</Badge>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <Panel title="سجل الأصول الثابتة" icon={<Banknote size={16} className="text-blue-mid" />}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[920px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5 text-start">الرمز</th>
                <th className="px-3 py-2.5 text-start">الأصل / الموقع</th>
                <th className="px-3 py-2.5 text-start">الحساب</th>
                <th className="px-3 py-2.5 text-start">تاريخ الشراء</th>
                <th className="px-3 py-2.5 text-end">التكلفة</th>
                <th className="px-3 py-2.5 text-end">مجمع الإهلاك</th>
                <th className="px-3 py-2.5 text-end">صافي القيمة الدفترية</th>
                <th className="px-3 py-2.5 text-end">إهلاك {period}</th>
                <th className="px-3 py-2.5 text-center">الحالة / إجراء</th>
              </tr>
            </thead>
            <tbody>
              {fixedAssets.map((a) => {
                const accum = assetAccumulatedDepreciation(a, entries);
                const nbv = assetNetBookValue(a, entries);
                const curMonth = calculateMonthlyDepreciation(a, entries, period);
                return (
                  <tr key={a.id} className="border-t border-line hover:bg-blue-soft/30">
                    <td className="num px-3 py-2.5 font-bold text-blue-mid" dir="ltr">{a.code}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-navy-900">{a.name}</div>
                      <div className="text-[11px] text-muted">{a.category}{a.location ? ` · ${a.location}` : ""}</div>
                    </td>
                    <td className="num px-3 py-2.5 text-xs">{a.assetAccount}</td>
                    <td className="num px-3 py-2.5 text-xs">{fmtDate(a.purchaseDate)}</td>
                    <td className="num px-3 py-2.5 text-end">{money(a.cost)}</td>
                    <td className="num px-3 py-2.5 text-end text-warn">{money(accum)}</td>
                    <td className="num px-3 py-2.5 text-end font-bold text-ok">{money(nbv)}</td>
                    <td className="num px-3 py-2.5 text-end">{curMonth > 0 ? money(curMonth) : "—"}</td>
                    <td className="px-3 py-2.5 text-center">
                      {a.status === "active" ? (
                        <div className="flex items-center justify-center gap-1.5">
                          <Badge tone="green">نشط</Badge>
                          <Btn size="sm" variant="ghost" onClick={() => { setDisposing(a); setProceeds("0"); setDisposalDate(localISODate()); }} title="استبعاد الأصل"><Trash2 size={14} className="text-bad" /></Btn>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1">
                          <Badge tone="gray">مستبعد</Badge>
                          {a.disposalEntryId && (
                            <button onClick={() => openModal({ kind: "entry", id: a.disposalEntryId! })} className="text-[11px] font-bold text-blue-mid hover:underline">عرض القيد</button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {fixedAssets.length === 0 && (
                <tr><td colSpan={9} className="p-8 text-center text-muted">لا توجد أصول ثابتة مسجلة بعد. أضف أصلاً بالأعلى لبدء حساب الإهلاك.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {disposing && disposalPreview && (
        <Modal title={`استبعاد الأصل: ${disposing.code} – ${disposing.name}`} onClose={() => setDisposing(null)} size="md"
          footer={<><Btn onClick={() => setDisposing(null)}>إلغاء</Btn><Btn variant="danger" onClick={confirmDispose}>تأكيد الاستبعاد وترحيل القيد</Btn></>}>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="تاريخ الاستبعاد"><input type="date" value={disposalDate} onChange={(e) => setDisposalDate(e.target.value)} className={inputCls} /></Field>
              <Field label={`متحصلات البيع (${baseSym})`}><input type="number" min="0" step="any" value={proceeds} onChange={(e) => setProceeds(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="حساب الاستلام">
                <select value={cashAcc} onChange={(e) => setCashAcc(e.target.value)} disabled={(Number(proceeds) || 0) <= 0} className={inputCls}>
                  {cashAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="rounded-lg border border-line bg-navy-50/50 p-3 text-sm space-y-1">
              <div className="flex justify-between"><span>التكلفة الدفترية:</span><b className="num">{money(disposalPreview.cost)}</b></div>
              <div className="flex justify-between"><span>مجمع الإهلاك المقفل (1209):</span><b className="num">{money(disposalPreview.accumulated)}</b></div>
              <div className="flex justify-between"><span>صافي القيمة الدفترية:</span><b className="num">{money(disposalPreview.nbv)}</b></div>
              <div className="flex justify-between border-t border-line pt-1">
                <span>الأثر الناتج ({disposalPreview.gainLoss >= 0 ? "ربح → 4202" : "خسارة → 5210"}):</span>
                <b className={`num ${disposalPreview.gainLoss >= 0 ? "text-ok" : "text-bad"}`}>{money(Math.abs(disposalPreview.gainLoss))}</b>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
