import assert from "node:assert/strict";
import test from "node:test";
import { QUICK_ACTION_CATALOG } from "../src/lib/app-prefs";
import {
  ALL_BUSINESS_PROFILE_LIST,
  BASE_FEATURES,
  BUSINESS_PROFILE_LIST,
  BUSINESS_PROFILES,
  BUSINESS_SECTOR_LIST,
  CORE_ENGINE_LIST,
  FEATURE_META,
  LABEL_FIELDS,
  buildCustomQuickActions,
  createStoredProfile,
  getActiveCoreEngines,
  getActiveFeatureBadges,
  getNavLabel,
  getProfilesBySector,
  isEngineEnabled,
  isNavSlugEnabled,
  profileStorageKey,
  resolveBusinessProfile,
  searchBusinessProfiles,
  toggleCoreEngine,
  type BusinessProfileId,
} from "../src/lib/business-profiles";

const VALID_QUICK_IDS = new Set(QUICK_ACTION_CATALOG.map((a) => a.id));

test("all 11 sectors, 8 core engines, and 52 business activities are valid and unique", () => {
  assert.equal(BUSINESS_SECTOR_LIST.length, 11);
  assert.equal(CORE_ENGINE_LIST.length, 8);
  assert.equal(BUSINESS_PROFILE_LIST.length, 8);
  assert.ok(ALL_BUSINESS_PROFILE_LIST.length >= 50, "Expected full catalog covering all 11 sectors");

  // Unique IDs across all activities
  const ids = ALL_BUSINESS_PROFILE_LIST.map((p) => p.id);
  assert.equal(new Set(ids).size, ALL_BUSINESS_PROFILE_LIST.length, "Activity IDs must be unique");

  // Every sector has at least 3 activities
  for (const sector of BUSINESS_SECTOR_LIST) {
    const list = getProfilesBySector(sector.id);
    assert.ok(list.length >= 3, `Sector ${sector.id} should have at least 3 activities`);
  }

  // Every activity has valid 9 unique quickActionIds, highlights, units, expenses, labels, and coreEngines
  for (const p of ALL_BUSINESS_PROFILE_LIST) {
    assert.ok(p.name.trim().length > 0, `${p.id} must have name`);
    assert.ok(p.highlights.length >= 2, `${p.id} must have highlights`);
    assert.ok(p.coreEngines.length >= 1, `${p.id} must declare at least 1 core engine`);
    assert.equal(p.quickActionIds.length, 9, `${p.id} must define 9 quick actions`);
    assert.equal(new Set(p.quickActionIds).size, 9, `${p.id} quick actions must be unique`);
    for (const qid of p.quickActionIds) {
      assert.ok(VALID_QUICK_IDS.has(qid), `${p.id} unknown quick action: ${qid}`);
    }
    assert.ok(p.defaultUnits.length >= 4, `${p.id} must have >= 4 default units`);
    assert.ok(p.expenseCategories.length >= 4, `${p.id} must have >= 4 expense categories`);
    for (const lf of LABEL_FIELDS) {
      assert.ok(p.labels[lf.key].trim().length > 0, `${p.id} missing label ${lf.key}`);
    }
  }
});

test("legacy 8 core IDs remain present and accurate", () => {
  const expectedIds: BusinessProfileId[] = [
    "pharmacy",
    "grocery",
    "restaurant",
    "power_station",
    "gas_station",
    "water_station",
    "general_trade",
    "custom",
  ];
  for (const id of expectedIds) {
    assert.ok(BUSINESS_PROFILES[id], `Missing core profile ${id}`);
  }
  assert.equal(BUSINESS_PROFILES.pharmacy.features.expiryDates, true);
  assert.equal(BUSINESS_PROFILES.pharmacy.features.batchNumbers, true);
  assert.equal(BUSINESS_PROFILES.restaurant.features.tables, true);
  assert.equal(BUSINESS_PROFILES.restaurant.features.kitchenOrders, true);
  assert.equal(BUSINESS_PROFILES.power_station.features.meterReadings, true);
  assert.equal(BUSINESS_PROFILES.power_station.features.pos, false);
  assert.equal(BUSINESS_PROFILES.gas_station.features.cylinderTracking, true);
  assert.equal(BUSINESS_PROFILES.mobile_electronics.features.serialNumbers, true);
  assert.equal(BUSINESS_PROFILES.mobile_electronics.features.warranty, true);
  assert.equal(BUSINESS_PROFILES.clothing_shoes.features.variants, true);
  assert.equal(BUSINESS_PROFILES.gold_jewelry.features.variants, false);
  assert.equal(BUSINESS_PROFILES.gold_jewelry.features.serialNumbers, false);
  assert.equal(BUSINESS_PROFILES.gold_jewelry.features.goldLivePricingScrap, true);
  assert.equal(BUSINESS_PROFILES.salon.features.appointments, true);
  assert.equal(BUSINESS_PROFILES.salon.features.inventory, false);
});

