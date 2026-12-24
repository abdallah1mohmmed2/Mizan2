"use client";

import { useMemo, useState } from "react";
import { Download, Network, Pencil, Plus, Power } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { buildCostCenterReport } from "@/lib/operations-erp";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtNum } from "@/lib/format";
import type { CostCenter } from "@/lib/demo-data";

export function CostCentersManager() {
  const { costCenters, entries, company, money, addCostCenter, updateCostCenter, setCostCenterActive, toast } = useApp();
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

  const range = useMemo(() => {
    if (!from && !to) return undefined;
    return { from: from || "0000-00-00", to: to || "9999-12-31" };
  }, [from, to]);

  const report = useMemo(
    () => buildCostCenterReport(entries, costCenters, range),
    [entries, costCenters, range],
  );
  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const baseDec = CURRENCIES[company.baseCurrency].dec;

  const submitAdd = () => {
    const b = budget.trim() ? Number(budget) : 0;
    const res = addCostCenter({ code, name, budget: b, parent: parent || undefined });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة مركز التكلفة."]); return; }
    setErrors([]);
    setCode("");
    setName("");
    setBudget("");
    setParent("");
    toast("success", "تمت إضافة مركز التكلفة", "يمكن الآن اختياره عند إدخال قيود الإيرادات والمصروفات والإهلاك والرواتب.");
  };

  const openEdit = (cc: CostCenter) => {
    setEditing(cc);
    setEditName(cc.name);
    setEditBudget(cc.budget ? String(cc.budget) : "");
    setEditParent(cc.parent ?? "");
  };

  const submitEdit = () => {
    if (!editing) return;
    const res = updateCostCenter(editing.id, {
      name: editName,
      budget: editBudget.trim() ? Number(editBudget) : 0,
      parent: editParent || undefined,
    });
    if (!res.ok) { toast("error", "تعذر التعديل", res.error); return; }
    setEditing(null);
    toast("success", "تم تحديث مركز التكلفة");
  };

  const exportCsv = () => {
    downloadCsv(
      `cost-centers-${from || "all"}-${to || "all"}.csv`,
      ["الرمز", "مركز التكلفة", "الحالة", `الموازنة (${baseSym})`, `الإيرادات (${baseSym})`, `المصروفات (${baseSym})`, `صافي الربح (${baseSym})`, `الانحراف عن الموازنة (${baseSym})`, "نسبة الاستهلاك %"],
      [
        ...report.rows.map((r) => [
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
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">مراكز التكلفة</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">مراكز التكلفة</h1>
          <p className="text-xs text-muted">تحليل ربحية الأقسام والفروع والمشاريع ومقارنة المصروفات الفعلية بالموازنة التقديرية مباشرة من القيود المرحّلة.</p>
        </div>
        <Btn onClick={exportCsv} disabled={report.rows.length === 0}><Download size={15} /> تصدير CSV</Btn>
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
          <div className="text-xs text-muted">إجمالي الإيرادات (الدفاتر)</div>
          <div className="num mt-1 text-2xl font-extrabold text-ok">{money(report.totalRevenue)}</div>
          <div className="num mt-1 text-[11px] text-muted">غير مخصص: {money(report.unallocatedRevenue)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">إجمالي المصروفات (الدفاتر)</div>
          <div className="num mt-1 text-2xl font-extrabold text-bad">{money(report.totalExpenses)}</div>
          <div className="num mt-1 text-[11px] text-muted">غير مخصص: {money(report.unallocatedExpenses)}</div>
        </div>
      </div>

      <Panel title="إضافة مركز تكلفة جديد" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="الرمز">
            <input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} num`} placeholder="CC-01" />
          </Field>
          <Field label="اسم مركز التكلفة">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="مثال: إدارة المبيعات" />
          </Field>
          <Field label={`الموازنة التقديرية (${baseSym})`}>
            <input type="number" min="0" step="any" value={budget} onChange={(e) => setBudget(e.target.value)} className={`${inputCls} num`} placeholder="0" />
          </Field>
          <Field label="المركز الرئيسي (اختياري)">
            <select value={parent} onChange={(e) => setParent(e.target.value)} className={inputCls}>
              <option value="">بدون (مركز رئيسي)</option>
              {costCenters.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
          <div className="flex items-end">
            <Btn variant="primary" onClick={submitAdd} className="w-full"><Plus size={15} /> إضافة المركز</Btn>
          </div>
        </div>
      </Panel>

      <Panel title="تقرير ربحية وموازنة مراكز التكلفة" icon={<Network size={16} className="text-blue-mid" />}
        actions={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted">من:</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-xs" />
            <span className="text-muted">إلى:</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-xs" />
          </div>
        }>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13px]">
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
                <th className="px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => {
                const cc = costCenters.find((c) => c.id === r.id)!;
                const parentCc = cc.parent ? costCenters.find((c) => c.id === cc.parent) : undefined;
                return (
                  <tr key={r.id} className="border-t border-line hover:bg-blue-soft/30">
                    <td className="num px-3 py-2.5 font-bold text-blue-mid" dir="ltr">{r.code}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-navy-900">{r.name}</div>
                      {parentCc && <div className="text-[11px] text-muted">تابع لـ: {parentCc.name}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={r.active ? "green" : "gray"}>{r.active ? "نشط" : "موقوف"}</Badge>
                    </td>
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
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1">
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
              {report.rows.length === 0 && (
                <tr><td colSpan={9} className="p-8 text-center text-muted">لم يتم إنشاء أي مراكز تكلفة بعد. أضف مركزاً بالأعلى لبدء توزيع الإيرادات والمصروفات.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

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
