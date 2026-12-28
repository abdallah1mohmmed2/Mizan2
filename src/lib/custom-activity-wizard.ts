import {
  BASE_FEATURES,
  buildCustomQuickActions,
  type BusinessLabels,
  type CoreEngineId,
  type FeatureFlags,
} from "./business-profiles";
import type { ArchiveSectorKey } from "./print-archive";

export type WizardNature = "products" | "services" | "food" | "utilities" | "mixed";
export type WizardSalesStyle = "pos_fast" | "invoices_quotes" | "contracts_installments" | "internal_only";
export type WizardTracking = "standard" | "expiry" | "variants" | "serials" | "metering";
export type WizardFulfillment = "instant" | "kitchen" | "appointments" | "manufacturing" | "partial_delivery";
export type WizardScale = "solo" | "team" | "multi_branch";

export interface CustomWizardAnswers {
  activityName: string;
  nature: WizardNature;
  salesStyle: WizardSalesStyle;
  tracking: WizardTracking[];
  fulfillment: WizardFulfillment;
  scale: WizardScale;
  customerLabel: string;
  itemLabel: string;
  invoiceLabel: string;
  unitsText: string;
}

export interface SynthesizedCustomActivity {
  activityName: string;
  engines: CoreEngineId[];
  features: FeatureFlags;
  labels: Partial<BusinessLabels>;
  quickActionIds: string[];
  defaultUnits: string[];
  recommendedSector: ArchiveSectorKey;
  capabilitySummary: string[];
}

export interface SavedCustomActivityPreset {
  id: string;
  name: string;
  createdAt: string;
  answers: CustomWizardAnswers;
  synthesized: SynthesizedCustomActivity;
}

export const DEFAULT_CUSTOM_WIZARD_ANSWERS: CustomWizardAnswers = {
  activityName: "",
  nature: "products",
  salesStyle: "pos_fast",
  tracking: ["standard"],
  fulfillment: "instant",
  scale: "team",
  customerLabel: "العميل",
  itemLabel: "الصنف",
  invoiceLabel: "فاتورة بيع",
  unitsText: "قطعة، كرتون، طقم",
};

function pluralizeSimple(singular: string, fallback: string): string {
  const s = singular.trim();
  if (!s) return fallback;
  const map: Record<string, string> = {
    العميل: "العملاء",
    عميل: "العملاء",
    المريض: "المرضى",
    مريض: "المرضى",
    الطالب: "الطلاب",
    طالب: "الطلاب",
    المشترك: "المشتركين",
    مشترك: "المشتركين",
    المزارع: "المزارعين",
    مزارع: "المزارعين",
    المستأجر: "المستأجرين",
    مستأجر: "المستأجرين",
    الصنف: "الأصناف",
    صنف: "الأصناف",
    الخدمة: "الخدمات",
    خدمة: "الخدمات",
    الوجبة: "الوجبات",
    وجبة: "الوجبات",
    الجهاز: "الأجهزة",
    جهاز: "الأجهزة",
    المنتج: "المنتجات",
    منتج: "المنتجات",
    القطعة: "القطع",
    قطعة: "القطع",
    "فاتورة بيع": "فواتير المبيعات",
    "إيصال بيع": "إيصالات البيع",
    "عقد بيع": "عقود البيع",
    "أمر عمل": "أوامر العمل",
    "سند خدمة": "سندات الخدمات",
  };
  return map[s] || s;
}

