"use client";

import { useMemo, useState } from "react";
import { Banknote, Download, FileText, Pencil, Plus, Power, Printer, RotateCcw, Search, UserCog } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { accountBalance, accountOriginalBalance } from "@/lib/accounting";
import { computePayrollLine } from "@/lib/operations-erp";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtDate, fmtNum, localISODate, round2 } from "@/lib/format";
import type { Employee, PayrollLine, PayrollRun } from "@/lib/demo-data";

interface LineAdj {
  overtime: string;
  bonus: string;
  absenceDeduction: string;
  advanceDeduction: string;
  note: string;
}

const RUN_STATUS: Record<PayrollRun["status"], { label: string; tone: "green" | "amber" | "blue" | "red" }> = {
  posted: { label: "مستحق", tone: "amber" },
  partial: { label: "صرف جزئي", tone: "blue" },
  paid: { label: "مصروف", tone: "green" },
  reversed: { label: "معكوس", tone: "red" },
};

export function PayrollManager() {
  const {
    employees, payrollRuns, costCenters, accounts, entries, company, money,
    addEmployee, updateEmployee, setEmployeeActive,
    postPayrollAccrual, payPayrollRun, reversePayrollRun, openModal, toast,
  } = useApp();
  const activeCostCenters = useMemo(() => costCenters.filter((c) => c.active), [costCenters]);
  const baseCashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === company.baseCurrency),
    [accounts, company.baseCurrency],
  );

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [department, setDepartment] = useState("");
  const [hireDate, setHireDate] = useState(localISODate);
  const [baseSalary, setBaseSalary] = useState("");
  const [allowances, setAllowances] = useState("0");
  const [deductions, setDeductions] = useState("0");
  const [phone, setPhone] = useState("");
  const [costCenter, setCostCenter] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const [period, setPeriod] = useState(() => localISODate().slice(0, 7));
  const [accrualDate, setAccrualDate] = useState(localISODate);
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjustments, setAdjustments] = useState<Record<string, LineAdj>>({});

  const [editing, setEditing] = useState<Employee | null>(null);
  const [editPatch, setEditPatch] = useState({ name: "", role: "", department: "", hireDate: "", baseSalary: "", allowances: "", deductions: "", phone: "", costCenter: "" });

  const [paying, setPaying] = useState<{ run: PayrollRun; employeeIds?: string[] } | null>(null);
  const [payDate, setPayDate] = useState(localISODate);
  const [payAccount, setPayAccount] = useState(() => baseCashAccounts[0]?.code ?? "1101");

  const [viewingRun, setViewingRun] = useState<PayrollRun | null>(null);
  const [payslip, setPayslip] = useState<{ run: PayrollRun; line: PayrollLine } | null>(null);

  const [empSearch, setEmpSearch] = useState("");
  const [empStatus, setEmpStatus] = useState<"all" | "active" | "inactive">("all");
  const [runSearch, setRunSearch] = useState("");
  const [runStatus, setRunStatus] = useState<"all" | PayrollRun["status"]>("all");

  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const baseDec = CURRENCIES[company.baseCurrency].dec;

  const activeEmps = useMemo(() => employees.filter((e) => e.active), [employees]);
  const filteredEmps = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees
      .filter((e) => (empStatus === "all" ? true : empStatus === "active" ? e.active : !e.active))
      .filter((e) => !q || `${e.code} ${e.name} ${e.role} ${e.department}`.toLowerCase().includes(q));
  }, [employees, empSearch, empStatus]);

  const filteredRuns = useMemo(() => {
    const q = runSearch.trim().toLowerCase();
    return payrollRuns
      .filter((r) => (runStatus === "all" ? true : r.status === runStatus))
      .filter((r) => !q || `${r.period} ${r.date}`.toLowerCase().includes(q));
  }, [payrollRuns, runSearch, runStatus]);

  const previewLines = useMemo(() => activeEmps.map((emp) => {
    const adj = adjustments[emp.id];
    return computePayrollLine(emp, adj ? {
      overtime: Number(adj.overtime) || 0,
      bonus: Number(adj.bonus) || 0,
      absenceDeduction: Number(adj.absenceDeduction) || 0,
      advanceDeduction: Number(adj.advanceDeduction) || 0,
      note: adj.note,
    } : undefined);
  }), [activeEmps, adjustments]);

  const previewNet = round2(previewLines.reduce((s, l) => s + l.net, 0));
  const accruedSalariesBal = accountBalance(entries, "2102");
  const periodExists = payrollRuns.some((r) => r.period === period && r.status !== "reversed");

  const setEmpAdj = (empId: string, field: keyof LineAdj, value: string) => {
    setAdjustments((prev) => ({
      ...prev,
      [empId]: {
        overtime: prev[empId]?.overtime ?? "0",
        bonus: prev[empId]?.bonus ?? "0",
        absenceDeduction: prev[empId]?.absenceDeduction ?? "0",
        advanceDeduction: prev[empId]?.advanceDeduction ?? "0",
        note: prev[empId]?.note ?? "",
        [field]: value,
      },
    }));
  };

  const submitAdd = () => {
    const res = addEmployee({
      code, name, role, department, hireDate,
      baseSalary: Number(baseSalary) || 0,
      allowances: Number(allowances) || 0,
      deductions: Number(deductions) || 0,
      phone,
      costCenter: costCenter || undefined,
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة الموظف."]); return; }
    setErrors([]);
    setCode(""); setName(""); setRole(""); setDepartment("");
    setBaseSalary(""); setAllowances("0"); setDeductions("0");
    setPhone(""); setCostCenter("");
    toast("success", "تمت إضافة الموظف بنجاح");
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setEditPatch({
      name: emp.name, role: emp.role, department: emp.department, hireDate: emp.hireDate,
      baseSalary: String(emp.baseSalary), allowances: String(emp.allowances), deductions: String(emp.deductions),
      phone: emp.phone, costCenter: emp.costCenter ?? "",
    });
  };

  const submitEdit = () => {
    if (!editing) return;
    const res = updateEmployee(editing.id, {
      name: editPatch.name, role: editPatch.role, department: editPatch.department, hireDate: editPatch.hireDate,
      baseSalary: Number(editPatch.baseSalary) || 0, allowances: Number(editPatch.allowances) || 0, deductions: Number(editPatch.deductions) || 0,
      phone: editPatch.phone, costCenter: editPatch.costCenter || undefined,
    });
    if (!res.ok) { toast("error", "تعذر التحديث", res.error); return; }
    setEditing(null);
    toast("success", "تم تحديث بيانات الموظف");
  };

  const runAccrual = () => {
    const res = postPayrollAccrual(period, accrualDate, previewLines);
    if (!res.ok) { toast("error", "تعذر ترحيل مسيّر الرواتب", res.error); return; }
    setAdjustments({});
    setAdjOpen(false);
    toast("success", "تم اعتماد مسيّر الرواتب وترحيل الاستحقاق", `رقم القيد ${res.entryNo} – الصافي ${money(res.run?.totalNet ?? 0)}`);
  };

  const confirmPay = () => {
    if (!paying) return;
    const res = payPayrollRun(paying.run.id, payDate, payAccount, paying.employeeIds);
    if (!res.ok) { toast("error", "تعذر صرف الرواتب", res.error); return; }
    toast("success", "تم صرف الرواتب وترحيل القيد", `رقم القيد ${res.entryNo}`);
    if (viewingRun?.id === paying.run.id) {
      const updated = payrollRuns.find((r) => r.id === paying.run.id);
      if (updated) setViewingRun(null);
    }
    setPaying(null);
  };

  const handleReverseRun = (run: PayrollRun) => {
    const res = reversePayrollRun(run.id);
    if (!res.ok) { toast("error", "تعذر عكس المسيّر", res.error); return; }
    toast("info", "تم عكس مسيّر الرواتب محاسبياً", run.period);
  };

  const exportCsv = () => {
    downloadCsv(
      `employees-${localISODate()}.csv`,
      ["الرقم الوظيفي", "الموظف", "المسمى", "القسم", "تاريخ التعيين", `الأساسي (${baseSym})`, `البدلات (${baseSym})`, `الاستقطاعات (${baseSym})`, `الصافي (${baseSym})`, "الحالة"],
      filteredEmps.map((e) => {
        const line = computePayrollLine(e);
        return [
          e.code, e.name, e.role, e.department, e.hireDate,
          fmtNum(line.baseSalary, baseDec), fmtNum(line.allowances, baseDec), fmtNum(line.deductions, baseDec), fmtNum(line.net, baseDec),
          e.active ? "نشط" : "موقوف",
        ];
      }),
    );
  };

  const exportRunsCsv = () => {
    downloadCsv(
      `payroll-runs-${localISODate()}.csv`,
      ["الشهر", "التاريخ", "الموظفين", `الإجمالي (${baseSym})`, `الاستقطاعات (${baseSym})`, `الصافي (${baseSym})`, `المصروف (${baseSym})`, "الحالة"],
      filteredRuns.map((r) => [
        r.period, r.date, r.lines.length,
        fmtNum(r.totalGross, baseDec), fmtNum(r.totalDeductions, baseDec), fmtNum(r.totalNet, baseDec),
        fmtNum(r.paidAmount ?? (r.status === "paid" ? r.totalNet : 0), baseDec),
        RUN_STATUS[r.status].label,
      ]),
    );
  };

  const payTargetTotal = paying
    ? round2(
        paying.run.lines
          .filter((l) => !l.paid && (!paying.employeeIds || paying.employeeIds.includes(l.employeeId)))
          .reduce((s, l) => s + l.net, 0),
      )
    : 0;

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — سجل الموظفين والرواتب</div>
        <div className="text-xs">عدد الموظفين: {filteredEmps.length} • إجمالي الصافي الشهري المتوقع: {money(previewNet)}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">الموارد والأصول / <span className="font-bold text-navy-800">الموظفون والرواتب</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الموظفون والرواتب</h1>
          <p className="text-xs text-muted">بنود متغيرة لكل شهر (إضافي/مكافأة/غياب/سلفة)، توزيع مراكز التكلفة في القيد، صرف كلي أو جزئي لكل موظف، وقسائم راتب فردية قابلة للطباعة.</p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn onClick={() => window.print()}><Printer size={15} /> طباعة</Btn>
          <Btn onClick={exportCsv} disabled={filteredEmps.length === 0}><Download size={15} /> تصدير الموظفين</Btn>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">الموظفون النشطون</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{activeEmps.length}</div>
          <div className="mt-1 text-[11px] text-muted">الإجمالي: {employees.length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">صافي مسيّر الشهر المتوقع</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{money(previewNet)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">رصيد الرواتب المستحقة (2102)</div>
          <div className="num mt-1 text-2xl font-extrabold text-warn">{money(accruedSalariesBal)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">المسيّرات المسجّلة</div>
          <div className="num mt-1 text-2xl font-extrabold text-ok">{payrollRuns.length}</div>
        </div>
      </div>

      <Panel className="no-print" title="إضافة موظف جديد" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="الرقم الوظيفي"><input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} num`} placeholder="EMP-01" /></Field>
          <Field label="اسم الموظف"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="الاسم الرباعي" /></Field>
          <Field label="المسمى الوظيفي"><input value={role} onChange={(e) => setRole(e.target.value)} className={inputCls} placeholder="محاسب / بائع" /></Field>
          <Field label="القسم"><input value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls} placeholder="المالية / المبيعات" /></Field>
          <Field label="تاريخ التعيين"><input type="date" value={hireDate} onChange={(e) => setHireDate(e.target.value)} className={inputCls} /></Field>
          <Field label={`الراتب الأساسي (${baseSym})`}><input type="number" min="0" step="any" value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
          <Field label={`البدلات (${baseSym})`}><input type="number" min="0" step="any" value={allowances} onChange={(e) => setAllowances(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label={`الاستقطاعات الثابتة (${baseSym})`}><input type="number" min="0" step="any" value={deductions} onChange={(e) => setDeductions(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="رقم الهاتف"><input value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
          <Field label="مركز التكلفة (يُوزَّع في القيد)">
            <select value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className={inputCls}>
              <option value="">بدون</option>
              {activeCostCenters.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex justify-end">
          <Btn variant="primary" onClick={submitAdd}><Plus size={15} /> إضافة الموظف</Btn>
        </div>
      </Panel>

      <Panel className="no-print" title="توليد مسيّر رواتب شهري (استحقاق مع بنود متغيرة)" icon={<FileText size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="شهر الرواتب"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="تاريخ القيد"><input type="date" value={accrualDate} onChange={(e) => setAccrualDate(e.target.value)} className={inputCls} /></Field>
          <div className="rounded-md border border-line bg-navy-50/60 px-4 py-2 text-sm">
            <span className="text-muted">صافي المسيّر ({activeEmps.length} موظف): </span>
            <b className="num text-navy-900">{money(previewNet)}</b>
          </div>
          <Btn disabled={activeEmps.length === 0 || periodExists} onClick={() => setAdjOpen(true)}>تخصيص بنود الشهر</Btn>
          <Btn variant="primary" disabled={activeEmps.length === 0 || periodExists} onClick={runAccrual}>
            اعتماد وترحيل الاستحقاق (5201 / 2102)
          </Btn>
        </div>
        {periodExists && (
          <p className="text-xs font-bold text-warn">تم إنشاء مسيّر رواتب نشط لشهر {period} بالفعل.</p>
        )}
        <p className="text-[11px] text-muted">يُقسّم القيد المحاسبي تلقائياً حسب مراكز التكلفة المسندة للموظفين على حساب الرواتب والأجور (5201) مقابل الرواتب المستحقة (2102).</p>
      </Panel>

      <Panel title={`سجل الموظفين (${filteredEmps.length})`} icon={<UserCog size={16} className="text-blue-mid" />}>
        <div className="no-print flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} className={`${inputCls} h-9 ps-8`} placeholder="بحث بالرقم الوظيفي، الاسم، المسمى، أو القسم…" />
          </div>
          <div className="w-full sm:w-40 shrink-0">
            <select value={empStatus} onChange={(e) => setEmpStatus(e.target.value as "all" | "active" | "inactive")} className={`${inputCls} h-9`}>
              <option value="all">كل الحالات</option>
              <option value="active">نشط</option>
              <option value="inactive">موقوف</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-line md:hidden">
          {filteredEmps.map((emp) => {
            const line = computePayrollLine(emp);
            return (
              <div key={emp.id} className="space-y-1.5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="num font-bold text-blue-mid" dir="ltr">{emp.code}</span>
                  <Badge tone={emp.active ? "green" : "gray"}>{emp.active ? "نشط" : "موقوف"}</Badge>
                </div>
                <div className="font-bold text-navy-900">{emp.name}</div>
                <div className="text-[11px] text-muted">{emp.role || "—"}{emp.department ? ` · ${emp.department}` : ""}</div>
                <div className="grid grid-cols-2 gap-1 text-[11px]">
                  <span className="text-muted">الأساسي: <b className="num text-ink">{money(line.baseSalary)}</b></span>
                  <span className="text-muted">البدلات: <b className="num text-ok">{money(line.allowances)}</b></span>
                  <span className="text-muted">الاستقطاعات: <b className="num text-bad">{money(line.deductions)}</b></span>
                  <span className="text-muted">الصافي: <b className="num text-navy-900">{money(line.net)}</b></span>
                </div>
                <div className="flex justify-end gap-1 pt-1">
                  <Btn size="sm" variant="ghost" onClick={() => openEdit(emp)} title="تعديل"><Pencil size={14} /></Btn>
                  <Btn size="sm" variant="ghost" onClick={() => {
                    const res = setEmployeeActive(emp.id, !emp.active);
                    if (!res.ok) toast("error", "تعذر التحديث", res.error);
                  }} title={emp.active ? "إيقاف" : "تفعيل"}><Power size={14} className={emp.active ? "text-bad" : "text-ok"} /></Btn>
                </div>
              </div>
            );
          })}
          {filteredEmps.length === 0 && <div className="p-8 text-center text-xs text-muted">لا يوجد موظفون مطابقون.</div>}
        </div>

        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5 text-start">الرقم</th>
                <th className="px-3 py-2.5 text-start">الموظف</th>
                <th className="px-3 py-2.5 text-start">القسم</th>
                <th className="px-3 py-2.5 text-end">الأساسي</th>
                <th className="px-3 py-2.5 text-end">البدلات</th>
                <th className="px-3 py-2.5 text-end">الاستقطاعات</th>
                <th className="px-3 py-2.5 text-end">الصافي</th>
                <th className="px-3 py-2.5 text-center">الحالة / إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredEmps.map((emp) => {
                const line = computePayrollLine(emp);
                return (
                  <tr key={emp.id} className="border-t border-line hover:bg-blue-soft/30">
                    <td className="num px-3 py-2.5 font-bold text-blue-mid" dir="ltr">{emp.code}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-navy-900">{emp.name}</div>
                      <div className="text-[11px] text-muted">{emp.role || "—"}{emp.phone ? ` · ${emp.phone}` : ""}</div>
                    </td>
                    <td className="px-3 py-2.5">{emp.department || "—"}</td>
                    <td className="num px-3 py-2.5 text-end">{money(line.baseSalary)}</td>
                    <td className="num px-3 py-2.5 text-end text-ok">{money(line.allowances)}</td>
                    <td className="num px-3 py-2.5 text-end text-bad">{money(line.deductions)}</td>
                    <td className="num px-3 py-2.5 text-end font-bold text-navy-900">{money(line.net)}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <Badge tone={emp.active ? "green" : "gray"}>{emp.active ? "نشط" : "موقوف"}</Badge>
                        <Btn className="no-print" size="sm" variant="ghost" onClick={() => openEdit(emp)} title="تعديل"><Pencil size={14} /></Btn>
                        <Btn className="no-print" size="sm" variant="ghost" onClick={() => {
                          const res = setEmployeeActive(emp.id, !emp.active);
                          if (!res.ok) toast("error", "تعذر التحديث", res.error);
                        }} title={emp.active ? "إيقاف" : "تفعيل"}><Power size={14} className={emp.active ? "text-bad" : "text-ok"} /></Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredEmps.length === 0 && (
                <tr><td colSpan={8} className="p-8 text-center text-muted">لا يوجد موظفون مطابقون.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title={`مسيّرات الرواتب الشهرية (${filteredRuns.length})`}
        icon={<Banknote size={16} className="text-blue-mid" />}
        actions={<Btn className="no-print" size="sm" onClick={exportRunsCsv} disabled={filteredRuns.length === 0}><Download size={13} /> تصدير المسيّرات</Btn>}
      >
        <div className="no-print flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={runSearch} onChange={(e) => setRunSearch(e.target.value)} className={`${inputCls} h-9 ps-8`} placeholder="بحث بالشهر أو التاريخ…" />
          </div>
          <div className="w-full sm:w-40 shrink-0">
            <select value={runStatus} onChange={(e) => setRunStatus(e.target.value as "all" | PayrollRun["status"])} className={`${inputCls} h-9`}>
              <option value="all">كل الحالات</option>
              <option value="posted">مستحق</option>
              <option value="partial">صرف جزئي</option>
              <option value="paid">مصروف</option>
              <option value="reversed">معكوس</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-line md:hidden">
          {filteredRuns.map((run) => {
            const meta = RUN_STATUS[run.status];
            return (
              <div key={run.id} className="space-y-1.5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="num font-bold text-navy-900">{run.period}</span>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                  <span>{fmtDate(run.date)} · {run.lines.length} موظف</span>
                  <span className="num font-extrabold text-navy-900">{money(run.totalNet)}</span>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                  <Btn size="sm" onClick={() => setViewingRun(run)}><Printer size={13} /> كشف</Btn>
                  <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: run.accrualEntryId })}>قيد</Btn>
                  {(run.status === "posted" || run.status === "partial") && (
                    <Btn size="sm" variant="success" onClick={() => { setPaying({ run }); setPayDate(localISODate()); }}>صرف المتبقي</Btn>
                  )}
                  {run.status === "posted" && (
                    <Btn size="sm" variant="ghost" onClick={() => handleReverseRun(run)} title="عكس المسيّر"><RotateCcw size={13} className="text-bad" /></Btn>
                  )}
                </div>
              </div>
            );
          })}
          {filteredRuns.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد مسيّرات مطابقة.</div>}
        </div>
        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5 text-start">الشهر</th>
                <th className="px-3 py-2.5 text-start">التاريخ</th>
                <th className="px-3 py-2.5 text-center">الموظفين</th>
                <th className="px-3 py-2.5 text-end">الإجمالي</th>
                <th className="px-3 py-2.5 text-end">الاستقطاعات</th>
                <th className="px-3 py-2.5 text-end">الصافي</th>
                <th className="px-3 py-2.5 text-center">الحالة</th>
                <th className="no-print px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredRuns.map((run) => {
                const meta = RUN_STATUS[run.status];
                return (
                  <tr key={run.id} className="border-t border-line hover:bg-blue-soft/30">
                    <td className="num px-3 py-2.5 font-bold text-navy-900">{run.period}</td>
                    <td className="num px-3 py-2.5 text-xs">{fmtDate(run.date)}</td>
                    <td className="num px-3 py-2.5 text-center">{run.lines.length}</td>
                    <td className="num px-3 py-2.5 text-end">{money(run.totalGross)}</td>
                    <td className="num px-3 py-2.5 text-end text-bad">{money(run.totalDeductions)}</td>
                    <td className="num px-3 py-2.5 text-end font-bold">{money(run.totalNet)}</td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </td>
                    <td className="no-print px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <Btn size="sm" onClick={() => setViewingRun(run)}><Printer size={13} /> كشف</Btn>
                        <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: run.accrualEntryId })}>قيد الاستحقاق</Btn>
                        {(run.status === "posted" || run.status === "partial") && (
                          <Btn size="sm" variant="success" onClick={() => { setPaying({ run }); setPayDate(localISODate()); }}>صرف</Btn>
                        )}
                        {run.status === "posted" && (
                          <Btn size="sm" variant="ghost" onClick={() => handleReverseRun(run)} title="عكس/إلغاء المسيّر"><RotateCcw size={14} className="text-bad" /></Btn>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredRuns.length === 0 && (
                <tr><td colSpan={8} className="p-8 text-center text-muted">لا توجد مسيّرات رواتب مطابقة.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {adjOpen && (
        <Modal
          title={`تخصيص بنود مسيّر شهر ${period}`}
          subtitle="أضف الإضافي، المكافآت، الغياب، أو استقطاع السلف لهذا الشهر فقط دون تعديل بطاقة الموظف الدائمة."
          onClose={() => setAdjOpen(false)}
          size="lg"
          footer={<><Btn onClick={() => setAdjOpen(false)}>إغلاق</Btn><Btn variant="primary" onClick={runAccrual}>اعتماد وترحيل المسيّر ({money(previewNet)})</Btn></>}
        >
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs">
              <thead className="bg-navy-50 font-bold">
                <tr>
                  <th className="p-2 text-start">الموظف</th>
                  <th className="p-2 text-center">إضافي</th>
                  <th className="p-2 text-center">مكافأة</th>
                  <th className="p-2 text-center">خصم غياب</th>
                  <th className="p-2 text-center">استقطاع سلفة</th>
                  <th className="p-2 text-start">ملاحظة</th>
                  <th className="p-2 text-end">الصافي</th>
                </tr>
              </thead>
              <tbody>
                {activeEmps.map((emp, idx) => {
                  const adj = adjustments[emp.id];
                  const line = previewLines[idx];
                  return (
                    <tr key={emp.id} className="border-t border-line">
                      <td className="p-2 font-bold">{emp.name}</td>
                      <td className="p-1.5"><input type="number" min="0" value={adj?.overtime ?? ""} onChange={(e) => setEmpAdj(emp.id, "overtime", e.target.value)} className={`${inputCls} h-8 w-20 num`} placeholder="0" /></td>
                      <td className="p-1.5"><input type="number" min="0" value={adj?.bonus ?? ""} onChange={(e) => setEmpAdj(emp.id, "bonus", e.target.value)} className={`${inputCls} h-8 w-20 num`} placeholder="0" /></td>
                      <td className="p-1.5"><input type="number" min="0" value={adj?.absenceDeduction ?? ""} onChange={(e) => setEmpAdj(emp.id, "absenceDeduction", e.target.value)} className={`${inputCls} h-8 w-20 num`} placeholder="0" /></td>
                      <td className="p-1.5"><input type="number" min="0" value={adj?.advanceDeduction ?? ""} onChange={(e) => setEmpAdj(emp.id, "advanceDeduction", e.target.value)} className={`${inputCls} h-8 w-20 num`} placeholder="0" /></td>
                      <td className="p-1.5"><input value={adj?.note ?? ""} onChange={(e) => setEmpAdj(emp.id, "note", e.target.value)} className={`${inputCls} h-8 min-w-[120px]`} placeholder="سبب التعديل…" /></td>
                      <td className="num p-2 text-end font-bold text-navy-900">{money(line.net)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {editing && (
        <Modal title={`تعديل الموظف: ${editing.code}`} onClose={() => setEditing(null)} size="md"
          footer={<><Btn onClick={() => setEditing(null)}>إلغاء</Btn><Btn variant="primary" onClick={submitEdit}>حفظ</Btn></>}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="الاسم"><input value={editPatch.name} onChange={(e) => setEditPatch((p) => ({ ...p, name: e.target.value }))} className={inputCls} /></Field>
            <Field label="المسمى الوظيفي"><input value={editPatch.role} onChange={(e) => setEditPatch((p) => ({ ...p, role: e.target.value }))} className={inputCls} /></Field>
            <Field label="القسم"><input value={editPatch.department} onChange={(e) => setEditPatch((p) => ({ ...p, department: e.target.value }))} className={inputCls} /></Field>
            <Field label="تاريخ التعيين"><input type="date" value={editPatch.hireDate} onChange={(e) => setEditPatch((p) => ({ ...p, hireDate: e.target.value }))} className={inputCls} /></Field>
            <Field label={`الراتب الأساسي (${baseSym})`}><input type="number" min="0" step="any" value={editPatch.baseSalary} onChange={(e) => setEditPatch((p) => ({ ...p, baseSalary: e.target.value }))} className={`${inputCls} num`} /></Field>
            <Field label={`البدلات (${baseSym})`}><input type="number" min="0" step="any" value={editPatch.allowances} onChange={(e) => setEditPatch((p) => ({ ...p, allowances: e.target.value }))} className={`${inputCls} num`} /></Field>
            <Field label={`الاستقطاعات (${baseSym})`}><input type="number" min="0" step="any" value={editPatch.deductions} onChange={(e) => setEditPatch((p) => ({ ...p, deductions: e.target.value }))} className={`${inputCls} num`} /></Field>
            <Field label="رقم الهاتف"><input value={editPatch.phone} onChange={(e) => setEditPatch((p) => ({ ...p, phone: e.target.value }))} className={`${inputCls} num`} dir="ltr" /></Field>
            <Field label="مركز التكلفة" className="sm:col-span-2">
              <select value={editPatch.costCenter} onChange={(e) => setEditPatch((p) => ({ ...p, costCenter: e.target.value }))} className={inputCls}>
                <option value="">بدون</option>
                {activeCostCenters.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {paying && (
        <Modal
          title={paying.employeeIds?.length === 1 ? `صرف راتب موظف — شهر ${paying.run.period}` : `صرف مسيّر رواتب شهر ${paying.run.period}`}
          onClose={() => setPaying(null)}
          size="sm"
          footer={<><Btn onClick={() => setPaying(null)}>إلغاء</Btn><Btn variant="success" onClick={confirmPay}>تأكيد الصرف وترحيل القيد</Btn></>}
        >
          <div className="space-y-3">
            <div className="rounded-lg border border-line bg-navy-50/60 p-3 text-sm">
              المبلغ المطلوب صرفه: <b className="num text-navy-900">{money(payTargetTotal)}</b>
            </div>
            <Field label="تاريخ الصرف"><input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputCls} /></Field>
            <Field label="حساب الصرف (صندوق / بنك)">
              <select value={payAccount} onChange={(e) => setPayAccount(e.target.value)} className={inputCls}>
                {baseCashAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} – {a.name} (متاح: {fmtNum(accountOriginalBalance(entries, a.code, company.baseCurrency), baseDec)} {baseSym})
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {viewingRun && (
        <Modal
          title={`كشف رواتب شهر ${viewingRun.period}`}
          subtitle={`تاريخ الاستحقاق: ${fmtDate(viewingRun.date)} · ${RUN_STATUS[viewingRun.status].label}`}
          onClose={() => setViewingRun(null)}
          size="lg"
          headerExtra={<Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>}
        >
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                <tr>
                  <th className="px-3 py-2 text-start">الرقم</th>
                  <th className="px-3 py-2 text-start">الموظف</th>
                  <th className="px-3 py-2 text-end">الأساسي</th>
                  <th className="px-3 py-2 text-end">الإجمالي</th>
                  <th className="px-3 py-2 text-end">الاستقطاعات</th>
                  <th className="px-3 py-2 text-end">الصافي</th>
                  <th className="px-3 py-2 text-center">الحالة</th>
                  <th className="no-print px-3 py-2 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {viewingRun.lines.map((l) => (
                  <tr key={l.employeeId} className="border-t border-line">
                    <td className="num px-3 py-2 text-xs" dir="ltr">{l.code}</td>
                    <td className="px-3 py-2">
                      <div className="font-bold">{l.name}</div>
                      {l.note && <div className="text-[11px] text-muted">{l.note}</div>}
                    </td>
                    <td className="num px-3 py-2 text-end">{money(l.baseSalary)}</td>
                    <td className="num px-3 py-2 text-end">{money(l.gross)}</td>
                    <td className="num px-3 py-2 text-end text-bad">{money(l.deductions)}</td>
                    <td className="num px-3 py-2 text-end font-bold">{money(l.net)}</td>
                    <td className="px-3 py-2 text-center">{l.paid ? <Badge tone="green">مصروف</Badge> : <Badge tone="amber">مستحق</Badge>}</td>
                    <td className="no-print px-3 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <Btn size="sm" variant="ghost" onClick={() => setPayslip({ run: viewingRun, line: l })} title="قسيمة راتب مفردة"><Printer size={13} /></Btn>
                        {!l.paid && viewingRun.status !== "reversed" && (
                          <Btn size="sm" variant="success" onClick={() => { setPaying({ run: viewingRun, employeeIds: [l.employeeId] }); setPayDate(localISODate()); }}>صرف</Btn>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 border-navy-200 bg-navy-50/60 font-extrabold">
                  <td colSpan={3} className="px-3 py-2">الإجمالي</td>
                  <td className="num px-3 py-2 text-end">{money(viewingRun.totalGross)}</td>
                  <td className="num px-3 py-2 text-end text-bad">{money(viewingRun.totalDeductions)}</td>
                  <td className="num px-3 py-2 text-end">{money(viewingRun.totalNet)}</td>
                  <td colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {payslip && (
        <Modal
          title={`قسيمة راتب — ${payslip.line.name}`}
          subtitle={`شهر ${payslip.run.period} • الرقم الوظيفي: ${payslip.line.code}`}
          onClose={() => setPayslip(null)}
          size="sm"
          headerExtra={<Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة القسيمة</Btn>}
        >
          <div className="space-y-2.5 text-sm">
            <div className="rounded-lg border border-line bg-slate-50 p-3 text-center">
              <div className="font-extrabold text-navy-900">{company.name}</div>
              <div className="text-xs text-muted">قسيمة راتب شهر {payslip.run.period}</div>
            </div>
            <div className="flex justify-between"><span>الراتب الأساسي</span><b className="num">{money(payslip.line.baseSalary)}</b></div>
            <div className="flex justify-between"><span>البدلات</span><b className="num text-ok">{money(payslip.line.allowances)}</b></div>
            {(payslip.line.overtime ?? 0) > 0 && <div className="flex justify-between"><span>العمل الإضافي</span><b className="num text-ok">{money(payslip.line.overtime!)}</b></div>}
            {(payslip.line.bonus ?? 0) > 0 && <div className="flex justify-between"><span>المكافآت</span><b className="num text-ok">{money(payslip.line.bonus!)}</b></div>}
            <div className="flex justify-between border-t border-line pt-1"><span>الاستقطاعات (شاملة الغياب والسلف)</span><b className="num text-bad">-{money(payslip.line.deductions)}</b></div>
            <div className="flex justify-between border-t-2 border-navy-200 pt-2 text-base font-extrabold text-navy-900">
              <span>صافي المستحق</span>
              <span className="num">{money(payslip.line.net)}</span>
            </div>
            {payslip.line.note && <div className="rounded bg-slate-50 p-2 text-xs text-muted"><b>ملاحظة:</b> {payslip.line.note}</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}
