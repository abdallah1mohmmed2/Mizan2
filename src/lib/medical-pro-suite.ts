/**
 * Pure domain suite covering clinical, dental, pharmacy, laboratory,
 * optical workshop, and medical/vet supplies operational safety tools.
 * All storage keys are scoped per isolated `companyId` (activity DB scope).
 */

export function normalizeArabicSearch(raw: string): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, "")
    .trim();
}

export function matchesArabicFuzzy(haystack: string, query: string): boolean {
  const q = normalizeArabicSearch(query);
  if (!q) return true;
  return normalizeArabicSearch(haystack).includes(q);
}

// =============================================================================
// 1. Dental Extended (Pediatric Deciduous Teeth + Multi-Surface + Lab-to-Chair)
// =============================================================================
export const FDI_PEDIATRIC_UPPER_RIGHT = [55, 54, 53, 52, 51];
export const FDI_PEDIATRIC_UPPER_LEFT = [61, 62, 63, 64, 65];
export const FDI_PEDIATRIC_LOWER_RIGHT = [85, 84, 83, 82, 81];
export const FDI_PEDIATRIC_LOWER_LEFT = [71, 72, 73, 74, 75];

export type ToothSurface = "M" | "D" | "O" | "B" | "L";

export const TOOTH_SURFACE_LABELS: Record<ToothSurface, string> = {
  M: "إنسي (M)",
  D: "وحشي (D)",
  O: "إطباقي (O)",
  B: "خدّي (B)",
  L: "لساني (L)",
};

export interface DentalLabReadinessResult {
  ready: boolean;
  labelAr: string;
  tone: "green" | "amber" | "red";
}

export function checkDentalLabReadiness(status: string): DentalLabReadinessResult {
  if (status === "completed" || status === "delivered" || status === "received") {
    return { ready: true, labelAr: "التركيبة جاهزة ومستلمة من المعمل", tone: "green" };
  }
  if (status === "in_progress") {
    return { ready: false, labelAr: "التركيبة قيد التصنيع في المعمل — تأكّد قبل موعد المريض", tone: "amber" };
  }
  if (status === "cancelled") {
    return { ready: false, labelAr: "طلب المعمل ملغى", tone: "red" };
  }
  return { ready: false, labelAr: "لم تُستلم التركيبة بعد — تواصل مع معمل الأسنان", tone: "red" };
}

// =============================================================================
// 2. Pharmacy Safety (Drug Interactions, Duplicates, Controlled Log, Bilingual)
// =============================================================================
export interface DrugInteractionRule {
  a: string;
  b: string;
  severity: "high" | "moderate";
  warningAr: string;
}

