import {
  ALL_BUSINESS_PROFILE_LIST,
  BUSINESS_PROFILES,
  type BusinessProfileId,
  type ResolvedBusinessProfile,
} from "./business-profiles";
import { SECTOR_OPS_TABLE_MAP } from "./sqlite-schema";
import type { Item } from "./demo-data";
import type { ItemExtendedMeta } from "./items-pos-store";
import { round2 } from "./format";

export type CustomFieldInputType = "text" | "select" | "number" | "date";

export interface SectionCustomField {
  key: string;
  label: string;
  placeholder?: string;
  type: CustomFieldInputType;
  options?: string[];
  dir?: "ltr" | "rtl";
}

export type ItemsExtraColumnKey = "expiry" | "batch" | "shelf" | "wholesale" | "spec1" | "spec2";

export interface ItemsExtraColumn {
  key: ItemsExtraColumnKey;
  label: string;
}

export interface ItemsOptionalSectionFlags {
  identity: boolean;
  prices: boolean;
  opening: boolean;
  shelf: boolean;
  units: boolean;
  specs: boolean;
}

export interface ItemsScreenConfig {
  pageTitle: string;
  subtitle: string;
  addFormTitle: string;
  tableTitle: string;
  searchPlaceholder: string;
  nameLabel: string;
  namePlaceholder: string;
  codeLabel: string;
  codePlaceholder: string;
  barcodeLabel: string;
  showBarcode: boolean;
  unitLabel: string;
  defaultUnit: string;
  suggestedUnits: string[];
  suggestedCategories: string[];
  costLabel: string;
  priceLabel: string;
  wholesaleLabel: string;
  minPriceLabel: string;
  shelfLabel: string;
  shelfPlaceholder: string;
  batchLabel: string;
  expiryLabel: string;
  labelsButtonText: string;
  showLabelsButton: boolean;
  allowNonStock: boolean;
  defaultOpenSections: ItemsOptionalSectionFlags;
  customFields: SectionCustomField[];
  extraColumns: ItemsExtraColumn[];
  opsShortcutLabel: string;
}

export interface PosScreenConfig {
  pageTitle: string;
  searchPlaceholder: string;
  checkoutLabel: string;
  partyLabel: string;
  quickStripLabel: string;
  showQuickStrip: boolean;
  modeChips: string[];
  allowZeroStockSale: boolean;
  showOrderTypeToggle: boolean;
  orderTypes: string[];
  showOrderRefInput: boolean;
  orderRefLabel: string;
  orderRefPlaceholder: string;
  allowDecimalQty: boolean;
  qtyStep: string;
  qtyLabel: string;
  showAmountToQtyCalc: boolean;
  showPriceTierSwitch: boolean;
  priceTiers: string[];
  showCartNote: boolean;
  cartNoteLabel: string;
  cartNotePlaceholder: string;
  cardSpecKey?: string;
  cardSpecLabel?: string;
  showExpiryWarning: boolean;
  showAltUnitsHint: boolean;
  showShelfOnCard: boolean;
  receiptBadge: string;
  opsShortcutLabel: string;
  posNoteBanner?: string;
}

export interface SectionUiConfig {
  activityId: BusinessProfileId;
  sectorId: string;
  sectorName: string;
  activityName: string;
  tagline: string;
  opsTable: string;
  opsRoute: string;
  badgeText: string;
  gradient: string;
  edgeColor: string;
  items: ItemsScreenConfig;
  pos: PosScreenConfig;
}

interface SectionTailorSpec {
  // Items overrides
  nameLabel?: string;
  namePlaceholder?: string;
  codeLabel?: string;
  codePlaceholder?: string;
  barcodeLabel?: string;
  showBarcode?: boolean;
  unitLabel?: string;
  suggestedCategories: string[];
  costLabel?: string;
  priceLabel?: string;
  wholesaleLabel?: string;
  minPriceLabel?: string;
  shelfLabel?: string;
  shelfPlaceholder?: string;
  batchLabel?: string;
  expiryLabel?: string;
  labelsButtonText?: string;
  allowNonStock?: boolean;
  open?: Partial<ItemsOptionalSectionFlags>;
  customFields: SectionCustomField[];
  extraColumns?: ItemsExtraColumn[];
  opsShortcutLabel?: string;
  // POS overrides
  posSearchPlaceholder?: string;
  checkoutLabel?: string;
  partyLabel?: string;
  quickStripLabel?: string;
  showQuickStrip?: boolean;
  modeChips: string[];
  allowZeroStockSale?: boolean;
  orderTypes?: string[];
  orderRefLabel?: string;
  orderRefPlaceholder?: string;
  allowDecimalQty?: boolean;
  qtyStep?: string;
  qtyLabel?: string;
  showAmountToQtyCalc?: boolean;
  priceTiers?: string[];
  cartNoteLabel?: string;
  cartNotePlaceholder?: string;
  cardSpecKey?: string;
  cardSpecLabel?: string;
  showExpiryWarning?: boolean;
  showAltUnitsHint?: boolean;
  showShelfOnCard?: boolean;
  receiptBadge?: string;
  posNoteBanner?: string;
}

const f = (
  key: string,
  label: string,
  type: CustomFieldInputType = "text",
  extra?: Partial<Omit<SectionCustomField, "key" | "label" | "type">>,
): SectionCustomField => ({ key, label, type, ...extra });

/**
 * Explicit tailoring spec for ALL 52 business activities across ALL 11 sectors.
 * Zero generic omissions — every single section gets real fields, units, categories,
 * table columns, order types, reference inputs, and POS behavior.
 */
