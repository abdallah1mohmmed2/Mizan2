import assert from "node:assert/strict";
import test from "node:test";
import { createStoredProfile, getNavLabel, resolveBusinessProfile } from "../src/lib/business-profiles";
import {
  FDI_PEDIATRIC_LOWER_LEFT,
  FDI_PEDIATRIC_LOWER_RIGHT,
  FDI_PEDIATRIC_UPPER_LEFT,
  FDI_PEDIATRIC_UPPER_RIGHT,
  buildAppointmentReminderWhatsApp,
  buildConsentFormHtml,
  buildLabTubeBarcode,
  buildOpticalReadyWhatsApp,
  buildPatientTimeline,
  buildSickLeaveHtml,
  checkDentalLabReadiness,
  checkDrugSafety,
  classifyCalibrationStatus,
  classifyPosExpiryDays,
  evaluateLabResult,
  formatBilingualDosageLabel,
  isTempExcursion,
  matchesArabicFuzzy,
  normalizeArabicSearch,
  traceBatchRecall,
} from "../src/lib/medical-pro-suite";
import {
  getDefaultUiMode,
  isNavSlugVisible,
  shouldShowInvoiceExtraCharges,
  shouldShowInvoiceSalesRep,
} from "../src/lib/ui-visibility";

test("medical excesses removed: pharmacy defaults to simple, clinic hides returns/salesRep/extraCharges, optics relabels returns", () => {
  const pharmacy = resolveBusinessProfile(createStoredProfile("pharmacy"));
  const clinic = resolveBusinessProfile(createStoredProfile("clinic"));
  const lab = resolveBusinessProfile(createStoredProfile("medical_lab"));
  const optics = resolveBusinessProfile(createStoredProfile("optics"));
  const gt = resolveBusinessProfile(createStoredProfile("general_trade"));

  assert.equal(getDefaultUiMode("pharmacy"), "simple");
  assert.equal(isNavSlugVisible("returns", clinic, "simple"), false);
  assert.equal(isNavSlugVisible("returns", clinic, "advanced"), false);
  assert.equal(shouldShowInvoiceSalesRep(clinic), false);
  assert.equal(shouldShowInvoiceExtraCharges(clinic), false);
  assert.equal(shouldShowInvoiceSalesRep(lab), false);
  assert.equal(shouldShowInvoiceExtraCharges(lab), false);
  assert.equal(shouldShowInvoiceSalesRep(gt), true);
  assert.equal(shouldShowInvoiceExtraCharges(gt), true);
  assert.equal(getNavLabel("returns", "المرتجعات", optics), "تعديل وضمان قياس النظر");
  assert.equal(pharmacy.id, "pharmacy");
});

test("Arabic fuzzy search normalizes hamzas, taa marbuta, alif maqsura, diacritics, and spaces", () => {
  assert.equal(normalizeArabicSearch("أحمد عبد الله"), "احمدعبدالله");
  assert.equal(matchesArabicFuzzy("أحمد عبد الله", "احمد عبدالله"), true);
  assert.equal(matchesArabicFuzzy("فاطمة العلى", "فاطمه العلي"), true);
  assert.equal(matchesArabicFuzzy("محمد صالح", "خالد"), false);
});

test("dental pediatric chart has exact 20 deciduous teeth and lab-to-chair readiness flags unreceived work", () => {
  const count =
    FDI_PEDIATRIC_UPPER_RIGHT.length +
    FDI_PEDIATRIC_UPPER_LEFT.length +
    FDI_PEDIATRIC_LOWER_RIGHT.length +
    FDI_PEDIATRIC_LOWER_LEFT.length;
  assert.equal(count, 20);
  assert.equal(checkDentalLabReadiness("completed").ready, true);
  assert.equal(checkDentalLabReadiness("pending").ready, false);
  assert.equal(checkDentalLabReadiness("pending").tone, "red");
  assert.equal(checkDentalLabReadiness("in_progress").tone, "amber");
});

