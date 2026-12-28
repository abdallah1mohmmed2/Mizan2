import assert from "node:assert/strict";
import test from "node:test";
import { createStoredProfile, resolveBusinessProfile } from "../src/lib/business-profiles";
import {
  ADVANCED_ACCOUNTING_SLUGS,
  getDefaultUiMode,
  getEffectiveInvoiceMode,
  isNavSlugVisible,
  shouldShowInvoiceBarcode,
  shouldShowInvoiceModeToggle,
  shouldShowPosRxDispatch,
  shouldShowPosSerialInput,
} from "../src/lib/ui-visibility";

function profileOf(id: Parameters<typeof createStoredProfile>[0]) {
  return resolveBusinessProfile(createStoredProfile(id));
}

test("default UI mode sets small/counter shops to simple and corporate/trade activities to advanced", () => {
  assert.equal(getDefaultUiMode("grocery"), "simple");
  assert.equal(getDefaultUiMode("laundry_carwash"), "simple");
  assert.equal(getDefaultUiMode("salon"), "simple");
  assert.equal(getDefaultUiMode("clinic"), "simple");
  assert.equal(getDefaultUiMode("general_trade"), "advanced");
  assert.equal(getDefaultUiMode("contracting"), "advanced");
  assert.equal(getDefaultUiMode("pharmacy"), "simple");
});

test("isNavSlugVisible hides advanced accounting screens in simple mode and reveals them in advanced mode", () => {
  const grocery = profileOf("grocery");
  for (const slug of ADVANCED_ACCOUNTING_SLUGS) {
    assert.equal(isNavSlugVisible(slug, grocery, "simple"), false, `${slug} must be hidden in simple mode`);
    assert.equal(isNavSlugVisible(slug, grocery, "advanced"), true, `${slug} must appear in advanced mode`);
  }
  // Core operational & accounting screens remain visible in both modes
  for (const core of ["", "pos", "sales", "purchases", "parties", "vouchers", "cash-banks", "reports", "backup", "settings"]) {
    assert.equal(isNavSlugVisible(core, grocery, "simple"), true, `${core} must stay visible in simple mode`);
  }
});

test("non-inventory service profiles lock invoices to free/service mode and hide inventory toggle and barcode", () => {
  const clinic = profileOf("clinic");
  const realEstate = profileOf("real_estate");
  const schools = profileOf("schools_institutes");

  for (const p of [clinic, realEstate, schools]) {
    if (!p.features.inventory) {
      assert.equal(shouldShowInvoiceModeToggle(p), false, `${p.id} should hide inventory mode toggle`);
      assert.equal(getEffectiveInvoiceMode("items", p), "free", `${p.id} must force free/service invoice mode`);
      assert.equal(shouldShowInvoiceBarcode(p), false, `${p.id} must hide barcode button in invoices`);
    }
  }

  const grocery = profileOf("grocery");
  assert.equal(shouldShowInvoiceModeToggle(grocery), true);
  assert.equal(getEffectiveInvoiceMode("items", grocery), "items");
  assert.equal(getEffectiveInvoiceMode("free", grocery), "free");
  assert.equal(shouldShowInvoiceBarcode(grocery), true);
});

test("POS Rx dispatch appears only for pharmacy and clinic, never for lab/optics/retail/auto", () => {
  assert.equal(shouldShowPosRxDispatch(profileOf("pharmacy")), true);
  assert.equal(shouldShowPosRxDispatch(profileOf("clinic")), true);
  assert.equal(shouldShowPosRxDispatch(profileOf("medical_lab")), false);
  assert.equal(shouldShowPosRxDispatch(profileOf("optics")), false);
  assert.equal(shouldShowPosRxDispatch(profileOf("medical_vet_supplies")), false);
  assert.equal(shouldShowPosRxDispatch(profileOf("grocery")), false);
  assert.equal(shouldShowPosRxDispatch(profileOf("auto_parts")), false);
});

test("POS serial/IMEI input appears for electronics/appliances/solar, not housewares/grocery/clothing", () => {
  assert.equal(shouldShowPosSerialInput(profileOf("mobile_electronics")), true);
  assert.equal(shouldShowPosSerialInput(profileOf("computer_networks")), true);
  assert.equal(shouldShowPosSerialInput(profileOf("home_appliances")), true);
  assert.equal(shouldShowPosSerialInput(profileOf("solar_energy")), true);

  assert.equal(shouldShowPosSerialInput(profileOf("housewares")), false);
  assert.equal(shouldShowPosSerialInput(profileOf("grocery")), false);
  assert.equal(shouldShowPosSerialInput(profileOf("clothing_shoes")), false);
  assert.equal(shouldShowPosSerialInput(profileOf("bakery")), false);
});

test("stations & energy activities default to simple mode and hide wrong /metering, returns, and quotes", () => {
  for (const id of ["water_station", "power_station", "fuel_station", "gas_station", "solar_energy"] as const) {
    assert.equal(getDefaultUiMode(id), "simple", `${id} should default to simple mode`);
    assert.equal(isNavSlugVisible("metering", profileOf(id), "advanced"), false, `${id} must hide dimension /metering`);
  }
  assert.equal(isNavSlugVisible("returns", profileOf("fuel_station"), "advanced"), false);
  assert.equal(isNavSlugVisible("returns", profileOf("water_station"), "advanced"), false);
  assert.equal(isNavSlugVisible("returns", profileOf("power_station"), "advanced"), false);
  assert.equal(isNavSlugVisible("quotes", profileOf("fuel_station"), "advanced"), false);
  assert.equal(isNavSlugVisible("quotes", profileOf("gas_station"), "advanced"), false);
  assert.equal(isNavSlugVisible("quotes", profileOf("water_station"), "advanced"), false);
  assert.equal(isNavSlugVisible("quotes", profileOf("power_station"), "advanced"), false);
  assert.equal(isNavSlugVisible("quotes", profileOf("solar_energy"), "advanced"), true);
});

test("construction & workshops activities tune default UI mode, /metering, /returns, and /quotes", () => {
  for (const id of ["building_materials", "plumbing_paint", "aluminum_carpentry", "marble_ceramic_glass"] as const) {
    assert.equal(getDefaultUiMode(id), "simple", `${id} should default to simple mode`);
  }
  assert.equal(getDefaultUiMode("contracting"), "advanced");
  assert.equal(isNavSlugVisible("metering", profileOf("building_materials"), "advanced"), false);
  assert.equal(isNavSlugVisible("metering", profileOf("plumbing_paint"), "advanced"), false);
  assert.equal(isNavSlugVisible("metering", profileOf("contracting"), "advanced"), false);
  assert.equal(isNavSlugVisible("metering", profileOf("aluminum_carpentry"), "advanced"), true);
  assert.equal(isNavSlugVisible("metering", profileOf("marble_ceramic_glass"), "advanced"), true);
  assert.equal(isNavSlugVisible("returns", profileOf("contracting"), "advanced"), false);
  assert.equal(isNavSlugVisible("quotes", profileOf("aluminum_carpentry"), "advanced"), true);
});
