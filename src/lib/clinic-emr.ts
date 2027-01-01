import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Config-Driven Medical Departments & Sub-Profiles
// =============================================================================
export type MedicalDepartmentType =
  | "dental"
  | "obgyn"
  | "pediatrics"
  | "ophthalmology"
  | "dermatology"
  | "ortho_physio"
  | "internal_er"
  | "lab_radiology";

export type ClinicalOrderType = "rx" | "lab" | "radiology" | "dental_lab";
export type ClinicalOrderStatus = "pending" | "in_progress" | "completed" | "cancelled";

export interface MedicalDepartmentMeta {
  id: MedicalDepartmentType;
  nameAr: string;
  shortAr: string;
  descriptionAr: string;
  accentClass: string;
  defaultFee: number;
  orderShortcuts: ClinicalOrderType[];
}

export const MEDICAL_DEPARTMENTS: MedicalDepartmentMeta[] = [
  {
    id: "dental",
    nameAr: "عيادة الأسنان والتقويم",
    shortAr: "الأسنان",
    descriptionAr: "مخطط أسنان تفاعلي (32 سن FDI)، جلسات علاج عصب وتركيبات، وطلبات معمل الأسنان.",
    accentClass: "border-cyan-300 bg-cyan-50 text-cyan-800",
    defaultFee: 5000,
    orderShortcuts: ["rx", "radiology", "dental_lab"],
  },
  {
    id: "obgyn",
    nameAr: "النساء والولادة",
    shortAr: "النساء والولادة",
    descriptionAr: "متابعة الحمل، حساب موعد الولادة المتوقع تلقائياً، عدد الولادات، وملاحظات السونار.",
    accentClass: "border-pink-300 bg-pink-50 text-pink-800",
    defaultFee: 6000,
    orderShortcuts: ["rx", "lab", "radiology"],
  },
  {
    id: "pediatrics",
    nameAr: "طب الأطفال وحديثي الولادة",
    shortAr: "الأطفال",
    descriptionAr: "قياسات النمو (الوزن والطول ومحيط الرأس)، ومؤشر التطعيمات المجدولة.",
    accentClass: "border-sky-300 bg-sky-50 text-sky-800",
    defaultFee: 4500,
    orderShortcuts: ["rx", "lab"],
  },
  {
    id: "ophthalmology",
    nameAr: "طب وجراحة العيون",
    shortAr: "العيون",
    descriptionAr: "قياسات النظر (OD/OS SPH/CYL/AXIS)، حدة الإبصار، وضغط العين IOP.",
    accentClass: "border-indigo-300 bg-indigo-50 text-indigo-800",
    defaultFee: 6000,
    orderShortcuts: ["rx", "lab"],
  },
  {
    id: "dermatology",
    nameAr: "الجلدية والتجميل والليزر",
    shortAr: "الجلدية والتجميل",
    descriptionAr: "عداد جلسات الليزر والعناية بالبشرة، البروتوكول، وتاريخ الجلسة القادمة.",
    accentClass: "border-purple-300 bg-purple-50 text-purple-800",
    defaultFee: 8000,
    orderShortcuts: ["rx", "lab"],
  },
  {
    id: "ortho_physio",
    nameAr: "العظام والعلاج الطبيعي",
    shortAr: "العظام والتأهيل",
    descriptionAr: "موضع الإصابة، مقياس الألم (1–10)، عداد جلسات التأهيل، وطلبات الأشعة.",
    accentClass: "border-amber-300 bg-amber-50 text-amber-800",
    defaultFee: 7000,
    orderShortcuts: ["rx", "radiology"],
  },
  {
    id: "internal_er",
    nameAr: "الباطنية والطوارئ",
    shortAr: "الباطنية والطوارئ",
    descriptionAr: "العلامات الحيوية الكاملة، فرز الطوارئ (أحمر/أصفر/أخضر)، والتشخيص السريري.",
    accentClass: "border-red-300 bg-red-50 text-red-800",
    defaultFee: 5000,
    orderShortcuts: ["rx", "lab", "radiology"],
  },
  {
    id: "lab_radiology",
    nameAr: "المختبر والأشعة التشخيصية",
    shortAr: "المختبر والأشعة",
    descriptionAr: "متابعة طلبات التحاليل والأشعة المحوّلة من كافة أقسام المركز.",
    accentClass: "border-emerald-300 bg-emerald-50 text-emerald-800",
    defaultFee: 4000,
    orderShortcuts: ["lab", "radiology"],
  },
];

