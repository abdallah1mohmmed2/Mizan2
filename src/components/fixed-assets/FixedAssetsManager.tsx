"use client";

import { useMemo, useState } from "react";
import { Banknote, Calculator, CalendarClock, Download, Pencil, Plus, Printer, RotateCcw, Search, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import {
  assetAccumulatedDepreciation, assetNetBookValue, buildAssetDepreciationSchedule, buildDepreciationPlan, buildDisposalPlan, calculateMonthlyDepreciation,
} from "@/lib/operations-erp";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtDate, fmtNum, localISODate } from "@/lib/format";
import type { FixedAsset } from "@/lib/demo-data";

export function FixedAssetsManager() {
  const { fixedAssets, accounts, costCenters, entries, company, money, addFixedAsset, updateFixedAsset, postMonthlyDepreciation, disposeFixedAsset, reverseEntry, openModal, toast } = useApp();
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
  const [method, setMethod] = useState<"straightLine" | "decliningBalance">("straightLine");
  const [accumulatedOpening, setAccumulatedOpening] = useState("0");
  const [location, setLocation] = useState("");
  const [costCenter, setCostCenter] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const [period, setPeriod] = useState(() => localISODate().slice(0, 7));
  const [deprDate, setDeprDate] = useState(localISODate);

  const [editing, setEditing] = useState<FixedAsset | null>(null);
  const [editPatch, setEditPatch] = useState({ name: "", category: "", location: "", costCenter: "", salvageValue: "0", usefulLifeMonths: "60", method: "straightLine" as "straightLine" | "decliningBalance" });
  const [scheduleAsset, setScheduleAsset] = useState<FixedAsset | null>(null);

  const [disposing, setDisposing] = useState<FixedAsset | null>(null);
  const [disposalDate, setDisposalDate] = useState(localISODate);
  const [proceeds, setProceeds] = useState("0");
  const [cashAcc, setCashAcc] = useState(() => cashAccounts[0]?.code ?? "1101");

  // Filters
  const [assetSearch, setAssetSearch] = useState("");
  const [assetStatus, setAssetStatus] = useState<"all" | "active" | "disposed">("all");
  const [catFilter, setCatFilter] = useState("all");
  const [ccFilter, setCcFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const baseDec = CURRENCIES[company.baseCurrency].dec;

  const categories = useMemo(() => Array.from(new Set(fixedAssets.map((a) => a.category))).filter(Boolean), [fixedAssets]);
  const plan = useMemo(() => buildDepreciationPlan(fixedAssets, entries, period), [fixedAssets, entries, period]);
  const activeAssets = fixedAssets.filter((a) => a.status === "active");
  const totalCost = activeAssets.reduce((s, a) => s + a.cost, 0);
  const totalAccum = activeAssets.reduce((s, a) => s + assetAccumulatedDepreciation(a, entries), 0);
  const totalNbv = activeAssets.reduce((s, a) => s + assetNetBookValue(a, entries), 0);

  const deprEntries = useMemo(
    () => entries.filter((e) => e.type === "depreciation" && e.status === "posted").sort((a, b) => b.date.localeCompare(a.date)),
    [entries],
  );

  const filteredAssets = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    return fixedAssets
      .filter((a) => (assetStatus === "all" ? true : a.status === assetStatus))
      .filter((a) => (catFilter === "all" ? true : a.category === catFilter))
      .filter((a) => (ccFilter === "all" ? true : (a.costCenter ?? "") === ccFilter))
      .filter((a) => (!dateFrom || a.purchaseDate >= dateFrom) && (!dateTo || a.purchaseDate <= dateTo))
      .filter((a) => !q || `${a.code} ${a.name} ${a.category} ${a.location ?? ""}`.toLowerCase().includes(q));
  }, [fixedAssets, assetSearch, assetStatus, catFilter, ccFilter, dateFrom, dateTo]);

  const disposalPreview = useMemo(
    () => (disposing ? buildDisposalPlan(disposing, entries, Number(proceeds) || 0, cashAcc) : null),
    [disposing, entries, proceeds, cashAcc],
  );

  const assetSchedule = useMemo(
    () => (scheduleAsset ? buildAssetDepreciationSchedule(scheduleAsset, entries, 120) : []),
    [scheduleAsset, entries],
  );

  const submitAdd = () => {
    const res = addFixedAsset({
      code, name, category,
      assetAccount: assetAccount || assetAccounts[0]?.code || "1201",
      purchaseDate,
      cost: Number(cost),
      salvageValue: Number(salvageValue) || 0,
      usefulLifeMonths: Number(usefulLifeMonths),
      method,
      accumulatedOpening: Number(accumulatedOpening) || 0,
      location,
      costCenter: costCenter || undefined,
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة الأصل."]); return; }
    setErrors([]);
    setCode(""); setName(""); setCost(""); setSalvageValue("0"); setAccumulatedOpening("0"); setLocation(""); setCostCenter("");
    toast("success", "تم تسجيل الأصل الثابت");
  };

  const openEdit = (a: FixedAsset) => {
    setEditing(a);
    setEditPatch({
      name: a.name, category: a.category, location: a.location ?? "",
      costCenter: a.costCenter ?? "", salvageValue: String(a.salvageValue),
      usefulLifeMonths: String(a.usefulLifeMonths), method: a.method,
    });
  };

  const submitEdit = () => {
    if (!editing) return;
    const res = updateFixedAsset(editing.id, {
      name: editPatch.name, category: editPatch.category, location: editPatch.location,
      costCenter: editPatch.costCenter || undefined,
      salvageValue: Number(editPatch.salvageValue) || 0,
      usefulLifeMonths: Number(editPatch.usefulLifeMonths) || 1,
      method: editPatch.method,
    });
    if (!res.ok) { toast("error", "تعذر التحديث", res.error); return; }
    setEditing(null);
    toast("success", "تم تحديث بيانات الأصل");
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
    toast("success", "تم استبعاد الأصل وترحيل القيد", `القيد ${res.entryNo} – ${gl >= 0 ? `ربح ${money(gl)}` : `خسارة ${money(-gl)}`}`);
    setDisposing(null);
  };

  const exportCsv = () => {
    downloadCsv(
      `fixed-assets-${localISODate()}.csv`,
      ["الرمز", "الأصل", "الفئة", "الحساب", "الطريقة", "تاريخ الشراء", `التكلفة (${baseSym})`, `الخردة (${baseSym})`, "العمر (شهر)", `مجمع الإهلاك (${baseSym})`, `صافي القيمة الدفترية (${baseSym})`, "الحالة"],
      filteredAssets.map((a) => [
        a.code, a.name, a.category, a.assetAccount,
        a.method === "decliningBalance" ? "قسط متناقص" : "قسط ثابت",
        a.purchaseDate,
        fmtNum(a.cost, baseDec), fmtNum(a.salvageValue, baseDec), String(a.usefulLifeMonths),
        fmtNum(assetAccumulatedDepreciation(a, entries), baseDec),
        fmtNum(assetNetBookValue(a, entries), baseDec),
        a.status === "active" ? "نشط" : "مستبعد",
      ]),
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — سجل الأصول الثابتة والإهلاك</div>
        <div className="text-xs">عدد الأصول: {filteredAssets.length} • صافي القيمة الدفترية: {money(totalNbv)}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">الموارد والأصول / <span className="font-bold text-navy-800">الأصول الثابتة والإهلاك</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الأصول الثابتة والإهلاك</h1>
          <p className="text-xs text-muted">إدارة الأصول مع تعديل البيانات، طريقتي الإهلاك (القسط الثابت والمتناقص المضاعف)، جدول الإهلاك المستقبلي، وسجل قيود الإهلاك السابقة مع إمكانية العكس.</p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn onClick={() => window.print()}><Printer size={15} /> طباعة</Btn>
          <Btn onClick={exportCsv} disabled={filteredAssets.length === 0}><Download size={15} /> تصدير CSV</Btn>
        </div>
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

      <Panel className="no-print" title="تسجيل أصل ثابت جديد" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="رمز الأصل"><input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} num`} placeholder="FA-001" /></Field>
          <Field label="اسم الأصل"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="مثال: سيارة توصيل" /></Field>
          <Field label="الفئة"><input value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} /></Field>
          <Field label="حساب الأصل">
            <select value={assetAccount} onChange={(e) => setAssetAccount(e.target.value)} className={inputCls}>
              {assetAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
            </select>
          </Field>
          <Field label="تاريخ الشراء"><input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={inputCls} /></Field>
          <Field label={`التكلفة (${baseSym})`}><input type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
          <Field label={`قيمة الخردة (${baseSym})`}><input type="number" min="0" step="any" value={salvageValue} onChange={(e) => setSalvageValue(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="العمر الإنتاجي (شهر)"><input type="number" min="1" step="1" value={usefulLifeMonths} onChange={(e) => setUsefulLifeMonths(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="طريقة الإهلاك">
            <select value={method} onChange={(e) => setMethod(e.target.value as "straightLine" | "decliningBalance")} className={inputCls}>
              <option value="straightLine">القسط الثابت</option>
              <option value="decliningBalance">القسط المتناقص المضاعف</option>
            </select>
          </Field>
          <Field label={`مجمع افتتاحي (${baseSym})`}><input type="number" min="0" step="any" value={accumulatedOpening} onChange={(e) => setAccumulatedOpening(e.target.value)} className={`${inputCls} num`} /></Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end">
          <Field label="الموقع / العهدة (اختياري)"><input value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls} /></Field>
          <Field label="مركز التكلفة (اختياري)">
            <select value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className={inputCls}>
              <option value="">بدون</option>
              {activeCostCenters.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
          <Btn variant="primary" onClick={submitAdd}><Plus size={15} /> إضافة الأصل للسجل</Btn>
        </div>
      </Panel>

      <Panel className="no-print" title="تشغيل قيد الإهلاك الشهري" icon={<Calculator size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="شهر الإهلاك"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="تاريخ القيد"><input type="date" value={deprDate} onChange={(e) => setDeprDate(e.target.value)} className={inputCls} /></Field>
          <div className="rounded-md border border-line bg-navy-50/60 px-4 py-2 text-sm">
            <span className="text-muted">المستحق لهذا الشهر ({plan.items.length} أصل): </span>
            <b className="num text-navy-900">{money(plan.total)}</b>
          </div>
          <Btn variant="primary" disabled={plan.total <= 0} onClick={runDepreciation}>ترحيل قيد الإهلاك (5206 / 1209)</Btn>
        </div>
        {plan.items.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {plan.items.map((it) => (
              <Badge key={it.assetId} tone="navy">{it.code} – {it.name}: {money(it.amount)}</Badge>
            ))}
          </div>
        )}
      </Panel>

      <Panel title={`سجل الأصول الثابتة (${filteredAssets.length})`} icon={<Banknote size={16} className="text-blue-mid" />}>
        <div className="no-print grid grid-cols-1 gap-2 border-b border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={assetSearch} onChange={(e) => setAssetSearch(e.target.value)} className={`${inputCls} h-9 ps-8`} placeholder="بحث بالرمز، الاسم، الفئة، أو الموقع…" />
          </div>
          <select value={assetStatus} onChange={(e) => setAssetStatus(e.target.value as "all" | "active" | "disposed")} className={`${inputCls} h-9`}>
            <option value="all">كل الحالات</option>
            <option value="active">نشط</option>
            <option value="disposed">مستبعد</option>
          </select>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={`${inputCls} h-9`}>
            <option value="all">كل الفئات</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={ccFilter} onChange={(e) => setCcFilter(e.target.value)} className={`${inputCls} h-9 sm:col-span-2`}>
            <option value="all">كل مراكز التكلفة</option>
            {costCenters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="من تاريخ شراء" title="من تاريخ شراء" className={`${inputCls} h-9 min-w-0 text-xs`} />
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="إلى تاريخ شراء" title="إلى تاريخ شراء" className={`${inputCls} h-9 min-w-0 text-xs`} />
        </div>

        <div className="divide-y divide-line md:hidden">
          {filteredAssets.map((a) => {
            const accum = assetAccumulatedDepreciation(a, entries);
            const nbv = assetNetBookValue(a, entries);
            const curMonth = calculateMonthlyDepreciation(a, entries, period);
            return (
              <div key={a.id} className="space-y-1.5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="num font-bold text-blue-mid" dir="ltr">{a.code}</span>
                  <div className="flex gap-1">
                    <Badge tone="blue">{a.method === "decliningBalance" ? "متناقص" : "ثابت"}</Badge>
                    <Badge tone={a.status === "active" ? "green" : "gray"}>{a.status === "active" ? "نشط" : "مستبعد"}</Badge>
                  </div>
                </div>
                <div className="font-bold text-navy-900">{a.name}</div>
                <div className="text-[11px] text-muted">{a.category}{a.location ? ` · ${a.location}` : ""} · شراء: {fmtDate(a.purchaseDate)}</div>
                <div className="grid grid-cols-2 gap-1 text-[11px]">
                  <span className="text-muted">التكلفة: <b className="num text-ink">{money(a.cost)}</b></span>
                  <span className="text-muted">مجمع الإهلاك: <b className="num text-warn">{money(accum)}</b></span>
                  <span className="text-muted">الصافي (NBV): <b className="num text-ok">{money(nbv)}</b></span>
                  <span className="text-muted">إهلاك {period}: <b className="num text-ink">{curMonth > 0 ? money(curMonth) : "—"}</b></span>
                </div>
                <div className="flex justify-end gap-1 pt-1">
                  <Btn size="sm" variant="ghost" onClick={() => setScheduleAsset(a)} title="جدول الإهلاك"><CalendarClock size={14} /></Btn>
                  <Btn size="sm" variant="ghost" onClick={() => openEdit(a)} title="تعديل"><Pencil size={14} /></Btn>
                  {a.status === "active" ? (
                    <Btn size="sm" variant="ghost" onClick={() => { setDisposing(a); setProceeds("0"); setDisposalDate(localISODate()); }} title="استبعاد"><Trash2 size={14} className="text-bad" /></Btn>
                  ) : a.disposalEntryId ? (
                    <button type="button" onClick={() => openModal({ kind: "entry", id: a.disposalEntryId! })} className="text-[11px] font-bold text-blue-mid hover:underline">عرض القيد</button>
                  ) : null}
                </div>
              </div>
            );
          })}
          {filteredAssets.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد أصول مطابقة.</div>}
        </div>

        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[960px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5 text-start">الرمز</th>
                <th className="px-3 py-2.5 text-start">الأصل / الموقع</th>
                <th className="px-3 py-2.5 text-center">الطريقة</th>
                <th className="px-3 py-2.5 text-start">تاريخ الشراء</th>
                <th className="px-3 py-2.5 text-end">التكلفة</th>
                <th className="px-3 py-2.5 text-end">مجمع الإهلاك</th>
                <th className="px-3 py-2.5 text-end">صافي القيمة الدفترية</th>
                <th className="px-3 py-2.5 text-end">إهلاك {period}</th>
                <th className="no-print px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.map((a) => {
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
                    <td className="px-3 py-2.5 text-center"><Badge tone="blue">{a.method === "decliningBalance" ? "متناقص" : "ثابت"}</Badge></td>
                    <td className="num px-3 py-2.5 text-xs">{fmtDate(a.purchaseDate)}</td>
                    <td className="num px-3 py-2.5 text-end">{money(a.cost)}</td>
                    <td className="num px-3 py-2.5 text-end text-warn">{money(accum)}</td>
                    <td className="num px-3 py-2.5 text-end font-bold text-ok">{money(nbv)}</td>
                    <td className="num px-3 py-2.5 text-end">{curMonth > 0 ? money(curMonth) : "—"}</td>
                    <td className="no-print px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <Badge tone={a.status === "active" ? "green" : "gray"}>{a.status === "active" ? "نشط" : "مستبعد"}</Badge>
                        <Btn size="sm" variant="ghost" onClick={() => setScheduleAsset(a)} title="جدول الإهلاك"><CalendarClock size={14} /></Btn>
                        <Btn size="sm" variant="ghost" onClick={() => openEdit(a)} title="تعديل"><Pencil size={14} /></Btn>
                        {a.status === "active" ? (
                          <Btn size="sm" variant="ghost" onClick={() => { setDisposing(a); setProceeds("0"); setDisposalDate(localISODate()); }} title="استبعاد"><Trash2 size={14} className="text-bad" /></Btn>
                        ) : a.disposalEntryId ? (
                          <button type="button" onClick={() => openModal({ kind: "entry", id: a.disposalEntryId! })} className="text-[11px] font-bold text-blue-mid hover:underline">القيد</button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAssets.length === 0 && (
                <tr><td colSpan={9} className="p-8 text-center text-muted">لا توجد أصول ثابتة مطابقة.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {deprEntries.length > 0 && (
        <Panel className="no-print" title={`سجل قيود الإهلاك السابقة (${deprEntries.length})`} icon={<CalendarClock size={16} className="text-blue-mid" />}>
          <div className="divide-y divide-line text-xs">
            {deprEntries.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div>
                  <span className="num font-bold text-blue-mid" dir="ltr">{e.no}</span> · <span>{e.desc}</span>
                  <div className="text-[11px] text-muted">{fmtDate(e.date)}</div>
                </div>
                <div className="flex items-center gap-2">
                  {e.reversedBy ? <Badge tone="red">معكوس</Badge> : <Badge tone="green">مرحّل</Badge>}
                  <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: e.id })}>عرض القيد</Btn>
                  {!e.reversedBy && (
                    <Btn size="sm" variant="ghost" onClick={() => {
                      const ok = reverseEntry(e.id, "عكس قيد إهلاك شهري");
                      toast(ok ? "info" : "error", ok ? "تم عكس قيد الإهلاك" : "تعذر عكس القيد");
                    }} title="عكس القيد"><RotateCcw size={13} className="text-bad" /></Btn>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {editing && (
        <Modal title={`تعديل الأصل: ${editing.code}`} onClose={() => setEditing(null)} size="md"
          footer={<><Btn onClick={() => setEditing(null)}>إلغاء</Btn><Btn variant="primary" onClick={submitEdit}>حفظ</Btn></>}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم الأصل"><input value={editPatch.name} onChange={(e) => setEditPatch((p) => ({ ...p, name: e.target.value }))} className={inputCls} /></Field>
            <Field label="الفئة"><input value={editPatch.category} onChange={(e) => setEditPatch((p) => ({ ...p, category: e.target.value }))} className={inputCls} /></Field>
            <Field label="الموقع / العهدة"><input value={editPatch.location} onChange={(e) => setEditPatch((p) => ({ ...p, location: e.target.value }))} className={inputCls} /></Field>
            <Field label="مركز التكلفة">
              <select value={editPatch.costCenter} onChange={(e) => setEditPatch((p) => ({ ...p, costCenter: e.target.value }))} className={inputCls}>
                <option value="">بدون</option>
                {activeCostCenters.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
              </select>
            </Field>
            <Field label={`قيمة الخردة (${baseSym})`}><input type="number" min="0" value={editPatch.salvageValue} onChange={(e) => setEditPatch((p) => ({ ...p, salvageValue: e.target.value }))} className={`${inputCls} num`} /></Field>
            <Field label="العمر الإنتاجي (شهر)"><input type="number" min="1" value={editPatch.usefulLifeMonths} onChange={(e) => setEditPatch((p) => ({ ...p, usefulLifeMonths: e.target.value }))} className={`${inputCls} num`} /></Field>
            <Field label="طريقة الإهلاك" className="sm:col-span-2">
              <select value={editPatch.method} onChange={(e) => setEditPatch((p) => ({ ...p, method: e.target.value as "straightLine" | "decliningBalance" }))} className={inputCls}>
                <option value="straightLine">القسط الثابت</option>
                <option value="decliningBalance">القسط المتناقص المضاعف</option>
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {scheduleAsset && (
        <Modal
          title={`جدول الإهلاك المستقبلي: ${scheduleAsset.code} – ${scheduleAsset.name}`}
          subtitle={`الطريقة: ${scheduleAsset.method === "decliningBalance" ? "القسط المتناقص المضاعف" : "القسط الثابت"} · العمر: ${scheduleAsset.usefulLifeMonths} شهر`}
          onClose={() => setScheduleAsset(null)}
          size="lg"
          headerExtra={<Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>}
        >
          <div className="scroll-thin max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[540px] text-xs">
              <thead className="sticky top-0 bg-navy-50 font-bold">
                <tr>
                  <th className="p-2 text-center">#</th>
                  <th className="p-2 text-center">الشهر</th>
                  <th className="p-2 text-end">قسط الإهلاك</th>
                  <th className="p-2 text-end">مجمع الإهلاك</th>
                  <th className="p-2 text-end">القيمة الدفترية (NBV)</th>
                </tr>
              </thead>
              <tbody>
                {assetSchedule.map((row) => (
                  <tr key={row.period} className="border-t border-line">
                    <td className="num p-2 text-center text-muted">{row.monthIndex}</td>
                    <td className="num p-2 text-center font-bold">{row.period}</td>
                    <td className="num p-2 text-end">{money(row.amount)}</td>
                    <td className="num p-2 text-end text-warn">{money(row.accumulated)}</td>
                    <td className="num p-2 text-end font-bold text-ok">{money(row.nbv)}</td>
                  </tr>
                ))}
                {assetSchedule.length === 0 && (
                  <tr><td colSpan={5} className="p-6 text-center text-muted">الأصل مهلك بالكامل أو مستبعد.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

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
