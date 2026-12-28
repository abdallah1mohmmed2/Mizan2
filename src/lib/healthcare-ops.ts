import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Shared Expiry & Warranty Classifiers
// =============================================================================
export type ExpiryStatus = "expired" | "expiring_soon" | "ok";

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const to = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86_400_000);
}

export function classifyExpiryStatus(
  expiryDate: string,
  todayIso: string,
  warnDays = 90,
): { status: ExpiryStatus; daysRemaining: number } {
  const daysRemaining = daysBetweenIso(todayIso, expiryDate);
  if (daysRemaining <= 0) return { status: "expired", daysRemaining };
  if (daysRemaining <= warnDays) return { status: "expiring_soon", daysRemaining };
  return { status: "ok", daysRemaining };
}

export function classifyWarrantyStatus(
  warrantyEndDate: string,
  todayIso: string,
  warnDays = 30,
): { status: "active" | "expiring_soon" | "expired"; daysRemaining: number } {
  const daysRemaining = daysBetweenIso(todayIso, warrantyEndDate);
  if (daysRemaining <= 0) return { status: "expired", daysRemaining };
  if (daysRemaining <= warnDays) return { status: "expiring_soon", daysRemaining };
  return { status: "active", daysRemaining };
}

// =============================================================================
// 2. Pharmacy: Drug Batches, FEFO, Smart Alternatives, Bonus & Insurance
// =============================================================================
export type DosageForm = "أقراص" | "كبسولات" | "شراب" | "أمبول" | "مرهم" | "قطرة" | "بخاخ" | "لبوس" | "محلول وريدي";

export interface DrugBatchRecord {
  id: string;
  tradeName: string;
  scientificName: string; // المادة الفعالة
  strength: string; // التركيز (e.g. 500mg)
  dosageForm: DosageForm;
  manufacturer: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  unit: string; // علبة / شريط / حبة / أمبول
  unitPrice: number;
  shelfLocation: string; // رقم الرف أو الثلاجة
  coldChain?: boolean;
}

/** Sorts batches using FEFO (First Expired, First Out). */
export function sortBatchesFefo<T extends { expiryDate: string }>(batches: T[]): T[] {
  return [...batches].sort((a, b) => {
    const ta = Date.parse(`${a.expiryDate.slice(0, 10)}T00:00:00Z`) || 0;
    const tb = Date.parse(`${b.expiryDate.slice(0, 10)}T00:00:00Z`) || 0;
    return ta - tb;
  });
}

/**
 * Smart Alternatives Engine:
 * Finds all in-stock drugs sharing the same scientific name (active ingredient)
 * and optionally the same strength, sorted FEFO.
 */
export function findDrugAlternatives(
  batches: DrugBatchRecord[],
  target: { scientificName: string; strength?: string; excludeId?: string },
  todayIso?: string,
): DrugBatchRecord[] {
  const sci = target.scientificName.trim().toLowerCase();
  if (!sci) return [];
  const str = (target.strength ?? "").trim().toLowerCase();

  const matches = batches.filter((b) => {
    if (b.id === target.excludeId) return false;
    if (b.quantity <= 0) return false;
    if (todayIso && classifyExpiryStatus(b.expiryDate, todayIso).status === "expired") {
      return false;
    }
    const bSci = b.scientificName.trim().toLowerCase();
    if (bSci !== sci && !bSci.includes(sci)) return false;
    if (str && b.strength.trim().toLowerCase() !== str) return false;
    return true;
  });
  return sortBatchesFefo(matches);
}

/** Wholesale Bonus Calculator (e.g. Buy 10 + 2 free). */
export function computeBonusSummary(paidQty: number, bonusQty: number, unitPrice: number): {
  paidQty: number;
  bonusQty: number;
  totalQty: number;
  totalCost: number;
  effectiveUnitCost: number;
  discountPct: number;
} {
  const p = Math.max(0, paidQty);
  const b = Math.max(0, bonusQty);
  const price = Math.max(0, unitPrice);
  const totalQty = round2(p + b);
  const totalCost = round2(p * price);
  const effectiveUnitCost = totalQty > 0 ? round2(totalCost / totalQty) : 0;
  const discountPct = totalQty > 0 ? round2((b / totalQty) * 100) : 0;
  return { paidQty: p, bonusQty: b, totalQty, totalCost, effectiveUnitCost, discountPct };
}

