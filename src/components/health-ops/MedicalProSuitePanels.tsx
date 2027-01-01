"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Barcode,
  CalendarDays,
  Clock,
  Copy,
  FileSignature,
  FlaskConical,
  Glasses,
  MessageCircle,
  Printer,
  Search,
  ShieldAlert,
  Thermometer,
  Wrench,
} from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { buildWhatsAppUrl } from "@/lib/app-prefs";
import type { ClinicEmrState } from "@/lib/clinic-emr";
import { buildDosageLabelPrintHtml, type HealthcareOpsState } from "@/lib/healthcare-ops";
import {
  OPTICAL_STAGE_LABELS,
  buildAppointmentReminderWhatsApp,
  buildConsentFormHtml,
  buildLabTubeBarcode,
  buildOpticalReadyWhatsApp,
  buildPatientTimeline,
  buildSickLeaveHtml,
  checkDrugSafety,
  classifyCalibrationStatus,
  evaluateLabResult,
  formatBilingualDosageLabel,
  isTempExcursion,
  loadMedicalProState,
  matchesArabicFuzzy,
  saveMedicalProState,
  traceBatchRecall,
  type LensIndex,
  type MedicalProSuiteState,
  type OpticalWorkshopStage,
} from "@/lib/medical-pro-suite";

