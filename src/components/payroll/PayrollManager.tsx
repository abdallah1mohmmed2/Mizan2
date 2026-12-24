"use client";

import { useMemo, useState } from "react";
import { Banknote, Download, FileText, Pencil, Plus, Power, Printer, UserCog } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { accountBalance, accountOriginalBalance } from "@/lib/accounting";
import { computePayrollLine } from "@/lib/operations-erp";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtDate, fmtNum, localISODate } from "@/lib/format";
import type { Employee, PayrollRun } from "@/lib/demo-data";

export function PayrollManager() {
  const { employees, payrollRuns, costCenters, accounts, entries, company, money, addEmployee, updateEmployee, setEmployeeActive, postPayrollAccrual, payPayrollRun, openModal, toast } = useApp();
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

  const [editing, setEditing] = useState<Employee | null>(null);
  const [editPatch, setEditPatch] = useState({ name: "", role: "", department: "", hireDate: "", baseSalary: "", allowances: "", deductions: "", phone: "", costCenter: "" });

  const [paying, setPaying] = useState<PayrollRun | null>(null);
  const [payDate, setPayDate] = useState(localISODate);
  const [payAccount, setPayAccount] = useState(() => baseCashAccounts[0]?.code ?? "1101");

  const [viewingRun, setViewingRun] = useState<PayrollRun | null>(null);

  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const baseDec = CURRENCIES[company.baseCurrency].dec;

  const activeEmps = employees.filter((e) => e.active);
  const previewLines = useMemo(() => activeEmps.map(computePayrollLine), [activeEmps]);
  const previewNet = previewLines.reduce((s, l) => s + l.net, 0);
  const accruedSalariesBal = accountBalance(entries, "2102");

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
    setCode("");
    setName("");
    setRole("");
    setDepartment("");
    setBaseSalary("");
    setAllowances("0");
    setDeductions("0");
    setPhone("");
    setCostCenter("");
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
    const res = postPayrollAccrual(period, accrualDate);
    if (!res.ok) { toast("error", "تعذر ترحيل مسيّر الرواتب", res.error); return; }
    toast("success", "تم اعتماد مسيّر الرواتب وترحيل الاستحقاق", `رقم القيد ${res.entryNo} – الصافي ${money(res.run?.totalNet ?? 0)}`);
  };

  const confirmPay = () => {
    if (!paying) return;
    const res = payPayrollRun(paying.id, payDate, payAccount);
    if (!res.ok) { toast("error", "تعذر صرف الرواتب", res.error); return; }
    toast("success", "تم صرف الرواتب وترحيل القيد", `رقم القيد ${res.entryNo}`);
    setPaying(null);
  };

  const exportCsv = () => {
    downloadCsv(
      `employees-${localISODate()}.csv`,
      ["الرقم الوظيفي", "الموظف", "المسمى", "القسم", "تاريخ التعيين", `الأساسي (${baseSym})`, `البدلات (${baseSym})`, `الاستقطاعات (${baseSym})`, `الصافي (${baseSym})`, "الحالة"],
      employees.map((e) => {
        const line = computePayrollLine(e);
        return [
          e.code, e.name, e.role, e.department, e.hireDate,
          fmtNum(line.baseSalary, baseDec), fmtNum(line.allowances, baseDec), fmtNum(line.deductions, baseDec), fmtNum(line.net, baseDec),
          e.active ? "نشط" : "موقوف",
        ];
      }),
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">الموارد والأصول / <span className="font-bold text-navy-800">الموظفون والرواتب</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الموظفون والرواتب</h1>
          <p className="text-xs text-muted">إدارة بيانات الموظفين وتوليد مسيّر الرواتب الشهري وترحيل قيد الاستحقاق (5201 / 2102) ثم الصرف (2102 / الصندوق أو البنك).</p>
        </div>
        <Btn onClick={exportCsv} disabled={employees.length === 0}><Download size={15} /> تصدير CSV</Btn>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">الموظفون النشطون</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{activeEmps.length}</div>
          <div className="mt-1 text-[11px] text-muted">الإجمالي: {employees.length}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">صافي الرواتب الشهري المتوقع</div>
          <div className="num mt-1 text-2xl font-extrabold text-navy-900">{money(previewNet)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">رصيد الرواتب المستحقة (2102)</div>
          <div className="num mt-1 text-2xl font-extrabold text-warn">{money(accruedSalariesBal)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-4">
          <div className="text-xs text-muted">المسيّرات المرحّلة</div>
          <div className="num mt-1 text-2xl font-extrabold text-ok">{payrollRuns.length}</div>
        </div>
      </div>

      <Panel title="إضافة موظف جديد" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="الرقم الوظيفي"><input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} num`} placeholder="EMP-01" /></Field>
          <Field label="اسم الموظف"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="الاسم الرباعي" /></Field>
          <Field label="المسمى الوظيفي"><input value={role} onChange={(e) => setRole(e.target.value)} className={inputCls} placeholder="محاسب / بائع" /></Field>
          <Field label="القسم"><input value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls} placeholder="المالية / المبيعات" /></Field>
          <Field label="تاريخ التعيين"><input type="date" value={hireDate} onChange={(e) => setHireDate(e.target.value)} className={inputCls} /></Field>
          <Field label={`الراتب الأساسي (${baseSym})`}><input type="number" min="0" step="any" value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
          <Field label={`البدلات (${baseSym})`}><input type="number" min="0" step="any" value={allowances} onChange={(e) => setAllowances(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label={`الاستقطاعات (${baseSym})`}><input type="number" min="0" step="any" value={deductions} onChange={(e) => setDeductions(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="رقم الهاتف"><input value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
          <Field label="مركز التكلفة (اختياري)">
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

      <Panel title="توليد مسيّر رواتب شهري (استحقاق)" icon={<FileText size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="شهر الرواتب"><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="تاريخ القيد"><input type="date" value={accrualDate} onChange={(e) => setAccrualDate(e.target.value)} className={inputCls} /></Field>
          <div className="rounded-md border border-line bg-navy-50/60 px-4 py-2 text-sm">
            <span className="text-muted">صافي المسيّر ({activeEmps.length} موظف): </span>
            <b className="num text-navy-900">{money(previewNet)}</b>
          </div>
          <Btn variant="primary" disabled={activeEmps.length === 0 || payrollRuns.some((r) => r.period === period)} onClick={runAccrual}>
            اعتماد وترحيل الاستحقاق (5201 / 2102)
          </Btn>
        </div>
        {payrollRuns.some((r) => r.period === period) && (
          <p className="text-xs font-bold text-warn">تم إنشاء مسيّر رواتب لشهر {period} بالفعل. لا يمكن تكرار نفس الشهر.</p>
        )}
        <p className="text-[11px] text-muted">يُسجَّل القيد المحاسبي بصافي الرواتب المستحق (الأساسي + البدلات − الاستقطاعات) مديناً على حساب الرواتب والأجور (5201) ودائناً على حساب الرواتب المستحقة (2102).</p>
      </Panel>

      <Panel title="سجل الموظفين" icon={<UserCog size={16} className="text-blue-mid" />}>
        <div className="scroll-thin overflow-x-auto">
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
              {employees.map((emp) => {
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
                        <Btn size="sm" variant="ghost" onClick={() => openEdit(emp)} title="تعديل"><Pencil size={14} /></Btn>
                        <Btn size="sm" variant="ghost" onClick={() => {
                          const res = setEmployeeActive(emp.id, !emp.active);
                          if (!res.ok) toast("error", "تعذر التحديث", res.error);
                        }} title={emp.active ? "إيقاف" : "تفعيل"}><Power size={14} className={emp.active ? "text-bad" : "text-ok"} /></Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {employees.length === 0 && (
                <tr><td colSpan={8} className="p-8 text-center text-muted">لا يوجد موظفون مسجلون بعد.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="مسيّرات الرواتب الشهرية" icon={<Banknote size={16} className="text-blue-mid" />}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[780px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5 text-start">الشهر</th>
                <th className="px-3 py-2.5 text-start">التاريخ</th>
                <th className="px-3 py-2.5 text-center">عدد الموظفين</th>
                <th className="px-3 py-2.5 text-end">الإجمالي</th>
                <th className="px-3 py-2.5 text-end">الاستقطاعات</th>
                <th className="px-3 py-2.5 text-end">الصافي</th>
                <th className="px-3 py-2.5 text-center">الحالة</th>
                <th className="px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {payrollRuns.map((run) => (
                <tr key={run.id} className="border-t border-line hover:bg-blue-soft/30">
                  <td className="num px-3 py-2.5 font-bold text-navy-900">{run.period}</td>
                  <td className="num px-3 py-2.5 text-xs">{fmtDate(run.date)}</td>
                  <td className="num px-3 py-2.5 text-center">{run.lines.length}</td>
                  <td className="num px-3 py-2.5 text-end">{money(run.totalGross)}</td>
                  <td className="num px-3 py-2.5 text-end text-bad">{money(run.totalDeductions)}</td>
                  <td className="num px-3 py-2.5 text-end font-bold">{money(run.totalNet)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <Badge tone={run.status === "paid" ? "green" : "amber"}>{run.status === "paid" ? "مصروف" : "مستحق"}</Badge>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-center gap-1.5">
                      <Btn size="sm" onClick={() => setViewingRun(run)}><Printer size={13} /> كشف</Btn>
                      <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: run.accrualEntryId })}>قيد الاستحقاق</Btn>
                      {run.status === "posted" ? (
                        <Btn size="sm" variant="success" onClick={() => { setPaying(run); setPayDate(localISODate()); }}>صرف</Btn>
                      ) : run.paymentEntryId ? (
                        <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: run.paymentEntryId! })}>قيد الصرف</Btn>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {payrollRuns.length === 0 && (
                <tr><td colSpan={8} className="p-8 text-center text-muted">لم يتم اعتماد أي مسيّر رواتب بعد.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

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
        <Modal title={`صرف مسيّر رواتب شهر ${paying.period}`} onClose={() => setPaying(null)} size="sm"
          footer={<><Btn onClick={() => setPaying(null)}>إلغاء</Btn><Btn variant="success" onClick={confirmPay}>تأكيد الصرف وترحيل القيد</Btn></>}>
          <div className="space-y-3">
            <div className="rounded-lg border border-line bg-navy-50/60 p-3 text-sm">
              المبلغ المطلوب صرفه: <b className="num text-navy-900">{money(paying.totalNet)}</b>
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
        <Modal title={`كشف رواتب شهر ${viewingRun.period}`} subtitle={`تاريخ الاستحقاق: ${fmtDate(viewingRun.date)} · ${viewingRun.status === "paid" ? `تم الصرف بتاريخ ${fmtDate(viewingRun.paidAt ?? "")}` : "مستحق الدفع"}`} onClose={() => setViewingRun(null)} size="lg"
          headerExtra={<Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>}>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[600px] text-[13px]">
              <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                <tr>
                  <th className="px-3 py-2 text-start">الرقم</th>
                  <th className="px-3 py-2 text-start">الموظف</th>
                  <th className="px-3 py-2 text-end">الأساسي</th>
                  <th className="px-3 py-2 text-end">البدلات</th>
                  <th className="px-3 py-2 text-end">الإجمالي</th>
                  <th className="px-3 py-2 text-end">الاستقطاعات</th>
                  <th className="px-3 py-2 text-end">الصافي</th>
                </tr>
              </thead>
              <tbody>
                {viewingRun.lines.map((l) => (
                  <tr key={l.employeeId} className="border-t border-line">
                    <td className="num px-3 py-2 text-xs" dir="ltr">{l.code}</td>
                    <td className="px-3 py-2 font-bold">{l.name}</td>
                    <td className="num px-3 py-2 text-end">{money(l.baseSalary)}</td>
                    <td className="num px-3 py-2 text-end">{money(l.allowances)}</td>
                    <td className="num px-3 py-2 text-end">{money(l.gross)}</td>
                    <td className="num px-3 py-2 text-end text-bad">{money(l.deductions)}</td>
                    <td className="num px-3 py-2 text-end font-bold">{money(l.net)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-navy-200 bg-navy-50/60 font-extrabold">
                  <td colSpan={4} className="px-3 py-2">الإجمالي</td>
                  <td className="num px-3 py-2 text-end">{money(viewingRun.totalGross)}</td>
                  <td className="num px-3 py-2 text-end text-bad">{money(viewingRun.totalDeductions)}</td>
                  <td className="num px-3 py-2 text-end">{money(viewingRun.totalNet)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  );
}