/** Splits a pharmacy invoice between patient copay and insurance company. */
export function computeInsuranceSplit(totalAmount: number, patientCopayPct: number): {
  totalAmount: number;
  patientCopayPct: number;
  patientShare: number;
  insuranceShare: number;
} {
  const total = Math.max(0, round2(totalAmount));
  const pct = Math.min(100, Math.max(0, patientCopayPct));
  const patientShare = round2((total * pct) / 100);
  const insuranceShare = round2(total - patientShare);
  return { totalAmount: total, patientCopayPct: pct, patientShare, insuranceShare };
}

export function buildInsuranceSaleEntryInput(input: {
  date: string;
  drugName: string;
  patientName: string;
  insuranceCompany: string;
  insurancePartyId?: string;
  totalAmount: number;
  patientCopayPct: number;
  baseCurrency: CurCode;
}): EntryInput | null {
  const split = computeInsuranceSplit(input.totalAmount, input.patientCopayPct);
  if (split.totalAmount <= 0) return null;
  const desc = `صرف تأمين طبي: ${input.drugName || "أدوية"} — المريض: ${input.patientName || "مراجع"} (${input.insuranceCompany || "شركة تأمين"})`;
  const lines: EntryInput["lines"] = [];
  if (split.patientShare > 0) {
    lines.push({ acc: "1101", dr: split.patientShare, cr: 0, memo: `تحمل المريض (${split.patientCopayPct}%) - ${desc}` });
  }
  if (split.insuranceShare > 0) {
    lines.push(
      input.insurancePartyId
        ? { acc: "1121", dr: split.insuranceShare, cr: 0, party: input.insurancePartyId, memo: `مطالبة ${input.insuranceCompany || "التأمين"} - ${desc}` }
        : { acc: "1101", dr: split.insuranceShare, cr: 0, memo: `مطالبة تأمين (قيد التحصيل) ${input.insuranceCompany || ""} - ${desc}` },
    );
  }
  lines.push({ acc: "4101", dr: 0, cr: split.totalAmount, memo: desc });
  return {
    date: input.date,
    type: "sales",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines,
  };
}

export function formatDosageLabel(input: {
  drugName: string;
  dose: string;
  everyHours: string;
  mealTiming: "بعد الأكل" | "قبل الأكل" | "مع الأكل" | "عند اللزوم";
  durationDays?: string;
}): string {
  const base = `${input.drugName || "الدواء"}: ${input.dose || "حبة واحدة"} كل ${input.everyHours || "8"} ساعات ${input.mealTiming}`;
  return input.durationDays?.trim() ? `${base} لمدة ${input.durationDays.trim()} أيام` : base;
}

// =============================================================================
// 3. Clinic: Patients, Queue, Treatment Installment Plans & Doctor Splits
// =============================================================================
export type QueueStatus = "waiting" | "with_doctor" | "completed" | "cancelled";

export interface ClinicPatientRecord {
  id: string;
  name: string;
  age: number;
  phone: string;
  allergies: string;
  history: string;
  lastVisit?: string;
}

export interface ClinicAppointmentRecord {
  id: string;
  patientName: string;
  doctorName: string;
  serviceName: string;
  fee: number;
  timeSlot: string;
  status: QueueStatus;
}

export interface TreatmentPlanRecord {
  id: string;
  patientName: string;
  planTitle: string;
  totalCost: number;
  paidAmount: number;
  sessionsTotal: number;
  sessionsDone: number;
}

export interface DoctorSettlementRecord {
  id: string;
  date: string;
  doctorName: string;
  serviceName: string;
  fee: number;
  doctorPct: number;
  doctorShare: number;
  clinicShare: number;
  entryNo?: string;
}

export function computeDoctorSplit(fee: number, doctorPct: number): {
  fee: number;
  doctorShare: number;
  clinicShare: number;
} {
  const f = Math.max(0, round2(fee));
  const pct = Math.min(100, Math.max(0, doctorPct));
  const doctorShare = round2((f * pct) / 100);
  const clinicShare = round2(f - doctorShare);
  return { fee: f, doctorShare, clinicShare };
}

