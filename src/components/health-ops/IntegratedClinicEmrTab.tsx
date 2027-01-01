"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Baby,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileText,
  FlaskConical,
  HeartPulse,
  MessageCircle,
  Plus,
  Printer,
  Settings2,
  Sparkles,
  Stethoscope,
  Trash2,
} from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { buildWhatsAppUrl } from "@/lib/app-prefs";
import { fmtDate } from "@/lib/format";
import { appendPrintArchiveEntry } from "@/lib/print-archive";
import {
  CLINICAL_ORDER_LABELS,
  CLINIC_SUB_PROFILE_PRESETS,
  MEDICAL_DEPARTMENTS,
  MEDICAL_DEPARTMENT_MAP,
  ORDER_STATUS_META,
  TOOTH_CONDITION_META,
  buildClinicRxWhatsAppText,
  computePregnancyEdd,
  computeSessionProgress,
  type ClinicEmrState,
  type ClinicVitals,
  type ClinicalOrderRecord,
  type ClinicalOrderStatus,
  type ClinicalOrderType,
  type MedicalDepartmentType,
  type MedicalVisitRecord,
  type ToothCondition,
} from "@/lib/clinic-emr";
import { DentalChartPicker } from "./DentalChartPicker";

interface Props {
  companyId: string;
  companyName: string;
  emr: ClinicEmrState;
  patients?: Array<{ id: string; name: string; phone?: string }>;
  persistEmr: (next: ClinicEmrState) => boolean;
  today: string;
  prefill?: { patientId?: string; patientName: string; patientPhone?: string; doctorName?: string; department?: MedicalDepartmentType } | null;
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function IntegratedClinicEmrTab({ companyId, companyName, emr, patients = [], persistEmr, today, prefill, toast }: Props) {
  const [showConfig, setShowConfig] = useState(false);

  const enabledDepts = useMemo(
    () => MEDICAL_DEPARTMENTS.filter((d) => emr.enabledDepartments.includes(d.id)),
    [emr.enabledDepartments],
  );

  // Active EMR form state
  const [patientName, setPatientName] = useState(prefill?.patientName ?? "");
  const [patientPhone, setPatientPhone] = useState(prefill?.patientPhone ?? "");
  const [department, setDepartment] = useState<MedicalDepartmentType>(
    prefill?.department && emr.enabledDepartments.includes(prefill.department)
      ? prefill.department
      : (emr.enabledDepartments[0] ?? "dental"),
  );
  const [doctorId, setDoctorId] = useState(
    emr.doctors.find((d) => d.name === prefill?.doctorName)?.id ?? emr.doctors[0]?.id ?? "",
  );
  const [complaint, setComplaint] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [vitals, setVitals] = useState<ClinicVitals>({
    bp: "120/80", hr: "76", temp: "37.0", spo2: "98", rr: "16", glucose: "",
  });

  // Specialty dynamic fields
  const [teeth, setTeeth] = useState<Record<string, ToothCondition>>({});
  const [dentalNotes, setDentalNotes] = useState("");
  // OB/GYN
  const [lmp, setLmp] = useState("2026-06-15");
  const [gravidaPara, setGravidaPara] = useState("G2 P1 A0");
  const [obUltrasound, setObUltrasound] = useState("");
  // Pediatrics
  const [pedWeight, setPedWeight] = useState("");
  const [pedHeight, setPedHeight] = useState("");
  const [pedHead, setPedHead] = useState("");
  const [pedVaccines, setPedVaccines] = useState("");
  // Ophthalmology
  const [eyeOdSph, setEyeOdSph] = useState("");
  const [eyeOdCyl, setEyeOdCyl] = useState("");
  const [eyeOdAxis, setEyeOdAxis] = useState("");
  const [eyeOsSph, setEyeOsSph] = useState("");
  const [eyeOsCyl, setEyeOsCyl] = useState("");
  const [eyeOsAxis, setEyeOsAxis] = useState("");
  const [eyeIop, setEyeIop] = useState("");
  // Dermatology / Cosmetic
  const [dermaProtocol, setDermaProtocol] = useState("ليزر إزالة شعر");
  const [dermaTotal, setDermaTotal] = useState("6");
  const [dermaDone, setDermaDone] = useState("1");
  const [dermaNextDate, setDermaNextDate] = useState(today);
  // Ortho / Physio
  const [orthoRegion, setOrthoRegion] = useState("أسفل الظهر");
  const [orthoPain, setOrthoPain] = useState("5");
  const [orthoTotal, setOrthoTotal] = useState("10");
  const [orthoDone, setOrthoDone] = useState("2");
  const [orthoPlan, setOrthoPlan] = useState("");
  // Internal / ER triage
  const [triage, setTriage] = useState<"red" | "yellow" | "green">("green");

  // Pending orders before saving visit
  const [draftOrders, setDraftOrders] = useState<Array<{ orderType: ClinicalOrderType; title: string; dose: string; duration: string }>>([]);
  const [newOrderType, setNewOrderType] = useState<ClinicalOrderType>("rx");
  const [newOrderTitle, setNewOrderTitle] = useState("");
  const [newOrderDose, setNewOrderDose] = useState("");
  const [newOrderDuration, setNewOrderDuration] = useState("5 أيام");

  // Printable preview modal
  const [printView, setPrintView] = useState<{ mode: "rx" | "report"; visit: MedicalVisitRecord; orders: ClinicalOrderRecord[] } | null>(null);

  const pregInfo = useMemo(() => computePregnancyEdd(lmp, today), [lmp, today]);
  const dermaProg = useMemo(() => computeSessionProgress(Number(dermaTotal), Number(dermaDone)), [dermaTotal, dermaDone]);
  const orthoProg = useMemo(() => computeSessionProgress(Number(orthoTotal), Number(orthoDone)), [orthoTotal, orthoDone]);

  const applyPreset = (presetId: string) => {
    const preset = CLINIC_SUB_PROFILE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    persistEmr({
      ...emr,
      activePresetId: preset.id,
      enabledDepartments: [...preset.departments],
    });
    if (!preset.departments.includes(department)) {
      setDepartment(preset.departments[0]);
    }
    toast("success", `تم تفعيل ملف: ${preset.nameAr}`);
  };

  const toggleDept = (id: MedicalDepartmentType) => {
    const exists = emr.enabledDepartments.includes(id);
    if (exists && emr.enabledDepartments.length === 1) {
      toast("warn", "يجب إبقاء قسم طبي واحد على الأقل مفعّلاً.");
      return;
    }
    const nextDepts = exists
      ? emr.enabledDepartments.filter((d) => d !== id)
      : [...emr.enabledDepartments, id];
    persistEmr({
      ...emr,
      activePresetId: "custom",
      enabledDepartments: nextDepts,
    });
    if (exists && department === id) setDepartment(nextDepts[0]);
  };

  const addDraftOrder = () => {
    if (!newOrderTitle.trim()) {
      toast("warn", "اكتب اسم الدواء أو الفحص أو الطلب.");
      return;
    }
    setDraftOrders((prev) => [
      ...prev,
      { orderType: newOrderType, title: newOrderTitle.trim(), dose: newOrderDose.trim(), duration: newOrderDuration.trim() },
    ]);
    setNewOrderTitle("");
    setNewOrderDose("");
  };

  const buildCurrentClinicalData = (): Record<string, unknown> => {
    switch (department) {
      case "dental":
        return { teeth, dentalNotes };
      case "obgyn":
        return { lmp, edd: pregInfo?.edd ?? "", weeks: pregInfo?.weeks ?? 0, gravidaPara, ultrasound: obUltrasound };
      case "pediatrics":
        return { weightKg: pedWeight, heightCm: pedHeight, headCm: pedHead, vaccines: pedVaccines };
      case "ophthalmology":
        return { od: { sph: eyeOdSph, cyl: eyeOdCyl, axis: eyeOdAxis }, os: { sph: eyeOsSph, cyl: eyeOsCyl, axis: eyeOsAxis }, iop: eyeIop };
      case "dermatology":
        return { protocol: dermaProtocol, totalSessions: Number(dermaTotal) || 0, completedSessions: Number(dermaDone) || 0, nextSessionDate: dermaNextDate };
      case "ortho_physio":
        return { bodyRegion: orthoRegion, painScore: Number(orthoPain) || 0, totalSessions: Number(orthoTotal) || 0, completedSessions: Number(orthoDone) || 0, therapyPlan: orthoPlan };
      case "internal_er":
        return { triage };
      default:
        return {};
    }
  };

  const saveVisit = () => {
    const cleanName = patientName.trim();
    const cleanPhone = patientPhone.trim();
    if (!cleanName) {
      toast("warn", "أدخل اسم المريض أولاً.");
      return;
    }
    const matchedPatient =
      (prefill?.patientId && prefill.patientName.trim() === cleanName
        ? patients.find((p) => p.id === prefill.patientId)
        : undefined) ??
      patients.find(
        (p) =>
          p.name.trim() === cleanName &&
          (!cleanPhone || !p.phone?.trim() || p.phone.trim() === cleanPhone),
      );
    const existingVisitPatientId =
      cleanPhone
        ? emr.visits.find(
            (v) => v.patientName.trim() === cleanName && v.patientPhone?.trim() === cleanPhone,
          )?.patientId
        : undefined;
    const resolvedPatientId =
      matchedPatient?.id ??
      (prefill?.patientId && prefill.patientName.trim() === cleanName ? prefill.patientId : undefined) ??
      existingVisitPatientId ??
      makeId("PT");

    const doc = emr.doctors.find((d) => d.id === doctorId) ?? emr.doctors[0];
    const visitId = makeId("VIS");
    const visit: MedicalVisitRecord = {
      id: visitId,
      patientId: resolvedPatientId,
      patientName: cleanName,
      patientPhone: cleanPhone || undefined,
      doctorId: doc?.id ?? "DOC-0",
      doctorName: doc?.name ?? "الطبيب المعالج",
      departmentType: department,
      visitDate: today,
      chiefComplaint: complaint.trim(),
      vitals,
      diagnosis: diagnosis.trim(),
      clinicalData: buildCurrentClinicalData(),
      status: "completed",
    };

    const createdOrders: ClinicalOrderRecord[] = draftOrders.map((o) => ({
      id: makeId("ORD"),
      visitId,
      orderType: o.orderType,
      details: {
        title: o.title,
        dose: o.dose || undefined,
        duration: o.orderType === "rx" ? o.duration || undefined : undefined,
      },
      status: "pending",
      createdAt: today,
    }));

    const saved = persistEmr({
      ...emr,
      visits: [visit, ...emr.visits],
      orders: [...createdOrders, ...emr.orders],
    });
    if (!saved) return;
    setDraftOrders([]);
    setComplaint("");
    setDiagnosis("");
    setPrintView({ mode: createdOrders.some((o) => o.orderType === "rx") ? "rx" : "report", visit, orders: createdOrders });
    toast("success", `تم حفظ الزيارة السريرية (${visitId}) محلياً بنجاح؛ وتُدرج تلقائياً في نسخة SQLite عند التصدير أو المزامنة.`);
  };

  const openPrint = (mode: "rx" | "report", visit: MedicalVisitRecord, orders: ClinicalOrderRecord[]) => {
    const rxOrders = orders.filter((o) => o.orderType === "rx");
    if (mode === "rx") {
      appendPrintArchiveEntry(companyId, {
        kind: "rx",
        subjectName: visit.patientName,
        date: visit.visitDate,
        companyName,
        payload: {
          kind: "rx",
          data: {
            patientName: visit.patientName,
            doctorName: visit.doctorName,
            notes: visit.diagnosis,
            items: rxOrders.length
              ? rxOrders.map((r) => ({ drug: r.details.title, dose: `${r.details.dose ?? ""} ${r.details.duration ?? ""}`.trim() }))
              : [{ drug: "حسب الفحص السريري", dose: "—" }],
          },
        },
      });
    }
    setPrintView({ mode, visit, orders });
  };

  const cycleOrderStatus = (id: string) => {
    const nextMap: Record<ClinicalOrderStatus, ClinicalOrderStatus> = {
      pending: "in_progress",
      in_progress: "completed",
      completed: "pending",
      cancelled: "pending",
    };
    persistEmr({
      ...emr,
      orders: emr.orders.map((o) => (o.id === id ? { ...o, status: nextMap[o.status] } : o)),
    });
  };

  const activeDeptMeta = MEDICAL_DEPARTMENT_MAP[department] ?? MEDICAL_DEPARTMENTS[0];

  return (
    <div className="space-y-4">
      {/* Config-Driven Clinic Specialty Bar */}
      <div className="surface-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Stethoscope size={16} className="text-blue-600" />
              شاشة الطبيب الديناميكية (Dynamic EMR) — تتكيّف تلقائياً حسب التخصص
            </h2>
            <p className="mt-0.5 text-[11px] text-muted">
              الأقسام المفعّلة: <b>{enabledDepts.map((d) => d.shortAr).join("، ")}</b>
            </p>
          </div>
          <Btn size="sm" variant="secondary" onClick={() => setShowConfig((v) => !v)}>
            <Settings2 size={14} /> تخصيص أقسام المركز ({enabledDepts.length}/8)
          </Btn>
        </div>

        {showConfig && (
          <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5 text-xs">
            <div className="font-extrabold text-navy-900">اختر قالباً جاهزاً أو فعّل عدة أقسام معاً (مركز طبي متكامل):</div>
            <div className="flex flex-wrap gap-1.5">
              {CLINIC_SUB_PROFILE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                    emr.activePresetId === p.id
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-line bg-white text-navy-900 hover:border-blue-400"
                  }`}
                >
                  {p.nameAr}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-blue-200/70 pt-2.5">
              {MEDICAL_DEPARTMENTS.map((d) => {
                const on = emr.enabledDepartments.includes(d.id);
                return (
                  <label
                    key={d.id}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      on ? d.accentClass : "border-line bg-white/70 text-muted"
                    }`}
                  >
                    <input type="checkbox" checked={on} onChange={() => toggleDept(d.id)} />
                    {d.shortAr}
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Department Switcher Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {enabledDepts.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDepartment(d.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                department === d.id
                  ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                  : "border-line bg-surface-2 text-sub hover:border-blue-400"
              }`}
            >
              {d.shortAr}
            </button>
          ))}
        </div>
      </div>

      {/* Main Dynamic EMR Composer */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="surface-card space-y-4 p-4 sm:p-5 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
            <div className="flex items-center gap-2">
              <Badge tone="blue">{activeDeptMeta.nameAr}</Badge>
              <span className="text-[11px] text-muted">{activeDeptMeta.descriptionAr}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <Field label="اسم المريض *">
              <input value={patientName} onChange={(e) => setPatientName(e.target.value)} className={inputCls} placeholder="اسم المريض..." />
            </Field>
            <Field label="رقم الجوال (لواتساب)">
              <input value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} className={inputCls} dir="ltr" placeholder="777..." />
            </Field>
            <Field label="الطبيب المعالج">
              <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={inputCls}>
                {emr.doctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} — {MEDICAL_DEPARTMENT_MAP[d.department]?.shortAr}</option>
                ))}
              </select>
            </Field>
          </div>

          {/* Universal Vitals Bar */}
          <div className="rounded-2xl border border-line bg-surface-2/40 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-navy-900">
              <Activity size={14} className="text-red-500" /> العلامات الحيوية (Vitals)
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <Field label="الضغط BP"><input value={vitals.bp} onChange={(e) => setVitals({ ...vitals, bp: e.target.value })} className={`${inputCls} num h-8 text-xs`} dir="ltr" /></Field>
              <Field label="النبض HR"><input value={vitals.hr} onChange={(e) => setVitals({ ...vitals, hr: e.target.value })} className={`${inputCls} num h-8 text-xs`} dir="ltr" /></Field>
              <Field label="الحرارة °C"><input value={vitals.temp} onChange={(e) => setVitals({ ...vitals, temp: e.target.value })} className={`${inputCls} num h-8 text-xs`} dir="ltr" /></Field>
              <Field label="SpO2 %"><input value={vitals.spo2} onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })} className={`${inputCls} num h-8 text-xs`} dir="ltr" /></Field>
              <Field label="التنفس RR"><input value={vitals.rr} onChange={(e) => setVitals({ ...vitals, rr: e.target.value })} className={`${inputCls} num h-8 text-xs`} dir="ltr" /></Field>
              <Field label="السكر mg/dL"><input value={vitals.glucose} onChange={(e) => setVitals({ ...vitals, glucose: e.target.value })} className={`${inputCls} num h-8 text-xs`} dir="ltr" /></Field>
            </div>
          </div>

          {/* Specialty Dynamic Clinical Panel */}
          {department === "dental" && (
            <div className="space-y-2.5">
              <DentalChartPicker
                teeth={teeth}
                onChange={setTeeth}
                dentalLabOrders={emr.orders
                  .filter((o) => o.orderType === "dental_lab")
                  .slice(0, 5)
                  .map((o) => ({
                    id: o.id,
                    title: typeof o.details.title === "string" ? o.details.title : "تركيبة معمل أسنان",
                    status: o.status,
                  }))}
              />
              <Field label="خطة العلاج وإجراء الأسنان">
                <input value={dentalNotes} onChange={(e) => setDentalNotes(e.target.value)} className={inputCls} placeholder="مثال: سحب عصب سن 16 + تحضير تاج زيركون..." />
              </Field>
            </div>
          )}

          {department === "obgyn" && (
            <div className="space-y-3 rounded-2xl border border-pink-200 bg-pink-50/40 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-extrabold text-pink-900"><Baby size={15} /> متابعة الحمل والنساء والولادة</span>
                {pregInfo && (
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="blue">الأسبوع {pregInfo.weeks} + {pregInfo.days} يوم</Badge>
                    <Badge tone="amber">الثلث {pregInfo.trimester}</Badge>
                    <Badge tone="green">موعد الولادة المتوقع: {pregInfo.edd}</Badge>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Field label="تاريخ آخر دورة (LMP)"><input type="date" value={lmp} onChange={(e) => setLmp(e.target.value)} className={inputCls} dir="ltr" /></Field>
                <Field label="الحمل والولادات (G/P/A)"><input value={gravidaPara} onChange={(e) => setGravidaPara(e.target.value)} className={inputCls} dir="ltr" /></Field>
                <Field label="تقرير السونار والملاحظات"><input value={obUltrasound} onChange={(e) => setObUltrasound(e.target.value)} className={inputCls} placeholder="نبض الجنين، المشيمة..." /></Field>
              </div>
            </div>
          )}

          {department === "pediatrics" && (
            <div className="space-y-2.5 rounded-2xl border border-sky-200 bg-sky-50/40 p-3.5 text-xs">
              <div className="font-extrabold text-sky-900">قياسات نمو الطفل والتطعيمات</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Field label="الوزن (كجم)"><input value={pedWeight} onChange={(e) => setPedWeight(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="الطول (سم)"><input value={pedHeight} onChange={(e) => setPedHeight(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="محيط الرأس (سم)"><input value={pedHead} onChange={(e) => setPedHead(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="التطعيم المعطى/القادم"><input value={pedVaccines} onChange={(e) => setPedVaccines(e.target.value)} className={inputCls} placeholder="مثال: خماسي الجرعة 2" /></Field>
              </div>
            </div>
          )}

          {department === "ophthalmology" && (
            <div className="space-y-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3.5 text-xs">
              <div className="flex items-center gap-1.5 font-extrabold text-indigo-900"><Eye size={15} /> قياسات النظر وضغط العين (OD / OS)</div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-7">
                <Field label="OD SPH"><input value={eyeOdSph} onChange={(e) => setEyeOdSph(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="OD CYL"><input value={eyeOdCyl} onChange={(e) => setEyeOdCyl(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="OD AXIS"><input value={eyeOdAxis} onChange={(e) => setEyeOdAxis(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="OS SPH"><input value={eyeOsSph} onChange={(e) => setEyeOsSph(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="OS CYL"><input value={eyeOsCyl} onChange={(e) => setEyeOsCyl(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="OS AXIS"><input value={eyeOsAxis} onChange={(e) => setEyeOsAxis(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
                <Field label="IOP mmHg"><input value={eyeIop} onChange={(e) => setEyeIop(e.target.value)} className={`${inputCls} num`} dir="ltr" /></Field>
              </div>
            </div>
          )}

          {department === "dermatology" && (
            <div className="space-y-2.5 rounded-2xl border border-purple-200 bg-purple-50/40 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-extrabold text-purple-900"><Sparkles size={15} /> عدّاد جلسات الجلدية والليزر</span>
                <Badge tone={dermaProg.done ? "green" : "blue"}>
                  المنجز: {dermaProg.completed}/{dermaProg.total} ({dermaProg.pct}%) · متبقي {dermaProg.remaining}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Field label="الجهاز / الإجراء"><input value={dermaProtocol} onChange={(e) => setDermaProtocol(e.target.value)} className={inputCls} /></Field>
                <Field label="إجمالي الجلسات"><input type="number" min="1" value={dermaTotal} onChange={(e) => setDermaTotal(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="الجلسات المنجزة">
                  <div className="flex gap-1">
                    <input type="number" min="0" value={dermaDone} onChange={(e) => setDermaDone(e.target.value)} className={`${inputCls} num`} />
                    <Btn size="sm" onClick={() => setDermaDone(String(Math.min(Number(dermaTotal) || 99, (Number(dermaDone) || 0) + 1)))}>+1</Btn>
                  </div>
                </Field>
                <Field label="موعد الجلسة القادمة"><input type="date" value={dermaNextDate} onChange={(e) => setDermaNextDate(e.target.value)} className={inputCls} dir="ltr" /></Field>
              </div>
            </div>
          )}

          {department === "ortho_physio" && (
            <div className="space-y-2.5 rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-extrabold text-amber-900"><HeartPulse size={15} /> العظام وجلسات العلاج الطبيعي</span>
                <Badge tone={orthoProg.done ? "green" : "amber"}>
                  جلسات التأهيل: {orthoProg.completed}/{orthoProg.total} · متبقي {orthoProg.remaining}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Field label="موضع الإصابة"><input value={orthoRegion} onChange={(e) => setOrthoRegion(e.target.value)} className={inputCls} /></Field>
                <Field label="مقياس الألم (1–10)"><input type="number" min="1" max="10" value={orthoPain} onChange={(e) => setOrthoPain(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="إجمالي الجلسات"><input type="number" min="1" value={orthoTotal} onChange={(e) => setOrthoTotal(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="المنجز">
                  <div className="flex gap-1">
                    <input type="number" min="0" value={orthoDone} onChange={(e) => setOrthoDone(e.target.value)} className={`${inputCls} num`} />
                    <Btn size="sm" onClick={() => setOrthoDone(String(Math.min(Number(orthoTotal) || 99, (Number(orthoDone) || 0) + 1)))}>+1</Btn>
                  </div>
                </Field>
              </div>
              <Field label="خطة التأهيل والتمارين"><input value={orthoPlan} onChange={(e) => setOrthoPlan(e.target.value)} className={inputCls} /></Field>
            </div>
          )}

          {department === "internal_er" && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-red-200 bg-red-50/40 p-3 text-xs">
              <span className="font-extrabold text-red-900">تصنيف فرز الطوارئ (Triage):</span>
              {[
                { id: "red" as const, label: "طارئ جداً (أحمر)", cls: "border-red-500 bg-red-600 text-white" },
                { id: "yellow" as const, label: "عاجل (أصفر)", cls: "border-amber-500 bg-amber-500 text-white" },
                { id: "green" as const, label: "مستقر (أخضر)", cls: "border-emerald-500 bg-emerald-600 text-white" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTriage(t.id)}
                  className={`rounded-lg border px-3 py-1 font-bold ${triage === t.id ? t.cls : "border-line bg-white text-sub"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field label="الشكوى الرئيسية (Chief Complaint)">
              <input value={complaint} onChange={(e) => setComplaint(e.target.value)} className={inputCls} placeholder="وصف مختصر لشكوى المريض..." />
            </Field>
            <Field label="التشخيص الطبي (Diagnosis)">
              <input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} className={inputCls} placeholder="التشخيص السريري..." />
            </Field>
          </div>

          <Btn variant="primary" className="btn-3d-primary w-full justify-center" onClick={saveVisit}>
            <CheckCircle2 size={16} /> حفظ الزيارة والروشتة والطلبات في السجل الطبي
          </Btn>
        </div>

        {/* Attached Clinical Orders (prescriptions_and_orders) */}
        <div className="surface-card space-y-3 p-4 sm:p-5 xl:col-span-4">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <FlaskConical size={16} className="text-emerald-600" />
            الروشتة وطلبات المختبر والأشعة
          </h3>
          <div className="space-y-2">
            <Field label="نوع الطلب">
              <select value={newOrderType} onChange={(e) => setNewOrderType(e.target.value as ClinicalOrderType)} className={inputCls}>
                {(["rx", "lab", "radiology", "dental_lab"] as ClinicalOrderType[]).map((t) => (
                  <option key={t} value={t}>{CLINICAL_ORDER_LABELS[t]}</option>
                ))}
              </select>
            </Field>
            <Field label={newOrderType === "rx" ? "اسم الدواء والتركيز" : "اسم التحليل / الأشعة / التركيبة"}>
              <input value={newOrderTitle} onChange={(e) => setNewOrderTitle(e.target.value)} className={inputCls} placeholder={newOrderType === "rx" ? "مثال: أموكسيسيلين 500mg" : "مثال: CBC / أشعة بانوراما..."} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={newOrderType === "rx" ? "الجرعة" : "ملاحظات الطلب"}>
                <input value={newOrderDose} onChange={(e) => setNewOrderDose(e.target.value)} className={inputCls} placeholder={newOrderType === "rx" ? "كل 8 ساعات" : "عاجل..."} />
              </Field>
              {newOrderType === "rx" && (
                <Field label="المدة">
                  <input value={newOrderDuration} onChange={(e) => setNewOrderDuration(e.target.value)} className={inputCls} />
                </Field>
              )}
            </div>
            <Btn variant="secondary" className="w-full justify-center" onClick={addDraftOrder}>
              <Plus size={14} /> إرفاق بالزيارة الحالية
            </Btn>
          </div>

          <div className="space-y-1.5 border-t border-line pt-2.5 text-xs">
            <div className="text-[11px] font-bold text-sub">مرفقات الزيارة الحالية ({draftOrders.length})</div>
            {draftOrders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-3 text-center text-[11px] text-muted">
                أضف دواءً للروشتة أو طلب مختبر/أشعة/معمل أسنان قبل حفظ الزيارة.
              </div>
            ) : (
              draftOrders.map((o, i) => (
                <div key={i} className="flex items-start justify-between gap-2 rounded-lg border border-line bg-surface-2/50 p-2">
                  <div>
                    <Badge tone={o.orderType === "rx" ? "green" : o.orderType === "lab" ? "blue" : "amber"}>
                      {CLINICAL_ORDER_LABELS[o.orderType]}
                    </Badge>
                    <div className="mt-0.5 font-bold text-navy-900">{o.title}</div>
                    {o.dose && <div className="text-[10px] text-muted">{o.dose} {o.orderType === "rx" ? o.duration : ""}</div>}
                  </div>
                  <button type="button" onClick={() => setDraftOrders((prev) => prev.filter((_, j) => j !== i))} className="text-muted hover:text-bad">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Saved Visits & Orders Log */}
      <div className="surface-card space-y-3 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <ClipboardList size={16} className="text-blue-600" />
          سجل الزيارات السريرية المحفوظة ({emr.visits.length})
        </h3>
        {emr.visits.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
            لا توجد زيارات مسجلة بعد — احفظ أول زيارة من الأعلى لطباعة الروشتة وتقرير المريض ومزامنتها مع SQLite.
          </div>
        ) : (
          <div className="space-y-2">
            {emr.visits.slice(0, 12).map((v) => {
              const vOrders = emr.orders.filter((o) => o.visitId === v.id);
              const waText = buildClinicRxWhatsAppText(v, vOrders, companyName);
              return (
                <div key={v.id} className="rounded-2xl border border-line bg-surface-2/40 p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="blue">{MEDICAL_DEPARTMENT_MAP[v.departmentType]?.shortAr}</Badge>
                      <span className="font-extrabold text-navy-900">{v.patientName}</span>
                      <span className="text-muted">· {v.doctorName}</span>
                      <span className="num text-[11px] text-muted">{fmtDate(v.visitDate)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Btn size="sm" onClick={() => openPrint("rx", v, vOrders)}>
                        <FileText size={12} /> روشتة PDF
                      </Btn>
                      <Btn size="sm" variant="secondary" onClick={() => openPrint("report", v, vOrders)}>
                        <Printer size={12} /> تقرير زيارة
                      </Btn>
                      <a
                        href={buildWhatsAppUrl(v.patientPhone || "", waText)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-ok-border bg-ok-soft px-2.5 text-[11px] font-bold text-ok"
                      >
                        <MessageCircle size={12} /> واتساب
                      </a>
                    </div>
                  </div>
                  {v.diagnosis && <div className="text-[11px] text-navy-800"><strong>التشخيص:</strong> {v.diagnosis}</div>}
                  {vOrders.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {vOrders.map((o) => (
                        <button key={o.id} type="button" onClick={() => cycleOrderStatus(o.id)}>
                          <Badge tone={ORDER_STATUS_META[o.status].tone}>
                            {CLINICAL_ORDER_LABELS[o.orderType]}: {o.details.title} ({ORDER_STATUS_META[o.status].labelAr})
                          </Badge>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Printable Official Rx & Visit Report Modal */}
      {printView && (
        <Modal
          onClose={() => setPrintView(null)}
          title={printView.mode === "rx" ? "روشتة طبية رسمية (PDF / طباعة)" : "تقرير زيارة المريض الشامل"}
          footer={
            <>
              <Btn onClick={() => setPrintView(null)}>إغلاق</Btn>
              <a
                href={buildWhatsAppUrl(printView.visit.patientPhone || "", buildClinicRxWhatsAppText(printView.visit, printView.orders, companyName))}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-ok-border bg-ok-soft px-3 text-xs font-bold text-ok"
              >
                <MessageCircle size={14} /> إرسال واتساب
              </a>
              <Btn variant="primary" onClick={() => printModal()}>
                <Printer size={14} /> طباعة / حفظ PDF
              </Btn>
            </>
          }
        >
          <div className="space-y-4 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
            <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
              <div>
                <div className="text-base font-black">{companyName}</div>
                <div className="text-[11px] text-slate-600">
                  {MEDICAL_DEPARTMENT_MAP[printView.visit.departmentType]?.nameAr} — {printView.mode === "rx" ? "وصفة طبية رسمية (Rx)" : "تقرير زيارة طبية"}
                </div>
              </div>
              <div className="text-left text-[11px]">
                <div>التاريخ: <span className="num font-bold">{fmtDate(printView.visit.visitDate)}</span></div>
                <div>الطبيب: <strong>{printView.visit.doctorName}</strong></div>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 font-bold">
              <span>المريض: {printView.visit.patientName}</span>
              {printView.visit.patientPhone && <span dir="ltr">{printView.visit.patientPhone}</span>}
            </div>

            {printView.mode === "report" && (
              <div dir="ltr" className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 p-2.5 text-center text-[11px] sm:grid-cols-6">
                <div>BP: <b className="num">{printView.visit.vitals.bp || "—"}</b></div>
                <div>HR: <b className="num">{printView.visit.vitals.hr || "—"}</b></div>
                <div>Temp: <b className="num">{printView.visit.vitals.temp || "—"}</b></div>
                <div>SpO2: <b className="num">{printView.visit.vitals.spo2 || "—"}</b></div>
                <div>RR: <b className="num">{printView.visit.vitals.rr || "—"}</b></div>
                <div>Glu: <b className="num">{printView.visit.vitals.glucose || "—"}</b></div>
              </div>
            )}

            {printView.visit.diagnosis && (
              <div className="rounded-lg bg-slate-50 p-2.5">
                <strong>التشخيص السريري:</strong> {printView.visit.diagnosis}
              </div>
            )}

            {printView.mode === "report" && printView.visit.departmentType === "dental" && (() => {
              const tMap = (printView.visit.clinicalData?.teeth as Record<string, ToothCondition>) ?? {};
              const entries = Object.entries(tMap);
              if (entries.length === 0) return null;
              return (
                <div className="space-y-1">
                  <div className="font-bold">مخطط الأسنان:</div>
                  <div className="flex flex-wrap gap-1">
                    {entries.map(([num, c]) => (
                      <Badge key={num} tone={TOOTH_CONDITION_META[c].badgeTone}>#{num}: {TOOTH_CONDITION_META[c].labelAr}</Badge>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2">
              <div className="font-serif text-lg font-black text-emerald-700">Rx</div>
              {printView.orders.filter((o) => o.orderType === "rx").length === 0 ? (
                <div className="text-slate-500">لا توجد أدوية مرفقة.</div>
              ) : (
                <ul className="space-y-2">
                  {printView.orders.filter((o) => o.orderType === "rx").map((o, i) => (
                    <li key={o.id} className="border-b border-dashed border-slate-300 pb-1.5">
                      <div className="text-sm font-black">{i + 1}. {o.details.title}</div>
                      <div className="text-slate-700">{o.details.dose} {o.details.duration}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {printView.orders.filter((o) => o.orderType !== "rx").length > 0 && (
              <div className="space-y-1 border-t border-slate-200 pt-2">
                <div className="font-bold">الفحوصات والطلبات المرفقة:</div>
                <ul className="list-disc space-y-0.5 pr-4">
                  {printView.orders.filter((o) => o.orderType !== "rx").map((o) => (
                    <li key={o.id}>
                      <strong>{CLINICAL_ORDER_LABELS[o.orderType]}:</strong> {o.details.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-end justify-between pt-6 text-[11px] text-slate-600">
              <span>توقيع الطبيب: __________________</span>
              <span>ختم العيادة / المركز</span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
