import { isNavSlugEnabled, type ResolvedBusinessProfile } from "./business-profiles";

export type UiMode = "simple" | "advanced";

/**
 * Advanced accounting and system-administration modules hidden by default
 * in Simple Mode so small shops and solo operators see a focused interface.
 * Users can reveal them anytime with one click via the Accountant Mode toggle.
 */
export const ADVANCED_ACCOUNTING_SLUGS: ReadonlySet<string> = new Set([
  "journal",
  "opening-balances",
  "cost-centers",
  "fixed-assets",
  "branches",
  "database",
  "cloud",
]);

/** Activities that default to Simple Mode on first load for maximum clarity. */
export const SIMPLE_BY_DEFAULT_PROFILE_IDS: ReadonlySet<string> = new Set([
  "grocery",
  "supermarket",
  "produce",
  "butchery",
  "bakery",
  "spices_honey",
  "qat_trade",
  "cafe",
  "restaurant",
  "hotel",
  "event_hall",
  "tailoring",
  "salon",
  "perfumes_cosmetics",
  "laundry_carwash",
  "wifi_network",
  "auto_parts",
  "auto_workshop",
  "car_showroom",
  "transport_shipping",
  "mobile_electronics",
  "stationery_printing",
  "advertising_photo",
  "housewares",
  "clothing_shoes",
  "fabrics",
  "gold_jewelry",
  "plumbing_paint",
  "building_materials",
  "aluminum_carpentry",
  "marble_ceramic_glass",
  "gas_station",
  "water_station",
  "power_station",
  "fuel_station",
  "solar_energy",
  "agri_supplies",
  "poultry_farm",
  "livestock_trade",
  "optics",
  "medical_lab",
  "clinic",
  "pharmacy",
]);

export function getDefaultUiMode(profileId: string): UiMode {
  return SIMPLE_BY_DEFAULT_PROFILE_IDS.has(profileId) ? "simple" : "advanced";
}

export function uiModeStorageKey(scopeId: string): string {
  return `mizan-ui-mode:${scopeId}`;
}

export function loadUiMode(scopeId: string, profileId: string): UiMode {
  if (typeof window === "undefined") return getDefaultUiMode(profileId);
  try {
    const raw = window.localStorage.getItem(uiModeStorageKey(scopeId));
    if (raw === "simple" || raw === "advanced") return raw;
  } catch {
    // ignore storage errors
  }
  return getDefaultUiMode(profileId);
}

export function saveUiMode(scopeId: string, mode: UiMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(uiModeStorageKey(scopeId), mode);
  } catch {
    // ignore storage quota errors
  }
}

export function isAdvancedAccountingSlug(slug: string): boolean {
  return ADVANCED_ACCOUNTING_SLUGS.has(slug);
}

/** Unified visibility gate used by both Sidebar and Command Palette. */
export function isNavSlugVisible(
  slug: string,
  profile: ResolvedBusinessProfile,
  uiMode: UiMode,
): boolean {
  if (!isNavSlugEnabled(slug, profile)) return false;
  if (profile.id === "clinic" && slug === "returns") return false;
  if (profile.sectorId === "stations_energy_water" && slug === "metering") return false;
  if (
    (profile.id === "fuel_station" || profile.id === "water_station" || profile.id === "power_station") &&
    slug === "returns"
  ) {
    return false;
  }
  if (
    profile.sectorId === "stations_energy_water" &&
    profile.id !== "solar_energy" &&
    slug === "quotes"
  ) {
    return false;
  }
  if (
    (profile.id === "building_materials" || profile.id === "plumbing_paint" || profile.id === "contracting") &&
    slug === "metering"
  ) {
    return false;
  }
  if (profile.id === "contracting" && slug === "returns") return false;
  if (profile.id === "livestock_trade" && slug === "returns") return false;
  if ((profile.id === "hotel" || profile.id === "event_hall") && slug === "returns") return false;
  if ((profile.id === "car_showroom" || profile.id === "transport_shipping") && slug === "returns") return false;
  if (profile.id === "salon" && slug === "returns") return false;
  if ((profile.id === "wifi_network" || profile.id === "advertising_photo") && slug === "returns") return false;
  if ((profile.id === "wifi_network" || profile.id === "stationery_printing") && slug === "metering") return false;
  if ((profile.id === "cafe" || profile.id === "restaurant") && slug === "retail-ops") return false;
  if (uiMode === "simple" && isAdvancedAccountingSlug(slug)) return false;
  return true;
}

/** Only pure pharmacies and integrated clinics dispatch EMR prescriptions inside POS. */
export function shouldShowPosRxDispatch(profile: ResolvedBusinessProfile): boolean {
  return profile.id === "pharmacy" || profile.id === "clinic";
}

/** Only electronics, networks, home appliances, solar, or serial-enabled profiles collect serial/IMEI at POS. */
export function shouldShowPosSerialInput(profile: ResolvedBusinessProfile): boolean {
  return Boolean(
    profile.features.serialNumbers ||
      profile.features.applianceSerialDelivery ||
      profile.id === "mobile_electronics" ||
      profile.id === "computer_networks" ||
      profile.id === "home_appliances" ||
      profile.id === "solar_energy",
  );
}

/** Only activities with inventory enabled show the inventory-vs-service toggle in invoices. */
export function shouldShowInvoiceModeToggle(profile: ResolvedBusinessProfile): boolean {
  return Boolean(profile.features.inventory);
}

/** Effective invoice builder mode: pure service activities lock strictly to free/service lines. */
export function getEffectiveInvoiceMode(
  requested: "items" | "free",
  profile: ResolvedBusinessProfile,
): "items" | "free" {
  return profile.features.inventory ? requested : "free";
}

/** Barcode scanner button inside invoice builder/modal appears only when barcode & inventory are enabled. */
export function shouldShowInvoiceBarcode(profile: ResolvedBusinessProfile): boolean {
  return Boolean(profile.features.inventory && profile.features.barcode);
}

/** Clinics, medical labs, water/power/fuel stations do not track commercial sales representatives on invoices. */
export function shouldShowInvoiceSalesRep(profile: ResolvedBusinessProfile): boolean {
  return (
    profile.id !== "clinic" &&
    profile.id !== "medical_lab" &&
    profile.id !== "water_station" &&
    profile.id !== "power_station" &&
    profile.id !== "fuel_station"
  );
}

/** Clinics, medical labs, water/power/fuel stations do not show delivery/shipping extra charges on invoices. */
export function shouldShowInvoiceExtraCharges(profile: ResolvedBusinessProfile): boolean {
  return (
    profile.id !== "clinic" &&
    profile.id !== "medical_lab" &&
    profile.id !== "water_station" &&
    profile.id !== "power_station" &&
    profile.id !== "fuel_station"
  );
}
