import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLabSampleFromClinicalOrder,
  buildPosKdsTicket,
  buildSoldApplianceWarrantyRecords,
  buildTradeInUsedDeviceRecord,
  extractPendingClinicalOrders,
  findAgriSafetyWarnings,
  markClinicalOrderCompleted,
  restockExchangedFashionVariant,
} from "../src/lib/batch2-pos-bridges";
import { DEFAULT_CLINIC_EMR_STATE } from "../src/lib/clinic-emr";

describe("Batch 2: Deep POS & EMR cross-sector synchronization bridges", () => {
  it("restocks a matched fashion variant on direct exchange", () => {
    const variants = [
      { id: "V1", modelCode: "M1", modelName: "ثوب رجالي فاخر", size: "58", color: "أبيض", barcode: "200101", qty: 4, price: 12000 },
      { id: "V2", modelCode: "M1", modelName: "ثوب رجالي فاخر", size: "60", color: "سكري", barcode: "200102", qty: 2, price: 12000 },
    ];
    const r = restockExchangedFashionVariant(variants, "200102");
    assert.equal(r.restocked?.id, "V2");
    assert.equal(r.nextVariants[1].qty, 3);
    assert.equal(r.nextVariants[0].qty, 4);
  });

  it("creates a used Trade-in mobile device record and sold appliance warranty record", () => {
    const ti = buildTradeInUsedDeviceRecord({
      deviceLabel: "Samsung A54",
      serialOrImei: "359988776655443",
      tradeInValue: 85000,
      sellerName: "عمر صالح",
      invoiceNo: "JV-0042",
    });
    assert.ok(ti);
    assert.equal(ti.condition, "used");
    assert.equal(ti.qty, 1);
    assert.equal(ti.imeiOrBarcode, "359988776655443");

    const apps = buildSoldApplianceWarrantyRecords(
      [
        { name: "ثلاجة LG 18 قدم", quantity: 1, unitPrice: 320000, serialNo: "LG-SN-991" },
        { name: "كابل كهرباء 2 متر", quantity: 1, unitPrice: 1500 },
      ],
      { saleDate: "2026-12-27", entryNo: "JV-0043", customerName: "سالم أحمد", warrantyMonths: 24 },
    );
    assert.equal(apps.length, 1);
    assert.equal(apps[0].serialNo, "LG-SN-991");
    assert.equal(apps[0].warrantyExpiry, "2028-12-27");
    assert.equal(apps[0].status, "sold");
  });

  it("creates a live Hospitality KDS ticket with accurate channel detection", () => {
    const dineIn = buildPosKdsTicket({
      entryNo: "JV-101",
      contextSummary: "طاولة 4 — صالة",
      customerName: "عميل",
      orderNote: "بدون بصل",
      total: 8500,
      timestamp: "19:30",
      items: [{ name: "برجر دجاج", quantity: 2, unit: "صحن" }],
    });
    assert.equal(dineIn.channel, "dine_in");
    assert.equal(dineIn.status, "new");
    assert.ok(dineIn.itemsSummary.includes("برجر دجاج ×2"));
  });

  it("detects Agri PHI safety period warnings and syncs pending Clinic EMR rx/lab orders", () => {
    const warns = findAgriSafetyWarnings(
      [{ name: "مبيد أكتارا 250 مل" }],
      [{
        id: "AG1", name: "أكتارا", activeIngredient: "Thiamethoxam", cropType: "طماطم وخيار",
        pestType: "insecticide", phiDays: 14, batchNo: "B1", expiryDate: "2028-01-01",
        unitLabel: "عبوة", qty: 10, unitPrice: 5000, currency: "YER",
      }],
    );
    assert.equal(warns.length, 1);
    assert.ok(warns[0].text.includes("14 يوم قبل الحصاد"));

    const emr = {
      ...DEFAULT_CLINIC_EMR_STATE,
      visits: [{
        id: "V-1", patientId: "P-1", patientName: "فاطمة علي", doctorId: "D-1", doctorName: "د. أمل",
        departmentType: "obgyn" as const, visitDate: "2026-12-27", chiefComplaint: "فحص",
        vitals: { bp: "", hr: "", temp: "", spo2: "", rr: "", glucose: "" },
        diagnosis: "متابعة", clinicalData: {}, status: "completed" as const,
      }],
      orders: [
        { id: "ORD-RX", visitId: "V-1", orderType: "rx" as const, details: { title: "حمض الفوليك" }, status: "pending" as const, createdAt: "2026-12-27" },
        { id: "ORD-LAB", visitId: "V-1", orderType: "lab" as const, details: { title: "CBC" }, status: "pending" as const, createdAt: "2026-12-27" },
      ],
    };
    const pendingLab = extractPendingClinicalOrders(emr, "lab");
    assert.equal(pendingLab.length, 1);
    const sample = buildLabSampleFromClinicalOrder(pendingLab[0].order, pendingLab[0].visit, "2026-12-27");
    assert.equal(sample.patientName, "فاطمة علي");
    assert.equal(sample.testOrPackage, "CBC");

    const afterDone = markClinicalOrderCompleted(emr, "ORD-LAB");
    assert.equal(extractPendingClinicalOrders(afterDone, "lab").length, 0);
    assert.equal(extractPendingClinicalOrders(afterDone, "rx").length, 1);
  });
});