test("8 core engines toggle cleanly without corrupting unrelated flags", () => {
  const enabledSerial = toggleCoreEngine(BASE_FEATURES, "serials_warranty", true);
  assert.equal(isEngineEnabled(enabledSerial, "serials_warranty"), true);
  assert.equal(enabledSerial.serialNumbers, true);
  assert.equal(enabledSerial.warranty, true);
  assert.ok(getActiveCoreEngines(enabledSerial).includes("serials_warranty"));

  const disabledSerial = toggleCoreEngine(enabledSerial, "serials_warranty", false);
  assert.equal(isEngineEnabled(disabledSerial, "serials_warranty"), false);
  assert.equal(disabledSerial.serialNumbers, false);
  assert.equal(disabledSerial.warranty, false);

  const restOn = toggleCoreEngine(BASE_FEATURES, "restaurant_orders", true);
  assert.equal(isEngineEnabled(restOn, "restaurant_orders"), true);
  const restOff = toggleCoreEngine(restOn, "restaurant_orders", false);
  assert.equal(restOff.tables, false);
  assert.equal(restOff.kitchenOrders, false);
  assert.equal(restOff.manufacturing, false);
});

test("searchBusinessProfiles finds specific activities across sectors in Arabic and English keywords", () => {
  assert.ok(searchBusinessProfiles("قات").some((p) => p.id === "qat_trade"));
  assert.ok(searchBusinessProfiles("IMEI").some((p) => p.id === "mobile_electronics"));
  assert.ok(searchBusinessProfiles("Wi-Fi").some((p) => p.id === "wifi_network"));
  assert.ok(searchBusinessProfiles("ذهب").some((p) => p.id === "gold_jewelry"));
  assert.ok(searchBusinessProfiles("نيس").some((p) => p.id === "building_materials"));
  assert.ok(searchBusinessProfiles("سقاية").some((p) => p.id === "water_station"));

  const medicalOnly = searchBusinessProfiles("", "health_medical");
  assert.equal(medicalOnly.length, 5);
  assert.ok(medicalOnly.every((p) => p.sectorId === "health_medical"));
});

test("resolveBusinessProfile merges overrides cleanly without mutating base template", () => {
  const stored = createStoredProfile("pharmacy", {
    configured: true,
    featureOverrides: { expiryDates: false, manufacturing: true },
    labelOverrides: { customer: "مراجع", pos: "   " },
  });
  const resolved = resolveBusinessProfile(stored);
  assert.equal(resolved.configured, true);
  assert.equal(resolved.features.expiryDates, false);
  assert.equal(resolved.features.manufacturing, true);
  assert.equal(resolved.labels.customer, "مراجع");
  assert.equal(resolved.labels.pos, BUSINESS_PROFILES.pharmacy.labels.pos);
  assert.equal(BUSINESS_PROFILES.pharmacy.features.expiryDates, true);
  assert.equal(BUSINESS_PROFILES.pharmacy.features.manufacturing, false);
});

test("buildCustomQuickActions returns 9 unique valid IDs prioritized by active flags", () => {
  const ids = buildCustomQuickActions({
    ...BASE_FEATURES,
    meterReadings: true,
    operatingHours: true,
    payroll: false,
  });
  assert.equal(ids.length, 9);
  assert.equal(new Set(ids).size, 9);
  assert.ok(ids.includes("metering"));
  assert.ok(!ids.includes("pos"));
  for (const id of ids) assert.ok(VALID_QUICK_IDS.has(id));
});

test("isNavSlugEnabled hides disabled modules while keeping accounting core visible", () => {
  const salon = resolveBusinessProfile(createStoredProfile("salon"));
  assert.equal(isNavSlugEnabled("inventory", salon), false);
  assert.equal(isNavSlugEnabled("items", salon), false);
  assert.equal(isNavSlugEnabled("pos", salon), true);
  for (const coreSlug of ["", "reports", "journal", "vouchers", "accounts", "parties", "settings", "backup", "company"]) {
    assert.equal(isNavSlugEnabled(coreSlug, salon), true);
  }
});

test("getNavLabel, getActiveFeatureBadges, and profileStorageKey behave consistently", () => {
  const pharmacy = resolveBusinessProfile(createStoredProfile("pharmacy"));
  assert.equal(getNavLabel("items", "الأصناف والباركود", pharmacy), "الأدوية والمستحضرات");
  assert.equal(getNavLabel("parties", "العملاء والموردون", pharmacy), "العملاء والمرضى والموردون");
  assert.equal(getNavLabel("journal", "القيود اليومية", pharmacy), "القيود اليومية");

  const badges = getActiveFeatureBadges(pharmacy);
  assert.ok(badges.includes("تواريخ الانتهاء"));
  assert.ok(badges.includes("التشغيلة"));
  assert.ok(badges.length <= FEATURE_META.length);
  assert.equal(profileStorageKey("co-123"), "mizan-business-profile:co-123");
});
