import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateEntry } from "../src/lib/accounting";
import {
  CLINIC_SUB_PROFILE_PRESETS,
  MEDICAL_DEPARTMENTS,
  buildClinicRxWhatsAppText,
  buildClinicServiceEntryInput,
  buildDoctorPayoutEntryInput,
  computeClinicInvoiceSplit,
  computeDoctorSettlementReport,
  computePregnancyEdd,
  computeSessionProgress,
} from "../src/lib/clinic-emr";
import { createEmptySqliteDb, populateSqliteDatabase, runReadOnlyQuery } from "../src/lib/sqlite-db";
import { ACCOUNTS, PARTIES } from "../src/lib/demo-data";

describe("Integrated Clinics & Medical Centers (EMR + SQLite + Commissions)", () => {
  it("covers all 8 medical departments and preset profiles (single & integrated center)", () => {
    assert.equal(MEDICAL_DEPARTMENTS.length, 8);
    const center = CLINIC_SUB_PROFILE_PRESETS.find((p) => p.id === "integrated_center");
    assert.ok(center);
    assert.equal(center.departments.length, 8);
    const dental = CLINIC_SUB_PROFILE_PRESETS.find((p) => p.id === "dental_clinic");
    assert.ok(dental?.departments.includes("dental"));
  });

  it("computes pregnancy EDD, gestational weeks, trimester, and session counter accurately", () => {
    const preg = computePregnancyEdd("2026-06-01", "2026-12-27");
    assert.ok(preg);
    assert.equal(preg.edd, "2027-03-08");
    assert.equal(preg.weeks, 29);
    assert.equal(preg.trimester, 3);

    const ses = computeSessionProgress(6, 4);
    assert.equal(ses.remaining, 2);
    assert.equal(ses.pct, 67);
    assert.equal(ses.done, false);
  });

  it("posts balanced journal entries for doctor commissions, insurance splits, free follow-ups, and payouts", () => {
    const freeSplit = computeClinicInvoiceSplit({ totalAmount: 5000, doctorPct: 40, isFreeFollowUp: true });
    assert.equal(freeSplit.totalAmount, 0);
    assert.equal(freeSplit.doctorShare, 0);

    const built = buildClinicServiceEntryInput({
      date: "2026-12-27",
      patientName: "خالد سالم",
      doctorName: "د. طارق السقاف",
      departmentName: "الأسنان",
      serviceName: "حشوة تجميلية",
      totalAmount: 20000,
      doctorPct: 40,
      insuranceCoveredPct: 70,
      insuranceCompany: "تأمين الشفاء",
      insurancePartyId: "C01",
      cur: "YER",
      rate: 1,
    });
    assert.equal(built.split.patientShare, 6000);
    assert.equal(built.split.insuranceShare, 14000);
    assert.equal(built.split.doctorShare, 8000);
    assert.equal(built.split.clinicShare, 12000);
    assert.ok(built.entry);
    assert.deepEqual(validateEntry(built.entry, "post"), []);

    const payout = buildDoctorPayoutEntryInput({
      date: "2026-12-27",
      doctorName: "د. طارق السقاف",
      amount: 5000,
      cur: "YER",
      rate: 1,
    });
    assert.ok(payout);
    assert.deepEqual(validateEntry(payout, "post"), []);

    const report = computeDoctorSettlementReport(
      [{ id: "D1", name: "د. طارق", department: "dental", commissionPct: 40, phone: "777", active: true }],
      [
        {
          id: "INV1", date: "2026-12-27", patientName: "خالد", doctorId: "D1", doctorName: "د. طارق",
          department: "dental", serviceName: "حشوة", totalAmount: 20000, patientShare: 6000,
          insuranceShare: 14000, insuranceCompany: "", doctorPct: 40, doctorShare: 8000,
          clinicShare: 12000, isFreeFollowUp: false, currency: "YER",
        },
      ],
      [{ id: "P1", doctorId: "D1", doctorName: "د. طارق", amount: 5000, currency: "YER", date: "2026-12-27" }],
    );
    assert.equal(report[0].earnedCommission, 8000);
    assert.equal(report[0].paidOut, 5000);
    assert.equal(report[0].netBalanceDue, 3000);
  });

  it("formats WhatsApp Rx text and hydrates medical_visits & prescriptions_and_orders into SQLite", async () => {
    const msg = buildClinicRxWhatsAppText(
      {
        id: "V1", patientId: "P1", patientName: "أحمد", doctorId: "D1", doctorName: "د. طارق",
        departmentType: "dental", visitDate: "2026-12-27", chiefComplaint: "ألم سن",
        vitals: { bp: "120/80", hr: "72", temp: "37", spo2: "99", rr: "16", glucose: "95" },
        diagnosis: "التهاب عصب", clinicalData: {}, status: "completed",
      },
      [
        { id: "O1", visitId: "V1", orderType: "rx", details: { title: "أموكسيسيلين 500", dose: "كل 8 ساعات", duration: "5 أيام" }, status: "pending", createdAt: "2026-12-27" },
        { id: "O2", visitId: "V1", orderType: "dental_lab", details: { title: "تاج زيركون سن 16" }, status: "pending", createdAt: "2026-12-27" },
      ],
      "مركز الأمل الطبي",
    );
    assert.ok(msg.includes("أموكسيسيلين 500"));
    assert.ok(msg.includes("معمل أسنان"));

    const db = await createEmptySqliteDb();
    try {
      const storage = {
        getItem: (k: string) =>
          k === "mizan-clinic-emr:primary"
            ? JSON.stringify({
                visits: [{
                  id: "VIS-101", patientId: "P1", doctorId: "D1", departmentType: "dental",
                  visitDate: "2026-12-27", vitals: { bp: "120/80" }, diagnosis: "تسوس سن 16",
                  clinicalData: { teeth: { "16": "caries" } }, status: "completed",
                }],
                orders: [
                  { id: "ORD-1", visitId: "VIS-101", orderType: "rx", details: { title: "إيبوبروفين" }, status: "pending", createdAt: "2026-12-27" },
                  { id: "ORD-2", visitId: "VIS-101", orderType: "dental_lab", details: { title: "تركيبة زيركون" }, status: "pending", createdAt: "2026-12-27" },
                ],
              })
            : null,
      };
      populateSqliteDatabase(db, {
        companies: [{
          id: "primary", name: "مركز الأمل الطبي", baseCurrency: "YER", createdAt: "2026-12-27T00:00:00Z",
          snapshot: { schemaVersion: 9, accounts: ACCOUNTS, parties: PARTIES, items: [], entries: [], rates: { YER: 1, SAR: 530, USD: 2000 }, displayCur: "YER", updatedAt: "2026-12-27T00:00:00Z" },
        }],
        storage,
        now: "2026-12-27T00:00:00Z",
      });

      const vRows = runReadOnlyQuery(db, "SELECT id, department_type, diagnosis FROM medical_visits");
      assert.equal(vRows.rowCount, 1);
      assert.equal(vRows.rows[0][1], "dental");

      const oRows = runReadOnlyQuery(db, "SELECT order_type FROM prescriptions_and_orders ORDER BY id");
      assert.deepEqual(oRows.rows.map((r) => r[0]), ["rx", "dental_lab"]);
    } finally {
      db.close();
    }
  });
});
