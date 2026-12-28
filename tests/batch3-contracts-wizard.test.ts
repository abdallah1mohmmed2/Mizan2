import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BUILTIN_CONTRACT_TEMPLATES,
  buildContractArchivePayload,
  formatContractWhatsAppText,
  getContractTemplatesForSector,
} from "../src/lib/contract-templates";
import {
  DEFAULT_CUSTOM_WIZARD_ANSWERS,
  synthesizeCustomActivityProfile,
} from "../src/lib/custom-activity-wizard";
import {
  createArchivedPrintDoc,
  filterArchivedPrintDocs,
  type ArchiveSectorKey,
} from "../src/lib/print-archive";

describe("Batch 3: Specialized Contract Templates", () => {
  it("covers all 10 sectors with authentic legal clauses and dual signatures", () => {
    const sectors: ArchiveSectorKey[] = [
      "auto",
      "furniture",
      "tech",
      "fashion",
      "services",
      "stations",
      "agri",
      "retail",
      "construction",
      "health",
    ];
    for (const s of sectors) {
      const list = getContractTemplatesForSector(s);
      assert.ok(list.length >= 1, `Sector ${s} should have at least 1 built-in template`);
      for (const tpl of list) {
        assert.ok(tpl.fields.length >= 3, `${tpl.id} needs >= 3 fields`);
        assert.ok(tpl.clauses.length >= 2, `${tpl.id} needs >= 2 legal clauses`);
        assert.ok(tpl.signatureRight && tpl.signatureLeft, `${tpl.id} needs dual signatures`);
      }
    }
    assert.ok(BUILTIN_CONTRACT_TEMPLATES.length >= 20);
  });

  it("builds archive payload with CNS/HLT prefixes and searchable clauses", () => {
    const tpl = getContractTemplatesForSector("construction")[0];
    const payload = buildContractArchivePayload(
      tpl,
      { material: "إسمنت بورتلاندي 500 كيس", site: "حي حدة" },
      {
        totalFormatted: "1,200,000 ر.ي",
        extraClauses: ["شرط جزائي خاص بالتوريد"],
      },
    );
    assert.equal(payload.sector, "construction");
    assert.equal(payload.fields[0].value, "إسمنت بورتلاندي 500 كيس");
    assert.ok(payload.clauses?.includes("شرط جزائي خاص بالتوريد"));

    const { docs, doc } = createArchivedPrintDoc(
      {
        kind: "sector_doc",
        subjectName: "مؤسسة البناء الحديث",
        date: "2026-12-27",
        companyName: "شركة الميزان",
        payload: { kind: "sector_doc", data: payload },
      },
      [],
    );
    assert.equal(doc.refNo, "CNS-0001");

    const foundByClause = filterArchivedPrintDocs(docs, { query: "شرط جزائي خاص" });
    assert.equal(foundByClause.length, 1);
    assert.equal(foundByClause[0].refNo, "CNS-0001");

    const wa = formatContractWhatsAppText({
      companyName: "شركة الميزان",
      refNo: doc.refNo,
      date: doc.date,
      subjectName: doc.subjectName,
      payload,
    });
    assert.ok(wa.includes("CNS-0001"));
    assert.ok(wa.includes("1,200,000 ر.ي"));
    assert.ok(wa.includes("إسمنت بورتلاندي"));
  });

  it("assigns HLT prefix for health consent and sick leave templates", () => {
    const healthTpl = getContractTemplatesForSector("health")[0];
    const payload = buildContractArchivePayload(healthTpl, { procedure: "زراعة سن" });
    const { doc } = createArchivedPrintDoc(
      {
        kind: "sector_doc",
        subjectName: "أحمد علي",
        date: "2026-12-27",
        companyName: "مركز الشفاء",
        payload: { kind: "sector_doc", data: payload },
      },
      [],
    );
    assert.equal(doc.refNo, "HLT-0001");
  });
});

describe("Batch 3: Smart Custom Activity Wizard", () => {
  it("synthesizes aluminum workshop profile with metering, manufacturing, partial delivery, and custom labels", () => {
    const res = synthesizeCustomActivityProfile({
      ...DEFAULT_CUSTOM_WIZARD_ANSWERS,
      activityName: "ورشة مطابخ وألمنيوم",
      nature: "mixed",
      salesStyle: "contracts_installments",
      tracking: ["metering", "serials"],
      fulfillment: "partial_delivery",
      scale: "multi_branch",
      customerLabel: "المالك",
      itemLabel: "القطعة",
      invoiceLabel: "عقد تفصيل",
      unitsText: "متر مربع، قطعة، طقم",
    });

    assert.equal(res.activityName, "ورشة مطابخ وألمنيوم");
    assert.equal(res.features.meteringDimensions, true);
    assert.equal(res.features.serialNumbers, true);
    assert.equal(res.features.warranty, true);
    assert.equal(res.features.quotes, true);
    assert.equal(res.features.payroll, true);
    assert.equal(res.features.customProfileWizard, true);
    assert.equal(res.labels.customer, "المالك");
    assert.equal(res.labels.saleInvoice, "عقد تفصيل");
    assert.deepEqual(res.defaultUnits, ["متر مربع", "قطعة", "طقم"]);
    assert.ok(res.engines.includes("metering_dimensions"));
    assert.ok(res.engines.includes("serials_warranty"));
    assert.ok(res.quickActionIds.length <= 9 && res.quickActionIds.length >= 4);
    assert.ok(res.capabilitySummary.length >= 4);
  });

  it("synthesizes minimal solo utility profile cleanly", () => {
    const res = synthesizeCustomActivityProfile({
      ...DEFAULT_CUSTOM_WIZARD_ANSWERS,
      activityName: "مشروع مياه أهلي",
      nature: "utilities",
      salesStyle: "internal_only",
      tracking: ["standard"],
      fulfillment: "instant",
      scale: "solo",
      customerLabel: "المشترك",
      itemLabel: "الخدمة",
      invoiceLabel: "سند خدمة",
      unitsText: "وحدة، متر مكعب",
    });

    assert.equal(res.features.meterReadings, true);
    assert.equal(res.features.payroll, false);
    assert.equal(res.recommendedSector, "stations");
    assert.equal(res.labels.customers, "المشتركين");
    assert.equal(res.labels.items, "الخدمات");
  });
});
