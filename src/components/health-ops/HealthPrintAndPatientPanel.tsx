"use client";

import { useMemo, useState } from "react";
import { FileText, FlaskConical, Printer, Search, UserCheck } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { fmtDate } from "@/lib/format";
import type { JEntry } from "@/lib/demo-data";
import type { HealthcareOpsState } from "@/lib/healthcare-ops";
import { appendPrintArchiveEntry, incrementPrintArchiveReprint } from "@/lib/print-archive";
import { PrintArchiveSection } from "@/components/shared/PrintArchiveSection";

interface Props {
  companyId: string;
  state: HealthcareOpsState;
  entries: JEntry[];
  companyName: string;
  today: string;
  money: (n: number) => string;
}

type PrintDoc =
  | { kind: "rx"; patientName: string; doctorName: string; date: string; notes: string; items: { drug: string; dose: string }[] }
  | { kind: "lab"; patientName: string; phone: string; doctorName: string; date: string; tests: { name: string; result: string; refRange: string; flag: string }[] };

export function HealthPrintAndPatientPanel({ companyId, state, entries, companyName, today, money }: Props) {
  const [search, setSearch] = useState("");
  const [selectedName, setSelectedName] = useState<string>("");
  const [printDoc, setPrintDoc] = useState<PrintDoc | null>(null);
  const [activeArchiveId, setActiveArchiveId] = useState<string | null>(null);

  // Quick printable Rx composer
  const [rxPatient, setRxPatient] = useState("");
  const [rxDoctor, setRxDoctor] = useState("");
  const [rxDrug1, setRxDrug1] = useState("");
  const [rxDose1, setRxDose1] = useState("قرص كل 8 ساعات بعد الأكل لمدة 5 أيام");
  const [rxDrug2, setRxDrug2] = useState("");
  const [rxDose2, setRxDose2] = useState("");
  const [rxNotes, setRxNotes] = useState("");

  // Quick printable Lab Result composer
  const [labPatient, setLabPatient] = useState("");
  const [labDoctor, setLabDoctor] = useState("");
  const [labTest1, setLabTest1] = useState("CBC - صورة دم كاملة");
  const [labRes1, setLabRes1] = useState("طبيعي");
  const [labRef1, setLabRef1] = useState("WBC 4.5-11 / Hb 12-16");
  const [labFlag1, setLabFlag1] = useState("طبيعي");

  // Unified central patient directory merged from ALL health submodules
  const unifiedPatients = useMemo(() => {
    const names = new Map<string, { name: string; phone: string; visits: number; labs: number; plans: number; rxCount: number; totalPlanCost: number; totalPlanPaid: number; linkedEntries: JEntry[] }>();
    const touch = (rawName: string, phone = "") => {
      const clean = rawName.trim();
      if (!clean) return null;
      const key = clean.toLowerCase();
      if (!names.has(key)) {
        names.set(key, { name: clean, phone, visits: 0, labs: 0, plans: 0, rxCount: 0, totalPlanCost: 0, totalPlanPaid: 0, linkedEntries: [] });
      }
      const rec = names.get(key)!;
      if (phone && !rec.phone) rec.phone = phone;
      return rec;
    };

    for (const q of state.appointments ?? []) {
      const r = touch(q.patientName);
      if (r) r.visits += 1;
    }
    for (const s of state.labSamples ?? []) {
      const r = touch(s.patientName, s.phone);
      if (r) r.labs += 1;
    }
    for (const tp of state.treatmentPlans ?? []) {
      const r = touch(tp.patientName);
      if (r) {
        r.plans += 1;
        r.totalPlanCost += Number(tp.totalCost) || 0;
        r.totalPlanPaid += Number(tp.paidAmount) || 0;
      }
    }
    for (const rx of state.opticalRx ?? []) {
      const r = touch(rx.customerName, rx.phone);
      if (r) r.rxCount += 1;
    }
    for (const p of state.patients ?? []) {
      touch(p.name, p.phone);
    }

    // Link real posted ERP journal entries/invoices by patient name
    for (const r of names.values()) {
      const nLower = r.name.toLowerCase();
      r.linkedEntries = entries.filter(
        (e) => e.status === "posted" && (e.desc.toLowerCase().includes(nLower) || e.lines.some((l) => (l.memo ?? "").toLowerCase().includes(nLower))),
      );
    }

    return Array.from(names.values());
  }, [state, entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return unifiedPatients;
    return unifiedPatients.filter((p) => p.name.toLowerCase().includes(q) || p.phone.includes(q));
  }, [unifiedPatients, search]);

  const activePatient = filtered.find((p) => p.name === selectedName) ?? filtered[0] ?? null;

  const openPrintRx = (patientName?: string) => {
    const pName = (patientName ?? rxPatient).trim() || "مريض";
    const items = [
      rxDrug1.trim() ? { drug: rxDrug1.trim(), dose: rxDose1.trim() } : null,
      rxDrug2.trim() ? { drug: rxDrug2.trim(), dose: rxDose2.trim() } : null,
    ].filter((x): x is { drug: string; dose: string } => Boolean(x));
    const docItems = items.length ? items : [{ drug: "حسب الفحص السريري", dose: rxDose1.trim() }];
    const doctorName = rxDoctor.trim() || "الطبيب المعالج";
    const notes = rxNotes.trim();
    const archived = appendPrintArchiveEntry(companyId, {
      kind: "rx",
      subjectName: pName,
      date: today,
      companyName,
      payload: { kind: "rx", data: { patientName: pName, doctorName, notes, items: docItems } },
    });
    setActiveArchiveId(archived.id);
    setPrintDoc({
      kind: "rx",
      patientName: pName,
      doctorName,
      date: today,
      notes,
      items: docItems,
    });
  };

  const openPrintLab = (patientName?: string, phone = "", testOverride?: string) => {
    const pName = (patientName ?? labPatient).trim() || "مراجع";
    const doctorName = labDoctor.trim() || "—";
    const tests = [{ name: testOverride || labTest1.trim() || "تحليل مخبري", result: labRes1.trim() || "—", refRange: labRef1.trim() || "—", flag: labFlag1 }];
    const archived = appendPrintArchiveEntry(companyId, {
      kind: "lab",
      subjectName: pName,
      date: today,
      companyName,
      payload: { kind: "lab", data: { patientName: pName, phone, doctorName, tests } },
    });
    setActiveArchiveId(archived.id);
    setPrintDoc({
      kind: "lab",
      patientName: pName,
      phone,
      doctorName,
      date: today,
      tests,
    });
  };

  return (
    <div className="space-y-4">
      {/* Unified Central Patient File */}
      <div className="surface-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <UserCheck size={16} className="text-blue-600" /> ملف المريض الموحد (الزيارات + التحاليل + الأقساط + الفواتير)
            </h2>
            <p className="mt-0.5 text-[11px] text-muted">سجل مركزي يربط بيانات المريض بالقيود والفواتير المرحّلة وخطط العلاج.</p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم المريض أو الجوال..."
              className={`${inputCls} pr-9`}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
            لا توجد ملفات مرضى بعد — أضف مريضاً أو موعداً أو عينة في التبويبات الأخرى لتظهر هنا موحدة.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[280px_1fr]">
            <div className="max-h-72 space-y-1.5 overflow-y-auto pl-1">
              {filtered.map((p) => {
                const isSel = activePatient?.name === p.name;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => setSelectedName(p.name)}
                    className={`w-full rounded-xl border p-2.5 text-right text-xs transition ${
                      isSel ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30" : "border-line bg-surface-2/40 hover:border-blue-300"
                    }`}
                  >
                    <div className="font-extrabold text-navy-900">{p.name}</div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-muted">
                      {p.phone && <span dir="ltr">{p.phone}</span>}
                      <span>• {p.visits} زيارة</span>
                      <span>• {p.labs} تحليل</span>
                      <span>• {p.linkedEntries.length} فاتورة/قيد</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {activePatient && (
              <div className="rounded-2xl border border-line bg-surface-2/30 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                  <div>
                    <div className="text-sm font-black text-navy-900">{activePatient.name}</div>
                    <div className="text-[11px] text-muted" dir="ltr">{activePatient.phone || "بدون رقم جوال"}</div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Btn size="sm" onClick={() => openPrintRx(activePatient.name)}>
                      <Printer size={13} /> طباعة روشتة
                    </Btn>
                    <Btn size="sm" onClick={() => openPrintLab(activePatient.name, activePatient.phone)}>
                      <FlaskConical size={13} /> طباعة تقرير تحاليل
                    </Btn>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl bg-surface p-2.5 text-center border border-line">
                    <div className="text-[10px] text-muted">الزيارات</div>
                    <div className="num text-base font-black text-navy-900">{activePatient.visits}</div>
                  </div>
                  <div className="rounded-xl bg-surface p-2.5 text-center border border-line">
                    <div className="text-[10px] text-muted">التحاليل</div>
                    <div className="num text-base font-black text-blue-600">{activePatient.labs}</div>
                  </div>
                  <div className="rounded-xl bg-surface p-2.5 text-center border border-line">
                    <div className="text-[10px] text-muted">مدفوع الأقساط</div>
                    <div className="num text-sm font-black text-ok">{money(activePatient.totalPlanPaid)}</div>
                  </div>
                  <div className="rounded-xl bg-surface p-2.5 text-center border border-line">
                    <div className="text-[10px] text-muted">متبقي الأقساط</div>
                    <div className="num text-sm font-black text-warn">{money(Math.max(0, activePatient.totalPlanCost - activePatient.totalPlanPaid))}</div>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-bold text-sub">الفواتير والقيود المحاسبية المرتبطة ({activePatient.linkedEntries.length})</div>
                  {activePatient.linkedEntries.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line p-3 text-[11px] text-muted">
                      لا توجد قيود أو فواتير مرحلة باسم «{activePatient.name}» بعد.
                    </div>
                  ) : (
                    <div className="max-h-40 space-y-1 overflow-y-auto">
                      {activePatient.linkedEntries.slice(0, 12).map((e) => {
                        const amt = e.lines.reduce((s, l) => s + l.dr, 0);
                        return (
                          <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5">
                            <div className="truncate font-semibold text-navy-900">
                              <span className="num ml-1.5 text-accent">{e.no}</span>
                              {e.desc}
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="text-muted">{fmtDate(e.date)}</span>
                              <span className="num font-black text-ok">{money(amt)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Printable Official Templates (Rx & Lab Report) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <FileText size={16} className="text-emerald-600" /> قالب روشتة طبية رسمية (قابلة للطباعة)
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="اسم المريض"><input value={rxPatient} onChange={(e) => setRxPatient(e.target.value)} placeholder={activePatient?.name || "اسم المريض"} className={inputCls} /></Field>
            <Field label="الطبيب المعالج"><input value={rxDoctor} onChange={(e) => setRxDoctor(e.target.value)} placeholder="د. ..." className={inputCls} /></Field>
            <Field label="الدواء الأول"><input value={rxDrug1} onChange={(e) => setRxDrug1(e.target.value)} placeholder="مثال: أموكسيسيلين 500mg" className={inputCls} /></Field>
            <Field label="الجرعة"><input value={rxDose1} onChange={(e) => setRxDose1(e.target.value)} className={inputCls} /></Field>
            <Field label="الدواء الثاني (اختياري)"><input value={rxDrug2} onChange={(e) => setRxDrug2(e.target.value)} className={inputCls} /></Field>
            <Field label="جرعة الثاني"><input value={rxDose2} onChange={(e) => setRxDose2(e.target.value)} className={inputCls} /></Field>
          </div>
          <Field label="ملاحظات وتوصيات الطبيب"><input value={rxNotes} onChange={(e) => setRxNotes(e.target.value)} className={inputCls} /></Field>
          <Btn variant="primary" onClick={() => openPrintRx()} className="btn-3d-primary w-full justify-center">
            <Printer size={15} /> معاينة وطباعة الروشتة الرسمية
          </Btn>
        </div>

        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <FlaskConical size={16} className="text-blue-600" /> قالب تقرير نتائج تحاليل (قابل للطباعة)
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="اسم المراجع"><input value={labPatient} onChange={(e) => setLabPatient(e.target.value)} placeholder={activePatient?.name || "اسم المراجع"} className={inputCls} /></Field>
            <Field label="الطبيب المحيل"><input value={labDoctor} onChange={(e) => setLabDoctor(e.target.value)} className={inputCls} /></Field>
            <Field label="اسم الفحص"><input value={labTest1} onChange={(e) => setLabTest1(e.target.value)} className={inputCls} /></Field>
            <Field label="النتيجة"><input value={labRes1} onChange={(e) => setLabRes1(e.target.value)} className={inputCls} /></Field>
            <Field label="المعدل الطبيعي"><input value={labRef1} onChange={(e) => setLabRef1(e.target.value)} className={inputCls} /></Field>
            <Field label="الحالة">
              <select value={labFlag1} onChange={(e) => setLabFlag1(e.target.value)} className={inputCls}>
                <option value="طبيعي">طبيعي</option>
                <option value="مرتفع">مرتفع</option>
                <option value="منخفض">منخفض</option>
                <option value="حرج">حرج</option>
              </select>
            </Field>
          </div>
          <Btn variant="primary" onClick={() => openPrintLab()} className="btn-3d-primary w-full justify-center">
            <Printer size={15} /> معاينة وطباعة تقرير التحاليل
          </Btn>
        </div>
      </div>

      <PrintArchiveSection
        companyId={companyId}
        allowedKinds={["rx", "lab"]}
        title="أرشيف الروشتات وتقارير التحاليل (قابل لإعادة الطباعة)"
        emptyHint="كل روشتة أو تقرير تحاليل تقوم بمعاينته أو طباعته يُحفظ هنا تلقائياً لإعادة الطباعة في أي وقت."
      />

      {printDoc && (
        <Modal
          onClose={() => { setPrintDoc(null); setActiveArchiveId(null); }}
          title={printDoc.kind === "rx" ? "روشتة طبية رسمية" : "تقرير نتائج تحاليل مخبرية"}
          footer={
            <>
              <Btn onClick={() => { setPrintDoc(null); setActiveArchiveId(null); }}>إغلاق</Btn>
              <Btn
                variant="primary"
                onClick={() => {
                  if (activeArchiveId) incrementPrintArchiveReprint(companyId, activeArchiveId);
                  printModal();
                }}
              >
                <Printer size={14} /> طباعة
              </Btn>
            </>
          }
        >
          <div className="space-y-4 rounded-xl border border-line bg-white p-5 text-slate-900 text-xs">
            <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
              <div>
                <div className="text-base font-black">{companyName}</div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  {printDoc.kind === "rx" ? "وصفة طبية رسمية — Rx" : "تقرير نتائج مخبرية رسمي — Lab Report"}
                </div>
              </div>
              <div className="text-left text-[11px] text-slate-600">
                <div>التاريخ: <span className="num font-bold">{fmtDate(printDoc.date)}</span></div>
                <div>الطبيب: <span className="font-bold">{printDoc.doctorName}</span></div>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 font-bold">
              <span>المريض: {printDoc.patientName}</span>
              {printDoc.kind === "lab" && printDoc.phone && <span dir="ltr">{printDoc.phone}</span>}
            </div>

            {printDoc.kind === "rx" ? (
              <div className="space-y-3">
                <div className="text-lg font-serif font-black text-emerald-700">Rx</div>
                <ul className="space-y-2.5">
                  {printDoc.items.map((it, i) => (
                    <li key={i} className="border-b border-dashed border-slate-300 pb-2">
                      <div className="text-sm font-black">{i + 1}. {it.drug}</div>
                      <div className="mt-0.5 text-slate-700">{it.dose}</div>
                    </li>
                  ))}
                </ul>
                {printDoc.notes && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <strong>توصيات:</strong> {printDoc.notes}
                  </div>
                )}
              </div>
            ) : (
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-slate-400 bg-slate-100">
                    <th className="p-2">الفحص</th>
                    <th className="p-2">النتيجة</th>
                    <th className="p-2">المعدل الطبيعي</th>
                    <th className="p-2">التقييم</th>
                  </tr>
                </thead>
                <tbody>
                  {printDoc.tests.map((t, i) => (
                    <tr key={i} className="border-b border-slate-200">
                      <td className="p-2 font-bold">{t.name}</td>
                      <td className="num p-2 font-black">{t.result}</td>
                      <td className="num p-2 text-slate-600">{t.refRange}</td>
                      <td className="p-2"><Badge tone={t.flag === "طبيعي" ? "green" : "red"}>{t.flag}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="flex items-end justify-between pt-6 text-[11px] text-slate-600">
              <span>توقيع المختص / الطبيب: __________________</span>
              <span>ختم المنشأة</span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