export function buildDoctorRevenueEntryInput(input: {
  date: string;
  doctorName: string;
  serviceName: string;
  fee: number;
  doctorPct: number;
  paymentMode: "cash" | "credit";
  partyId?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const split = computeDoctorSplit(input.fee, input.doctorPct);
  if (split.fee <= 0) return null;
  const desc = `كشفية/إجراء طبي: ${input.serviceName} — د. ${input.doctorName}`;
  const useAr = input.paymentMode === "credit" && Boolean(input.partyId);
  const lines: EntryInput["lines"] = [
    useAr
      ? { acc: "1121", dr: split.fee, cr: 0, party: input.partyId, memo: desc }
      : { acc: "1101", dr: split.fee, cr: 0, memo: input.paymentMode === "credit" ? `${desc} (آجل/قيد التحصيل)` : desc },
    { acc: "4101", dr: 0, cr: split.fee, memo: desc },
  ];
  if (split.doctorShare > 0) {
    lines.push({ acc: "5208", dr: split.doctorShare, cr: 0, memo: `حصة الطبيب (${input.doctorPct}%) - د. ${input.doctorName}` });
    lines.push({ acc: "2102", dr: 0, cr: split.doctorShare, memo: `مستحق د. ${input.doctorName}` });
  }
  return {
    date: input.date,
    type: "manual",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines,
  };
}

export function computeTreatmentPlanProgress(plan: Pick<TreatmentPlanRecord, "totalCost" | "paidAmount">): {
  remaining: number;
  progressPct: number;
} {
  const total = Math.max(0, plan.totalCost);
  const paid = Math.min(total, Math.max(0, plan.paidAmount));
  const remaining = round2(total - paid);
  const progressPct = total > 0 ? round2((paid / total) * 100) : 0;
  return { remaining, progressPct };
}

// =============================================================================
// 4. Medical Lab: Tests, Reference Ranges, Packages, Samples & Reagents
// =============================================================================
export type SampleStatus = "collected" | "testing" | "ready";

export interface LabTestRecord {
  id: string;
  name: string;
  price: number;
  maleRange: string;
  femaleRange: string;
  childRange: string;
  reagentUsed: string;
}

export interface LabPackageRecord {
  id: string;
  name: string;
  includedTests: string;
  individualTotal: number;
  packagePrice: number;
}

export interface LabSampleRecord {
  id: string;
  date: string;
  patientName: string;
  phone: string;
  testOrPackage: string;
  referringDoctor: string;
  fee: number;
  status: SampleStatus;
}

export interface ReagentRecord {
  id: string;
  name: string;
  quantity: number;
  minQty: number;
  unit: string;
  expiryDate: string;
}

export function computeLabPackageSummary(individualTotal: number, packagePrice: number): {
  savings: number;
  savingsPct: number;
} {
  const ind = Math.max(0, round2(individualTotal));
  const pkg = Math.max(0, round2(packagePrice));
  const savings = round2(Math.max(0, ind - pkg));
  const savingsPct = ind > 0 ? round2((savings / ind) * 100) : 0;
  return { savings, savingsPct };
}

export function computeReferralCommission(grossFee: number, referralPct: number): {
  referralShare: number;
  labNet: number;
} {
  const fee = Math.max(0, round2(grossFee));
  const pct = Math.min(100, Math.max(0, referralPct));
  const referralShare = round2((fee * pct) / 100);
  return { referralShare, labNet: round2(fee - referralShare) };
}

// =============================================================================
// 5. Optical: Prescription OD/OS & Custom Glasses Workshop Orders
// =============================================================================
export interface EyeMeasurement {
  sph: string;
  cyl: string;
  axis: string;
  add: string;
}

export interface OpticalRxRecord {
  id: string;
  customerName: string;
  phone: string;
  date: string;
  pd: string;
  od: EyeMeasurement; // العين اليمنى
  os: EyeMeasurement; // العين اليسرى
  notes: string;
}

export type OpticalOrderStatus = "in_workshop" | "ready" | "delivered";

export interface OpticalOrderRecord {
  id: string;
  customerName: string;
  frameDesc: string;
  lensDesc: string;
  coating: string;
  totalAmount: number;
  deposit: number;
  expectedDelivery: string;
  status: OpticalOrderStatus;
}

export function computeOpticalOrderBalance(totalAmount: number, deposit: number): number {
  return round2(Math.max(0, Math.max(0, totalAmount) - Math.max(0, deposit)));
}

export function formatRxEyeSummary(eye: EyeMeasurement): string {
  const parts = [
    `SPH ${eye.sph || "0.00"}`,
    `CYL ${eye.cyl || "0.00"}`,
    `AX ${eye.axis || "0"}°`,
  ];
  if (eye.add?.trim() && eye.add.trim() !== "0" && eye.add.trim() !== "0.00") {
    parts.push(`ADD ${eye.add.trim()}`);
  }
  return parts.join(" | ");
}

// =============================================================================
// 6. Medical & Vet Supplies: Cold Chain Consumables & Serialized Devices
// =============================================================================
export type StorageMode = "room" | "chilled_2_8" | "frozen_20";

export const STORAGE_MODE_LABELS: Record<StorageMode, string> = {
  room: "تخزين عادي",
  chilled_2_8: "تبريد 2°–8°م (لقاحات)",
  frozen_20: "مجمد -20°م",
};

export interface SupplyBatchRecord {
  id: string;
  name: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  unit: string;
  storageMode: StorageMode;
}

export interface MedicalDeviceRecord {
  id: string;
  deviceName: string;
  brand: string;
  serialNo: string;
  clientName: string;
  warrantyEnd: string;
  nextCalibration: string;
  status: "active" | "maintenance";
}

// =============================================================================
// Per-Company Local Storage for Healthcare Operational Logs
// =============================================================================
export interface HealthcareOpsState {
  drugBatches: DrugBatchRecord[];
  patients: ClinicPatientRecord[];
  appointments: ClinicAppointmentRecord[];
  treatmentPlans: TreatmentPlanRecord[];
  doctorSettlements: DoctorSettlementRecord[];
  labTests: LabTestRecord[];
  labPackages: LabPackageRecord[];
  labSamples: LabSampleRecord[];
  reagents: ReagentRecord[];
  opticalRx: OpticalRxRecord[];
  opticalOrders: OpticalOrderRecord[];
  supplyBatches: SupplyBatchRecord[];
  devices: MedicalDeviceRecord[];
}

export const EMPTY_HEALTH_STATE: HealthcareOpsState = {
  drugBatches: [],
  patients: [],
  appointments: [],
  treatmentPlans: [],
  doctorSettlements: [],
  labTests: [],
  labPackages: [],
  labSamples: [],
  reagents: [],
  opticalRx: [],
  opticalOrders: [],
  supplyBatches: [],
  devices: [],
};

function healthKey(companyId: string): string {
  return `mizan-health-ops:${companyId || "primary"}`;
}

export function loadHealthState(companyId: string): HealthcareOpsState {
  if (typeof window === "undefined") return EMPTY_HEALTH_STATE;
  try {
    const raw = window.localStorage.getItem(healthKey(companyId));
    if (!raw) return EMPTY_HEALTH_STATE;
    const p = JSON.parse(raw) as Partial<HealthcareOpsState>;
    return {
      drugBatches: Array.isArray(p.drugBatches) ? p.drugBatches : [],
      patients: Array.isArray(p.patients) ? p.patients : [],
      appointments: Array.isArray(p.appointments) ? p.appointments : [],
      treatmentPlans: Array.isArray(p.treatmentPlans) ? p.treatmentPlans : [],
      doctorSettlements: Array.isArray(p.doctorSettlements) ? p.doctorSettlements : [],
      labTests: Array.isArray(p.labTests) ? p.labTests : [],
      labPackages: Array.isArray(p.labPackages) ? p.labPackages : [],
      labSamples: Array.isArray(p.labSamples) ? p.labSamples : [],
      reagents: Array.isArray(p.reagents) ? p.reagents : [],
      opticalRx: Array.isArray(p.opticalRx) ? p.opticalRx : [],
      opticalOrders: Array.isArray(p.opticalOrders) ? p.opticalOrders : [],
      supplyBatches: Array.isArray(p.supplyBatches) ? p.supplyBatches : [],
      devices: Array.isArray(p.devices) ? p.devices : [],
    };
  } catch {
    return EMPTY_HEALTH_STATE;
  }
}

export function saveHealthState(companyId: string, state: HealthcareOpsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(healthKey(companyId), JSON.stringify(state));
  } catch {
    // Ignore storage quota.
  }
}