export function synthesizeCustomActivityProfile(
  answers: CustomWizardAnswers,
): SynthesizedCustomActivity {
  const engines = new Set<CoreEngineId>();
  const f: FeatureFlags = { ...BASE_FEATURES };
  const summary: string[] = [];

  // 1. Nature
  if (answers.nature === "products" || answers.nature === "mixed") {
    f.inventory = true;
    f.barcode = true;
    engines.add("retail_fast");
    summary.push("إدارة مخزون ومستودعات وباركود");
  }
  if (answers.nature === "services" || answers.nature === "mixed") {
    f.appointments = true;
    f.quotes = true;
    engines.add("services_appointments");
    summary.push("إدارة خدمات وحجوزات ومواعيد");
  }
  if (answers.nature === "food") {
    f.inventory = true;
    f.pos = true;
    f.tables = true;
    f.kitchenOrders = true;
    f.manufacturing = true;
    engines.add("restaurant_orders");
    summary.push("نظام وجبات ومطبخ ووصفات (BOM)");
  }
  if (answers.nature === "utilities") {
    f.meterReadings = true;
    f.operatingHours = true;
    engines.add("meters_subscriptions");
    summary.push("إدارة عدادات وقراءات واشتراكات دورية");
  }

  // 2. Sales style
  if (answers.salesStyle === "pos_fast") {
    f.pos = true;
    f.barcode = true;
    engines.add("retail_fast");
    summary.push("شاشة كاشير سريعة بالورديات");
  } else if (answers.salesStyle === "invoices_quotes") {
    f.quotes = true;
    summary.push("فواتير تفصيلية وعروض أسعار");
  } else if (answers.salesStyle === "contracts_installments") {
    f.quotes = true;
    f.appointments = true;
    summary.push("عقود رسمية وأقساط ودفعات");
  }

  // 3. Special item tracking
  for (const t of answers.tracking) {
    if (t === "expiry") {
      f.inventory = true;
      f.expiryDates = true;
      f.batchNumbers = true;
      engines.add("expiry_batches");
      summary.push("تتبع تواريخ الصلاحية وأرقام التشغيلات");
    } else if (t === "variants") {
      f.inventory = true;
      f.variants = true;
      engines.add("variants_matrix");
      summary.push("مصفوفة ألوان ومقاسات وعيارات");
    } else if (t === "serials") {
      f.inventory = true;
      f.serialNumbers = true;
      f.warranty = true;
      engines.add("serials_warranty");
      summary.push("تتبع الأرقام التسلسلية (IMEI/SN) والضمان");
    } else if (t === "metering") {
      f.meteringDimensions = true;
      engines.add("metering_dimensions");
      summary.push("حساب التمتير والمقاسات والأبعاد (م²)");
    }
  }

  // 4. Fulfillment
  if (answers.fulfillment === "kitchen") {
    f.pos = true;
    f.tables = true;
    f.kitchenOrders = true;
    engines.add("restaurant_orders");
    summary.push("تذاكر مطبخ وطاولات صالة");
  } else if (answers.fulfillment === "appointments") {
    f.appointments = true;
    engines.add("services_appointments");
    summary.push("جدولة مواعيد وحجوزات للعملاء");
  } else if (answers.fulfillment === "manufacturing") {
    f.inventory = true;
    f.manufacturing = true;
    summary.push("أوامر تصنيع وتجميع قوائم مواد");
  } else if (answers.fulfillment === "partial_delivery") {
    f.inventory = true;
    f.quotes = true;
    summary.push("تسليم جزئي ومتابعة كميات متبقية");
  }

  // 5. Scale
  if (answers.scale === "solo") {
    f.payroll = false;
  } else if (answers.scale === "team") {
    f.payroll = true;
    summary.push("شؤون الموظفين والرواتب");
  } else if (answers.scale === "multi_branch") {
    f.payroll = true;
    summary.push("الرواتب ودعم مراكز التكلفة والفروع متعددة المستودعات");
  }

  // Always allow the custom wizard itself
  f.customProfileWizard = true;

  const cleanName = answers.activityName.trim() || "نشاط مخصص";
  const customer = answers.customerLabel.trim() || "العميل";
  const item = answers.itemLabel.trim() || "الصنف";
  const invoice = answers.invoiceLabel.trim() || "فاتورة بيع";

  const labels: Partial<BusinessLabels> = {
    customer,
    customers: pluralizeSimple(customer, "العملاء"),
    item,
    items: pluralizeSimple(item, "الأصناف"),
    saleInvoice: invoice,
    saleInvoices: pluralizeSimple(invoice, "فواتير المبيعات"),
    dashboardSubtitle: `لوحة تشغيل ${cleanName} — مهيأة عبر المعالج الذكي`,
  };

  const defaultUnits = answers.unitsText
    .split(/[,،\n]+/)
    .map((u) => u.trim())
    .filter(Boolean);

  // Pick closest printable contract sector
  let recommendedSector: ArchiveSectorKey = "services";
  if (answers.nature === "utilities") recommendedSector = "stations";
  else if (answers.tracking.includes("serials")) recommendedSector = "tech";
  else if (answers.tracking.includes("variants")) recommendedSector = "fashion";
  else if (answers.fulfillment === "partial_delivery") recommendedSector = "construction";
  else if (answers.nature === "products" || answers.nature === "food") recommendedSector = "retail";

  return {
    activityName: cleanName,
    engines: Array.from(engines),
    features: f,
    labels,
    quickActionIds: buildCustomQuickActions(f),
    defaultUnits: defaultUnits.length > 0 ? defaultUnits : ["قطعة", "خدمة"],
    recommendedSector,
    capabilitySummary: Array.from(new Set(summary)),
  };
}

function presetsStorageKey(companyId: string): string {
  return `mizan-custom-activities:${companyId || "default"}`;
}

export function loadSavedCustomPresets(companyId: string): SavedCustomActivityPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(presetsStorageKey(companyId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedCustomActivityPreset[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomActivityPreset(
  companyId: string,
  answers: CustomWizardAnswers,
  synthesized: SynthesizedCustomActivity,
): SavedCustomActivityPreset {
  const existing = loadSavedCustomPresets(companyId);
  const preset: SavedCustomActivityPreset = {
    id: `CST-${Date.now().toString(36)}`,
    name: synthesized.activityName,
    createdAt: new Date().toISOString(),
    answers,
    synthesized,
  };
  const next = [preset, ...existing.filter((p) => p.name !== preset.name)].slice(0, 20);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(presetsStorageKey(companyId), JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return preset;
}

export function deleteCustomActivityPreset(
  companyId: string,
  id: string,
): SavedCustomActivityPreset[] {
  const next = loadSavedCustomPresets(companyId).filter((p) => p.id !== id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(presetsStorageKey(companyId), JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}