test("pharmacy safety detects high-severity drug interactions, duplicate active ingredients, bilingual labels, and POS expiry status", () => {
  const alerts = checkDrugSafety([
    { tradeName: "وارفارين 5mg", scientificName: "Warfarin" },
    { tradeName: "اسبرين 81mg", scientificName: "Aspirin" },
    { tradeName: "كومادين", scientificName: "Warfarin" },
  ]);
  assert.ok(alerts.some((a) => a.kind === "interaction" && a.severity === "high"));
  assert.ok(alerts.some((a) => a.kind === "duplicate"));

  const lbl = formatBilingualDosageLabel({
    drugName: "Amoxicillin",
    dose: "1 capsule",
    everyHours: "8",
    mealTiming: "بعد الأكل",
    durationDays: "7",
  });
  assert.ok(lbl.ar.includes("بعد الأكل"));
  assert.ok(lbl.en.includes("after meals"));

  assert.equal(classifyPosExpiryDays("2026-12-01", "2026-12-27"), "expired");
  assert.equal(classifyPosExpiryDays("2027-02-01", "2026-12-27"), "soon");
  assert.equal(classifyPosExpiryDays("2028-01-01", "2026-12-27"), "ok");

  const cardiacAlerts = checkDrugSafety([
    { tradeName: "أوميبرازول 20", scientificName: "Omeprazole" },
    { tradeName: "بلافيكس 75", scientificName: "Clopidogrel" },
  ]);
  assert.ok(cardiacAlerts.some((a) => a.kind === "interaction" && a.severity === "high"));
  assert.ok(checkDrugSafety([{ tradeName: "Azithromycin" }, { tradeName: "Warfarin" }]).some((a) => a.severity === "high"));
});

test("lab evaluation flags low/high/critical values, delta check swings, and generates deterministic barcodes", () => {
  assert.equal(evaluateLabResult({ value: 14, refMin: 12, refMax: 16 }).flag, "normal");
  assert.equal(evaluateLabResult({ value: 11, refMin: 12, refMax: 16 }).flag, "low");
  assert.equal(evaluateLabResult({ value: 7, refMin: 12, refMax: 16 }).flag, "critical_low");
  assert.equal(evaluateLabResult({ value: 20, refMin: 12, refMax: 16 }).flag, "critical_high");

  const delta = evaluateLabResult({ value: 15, refMin: 10, refMax: 20, prevValue: 10 });
  assert.equal(delta.deltaPct, 50);
  assert.equal(delta.deltaAlert, true);

  const b1 = buildLabTubeBarcode("RES-123456", "أحمد", "2026-12-27");
  assert.equal(b1, buildLabTubeBarcode("RES-123456", "أحمد", "2026-12-27"));
  assert.ok(b1.startsWith("LB-261227-"));
});

test("optical ready message, supplies calibration/cold-chain/recall, timeline, and bilingual HTML forms work cleanly", () => {
  const optMsg = buildOpticalReadyWhatsApp(
    { customerName: "سالم", frameBrand: "RayBan", lensIndex: "1.67", totalPrice: 30000, deposit: 10000 },
    "بصريات النور",
  );
  assert.ok(optMsg.includes("20,000"));
  assert.ok(optMsg.includes("1.67"));

  assert.equal(classifyCalibrationStatus("2026-12-01", "2026-12-27").tone, "red");
  assert.equal(classifyCalibrationStatus("2027-01-10", "2026-12-27").tone, "amber");
  assert.equal(classifyCalibrationStatus("2027-06-01", "2026-12-27").tone, "green");

  assert.equal(isTempExcursion(9.5, 2, 8), true);
  assert.equal(isTempExcursion(4.0, 2, 8), false);

  const recalled = traceBatchRecall(
    [
      { id: "1", batchNo: "B-100", productName: "لقاح", customerName: "عيادة 1", qty: 5, date: "2026-12-01" },
      { id: "2", batchNo: "B-200", productName: "لقاح", customerName: "عيادة 2", qty: 2, date: "2026-12-02" },
    ],
    "b-100",
  );
  assert.equal(recalled.length, 1);
  assert.equal(recalled[0].customerName, "عيادة 1");

  const timeline = buildPatientTimeline({
    patientName: "أحمد",
    visits: [{ id: "v1", visitDate: "2026-12-20", diagnosis: "التهاب حلق" }],
    orders: [{ id: "o1", createdAt: "2026-12-21T10:00:00Z", orderType: "rx", status: "pending", details: { title: "أموكسيسيلين" } }],
    queue: [],
    optical: [],
  });
  assert.equal(timeline[0].kind, "rx");

  assert.ok(buildAppointmentReminderWhatsApp({ patientName: "علي", doctorName: "منى", date: "2026-12-28", time: "10:00", companyName: "عيادة الشفاء" }).includes("10:00"));
  assert.ok(buildSickLeaveHtml({ companyName: "عيادة", patientName: "علي", doctorName: "منى", diagnosis: "إنفلونزا", fromDate: "2026-12-27", days: 2 }).includes("SICK LEAVE CERTIFICATE"));
  assert.ok(buildConsentFormHtml({ companyName: "عيادة", patientName: "علي", procedure: "خلع ضرس", date: "2026-12-27", risksNote: "تورم بسيط" }).includes("INFORMED CONSENT"));
});