export const MEDICAL_DEPARTMENT_MAP: Record<MedicalDepartmentType, MedicalDepartmentMeta> =
  Object.fromEntries(MEDICAL_DEPARTMENTS.map((d) => [d.id, d])) as Record<
    MedicalDepartmentType,
    MedicalDepartmentMeta
  >;

export interface ClinicSubProfilePreset {
  id: string;
  nameAr: string;
  taglineAr: string;
  departments: MedicalDepartmentType[];
}

export const CLINIC_SUB_PROFILE_PRESETS: ClinicSubProfilePreset[] = [
  {
    id: "integrated_center",
    nameAr: "مركز طبي متكامل (كل التخصصات)",
    taglineAr: "تفعيل جميع الأقسام الثمانية مع المختبر والأشعة",
    departments: MEDICAL_DEPARTMENTS.map((d) => d.id),
  },
  {
    id: "dental_clinic",
    nameAr: "عيادة أسنان متخصصة",
    taglineAr: "مخطط الأسنان ومعمل التركيبات والأشعة",
    departments: ["dental", "lab_radiology"],
  },
  {
    id: "obgyn_clinic",
    nameAr: "عيادة نساء وولادة",
    taglineAr: "متابعة الحمل والولادة والمختبر",
    departments: ["obgyn", "lab_radiology"],
  },
  {
    id: "pediatrics_clinic",
    nameAr: "عيادة أطفال",
    taglineAr: "النمو والتطعيمات والمختبر",
    departments: ["pediatrics", "lab_radiology"],
  },
  {
    id: "derma_cosmetic",
    nameAr: "مركز جلدية وتجميل وليزر",
    taglineAr: "باقات وعدّاد جلسات الليزر والبشرة",
    departments: ["dermatology"],
  },
  {
    id: "ortho_rehab",
    nameAr: "مركز عظام وعلاج طبيعي",
    taglineAr: "جلسات التأهيل ومقياس الألم والأشعة",
    departments: ["ortho_physio", "lab_radiology"],
  },
  {
    id: "eye_clinic",
    nameAr: "عيادة عيون وبصريات",
    taglineAr: "فحص النظر وضغط العين",
    departments: ["ophthalmology"],
  },
  {
    id: "internal_er_clinic",
    nameAr: "عيادة باطنية وطوارئ",
    taglineAr: "العلامات الحيوية وفرز الطوارئ والتحاليل",
    departments: ["internal_er", "lab_radiology"],
  },
];

// =============================================================================
// 2. Dental Chart (FDI 32 Teeth) & Clinical Data Shapes
// =============================================================================
export type ToothCondition =
  | "healthy"
  | "caries"
  | "filling"
  | "rct"
  | "extraction"
  | "crown"
  | "implant";

export const TOOTH_CONDITION_META: Record<
  ToothCondition,
  { labelAr: string; chipClass: string; badgeTone: "green" | "red" | "blue" | "amber" | "gray" }
> = {
  healthy: { labelAr: "سليم", chipClass: "border-slate-200 bg-white text-slate-700", badgeTone: "green" },
  caries: { labelAr: "تسوس", chipClass: "border-red-400 bg-red-100 text-red-900", badgeTone: "red" },
  filling: { labelAr: "حشوة", chipClass: "border-blue-400 bg-blue-100 text-blue-900", badgeTone: "blue" },
  rct: { labelAr: "علاج عصب", chipClass: "border-purple-400 bg-purple-100 text-purple-900", badgeTone: "amber" },
  extraction: { labelAr: "مخلوع/للخلع", chipClass: "border-slate-500 bg-slate-800 text-white", badgeTone: "gray" },
  crown: { labelAr: "تاج/تركيبة", chipClass: "border-amber-400 bg-amber-100 text-amber-900", badgeTone: "amber" },
  implant: { labelAr: "زراعة", chipClass: "border-emerald-400 bg-emerald-100 text-emerald-900", badgeTone: "green" },
};

export const FDI_UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11];
export const FDI_UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28];
export const FDI_LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41];
export const FDI_LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38];

export interface ClinicVitals {
  bp: string;
  hr: string;
  temp: string;
  spo2: string;
  rr: string;
  glucose: string;
}

export interface ClinicDoctorRecord {
  id: string;
  name: string;
  department: MedicalDepartmentType;
  commissionPct: number;
  phone: string;
  active: boolean;
}

export interface ClinicDoctorPayout {
  id: string;
  doctorId: string;
  doctorName: string;
  amount: number;
  currency: CurCode;
  date: string;
  entryNo?: string;
  note?: string;
}

