"use client";

import { BookOpen, CheckCircle2, GraduationCap, ShieldAlert, Users } from "lucide-react";
import { Badge, Btn } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  DISCOUNT_LABELS,
  buildTrainerPayoutEntryInput,
  buildTuitionReceiptEntryInput,
  computeCourseMetrics,
  computeGuardianSummary,
  computeStudentNetTuition,
  type ServicesOpsState,
} from "@/lib/services-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

interface Props {
  state: ServicesOpsState;
  persist: (next: ServicesOpsState) => void;
  today: string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function SchoolTab({ state, persist, today, submitEntry, toast }: Props) {
  const handleCollectInstallment = (instId: string) => {
    const inst = state.installments.find((i) => i.id === instId);
    if (!inst) return;
    const remaining = round2(inst.amount - inst.paidAmount);
    if (remaining <= 0) return;
    const guardian = state.guardians.find((g) => g.id === inst.guardianId);
    const entry = buildTuitionReceiptEntryInput({
      date: today,
      guardianName: guardian?.guardianName ?? "ولي الأمر",
      studentName: inst.studentName,
      title: inst.title,
      amount: remaining,
      cur: inst.currency,
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل سند الرسوم.");
      return;
    }
    persist({
      ...state,
      installments: state.installments.map((i) =>
        i.id === instId ? { ...i, paidAmount: i.amount } : i,
      ),
    });
    toast("success", `تم تحصيل ${remaining.toLocaleString("en-US")} ${inst.currency} عن ${inst.studentName}.`);
  };

  const handlePayTrainer = (courseId: string) => {
    const course = state.courses.find((c) => c.id === courseId);
    if (!course || course.trainerPaid) return;
    const m = computeCourseMetrics(course);
    if (m.trainerShare <= 0) return;
    const entry = buildTrainerPayoutEntryInput({
      date: today,
      trainerName: course.trainerName,
      courseTitle: course.title,
      amount: m.trainerShare,
      cur: course.currency,
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر صرف مستحقات المدرب.");
      return;
    }
    persist({
      ...state,
      courses: state.courses.map((c) => (c.id === courseId ? { ...c, trainerPaid: true } : c)),
    });
    toast("success", `تم صرف ${m.trainerShare.toLocaleString("en-US")} ${course.currency} للمدرب ${course.trainerName}.`);
  };

  return (
    <div className="space-y-6">
      <section className={`${CARD} p-5`}>
        <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
          <Users className="h-5 w-5 text-blue-600" />
          حسابات أولياء الأمور الموحدة والخصومات (ربط الأخوة)
        </h2>

        <div className="grid gap-4 lg:grid-cols-2">
          {state.guardians.map((g) => {
            const sum = computeGuardianSummary(g, state.installments, today);
            return (
              <article key={g.id} className="rounded-2xl border border-line bg-slate-50/70 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-ink">{g.guardianName}</h3>
                    <p className="text-muted">هاتف: {g.phone} • عدد الأبناء: {g.students.length}</p>
                  </div>
                  {sum.overdueCount > 0 ? (
                    <Badge tone="red"><ShieldAlert className="inline h-3 w-3" /> {sum.overdueCount} أقساط متأخرة</Badge>
                  ) : (
                    <Badge tone="green">منتظم بالسداد</Badge>
                  )}
                </div>

                <div className="mt-3 space-y-2">
                  {g.students.map((st) => {
                    const calc = computeStudentNetTuition(st);
                    return (
                      <div key={st.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-white px-3 py-2">
                        <div>
                          <div className="font-bold text-ink">{st.name} <span className="font-normal text-muted">({st.grade})</span></div>
                          <Badge tone={st.discountType === "none" ? "gray" : "blue"}>
                            {DISCOUNT_LABELS[st.discountType]}{st.discountPct > 0 ? ` (${st.discountPct}%)` : ""}
                          </Badge>
                        </div>
                        <div className="text-left">
                          <div className="font-extrabold text-ink">{calc.netTuition.toLocaleString("en-US")} {g.currency}</div>
                          {calc.discountAmount > 0 && (
                            <div className="text-[11px] text-emerald-700">خصم: {calc.discountAmount.toLocaleString("en-US")} {g.currency}</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white p-2 border border-line/70">
                    <div className="text-muted">صافي السنوي</div>
                    <div className="font-extrabold text-ink">{sum.totalNet.toLocaleString("en-US")} {g.currency}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2 border border-line/70">
                    <div className="text-muted">المدفوع</div>
                    <div className="font-extrabold text-emerald-700">{sum.totalPaid.toLocaleString("en-US")} {g.currency}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2 border border-line/70">
                    <div className="text-muted">متبقي الأقساط</div>
                    <div className="font-extrabold text-rose-700">{sum.totalRemaining.toLocaleString("en-US")} {g.currency}</div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className={`${CARD} p-5`}>
        <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
          <GraduationCap className="h-5 w-5 text-emerald-600" />
          جدول الأقساط الدراسية والمستحقات
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/80 text-muted">
              <tr>
                <th className="px-3 py-2.5">الطالب</th>
                <th className="px-3 py-2.5">البند</th>
                <th className="px-3 py-2.5">الاستحقاق</th>
                <th className="px-3 py-2.5">المبلغ</th>
                <th className="px-3 py-2.5">المتبقي</th>
                <th className="px-3 py-2.5">الحالة / تحصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {state.installments.map((inst) => {
                const rem = round2(inst.amount - inst.paidAmount);
                const overdue = rem > 0 && inst.dueDate < today;
                return (
                  <tr key={inst.id}>
                    <td className="px-3 py-2.5 font-bold text-ink">{inst.studentName}</td>
                    <td className="px-3 py-2.5">{inst.title}</td>
                    <td className="px-3 py-2.5 font-mono">{inst.dueDate}</td>
                    <td className="px-3 py-2.5 font-semibold">{inst.amount.toLocaleString("en-US")} {inst.currency}</td>
                    <td className="px-3 py-2.5 font-extrabold text-rose-700">{rem.toLocaleString("en-US")} {inst.currency}</td>
                    <td className="px-3 py-2.5">
                      {rem <= 0 ? (
                        <Badge tone="green">مسدد بالكامل</Badge>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          {overdue && <Badge tone="red">متأخر</Badge>}
                          <Btn size="sm" variant="primary" onClick={() => handleCollectInstallment(inst.id)}>
                            تحصيل ({rem.toLocaleString("en-US")} {inst.currency})
                          </Btn>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${CARD} p-5`}>
        <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
          <BookOpen className="h-5 w-5 text-indigo-600" />
          الدورات التدريبية وحصص المدربين (بالساعة أو النسبة)
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {state.courses.map((c) => {
            const m = computeCourseMetrics(c);
            return (
              <article key={c.id} className="rounded-2xl border border-line bg-slate-50/70 p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-ink">{c.title}</h3>
                    <p className="text-muted">المدرب: {c.trainerName} • البدء: {c.startDate} • {c.totalHours} ساعة • {c.studentCount} طالب</p>
                  </div>
                  <Badge tone="blue">
                    {c.trainerPayMode === "hourly" ? `${c.trainerRate} ${c.currency} / ساعة` : `${c.trainerRate}% من المحصل`}
                  </Badge>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white p-2 border border-line/70">
                    <div className="text-muted">المحصل</div>
                    <div className="font-extrabold text-emerald-700">{c.paidTotal.toLocaleString("en-US")} {c.currency}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2 border border-line/70">
                    <div className="text-muted">حصة المدرب</div>
                    <div className="font-extrabold text-blue-700">{m.trainerShare.toLocaleString("en-US")} {c.currency}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2 border border-line/70">
                    <div className="text-muted">صافي المعهد</div>
                    <div className="font-extrabold text-ink">{m.netInstituteMargin.toLocaleString("en-US")} {c.currency}</div>
                  </div>
                </div>

                <div className="mt-3 flex justify-end">
                  {c.trainerPaid ? (
                    <Badge tone="green">تم صرف مستحقات المدرب</Badge>
                  ) : (
                    <Btn size="sm" variant="primary" onClick={() => handlePayTrainer(c.id)}>
                      <CheckCircle2 className="h-4 w-4" />
                      صرف حصة المدرب ({m.trainerShare.toLocaleString("en-US")} {c.currency})
                    </Btn>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