const uid = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 9)}`;

const CALENDAR_SLOTS = ["08:00", "09:00", "10:00", "11:00", "12:00", "14:00", "16:00", "18:00", "20:00"];

export function openHtmlPrintPreview(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "-9999px";
  iframe.style.width = "800px";
  iframe.style.height = "600px";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow?.focus();
  iframe.contentWindow?.print();
  window.setTimeout(() => document.body.removeChild(iframe), 1200);
}

export function ClinicCalendarAndFormsPanel({
  state,
  companyName,
  today,
  toast,
}: {
  state: HealthcareOpsState;
  companyName: string;
  today: string;
  toast: (k: "success" | "warn" | "error" | "info", t: string, s?: string) => void;
}) {
  const [fuzzyQuery, setFuzzyQuery] = useState("");
  const [formPatient, setFormPatient] = useState("");
  const [formDoctor, setFormDoctor] = useState("");
  const [formDiag, setFormDiag] = useState("");
  const [leaveDays, setLeaveDays] = useState("2");
  const [consentProc, setConsentProc] = useState("");
  const [consentRisks, setConsentRisks] = useState("");

  const matchingPatients = useMemo(
    () => state.patients.filter((p) => matchesArabicFuzzy(`${p.name} ${p.phone}`, fuzzyQuery)),
    [state.patients, fuzzyQuery],
  );

  const appointmentsBySlot = useMemo(() => {
    const map = new Map<string, HealthcareOpsState["appointments"]>();
    for (const s of CALENDAR_SLOTS) map.set(s, []);
    for (const ap of state.appointments) {
      const hr = (ap.timeSlot || "09:00").slice(0, 2);
      const match = CALENDAR_SLOTS.find((s) => s.startsWith(hr)) ?? "09:00";
      map.get(match)?.push(ap);
    }
    return map;
  }, [state.appointments]);

  const handlePrintLeave = () => {
    if (!formPatient.trim()) {
      toast("warn", "أدخل اسم المريض أولاً لإصدار الإجازة المرضية.");
      return;
    }
    openHtmlPrintPreview(
      buildSickLeaveHtml({
        companyName,
        patientName: formPatient.trim(),
        doctorName: formDoctor.trim() || "الطبيب المناوب",
        diagnosis: formDiag.trim() || "حالة تستدعي الراحة الطبية",
        fromDate: today,
        days: Math.max(1, Number(leaveDays) || 1),
      }),
    );
    toast("success", "تم تجهيز شهادة الإجازة المرضية (عربي / إنجليزي)");
  };

  const handlePrintConsent = () => {
    if (!formPatient.trim() || !consentProc.trim()) {
      toast("warn", "أدخل اسم المريض والإجراء الطبي لإصدار نموذج الموافقة.");
      return;
    }
    openHtmlPrintPreview(
      buildConsentFormHtml({
        companyName,
        patientName: formPatient.trim(),
        procedure: consentProc.trim(),
        date: today,
        risksNote: consentRisks.trim(),
      }),
    );
    toast("success", "تم تجهيز نموذج الموافقة المستنيرة (Consent)");
  };

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="surface-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <CalendarDays size={16} className="text-accent" /> جدول المواعيد المرئي (اليوم)
          </h3>
          <Badge tone="blue">{state.appointments.length} موعد</Badge>
        </div>

        <div className="relative">
          <Search size={14} className="pointer-events-none absolute start-3 top-2.5 text-muted" />
          <input
            value={fuzzyQuery}
            onChange={(e) => setFuzzyQuery(e.target.value)}
            placeholder="بحث عربي ذكي لمنع تكرار المريض (أحمد/احمد، عبد الله/عبدالله)..."
            className={`${inputCls} ps-9 text-xs`}
          />
        </div>
        {fuzzyQuery.trim() && (
          <div className="rounded-xl border border-line bg-slate-50 px-3 py-2 text-[11px]">
            {matchingPatients.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                <span className="font-bold text-sub">مطابقات ({matchingPatients.length}):</span>
                {matchingPatients.slice(0, 6).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setFormPatient(p.name)}
                    className="rounded-md border border-accent/30 bg-blue-soft px-2 py-0.5 font-bold text-accent"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            ) : (
              <span className="font-bold text-emerald-700">لا يوجد مريض مسجل بهذا الاسم — يمكنك تسجيله كملف جديد دون تكرار.</span>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          {CALENDAR_SLOTS.map((slot) => {
            const list = appointmentsBySlot.get(slot) ?? [];
            return (
              <div
                key={slot}
                className={`rounded-xl border p-2 text-[11px] ${
                  list.length > 0 ? "border-accent/30 bg-blue-soft/40" : "border-line/70 bg-surface-2/30"
                }`}
              >
                <div className="flex items-center justify-between font-bold text-navy-900">
                  <span dir="ltr" className="num">{slot}</span>
                  {list.length > 0 && <Badge tone="blue">{list.length}</Badge>}
                </div>
                {list.slice(0, 2).map((ap) => {
                  const patientPhone = state.patients.find((p) => p.name === ap.patientName)?.phone ?? "";
                  const waUrl = patientPhone
                    ? buildWhatsAppUrl(
                        patientPhone,
                        buildAppointmentReminderWhatsApp({
                          patientName: ap.patientName,
                          doctorName: ap.doctorName,
                          date: today,
                          time: ap.timeSlot || slot,
                          companyName,
                        }),
                      )
                    : null;
                  return (
                    <div key={ap.id} className="mt-1 flex items-center justify-between gap-1 rounded bg-white px-1.5 py-1 text-[10px] font-semibold">
                      <span className="truncate">{ap.patientName}</span>
                      {waUrl && (
                        <a href={waUrl} target="_blank" rel="noreferrer" title="تذكير واتساب" className="text-emerald-600">
                          <MessageCircle size={12} />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="surface-card space-y-3 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <FileSignature size={16} className="text-accent" /> إجازة مرضية ونموذج موافقة مريض (عربي / إنجليزي)
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <Field label="اسم المريض"><input value={formPatient} onChange={(e) => setFormPatient(e.target.value)} className={inputCls} /></Field>
          <Field label="الطبيب المعالج"><input value={formDoctor} onChange={(e) => setFormDoctor(e.target.value)} className={inputCls} /></Field>
          <Field label="التشخيص (للإجازة)"><input value={formDiag} onChange={(e) => setFormDiag(e.target.value)} className={inputCls} /></Field>
          <Field label="عدد أيام الإجازة"><input type="number" min="1" max="30" value={leaveDays} onChange={(e) => setLeaveDays(e.target.value)} className={`${inputCls} num`} /></Field>
        </div>
        <Btn size="sm" variant="primary" onClick={handlePrintLeave} className="w-full justify-center">
          <Printer size={14} /> طباعة شهادة إجازة مرضية (Sick Leave)
        </Btn>
        <div className="grid grid-cols-2 gap-2 border-t border-line/70 pt-3">
          <Field label="الإجراء الطبي (للموافقة)"><input value={consentProc} onChange={(e) => setConsentProc(e.target.value)} placeholder="مثال: خلع ضرس عقل / عملية ليزر" className={inputCls} /></Field>
          <Field label="ملاحظات المخاطر المشروحة"><input value={consentRisks} onChange={(e) => setConsentRisks(e.target.value)} className={inputCls} /></Field>
        </div>
        <Btn size="sm" variant="outline" onClick={handlePrintConsent} className="w-full justify-center">
          <Printer size={14} /> طباعة نموذج موافقة مستنيرة (Consent)
        </Btn>
      </div>
    </div>
  );
}

export function PatientTimelinePanel({
  companyId,
  state,
  emr,
}: {
  companyId: string;
  state: HealthcareOpsState;
  emr: ClinicEmrState;
}) {
  const [query, setQuery] = useState("");
  const pro = useMemo(() => loadMedicalProState(companyId), [companyId]);

  const patientNames = useMemo(() => {
    const names = new Set<string>();
    state.patients.forEach((p) => names.add(p.name));
    state.appointments.forEach((a) => names.add(a.patientName));
    pro.opticalSpecs.forEach((o) => names.add(o.customerName));
    return Array.from(names).filter((n) => matchesArabicFuzzy(n, query));
  }, [state.patients, state.appointments, pro.opticalSpecs, query]);

  const [selectedName, setSelectedName] = useState("");
  const activeName = selectedName || patientNames[0] || "";

  const events = useMemo(() => {
    if (!activeName) return [];
    const matchVisits = emr.visits.filter((v) => matchesArabicFuzzy(v.patientId, activeName) || matchesArabicFuzzy(v.diagnosis, activeName));
    const matchVisitIds = new Set(matchVisits.map((v) => v.id));
    return buildPatientTimeline({
      patientName: activeName,
      visits: matchVisits,
      orders: emr.orders.filter((o) => matchVisitIds.has(o.visitId)),
      queue: state.appointments.filter((a) => matchesArabicFuzzy(a.patientName, activeName)).map((a) => ({
        id: a.id,
        date: "",
        time: a.timeSlot,
        status: a.status,
        doctorName: a.doctorName,
      })),
      optical: pro.opticalSpecs.filter((o) => matchesArabicFuzzy(o.customerName, activeName)),
    });
  }, [activeName, emr.visits, emr.orders, state.appointments, pro.opticalSpecs]);

  const kindBadge: Record<string, { label: string; tone: "blue" | "green" | "amber" | "gray" }> = {
    visit: { label: "زيارة", tone: "blue" },
    rx: { label: "روشتة", tone: "green" },
    lab: { label: "تحليل/أشعة", tone: "amber" },
    optical: { label: "نظارة", tone: "gray" },
    queue: { label: "موعد", tone: "blue" },
  };

  return (
    <div className="surface-card mt-4 space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Clock size={16} className="text-accent" /> الخط الزمني الموحّد لملف المريض (Patient Timeline)
        </h3>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث باسم المريض..."
          className={`${inputCls} max-w-[220px] h-8 text-xs`}
        />
      </div>

      {patientNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {patientNames.slice(0, 10).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setSelectedName(name)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                activeName === name
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-surface-2/60 text-ink hover:border-accent/40"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
          لا توجد أحداث مسجّلة على الخط الزمني بعد — ستظهر الزيارات والروشتات والتحاليل والمواعيد هنا تلقائياً.
        </div>
      ) : (
        <ol className="space-y-2 border-s-2 border-accent/30 ps-4">
          {events.map((ev) => {
            const b = kindBadge[ev.kind] ?? kindBadge.visit;
            return (
              <li key={ev.id} className="rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={b.tone}>{b.label}</Badge>
                    <span className="font-bold text-navy-900">{ev.title}</span>
                  </div>
                  <span className="num text-[11px] text-muted" dir="ltr">{ev.date || "—"}</span>
                </div>
                <div className="mt-1 text-[11px] text-sub">{ev.detail}</div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function PharmacySafetyPanel({
  companyId,
  companyName,
  today,
  toast,
}: {
  companyId: string;
  companyName?: string;
  today: string;
  toast: (k: "success" | "warn" | "error" | "info", t: string, s?: string) => void;
}) {
  const [pro, setPro] = useState<MedicalProSuiteState>(() => loadMedicalProState(companyId));
  const [drugInput, setDrugInput] = useState("وارفارين, اسبرين");
  const [cDrug, setCDrug] = useState("");
  const [cPatient, setCPatient] = useState("");
  const [cDoctor, setCDoctor] = useState("");
  const [cRx, setCRx] = useState("");
  const [cQty, setCQty] = useState("1");

  const persist = (next: MedicalProSuiteState) => {
    setPro(next);
    saveMedicalProState(companyId, next);
  };

  const alerts = useMemo(() => {
    const parsed = drugInput
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((tradeName) => ({ tradeName }));
    return checkDrugSafety(parsed);
  }, [drugInput]);

  const bilingualSample = useMemo(
    () =>
      formatBilingualDosageLabel({
        drugName: drugInput.split(/[,،]/)[0]?.trim() || "Amoxicillin 500mg",
        dose: "1 كبسولة",
        everyHours: "8",
        mealTiming: "بعد الأكل",
        durationDays: "7",
      }),
    [drugInput],
  );

  const addControlledLog = () => {
    if (!cDrug.trim() || !cPatient.trim() || !cDoctor.trim()) {
      toast("warn", "أدخل اسم الدواء المقيد واسم المريض والطبيب.");
      return;
    }
    persist({
      ...pro,
      controlledLogs: [
        {
          id: uid("CTRL"),
          date: today,
          drugName: cDrug.trim(),
          patientName: cPatient.trim(),
          doctorName: cDoctor.trim(),
          rxNo: cRx.trim() || `RX-${today.replace(/-/g, "")}`,
          qty: Math.max(1, Number(cQty) || 1),
        },
        ...pro.controlledLogs,
      ],
    });
    setCDrug("");
    setCPatient("");
    setCRx("");
    toast("success", "تم قيد الصرف في دفتر الأدوية الخاضعة للرقابة");
  };

  const copyBilingualLabel = async () => {
    try {
      await navigator.clipboard.writeText(`${bilingualSample.ar}\n${bilingualSample.en}`);
      toast("success", "تم نسخ ملصق الجرعة ثنائي اللغة");
    } catch {
      toast("info", "انسخ النص يدوياً من المعاينة.");
    }
  };

  const printBilingualLabel = () => {
    openHtmlPrintPreview(
      buildDosageLabelPrintHtml({
        companyName: companyName || "الصيدلية",
        textAr: bilingualSample.ar,
        textEn: bilingualSample.en,
        date: today,
      }),
    );
  };

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="surface-card space-y-3 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <ShieldAlert size={16} className="text-bad" /> فحص التفاعلات الدوائية وملصق الجرعة الثنائي
        </h3>
        <Field label="أدخل أسماء الأدوية مفصولة بفاصلة للتحقق الفوري">
          <input value={drugInput} onChange={(e) => setDrugInput(e.target.value)} className={inputCls} placeholder="مثال: وارفارين، اسبرين، أوميبرازول، كلوبيدوجريل" />
        </Field>
        {alerts.length > 0 ? (
          <div className="space-y-1.5">
            {alerts.map((al, i) => (
              <div
                key={i}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs font-bold ${
                  al.severity === "high"
                    ? "border-bad-border bg-bad-soft text-bad"
                    : "border-warn-border bg-warn-soft text-warn"
                }`}
              >
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>{al.messageAr}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-ok-border bg-ok-soft p-2.5 text-xs font-bold text-ok">
            لا توجد تفاعلات خطرة أو تكرار مادة فعالة بين الأدوية المدخلة.
          </div>
        )}
        <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-muted">معاينة ملصق الجرعة ثنائي اللغة (عربي / إنجليزي)</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={copyBilingualLabel}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[10px] font-bold text-ink hover:bg-surface-2"
              >
                <Copy size={11} /> نسخ
              </button>
              <button
                type="button"
                onClick={printBilingualLabel}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[10px] font-bold text-accent hover:bg-surface-2"
              >
                <Printer size={11} /> طباعة
              </button>
            </div>
          </div>
          <div className="font-bold text-navy-900">{bilingualSample.ar}</div>
          <div dir="ltr" className="text-left font-mono text-[11px] text-sub [unicode-bidi:isolate]">{bilingualSample.en}</div>
        </div>
      </div>

      <div className="surface-card space-y-3 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-navy-900">دفتر الأدوية الخاضعة للرقابة (المقيدة)</h3>
          <span className="num text-[11px] font-bold text-muted">{pro.controlledLogs.length} قيد</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="الدواء المقيد"><input value={cDrug} onChange={(e) => setCDrug(e.target.value)} className={inputCls} /></Field>
          <Field label="اسم المريض"><input value={cPatient} onChange={(e) => setCPatient(e.target.value)} className={inputCls} /></Field>
          <Field label="الطبيب الواصف"><input value={cDoctor} onChange={(e) => setCDoctor(e.target.value)} className={inputCls} /></Field>
          <Field label="رقم الوصفة / الكمية">
            <div className="flex gap-1.5">
              <input value={cRx} onChange={(e) => setCRx(e.target.value)} placeholder="RX-01" className={inputCls} />
              <input type="number" min="1" value={cQty} onChange={(e) => setCQty(e.target.value)} className={`${inputCls} num w-16`} />
            </div>
          </Field>
        </div>
        <Btn size="sm" variant="primary" onClick={addControlledLog} className="w-full justify-center">تسجيل في دفتر الرقابة</Btn>
        {pro.controlledLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-4 text-center text-[11px] text-muted">
            لا توجد قيود صرف أدوية مقيدة مسجلة بعد.
          </div>
        ) : (
          <div className="max-h-44 space-y-1.5 overflow-y-auto scroll-thin pe-1">
            {pro.controlledLogs.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/40 px-2.5 py-1.5 text-[11px]">
                <div className="min-w-0">
                  <span className="font-bold text-navy-900">{row.drugName}</span> × {row.qty} — {row.patientName} (د. {row.doctorName})
                </div>
                <div className="flex items-center gap-2 text-muted">
                  <span className="num text-[10px]" dir="ltr">{row.date}</span>
                  <span className="num font-bold" dir="ltr">{row.rxNo}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function LabResultsAndBarcodePanel({
  companyId,
  companyName,
  today,
  toast,
}: {
  companyId: string;
  companyName: string;
  today: string;
  toast: (k: "success" | "warn" | "error" | "info", t: string, s?: string) => void;
}) {
  const [pro, setPro] = useState<MedicalProSuiteState>(() => loadMedicalProState(companyId));
  const [patientName, setPatientName] = useState("");
  const [testName, setTestName] = useState("Hemoglobin (Hb)");
  const [value, setValue] = useState("11.2");
  const [unit, setUnit] = useState("g/dL");
  const [refMin, setRefMin] = useState("12");
  const [refMax, setRefMax] = useState("16");
  const [prevValue, setPrevValue] = useState("");

  const persist = (next: MedicalProSuiteState) => {
    setPro(next);
    saveMedicalProState(companyId, next);
  };

  const addResult = () => {
    if (!patientName.trim() || !testName.trim()) {
      toast("warn", "أدخل اسم المريض واسم التحليل.");
      return;
    }
    const id = uid("RES");
    const barcode = buildLabTubeBarcode(id, patientName.trim(), today);
    persist({
      ...pro,
      labResults: [
        {
          id,
          sampleId: id,
          barcode,
          patientName: patientName.trim(),
          testName: testName.trim(),
          value: Number(value) || 0,
          unit: unit.trim() || "—",
          refMin: Number(refMin) || 0,
          refMax: Number(refMax) || 100,
          prevValue: prevValue.trim() ? Number(prevValue) : null,
          date: today,
        },
        ...pro.labResults,
      ],
    });
    toast("success", `تم حفظ النتيجة وتوليد باركود الأنبوب ${barcode}`);
  };

  const printBarcodeLabel = (barcode: string, patient: string, test: string) => {
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>باركود عينة</title></head>
    <body style="font-family:monospace;text-align:center;padding:16px">
      <div style="border:2px dashed #000;display:inline-block;padding:12px 24px">
        <div style="font-size:12px;font-weight:700">${companyName}</div>
        <div style="font-size:14px;margin:4px 0">${patient} — ${test}</div>
        <div style="font-size:20px;letter-spacing:2px;font-weight:900;margin:6px 0">||||| ${barcode} |||||</div>
        <div style="font-size:10px">${today}</div>
      </div>
    </body></html>`;
    openHtmlPrintPreview(html);
  };

  return (
    <div className="surface-card mt-4 space-y-3 p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
        <FlaskConical size={16} className="text-emerald-600" /> نتائج التحاليل والمعدل الطبيعي وDelta Check وباركود الأنبوب
      </h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Field label="اسم المريض"><input value={patientName} onChange={(e) => setPatientName(e.target.value)} className={inputCls} /></Field>
        <Field label="اسم التحليل"><input value={testName} onChange={(e) => setTestName(e.target.value)} className={inputCls} /></Field>
        <Field label="النتيجة"><input type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="الوحدة"><input value={unit} onChange={(e) => setUnit(e.target.value)} className={inputCls} /></Field>
        <Field label="الحد الأدنى (Ref Min)"><input type="number" step="any" value={refMin} onChange={(e) => setRefMin(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="الحد الأعلى (Ref Max)"><input type="number" step="any" value={refMax} onChange={(e) => setRefMax(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="القيمة السابقة (اختياري)"><input type="number" step="any" value={prevValue} onChange={(e) => setPrevValue(e.target.value)} placeholder="لـ Delta Check" className={`${inputCls} num`} /></Field>
        <div className="flex items-end">
          <Btn variant="primary" size="sm" onClick={addResult} className="w-full justify-center">حفظ النتيجة</Btn>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50 font-bold text-muted">
            <tr>
              <th className="px-3 py-2">الباركود</th>
              <th className="px-3 py-2">المريض</th>
              <th className="px-3 py-2">التحليل</th>
              <th className="px-3 py-2">النتيجة</th>
              <th className="px-3 py-2">المعدل الطبيعي</th>
              <th className="px-3 py-2">التقييم وDelta</th>
              <th className="px-3 py-2">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {pro.labResults.map((r) => {
              const ev = evaluateLabResult({ value: r.value, refMin: r.refMin, refMax: r.refMax, prevValue: r.prevValue });
              const waMsg = `تقرير ${companyName}: نتيجة تحليل ${r.testName} للمريض ${r.patientName} هي ${r.value} ${r.unit} (المعدل: ${r.refMin}–${r.refMax}) — ${ev.labelAr}.`;
              return (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono text-[11px]" dir="ltr">{r.barcode}</td>
                  <td className="px-3 py-2 font-bold">{r.patientName}</td>
                  <td className="px-3 py-2">{r.testName}</td>
                  <td className="px-3 py-2 num font-extrabold">{r.value} {r.unit}</td>
                  <td className="px-3 py-2 num text-muted" dir="ltr">{r.refMin}–{r.refMax}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={ev.tone}>{ev.labelAr}</Badge>
                      {ev.deltaPct !== null && (
                        <Badge tone={ev.deltaAlert ? "red" : "gray"}>
                          Δ {ev.deltaPct > 0 ? "+" : ""}{ev.deltaPct}%
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => printBarcodeLabel(r.barcode, r.patientName, r.testName)} title="طباعة باركود الأنبوب" className="rounded border border-line p-1 hover:bg-surface-2">
                        <Barcode size={14} />
                      </button>
                      <a href={buildWhatsAppUrl("", waMsg)} target="_blank" rel="noreferrer" title="إرسال واتساب" className="rounded border border-emerald-200 p-1 text-emerald-700 hover:bg-emerald-50">
                        <MessageCircle size={14} />
                      </a>
                    </div>
                  </td>
                </tr>
              );
            })}
            {pro.labResults.length === 0 && (
              <tr><td colSpan={7} className="p-4 text-center text-muted">لا توجد نتائج مدخلة بعد.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OpticalWorkshopPanel({
  companyId,
  companyName,
  today,
  toast,
}: {
  companyId: string;
  companyName: string;
  today: string;
  toast: (k: "success" | "warn" | "error" | "info", t: string, s?: string) => void;
}) {
  const [pro, setPro] = useState<MedicalProSuiteState>(() => loadMedicalProState(companyId));
  const [cust, setCust] = useState("");
  const [phone, setPhone] = useState("");
  const [brand, setBrand] = useState("");
  const [size, setSize] = useState("52-18-140");
  const [lensIndex, setLensIndex] = useState<LensIndex>("1.61");
  const [rPrism, setRPrism] = useState("");
  const [lPrism, setLPrism] = useState("");
  const [rPd, setRPd] = useState("31.5");
  const [lPd, setLPd] = useState("31.5");
  const [add, setAdd] = useState("+1.50");
  const [total, setTotal] = useState("25000");
  const [deposit, setDeposit] = useState("10000");

  const persist = (next: MedicalProSuiteState) => {
    setPro(next);
    saveMedicalProState(companyId, next);
  };

  const STAGES: OpticalWorkshopStage[] = ["cutting", "tinting", "fitting", "quality", "ready", "delivered"];

  const addSpec = () => {
    if (!cust.trim()) {
      toast("warn", "أدخل اسم العميل أولاً.");
      return;
    }
    persist({
      ...pro,
      opticalSpecs: [
        {
          id: uid("OPT"),
          customerName: cust.trim(),
          phone: phone.trim(),
          date: today,
          rightSph: "",
          rightCyl: "",
          rightAxis: "",
          rightPrism: rPrism.trim(),
          rightPd: rPd.trim(),
          leftSph: "",
          leftCyl: "",
          leftAxis: "",
          leftPrism: lPrism.trim(),
          leftPd: lPd.trim(),
          add: add.trim(),
          lensIndex,
          frameBrand: brand.trim(),
          frameSize: size.trim(),
          stage: "cutting",
          totalPrice: Math.max(0, Number(total) || 0),
          deposit: Math.max(0, Number(deposit) || 0),
        },
        ...pro.opticalSpecs,
      ],
    });
    setCust("");
    toast("success", "تم تسجيل أمر ورشة النظارات بالمقاسات الكاملة (Prism / ADD / R-L PD)");
  };

  const cycleStage = (id: string) => {
    persist({
      ...pro,
      opticalSpecs: pro.opticalSpecs.map((o) => {
        if (o.id !== id) return o;
        const nextStage = STAGES[(STAGES.indexOf(o.stage) + 1) % STAGES.length];
        return { ...o, stage: nextStage };
      }),
    });
  };

  return (
    <div className="surface-card mt-4 space-y-3 p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
        <Glasses size={16} className="text-accent" /> ورشة القص المتقدمة (Prism / ADD / PD لكل عين + مؤشر الانكسار)
      </h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        <Field label="العميل"><input value={cust} onChange={(e) => setCust(e.target.value)} className={inputCls} /></Field>
        <Field label="الهاتف"><input value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="ماركة الإطار"><input value={brand} onChange={(e) => setBrand(e.target.value)} className={inputCls} /></Field>
        <Field label="مقاس الإطار"><input value={size} onChange={(e) => setSize(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="مؤشر العدسة">
          <select value={lensIndex} onChange={(e) => setLensIndex(e.target.value as LensIndex)} className={inputCls}>
            <option value="1.56">1.56 قياسي</option>
            <option value="1.61">1.61 رقيق</option>
            <option value="1.67">1.67 فائق الرقة</option>
            <option value="1.74">1.74 الأرق</option>
          </select>
        </Field>
        <Field label="ADD (قراءة)"><input value={add} onChange={(e) => setAdd(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="Prism OD"><input value={rPrism} onChange={(e) => setRPrism(e.target.value)} placeholder="1.0 BI" className={`${inputCls} num`} /></Field>
        <Field label="PD OD (مم)"><input value={rPd} onChange={(e) => setRPd(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="Prism OS"><input value={lPrism} onChange={(e) => setLPrism(e.target.value)} placeholder="1.0 BO" className={`${inputCls} num`} /></Field>
        <Field label="PD OS (مم)"><input value={lPd} onChange={(e) => setLPd(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="الإجمالي"><input type="number" value={total} onChange={(e) => setTotal(e.target.value)} className={`${inputCls} num`} /></Field>
        <Field label="العربون"><input type="number" value={deposit} onChange={(e) => setDeposit(e.target.value)} className={`${inputCls} num`} /></Field>
      </div>
      <Btn size="sm" variant="primary" onClick={addSpec}>تسجيل أمر ورشة متكامل</Btn>
      <div className="space-y-1.5">
        {pro.opticalSpecs.map((o) => {
          const wa = buildWhatsAppUrl(o.phone, buildOpticalReadyWhatsApp(o, companyName));
          return (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
              <div>
                <div className="font-bold text-navy-900">{o.customerName} — {o.frameBrand || "إطار"} ({o.frameSize}) • عدسة {o.lensIndex}</div>
                <div className="num text-[11px] text-muted" dir="ltr">
                  PD R/L: {o.rightPd}/{o.leftPd} • ADD: {o.add} • Prism R/L: {o.rightPrism || "0"}/{o.leftPrism || "0"}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => cycleStage(o.id)}>
                  <Badge tone={o.stage === "ready" || o.stage === "delivered" ? "green" : "blue"}>
                    {OPTICAL_STAGE_LABELS[o.stage]}
                  </Badge>
                </button>
                {o.stage === "ready" && (
                  <a href={wa} target="_blank" rel="noreferrer" title="إرسال رسالة جاهزية عبر واتساب" className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                    واتساب الاستلام
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MedicalSuppliesProPanel({
  companyId,
  today,
  toast,
}: {
  companyId: string;
  today: string;
  toast: (k: "success" | "warn" | "error" | "info", t: string, s?: string) => void;
}) {
  const [pro, setPro] = useState<MedicalProSuiteState>(() => loadMedicalProState(companyId));
  const [calDev, setCalDev] = useState("");
  const [calSerial, setCalSerial] = useState("");
  const [calDue, setCalDue] = useState("2027-02-01");
  const [tempUnit, setTempUnit] = useState("ثلاجة اللقاحات 1");
  const [tempC, setTempC] = useState("4.5");
  const [recallQuery, setRecallQuery] = useState("");
  const [shipBatch, setShipBatch] = useState("");
  const [shipCust, setShipCust] = useState("");
  const [shipProd, setShipProd] = useState("");

  const persist = (next: MedicalProSuiteState) => {
    setPro(next);
    saveMedicalProState(companyId, next);
  };

  const recalled = useMemo(() => traceBatchRecall(pro.batchShipments, recallQuery), [pro.batchShipments, recallQuery]);

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="surface-card space-y-2.5 p-4">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Wrench size={15} className="text-accent" /> شهادات المعايرة والصيانة الدورية
        </h3>
        <input value={calDev} onChange={(e) => setCalDev(e.target.value)} placeholder="اسم الجهاز" className={inputCls} />
        <div className="grid grid-cols-2 gap-1.5">
          <input value={calSerial} onChange={(e) => setCalSerial(e.target.value)} placeholder="Serial" className={`${inputCls} num`} />
          <input type="date" value={calDue} onChange={(e) => setCalDue(e.target.value)} className={inputCls} />
        </div>
        <Btn size="sm" variant="primary" className="w-full justify-center" onClick={() => {
          if (!calDev.trim()) return;
          persist({
            ...pro,
            calibrations: [{ id: uid("CAL"), deviceName: calDev.trim(), serialNo: calSerial.trim(), clientName: "", lastDate: today, nextDueDate: calDue, certificateNo: uid("CERT") }, ...pro.calibrations],
          });
          setCalDev("");
          toast("success", "تم حفظ شهادة المعايرة");
        }}>تسجيل معايرة</Btn>
        {pro.calibrations.map((c) => {
          const st = classifyCalibrationStatus(c.nextDueDate, today);
          return (
            <div key={c.id} className="flex items-center justify-between rounded-lg border border-line bg-surface-2/40 px-2.5 py-1.5 text-[11px]">
              <span className="truncate font-bold">{c.deviceName}</span>
              <Badge tone={st.tone}>{st.labelAr}</Badge>
            </div>
          );
        })}
      </div>

      <div className="surface-card space-y-2.5 p-4">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Thermometer size={15} className="text-blue-600" /> سجل حرارة سلسلة التبريد (2°–8°م)
        </h3>
        <input value={tempUnit} onChange={(e) => setTempUnit(e.target.value)} className={inputCls} />
        <input type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} placeholder="درجة الحرارة الحالية °C" className={`${inputCls} num`} />
        <Btn size="sm" variant="primary" className="w-full justify-center" onClick={() => {
          const val = Number(tempC);
          if (!Number.isFinite(val)) return;
          persist({
            ...pro,
            coldChainLogs: [{ id: uid("TMP"), unitName: tempUnit.trim(), recordedAt: `${today} ${new Date().toTimeString().slice(0, 5)}`, tempC: val, minC: 2, maxC: 8, operator: "المشرف" }, ...pro.coldChainLogs],
          });
          toast(isTempExcursion(val, 2, 8) ? "warn" : "success", isTempExcursion(val, 2, 8) ? `تنبيه انحراف حراري (${val}°C)!` : "تم تسجيل قراءة حرارة آمنة");
        }}>تسجيل قراءة الحرارة</Btn>
        {pro.coldChainLogs.slice(0, 5).map((l) => {
          const bad = isTempExcursion(l.tempC, l.minC, l.maxC);
          return (
            <div key={l.id} className="flex items-center justify-between rounded-lg border border-line bg-surface-2/40 px-2.5 py-1.5 text-[11px]">
              <span className="truncate">{l.unitName}</span>
              <Badge tone={bad ? "red" : "green"}>{l.tempC}°C {bad ? "انحراف!" : "آمن"}</Badge>
            </div>
          );
        })}
      </div>

      <div className="surface-card space-y-2.5 p-4">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <AlertTriangle size={15} className="text-amber-600" /> تتبّع واستدعاء التشغيلات (Batch Recall)
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          <input value={shipBatch} onChange={(e) => setShipBatch(e.target.value)} placeholder="رقم التشغيلة" className={`${inputCls} num`} />
          <input value={shipCust} onChange={(e) => setShipCust(e.target.value)} placeholder="العيادة/العميل" className={inputCls} />
        </div>
        <div className="flex gap-1.5">
          <input value={shipProd} onChange={(e) => setShipProd(e.target.value)} placeholder="اسم المنتج" className={inputCls} />
          <Btn size="sm" variant="outline" onClick={() => {
            if (!shipBatch.trim() || !shipCust.trim()) return;
            persist({
              ...pro,
              batchShipments: [{ id: uid("SHP"), batchNo: shipBatch.trim(), productName: shipProd.trim() || "مستلزم", customerName: shipCust.trim(), qty: 1, date: today }, ...pro.batchShipments],
            });
            setShipCust("");
            toast("success", "تم توثيق استلام التشغيلة");
          }}>توثيق</Btn>
        </div>
        <input value={recallQuery} onChange={(e) => setRecallQuery(e.target.value)} placeholder="ابحث برقم التشغيلة للاستدعاء..." className={`${inputCls} border-amber-300 text-xs`} />
        {recallQuery.trim() && (
          <div className="space-y-1 text-[11px]">
            {recalled.length === 0 ? (
              <div className="text-muted">لا توجد شحنات مطابقة لهذه التشغيلة.</div>
            ) : (
              recalled.map((s) => (
                <div key={s.id} className="rounded border border-amber-300 bg-amber-50 px-2 py-1 font-bold text-amber-900">
                  {s.customerName} — {s.productName} ({s.batchNo}) · {s.date}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