const DRUG_INTERACTION_RULES: DrugInteractionRule[] = [
  { a: "وارفارين", b: "اسبرين", severity: "high", warningAr: "خطر نزيف مرتفع عند الجمع بين الوارفارين والأسبرين (Warfarin + Aspirin)." },
  { a: "warfarin", b: "aspirin", severity: "high", warningAr: "خطر نزيف مرتفع عند الجمع بين الوارفارين والأسبرين." },
  { a: "warfarin", b: "ibuprofen", severity: "high", warningAr: "تفاعل خطر: الإيبوبروفين يزيد خطر النزيف مع الوارفارين." },
  { a: "وارفارين", b: "ايبوبروفين", severity: "high", warningAr: "تفاعل خطر: الإيبوبروفين يزيد خطر النزيف مع الوارفارين." },
  { a: "sildenafil", b: "nitroglycerin", severity: "high", warningAr: "ممنوع الجمع: هبوط حاد وخطير في ضغط الدم." },
  { a: "سيلدينافيل", b: "نيتروجليسرين", severity: "high", warningAr: "ممنوع الجمع: هبوط حاد وخطير في ضغط الدم." },
  { a: "clarithromycin", b: "simvastatin", severity: "moderate", warningAr: "تفاعل متوسط: قد يرفع خطر آلام العضلات (اضبط الجرعة أو استبدل المضاد)." },
  { a: "metformin", b: "contrast", severity: "high", warningAr: "تحذير: يُوقف الميتفورمين مؤقتاً قبل/بعد الصبغة التشخيصية." },
  { a: "ciprofloxacin", b: "antacid", severity: "moderate", warningAr: "تفاعل امتصاص: اترك فارق ساعتين على الأقل بين المضاد ومضاد الحموضة." },
  { a: "اموكسيسيلين", b: "ميثوتريكسات", severity: "moderate", warningAr: "تفاعل متوسط: قد يزيد مستوى الميثوتريكسات في الدم." },
  { a: "omeprazole", b: "clopidogrel", severity: "high", warningAr: "تفاعل مهم: الأوميبرازول يقلل فعالية الكلوبيدوجريل (بلافيكس) في حماية القلب؛ يُفضّل البانتوبرازول." },
  { a: "اوميبرازول", b: "كلوبيدوجريل", severity: "high", warningAr: "تفاعل مهم: الأوميبرازول يقلل فعالية الكلوبيدوجريل (بلافيكس)؛ يُفضّل البانتوبرازول." },
  { a: "amoxicillin", b: "warfarin", severity: "moderate", warningAr: "تفاعل متوسط: الأموكسيسيلين قد يرفع INR ويزيد خطر النزيف مع الوارفارين." },
  { a: "اموكسيسيلين", b: "وارفارين", severity: "moderate", warningAr: "تفاعل متوسط: الأموكسيسيلين قد يرفع INR ويزيد خطر النزيف مع الوارفارين." },
  { a: "azithromycin", b: "warfarin", severity: "high", warningAr: "تفاعل خطر: الأزيثروميسين يضاعف خطر النزيف مع الوارفارين — راجع الطبيب." },
  { a: "ازيثروميسين", b: "وارفارين", severity: "high", warningAr: "تفاعل خطر: الأزيثروميسين يضاعف خطر النزيف مع الوارفارين — راجع الطبيب." },
  { a: "metformin", b: "alcohol", severity: "high", warningAr: "تحذير خطير: الجمع بين الميتفورمين والكحول يرفع خطر الحماض اللاكتيكي." },
];

export interface SafetyAlert {
  kind: "interaction" | "duplicate";
  severity: "high" | "moderate";
  messageAr: string;
}

export function checkDrugSafety(drugs: Array<{ tradeName: string; scientificName?: string }>): SafetyAlert[] {
  const alerts: SafetyAlert[] = [];
  const seenSci = new Map<string, string>();
  const normalizedList = drugs.map((d) => ({
    trade: d.tradeName.trim(),
    sci: normalizeArabicSearch(d.scientificName || d.tradeName),
    raw: normalizeArabicSearch(`${d.tradeName} ${d.scientificName || ""}`),
  }));

  for (const item of normalizedList) {
    if (!item.sci) continue;
    const prev = seenSci.get(item.sci);
    if (prev) {
      alerts.push({
        kind: "duplicate",
        severity: "moderate",
        messageAr: `تكرار المادة الفعالة: «${item.trade}» يشترك في نفس المادة الفعالة مع «${prev}».`,
      });
    } else {
      seenSci.set(item.sci, item.trade);
    }
  }

  for (const rule of DRUG_INTERACTION_RULES) {
    const aNorm = normalizeArabicSearch(rule.a);
    const bNorm = normalizeArabicSearch(rule.b);
    const hasA = normalizedList.some((d) => d.raw.includes(aNorm));
    const hasB = normalizedList.some((d) => d.raw.includes(bNorm));
    if (hasA && hasB) {
      alerts.push({
        kind: "interaction",
        severity: rule.severity,
        messageAr: rule.warningAr,
      });
    }
  }
  return alerts;
}