export interface ClinicServiceInvoice {
  id: string;
  visitId?: string;
  date: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  department: MedicalDepartmentType;
  serviceName: string;
  totalAmount: number;
  patientShare: number;
  insuranceShare: number;
  insuranceCompany: string;
  doctorPct: number;
  doctorShare: number;
  clinicShare: number;
  isFreeFollowUp: boolean;
  currency: CurCode;
  entryNo?: string;
}

export interface MedicalVisitRecord {
  id: string;
  patientId: string;
  patientName: string;
  patientPhone?: string;
  doctorId: string;
  doctorName: string;
  departmentType: MedicalDepartmentType;
  visitDate: string;
  isFreeFollowUp?: boolean;
  chiefComplaint: string;
  vitals: ClinicVitals;
  diagnosis: string;
  clinicalData: Record<string, unknown>;
  invoiceId?: string;
  status: "open" | "completed";
}

export interface ClinicalOrderRecord {
  id: string;
  visitId: string;
  orderType: ClinicalOrderType;
  details: {
    title: string;
    dose?: string;
    duration?: string;
    notes?: string;
  };
  status: ClinicalOrderStatus;
  createdAt: string;
}

export interface ClinicEmrState {
  activePresetId: string;
  enabledDepartments: MedicalDepartmentType[];
  doctors: ClinicDoctorRecord[];
  visits: MedicalVisitRecord[];
  orders: ClinicalOrderRecord[];
  invoices: ClinicServiceInvoice[];
  payouts: ClinicDoctorPayout[];
}

export const CLINICAL_ORDER_LABELS: Record<ClinicalOrderType, string> = {
  rx: "روشتة دوائية (Rx)",
  lab: "طلب مختبر (Lab)",
  radiology: "طلب أشعة (Radiology)",
  dental_lab: "معمل أسنان (Dental Lab)",
};

export const ORDER_STATUS_META: Record<ClinicalOrderStatus, { labelAr: string; tone: "amber" | "blue" | "green" | "gray" }> = {
  pending: { labelAr: "قيد الانتظار", tone: "amber" },
  in_progress: { labelAr: "قيد التنفيذ", tone: "blue" },
  completed: { labelAr: "مكتمل", tone: "green" },
  cancelled: { labelAr: "ملغى", tone: "gray" },
};

