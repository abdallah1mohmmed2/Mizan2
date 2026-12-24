"use client";

import { useMemo, useState } from "react";
import { Download, Eye, Network, Pencil, Plus, Power, Printer, Search } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { lineBase, posted } from "@/lib/accounting";
import { buildCostCenterReport, buildCostCenterRollup } from "@/lib/operations-erp";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtDate, fmtNum } from "@/lib/format";
import type { CostCenter } from "@/lib/demo-data";

export function CostCentersManager() {
  const { costCenters, entries, accounts, company, money, addCostCenter, updateCostCenter, setCostCenterActive, openModal, toast } = useApp();
  const [from, setFrom] = useState(company.fiscalYearStart);
  const [to, setTo] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("");
  const [parent, setParent] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [editing, setEditing] = useState<CostCenter | null>(null);
  const [editName, setEditName] = useState("");
  const [editBudget, setEditBudget] = useState("");
  const [editParent, setEditParent] = useState("");
  const [drillCc, setDrillCc] = useState<CostCenter | null>(null);
  const [ccSearch, setCcSearch] = useState("");
  const [ccStatus, setCcStatus] = useState<"all" | "active" | "inactive">("all");

  const range = useMemo(() => {
    if (!from && !to) return undefined;
    return { from: from || "0000-00-00", to: to || "9999-12-31" };
  }, [from, to]);

  const report = useMemo(() => buildCostCenterReport(entries, costCenters, range), [entries, costCenters, range]);
  const rolledRows = useMemo(() => buildCostCenterRollup(costCenters, report.rows), [costCenters, report.rows]);
  const filteredRows = useMemo(() => {
    const q = ccSearch.trim().toLowerCase();
    return rolledRows
      .filter((r) => (ccStatus === "all" ? true : ccStatus === "active" ? r.active : !r.active))
      .filter((r) => !q || `${r.code} ${r.name}`.toLowerCase().includes(q));
  }, [rolledRows, ccSearch, ccStatus]);

  const drillCenterIds = useMemo(() => {
    if (!drillCc) return new Set<string>();
    const ids = new Set([drillCc.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const center of costCenters) {
        if (center.parent && ids.has(center.parent) && !ids.has(center.id)) {
          ids.add(center.id);
          changed = true;
        }
      }
    }
    return ids;
  }, [drillCc, costCenters]);

  const drillLines = useMemo(() => {
    if (!drillCc) return [];
    const accNames = new Map(accounts.map((a) => [a.code, a.name]));
    const rows: { id: string; no: string; date: string; acc: string; desc: string; dr: number; cr: number }[] = [];
    for (const e of posted(entries)) {
      if (range && (e.date < range.from || e.date > range.to)) continue;
      for (const l of e.lines) {
        if (!l.costCenter || !drillCenterIds.has(l.costCenter)) continue;
        const b = lineBase(e, l);
        rows.push({ id: e.id, no: e.no, date: e.date, acc: `${l.acc} – ${accNames.get(l.acc) ?? ""}`, desc: l.memo || e.desc, dr: b.dr, cr: b.cr });
      }
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [drillCc, drillCenterIds, entries, accounts, range]);

  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const baseDec = CURRENCIES[company.baseCurrency].dec;
  const maxBar = Math.max(1, ...filteredRows.map((r) => Math.max(r.rolledBudget, r.rolledExpenses)));

  const submitAdd = () => {
    const b = budget.trim() ? Number(budget) : 0;
    const res = addCostCenter({ code, name, budget: b, parent: parent || undefined });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة مركز التكلفة."]); return; }
    setErrors([]); setCode(""); setName(""); setBudget(""); setParent("");
    toast("success", "تمت إضافة مركز التكلفة");
  };

  const openEdit = (cc: CostCenter) => {
    setEditing(cc); setEditName(cc.name); setEditBudget(cc.budget ? String(cc.budget) : ""); setEditParent(cc.parent ?? "");
  };

  const submitEdit = () => {
    if (!editing) return;
    const res = updateCostCenter(editing.id, { name: editName, budget: editBudget.trim() ? Number(editBudget) : 0, parent: editParent || undefined });
    if (!res.ok) { toast("error", "تعذر التعديل", res.error); return; }
    setEditing(null);
    toast("success", "تم تحديث مركز التكلفة");
  };

  const exportCsv = () => {
    downloadCsv(
      `cost-centers-${from || "all"}-${to || "all"}.csv`,
      ["الرمز", "مركز التكلفة", "الحالة", `الموازنة (${baseSym})`, `الإيرادات (${baseSym})`, `المصروفات (${baseSym})`, `صافي الربح (${baseSym})`, `الانحراف (${baseSym})`, "نسبة الاستهلاك %"],
      [
        ...filteredRows.map((r) => [
          r.code, r.name, r.active ? "نشط" : "موقوف",
          fmtNum(r.budget, baseDec), fmtNum(r.revenue, baseDec), fmtNum(r.expenses, baseDec),
          fmtNum(r.netProfit, baseDec), fmtNum(r.variance, baseDec), r.budget > 0 ? String(r.usagePct) : "0",
        ]),
        ["—", "غير مخصص لمركز تكلفة", "—", "0", fmtNum(report.unallocatedRevenue, baseDec), fmtNum(report.unallocatedExpenses, baseDec), fmtNum(report.unallocatedRevenue - report.unallocatedExpenses, baseDec), "0", "0"],
      ],
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — تقرير مراكز التكلفة</div>
        <div className="text-xs">
          الفترة: {from ? fmtDate(from) : "البداية"} إلى {to ? fmtDate(to) : "اليوم"} • عدد المراكز: {filteredRows.length}
        </div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">مراكز التكلفة</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">مراكز التكلفة</h1>
          <p className="text-xs text-muted">تجميع هرمي للأبناء داخل المركز الرئيسي، مقارنة بصرية للموازنة مقابل الفعلي، واستعراض القيود المرتبطة بكل مركز.</p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn onClick={() => window.print()}><Printer size={15} /> طباعة</Btn>
          <Btn onClick={exportCsv} disabled={filteredRows.length === 0}><Download size={15} /> تصدير CSV</Btn>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">عدد مراكز التكلفة</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{costCenters.length}</div>
          <div className="mt-1 text-[11px] text-muted">النشطة: {costCenters.filter((c) => c.active).length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">إجمالي الموازنات</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{money(report.totalBudget)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">إجمالي الإيرادات</div>
          <div className="num mt-1 text-2xl font-extrabold text-ok">{money(report.totalRevenue)}</div>
          <div className="num mt-1 text-[11px] text-muted">غير مخصص: {money(report.unallocatedRevenue)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">إجمالي المصروفات</div>
          <div className="num mt-1 text-2xl font-extrabold text-bad">{money(report.totalExpenses)}</div>
          <div className="num mt-1 text-[11px] text-muted">غير مخصص: {money(report.unallocatedExpenses)}</div>
        </div>
      </div>

      <Panel className="no-print" title="إضافة مركز تكلفة جديد" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="الرمز"><input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} num`} placeholder="CC-01" /></Field>
          <Field label="اسم مركز التكلفة"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="مثال: إدارة المبيعات" /></Field>
          <Field label={`الموازنة التقديرية (${baseSym})`}><input type="number" min="0" step="any" value={budget} onChange={(e) => setBudget(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
          <Field label="المركز الرئيسي (اختياري)">
            <select value={parent} onChange={(e) => setParent(e.target.value)} className={inputCls}>
              <option value="">بدون (مركز رئيسي)</option>
              {costCenters.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
          <div className="flex items-end"><Btn variant="primary" onClick={submitAdd} className="w-full"><Plus size={15} /> إضافة المركز</Btn></div>
        </div>
      </Panel>

      {filteredRows.length > 0 && (
        <Panel className="no-print" title="مقارنة الموازنة التقديرية مع المصروف الفعلي" bodyClass="p-4 space-y-2.5">
          {filteredRows.slice(0, 8).map((r) => (
            <div key={r.id} className="space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-navy-900">{r.code} – {r.name}</span>
                <span className="num text-muted">الفعلي: <b className="text-bad">{money(r.expenses)}</b> / الموازنة: <b className="text-navy-900">{money(r.budget)}</b></span>
              </div>
              <div className="grid gap-1">
                <div className="h-2 overflow-hidden rounded bg-slate-100">
                  <div className="h-full bg-accent" style={{ width: `${Math.min(100, (r.budget / maxBar) * 100)}%` }} />
                </div>
                <div className="h-2 overflow-hidden rounded bg-slate-100">
                  <div className={`h-full ${r.budget > 0 && r.expenses > r.budget ? "bg-bad" : "bg-ok"}`} style={{ width: `${Math.min(100, (r.expenses / maxBar) * 100)}%` }} />
                </div>
              </div>
            </div>
          ))}
        </Panel>
      )}

      <Panel title={`تقرير ربحية وموازنة مراكز التكلفة (${filteredRows.length})`} icon={<Network size={16} className="text-blue-mid" />}>
        <div className="no-print grid grid-cols-1 gap-2 border-b border-line p-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={ccSearch} onChange={(e) => setCcSearch(e.target.value)} className={`${inputCls} h-9 ps-8`} placeholder="بحث برمز أو اسم مركز التكلفة…" />
          </div>
          <select value={ccStatus} onChange={(e) => setCcStatus(e.target.value as "all" | "active" | "inactive")} className={`${inputCls} h-9`}>
            <option value="all">كل الحالات</option>
            <option value="active">نشط</option>
            <option value="inactive">موقوف</option>
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" className={`${inputCls} h-9 text-xs`} />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" className={`${inputCls} h-9 text-xs`} />
        </div>

        <div className="divide-y divide-line md:hidden">
          {filteredRows.map((r) => {
            const cc = costCenters.find((c) => c.id === r.id)!;
            return (
              <div key={r.id} className="space-y-1.5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="num font-bold text-blue-mid" dir="ltr">{r.code}</span>
                  <Badge tone={r.active ? "green" : "gray"}>{r.active ? "نشط" : "موقوف"}</Badge>
                </div>
                <div className="font-bold text-navy-900">{r.name} {r.childrenCount > 0 && <span className="text-[11px] font-normal text-muted">(+{r.childrenCount} فرعي)</span>}</div>
                <div className="grid grid-cols-2 gap-1 text-[11px]">
                  <span className="text-muted">الموازنة: <b className="num text-ink">{money(r.budget)}</b></span>
                  <span className="text-muted">الإيرادات: <b className="num text-ok">{money(r.revenue)}</b></span>
                  <span className="text-muted">المصروفات: <b className="num text-bad">{money(r.expenses)}</b></span>
                  <span className="text-muted">الصافي: <b className={`num ${r.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(r.netProfit)}</b></span>
                </div>
                {r.budget > 0 && (
                  <div className="space-y-0.5 pt-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-muted">استهلاك الموازنة ({r.usagePct}%)</span>
                      <span className={`num font-bold ${r.variance >= 0 ? "text-ok" : "text-bad"}`}>انحراف: {money(r.variance)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded bg-slate-100">
                      <div className={`h-full ${r.usagePct > 100 ? "bg-bad" : r.usagePct > 80 ? "bg-warn" : "bg-ok"}`} style={{ width: `${Math.min(100, r.usagePct)}%` }} />
                    </div>
                  </div>
                )}
                <div className="flex justify-end gap-1 pt-1">
                  <Btn size="sm" variant="ghost" onClick={() => setDrillCc(cc)} title="عرض القيود"><Eye size={14} /></Btn>
                  <Btn size="sm" variant="ghost" onClick={() => openEdit(cc)} title="تعديل"><Pencil size={14} /></Btn>
                  <Btn size="sm" variant="ghost" onClick={() => {
                    const res = setCostCenterActive(cc.id, !cc.active);
                    if (!res.ok) toast("error", "تعذر التحديث", res.error);
                  }} title={cc.active ? "إيقاف" : "تفعيل"}><Power size={14} className={cc.active ? "text-bad" : "text-ok"} /></Btn>
                </div>
              </div>
            );
          })}
          {filteredRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد مراكز تكلفة مطابقة.</div>}
        </div>

        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[880px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5 text-start">الرمز</th>
                <th className="px-3 py-2.5 text-start">مركز التكلفة</th>
                <th className="px-3 py-2.5 text-start">الحالة</th>
                <th className="px-3 py-2.5 text-end">الموازنة</th>
                <th className="px-3 py-2.5 text-end">الإيرادات</th>
                <th className="px-3 py-2.5 text-end">المصروفات</th>
                <th className="px-3 py-2.5 text-end">صافي الربح</th>
                <th className="px-3 py-2.5 text-end">الانحراف / الاستهلاك</th>
                <th className="no-print px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => {
                const cc = costCenters.find((c) => c.id === r.id)!;
                const parentCc = cc.parent ? costCenters.find((c) => c.id === cc.parent) : undefined;
                return (
                  <tr key={r.id} className="border-t border-line hover:bg-blue-soft/30">
                    <td className="num px-3 py-2.5 font-bold text-blue-mid" dir="ltr">{r.code}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-navy-900">{r.name}</div>
                      {parentCc && <div className="text-[11px] text-muted">تابع لـ: {parentCc.name}</div>}
                      {r.childrenCount > 0 && <div className="text-[11px] text-blue-mid">مجمّع شامل الأبناء ({r.childrenCount}): صافي {money(r.rolledNetProfit)}</div>}
                    </td>
                    <td className="px-3 py-2.5"><Badge tone={r.active ? "green" : "gray"}>{r.active ? "نشط" : "موقوف"}</Badge></td>
                    <td className="num px-3 py-2.5 text-end">{money(r.budget)}</td>
                    <td className="num px-3 py-2.5 text-end text-ok">{money(r.revenue)}</td>
                    <td className="num px-3 py-2.5 text-end text-bad">{money(r.expenses)}</td>
                    <td className={`num px-3 py-2.5 text-end font-bold ${r.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(r.netProfit)}</td>
                    <td className="num px-3 py-2.5 text-end">
                      {r.budget > 0 ? (
                        <div className="space-y-0.5">
                          <div className={`text-xs font-bold ${r.variance >= 0 ? "text-ok" : "text-bad"}`}>{money(r.variance)} ({r.usagePct}%)</div>
                          <div className="h-1.5 w-24 ms-auto overflow-hidden rounded bg-slate-100">
                            <div className={`h-full ${r.usagePct > 100 ? "bg-bad" : r.usagePct > 80 ? "bg-warn" : "bg-ok"}`} style={{ width: `${Math.min(100, r.usagePct)}%` }} />
                          </div>
                        </div>
                      ) : <span className="text-xs text-muted">—</span>}
                    </td>
                    <td className="no-print px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <Btn size="sm" variant="ghost" onClick={() => setDrillCc(cc)} title="عرض قيود المركز"><Eye size={14} /></Btn>
                        <Btn size="sm" variant="ghost" onClick={() => openEdit(cc)} title="تعديل"><Pencil size={14} /></Btn>
                        <Btn size="sm" variant="ghost" onClick={() => {
                          const res = setCostCenterActive(cc.id, !cc.active);
                          if (!res.ok) toast("error", "تعذر التحديث", res.error);
                        }} title={cc.active ? "إيقاف" : "تفعيل"}><Power size={14} className={cc.active ? "text-bad" : "text-ok"} /></Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-line bg-slate-50/70">
                <td className="px-3 py-2.5 text-muted">—</td>
                <td className="px-3 py-2.5 font-semibold text-muted" colSpan={2}>حركات غير مخصصة لمركز تكلفة</td>
                <td className="num px-3 py-2.5 text-end text-muted">—</td>
                <td className="num px-3 py-2.5 text-end">{money(report.unallocatedRevenue)}</td>
                <td className="num px-3 py-2.5 text-end">{money(report.unallocatedExpenses)}</td>
                <td className="num px-3 py-2.5 text-end font-bold">{money(report.unallocatedRevenue - report.unallocatedExpenses)}</td>
                <td colSpan={2} />
              </tr>
              <tr className="border-t-2 border-navy-200 bg-navy-50/60 font-extrabold text-navy-900">
                <td colSpan={3} className="px-3 py-2.5">الإجمالي الكلي المطابق لدفتر الأستاذ</td>
                <td className="num px-3 py-2.5 text-end">{money(report.totalBudget)}</td>
                <td className="num px-3 py-2.5 text-end text-ok">{money(report.totalRevenue)}</td>
                <td className="num px-3 py-2.5 text-end text-bad">{money(report.totalExpenses)}</td>
                <td className={`num px-3 py-2.5 text-end ${report.totalNetProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(report.totalNetProfit)}</td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      {drillCc && (
        <Modal
          title={`حركات مركز التكلفة: ${drillCc.code} – ${drillCc.name}`}
          subtitle={`الفترة: ${from ? fmtDate(from) : "البداية"} إلى ${to ? fmtDate(to) : "اليوم"}`}
          onClose={() => setDrillCc(null)}
          size="lg"
        >
          <div className="scroll-thin max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[600px] text-xs">
              <thead className="sticky top-0 bg-navy-50 font-bold">
                <tr>
                  <th className="p-2 text-start">التاريخ</th>
                  <th className="p-2 text-start">القيد</th>
                  <th className="p-2 text-start">الحساب</th>
                  <th className="p-2 text-start">البيان</th>
                  <th className="p-2 text-end">مدين</th>
                  <th className="p-2 text-end">دائن</th>
                </tr>
              </thead>
              <tbody>
                {drillLines.map((row, idx) => (
                  <tr key={`${row.id}-${idx}`} className="cursor-pointer border-t border-line hover:bg-blue-soft/30" onClick={() => openModal({ kind: "entry", id: row.id })}>
                    <td className="num p-2">{fmtDate(row.date)}</td>
                    <td className="num p-2 font-bold text-blue-mid" dir="ltr">{row.no}</td>
                    <td className="p-2">{row.acc}</td>
                    <td className="p-2">{row.desc}</td>
                    <td className="num p-2 text-end">{row.dr > 0 ? money(row.dr) : "—"}</td>
                    <td className="num p-2 text-end">{row.cr > 0 ? money(row.cr) : "—"}</td>
                  </tr>
                ))}
                {drillLines.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">لا توجد حركات مسجّلة على هذا المركز في الفترة المحددة.</td></tr>}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {editing && (
        <Modal title={`تعديل مركز التكلفة: ${editing.code}`} onClose={() => setEditing(null)} size="sm"
          footer={<><Btn onClick={() => setEditing(null)}>إلغاء</Btn><Btn variant="primary" onClick={submitEdit}>حفظ التعديلات</Btn></>}>
          <div className="space-y-3">
            <Field label="اسم مركز التكلفة"><input value={editName} onChange={(e) => setEditName(e.target.value)} className={inputCls} /></Field>
            <Field label={`الموازنة التقديرية (${baseSym})`}><input type="number" min="0" step="any" value={editBudget} onChange={(e) => setEditBudget(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="المركز الرئيسي">
              <select value={editParent} onChange={(e) => setEditParent(e.target.value)} className={inputCls}>
                <option value="">بدون (مركز رئيسي)</option>
                {costCenters.filter((c) => c.id !== editing.id).map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
