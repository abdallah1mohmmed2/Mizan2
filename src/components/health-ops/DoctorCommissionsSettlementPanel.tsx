"use client";

import { useMemo, useState } from "react";
import { Banknote, Plus, ShieldCheck, Stethoscope, UserCheck } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import type { EntryInput } from "@/lib/accounting";
import type { CurCode } from "@/lib/format";
import type { Party } from "@/lib/demo-data";
import {
  MEDICAL_DEPARTMENTS,
  MEDICAL_DEPARTMENT_MAP,
  buildClinicServiceEntryInput,
  buildDoctorPayoutEntryInput,
  computeClinicInvoiceSplit,
  computeDoctorSettlementReport,
  type ClinicEmrState,
  type MedicalDepartmentType,
} from "@/lib/clinic-emr";

interface Props {
  emr: ClinicEmrState;
  persistEmr: (next: ClinicEmrState) => void;
  parties: Party[];
  baseCurrency: CurCode;
  today: string;
  money: (n: number) => string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function DoctorCommissionsSettlementPanel({
  emr,
  persistEmr,
  parties,
  baseCurrency,
  today,
  money,
  submitEntry,
  toast,
}: Props) {
  // Add Doctor
  const [dName, setDName] = useState("");
  const [dDept, setDDept] = useState<MedicalDepartmentType>(emr.enabledDepartments[0] ?? "dental");
  const [dPct, setDPct] = useState("40");
  const [dPhone, setDPhone] = useState("");

  // Issue Medical Service Invoice
  const [invPatient, setInvPatient] = useState("");
  const [invDocId, setInvDocId] = useState(emr.doctors[0]?.id ?? "");
  const [invService, setInvService] = useState("كشفية استشارية");
  const [invAmount, setInvAmount] = useState("5000");
  const [invInsPct, setInvInsPct] = useState("0");
  const [invInsCompany, setInvInsCompany] = useState("");
  const [invInsPartyId, setInvInsPartyId] = useState("");
  const [invFree, setInvFree] = useState(false);

  // Payout input per doctor
  const [payMap, setPayMap] = useState<Record<string, string>>({});

  const selectedDoc = emr.doctors.find((d) => d.id === invDocId) ?? emr.doctors[0] ?? null;
  const activeDept = selectedDoc?.department ?? emr.enabledDepartments[0] ?? "internal_er";

  const liveSplit = useMemo(
    () =>
      computeClinicInvoiceSplit({
        totalAmount: Number(invAmount) || 0,
        doctorPct: selectedDoc?.commissionPct ?? 0,
        insuranceCoveredPct: Number(invInsPct) || 0,
        isFreeFollowUp: invFree,
      }),
    [invAmount, selectedDoc, invInsPct, invFree],
  );

  const reportRows = useMemo(
    () => computeDoctorSettlementReport(emr.doctors, emr.invoices, emr.payouts),
    [emr.doctors, emr.invoices, emr.payouts],
  );

  const customers = useMemo(
    () => parties.filter((p) => p.active !== false && p.kind === "customer"),
    [parties],
  );

  const addDoctor = () => {
    if (!dName.trim()) {
      toast("warn", "أدخل اسم الطبيب.");
      return;
    }
    const doc = {
      id: makeId("DOC"),
      name: dName.trim(),
      department: dDept,
      commissionPct: Math.min(100, Math.max(0, Number(dPct) || 0)),
      phone: dPhone.trim(),
      active: true,
    };
    persistEmr({ ...emr, doctors: [...emr.doctors, doc] });
    setInvDocId(doc.id);
    setDName("");
    setDPhone("");
    toast("success", `تمت إضافة الطبيب ${doc.name} بنجاح.`);
  };

  const issueInvoice = () => {
    if (!selectedDoc) {
      toast("warn", "أضف طبيباً أولاً.");
      return;
    }
    if (!invPatient.trim()) {
      toast("warn", "أدخل اسم المريض.");
      return;
    }
    const deptName = MEDICAL_DEPARTMENT_MAP[activeDept]?.shortAr ?? activeDept;
    const { entry, split } = buildClinicServiceEntryInput({
      date: today,
      patientName: invPatient.trim(),
      doctorName: selectedDoc.name,
      departmentName: deptName,
      serviceName: invService.trim() || "كشفية",
      totalAmount: Number(invAmount) || 0,
      doctorPct: selectedDoc.commissionPct,
      insuranceCoveredPct: Number(invInsPct) || 0,
      insuranceCompany: invInsCompany.trim(),
      insurancePartyId: invInsPartyId || undefined,
      isFreeFollowUp: invFree,
      cur: baseCurrency,
      rate: 1,
    });

    let entryNo = "FREE";
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل فاتورة الخدمة الطبية.");
        return;
      }
      entryNo = res.entry?.no ?? "JV";
    }

