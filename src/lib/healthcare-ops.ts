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
  /** Optional link to a real inventory item code when synced or tracked directly from /items. */
  itemCode?: string;
  source?: "manual" | "inventory";
}

export interface DrugBatchSummary {
  totalBatches: number;
  totalQty: number;
  totalValue: number;
  expiredCount: number;
  expiredValue: number;
  soonCount: number;
  soonValue: number;
  okCount: number;
  coldChainCount: number;
}

/** Summarizes batch counts, quantities, cold-chain items, and value at risk by expiry status. */
export function summarizeDrugBatches(
  batches: DrugBatchRecord[],
  todayIso: string,
  warnDays = 90,
): DrugBatchSummary {
  let totalQty = 0;
  let totalValue = 0;
  let expiredCount = 0;
  let expiredValue = 0;
  let soonCount = 0;
  let soonValue = 0;
  let okCount = 0;
  let coldChainCount = 0;

  for (const b of batches) {
    const qty = Math.max(0, Number(b.quantity) || 0);
    const val = round2(qty * Math.max(0, Number(b.unitPrice) || 0));
    totalQty = round2(totalQty + qty);
    totalValue = round2(totalValue + val);
    if (b.coldChain) coldChainCount += 1;
    const exp = b.expiryDate ? classifyExpiryStatus(b.expiryDate, todayIso, warnDays).status : "ok";
    if (exp === "expired") {
      expiredCount += 1;
      expiredValue = round2(expiredValue + val);
    } else if (exp === "expiring_soon") {
      soonCount += 1;
      soonValue = round2(soonValue + val);
    } else {
      okCount += 1;
    }
  }

  return {
    totalBatches: batches.length,
    totalQty,
    totalValue,
    expiredCount,
    expiredValue,
    soonCount,
    soonValue,
    okCount,
    coldChainCount,
  };
}

export interface InventoryDrugItemLike {
  code: string;
  name: string;
  unit: string;
  price: number;
  stock: number;
  active?: boolean;
}

export interface InventoryDrugMetaLike {
  expiryDate?: string;
  batchNo?: string;
  shelfLocation?: string;
  category?: string;
  specs?: Record<string, string>;
}

/**
 * Merges active inventory drugs (from `/items`) that carry expiry date, batch number,
 * active ingredient, or cold-chain classification into the FEFO & Smart Alternatives list,
 * without duplicating manual batches that already reference the same `itemCode`.
 */
export function mergeInventoryItemsIntoBatches(
  items: InventoryDrugItemLike[],
  itemMeta: Record<string, InventoryDrugMetaLike | undefined>,
  warehouseBalances: Map<string, number> | null,
  existingBatches: DrugBatchRecord[],
): DrugBatchRecord[] {
  const manualCodes = new Set(
    existingBatches
      .map((b) => (b.itemCode ?? "").trim().toUpperCase())
      .filter(Boolean),
  );
  const synced: DrugBatchRecord[] = [];
  for (const it of items) {
    if (it.active === false) continue;
    const codeUpper = it.code.trim().toUpperCase();
    if (manualCodes.has(codeUpper)) continue;
    const meta = itemMeta[it.code] ?? itemMeta[codeUpper];
    if (!meta) continue;
    const activeIngredient = (meta.specs?.active_ingredient ?? "").trim();
    const rxClass = (meta.specs?.rx_class ?? "").trim();
    const isCold =
      rxClass.includes("ثلاجة") ||
      rxClass.includes("تبريد") ||
      (meta.category ?? "").includes("ثلاجة") ||
      (meta.shelfLocation ?? "").includes("ثلاجة");
    const hasPharmaMeta = Boolean(meta.expiryDate || meta.batchNo || activeIngredient || isCold);
    if (!hasPharmaMeta) continue;
    const qty = warehouseBalances ? Math.max(0, Number(warehouseBalances.get(it.code) ?? it.stock ?? 0)) : Math.max(0, Number(it.stock) || 0);
    const strength = (meta.specs?.strength ?? "").trim();
    const formCandidate = (meta.specs?.strength ?? meta.category ?? "");
    const dosageForm: DosageForm =
      formCandidate.includes("شراب") ? "شراب" :
      formCandidate.includes("كبسول") ? "كبسولات" :
      formCandidate.includes("أمبول") || formCandidate.includes("حقن") ? "أمبول" :
      formCandidate.includes("مرهم") || formCandidate.includes("كريم") ? "مرهم" :
      formCandidate.includes("قطر") ? "قطرة" :
      formCandidate.includes("بخاخ") ? "بخاخ" :
      formCandidate.includes("لبوس") || formCandidate.includes("تحاميل") ? "لبوس" :
      formCandidate.includes("محلول") || formCandidate.includes("وريد") ? "محلول وريدي" :
      "أقراص";
    synced.push({
      id: `INV-${it.code}`,
      itemCode: it.code,
      source: "inventory",
      tradeName: it.name,
      scientificName: activeIngredient || "غير محدد",
      strength,
      dosageForm,
      manufacturer: (meta.specs?.manufacturer ?? "").trim(),
      batchNo: meta.batchNo?.trim() || `INV-${it.code}`,
      expiryDate: meta.expiryDate?.trim() || "2099-12-31",
      quantity: round2(qty),
      unit: it.unit || "علبة",
      unitPrice: Math.max(0, Number(it.price) || 0),
      shelfLocation: meta.shelfLocation?.trim() || "—",
      coldChain: isCold,
    });
  }
  return sortBatchesFefo([...existingBatches.map((b) => ({ ...b, source: b.source ?? "manual" })), ...synced]);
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

function escDosageHtml(v: string): string {
  return v.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] ?? ch));
}

export function buildDosageLabelPrintHtml(input: {
  companyName: string;
  textAr: string;
  textEn?: string;
  patientName?: string;
  date?: string;
}): string {
  const enBlock = input.textEn
    ? `<div dir="ltr" style="margin-top:6px;padding-top:6px;border-top:1px dashed #94a3b8;font-family:ui-monospace,monospace;font-size:11px;text-align:left;color:#334155">${escDosageHtml(input.textEn)}</div>`
    : "";
  const patientBlock = input.patientName?.trim()
    ? `<div style="font-size:11px;color:#475569;margin-bottom:4px">المريض: <strong>${escDosageHtml(input.patientName.trim())}</strong></div>`
    : "";
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملصق الجرعة</title>
  <style>@page{size:80mm auto;margin:4mm}body{font-family:system-ui,sans-serif;padding:8px;color:#0f172a;margin:0}
  .lbl{border:2px solid #0f172a;border-radius:10px;padding:10px;max-width:74mm;margin:auto}
  .hdr{display:flex;justify-content:space-between;font-size:10px;color:#475569;border-bottom:1px solid #cbd5e1;padding-bottom:4px;margin-bottom:6px}</style></head>
  <body><div class="lbl"><div class="hdr"><strong>${escDosageHtml(input.companyName)}</strong><span dir="ltr">${escDosageHtml(input.date || "")}</span></div>
  ${patientBlock}<div style="font-size:13px;font-weight:800;line-height:1.6">${escDosageHtml(input.textAr)}</div>${enBlock}</div></body></html>`;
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

export function saveHealthState(companyId: string, state: HealthcareOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(healthKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist health-ops state:", err);
    return false;
  }
}