export function formatBilingualDosageLabel(input: {
  drugName: string;
  dose: string;
  everyHours: string;
  mealTiming: "بعد الأكل" | "قبل الأكل" | "مع الأكل" | "عند اللزوم";
  durationDays: string;
}): { ar: string; en: string } {
  const mealMap: Record<typeof input.mealTiming, string> = {
    "بعد الأكل": "after meals",
    "قبل الأكل": "before meals",
    "مع الأكل": "with food",
    "عند اللزوم": "as needed (PRN)",
  };
  const doseEn = input.dose
    .replace(/كبسولة واحدة|كبسولة/g, "capsule")
    .replace(/حبة واحدة|قرص واحد|حبة|قرص/g, "tablet")
    .replace(/ملعقة صغيرة/g, "tsp")
    .replace(/ملعقة كبيرة|ملعقة/g, "tbsp")
    .replace(/قطرات|قطرة/g, "drop(s)")
    .replace(/بخة/g, "puff")
    .replace(/مل/g, "ml")
    .replace(/\s+/g, " ")
    .trim();
  const ar = `${input.drugName} — ${input.dose} كل ${input.everyHours} ساعات ${input.mealTiming} لمدة ${input.durationDays} أيام.`;
  const en = `${input.drugName} — Take ${doseEn} every ${input.everyHours} hrs ${mealMap[input.mealTiming]} for ${input.durationDays} day(s).`;
  return { ar, en };
}