    persistEmr({
      ...emr,
      invoices: [
        {
          id: makeId("MEDINV"),
          date: today,
          patientName: invPatient.trim(),
          doctorId: selectedDoc.id,
          doctorName: selectedDoc.name,
          department: activeDept,
          serviceName: invService.trim() || "كشفية",
          totalAmount: split.totalAmount,
          patientShare: split.patientShare,
          insuranceShare: split.insuranceShare,
          insuranceCompany: invInsCompany.trim(),
          doctorPct: selectedDoc.commissionPct,
          doctorShare: split.doctorShare,
          clinicShare: split.clinicShare,
          isFreeFollowUp: invFree,
          currency: baseCurrency,
          entryNo,
        },
        ...emr.invoices,
      ],
    });
    setInvPatient("");
    toast(
      "success",
      invFree
        ? "تم تسجيل مراجعة مجانية دون أي قيد مالي."
        : `تم إصدار الفاتورة (#${entryNo}) واحتساب نسبة الطبيب (${money(split.doctorShare)}) تلقائياً.`,
    );
  };

  const settleDoctor = (doctorId: string, doctorName: string, netDue: number) => {
    const amt = Number(payMap[doctorId] ?? netDue) || 0;
    if (amt <= 0 || amt > netDue) {
      toast("warn", `أدخل مبلغ صرف صحيحاً لا يتجاوز المتبقي (${money(netDue)}).`);
      return;
    }
    const entry = buildDoctorPayoutEntryInput({
      date: today,
      doctorName,
      amount: amt,
      cur: baseCurrency,
      rate: 1,
      note: "تصفية مستحقات أطباء",
    });
    if (!entry) return;
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل سند الصرف.");
      return;
    }
    persistEmr({
      ...emr,
      payouts: [
        {
          id: makeId("PAY"),
          doctorId,
          doctorName,
          amount: amt,
          currency: baseCurrency,
          date: today,
          entryNo: res.entry?.no,
        },
        ...emr.payouts,
      ],
    });
    setPayMap((p) => ({ ...p, [doctorId]: "" }));
    toast("success", `تم صرف ${money(amt)} للطبيب ${doctorName} (#${res.entry?.no ?? ""}).`);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Issue Service Invoice with Doctor % & Insurance */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <ShieldCheck size={16} className="text-blue-600" />
            إصدار فاتورة خدمة طبية (نسبة الطبيب + التأمين)
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="اسم المريض">
              <input value={invPatient} onChange={(e) => setInvPatient(e.target.value)} className={inputCls} placeholder="اسم المريض..." />
            </Field>
            <Field label="الطبيب المعالج">
              <select value={selectedDoc?.id ?? ""} onChange={(e) => setInvDocId(e.target.value)} className={inputCls}>
                {emr.doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({MEDICAL_DEPARTMENT_MAP[d.department]?.shortAr} — {d.commissionPct}%)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="الخدمة / الإجراء">
              <input value={invService} onChange={(e) => setInvService(e.target.value)} className={inputCls} />
            </Field>
            <Field label="المبلغ الإجمالي">
              <input type="number" min="0" disabled={invFree} value={invAmount} onChange={(e) => setInvAmount(e.target.value)} className={`${inputCls} num font-bold`} />
            </Field>
            <Field label="نسبة تغطية التأمين (%)">
              <input type="number" min="0" max="100" disabled={invFree} value={invInsPct} onChange={(e) => setInvInsPct(e.target.value)} className={`${inputCls} num`} />
            </Field>
            <Field label="شركة التأمين (اختياري)">
              <input value={invInsCompany} onChange={(e) => setInvInsCompany(e.target.value)} className={inputCls} placeholder="اسم شركة التأمين..." />
            </Field>
            {customers.length > 0 && Number(invInsPct) > 0 && (
              <div className="sm:col-span-2">
                <Field label="ربط شركة التأمين بحساب ذمم (1121)">
                  <select value={invInsPartyId} onChange={(e) => setInvInsPartyId(e.target.value)} className={inputCls}>
                    <option value="">قيد تحصيل مباشر بدون ربط طرف</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs font-bold text-navy-900">
            <input type="checkbox" checked={invFree} onChange={(e) => setInvFree(e.target.checked)} />
            مراجعة مجانية (بدون رسوم أو عمولة)
          </label>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-2/50 p-2.5 text-center text-xs sm:grid-cols-4">
            <div><div className="text-[10px] text-muted">يدفع المريض</div><div className="num font-black text-ok">{money(liveSplit.patientShare)}</div></div>
            <div><div className="text-[10px] text-muted">مطالبة التأمين</div><div className="num font-black text-blue-600">{money(liveSplit.insuranceShare)}</div></div>
            <div><div className="text-[10px] text-muted">حصة الطبيب (له)</div><div className="num font-black text-amber-700">{money(liveSplit.doctorShare)}</div></div>
            <div><div className="text-[10px] text-muted">صافي المركز</div><div className="num font-black text-navy-900">{money(liveSplit.clinicShare)}</div></div>
          </div>

          <Btn variant="primary" className="btn-3d-primary w-full justify-center" onClick={issueInvoice}>
            <Plus size={15} /> {invFree ? "تسجيل مراجعة مجانية" : "إصدار وترحيل القيد المزدوج"}
          </Btn>
        </div>

        {/* Add Doctor */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Stethoscope size={16} className="text-emerald-600" />
            إدارة الأطباء ونسب العمولات
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="اسم الطبيب">
              <input value={dName} onChange={(e) => setDName(e.target.value)} className={inputCls} placeholder="د. ..." />
            </Field>
            <Field label="القسم / التخصص">
              <select value={dDept} onChange={(e) => setDDept(e.target.value as MedicalDepartmentType)} className={inputCls}>
                {MEDICAL_DEPARTMENTS.map((dept) => (
                  <option key={dept.id} value={dept.id}>{dept.nameAr}</option>
                ))}
              </select>
            </Field>
            <Field label="نسبة الطبيب (%)">
              <input type="number" min="0" max="100" value={dPct} onChange={(e) => setDPct(e.target.value)} className={`${inputCls} num font-bold`} />
            </Field>
            <Field label="رقم الهاتف">
              <input value={dPhone} onChange={(e) => setDPhone(e.target.value)} className={inputCls} dir="ltr" />
            </Field>
          </div>
          <Btn variant="secondary" className="w-full justify-center" onClick={addDoctor}>
            <Plus size={15} /> إضافة طبيب للقائمة
          </Btn>
          <div className="max-h-40 space-y-1.5 overflow-y-auto pt-1 text-xs">
            {emr.doctors.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl border border-line bg-surface-2/40 px-3 py-2">
                <div>
                  <span className="font-extrabold text-navy-900">{d.name}</span>
                  <span className="mr-2 text-[11px] text-muted">{MEDICAL_DEPARTMENT_MAP[d.department]?.shortAr}</span>
                </div>
                <Badge tone="blue">{d.commissionPct}%</Badge>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Doctor Settlement Report (له / عليه) */}
      <div className="surface-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3.5 text-sm font-extrabold text-navy-900">
          <UserCheck size={16} className="text-amber-600" />
          تقرير تصفية مستحقات الأطباء (له / عليه)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-muted">
              <tr>
                <th className="px-4 py-2.5">الطبيب</th>
                <th className="px-4 py-2.5">التخصص</th>
                <th className="px-4 py-2.5">الحالات</th>
                <th className="px-4 py-2.5">إجمالي الفواتير</th>
                <th className="px-4 py-2.5">المستحق له</th>
                <th className="px-4 py-2.5">المصروف (مسدد)</th>
                <th className="px-4 py-2.5">المتبقي الصافي</th>
                <th className="px-4 py-2.5">صرف وتصفية</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {reportRows.map((r) => (
                <tr key={r.doctorId}>
                  <td className="px-4 py-2.5 font-extrabold text-navy-900">{r.doctorName} <span className="text-[10px] text-muted">({r.commissionPct}%)</span></td>
                  <td className="px-4 py-2.5">{MEDICAL_DEPARTMENT_MAP[r.department]?.shortAr}</td>
                  <td className="num px-4 py-2.5">{r.invoiceCount}</td>
                  <td className="num px-4 py-2.5 font-semibold">{money(r.grossBilled)}</td>
                  <td className="num px-4 py-2.5 font-bold text-emerald-700">{money(r.earnedCommission)}</td>
                  <td className="num px-4 py-2.5 text-muted">{money(r.paidOut)}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={r.netBalanceDue > 0 ? "amber" : "green"}>{money(r.netBalanceDue)}</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    {r.netBalanceDue > 0 ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          className="h-8 w-24 rounded-lg border border-line bg-surface px-2 text-xs font-bold num"
                          value={payMap[r.doctorId] ?? String(r.netBalanceDue)}
                          onChange={(e) => setPayMap((p) => ({ ...p, [r.doctorId]: e.target.value }))}
                        />
                        <Btn size="sm" variant="success" onClick={() => settleDoctor(r.doctorId, r.doctorName, r.netBalanceDue)}>
                          <Banknote size={13} /> صرف
                        </Btn>
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted">مصفّى</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
