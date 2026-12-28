import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ALL_BUSINESS_PROFILE_LIST } from "../src/lib/business-profiles";
import { SECTOR_OPS_TABLE_MAP } from "../src/lib/sqlite-schema";
import {
  SECTION_TAILOR_SPECS,
  buildReceiptContextSummary,
  computeTierUnitPrice,
  formatItemSpecsSummary,
  getAllSectionUiConfigs,
  getCoveredActivityIds,
  getSectionUiConfigById,
} from "../src/lib/section-ui-config";
import { buildPosCheckoutPlan } from "../src/lib/batch3-erp";
import type { Item, JEntry, Warehouse } from "../src/lib/demo-data";

describe("section-ui-config — universal 52-activity tailoring", () => {
  it("covers every single activity in ALL_BUSINESS_PROFILE_LIST with explicit spec", () => {
    const allIds = ALL_BUSINESS_PROFILE_LIST.map((p) => p.id);
    const covered = getCoveredActivityIds();
    assert.equal(allIds.length, 52, "expected 52 business activities");
    assert.deepEqual(new Set(covered), new Set(allIds));

    for (const profile of ALL_BUSINESS_PROFILE_LIST) {
      assert.ok(
        Object.hasOwn(SECTION_TAILOR_SPECS, profile.id),
        `missing explicit SECTION_TAILOR_SPECS entry for ${profile.id}`,
      );
    }
  });

  it("produces valid, complete Items and POS configs mapped to SQLite tables for all 52 activities", () => {
    const configs = getAllSectionUiConfigs();
    assert.equal(configs.length, ALL_BUSINESS_PROFILE_LIST.length);

    for (const cfg of configs) {
      const sectorMap = SECTOR_OPS_TABLE_MAP[cfg.sectorId as keyof typeof SECTOR_OPS_TABLE_MAP];
      assert.ok(sectorMap, `missing SECTOR_OPS_TABLE_MAP entry for sector ${cfg.sectorId}`);
      assert.equal(cfg.opsTable, sectorMap.table, `opsTable mismatch for ${cfg.activityId}`);
      assert.equal(cfg.opsRoute, sectorMap.route, `opsRoute mismatch for ${cfg.activityId}`);

      // Items screen config checks
      assert.ok(cfg.items.pageTitle.trim().length > 0, `empty items.pageTitle for ${cfg.activityId}`);
      assert.ok(cfg.items.nameLabel.trim().length > 0, `empty items.nameLabel for ${cfg.activityId}`);
      assert.ok(cfg.items.defaultUnit.trim().length > 0, `empty items.defaultUnit for ${cfg.activityId}`);
      assert.ok(
        cfg.items.suggestedUnits.length >= 1,
        `expected >= 1 suggestedUnit for ${cfg.activityId}`,
      );
      assert.ok(
        cfg.items.suggestedCategories.length >= 4,
        `expected >= 4 suggestedCategories for ${cfg.activityId}, got ${cfg.items.suggestedCategories.length}`,
      );
      assert.ok(
        cfg.items.customFields.length >= 1,
        `expected >= 1 customField for ${cfg.activityId}`,
      );
      const fieldKeys = new Set<string>();
      for (const field of cfg.items.customFields) {
        assert.ok(field.key.trim().length > 0, `empty customField.key in ${cfg.activityId}`);
        assert.ok(field.label.trim().length > 0, `empty customField.label in ${cfg.activityId}`);
        assert.ok(!fieldKeys.has(field.key), `duplicate customField.key '${field.key}' in ${cfg.activityId}`);
        fieldKeys.add(field.key);
        if (field.type === "select") {
          assert.ok(
            Array.isArray(field.options) && field.options.length >= 2,
            `select field '${field.key}' in ${cfg.activityId} must have >= 2 options`,
          );
        }
      }

      // POS screen config checks
      assert.ok(cfg.pos.pageTitle.trim().length > 0, `empty pos.pageTitle for ${cfg.activityId}`);
      assert.ok(cfg.pos.searchPlaceholder.trim().length > 0, `empty pos.searchPlaceholder for ${cfg.activityId}`);
      assert.ok(cfg.pos.checkoutLabel.trim().length > 0, `empty pos.checkoutLabel for ${cfg.activityId}`);
      assert.ok(cfg.pos.modeChips.length >= 1, `expected >= 1 modeChip for ${cfg.activityId}`);
      assert.ok(cfg.pos.receiptBadge.trim().length > 0, `empty receiptBadge for ${cfg.activityId}`);
    }
  });

  it("enables non-stock / zero-stock selling for service activities and disables it for core stock profiles", () => {
    const serviceIds = [
      "clinic",
      "hotel",
      "event_hall",
      "salon",
      "laundry_carwash",
      "real_estate",
      "schools_institutes",
      "transport_shipping",
    ];
    for (const id of serviceIds) {
      const cfg = getSectionUiConfigById(id);
      assert.equal(cfg.items.allowNonStock, true, `${id} should have allowNonStock=true`);
      assert.equal(cfg.pos.allowZeroStockSale, true, `${id} should have allowZeroStockSale=true`);
    }

    const stockIds = [
      "grocery",
      "pharmacy",
      "auto_parts",
      "clothing_shoes",
      "mobile_electronics",
      "building_materials",
    ];
    for (const id of stockIds) {
      const cfg = getSectionUiConfigById(id);
      assert.equal(cfg.pos.allowZeroStockSale, false, `${id} should have allowZeroStockSale=false`);
    }
  });

  it("computes POS price tiers with explicit wholesale/minPrice and safe fallbacks", () => {
    const item = { price: 100, cost: 60 };
    const metaWithPrices = { wholesalePrice: 80, minPrice: 72 };

    assert.equal(computeTierUnitPrice(item, metaWithPrices, "تجزئة"), 100);
    assert.equal(computeTierUnitPrice(item, metaWithPrices, "بيع مباشر"), 100);
    assert.equal(computeTierUnitPrice(item, metaWithPrices, "نص جملة"), 90);
    assert.equal(computeTierUnitPrice(item, metaWithPrices, "جملة"), 80);
    assert.equal(computeTierUnitPrice(item, metaWithPrices, "موزع"), 72);

    // Fallback when meta has no wholesale/minPrice
    assert.equal(computeTierUnitPrice(item, undefined, "تجزئة"), 100);
    assert.equal(computeTierUnitPrice(item, undefined, "نص جملة"), 95);
    assert.equal(computeTierUnitPrice(item, undefined, "جملة"), 92);
    assert.equal(computeTierUnitPrice(item, undefined, "موزع"), 88);
  });

  it("formats custom item specs and builds receipt context summaries cleanly", () => {
    const autoCfg = getSectionUiConfigById("auto_parts");
    const firstField = autoCfg.items.customFields[0];
    const secondField = autoCfg.items.customFields[1];
    const summary = formatItemSpecsSummary(
      {
        specs: {
          [firstField.key]: "04465-0K240",
          [secondField.key]: "تويوتا هايلكس 2016-2023",
          ignored_unknown: "should not appear",
        },
      },
      autoCfg,
    );
    assert.ok(summary.includes(`${firstField.label}: 04465-0K240`));
    assert.ok(summary.includes(`${secondField.label}: تويوتا هايلكس 2016-2023`));
    assert.ok(!summary.includes("should not appear"));

    assert.equal(formatItemSpecsSummary(undefined, autoCfg), "");

    const ctx = buildReceiptContextSummary({
      sectionName: "مطاعم",
      orderType: "صالة / طاولة",
      orderRef: "طاولة 4",
      priceTier: "جملة",
    });
    assert.equal(ctx, "مطاعم · صالة / طاولة · تسعير: جملة · طاولة 4");

    const retailCtx = buildReceiptContextSummary({
      sectionName: "بقالة",
      orderType: "نقدي سريع",
      priceTier: "تجزئة",
    });
    assert.equal(retailCtx, "بقالة · نقدي سريع");
  });

  it("supports zero-stock checkout only when allowZeroStock is true and keeps costTotal at 0", () => {
    const warehouses: Warehouse[] = [
      { id: "wh-1", name: "المستودع الرئيسي", city: "صنعاء", active: true },
    ];
    const items: Item[] = [
      {
        code: "SRV-01",
        barcode: "6291000000001",
        name: "كشف طبي عام",
        unit: "جلسة",
        price: 5000,
        cost: 1200,
        stock: 0,
        reorder: 0,
        sold: 0,
        prevSold: 0,
        active: true,
      },
    ];
    const entries: JEntry[] = [];

    const blocked = buildPosCheckoutPlan({
      cart: [{ itemCode: "SRV-01", quantity: 1, unitPrice: 5000 }],
      items,
      entries,
      warehouses,
      warehouseId: "wh-1",
      discount: 0,
      taxRate: 0,
      paymentMode: "cash",
      settlementAccount: "1111",
      allowZeroStock: false,
    });
    assert.equal(blocked.ok, false);

    const allowed = buildPosCheckoutPlan({
      cart: [{ itemCode: "SRV-01", quantity: 1, unitPrice: 5000 }],
      items,
      entries,
      warehouses,
      warehouseId: "wh-1",
      discount: 0,
      taxRate: 0,
      paymentMode: "cash",
      settlementAccount: "1111",
      allowZeroStock: true,
    });
    assert.equal(allowed.ok, true);
    if (allowed.ok) {
      assert.equal(allowed.plan.total, 5000);
      assert.equal(allowed.plan.costTotal, 0);
      const totalDr = allowed.plan.entryLines.reduce((s, l) => s + l.dr, 0);
      const totalCr = allowed.plan.entryLines.reduce((s, l) => s + l.cr, 0);
      assert.equal(totalDr, totalCr);
    }
  });
});