const SECTION_TAILOR_SPECS: Record<string, SectionTailorSpec> = {
  // ==================== 1. قطاع التجزئة والتموين والغذائيات (7) ====================
  grocery: {
    suggestedCategories: [
      "مواد غذائية",
      "مشروبات وألبان",
      "مخبوزات",
      "معلبات",
      "زيوت وسمن وبهارات",
      "حلويات وتسالي",
      "مجمدات",
      "منظفات",
      "عناية شخصية",
      "خضار وفواكه",
      "مستلزمات يومية",
    ],
    nameLabel: "اسم المنتج / السلعة",
    namePlaceholder: "مثال: سكر الأسرة 5 كجم",
    shelfPlaceholder: "مثال: ممر 2 - رف B",
    open: { prices: true, units: true, shelf: true },
    customFields: [
      f("origin", "الشركة / الماركة", "text", { placeholder: "مثال: المراعي / الأسرة" }),
      f("pack_info", "تفاصيل العبوة", "text", { placeholder: "مثال: 24 حبة / كرتون" }),
    ],
    extraColumns: [{ key: "expiry", label: "الصلاحية" }, { key: "wholesale", label: "جملة" }],
    posSearchPlaceholder: "امسح الباركود أو باركود الميزان أو ابحث بالاسم…",
    checkoutLabel: "إتمام البيع السريع",
    modeChips: ["باركود سريع", "باركود ميزان", "تعدد وحدات", "بيع آجل", "صلاحية", "تحديث أسعار"],
    orderTypes: ["نقدي سريع", "توصيل للمنزل", "دفتر آجل"],
    priceTiers: ["تجزئة", "جملة"],
    allowDecimalQty: true,
    qtyStep: "0.25",
    showAmountToQtyCalc: true,
    showQuickStrip: true,
    showExpiryWarning: true,
    showAltUnitsHint: true,
    showShelfOnCard: true,
    receiptBadge: "إيصال تموينات",
  },
  supermarket: {
    suggestedCategories: ["بقالة جافة", "ألبان وأجبان", "مجمدات", "مخبوزات", "عناية شخصية", "عروض وتصفيات"],
    nameLabel: "اسم السلعة",
    namePlaceholder: "مثال: حليب نيدو 900 جم",
    shelfPlaceholder: "مثال: جناح 4 - رف 1",
    open: { prices: true, units: true, shelf: true },
    customFields: [
      f("brand", "العلامة التجارية", "text", { placeholder: "مثال: نستله" }),
      f("plu", "رقم PLU للميزان", "text", { placeholder: "00125", dir: "ltr" }),
      f("promo", "عرض نشط", "select", { options: ["لا يوجد", "اشترِ 2 + 1", "خصم موسمي", "سعر تصفية"] }),
    ],
    extraColumns: [{ key: "expiry", label: "الصلاحية" }, { key: "spec1", label: "الماركة" }],
    posSearchPlaceholder: "امسح باركود السلعة أو باركود الميزان…",
    checkoutLabel: "إتمام الفاتورة",
    modeChips: ["باركود ميزان", "عروض وولاء", "تعدد وحدات", "ورديات متعددة"],
    orderTypes: ["كاشير صالة", "توصيل سريع", "فاتورة جملة"],
    priceTiers: ["تجزئة", "جملة"],
    showQuickStrip: true,
    showAmountToQtyCalc: true,
    showExpiryWarning: true,
    showAltUnitsHint: true,
    showShelfOnCard: true,
    cardSpecKey: "promo",
    receiptBadge: "إيصال سوبرماركت",
  },
  produce: {
    suggestedCategories: ["خضار طازجة", "فواكه موسمية", "ورقيات", "تمور", "مستورد", "سلال جاهزة"],
    nameLabel: "اسم الصنف الطازج",
    namePlaceholder: "مثال: طماطم بلدي / موز",
    showBarcode: false,
    barcodeLabel: "كود سريع (اختياري)",
    shelfLabel: "القسم / الصندوق",
    shelfPlaceholder: "مثال: فرشة الخضار 1",
    open: { shelf: true, specs: true },
    customFields: [
      f("grade", "الدرجة / الجودة", "select", { options: ["ممتاز", "درجة أولى", "درجة ثانية", "تصفية"] }),
      f("source_farm", "المصدر / المزرعة", "text", { placeholder: "مثال: مزارع قاع جهران" }),
    ],
    extraColumns: [{ key: "spec1", label: "الجودة" }, { key: "spec2", label: "المصدر" }],
    posSearchPlaceholder: "ابحث باسم الخضار أو الفاكهة…",
    checkoutLabel: "إتمام بيع الوزن",
    partyLabel: "الزبون / المطعم",
    quickStripLabel: "الأكثر مبيعاً اليوم",
    modeChips: ["بيع بالمبلغ/الوزن", "تحديث أسعار صباحي", "تالف يومي"],
    orderTypes: ["تجزئة بالوزن", "بيع بالسلة", "توريد مطعم"],
    allowDecimalQty: true,
    qtyStep: "0.25",
    qtyLabel: "الوزن",
    showAmountToQtyCalc: true,
    showQuickStrip: true,
    showExpiryWarning: true,
    cardSpecKey: "grade",
    receiptBadge: "فاتورة خضار وفواكه",
  },
  butchery: {
    suggestedCategories: ["لحوم بلدي", "لحوم مستوردة", "دواجن طازجة", "أسماك ومأكولات بحرية", "مفروم ومجهز", "ذبائح"],
    nameLabel: "نوع اللحم / الدجاج / السمك",
    namePlaceholder: "مثال: لحم غنمي بلدي بالعظم",
    labelsButtonText: "طباعة ملصقات الميزان",
    open: { shelf: true, specs: true },
    customFields: [
      f("cut_type", "نوع التقطيع", "select", { options: ["صافي بدون عظم", "بالعظم", "مفروم", "مقطع شوي", "ذبيحة كاملة", "فيليه"] }),
      f("plu", "رقم PLU للميزان", "text", { placeholder: "00042", dir: "ltr" }),
      f("slaughter_date", "تاريخ الذبح / التوريد", "date"),
    ],
    extraColumns: [{ key: "spec1", label: "التقطيع" }, { key: "expiry", label: "الصلاحية" }],
    posSearchPlaceholder: "امسح باركود الميزان أو ابحث بالنوع…",
    checkoutLabel: "إتمام بيع الملحمة",
    modeChips: ["باركود ميزان", "بيع بالمبلغ", "تفكيك ذبيحة", "تالف"],
    orderTypes: ["فوري", "طلب تقطيع", "ذبيحة محجوزة"],
    orderRefLabel: "تعليمات التقطيع / العميل",
    orderRefPlaceholder: "مثال: مفروم ناعم / كيسين",
    allowDecimalQty: true,
    qtyStep: "0.1",
    qtyLabel: "الوزن (كجم)",
    showAmountToQtyCalc: true,
    showQuickStrip: true,
    showExpiryWarning: true,
    cardSpecKey: "cut_type",
    cartNoteLabel: "ملاحظات التقطيع والتجهيز",
    cartNotePlaceholder: "مثال: تقطيع صغير مع إزالة الدهون",
    receiptBadge: "إيصال ملحمة وميزان",
  },
  bakery: {
    suggestedCategories: ["خبز يومي", "معجنات وفطائر", "حلويات شرقية", "كيك وتورتات", "مواد خام", "طلبات خاصة"],
    nameLabel: "اسم المخبوز / الخام",
    namePlaceholder: "مثال: روتي بلدي / تورتة شوكولاتة",
    open: { specs: true, units: true },
    customFields: [
      f("product_kind", "النوع", "select", { options: ["منتج جاهز", "كيك / حجز", "مادة خام"] }),
      f("shelf_life", "صلاحية العرض", "text", { placeholder: "مثال: 24 ساعة / 3 أيام" }),
    ],
    extraColumns: [{ key: "spec1", label: "النوع" }, { key: "expiry", label: "الصلاحية" }],
    posSearchPlaceholder: "ابحث بالمخبوز أو الحلوى أو الباركود…",
    checkoutLabel: "إتمام بيع المخبز",
    partyLabel: "العميل / المندوب",
    modeChips: ["إنتاج يومي", "تسوية مناديب", "حجوزات كيك", "مرتجع بايت"],
    orderTypes: ["فوري بالفرن", "حجز كيك", "تحميل مندوب"],
    orderRefLabel: "موعد التسليم / اسم المندوب",
    orderRefPlaceholder: "مثال: تسليم 6 مساءً / محمد",
    showQuickStrip: true,
    showExpiryWarning: true,
    cartNoteLabel: "كتابة على الكيك / ملاحظات",
    cartNotePlaceholder: "مثال: مبروك التخرج - بدون مكسرات",
    cardSpecKey: "product_kind",
    receiptBadge: "إيصال مخبز وحلويات",
  },
  spices_honey: {
    suggestedCategories: ["عسل سدر بلدي", "عسل متنوع", "بهارات وتوابل", "أعشاب وخلطات", "مكسرات", "عبوات هدايا"],
    nameLabel: "اسم العسل / البهار / الخلطة",
    namePlaceholder: "مثال: عسل سدر دوعني درجة أولى",
    open: { specs: true, units: true },
    customFields: [
      f("origin", "المصدر / الموسم", "text", { placeholder: "مثال: دوعن / خريف 2026" }),
      f("quality_grade", "درجة الفحص / النقاوة", "select", { options: ["مفحوص مخبرياً", "سدر ممتاز", "درجة أولى", "خلطة خاصة"] }),
      f("plu", "رقم الميزان PLU", "text", { placeholder: "00310", dir: "ltr" }),
    ],
    extraColumns: [{ key: "spec1", label: "المصدر" }, { key: "spec2", label: "الجودة" }],
    posSearchPlaceholder: "امسح باركود الميزان أو ابحث بالعسل/البهار…",
    checkoutLabel: "إتمام البيع",
    modeChips: ["بيع بالجرام/الكيلو", "مبلغ ← وزن", "خلطات خاصة", "صلاحية"],
    orderTypes: ["بيع بالوزن", "عبوة هدية", "خلطة مخصصة"],
    allowDecimalQty: true,
    qtyStep: "0.05",
    qtyLabel: "الكمية / الوزن",
    showAmountToQtyCalc: true,
    showQuickStrip: true,
    showExpiryWarning: true,
    cardSpecKey: "quality_grade",
    cartNoteLabel: "تفاصيل الخلطة / التغليف",
    cartNotePlaceholder: "مثال: عبوة زجاجية نصف كيلو",
    receiptBadge: "إيصال عسل وعطارة",
  },
  qat_trade: {
    suggestedCategories: ["شامي", "بلدي", "صوطي", "أرحبي", "همداني", "حراز", "علاقيات جاهزة"],
    nameLabel: "النوع / الصنف",
    namePlaceholder: "مثال: شامي درجة أولى",
    showBarcode: false,
    barcodeLabel: "كود سريع (اختياري)",
    shelfLabel: "الفرشة / الطاولة",
    shelfPlaceholder: "مثال: فرشة 1",
    open: { specs: true },
    customFields: [
      f("farm_region", "المنطقة / المزرعة", "text", { placeholder: "مثال: همدان / حراز" }),
      f("tier", "الفرزة / الجودة", "select", { options: ["رؤوس / ممتاز", "وسط", "عادي", "رعوي"] }),
    ],
    extraColumns: [{ key: "spec1", label: "المنطقة" }, { key: "spec2", label: "الفرزة" }],
    posSearchPlaceholder: "ابحث بالنوع أو المنطقة…",
    checkoutLabel: "تسجيل البيعة",
    partyLabel: "المقوّت / الزبون",
    quickStripLabel: "الأنواع المتوفرة اليوم",
    modeChips: ["دورة سوق يومية", "بيع بالمبلغ", "حسابات آجلة", "عمولات"],
    orderTypes: ["نقدي", "آجل سريع", "تصفية جملة"],
    orderRefLabel: "اسم المزارع / رقم الشحنة",
    orderRefPlaceholder: "مثال: مزارع همدان - شحنة 3",
    showAmountToQtyCalc: true,
    showQuickStrip: true,
    cardSpecKey: "tier",
    receiptBadge: "سند بيعة يومية",
  },

  // ==================== 2. القطاع الصحي والطبي (5) ====================
  pharmacy: {
    suggestedCategories: [
      "مضادات حيوية",
      "مسكنات وخافضات",
      "أمراض مزمنة",
      "فيتامينات ومكملات",
      "أدوية أطفال",
      "قطرات وبخاخات",
      "مراهم وكريمات",
      "محاليل ووريديات",
      "أدوية ثلاجة / لقاحات",
      "أدوية مراقبة",
      "حليب ومستلزمات أطفال",
      "مستحضرات تجميل",
      "مستلزمات طبية",
    ],
    nameLabel: "اسم الدواء / المستحضر",
    namePlaceholder: "مثال: أموكسيسيلين 500 مجم",
    codeLabel: "كود الدواء",
    shelfLabel: "رقم الرف / الدرج",
    shelfPlaceholder: "مثال: رف C-04 / ثلاجة",
    batchLabel: "رقم التشغيلة (Batch)",
    expiryLabel: "تاريخ الانتهاء (FEFO)",
    labelsButtonText: "طباعة ملصقات الدواء",
    open: { prices: true, shelf: true, units: true, specs: true },
    priceTiers: ["تجزئة", "جملة", "موزع"],
    customFields: [
      f("active_ingredient", "المادة الفعالة (العلمي)", "text", { placeholder: "مثال: Amoxicillin 500mg" }),
      f("manufacturer", "الشركة المصنعة", "text", { placeholder: "مثال: جلفار / الحكمة" }),
      f("rx_class", "تصنيف الصرف", "select", { options: ["لا يحتاج وصفة (OTC)", "بوصفة طبية", "مراقب / خاص", "ثلاجة / تبريد"] }),
      f("strength", "التركيز / الشكل", "text", { placeholder: "مثال: أقراص 500mg" }),
    ],
    extraColumns: [{ key: "expiry", label: "الانتهاء FEFO" }, { key: "spec1", label: "المادة الفعالة" }],
    posSearchPlaceholder: "امسح الباركود أو ابحث بالاسم التجاري أو العلمي…",
    checkoutLabel: "إتمام الصرف والبيع",
    partyLabel: "المريض / شركة التأمين",
    modeChips: ["FEFO للأقرب انتهاءً", "البدائل العلمية", "تأمين طبي", "شريط / حبة", "جملة وبونص"],
    orderTypes: ["صرف نقدي", "وصفة تأمين", "آجل مريض", "توريد صيدلية / جملة"],
    orderRefLabel: "رقم الوصفة / موافقة التأمين",
    orderRefPlaceholder: "مثال: RX-1042 / بوليصة",
    showExpiryWarning: true,
    showAltUnitsHint: true,
    showShelfOnCard: true,
    cardSpecKey: "active_ingredient",
    cartNoteLabel: "الجرعة / إرشادات الصيدلي",
    cartNotePlaceholder: "مثال: قرص كل 8 ساعات بعد الأكل",
    receiptBadge: "فاتورة صرف صيدلية",
  },
  clinic: {
    suggestedCategories: ["كشفيات عامة", "استشارات تخصصية", "إجراءات وعلاجات", "جلسات متابعة", "باقات فحص", "تقارير طبية"],
    nameLabel: "اسم الكشفية / الخدمة الطبية",
    namePlaceholder: "مثال: كشفية باطنية عامة",
    showBarcode: false,
    barcodeLabel: "كود الخدمة",
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("specialty", "التخصص", "select", { options: ["عام", "باطنية", "أطفال", "أسنان", "نساء وولادة", "عظام", "جلدية", "عيون"] }),
      f("duration_min", "مدة الجلسة (دقيقة)", "number", { placeholder: "20" }),
      f("doctor_share", "نسبة الطبيب %", "number", { placeholder: "40" }),
    ],
    extraColumns: [{ key: "spec1", label: "التخصص" }, { key: "spec2", label: "نسبة الطبيب" }],
    posSearchPlaceholder: "ابحث بالكشفية أو التخصص أو الإجراء…",
    checkoutLabel: "تحصيل وإصدار سند كشفية",
    partyLabel: "المريض / المراجع",
    quickStripLabel: "الكشفيات الأكثر طلباً",
    modeChips: ["خدمات غير مخزنية", "ملفات مرضى", "نسب أطباء", "أقساط علاج"],
    allowZeroStockSale: true,
    orderTypes: ["كشفية جديدة", "مراجعة", "إجراء / جلسة"],
    orderRefLabel: "اسم الطبيب / رقم الدور",
    orderRefPlaceholder: "مثال: د. سامي — دور #12",
    showQuickStrip: true,
    cardSpecKey: "specialty",
    cartNoteLabel: "ملاحظات الاستقبال / التحويل",
    cartNotePlaceholder: "مثال: يضاف تحويل للمختبر",
    receiptBadge: "سند كشفية عيادة",
  },
  medical_lab: {
    suggestedCategories: ["دم وأمراض", "كيمياء حيوية", "هرمونات", "ميكروبيولوجي", "باقات شاملة", "محاليل ومستهلكات"],
    nameLabel: "اسم الفحص / الباقة",
    namePlaceholder: "مثال: صورة دم كاملة CBC",
    open: { specs: true },
    customFields: [
      f("sample_type", "نوع العينة", "select", { options: ["دم وريدي", "مصل (Serum)", "بول", "براز", "مسحة", "باقة متعددة"] }),
      f("ref_range", "القيمة المرجعية", "text", { placeholder: "12–16 g/dL", dir: "ltr" }),
      f("turnaround", "مدة ظهور النتيجة", "text", { placeholder: "مثال: ساعتان / نفس اليوم" }),
    ],
    extraColumns: [{ key: "spec1", label: "العينة" }, { key: "spec2", label: "المدة" }],
    posSearchPlaceholder: "ابحث باسم التحليل أو الباقة أو الرمز…",
    checkoutLabel: "تسجيل وتحصيل التحاليل",
    partyLabel: "المريض / الطبيب المحوّل",
    modeChips: ["باقات تحاليل", "قيم مرجعية", "تتبع العينات", "استهلاك محاليل"],
    allowZeroStockSale: true,
    orderTypes: ["فحص فردي", "باقة فحوصات", "تحويل شركة"],
    orderRefLabel: "رقم العينة / الطبيب المحوّل",
    orderRefPlaceholder: "مثال: LAB-208 / د. خالد",
    showQuickStrip: true,
    cardSpecKey: "sample_type",
    receiptBadge: "إيصال مختبر طبي",
  },
  optics: {
    suggestedCategories: ["إطارات طبية", "نظارات شمسية", "عدسات طبية", "عدسات لاصقة", "محاليل وإكسسوارات", "تفصيل نظارات"],
    nameLabel: "اسم الإطار / العدسة / النظارة",
    namePlaceholder: "مثال: عدسة مضادة للانعكاس 1.61",
    labelsButtonText: "طباعة ملصقات النظارات",
    open: { shelf: true, specs: true },
    customFields: [
      f("item_group", "النوع", "select", { options: ["إطار", "عدسة طبية", "نظارة شمسية", "عدسات لاصقة", "إكسسوار"] }),
      f("brand_color", "الماركة / اللون", "text", { placeholder: "مثال: رايبان - أسود" }),
      f("lens_index", "معامل / نوع العدسة", "text", { placeholder: "مثال: 1.61 بلوكت" }),
    ],
    extraColumns: [{ key: "spec1", label: "النوع" }, { key: "spec2", label: "الماركة/اللون" }],
    posSearchPlaceholder: "ابحث بالإطار أو العدسة أو الباركود…",
    checkoutLabel: "إتمام بيع / أمر تفصيل",
    partyLabel: "العميل / المريض",
    modeChips: ["وصفة OD/OS", "أمر ورشة", "عربون", "متابعة التسليم"],
    orderTypes: ["بيع فوري", "تفصيل نظارة", "عربون وتحت التجهيز"],
    orderRefLabel: "مقاس النظر / رقم أمر الورشة",
    orderRefPlaceholder: "مثال: OD -1.50 / OS -1.25",
    cartNoteLabel: "تفاصيل الوصفة OD/OS و PD",
    cartNotePlaceholder: "مثال: SPH / CYL / AXIS / PD 63",
    cardSpecKey: "brand_color",
    showShelfOnCard: true,
    receiptBadge: "فاتورة نظارات وبصريات",
  },
  medical_vet_supplies: {
    suggestedCategories: ["أجهزة طبية", "لقاحات ومبردات", "مستهلكات طبية", "أدوية بيطرية", "معقمات", "مستلزمات مستشفيات"],
    nameLabel: "اسم الجهاز / المستلزم",
    namePlaceholder: "مثال: جهاز قياس سكر / لقاح مبرد",
    shelfLabel: "موقع التخزين / الثلاجة",
    shelfPlaceholder: "مثال: ثلاجة 2 (2-8°C)",
    open: { shelf: true, specs: true, units: true },
    customFields: [
      f("serial_req", "سيريال / ضمان", "select", { options: ["يتطلب سيريال", "دفعة وتشغيلة فقط", "بدون تتبع"] }),
      f("cold_chain", "شروط الحفظ", "select", { options: ["عادي (غرفة)", "تبريد 2-8°C", "تجميد", "حساس للرطوبة"] }),
      f("warranty_months", "مدة الضمان (شهر)", "number", { placeholder: "12" }),
    ],
    extraColumns: [{ key: "expiry", label: "الصلاحية" }, { key: "spec2", label: "الحفظ" }],
    posSearchPlaceholder: "ابحث بالباركود أو السيريال أو اسم المستلزم…",
    checkoutLabel: "إتمام التوريد / البيع",
    partyLabel: "العيادة / المستشفى / المربي",
    modeChips: ["سلسلة التبريد", "سيريال وضمان", "تشغيلة وصلاحية"],
    orderTypes: ["بيع مباشر", "توريد مستشفى", "عقد صيانة"],
    orderRefLabel: "رقم السيريال / أمر الشراء",
    orderRefPlaceholder: "مثال: SN-98451 / PO-44",
    priceTiers: ["تجزئة", "جملة"],
    showExpiryWarning: true,
    showAltUnitsHint: true,
    cardSpecKey: "cold_chain",
    receiptBadge: "فاتورة مستلزمات طبية",
  },

  // ==================== 3. قطاع المطاعم والضيافة (4) ====================
  restaurant: {
    suggestedCategories: ["وجبات رئيسية", "مشويات", "ساندوتشات", "مقبلات", "مشروبات", "حلويات", "إضافات"],
    nameLabel: "اسم الوجبة / الصنف",
    namePlaceholder: "مثال: مندي لحم نفر",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("kitchen_section", "قسم المطبخ (KDS)", "select", { options: ["المطبخ الرئيسي", "المشويات", "المعجنات", "العصائر", "الحلويات"] }),
      f("prep_min", "مدة التحضير (دقيقة)", "number", { placeholder: "15" }),
      f("addons", "إضافات متاحة", "text", { placeholder: "مثال: رز زيادة، سلطة، شطة" }),
    ],
    extraColumns: [{ key: "spec1", label: "قسم المطبخ" }, { key: "spec2", label: "التحضير" }],
    posSearchPlaceholder: "ابحث بالوجبة أو القسم…",
    checkoutLabel: "إرسال للمطبخ وإتمام الفاتورة",
    partyLabel: "العميل / التوصيل",
    quickStripLabel: "الأطباق الأكثر طلباً",
    modeChips: ["طاولات وصالة", "شاشة المطبخ KDS", "سفري وتوصيل", "وصفات BOM"],
    allowZeroStockSale: true,
    orderTypes: ["صالة / طاولة", "سفري", "توصيل"],
    orderRefLabel: "رقم الطاولة / هاتف التوصيل",
    orderRefPlaceholder: "مثال: طاولة 5 أو 777...",
    showQuickStrip: true,
    cardSpecKey: "kitchen_section",
    cartNoteLabel: "ملاحظات المطبخ والإضافات",
    cartNotePlaceholder: "مثال: بدون بصل — حار وسط",
    receiptBadge: "طلب مطعم / KDS",
  },
  cafe: {
    suggestedCategories: ["قهوة ساخنة", "مشروبات باردة", "عصائر طازجة", "سموذي", "حلويات وكيك", "إضافات ونكهات"],
    nameLabel: "اسم المشروب / الصنف",
    namePlaceholder: "مثال: سبانش لاتيه",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("sizes", "الأحجام المتوفرة", "text", { placeholder: "مثال: صغير / وسط / كبير" }),
      f("bar_section", "قسم البار", "select", { options: ["إسبريسو وقهوة", "بارد وعصائر", "حلويات", "مخبوزات"] }),
      f("default_milk", "نوع الحليب / الإضافة", "text", { placeholder: "مثال: كامل، شوفان، لوز" }),
    ],
    extraColumns: [{ key: "spec1", label: "القسم" }, { key: "spec2", label: "الأحجام" }],
    posSearchPlaceholder: "ابحث بالمشروب أو العصير…",
    checkoutLabel: "إصدار الطلب والتحصيل",
    quickStripLabel: "مشروبات سريعة",
    modeChips: ["أحجام وإضافات", "عروض كومبو", "بطاقة ولاء", "تالف فواكه"],
    allowZeroStockSale: true,
    orderTypes: ["محلي / طاولة", "سفري (Takeaway)", "توصيل"],
    orderRefLabel: "اسم الزبون / رقم الطاولة",
    orderRefPlaceholder: "مثال: علي / كوب #14",
    showQuickStrip: true,
    cardSpecKey: "sizes",
    cartNoteLabel: "تخصيص الحجم والسكر والحليب",
    cartNotePlaceholder: "مثال: كبير، سكر خفيف، حليب شوفان",
    receiptBadge: "إيصال كافيه",
  },
  hotel: {
    suggestedCategories: ["غرف مفردة", "غرف مزدوجة", "أجنحة عائلية", "شقق مفروشة", "خدمات غرف", "تأمين مسترد"],
    nameLabel: "نوع الغرفة / الخدمة الفندقية",
    namePlaceholder: "مثال: جناح عائلي غرفتين",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("room_type", "الفئة / السعة", "select", { options: ["مفردة", "مزدوجة", "ثلاثية", "جناح", "شقة مفروشة", "خدمة إضافية"] }),
      f("floor", "الدور / المبنى", "text", { placeholder: "مثال: الدور الثالث" }),
      f("deposit_default", "التأمين المسترد الافتراضي", "number", { placeholder: "10000" }),
    ],
    extraColumns: [{ key: "spec1", label: "الفئة" }, { key: "spec2", label: "الدور" }],
    posSearchPlaceholder: "ابحث برقم الغرفة أو نوع الجناح…",
    checkoutLabel: "تسجيل وتحصيل الفوليو",
    partyLabel: "النزيل",
    modeChips: ["خريطة الغرف", "فوليو مفتوح", "تأمين مسترد", "نسبة الإشغال"],
    allowZeroStockSale: true,
    orderTypes: ["إقامة يومية", "إقامة أسبوعية", "إقامة شهرية", "خدمة غرفة"],
    orderRefLabel: "رقم الغرفة / عدد الليالي",
    orderRefPlaceholder: "مثال: غرفة 302 — ليلتان",
    allowDecimalQty: true,
    qtyStep: "1",
    qtyLabel: "عدد الليالي",
    cartNoteLabel: "بيانات النزيل / وقت الخروج",
    cartNotePlaceholder: "مثال: دخول 2 ظهراً — تأمين مسترد",
    cardSpecKey: "room_type",
    receiptBadge: "فوليو نزيل / فندق",
  },
  event_hall: {
    suggestedCategories: ["قاعات رئيسية", "باقات حفلات", "ضيافة وبوفيه", "كوشة وتنسيق", "إضاءة وصوتيات", "خدمات إضافية"],
    nameLabel: "اسم القاعة / الباقة / الخدمة",
    namePlaceholder: "مثال: باقة زفاف ماسية",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("capacity", "سعة القاعة (شخص)", "number", { placeholder: "400" }),
      f("period", "الفترة المتاحة", "select", { options: ["صباحي", "مسائي", "يوم كامل", "حسب الطلب"] }),
    ],
    extraColumns: [{ key: "spec1", label: "السعة" }, { key: "spec2", label: "الفترة" }],
    posSearchPlaceholder: "ابحث بالباقة أو القاعة أو الخدمة…",
    checkoutLabel: "تحصيل عربون / دفعة عقد",
    partyLabel: "صاحب الحفل / العريس",
    modeChips: ["عقود القاعات", "منع الحجز المزدوج", "عربون وأقساط"],
    allowZeroStockSale: true,
    orderTypes: ["عربون حجز", "دفعة قسط", "تصفية نهائية"],
    orderRefLabel: "تاريخ الحفل / الفترة",
    orderRefPlaceholder: "مثال: 2026-12-30 — مسائي",
    cartNoteLabel: "بنود العقد والإضافات",
    cartNotePlaceholder: "مثال: يشمل بوفيه لـ 300 ضيف",
    cardSpecKey: "period",
    receiptBadge: "سند عقد قاعة",
    posNoteBanner: "هذا القسم يعمل غالباً بعقود القاعات والأقساط؛ يمكنك تحصيل العربون والدفعات من هنا أو فتح «عمليات المطاعم والضيافة» للعقود الكاملة.",
  },

  // ==================== 4. قطاع المحطات والطاقة والمياه (5) ====================
  water_station: {
    suggestedCategories: ["سقاية ومضخات", "شرب وصهاريج", "اشتراكات عدادات", "ديزل وزيوت", "قطع غيار مضخات"],
    nameLabel: "نوع الخدمة / الوحدة المائية",
    namePlaceholder: "مثال: ساعة ضخ / متر مكعب",
    showBarcode: false,
    open: { specs: true },
    customFields: [
      f("source_mode", "مصدر التشغيل", "select", { options: ["ديزل", "طاقة شمسية", "هجين", "شبكة مياه"] }),
      f("cloud_discount", "قابل لخصم الغيوم؟", "select", { options: ["نعم", "لا"] }),
    ],
    extraColumns: [{ key: "spec1", label: "المصدر" }, { key: "spec2", label: "خصم الغيوم" }],
    posSearchPlaceholder: "ابحث بساعة الضخ أو المتر المكعب أو الصهريج…",
    checkoutLabel: "تسجيل وتحصيل المياه",
    partyLabel: "المزارع / المشترك",
    modeChips: ["جلسات الضخ", "خصم الغيوم", "عدادات الشرب", "حسابات الشركاء"],
    allowZeroStockSale: true,
    orderTypes: ["ضخ زراعي", "مياه شرب / عداد", "صهريج / وايت"],
    orderRefLabel: "رقم البئر / العداد / المشترك",
    orderRefPlaceholder: "مثال: بئر 1 — قراءة 450",
    allowDecimalQty: true,
    qtyStep: "0.25",
    qtyLabel: "الساعات / م³",
    showAmountToQtyCalc: true,
    cardSpecKey: "source_mode",
    receiptBadge: "إيصال مياه وسقاية",
  },
  power_station: {
    suggestedCategories: ["فواتير اشتراك", "كروت شحن", "ديزل ووقود", "رسوم تركيب", "صيانة وقطع"],
    nameLabel: "نوع التعرفة / الخدمة الكهربائية",
    namePlaceholder: "مثال: كيلوواط سكني / كرت شحن",
    open: { specs: true },
    customFields: [
      f("tariff_type", "نوع التعرفة / الخط", "select", { options: ["سكني", "تجاري", "خط خاص", "كرت مسبق الدفع"] }),
      f("line_name", "اسم الخط / المغذي", "text", { placeholder: "مثال: خط الشرقية" }),
    ],
    extraColumns: [{ key: "spec1", label: "التعرفة" }, { key: "spec2", label: "الخط" }],
    posSearchPlaceholder: "ابحث بالتعرفة أو فئة الكرت أو الخدمة…",
    checkoutLabel: "تحصيل الكهرباء / الكرت",
    partyLabel: "المشترك",
    modeChips: ["قراءات العدادات", "فاقد الكهرباء", "كروت شحن", "خطوط"],
    allowZeroStockSale: true,
    orderTypes: ["سداد عداد", "كرت شحن", "رسوم تركيب"],
    orderRefLabel: "رقم العداد / الخط",
    orderRefPlaceholder: "مثال: M-1042 / خط 2",
    allowDecimalQty: true,
    qtyStep: "1",
    qtyLabel: "الكيلوواط / العدد",
    cardSpecKey: "tariff_type",
    receiptBadge: "إيصال محطة كهرباء",
    posNoteBanner: "لإدخال قراءات العدادات وحساب نسبة الفاقد الكهربائي بدقة، استخدم شاشة «عمليات المحطات والطاقة».",
  },
  fuel_station: {
    suggestedCategories: ["بترول", "ديزل", "غاز سيارات", "زيوت وشحوم", "فلاتر ومضافات"],
    nameLabel: "نوع الوقود / الزيت",
    namePlaceholder: "مثال: بترول ممتاز",
    open: { specs: true },
    customFields: [
      f("tank_no", "رقم الخزان / الطرمبة", "text", { placeholder: "مثال: خزان 1 - طرمبة 3" }),
      f("fuel_grade", "المواصفة", "select", { options: ["بترول محلي", "بترول مستورد", "ديزل", "زيت محرك"] }),
    ],
    extraColumns: [{ key: "spec1", label: "الخزان/الطرمبة" }, { key: "spec2", label: "المواصفة" }],
    posSearchPlaceholder: "ابحث بالوقود أو الزيت…",
    checkoutLabel: "إتمام التزويد والتحصيل",
    partyLabel: "العميل / جهة البونات",
    quickStripLabel: "أنواع الوقود السريعة",
    modeChips: ["الطرمبات والخزانات", "البيع بالمبلغ", "بونات آجلة", "تبخر"],
    orderTypes: ["نقدي طرمبة", "بون آجل", "دبة / برميل"],
    orderRefLabel: "رقم الطرمبة / رقم البون / اللوحة",
    orderRefPlaceholder: "مثال: طرمبة 2 — بون #884",
    allowDecimalQty: true,
    qtyStep: "0.5",
    qtyLabel: "اللترات",
    showAmountToQtyCalc: true,
    showQuickStrip: true,
    cardSpecKey: "tank_no",
    receiptBadge: "إيصال محطة وقود",
  },
  gas_station: {
    suggestedCategories: ["أسطوانات مملوءة", "استبدال فارغ", "منظمات وصمامات", "ليات غاز", "عهدة أسطوانات"],
    nameLabel: "نوع الأسطوانة / الملحق",
    namePlaceholder: "مثال: تعبئة أسطوانة غاز منزلية",
    open: { specs: true, units: true },
    customFields: [
      f("cyl_size", "الحجم / الوزن", "select", { options: ["منزلي 11-12 كجم", "تجاري كبير", "صغير رحلات", "ملحق / صمام"] }),
      f("custody_mode", "نوع العهدة", "select", { options: ["تبديل بفارغة", "جديد مع دبة", "تعبئة مباشرة", "موزع سيارة"] }),
    ],
    extraColumns: [{ key: "spec1", label: "الحجم" }, { key: "spec2", label: "العهدة" }],
    posSearchPlaceholder: "ابحث بالأسطوانة أو المنظم أو اللي…",
    checkoutLabel: "إتمام تسليم الغاز",
    partyLabel: "الزبون / الموزع",
    quickStripLabel: "أكثر الطلبات",
    modeChips: ["عهدة ممتلئ/فارغ", "توزيع سيارات", "بيع بالتبديل"],
    orderTypes: ["تبديل بفارغة", "بيع مع دبة", "تحميل موزع"],
    orderRefLabel: "رقم الدبة الفارغة / سيارة التوزيع",
    orderRefPlaceholder: "مثال: سجل فارغ 2 دبة",
    showQuickStrip: true,
    cardSpecKey: "cyl_size",
    receiptBadge: "إيصال وكالة غاز",
  },
  solar_energy: {
    suggestedCategories: ["ألواح شمسية", "بطاريات ليثيوم", "بطاريات جل وأسيد", "إنفرترات", "منظومات مجمعة", "كوابل وتركيب"],
    nameLabel: "اسم المنظومة / اللوح / البطارية",
    namePlaceholder: "مثال: بطارية ليثيوم 5kWh",
    open: { specs: true, shelf: true },
    customFields: [
      f("watt_volt", "القدرة / الجهد", "text", { placeholder: "550W / 48V 100Ah", dir: "ltr" }),
      f("warranty_years", "مدة الضمان", "text", { placeholder: "مثال: 5 سنوات / سنتين" }),
      f("serial_flag", "تتبع بالسيريال", "select", { options: ["نعم - سيريال إلزامي", "لا"] }),
    ],
    extraColumns: [{ key: "spec1", label: "القدرة/الجهد" }, { key: "spec2", label: "الضمان" }],
    posSearchPlaceholder: "ابحث بالسيريال أو القدرة أو اسم الجهاز…",
    checkoutLabel: "إتمام بيع المنظومة / القطعة",
    partyLabel: "العميل / المهندس",
    modeChips: ["سيريال وضمان", "منظومات مجمعة", "استبدال رجيع/سكراب"],
    orderTypes: ["بيع قطعة", "منظومة مجمعة", "استبدال بطارية قديمة"],
    orderRefLabel: "رقم السيريال / قيمة الرجيع",
    orderRefPlaceholder: "مثال: SN-SOL-882 / رجيع 45000",
    cartNoteLabel: "تفاصيل الضمان والتركيب والبطارية الرجيع",
    cartNotePlaceholder: "مثال: تركيب السطح + خصم بطارية قديمة",
    cardSpecKey: "watt_volt",
    receiptBadge: "فاتورة طاقة شمسية",
  },

  // ==================== 5. قطاع البناء والمقاولات والورش (5) ====================
  building_materials: {
    suggestedCategories: [
      "إسمنت",
      "حديد تسليح",
      "رمل ونيس",
      "كري وبحص",
      "بلك وطوب",
      "بردورات وحجر",
      "خشب بليوت ومرابيع",
      "عوازل وبوتومين",
      "شباك وأسلاك رباط",
      "أجور نقل وقلابات",
      "إيجار معدات (شيول/خلاطة)",
    ],
    nameLabel: "اسم المادة / الحمولة",
    namePlaceholder: "مثال: كري 3/4 رد قلاب / إسمنت وطني",
    open: { prices: true, units: true, specs: true },
    customFields: [
      f("load_region", "المنطقة / الكسارة", "text", { placeholder: "مثال: كسارة بني حشيش" }),
      f("unit_vol", "مقياس الحمولة", "select", { options: ["رد / قلاب", "متر مكعب", "طن", "كيس", "بابور / شاحنة", "حبة / بلكة"] }),
      f("origin_factory", "المصنع / المنشأ", "text", { placeholder: "مثال: إسمنت عمران / حديد تركي" }),
    ],
    extraColumns: [{ key: "spec1", label: "المنطقة/الكسارة" }, { key: "spec2", label: "المقياس" }],
    posSearchPlaceholder: "ابحث باسم المادة أو المقاس أو الكسارة أو المصنع…",
    checkoutLabel: "إصدار فاتورة توريد / نقلة",
    partyLabel: "المقاول / العميل",
    modeChips: ["القلابات والنقلات", "تعدد عملات", "تسليم بالدفعات", "وحدات حجمية", "ميزان بسكول"],
    orderTypes: ["فوري بالمخزن", "توصيل قلاب", "تسليم بالدفعات", "استلام من الكسارة"],
    orderRefLabel: "رقم اللوحة / السائق / الموقع",
    orderRefPlaceholder: "مثال: قلاب 2345 — سائق أحمد — حدة",
    allowDecimalQty: true,
    qtyStep: "0.5",
    qtyLabel: "الكمية / الردود",
    priceTiers: ["تجزئة", "جملة", "مقاول"],
    cartNoteLabel: "موقع التفريغ وجدول الدفعات",
    cartNotePlaceholder: "مثال: تسليم 200 كيس الآن والباقي لاحقاً",
    cardSpecKey: "unit_vol",
    receiptBadge: "فاتورة مواد بناء ونقلة",
  },
  plumbing_paint: {
    suggestedCategories: ["دهانات وأساس", "صبغات وتلوين", "مواسير ووصلات", "خلاطات وأدوات صحية", "أسلاك وكهرباء", "مفاتيح وأفياش"],
    nameLabel: "اسم الصنف / الدهان / القطعة",
    namePlaceholder: "مثال: دهان بلاستيك أبيض مطفي جالون",
    open: { shelf: true, specs: true, units: true },
    customFields: [
      f("color_code", "كود اللون / المقاس", "text", { placeholder: "مثال: JOTUN-1453 أو 3/4 بوصة" }),
      f("brand", "الشركة / الماركة", "text", { placeholder: "مثال: جوتن / ناشونال / الفنار" }),
    ],
    extraColumns: [{ key: "spec1", label: "كود اللون/المقاس" }, { key: "spec2", label: "الماركة" }],
    posSearchPlaceholder: "ابحث بكود اللون أو المقاس أو الباركود…",
    checkoutLabel: "إتمام فاتورة البيع",
    partyLabel: "العميل / الفني (سباك/كهربائي/دهان)",
    modeChips: ["تلوين الدهانات", "حسابات الفنيين", "مرتجعات الزائد"],
    orderTypes: ["بيع فوري", "فاتورة مشروع", "خلطة لون"],
    orderRefLabel: "اسم الفني / المشروع",
    orderRefPlaceholder: "مثال: معلم سعيد — عمولة 5%",
    allowDecimalQty: true,
    qtyStep: "0.5",
    priceTiers: ["تجزئة", "فني / مقاول", "جملة"],
    showShelfOnCard: true,
    showAltUnitsHint: true,
    cardSpecKey: "color_code",
    receiptBadge: "فاتورة سباكة وكهرباء ودهانات",
  },
  aluminum_carpentry: {
    suggestedCategories: ["شبابيك وأبواب ألمنيوم", "مطابخ", "أبواب حديد وهناجر", "أعمال خشب ونجارة", "زجاج وقطاعات", "إكسسوارات ومفصلات"],
    nameLabel: "اسم القطاع / العمل التفصيلي",
    namePlaceholder: "مثال: شباك ألمنيوم سحاب دبل جلاس",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("profile_spec", "نوع القطاع / الخشب / السماكة", "text", { placeholder: "مثال: مقطع سرايا 2 مم / سويدي" }),
      f("calc_basis", "أساس التسعير", "select", { options: ["متر مربع", "متر طولي", "بالقطعة", "مقطوعية"] }),
      f("color_finish", "اللون / الدهان", "text", { placeholder: "مثال: أسود مطفي / خشبي" }),
    ],
    extraColumns: [{ key: "spec1", label: "القطاع/السماكة" }, { key: "spec2", label: "التسعير" }],
    posSearchPlaceholder: "ابحث بالقطاع أو نوع الشباك/الباب…",
    checkoutLabel: "إصدار أمر ورشة / عربون",
    partyLabel: "العميل / المقاول",
    modeChips: ["تمتير طول × عرض", "أوامر تشغيل ورشة", "عربون", "ربح الشغلانة"],
    allowZeroStockSale: true,
    orderTypes: ["أمر تفصيل", "عربون", "تسليم نهائي"],
    orderRefLabel: "الأبعاد (طول × عرض) / رقم الأمر",
    orderRefPlaceholder: "مثال: 1.5م × 1.2م × 4 شبابيك",
    allowDecimalQty: true,
    qtyStep: "0.01",
    qtyLabel: "المساحة / م²",
    cartNoteLabel: "مواصفات المقاسات والزجاج",
    cartNotePlaceholder: "مثال: زجاج عاكس عسلي + شبك ناموس",
    cardSpecKey: "calc_basis",
    receiptBadge: "أمر تفصيل ورشة",
    posNoteBanner: "لحساب الطول × العرض × العدد تلقائياً ومتابعة مراحل الورشة، افتح شاشة «عمليات البناء والمقاولات».",
  },
  marble_ceramic_glass: {
    suggestedCategories: ["سيراميك أرضيات", "بورسلان", "رخام وجرانيت", "زجاج ومرايا", "غراء وترويبة", "أجور قص"],
    nameLabel: "اسم السيراميك / الرخام / اللوح",
    namePlaceholder: "مثال: بورسلان هندي 60×60 مطفي",
    open: { specs: true, units: true, shelf: true },
    customFields: [
      f("dimensions", "المقاس (سم)", "text", { placeholder: "مثال: 60×60 أو 120×60" }),
      f("shade_lot", "رقم الطبعة / التون (Shade)", "text", { placeholder: "SH-04", dir: "ltr" }),
      f("sqm_per_carton", "مساحة الكرتون (م²)", "number", { placeholder: "1.44" }),
    ],
    extraColumns: [{ key: "spec1", label: "المقاس" }, { key: "spec2", label: "الطبعة" }],
    posSearchPlaceholder: "ابحث بالمقاس أو رقم الطبعة/التون أو الاسم…",
    checkoutLabel: "إتمام بيع الكراتين / الأمتار",
    partyLabel: "العميل / المبلط",
    modeChips: ["تحويل م² إلى كراتين", "رقم الطبعة/التون", "سند كسر", "أجور قص"],
    orderTypes: ["بيع بالكرتون", "بيع بالمتر المربع", "أمر قص رخام"],
    orderRefLabel: "المساحة المطلوبة / رقم الطبعة",
    orderRefPlaceholder: "مثال: 45 م² — طبعة SH-04",
    allowDecimalQty: true,
    qtyStep: "0.25",
    qtyLabel: "م² / كراتين",
    showAltUnitsHint: true,
    cardSpecKey: "shade_lot",
    cartNoteLabel: "ملاحظات الهالك والقص",
    cartNotePlaceholder: "مثال: إضافة 5% هالك + قص نعلات",
    receiptBadge: "فاتورة رخام وسيراميك",
  },
  contracting: {
    suggestedCategories: ["بنود حفر وأساسات", "خرسانة وحديد", "مباني وتشطيبات", "أعمال كهرباء وسباكة", "مستخلصات", "مواد موقع"],
    nameLabel: "اسم البند / العمل / المادة",
    namePlaceholder: "مثال: صبة خرسانة جاهزة C30",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("boq_code", "رقم البند (BOQ)", "text", { placeholder: "BOQ-204", dir: "ltr" }),
      f("phase", "مرحلة المشروع", "select", { options: ["تأسيس", "عظم", "تشطيب", "كهروميكانيك", "إشراف"] }),
    ],
    extraColumns: [{ key: "spec1", label: "كود BOQ" }, { key: "spec2", label: "المرحلة" }],
    posSearchPlaceholder: "ابحث بكود البند أو الوصف…",
    checkoutLabel: "ترحيل مستخلص / دفعة",
    partyLabel: "المالك / الجهة / المهندس",
    modeChips: ["بنود BOQ", "مستخلصات إنجاز", "عهد مهندسين", "ربحية مشاريع"],
    allowZeroStockSale: true,
    orderTypes: ["مستخلص جاري", "دفعة إنجاز", "ضمان أعمال"],
    orderRefLabel: "اسم المشروع / رقم المستخلص",
    orderRefPlaceholder: "مثال: برج الأمل — مستخلص #3",
    allowDecimalQty: true,
    qtyStep: "0.5",
    cardSpecKey: "boq_code",
    receiptBadge: "سند مشروع / مستخلص",
    posNoteBanner: "المقاولات تعمل غالباً بالمستخلصات وعُهد المهندسين؛ استخدم «عمليات البناء والمقاولات» لإدارة BOQ والربحية التفصيلية.",
  },

  // ==================== 6. قطاع السيارات والنقل (4) ====================
  auto_parts: {
    suggestedCategories: ["فرامل وتعليق", "محرك وفلاتر", "كهرباء وحساسات", "زيوت وشحوم", "بدي وإضاءة", "قطع دراجات", "إكسسوارات"],
    nameLabel: "اسم القطعة",
    namePlaceholder: "مثال: فحمات فرامل أمامي هايلكس",
    codeLabel: "رقم القطعة الأصلي (OEM)",
    codePlaceholder: "04465-0K280",
    shelfLabel: "الممر / الرف / الدرج",
    shelfPlaceholder: "مثال: ممر A - رف 4 - درج 2",
    labelsButtonText: "طباعة ملصقات القطع",
    open: { identity: true, shelf: true, specs: true },
    customFields: [
      f("oem_number", "رقم OEM / البديل", "text", { placeholder: "04465-0K280", dir: "ltr" }),
      f("fitment", "السيارات المتوافقة والموديلات", "text", { placeholder: "مثال: تويوتا هايلكس 2016–2023" }),
      f("origin", "بلد المنشأ / الجودة", "select", { options: ["أصلي وكالة", "ياباني", "كوري", "تايلندي", "صيني / تجاري", "مستعمل تشليح"] }),
      f("alt_part", "رقم القطعة البديلة", "text", { placeholder: "D2248", dir: "ltr" }),
    ],
    extraColumns: [{ key: "spec1", label: "OEM" }, { key: "spec2", label: "التوافق/الموديل" }],
    posSearchPlaceholder: "ابحث برقم القطعة OEM أو اسم السيارة أو الموديل…",
    checkoutLabel: "إتمام بيع القطع",
    partyLabel: "العميل / الورشة / الميكانيكي",
    modeChips: ["بحث OEM", "توافق الموديلات", "محرك البدائل", "موقع الرف"],
    orderTypes: ["بيع مباشر", "طلب ورشة", "بديل تجاري"],
    orderRefLabel: "نوع السيارة / الموديل",
    orderRefPlaceholder: "مثال: لاندكروزر 2020 — 6 سلندر",
    priceTiers: ["تجزئة", "ورش وميكانيك", "جملة"],
    showShelfOnCard: true,
    cardSpecKey: "oem_number",
    cartNoteLabel: "ملاحظات الضمان / البديل",
    cartNotePlaceholder: "مثال: ضمان فحص 3 أيام — قطعة أصلية",
    receiptBadge: "فاتورة قطع غيار",
  },
  auto_workshop: {
    suggestedCategories: ["أجور يد وصيانة", "فحص كمبيوتر", "تغيير زيوت وفلاتر", "كهرباء ومكيف", "بناشر وإطارات", "قطع غيار مستهلكة"],
    nameLabel: "اسم الخدمة / القطعة / الزيت",
    namePlaceholder: "مثال: تغيير زيت + فلتر مكينة",
    open: { specs: true },
    customFields: [
      f("line_kind", "التصنيف", "select", { options: ["أجرة يد / صيانة", "قطعة غيار", "زيت / مستهلك", "فحص"] }),
      f("tech_pct", "نسبة الفني %", "number", { placeholder: "25" }),
    ],
    extraColumns: [{ key: "spec1", label: "التصنيف" }, { key: "spec2", label: "نسبة الفني" }],
    posSearchPlaceholder: "ابحث بأجرة الصيانة أو الزيت أو القطعة…",
    checkoutLabel: "إغلاق وتحصيل كرت الصيانة",
    partyLabel: "صاحب المركبة",
    quickStripLabel: "خدمات الصيانة السريعة",
    modeChips: ["كروت الصيانة", "فصل القطع عن الأجور", "نسب الفنيين"],
    allowZeroStockSale: true,
    orderTypes: ["صيانة فورية", "كرت ورشة", "بنشر وإطارات"],
    orderRefLabel: "رقم اللوحة / قراءة العداد",
    orderRefPlaceholder: "مثال: لوحة 41582 — عداد 145000 كم",
    showQuickStrip: true,
    cartNoteLabel: "اسم الفني / ملاحظات العطل",
    cartNotePlaceholder: "مثال: فني: ماجد — تصفير لمبة الزيت",
    cardSpecKey: "line_kind",
    receiptBadge: "كرت صيانة مركبة",
  },
  car_showroom: {
    suggestedCategories: ["سيارات دفع رباعي", "سيارات سيدان", "نقل وشاحنات", "سيارات للإيجار", "وساطة وعمولات"],
    nameLabel: "اسم المركبة / الموديل",
    namePlaceholder: "مثال: تويوتا هايلكس 2022 غمارتين",
    codeLabel: "رقم الشاصي (VIN)",
    codePlaceholder: "مثال: MROKB8CD...",
    open: { identity: true, specs: true },
    customFields: [
      f("vin", "رقم الشاصي (VIN)", "text", { placeholder: "17-char VIN", dir: "ltr" }),
      f("year_color", "السنة / اللون", "text", { placeholder: "مثال: 2022 — أبيض" }),
      f("deal_type", "نوع العرض", "select", { options: ["ملك المعرض", "وساطة / عمولة", "تأجير يومي", "تقسيط"] }),
    ],
    extraColumns: [{ key: "spec1", label: "الشاصي VIN" }, { key: "spec2", label: "نوع العرض" }],
    posSearchPlaceholder: "ابحث برقم الشاصي أو الموديل أو السنة…",
    checkoutLabel: "إتمام عقد البيع / الإيجار",
    partyLabel: "المشتري / المستأجر",
    modeChips: ["تتبع بالشاصي", "وساطة وعمولات", "أقساط", "عقود تأجير"],
    allowZeroStockSale: true,
    orderTypes: ["بيع نقدي", "بيع بالأقساط", "إيجار يومي", "عربون"],
    orderRefLabel: "رقم الشاصي / العداد / مدة الإيجار",
    orderRefPlaceholder: "مثال: إيجار 3 أيام — عداد 62000",
    cardSpecKey: "year_color",
    receiptBadge: "عقد معرض / تأجير سيارات",
    posNoteBanner: "لإدارة تكلفة السيارة بالشاصي والأقساط وعمولات الوساطة بالكامل، افتح شاشة «عمليات السيارات والنقل».",
  },
  transport_shipping: {
    suggestedCategories: ["بوالص شحن طرود", "تذاكر سفر باصات", "شحن مبرد/تجاري", "توصيل داخل المدينة", "رسوم تغليف وتأمين"],
    nameLabel: "اسم المسار / فئة الطرد / التذكرة",
    namePlaceholder: "مثال: تذكرة صنعاء – عدن / طرد متوسط",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("route", "خط السير (من ← إلى)", "text", { placeholder: "مثال: صنعاء → عدن" }),
      f("service_kind", "نوع الخدمة", "select", { options: ["بوليصة طرد", "تذكرة راكب", "حمولة كاملة", "أمانة مالية"] }),
    ],
    extraColumns: [{ key: "spec1", label: "المسار" }, { key: "spec2", label: "النوع" }],
    posSearchPlaceholder: "ابحث بالمسار أو نوع الطرد أو التذكرة…",
    checkoutLabel: "إصدار بوليصة / تذكرة",
    partyLabel: "المرسل / الراكب",
    quickStripLabel: "الخطوط الأكثر طلباً",
    modeChips: ["بوالص الشحن", "مقاصة الفروع", "حجز مقاعد", "تصفية الرحلة"],
    allowZeroStockSale: true,
    orderTypes: ["مدفوع مقدماً", "تحصيل عند الاستلام", "تذكرة ذهاب"],
    orderRefLabel: "رقم الرحلة / المقعد / المستلم",
    orderRefPlaceholder: "مثال: باص 4 — مقعد 12 / المستلم...",
    showQuickStrip: true,
    cardSpecKey: "route",
    receiptBadge: "بوليصة شحن / تذكرة",
  },

  // ==================== 7. قطاع الأزياء والمستلزمات الشخصية (6) ====================
  clothing_shoes: {
    suggestedCategories: ["ملابس رجالي", "ملابس نسائي", "ملابس أطفال", "أحذية رياضية", "أحذية رسمية", "شنط وحقائب", "تصفيات موسم"],
    nameLabel: "اسم الموديل / المنتج",
    namePlaceholder: "مثال: بنطلون جينز سليم فيت",
    codeLabel: "كود الموديل",
    labelsButtonText: "طباعة ملصقات Hang Tags",
    open: { specs: true, shelf: true },
    customFields: [
      f("size_color", "المقاس / اللون", "text", { placeholder: "مثال: XL — كحلي أو 42 — أسود" }),
      f("season", "الموسم", "select", { options: ["صيفي", "شتوي", "عيد", "مدارس", "طوال العام", "تصفية"] }),
      f("material", "الخامة / الماركة", "text", { placeholder: "مثال: قطن 100%" }),
    ],
    extraColumns: [{ key: "spec1", label: "المقاس/اللون" }, { key: "spec2", label: "الموسم" }],
    posSearchPlaceholder: "امسح باركود Hang Tag أو ابحث بالموديل/المقاس/اللون…",
    checkoutLabel: "إتمام البيع / الاستبدال",
    modeChips: ["مصفوفة مقاس ولون", "Hang Tags", "استبدال مباشر", "مواسم وتصفيات"],
    orderTypes: ["بيع جديد", "استبدال مقاس", "حجز قطعة"],
    orderRefLabel: "رقم الفاتورة الأصلية (للاستبدال)",
    orderRefPlaceholder: "مثال: INV-1025 — مهلة 3 أيام",
    showShelfOnCard: true,
    cardSpecKey: "size_color",
    cartNoteLabel: "ملاحظات المقاس والاستبدال",
    cartNotePlaceholder: "مثال: استبدال L بـ XL بدون فرق",
    receiptBadge: "إيصال أزياء — قابل للاستبدال",
  },
  fabrics: {
    suggestedCategories: ["أقمشة رجالية", "أقمشة نسائية", "حرير وكريب", "قطن ومفارش", "طاقات كاملة", "فضلات وقصاصات"],
    nameLabel: "اسم القماش / الطاقة",
    namePlaceholder: "مثال: كريب ياباني أسود ملكي",
    open: { specs: true, units: true, shelf: true },
    customFields: [
      f("lot_no", "رقم اللوت / الطاقة", "text", { placeholder: "LOT-88", dir: "ltr" }),
      f("width_cm", "عرض القماش (سم)", "number", { placeholder: "150" }),
      f("fabric_kind", "النوع / البلد", "text", { placeholder: "مثال: ياباني / كوري" }),
    ],
    extraColumns: [{ key: "spec1", label: "رقم اللوت" }, { key: "spec2", label: "العرض" }],
    posSearchPlaceholder: "ابحث باسم القماش أو رقم اللوت أو اللون…",
    checkoutLabel: "إتمام بيع الأمتار",
    modeChips: ["طاقات الأقمشة", "بيع بكسور المتر", "فضلات وقصاصات", "رقم اللوت"],
    orderTypes: ["قص بالمتر", "طاقة كاملة", "بيع فضلة"],
    orderRefLabel: "رقم الطاقة / ملاحظة القص",
    orderRefPlaceholder: "مثال: طاقة LOT-88",
    allowDecimalQty: true,
    qtyStep: "0.25",
    qtyLabel: "الأمتار",
    showAmountToQtyCalc: true,
    showAltUnitsHint: true,
    cardSpecKey: "lot_no",
    receiptBadge: "فاتورة أقمشة ومنسوجات",
  },
  tailoring: {
    suggestedCategories: ["تفصيل ثياب", "بدلات رسمية", "عبايات وجلابيات", "تعديلات وترقيع", "أقمشة تفصيل", "تطريز"],
    nameLabel: "اسم التفصيل / الموديل",
    namePlaceholder: "مثال: تفصيل ثوب رجالي خليجي",
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("garment_type", "نوع القطعة", "select", { options: ["ثوب", "بدلة", "عباية", "قميص", "بنطلون", "تعديل"] }),
      f("tailor_fee", "أجر الخياط بالقطعة", "number", { placeholder: "3000" }),
    ],
    extraColumns: [{ key: "spec1", label: "النوع" }, { key: "spec2", label: "أجر الخياط" }],
    posSearchPlaceholder: "ابحث بنوع التفصيل أو القماش…",
    checkoutLabel: "إصدار تذكرة تفصيل / تحصيل",
    partyLabel: "العميل (ملف القياسات)",
    modeChips: ["ملف قياسات دائم", "تذكرة عميل وورشة", "أجور الخياطين"],
    allowZeroStockSale: true,
    orderTypes: ["طلب تفصيل + عربون", "تعديل سريع", "تسليم واستلام المتبقي"],
    orderRefLabel: "رقم التذكرة / موعد التسليم",
    orderRefPlaceholder: "مثال: T-408 — التسليم الخميس",
    cartNoteLabel: "ملاحظات القياس والقصة والتطريز",
    cartNotePlaceholder: "مثال: طول 58 / ياقة قلاب / كم سادة",
    cardSpecKey: "garment_type",
    receiptBadge: "تذكرة تفصيل وخياطة",
  },
  perfumes_cosmetics: {
    suggestedCategories: ["عطور جاهزة", "زيوت عطرية", "توليفات خاصة", "بخور وعود", "مستحضرات تجميل", "زجاجات وعبوات"],
    nameLabel: "اسم العطر / الزيت / المستحضر",
    namePlaceholder: "مثال: عود كمبودي مركز / زيت عطر",
    open: { specs: true, units: true, shelf: true },
    customFields: [
      f("fragrance_note", "العائلة / التركيز", "select", { options: ["زيت مركز 100%", "EDP", "EDT", "بخور/عود", "تجميل", "زجاجة فارغة"] }),
      f("volume_ml", "الحجم (مل / تولة)", "text", { placeholder: "مثال: 50 مل / تولة" }),
    ],
    extraColumns: [{ key: "spec1", label: "التركيز" }, { key: "spec2", label: "الحجم" }],
    posSearchPlaceholder: "ابحث باسم العطر أو التوليفة أو الباركود…",
    checkoutLabel: "إتمام البيع",
    modeChips: ["تركيب بالمل", "توليفات الزبائن", "سند تستر", "صلاحية"],
    orderTypes: ["بيع جاهز", "تعبئة وتركيب", "صرف تستر"],
    orderRefLabel: "كود التوليفة / اسم الزبون",
    orderRefPlaceholder: "مثال: 15مل زيت + 35مل كحول",
    allowDecimalQty: true,
    qtyStep: "1",
    qtyLabel: "مل / حبة",
    showExpiryWarning: true,
    showAltUnitsHint: true,
    cardSpecKey: "fragrance_note",
    receiptBadge: "إيصال عطور وتجميل",
  },
  gold_jewelry: {
    suggestedCategories: ["عيار 21", "عيار 24 / سبائك", "عيار 18", "ذهب كسر / مستعمل", "فضة", "مصنعية وصياغة"],
    nameLabel: "وصف القطعة الذهبية",
    namePlaceholder: "مثال: عقد ذهب بحريني عيار 21",
    labelsButtonText: "طباعة بطاقات وزن وعيار",
    open: { specs: true, prices: true },
    customFields: [
      f("karat", "العيار", "select", { options: ["عيار 24", "عيار 22", "عيار 21", "عيار 18", "فضة 925", "كسر"] }),
      f("weight_g", "الوزن الصافي (جرام)", "number", { placeholder: "12.5" }),
      f("making_fee", "المصنعية للجرام", "number", { placeholder: "1500" }),
    ],
    extraColumns: [{ key: "spec1", label: "العيار" }, { key: "spec2", label: "الوزن (جم)" }],
    posSearchPlaceholder: "ابحث بالعيار أو وصف القطعة أو الكود…",
    checkoutLabel: "إتمام فاتورة الذهب",
    modeChips: ["تسعير لحظي للعيارات", "استبدال ذهب كسر", "مكافئ عيار 21/24"],
    orderTypes: ["بيع جديد", "شراء كسر", "استبدال فرق وزن"],
    orderRefLabel: "وزن الكسر / سعر الجرام اليوم",
    orderRefPlaceholder: "مثال: عيار 21 — سعر اليوم",
    allowDecimalQty: true,
    qtyStep: "0.01",
    qtyLabel: "الوزن (جم)",
    showAmountToQtyCalc: true,
    cartNoteLabel: "تفاصيل العيار والوزن والمصنعية",
    cartNotePlaceholder: "مثال: 8.45 جم عيار 21 + مصنعية",
    cardSpecKey: "karat",
    receiptBadge: "فاتورة ذهب ومجوهرات",
  },
  salon: {
    suggestedCategories: ["حلاقة رجالي", "تصفيف وصبغات", "عناية بالبشرة", "باقات عريس/عروس", "مكياج", "منتجات عناية"],
    nameLabel: "اسم الخدمة / الباقة",
    namePlaceholder: "مثال: قص شعر + حلاقة + بخار",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("duration_min", "مدة الخدمة (دقيقة)", "number", { placeholder: "30" }),
      f("staff_pct", "نسبة الموظف %", "number", { placeholder: "30" }),
    ],
    extraColumns: [{ key: "spec1", label: "المدة" }, { key: "spec2", label: "نسبة الكادر" }],
    posSearchPlaceholder: "ابحث بالخدمة أو الباقة…",
    checkoutLabel: "تحصيل الخدمة وتوزيع النسبة",
    partyLabel: "الزبون",
    quickStripLabel: "الخدمات السريعة",
    modeChips: ["خدمات سريعة", "نسب الكادر", "حجوزات وعربون"],
    allowZeroStockSale: true,
    orderTypes: ["خدمة فورية", "حجز بعربون", "باقة متعددة"],
    orderRefLabel: "اسم الموظف / الكرسي",
    orderRefPlaceholder: "مثال: كريم — كرسي 2",
    showQuickStrip: true,
    cardSpecKey: "duration_min",
    receiptBadge: "إيصال صالون",
  },

  // ==================== 8. قطاع التقنية والاتصالات والقرطاسية (5) ====================
  mobile_electronics: {
    suggestedCategories: ["جوالات جديدة", "جوالات مستعملة", "شواحن وكوابل", "كفرات ولاصقات", "سماعات", "قطع وصيانة", "شرائح ورصيد"],
    nameLabel: "اسم الجهاز / الإكسسوار",
    namePlaceholder: "مثال: آيفون 15 برو 256 جيجا",
    codeLabel: "موديل / SKU",
    shelfLabel: "الفاترينة / الدرج",
    shelfPlaceholder: "مثال: فاترينة 1 - رف B",
    labelsButtonText: "طباعة ملصقات IMEI والباركود",
    open: { shelf: true, specs: true },
    customFields: [
      f("tracking_mode", "نظام التتبع", "select", { options: ["IMEI / سيريال إلزامي", "باركود عادي (إكسسوار)", "رصيد / شريحة", "خدمة صيانة"] }),
      f("condition", "الحالة", "select", { options: ["جديد وكالة", "مستعمل نظيف", "مجدد", "إكسسوار"] }),
      f("warranty_period", "مدة الضمان", "text", { placeholder: "مثال: سنة وكيل / 3 أيام فحص" }),
    ],
    extraColumns: [{ key: "spec1", label: "التتبع" }, { key: "spec2", label: "الضمان" }],
    posSearchPlaceholder: "امسح IMEI أو الباركود أو ابحث باسم الجهاز…",
    checkoutLabel: "إتمام البيع وتوثيق الضمان",
    modeChips: ["IMEI إلزامي", "استبدال مستعمل", "تذاكر صيانة", "شرائح ورصيد"],
    orderTypes: ["بيع جهاز جديد", "استبدال (Trade-in)", "إكسسوارات", "صيانة"],
    orderRefLabel: "رقم IMEI / السيريال / هوية البائع",
    orderRefPlaceholder: "مثال: 356938035643809",
    showShelfOnCard: true,
    cardSpecKey: "warranty_period",
    cartNoteLabel: "بيانات الضمان / بائع المستعمل",
    cartNotePlaceholder: "مثال: IMEI + ضمان سنة أو هوية بائع المستعمل",
    receiptBadge: "فاتورة جوالات وضمان IMEI",
  },
  computer_networks: {
    suggestedCategories: ["لابتوبات", "تجميعات PC", "معالجات وكروت شاشة", "راوترات وسويتشات", "كابلات شبكات", "صيانة وعقود"],
    nameLabel: "اسم الجهاز / القطعة / الكابل",
    namePlaceholder: "مثال: معالج Core i5-13400 / لابتوب",
    open: { shelf: true, specs: true },
    customFields: [
      f("cpu_specs", "المواصفات الأساسية", "text", { placeholder: "16GB / 512GB SSD", dir: "ltr" }),
      f("warranty", "فترة الضمان", "text", { placeholder: "مثال: سنة محلي / سنتان" }),
      f("serial_flag", "تتبع بالسيريال", "select", { options: ["سيريال إلزامي", "كمية عادية", "خدمة / عقد"] }),
    ],
    extraColumns: [{ key: "spec1", label: "المواصفات" }, { key: "spec2", label: "الضمان" }],
    posSearchPlaceholder: "ابحث بالسيريال أو المواصفات أو اسم القطعة…",
    checkoutLabel: "إتمام البيع / عرض التجميعة",
    partyLabel: "العميل / الشركة",
    modeChips: ["تجميعات PC بسيريال", "عقود شبكات", "عروض أسعار رسمية"],
    orderTypes: ["بيع قطعة", "تجميعة PC", "عقد صيانة"],
    orderRefLabel: "السيريال / رقم عرض السعر",
    orderRefPlaceholder: "مثال: QT-209 / SN-PC...",
    allowDecimalQty: true,
    qtyStep: "1",
    priceTiers: ["تجزئة", "شركات", "جملة"],
    cardSpecKey: "cpu_specs",
    receiptBadge: "فاتورة كمبيوتر وشبكات",
  },
  wifi_network: {
    suggestedCategories: ["كروت إنترنت سريعة", "باقات شهرية", "راوترات وأنتينا", "أرصدة موزعين", "صيانة وتركيب"],
    nameLabel: "فئة الكرت / الباقة / الجهاز",
    namePlaceholder: "مثال: كرت 500 ميجا / باقة شهرية",
    open: { specs: true },
    customFields: [
      f("quota", "السعة / المدة", "text", { placeholder: "مثال: 2GB / 7 أيام" }),
      f("agent_pct", "عمولة البقالة / الموزع %", "number", { placeholder: "10" }),
    ],
    extraColumns: [{ key: "spec1", label: "السعة/المدة" }, { key: "spec2", label: "العمولة %" }],
    posSearchPlaceholder: "ابحث بفئة الكرت أو الباقة…",
    checkoutLabel: "بيع / تسليم دفعة كروت",
    partyLabel: "المشترك / البقالة الموزّعة",
    quickStripLabel: "فئات الكروت السريعة",
    modeChips: ["دفعات الكروت بالسيريال", "تصفية البقالات بالعمولة", "المشتركون"],
    allowZeroStockSale: true,
    orderTypes: ["بيع مشترك", "تسليم موزع", "تجديد باقة"],
    orderRefLabel: "رقم الكرت / اسم الموزع",
    orderRefPlaceholder: "مثال: دفعة #12 — بقالة السلام",
    showQuickStrip: true,
    cardSpecKey: "quota",
    receiptBadge: "إيصال كروت Wi-Fi",
  },
  stationery_printing: {
    suggestedCategories: ["دفاتر وأوراق", "أقلام ومستلزمات", "باقات مدرسية", "طباعة وتصوير", "مطبوعات ودعاية", "حقائب"],
    nameLabel: "اسم الصنف / خدمة الطباعة",
    namePlaceholder: "مثال: رزمة ورق A4 / طباعة ملونة",
    open: { units: true, specs: true },
    customFields: [
      f("item_mode", "نوع البند", "select", { options: ["قرطاسية / مخزون", "تصوير / عداد", "أمر مطبعة", "باقة مدرسية"] }),
      f("grade_size", "المقاس / المواصفة", "text", { placeholder: "مثال: A4 — 80 جم" }),
    ],
    extraColumns: [{ key: "spec1", label: "النوع" }, { key: "spec2", label: "المقاس" }],
    posSearchPlaceholder: "امسح باركود القرطاسية أو ابحث بخدمة الطباعة…",
    checkoutLabel: "إتمام البيع / التصوير",
    quickStripLabel: "خدمات التصوير والأكثر طلباً",
    modeChips: ["باقات مدرسية", "عداد التصوير", "أوامر المطابع", "تعدد وحدات"],
    allowZeroStockSale: true,
    orderTypes: ["بيع قرطاسية", "تصوير / طباعة", "أمر مطبعة"],
    orderRefLabel: "عدد النسخ / رقم أمر المطبعة",
    orderRefPlaceholder: "مثال: 500 كرت شخصي",
    showQuickStrip: true,
    showAltUnitsHint: true,
    cardSpecKey: "grade_size",
    receiptBadge: "إيصال مكتبة ومطبعة",
  },
  advertising_photo: {
    suggestedCategories: ["بنرات ولوحات", "ستيكرات وفينيل", "تصميم جرافيك", "جلسات تصوير", "ألبومات وطباعة", "تركيب وإعلانات"],
    nameLabel: "اسم العمل / اللوحة / الجلسة",
    namePlaceholder: "مثال: بنر خارجي متر مربع / جلسة عرسان",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("material_type", "نوع الخامة / الجلسة", "select", { options: ["بنر", "فليكس مضيء", "ستيكر", "أكريليك", "تصميم", "جلسة تصوير"] }),
      f("delivery_days", "مدة التنفيذ", "text", { placeholder: "مثال: يوم عمل / 48 ساعة" }),
    ],
    extraColumns: [{ key: "spec1", label: "الخامة/الجلسة" }, { key: "spec2", label: "التنفيذ" }],
    posSearchPlaceholder: "ابحث بالخامة أو نوع الجلسة أو التصميم…",
    checkoutLabel: "تسجيل العمل / العربون",
    partyLabel: "العميل / الشركة",
    modeChips: ["تمتير البنرات واللوحات", "رولات الخامات", "حجوزات استوديو"],
    allowZeroStockSale: true,
    orderTypes: ["تمتير لوحة", "حجز استوديو", "تصميم"],
    orderRefLabel: "الأبعاد (م) / موعد الجلسة",
    orderRefPlaceholder: "مثال: 3م × 1.2م أو الخميس 5 م",
    allowDecimalQty: true,
    qtyStep: "0.25",
    qtyLabel: "م² / جلسة",
    cardSpecKey: "material_type",
    receiptBadge: "أمر دعاية / حجز استوديو",
  },

  // ==================== 9. قطاع الأثاث والأجهزة المنزلية (3) ====================
  furniture_carpets: {
    suggestedCategories: ["أطقم جلوس", "غرف نوم", "مفروشات ومراتب", "سجاد وموكيت", "ستائر", "طاولات وكراسي"],
    nameLabel: "اسم الطقم / السجاد / المفروشات",
    namePlaceholder: "مثال: طقم كنب كلاسيك 7 مقاعد / سجاد تركي",
    open: { specs: true, shelf: true },
    customFields: [
      f("dimensions", "الأبعاد / المقاس", "text", { placeholder: "مثال: 200×300 سم / 7 مقاعد" }),
      f("color_material", "اللون / الخامة", "text", { placeholder: "مثال: بيج — مخمل / صوف تركي" }),
      f("pieces_count", "عدد القطع", "number", { placeholder: "4" }),
    ],
    extraColumns: [{ key: "spec1", label: "المقاس" }, { key: "spec2", label: "اللون/الخامة" }],
    posSearchPlaceholder: "ابحث باسم الطقم أو المقاس أو اللون…",
    checkoutLabel: "إتمام البيع / العربون والتوصيل",
    modeChips: ["أطقم ومقاسات", "متر مربع للسجاد", "عربون وتوصيل"],
    allowZeroStockSale: true,
    orderTypes: ["تسليم من المعرض", "حجز بعربون", "قص موكيت بالمتر"],
    orderRefLabel: "عنوان التوصيل / تاريخ التركيب",
    orderRefPlaceholder: "مثال: شارع تعز — التركيب غداً",
    allowDecimalQty: true,
    qtyStep: "0.5",
    qtyLabel: "طقم / م²",
    cartNoteLabel: "ملاحظات التوصيل والتركيب",
    cartNotePlaceholder: "مثال: يشمل توصيل للدور الثاني وتركيب",
    cardSpecKey: "color_material",
    receiptBadge: "فاتورة أثاث ومفروشات",
  },
  home_appliances: {
    suggestedCategories: ["ثلاجات وفريزرات", "غسالات ونشافات", "مكيفات", "شاشات وتلفزيونات", "أفران ومطابخ", "أجهزة صغيرة"],
    nameLabel: "اسم الجهاز الكهربائي",
    namePlaceholder: "مثال: ثلاجة سامسونج 18 قدم إنفرتر",
    shelfLabel: "صالة العرض / المستودع",
    shelfPlaceholder: "مثال: الدور الأول - ركن التبريد",
    labelsButtonText: "طباعة ملصقات الأجهزة والسيريال",
    open: { shelf: true, specs: true },
    customFields: [
      f("brand_model", "الماركة والموديل", "text", { placeholder: "مثال: LG / Samsung" }),
      f("capacity", "السعة / القدرة", "text", { placeholder: "مثال: 18 قدم / 2 طن / 55 بوصة" }),
      f("warranty_months", "مدة الضمان (شهر)", "number", { placeholder: "24" }),
    ],
    extraColumns: [{ key: "spec1", label: "الماركة/الموديل" }, { key: "spec2", label: "الضمان" }],
    posSearchPlaceholder: "ابحث بالموديل أو السيريال أو الماركة…",
    checkoutLabel: "إتمام البيع وإصدار الضمان",
    modeChips: ["سيريال وضمان", "أقساط ودفعات", "توصيل وتركيب"],
    orderTypes: ["نقدي مع توصيل", "بيع بالأقساط", "حجز بعربون"],
    orderRefLabel: "رقم السيريال / عنوان التركيب",
    orderRefPlaceholder: "مثال: SN-LG-9920",
    cartNoteLabel: "شروط الضمان والتركيب",
    cartNotePlaceholder: "مثال: ضمان كومبريسور 10 سنوات",
    cardSpecKey: "capacity",
    receiptBadge: "فاتورة وضمان أجهزة كهربائية",
  },
  housewares: {
    suggestedCategories: ["أواني طبخ وقدور", "أطقم تقديم", "ترامس وأكواب", "تنظيم مطبخ", "بلاستيكيات", "هدايا منزلية"],
    nameLabel: "اسم الأداة المنزلية / الطقم",
    namePlaceholder: "مثال: طقم قدور جرانيت 10 قطع",
    open: { units: true, specs: true },
    customFields: [
      f("material", "الخامة", "select", { options: ["جرانيت", "ستانلس ستيل", "زجاج / بايركس", "بورسلان", "بلاستيك", "ألمنيوم"] }),
      f("set_count", "عدد القطع بالطقم", "text", { placeholder: "مثال: 10 قطع / مفرد" }),
    ],
    extraColumns: [{ key: "spec1", label: "الخامة" }, { key: "spec2", label: "عدد القطع" }],
    posSearchPlaceholder: "امسح الباركود أو ابحث بالطقم أو الخامة…",
    checkoutLabel: "إتمام البيع",
    modeChips: ["باركود سريع", "تعدد وحدات (حبة/طقم/درزن)", "أسعار جملة"],
    orderTypes: ["تجزئة", "جملة", "تجهيز عروس"],
    priceTiers: ["تجزئة", "جملة"],
    showAltUnitsHint: true,
    showShelfOnCard: true,
    cardSpecKey: "material",
    receiptBadge: "إيصال أدوات منزلية",
  },

  // ==================== 10. قطاع الزراعة والثروة الحيوانية (3) ====================
  agri_supplies: {
    suggestedCategories: ["مبيدات حشرية", "مبيدات فطرية", "أسمدة ومغذيات", "بذور وشتلات", "شبكات وليّات ري", "معدات زراعية"],
    nameLabel: "اسم المبيد / السماد / البذور",
    namePlaceholder: "مثال: سماد يوريا 46% / مبيد فطري",
    batchLabel: "رقم التشغيلة (Batch)",
    expiryLabel: "تاريخ الانتهاء",
    open: { shelf: true, specs: true, units: true },
    customFields: [
      f("active_ingredient", "المادة الفعالة", "text", { placeholder: "مثال: Imidacloprid 20%" }),
      f("target_pest", "الآفة / المحصول المستهدف", "text", { placeholder: "مثال: ذبابة بيضاء — طماطم" }),
      f("phi_days", "فترة الأمان / التحريم (يوم)", "number", { placeholder: "7" }),
    ],
    extraColumns: [{ key: "expiry", label: "الانتهاء" }, { key: "spec1", label: "المادة الفعالة" }],
    posSearchPlaceholder: "ابحث بالمادة الفعالة أو الآفة أو اسم المبيد…",
    checkoutLabel: "إتمام البيع للمزارع",
    partyLabel: "المزارع / الوكيل",
    modeChips: ["المادة الفعالة والبدائل", "فترة الأمان", "ديون الموسم/الحصاد", "تشغيلة"],
    orderTypes: ["نقدي", "آجل حتى الحصاد", "جملة"],
    orderRefLabel: "الموسم / تاريخ الحصاد المتوقع",
    orderRefPlaceholder: "مثال: موسم الصيف — سداد سبتمبر",
    priceTiers: ["تجزئة", "جملة مزارع"],
    showExpiryWarning: true,
    showAltUnitsHint: true,
    cardSpecKey: "active_ingredient",
    cartNoteLabel: "ملاحظات الرش وفترة الأمان",
    cartNotePlaceholder: "مثال: فترة التحريم 7 أيام قبل الجني",
    receiptBadge: "فاتورة مدخلات زراعية",
  },
  poultry_farm: {
    suggestedCategories: ["دجاج لاحم", "بيض مائدة", "أعلاف بادي/نامي/ناهي", "أدوية وفيتامينات", "صوص عمر يوم", "مستلزمات عنابر"],
    nameLabel: "اسم المنتج / العلف / الدورة",
    namePlaceholder: "مثال: دجاج لاحم حي / طبق بيض",
    open: { specs: true, units: true },
    customFields: [
      f("batch_cycle", "رقم الدورة / العنبر", "text", { placeholder: "مثال: دورة 14 — عنبر 2" }),
      f("feed_stage", "النوع / المرحلة", "select", { options: ["لاحم", "بيض", "علف بادي", "علف نامي", "علف ناهي", "صوص"] }),
    ],
    extraColumns: [{ key: "spec1", label: "الدورة/العنبر" }, { key: "spec2", label: "النوع" }],
    posSearchPlaceholder: "ابحث بالمنتج أو العلف أو رقم الدورة…",
    checkoutLabel: "إتمام بيع الدورة / البيض",
    partyLabel: "التاجر / المشتري",
    modeChips: ["دورات الدواجن", "معامل التحويل FCR", "النافق اليومي", "أطباق البيض"],
    allowZeroStockSale: true,
    orderTypes: ["بيع بالكيلو", "بيع بالطير", "بيع بالكرتون/الطبق"],
    orderRefLabel: "رقم الدورة / الوزن الكلي",
    orderRefPlaceholder: "مثال: دورة 14 — 350 طير",
    allowDecimalQty: true,
    qtyStep: "0.5",
    qtyLabel: "كجم / طبق / طير",
    cardSpecKey: "feed_stage",
    receiptBadge: "فاتورة مزرعة دواجن",
    posNoteBanner: "لتتبع تكلفة الدورة والنافق ومعامل التحويل الغذائي FCR، افتح شاشة «الزراعة والمواشي والدواجن».",
  },
  livestock_trade: {
    suggestedCategories: ["أغنام وماعز", "أبقار وعجول", "جمال", "أعلاف وتبن", "دلالة وعمولات", "عهدة صناديق"],
    nameLabel: "نوع الرأس / الماشية / العلف",
    namePlaceholder: "مثال: خروف نعيمي / عجل بلدي",
    showBarcode: false,
    open: { specs: true },
    customFields: [
      f("animal_tag", "النوع / العمر / الوزن", "text", { placeholder: "مثال: جذع — 35 كجم" }),
      f("commission_pct", "نسبة الدلالة %", "number", { placeholder: "5" }),
    ],
    extraColumns: [{ key: "spec1", label: "المواصفة" }, { key: "spec2", label: "الدلالة %" }],
    posSearchPlaceholder: "ابحث بنوع الماشية أو الوزن أو العلف…",
    checkoutLabel: "تسجيل البيعة والدلالة",
    partyLabel: "المشتري / المربي",
    modeChips: ["تكلفة الرأس", "الدلالة والعمولة", "عهدة الصناديق", "المواليد والنافق"],
    allowZeroStockSale: true,
    orderTypes: ["بيع مباشر", "حراج / دلالة", "أعلاف"],
    orderRefLabel: "رقم الوسم / عدد الصناديق",
    orderRefPlaceholder: "مثال: وسم 24 — عهدة 5 صناديق",
    cardSpecKey: "animal_tag",
    receiptBadge: "سند بيعة مواشي ودلالة",
  },

  // ==================== 11. التجارة العامة والخدمات الأخرى (5) ====================
  general_trade: {
    suggestedCategories: ["أصناف رئيسية", "بضائع مستوردة", "عروض جملة", "بونص ومجاني", "إكسسوارات", "أخرى"],
    nameLabel: "اسم الصنف التجاري",
    namePlaceholder: "مثال: كرتون زيت طبخ 1.8 لتر",
    open: { prices: true, units: true },
    customFields: [
      f("brand", "العلامة / الوكالة", "text", { placeholder: "مثال: مستورد" }),
      f("bonus_rule", "قاعدة البونص (المجاني)", "text", { placeholder: "مثال: 10+1 مجاني" }),
      f("origin", "بلد المنشأ", "text", { placeholder: "مثال: السعودية / ماليزيا" }),
    ],
    extraColumns: [{ key: "wholesale", label: "جملة" }, { key: "spec2", label: "البونص" }],
    posSearchPlaceholder: "امسح الباركود أو ابحث بالاسم أو الرمز…",
    checkoutLabel: "إتمام فاتورة التوزيع / البيع",
    partyLabel: "العميل / التاجر / المندوب",
    modeChips: ["4 شرائح تسعير", "سيارات التوزيع", "البونص المجاني", "تعدد عملات"],
    orderTypes: ["بيع معرض", "كاش فان / مندوب", "تجهيز طلبية جملة"],
    orderRefLabel: "اسم المندوب / رقم السيارة",
    orderRefPlaceholder: "مثال: سيارة توزيع #2 — طارق",
    priceTiers: ["تجزئة", "نص جملة", "جملة", "موزع"],
    showAltUnitsHint: true,
    showShelfOnCard: true,
    cardSpecKey: "bonus_rule",
    receiptBadge: "فاتورة تجارة عامة وجملة",
  },
  laundry_carwash: {
    suggestedCategories: ["غسيل وكوي ملابس", "تنظيف جاف (دراي كلين)", "بطانيات وسجاد", "غسيل سيارات صغير", "غسيل دفع رباعي", "تلميع وباقات"],
    nameLabel: "اسم الخدمة / القطعة / المركبة",
    namePlaceholder: "مثال: غسيل وكوي ثوب / غسيل سيارة VIP",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("service_kind", "القسم", "select", { options: ["مغسلة ملابس", "دراي كلين", "سجاد ومفروشات", "غسيل سيارة", "باقة اشتراك"] }),
      f("worker_pct", "عمولة العامل %", "number", { placeholder: "15" }),
    ],
    extraColumns: [{ key: "spec1", label: "القسم" }, { key: "spec2", label: "عمولة العامل" }],
    posSearchPlaceholder: "ابحث بالخدمة أو نوع الملابس/السيارة…",
    checkoutLabel: "إصدار تذكرة / تحصيل",
    partyLabel: "الزبون",
    quickStripLabel: "خدمات اللمس السريع",
    modeChips: ["تذاكر مرقمة", "مراحل ورفوف", "باقات", "عمولة العامل"],
    allowZeroStockSale: true,
    orderTypes: ["عادي", "مستعجل (VIP)", "باقة اشتراك"],
    orderRefLabel: "رقم التذكرة / الرف / لوحة السيارة",
    orderRefPlaceholder: "مثال: تذكرة #118 — رف 3",
    showQuickStrip: true,
    cardSpecKey: "service_kind",
    receiptBadge: "تذكرة مغسلة / غسيل سيارات",
  },
  real_estate: {
    suggestedCategories: ["إيجار شقق سكنية", "إيجار محلات وتجاري", "إيجار فلل ومكاتب", "عمولات سمسرة", "خدمات ومياه/حراسة", "صيانة عقار"],
    nameLabel: "اسم الوحدة العقارية / الخدمة",
    namePlaceholder: "مثال: شقة 3 غرف — برج النور",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("unit_code", "رقم العقار / الوحدة", "text", { placeholder: "مثال: شقة 402" }),
      f("owner_name", "اسم المالك", "text", { placeholder: "مثال: محمد العبدالله" }),
      f("broker_pct", "نسبة المكتب / السمسرة %", "number", { placeholder: "5" }),
    ],
    extraColumns: [{ key: "spec1", label: "الوحدة" }, { key: "spec2", label: "المالك" }],
    posSearchPlaceholder: "ابحث برقم الشقة أو المالك أو الخدمة…",
    checkoutLabel: "إصدار سند إيجار / سمسرة",
    partyLabel: "المستأجر / المشتري",
    modeChips: ["تصفية الملاك", "عقود الإيجار", "تقاسم السمسرة", "مصاريف مشتركة"],
    allowZeroStockSale: true,
    orderTypes: ["إيجار شهري", "إيجار سنوي", "عمولة سمسرة", "مصروف مشترك"],
    orderRefLabel: "رقم العقد / الشهر المستحق",
    orderRefPlaceholder: "مثال: عقد #77 — شهر ديسمبر",
    cardSpecKey: "unit_code",
    receiptBadge: "سند تحصيل عقاري",
    posNoteBanner: "لإدارة عقود الإيجار وتصفية الملاك وحصة السماسرة، استخدم شاشة «التجارة العامة والخدمات».",
  },
  schools_institutes: {
    suggestedCategories: ["أقساط دراسية", "رسوم تسجيل", "مواصلات وباصات", "كتب وزي مدرسي", "دورات تدريبية", "أنشطة واختبارات"],
    nameLabel: "اسم القسط / الدورة / الرسوم",
    namePlaceholder: "مثال: قسط صف أول أساسي / دورة إنجليزي",
    showBarcode: false,
    allowNonStock: true,
    open: { specs: true },
    customFields: [
      f("stage", "المرحلة / المسار", "select", { options: ["تمهيدي", "أساسي", "ثانوي", "دورة تدريبية", "كتب وزي", "مواصلات"] }),
      f("trainer_pct", "نسبة المدرب (للمعاهد) %", "number", { placeholder: "0" }),
    ],
    extraColumns: [{ key: "spec1", label: "المرحلة" }, { key: "spec2", label: "نسبة المدرب" }],
    posSearchPlaceholder: "ابحث باسم القسط أو الدورة أو الرسوم…",
    checkoutLabel: "تحصيل القسط / الرسوم",
    partyLabel: "ولي الأمر / الطالب",
    modeChips: ["حسابات أولياء الأمور", "خصم الإخوة", "أقساط", "حصص المدربين"],
    allowZeroStockSale: true,
    orderTypes: ["قسط شهري", "رسوم فصلية", "تسجيل دورة", "كتب وزي"],
    orderRefLabel: "اسم الطالب / الصف / الشعبة",
    orderRefPlaceholder: "مثال: سارة أحمد — خامس (أ)",
    cardSpecKey: "stage",
    receiptBadge: "سند تحصيل رسوم دراسية",
    posNoteBanner: "لربط الإخوة بولي الأمر ومتابعة جدول الأقساط وحصص المدربين، افتح شاشة «التجارة العامة والخدمات».",
  },
  custom: {
    suggestedCategories: ["عام", "منتجات", "خدمات", "خامات", "عروض", "أخرى"],
    nameLabel: "اسم الصنف / الخدمة",
    namePlaceholder: "أدخل اسم الصنف أو الخدمة…",
    open: { specs: true, units: true },
    customFields: [
      f("custom_attr1", "خاصية إضافية 1", "text", { placeholder: "مثال: الموديل / النوع" }),
      f("custom_attr2", "خاصية إضافية 2", "text", { placeholder: "مثال: ملاحظة أو تصنيف" }),
    ],
    extraColumns: [{ key: "wholesale", label: "جملة" }, { key: "spec1", label: "خاصية 1" }],
    posSearchPlaceholder: "بحث بالاسم أو الباركود أو الرمز…",
    checkoutLabel: "إتمام البيع",
    modeChips: ["تهيئة مخصصة", "معالج النشاط"],
    orderTypes: ["بيع مباشر", "طلب خاص", "خدمة"],
    orderRefLabel: "مرجع الطلب / ملاحظة",
    orderRefPlaceholder: "مثال: رقم طلب أو اسم",
    showQuickStrip: true,
    showAltUnitsHint: true,
    cardSpecKey: "custom_attr1",
    receiptBadge: "إيصال نشاط مخصص",
  },
};