// =============================================================================
// 3. Pure Clinical & Accounting Calculations
// =============================================================================
export function computePregnancyEdd(
  lmpIso: string,
  refDateIso: string,
): { edd: string; weeks: number; days: number; trimester: 1 | 2 | 3 } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lmpIso.trim())) return null;
  const lmpMs = Date.parse(`${lmpIso.trim()}T00:00:00Z`);
  const refMs = Date.parse(`${refDateIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(lmpMs) || !Number.isFinite(refMs)) return null;
  const eddMs = lmpMs + 280 * 86_400_000;
  const edd = new Date(eddMs).toISOString().slice(0, 10);
  const elapsedDays = Math.max(0, Math.floor((refMs - lmpMs) / 86_400_000));
  const weeks = Math.floor(elapsedDays / 7);
  const days = elapsedDays % 7;
  const trimester: 1 | 2 | 3 = weeks < 14 ? 1 : weeks < 28 ? 2 : 3;
  return { edd, weeks, days, trimester };
}

export function computeSessionProgress(totalSessions: number, completedSessions: number): {
  total: number;
  completed: number;
  remaining: number;
  pct: number;
  done: boolean;
} {
  const total = Math.max(1, Math.floor(Number(totalSessions) || 1));
  const completed = Math.min(total, Math.max(0, Math.floor(Number(completedSessions) || 0)));
  const remaining = Math.max(0, total - completed);
  const pct = Math.round((completed / total) * 100);
  return { total, completed, remaining, pct, done: remaining === 0 };
}

function cashAccForCurrency(cur: CurCode): string {
  if (cur === "SAR") return "1112";
  if (cur === "USD") return "1113";
  return "1101";
}

export function computeClinicInvoiceSplit(input: {
  totalAmount: number;
  doctorPct: number;
  insuranceCoveredPct?: number;
  isFreeFollowUp?: boolean;
}): {
  totalAmount: number;
  patientShare: number;
  insuranceShare: number;
  doctorShare: number;
  clinicShare: number;
} {
  if (input.isFreeFollowUp) {
    return { totalAmount: 0, patientShare: 0, insuranceShare: 0, doctorShare: 0, clinicShare: 0 };
  }
  const total = Math.max(0, round2(Number(input.totalAmount) || 0));
  const insPct = Math.min(100, Math.max(0, Number(input.insuranceCoveredPct) || 0));
  const docPct = Math.min(100, Math.max(0, Number(input.doctorPct) || 0));
  const insuranceShare = round2((total * insPct) / 100);
  const patientShare = round2(total - insuranceShare);
  const doctorShare = round2((total * docPct) / 100);
  const clinicShare = round2(total - doctorShare);
  return { totalAmount: total, patientShare, insuranceShare, doctorShare, clinicShare };
}

export function buildClinicServiceEntryInput(input: {
  date: string;
  patientName: string;
  doctorName: string;
  departmentName: string;
  serviceName: string;
  totalAmount: number;
  doctorPct: number;
  insuranceCoveredPct?: number;
  insuranceCompany?: string;
  insurancePartyId?: string;
  isFreeFollowUp?: boolean;
  cur?: CurCode;
  rate?: number;
}): { entry: EntryInput | null; split: ReturnType<typeof computeClinicInvoiceSplit> } {
  const split = computeClinicInvoiceSplit({
    totalAmount: input.totalAmount,
    doctorPct: input.doctorPct,
    insuranceCoveredPct: input.insuranceCoveredPct,
    isFreeFollowUp: input.isFreeFollowUp,
  });
  if (split.totalAmount <= 0) {
    return { entry: null, split };
  }
  const cur: CurCode = input.cur ?? "YER";
  const rate = input.rate ?? 1;
  const desc = `خدمة طبية (${input.departmentName}): ${input.serviceName} — المريض: ${input.patientName} — الطبيب: ${input.doctorName}`;
  const lines: EntryInput["lines"] = [];

  if (split.patientShare > 0) {
    lines.push({
      acc: cashAccForCurrency(cur),
      dr: split.patientShare,
      cr: 0,
      memo: `تحصيل المريض ${input.patientName}`,
    });
  }
  if (split.insuranceShare > 0) {
    // Post to AR 1121 only when a real insurance party is linked; otherwise park safely under cash/revenue memo.
    lines.push(
      input.insurancePartyId
        ? {
            acc: "1121",
            dr: split.insuranceShare,
            cr: 0,
            party: input.insurancePartyId,
            memo: `مطالبة تأمين ${input.insuranceCompany || ""} — ${input.patientName}`,
          }
        : {
            acc: cashAccForCurrency(cur),
            dr: split.insuranceShare,
            cr: 0,
            memo: `مطالبة تأمين (قيد التحصيل) ${input.insuranceCompany || ""} — ${input.patientName}`,
          },
    );
  }
  lines.push({ acc: "4101", dr: 0, cr: split.totalAmount, memo: desc });

  if (split.doctorShare > 0) {
    lines.push({
      acc: "5208",
      dr: split.doctorShare,
      cr: 0,
      memo: `نسبة طبيب (${input.doctorPct}%) — ${input.doctorName}`,
    });
    lines.push({
      acc: "2102",
      dr: 0,
      cr: split.doctorShare,
      memo: `مستحق للطبيب ${input.doctorName}`,
    });
  }

  return {
    split,
    entry: {
      date: input.date,
      type: "manual",
      cur,
      rate,
      auto: true,
      desc,
      lines,
    },
  };
}

export function buildDoctorPayoutEntryInput(input: {
  date: string;
  doctorName: string;
  amount: number;
  cur?: CurCode;
  rate?: number;
  note?: string;
}): EntryInput | null {
  const amt = round2(Math.max(0, Number(input.amount) || 0));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  return {
    date: input.date,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    desc: `صرف وتصفية مستحقات الطبيب: ${input.doctorName}${input.note ? ` — ${input.note}` : ""}`,
    lines: [
      { acc: "2102", dr: amt, cr: 0, memo: `تسوية مستحق الطبيب ${input.doctorName}` },
      { acc: cashAccForCurrency(cur), dr: 0, cr: amt, memo: `صرف نقدي/بنكي للطبيب ${input.doctorName}` },
    ],
  };
}

export interface DoctorSettlementSummaryRow {
  doctorId: string;
  doctorName: string;
  department: MedicalDepartmentType;
  commissionPct: number;
  invoiceCount: number;
  grossBilled: number;
  earnedCommission: number; // له
  paidOut: number; // عليه / مسدد
  netBalanceDue: number; // المتبقي للطبيب
}

export function computeDoctorSettlementReport(
  doctors: ClinicDoctorRecord[],
  invoices: ClinicServiceInvoice[],
  payouts: ClinicDoctorPayout[],
): DoctorSettlementSummaryRow[] {
  return doctors.map((doc) => {
    const docInvoices = invoices.filter((i) => i.doctorId === doc.id && !i.isFreeFollowUp);
    const docPayouts = payouts.filter((p) => p.doctorId === doc.id);
    const grossBilled = round2(docInvoices.reduce((s, i) => s + i.totalAmount, 0));
    const earnedCommission = round2(docInvoices.reduce((s, i) => s + i.doctorShare, 0));
    const paidOut = round2(docPayouts.reduce((s, p) => s + p.amount, 0));
    return {
      doctorId: doc.id,
      doctorName: doc.name,
      department: doc.department,
      commissionPct: doc.commissionPct,
      invoiceCount: docInvoices.length,
      grossBilled,
      earnedCommission,
      paidOut,
      netBalanceDue: round2(earnedCommission - paidOut),
    };
  });
}

export function buildClinicRxWhatsAppText(
  visit: MedicalVisitRecord,
  orders: ClinicalOrderRecord[],
  clinicName: string,
): string {
  const rxItems = orders.filter((o) => o.orderType === "rx");
  const labItems = orders.filter((o) => o.orderType !== "rx");
  const deptName = MEDICAL_DEPARTMENT_MAP[visit.departmentType]?.nameAr ?? visit.departmentType;
  const lines: string[] = [
    `*${clinicName}*`,
    `روشتة وتقرير زيارة — ${deptName}`,
    `التاريخ: ${visit.visitDate}`,
    `المريض: ${visit.patientName}`,
    `الطبيب: ${visit.doctorName}`,
  ];
  if (visit.diagnosis.trim()) lines.push(`التشخيص: ${visit.diagnosis.trim()}`);
  if (rxItems.length > 0) {
    lines.push("", "الأدوية الموصوفة (Rx):");
    rxItems.forEach((o, i) => {
      lines.push(`${i + 1}. ${o.details.title}${o.details.dose ? ` — ${o.details.dose}` : ""}${o.details.duration ? ` (${o.details.duration})` : ""}`);
    });
  }
  if (labItems.length > 0) {
    lines.push("", "الفحوصات والطلبات المرفقة:");
    labItems.forEach((o) => {
      lines.push(`• [${CLINICAL_ORDER_LABELS[o.orderType]}] ${o.details.title}`);
    });
  }
  lines.push("", "نتمنى لكم دوام الصحة والعافية.");
  return lines.join("\n");
}

// =============================================================================
// 4. LocalStorage Persistence (scoped per companyId)
// =============================================================================
export const CLINIC_EMR_STORAGE_PREFIX = "mizan-clinic-emr:";

export function defaultClinicEmrState(): ClinicEmrState {
  return {
    activePresetId: "integrated_center",
    enabledDepartments: MEDICAL_DEPARTMENTS.map((d) => d.id),
    doctors: [
      { id: "DOC-01", name: "د. طارق السقاف", department: "dental", commissionPct: 40, phone: "777100101", active: true },
      { id: "DOC-02", name: "د. أمل الحيمي", department: "obgyn", commissionPct: 45, phone: "777100102", active: true },
      { id: "DOC-03", name: "د. ماجد العبسي", department: "internal_er", commissionPct: 35, phone: "777100103", active: true },
      { id: "DOC-04", name: "د. سمية الشرعبي", department: "dermatology", commissionPct: 35, phone: "777100104", active: true },
    ],
    visits: [],
    orders: [],
    invoices: [],
    payouts: [],
  };
}

export function loadClinicEmrState(companyId: string): ClinicEmrState {
  if (typeof window === "undefined") return defaultClinicEmrState();
  try {
    const raw = window.localStorage.getItem(`${CLINIC_EMR_STORAGE_PREFIX}${companyId || "default"}`);
    if (!raw) return defaultClinicEmrState();
    const parsed = JSON.parse(raw) as Partial<ClinicEmrState>;
    const fallback = defaultClinicEmrState();
    return {
      activePresetId: parsed.activePresetId || fallback.activePresetId,
      enabledDepartments:
        Array.isArray(parsed.enabledDepartments) && parsed.enabledDepartments.length > 0
          ? parsed.enabledDepartments
          : fallback.enabledDepartments,
      doctors: Array.isArray(parsed.doctors) ? parsed.doctors : fallback.doctors,
      visits: Array.isArray(parsed.visits) ? parsed.visits : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      payouts: Array.isArray(parsed.payouts) ? parsed.payouts : [],
    };
  } catch {
    return defaultClinicEmrState();
  }
}

export function saveClinicEmrState(companyId: string, state: ClinicEmrState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(
      `${CLINIC_EMR_STORAGE_PREFIX}${companyId || "default"}`,
      JSON.stringify(state),
    );
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist clinic EMR state:", err);
    return false;
  }
}