export function classifyPosExpiryDays(expiryDate: string | undefined, todayIso: string): "expired" | "soon" | "ok" {
  if (!expiryDate) return "ok";
  const exp = new Date(`${expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
  const tod = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(exp) || !Number.isFinite(tod)) return "ok";
  const diffDays = Math.round((exp - tod) / 86_400_000);
  if (diffDays <= 0) return "expired";
  if (diffDays <= 90) return "soon";
  return "ok";
}

// =============================================================================
// 3. Lab Results, Reference Ranges, Critical Flags, Delta Checks & Barcode
// =============================================================================
export type LabFlag = "normal" | "low" | "high" | "critical_low" | "critical_high";

export interface LabEvaluation {
  flag: LabFlag;
  labelAr: string;
  tone: "green" | "amber" | "red";
  deltaPct: number | null;
  deltaAlert: boolean;
}

export function evaluateLabResult(input: {
  value: number;
  refMin: number;
  refMax: number;
  prevValue?: number | null;
}): LabEvaluation {
  const { value, refMin, refMax, prevValue } = input;
  const span = Math.max(0.0001, refMax - refMin);
  let flag: LabFlag = "normal";
  let labelAr = "طبيعي (Normal)";
  let tone: LabEvaluation["tone"] = "green";

  if (value < refMin - span * 0.5) {
    flag = "critical_low";
    labelAr = "منخفض حرج (Critical Low)";
    tone = "red";
  } else if (value > refMax + span * 0.5) {
    flag = "critical_high";
    labelAr = "مرتفع حرج (Critical High)";
    tone = "red";
  } else if (value < refMin) {
    flag = "low";
    labelAr = "منخفض (Low)";
    tone = "amber";
  } else if (value > refMax) {
    flag = "high";
    labelAr = "مرتفع (High)";
    tone = "amber";
  }

  let deltaPct: number | null = null;
  let deltaAlert = false;
  if (typeof prevValue === "number" && Number.isFinite(prevValue) && prevValue !== 0) {
    deltaPct = Math.round(((value - prevValue) / Math.abs(prevValue)) * 100);
    deltaAlert = Math.abs(deltaPct) >= 30;
  }

  return { flag, labelAr, tone, deltaPct, deltaAlert };
}

export function buildLabTubeBarcode(sampleId: string, patientName: string, date: string): string {
  const cleanId = (sampleId || "SMP").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(-8);
  const compactDate = (date || "").replace(/-/g, "").slice(2, 8) || "000000";
  const checksum = Array.from(`${cleanId}${compactDate}${patientName}`).reduce((s, ch) => (s + ch.charCodeAt(0)) % 97, 0);
  return `LB-${compactDate}-${cleanId}-${String(checksum).padStart(2, "0")}`;
}

// =============================================================================
// 4. Optical Workshop Extended Rx (Prism, ADD, R/L PD, Lens Index, Stages)
// =============================================================================
export type LensIndex = "1.56" | "1.61" | "1.67" | "1.74";
export type OpticalWorkshopStage = "cutting" | "tinting" | "fitting" | "quality" | "ready" | "delivered";

export const OPTICAL_STAGE_LABELS: Record<OpticalWorkshopStage, string> = {
  cutting: "قص العدسات",
  tinting: "طلاء / تلوين",
  fitting: "تركيب الإطار",
  quality: "فحص الجودة",
  ready: "جاهزة للاستلام",
  delivered: "تم التسليم",
};

export interface ExtendedOpticalSpec {
  id: string;
  customerName: string;
  phone: string;
  date: string;
  rightSph: string;
  rightCyl: string;
  rightAxis: string;
  rightPrism: string;
  rightPd: string;
  leftSph: string;
  leftCyl: string;
  leftAxis: string;
  leftPrism: string;
  leftPd: string;
  add: string;
  lensIndex: LensIndex;
  frameBrand: string;
  frameSize: string;
  stage: OpticalWorkshopStage;
  totalPrice: number;
  deposit: number;
}

export function buildOpticalReadyWhatsApp(spec: Pick<ExtendedOpticalSpec, "customerName" | "frameBrand" | "lensIndex" | "totalPrice" | "deposit">, companyName: string): string {
  const remaining = Math.max(0, spec.totalPrice - spec.deposit);
  return `مرحباً ${spec.customerName}، نظارتكم الطبية (${spec.frameBrand || "إطار خاص"} — عدسة ${spec.lensIndex}) جاهزة للاستلام من ${companyName}. المتبقي عند الاستلام: ${remaining.toLocaleString("en-US")}.`;
}

// =============================================================================
// 5. Medical/Vet Supplies (Calibration, Cold-Chain Temp Log, Batch Recall)
// =============================================================================
export interface CalibrationRecord {
  id: string;
  deviceName: string;
  serialNo: string;
  clientName: string;
  lastDate: string;
  nextDueDate: string;
  certificateNo: string;
}

export interface ColdChainTempLog {
  id: string;
  unitName: string;
  recordedAt: string;
  tempC: number;
  minC: number;
  maxC: number;
  operator: string;
}

export function classifyCalibrationStatus(nextDueDate: string, todayIso: string): { labelAr: string; tone: "green" | "amber" | "red" } {
  const due = new Date(`${nextDueDate.slice(0, 10)}T00:00:00Z`).getTime();
  const tod = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(due) || !Number.isFinite(tod)) return { labelAr: "غير محدد", tone: "amber" };
  const days = Math.round((due - tod) / 86_400_000);
  if (days < 0) return { labelAr: `متأخر ${Math.abs(days)} يوم`, tone: "red" };
  if (days <= 30) return { labelAr: `مستحق خلال ${days} يوم`, tone: "amber" };
  return { labelAr: "ساري المعايرة", tone: "green" };
}

export function isTempExcursion(tempC: number, minC: number, maxC: number): boolean {
  return tempC < minC || tempC > maxC;
}

export interface BatchShipment {
  id: string;
  batchNo: string;
  productName: string;
  customerName: string;
  qty: number;
  date: string;
  phone?: string;
}

export function traceBatchRecall(shipments: BatchShipment[], batchNo: string): BatchShipment[] {
  const q = normalizeArabicSearch(batchNo);
  if (!q) return [];
  return shipments.filter((s) => normalizeArabicSearch(s.batchNo).includes(q));
}

// =============================================================================
// 6. Patient Timeline & Clinic Forms (Sick Leave, Consent, Reminder)
// =============================================================================
export interface PatientTimelineEvent {
  id: string;
  date: string;
  kind: "visit" | "rx" | "lab" | "optical" | "queue";
  title: string;
  detail: string;
}

export function buildPatientTimeline(input: {
  patientName: string;
  visits: Array<{ id: string; visitDate: string; diagnosis?: string; departmentType?: string }>;
  orders: Array<{ id: string; createdAt?: string; orderType: string; status?: string; details?: Record<string, unknown> }>;
  queue: Array<{ id: string; date?: string; time?: string; status?: string; doctorName?: string }>;
  optical: Array<{ id: string; date: string; frameBrand?: string; stage?: string }>;
}): PatientTimelineEvent[] {
  const events: PatientTimelineEvent[] = [];
  for (const v of input.visits) {
    events.push({
      id: `v-${v.id}`,
      date: v.visitDate,
      kind: "visit",
      title: `زيارة سريرية (${v.departmentType || "عيادة"})`,
      detail: v.diagnosis || "بدون تشخيص مسجل",
    });
  }
  for (const o of input.orders) {
    const titleStr = typeof o.details?.title === "string" ? o.details.title : o.orderType;
    events.push({
      id: `o-${o.id}`,
      date: (o.createdAt || "").slice(0, 10),
      kind: o.orderType === "lab" || o.orderType === "radiology" ? "lab" : "rx",
      title: o.orderType === "rx" ? `روشتة: ${titleStr}` : `طلب طبي (${o.orderType}): ${titleStr}`,
      detail: `الحالة: ${o.status || "pending"}`,
    });
  }
  for (const q of input.queue) {
    events.push({
      id: `q-${q.id}`,
      date: q.date || "",
      kind: "queue",
      title: `موعد — د. ${q.doctorName || "الطبيب"}`,
      detail: `${q.time || ""} · الحالة: ${q.status || "waiting"}`,
    });
  }
  for (const op of input.optical) {
    events.push({
      id: `op-${op.id}`,
      date: op.date,
      kind: "optical",
      title: `طلب نظارة (${op.frameBrand || "تفصيل"})`,
      detail: `المرحلة: ${op.stage || "cutting"}`,
    });
  }
  return events.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

export function buildAppointmentReminderWhatsApp(input: {
  patientName: string;
  doctorName: string;
  date: string;
  time: string;
  companyName: string;
}): string {
  return `مرحباً ${input.patientName}، نذكركم بموعدكم في ${input.companyName} مع د. ${input.doctorName} يوم ${input.date} الساعة ${input.time}. نتمنى لكم دوام الصحة والعافية.`;
}

function escHtml(v: string): string {
  return v.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] ?? ch));
}

export function buildSickLeaveHtml(input: {
  companyName: string;
  patientName: string;
  doctorName: string;
  diagnosis: string;
  fromDate: string;
  days: number;
}): string {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>إجازة مرضية</title>
  <style>body{font-family:system-ui,sans-serif;padding:32px;color:#0f172a;max-width:740px;margin:auto}
  .card{border:2px solid #0f172a;border-radius:16px;padding:28px}.row{display:flex;justify-content:space-between;border-bottom:1px solid #cbd5e1;padding:8px 0}
  .sig{margin-top:48px;display:flex;justify-content:space-between;font-weight:700}</style></head>
  <body><div class="card"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
  <div><h1 style="margin:0;font-size:20px">${escHtml(input.companyName)}</h1><small>تقرير إجازة مرضية رسمي</small></div>
  <div dir="ltr" style="text-align:left"><strong>SICK LEAVE CERTIFICATE</strong><br><small>Official Medical Notice</small></div></div>
  <div class="row"><span><strong>اسم المريض / Patient:</strong></span><span>${escHtml(input.patientName)}</span></div>
  <div class="row"><span><strong>الطبيب المعالج / Physician:</strong></span><span>د. ${escHtml(input.doctorName)}</span></div>
  <div class="row"><span><strong>التشخيص / Diagnosis:</strong></span><span>${escHtml(input.diagnosis)}</span></div>
  <div class="row"><span><strong>بداية الإجازة / Start Date:</strong></span><span dir="ltr">${escHtml(input.fromDate)}</span></div>
  <div class="row"><span><strong>المدة الموصى بها / Duration:</strong></span><span>${input.days} يوم / Day(s)</span></div>
  <p style="margin-top:18px;font-size:13px;line-height:1.8">يشهد الطبيب الموقّع أدناه بأن المريض راجع العيادة ويحتاج إلى راحة طبية للمدة المذكورة أعلاه.</p>
  <div class="sig"><span>ختم المنشأة / Clinic Stamp</span><span>توقيع الطبيب / Doctor Signature</span></div>
  </div></body></html>`;
}

export function buildConsentFormHtml(input: {
  companyName: string;
  patientName: string;
  procedure: string;
  date: string;
  risksNote: string;
}): string {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>إقرار وموافقة مريض</title>
  <style>body{font-family:system-ui,sans-serif;padding:32px;color:#0f172a;max-width:740px;margin:auto}
  .card{border:2px solid #1e3a8a;border-radius:16px;padding:28px}.row{display:flex;justify-content:space-between;border-bottom:1px solid #cbd5e1;padding:8px 0}
  .sig{margin-top:48px;display:flex;justify-content:space-between;font-weight:700}</style></head>
  <body><div class="card"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
  <div><h1 style="margin:0;font-size:20px">${escHtml(input.companyName)}</h1><small>نموذج موافقة طبية مستنيرة</small></div>
  <div dir="ltr" style="text-align:left"><strong>INFORMED CONSENT</strong><br><small>${escHtml(input.date)}</small></div></div>
  <div class="row"><span><strong>المريض / Patient:</strong></span><span>${escHtml(input.patientName)}</span></div>
  <div class="row"><span><strong>الإجراء الطبي / Procedure:</strong></span><span>${escHtml(input.procedure)}</span></div>
  <p style="margin-top:16px;font-size:13px;line-height:1.9">أقر أنا المريض المذكور أعلاه (أو ولي أمري) بأنني تلقيت شرحاً واضحاً حول طبيعة الإجراء الطبي والبدائل المتاحة والمضاعفات المحتملة وأوافق عليه بكامل إرادتي.<br>
  <strong>ملاحظات ومخاطر مشروحة:</strong> ${escHtml(input.risksNote || "المضاعفات الاعتيادية للإجراء كما شرحها الطبيب.")}</p>
  <div class="sig"><span>توقيع المريض أو ولي الأمر</span><span>توقيع الطبيب الشارح</span></div>
  </div></body></html>`;
}

// =============================================================================
// 7. Scoped Persistence Store for Extended Medical Suite Records
// =============================================================================
export interface ControlledDrugLogEntry {
  id: string;
  date: string;
  drugName: string;
  patientName: string;
  doctorName: string;
  rxNo: string;
  qty: number;
}

export interface LabResultRecord {
  id: string;
  sampleId: string;
  barcode: string;
  patientName: string;
  testName: string;
  value: number;
  unit: string;
  refMin: number;
  refMax: number;
  prevValue: number | null;
  date: string;
}

export interface MedicalProSuiteState {
  controlledLogs: ControlledDrugLogEntry[];
  labResults: LabResultRecord[];
  opticalSpecs: ExtendedOpticalSpec[];
  calibrations: CalibrationRecord[];
  coldChainLogs: ColdChainTempLog[];
  batchShipments: BatchShipment[];
}

export const EMPTY_MEDICAL_PRO_STATE: MedicalProSuiteState = {
  controlledLogs: [],
  labResults: [],
  opticalSpecs: [],
  calibrations: [],
  coldChainLogs: [],
  batchShipments: [],
};

export function medicalProStorageKey(companyId: string): string {
  return `mizan-medical-pro:${companyId || "primary"}`;
}

export function loadMedicalProState(companyId: string): MedicalProSuiteState {
  if (typeof window === "undefined") return EMPTY_MEDICAL_PRO_STATE;
  try {
    const raw = window.localStorage.getItem(medicalProStorageKey(companyId));
    if (!raw) return EMPTY_MEDICAL_PRO_STATE;
    const p = JSON.parse(raw) as Partial<MedicalProSuiteState>;
    return {
      controlledLogs: Array.isArray(p.controlledLogs) ? p.controlledLogs : [],
      labResults: Array.isArray(p.labResults) ? p.labResults : [],
      opticalSpecs: Array.isArray(p.opticalSpecs) ? p.opticalSpecs : [],
      calibrations: Array.isArray(p.calibrations) ? p.calibrations : [],
      coldChainLogs: Array.isArray(p.coldChainLogs) ? p.coldChainLogs : [],
      batchShipments: Array.isArray(p.batchShipments) ? p.batchShipments : [],
    };
  } catch {
    return EMPTY_MEDICAL_PRO_STATE;
  }
}

export function saveMedicalProState(companyId: string, state: MedicalProSuiteState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(medicalProStorageKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist medical-pro state:", err);
    return false;
  }
}