function buildConfigForProfile(profile: ResolvedBusinessProfile): SectionUiConfig {
  const sectorMeta = SECTOR_OPS_TABLE_MAP[profile.sectorId] ?? SECTOR_OPS_TABLE_MAP.general_services;
  const spec = SECTION_TAILOR_SPECS[profile.id] ?? SECTION_TAILOR_SPECS.custom;
  const defaultUnit = profile.defaultUnits[0] ?? "قطعة";
  const allowNonStock = Boolean(spec.allowNonStock ?? !profile.features.inventory);
  const allowZeroStockSale = Boolean(spec.allowZeroStockSale ?? allowNonStock);
  const showBarcode = spec.showBarcode ?? profile.features.barcode;
  const openDefaults: ItemsOptionalSectionFlags = {
    identity: Boolean(spec.open?.identity),
    prices: Boolean(spec.open?.prices),
    opening: Boolean(spec.open?.opening),
    shelf: Boolean(spec.open?.shelf),
    units: Boolean(spec.open?.units),
    specs: spec.open?.specs !== undefined ? Boolean(spec.open.specs) : spec.customFields.length > 0,
  };

  const defaultExtraCols: ItemsExtraColumn[] = [];
  if (spec.extraColumns && spec.extraColumns.length > 0) {
    defaultExtraCols.push(...spec.extraColumns);
  } else {
    if (profile.features.expiryDates) defaultExtraCols.push({ key: "expiry", label: "الصلاحية" });
    else if (spec.customFields[0]) defaultExtraCols.push({ key: "spec1", label: spec.customFields[0].label });
    defaultExtraCols.push({ key: "wholesale", label: "الجملة" });
  }

  return {
    activityId: profile.id,
    sectorId: profile.sectorId,
    sectorName: profile.sectorName,
    activityName: profile.name,
    tagline: profile.tagline,
    opsTable: sectorMeta.table,
    opsRoute: sectorMeta.route,
    badgeText: profile.badgeText,
    gradient: profile.gradient,
    edgeColor: profile.edgeColor,
    items: {
      pageTitle: profile.labels.items,
      subtitle: `${profile.name} · ${profile.tagline}`,
      addFormTitle: `إضافة: ${profile.labels.item} (${profile.name})`,
      tableTitle: allowNonStock ? `دليل ${profile.labels.items} والخدمات` : `بطاقات ${profile.labels.items}`,
      searchPlaceholder: spec.codeLabel
        ? `بحث بالاسم أو ${spec.codeLabel} أو الباركود أو المواصفات…`
        : `بحث بالاسم أو الرمز أو الباركود أو المواصفات…`,
      nameLabel: spec.nameLabel ?? `اسم ${profile.labels.item}`,
      namePlaceholder: spec.namePlaceholder ?? `مثال: ${profile.labels.item} جديد`,
      codeLabel: spec.codeLabel ?? "رمز الصنف",
      codePlaceholder: spec.codePlaceholder ?? "تلقائي إذا ترك فارغاً",
      barcodeLabel: spec.barcodeLabel ?? "الباركود (اختياري)",
      showBarcode,
      unitLabel: spec.unitLabel ?? "الوحدة الأساسية",
      defaultUnit,
      suggestedUnits: profile.defaultUnits,
      suggestedCategories: spec.suggestedCategories,
      costLabel: spec.costLabel ?? (allowNonStock ? "التكلفة التقديرية" : "التكلفة"),
      priceLabel: spec.priceLabel ?? "سعر البيع",
      wholesaleLabel: spec.wholesaleLabel ?? "سعر الجملة",
      minPriceLabel: spec.minPriceLabel ?? "الحد الأدنى للبيع",
      shelfLabel: spec.shelfLabel ?? "موقع الرف / التخزين",
      shelfPlaceholder: spec.shelfPlaceholder ?? "مثال: رف A-3",
      batchLabel: spec.batchLabel ?? "رقم التشغيلة / الدفعة",
      expiryLabel: spec.expiryLabel ?? "تاريخ الصلاحية",
      labelsButtonText: spec.labelsButtonText ?? "طباعة ملصقات باركود",
      showLabelsButton: showBarcode || Boolean(spec.labelsButtonText),
      allowNonStock,
      defaultOpenSections: openDefaults,
      customFields: spec.customFields,
      extraColumns: defaultExtraCols,
      opsShortcutLabel: spec.opsShortcutLabel ?? `عمليات ${profile.sectorName}`,
    },
    pos: {
      pageTitle: profile.labels.pos,
      searchPlaceholder: spec.posSearchPlaceholder ?? `بحث في ${profile.labels.items} أو باركود…`,
      checkoutLabel: spec.checkoutLabel ?? "إتمام البيع",
      partyLabel: spec.partyLabel ?? profile.labels.customer,
      quickStripLabel: spec.quickStripLabel ?? "سريع",
      showQuickStrip: Boolean(spec.showQuickStrip ?? (profile.sectorId === "retail_food" || allowZeroStockSale)),
      modeChips: spec.modeChips,
      allowZeroStockSale,
      showOrderTypeToggle: Boolean(spec.orderTypes && spec.orderTypes.length > 0),
      orderTypes: spec.orderTypes ?? [],
      showOrderRefInput: Boolean(spec.orderRefLabel),
      orderRefLabel: spec.orderRefLabel ?? "",
      orderRefPlaceholder: spec.orderRefPlaceholder ?? "",
      allowDecimalQty: Boolean(spec.allowDecimalQty || spec.showAmountToQtyCalc),
      qtyStep: spec.qtyStep ?? "1",
      qtyLabel: spec.qtyLabel ?? "الكمية",
      showAmountToQtyCalc: Boolean(spec.showAmountToQtyCalc || profile.features.sellByAmount),
      showPriceTierSwitch: Boolean(spec.priceTiers && spec.priceTiers.length > 1),
      priceTiers: spec.priceTiers ?? [],
      showCartNote: Boolean(spec.cartNoteLabel),
      cartNoteLabel: spec.cartNoteLabel ?? "",
      cartNotePlaceholder: spec.cartNotePlaceholder ?? "",
      cardSpecKey: spec.cardSpecKey ?? spec.customFields[0]?.key,
      cardSpecLabel: spec.cardSpecLabel ?? spec.customFields[0]?.label,
      showExpiryWarning: Boolean(spec.showExpiryWarning ?? profile.features.expiryDates),
      showAltUnitsHint: Boolean(spec.showAltUnitsHint ?? true),
      showShelfOnCard: Boolean(spec.showShelfOnCard),
      receiptBadge: spec.receiptBadge ?? profile.name,
      opsShortcutLabel: spec.opsShortcutLabel ?? `عمليات ${profile.sectorName}`,
      posNoteBanner: spec.posNoteBanner,
    },
  };
}

export function getSectionUiConfig(profile: ResolvedBusinessProfile): SectionUiConfig {
  return buildConfigForProfile(profile);
}

export function getSectionUiConfigById(profileId: BusinessProfileId): SectionUiConfig {
  const base = BUSINESS_PROFILES[profileId] ?? BUSINESS_PROFILES.general_trade;
  return buildConfigForProfile({
    ...base,
    configured: true,
    featureOverrides: {},
    labelOverrides: {},
  });
}

export function getAllSectionUiConfigs(): SectionUiConfig[] {
  return ALL_BUSINESS_PROFILE_LIST.map((base) =>
    buildConfigForProfile({
      ...base,
      configured: true,
      featureOverrides: {},
      labelOverrides: {},
    }),
  );
}

/** Returns a concise human-readable summary string of item custom specs matching the active section. */
export function formatItemSpecsSummary(
  meta: ItemExtendedMeta | undefined,
  config: SectionUiConfig,
): string {
  const specs = meta?.specs;
  if (!specs) return "";
  const parts: string[] = [];
  for (const field of config.items.customFields) {
    const val = specs[field.key]?.trim();
    if (val) parts.push(`${field.label}: ${val}`);
  }
  return parts.join(" · ");
}

/** Computes the unit price for a selected POS price tier (falls back cleanly to item price). */
export function computeTierUnitPrice(
  item: Pick<Item, "price" | "cost">,
  meta: ItemExtendedMeta | undefined,
  tier: string,
): number {
  const clean = tier.trim();
  if (!clean || clean === "تجزئة" || clean === "بيع مباشر") return item.price;
  const wholesale = meta?.wholesalePrice && meta.wholesalePrice > 0 ? meta.wholesalePrice : 0;
  const minP = meta?.minPrice && meta.minPrice > 0 ? meta.minPrice : 0;
  if (clean.includes("نص جملة")) {
    return wholesale > 0 ? round2((item.price + wholesale) / 2) : round2(item.price * 0.95);
  }
  if (clean.includes("موزع")) {
    if (minP > 0) return minP;
    return wholesale > 0 ? round2(wholesale * 0.96) : round2(item.price * 0.88);
  }
  if (clean.includes("جملة") || clean.includes("شركات") || clean.includes("ورش") || clean.includes("مقاول") || clean.includes("فني")) {
    return wholesale > 0 ? wholesale : round2(item.price * 0.92);
  }
  return item.price;
}

/** Builds a clean single-line context summary for thermal receipts and WhatsApp sharing. */
export function buildReceiptContextSummary(input: {
  sectionName: string;
  orderType?: string;
  orderRef?: string;
  priceTier?: string;
}): string {
  const parts: string[] = [];
  if (input.sectionName.trim()) parts.push(input.sectionName.trim());
  if (input.orderType?.trim()) parts.push(input.orderType.trim());
  if (input.priceTier?.trim() && input.priceTier !== "تجزئة") parts.push(`تسعير: ${input.priceTier.trim()}`);
  if (input.orderRef?.trim()) parts.push(input.orderRef.trim());
  return parts.join(" · ");
}

export function getCoveredActivityIds(): string[] {
  return ALL_BUSINESS_PROFILE_LIST.map((p) => p.id);
}

export { SECTION_TAILOR_SPECS };
