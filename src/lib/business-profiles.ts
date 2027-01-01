import {
  BUSINESS_SECTORS,
  BUSINESS_SECTOR_LIST,
  CORE_ENGINES,
  CORE_ENGINE_LIST,
  type BusinessSectorId,
  type CoreEngineId,
  type ProfileIconKey,
} from "./business-sectors";

export {
  BUSINESS_SECTORS,
  BUSINESS_SECTOR_LIST,
  CORE_ENGINES,
  CORE_ENGINE_LIST,
  type BusinessSectorId,
  type CoreEngineId,
  type ProfileIconKey,
};

/** Legacy core IDs preserved identically alongside the full 52-activity catalog. */
export type CoreBusinessProfileId =
  | "pharmacy"
  | "grocery"
  | "restaurant"
  | "power_station"
  | "gas_station"
  | "water_station"
  | "general_trade"
  | "custom";

export type BusinessProfileId = CoreBusinessProfileId | (string & {});

export interface FeatureFlags {
  inventory: boolean;
  expiryDates: boolean;
  batchNumbers: boolean;
  barcode: boolean;
  tables: boolean;
  kitchenOrders: boolean;
  meterReadings: boolean;
  operatingHours: boolean;
  cylinderTracking: boolean;
  meteringDimensions: boolean;
  serialNumbers: boolean;
  warranty: boolean;
  variants: boolean;
  appointments: boolean;
  pos: boolean;
  manufacturing: boolean;
  quotes: boolean;
  payroll: boolean;
  scaleBarcode: boolean;
  sellByAmount: boolean;
  wasteTracking: boolean;
  disassembly: boolean;
  dailyMarketCycle: boolean;
  quickPriceBoard: boolean;
  loyaltyOffers: boolean;
  repSettlement: boolean;
  insuranceBilling: boolean;
  doctorCommissions: boolean;
  labPackages: boolean;
  opticalRx: boolean;
  coldChainDevices: boolean;
  diningTablesKds: boolean;
  cafeModifiers: boolean;
  hotelRoomsFolio: boolean;
  eventHallContracts: boolean;
  waterPumpPartners: boolean;
  powerLossBilling: boolean;
  fuelPumpsTanks: boolean;
  gasCylindersCustody: boolean;
  solarBundlesScrap: boolean;
  // Sector 5: Construction, Contracting & Workshops
  materialsTripsPartial: boolean;
  plumbingPaintTint: boolean;
  workshopDimensionsJobs: boolean;
  ceramicCartonsShade: boolean;
  contractingBoqCustody: boolean;
  // Sector 6: Auto & Transport
  autoPartsFitment: boolean;
  autoJobCards: boolean;
  carFleetRental: boolean;
  transportWaybills: boolean;
  // Sector 7: Fashion & Personal Care
  fashionVariantsExchange: boolean;
  fabricRollsRemnants: boolean;
  tailoringMeasurementsJobs: boolean;
  perfumeCompoundingTesters: boolean;
  goldLivePricingScrap: boolean;
  salonServicesCommissions: boolean;
  // Sector 8: Tech, Telecom, Stationery & Media
  mobileImeiRepair: boolean;
  pcBuildsQuotes: boolean;
  wifiVouchersPos: boolean;
  stationeryCopierPress: boolean;
  adMeteringStudio: boolean;
  // Sector 9: Furniture, Home Appliances & Housewares
  furnitureCustomOrders: boolean;
  applianceSerialDelivery: boolean;
  housewareSetSplitting: boolean;
  // Sector 10: Agriculture, Poultry & Livestock
  agriSuppliesSeasonal: boolean;
  poultryFlockFcr: boolean;
  livestockAuctionCrates: boolean;
  // Sector 11: General Trade & Services
  vanSalesPriceTiers: boolean;
  laundryCarWashTickets: boolean;
  realEstateOwnerBroker: boolean;
  schoolGuardianCourses: boolean;
  customProfileWizard: boolean;
}

export type FeatureKey = keyof FeatureFlags;

export interface BusinessLabels {
  customer: string;
  customers: string;
  supplier: string;
  suppliers: string;
  item: string;
  items: string;
  saleInvoice: string;
  saleInvoices: string;
  purchaseInvoice: string;
  purchaseInvoices: string;
  warehouse: string;
  warehouses: string;
  pos: string;
  inventory: string;
  metering: string;
  dashboardSubtitle: string;
}

export interface FeatureMeta {
  key: FeatureKey;
  title: string;
  shortLabel: string;
  description: string;
  category: "المخزون والأصناف" | "البيع والتشغيل" | "العدادات والمحطات" | "السيريال والخدمات" | "الإدارة";
}

export const FEATURE_META: FeatureMeta[] = [
  { key: "inventory", title: "إدارة المخزون والمستودعات", shortLabel: "المخزون", description: "تتبع الأرصدة والتحويلات والتسويات المخزنية والأصناف.", category: "المخزون والأصناف" },
  { key: "barcode", title: "الباركود وتعدد الوحدات", shortLabel: "الباركود", description: "البحث السريع والمسح الضوئي وطباعة ملصقات الأصناف.", category: "المخزون والأصناف" },
  { key: "expiryDates", title: "تواريخ الصلاحية والانتهاء", shortLabel: "تواريخ الانتهاء", description: "متابعة صلاحية الأدوية والمنتجات الغذائية والتنبيه قبل الانتهاء.", category: "المخزون والأصناف" },
  { key: "batchNumbers", title: "أرقام التشغيلات والدفعات", shortLabel: "التشغيلة", description: "ربط الكميات برقم التشغيلة/الدفعة وتاريخ الإنتاج.", category: "المخزون والأصناف" },
  { key: "variants", title: "الألوان والمقاسات والعيارات", shortLabel: "ألوان ومقاسات", description: "مصفوفة المقاسات والألوان والأحجام والعيارات للأصناف.", category: "المخزون والأصناف" },
  { key: "pos", title: "نقطة البيع والكاشير (POS)", shortLabel: "نقطة البيع", description: "شاشة بيع سريعة بالورديات والطباعة الحرارية اليومية.", category: "البيع والتشغيل" },
  { key: "tables", title: "الطاولات وطلبات الصالة", shortLabel: "الطاولات", description: "تنظيم طلبات الصالة والسفري والتوصيل في المطاعم والمقاهي.", category: "البيع والتشغيل" },
  { key: "kitchenOrders", title: "شاشة المطبخ والإضافات", shortLabel: "شاشة المطبخ", description: "إرسال الطلبات والإضافات مباشرة لقسم التحضير.", category: "البيع والتشغيل" },
  { key: "quotes", title: "عروض الأسعار والطلبيات", shortLabel: "عروض الأسعار", description: "إصدار عروض الأسعار والطلبيات وتحويلها لفواتير بيع مباشرة.", category: "البيع والتشغيل" },
  { key: "manufacturing", title: "التصنيع وقوائم المواد (BOM)", shortLabel: "التصنيع والوصفات", description: "تجميع الوصفات والخلطات وأوامر الإنتاج وتحويل المواد الخام.", category: "البيع والتشغيل" },
  { key: "meteringDimensions", title: "التمتير والمقاسات والأبعاد", shortLabel: "التمتير والمقاسات", description: "حساب الطول × العرض × العدد والمساحات المربعة والفوترة.", category: "العدادات والمحطات" },
  { key: "meterReadings", title: "قراءات العدادات والاشتراكات", shortLabel: "قراءات العدادات", description: "تسجيل القراءة السابقة والحالية واحتساب الاستهلاك للمحطات.", category: "العدادات والمحطات" },
  { key: "operatingHours", title: "ساعات التشغيل والوقود", shortLabel: "ساعات التشغيل", description: "مراقبة ساعات عمل المولدات والمضخات والآبار ومعدل الاستهلاك.", category: "العدادات والمحطات" },
  { key: "cylinderTracking", title: "تتبع الأسطوانات والعبوات", shortLabel: "تتبع الأسطوانات", description: "متابعة رصيد الأسطوانات المملوءة والفارغة والعهد لدى العملاء.", category: "العدادات والمحطات" },
  { key: "serialNumbers", title: "الأرقام التسلسلية (IMEI / Serial)", shortLabel: "سيريال / IMEI", description: "تتبع كل قطعة برقمها التسلسلي أو رقم الشاصي أو القطعة.", category: "السيريال والخدمات" },
  { key: "warranty", title: "الضمان واستلام الصيانة", shortLabel: "الضمان والصيانة", description: "تسجيل فترات الضمان وتذاكر الصيانة ومواعيد التسليم.", category: "السيريال والخدمات" },
  { key: "appointments", title: "الحجوزات والمواعيد والعربون", shortLabel: "المواعيد والعربون", description: "حجز المواعيد والغرف والقاعات واستلام العربون والدفعات.", category: "السيريال والخدمات" },
  { key: "scaleBarcode", title: "باركود الميزان الإلكتروني", shortLabel: "باركود الميزان", description: "قراءة باركود الميزان المدمج بالوزن أو السعر داخل الكاشير.", category: "البيع والتشغيل" },
  { key: "sellByAmount", title: "البيع بالمبلغ أو الوزن", shortLabel: "بيع بالمبلغ", description: "إدخال المبلغ لحساب الوزن تلقائياً أو العكس في الكاشير.", category: "البيع والتشغيل" },
  { key: "quickPriceBoard", title: "تحديث الأسعار اليومي السريع", shortLabel: "تحديث الأسعار", description: "تعديل أسعار البيع الصباحية لجميع الأصناف من شاشة واحدة.", category: "المخزون والأصناف" },
  { key: "wasteTracking", title: "سند التالف والهالك والبايت", shortLabel: "التالف والبايت", description: "خصم التوالف اليومية وتحميلها على خسائر المخزون.", category: "المخزون والأصناف" },
  { key: "disassembly", title: "التفكيك وتقطيع الذبيحة", shortLabel: "التفكيك", description: "تفكيك صنف رئيسي إلى عدة قطع مع احتساب نسبة الفاقد والتكلفة.", category: "المخزون والأصناف" },
  { key: "loyaltyOffers", title: "العروض ونقاط الولاء", shortLabel: "العروض والولاء", description: "حساب عروض الكمية (اشترِ 2 واحصل على 1) ونقاط الولاء.", category: "البيع والتشغيل" },
  { key: "repSettlement", title: "تسوية المناديب والموزعين", shortLabel: "المناديب", description: "تسليم صباحي وتسوية المبيعات والبايت والعمولات مساءً.", category: "الإدارة" },
  { key: "dailyMarketCycle", title: "الدورة اليومية والتصفية بالعمولة", shortLabel: "دورة السوق", description: "تصفية يومية للموردين مع العمولة والمصاريف المشتركة (القات والأسواق).", category: "البيع والتشغيل" },
  { key: "insuranceBilling", title: "التأمين الطبي والبدائل وFEFO", shortLabel: "التأمين والبدائل", description: "صرف FEFO للأقرب انتهاءً، بدائل المادة الفعالة، فصل تحمل المريض والتأمين، وبونص الجملة.", category: "المخزون والأصناف" },
  { key: "doctorCommissions", title: "العيادات ونسب الأطباء والأقساط", shortLabel: "نسب الأطباء", description: "ملفات المرضى، دور الانتظار، خطط العلاج المقسطة، واحتساب نسب الأطباء.", category: "السيريال والخدمات" },
  { key: "labPackages", title: "الفحوصات والباقات والمحاليل", shortLabel: "المختبر والمحاليل", description: "القيم المرجعية، باقات التحاليل، تتبع العينات، واستهلاك المحاليل.", category: "السيريال والخدمات" },
  { key: "opticalRx", title: "مقاسات النظر وتفصيل النظارات", shortLabel: "مقاسات النظر", description: "وصفة العين OD/OS، أوامر تفصيل العدسات والعربون وحالة الورشة.", category: "السيريال والخدمات" },
  { key: "coldChainDevices", title: "سلسلة التبريد وضمان الأجهزة", shortLabel: "التبريد والضمان", description: "متابعة حرارة اللقاحات والمستهلكات، والأرقام التسلسلية وضمان الأجهزة الطبية.", category: "السيريال والخدمات" },
  { key: "diningTablesKds", title: "الطاولات وشاشة المطبخ والتوصيل", shortLabel: "الطاولات وKDS", description: "خريطة الطاولات، دمج/نقل/تقسيم الفاتورة، شاشة المطبخ KDS، وطلبات التوصيل.", category: "البيع والتشغيل" },
  { key: "cafeModifiers", title: "أحجام المشروبات والخلطات والولاء", shortLabel: "إضافات الكافيه", description: "متغيرات الحجم والحليب والإضافات، عروض الكومبو، وتالف الفواكه وبطاقة الولاء.", category: "البيع والتشغيل" },
  { key: "hotelRoomsFolio", title: "الغرف والنزلاء والفاتورة المفتوحة", shortLabel: "إدارة الغرف", description: "خريطة الغرف، تسجيل الدخول والخروج، التأمين المسترد، الفاتورة المفتوحة ونسبة الإشغال.", category: "السيريال والخدمات" },
  { key: "eventHallContracts", title: "عقود القاعات والفترات والأقساط", shortLabel: "عقود القاعات", description: "منع الحجز المزدوج بالفترات، الباقات الإضافية، العربون والأقساط ومصاريف كل حفل.", category: "السيريال والخدمات" },
  { key: "waterPumpPartners", title: "جلسات الضخ وخصم الغيوم والشركاء", shortLabel: "الضخ والشركاء", description: "ساعات الضخ (ديزل/شمسي/هجين)، خصم الغيوم، عدادات الشرب، وتوزيع أرباح الشركاء.", category: "العدادات والمحطات" },
  { key: "powerLossBilling", title: "الخطوط والفاقد الكهربائي والديزل", shortLabel: "فاقد الكهرباء", description: "تقسيم الخطوط، كروت الشحن، حساب نسبة الفاقد، وتكلفة الكيلووات.", category: "العدادات والمحطات" },
  { key: "fuelPumpsTanks", title: "الطرمبات والخزانات والبونات", shortLabel: "الطرمبات والخزانات", description: "قراءات عدادات الطرمبات، قياس المسطرة وفارق التبخر، ودفاتر البونات الآجلة.", category: "العدادات والمحطات" },
  { key: "gasCylindersCustody", title: "الأسطوانات والعهدة المزدوجة", shortLabel: "عهدة الأسطوانات", description: "رصيد ممتلئ/فارغ/تالف، عهدة الزبائن والموزعين، وتحميل وتصفية سيارات التوزيع.", category: "العدادات والمحطات" },
  { key: "solarBundlesScrap", title: "سيريال المنظومات والسكراب والتركيب", shortLabel: "المنظومات والسكراب", description: "الضمان بالسيريال، عروض المنظومات المجمعة، استبدال البطاريات القديمة (الرجيع).", category: "السيريال والخدمات" },
  { key: "materialsTripsPartial", title: "القلابات والنقلات والتسليم الجزئي", shortLabel: "القلابات والتسليم", description: "حسابات السائقين والآليات، الديزل والصيانة، وتسليم الكميات المدفوعة على دفعات.", category: "البيع والتشغيل" },
  { key: "plumbingPaintTint", title: "تلوين الدهانات وحسابات الفنيين", shortLabel: "الدهانات والفنيون", description: "خلط الأساس والصبغات مع كود اللون، فواتير المشاريع، مرتجعات الزائد وعمولات الفنيين.", category: "المخزون والأصناف" },
  { key: "workshopDimensionsJobs", title: "تمتير الورش ومراحل التصنيع", shortLabel: "الورش والمقاسات", description: "حساب الطول × العرض، أوامر تشغيل الورشة ومراحلها، العربون، وصافي ربح الشغلانة.", category: "السيريال والخدمات" },
  { key: "ceramicCartonsShade", title: "التحويل لكراتين والطبعة والهالك", shortLabel: "الكراتين والطبعة", description: "تحويل م² إلى كراتين كاملة، تتبع رقم الطبعة/التون، سند الكسر وأجور القص.", category: "المخزون والأصناف" },
  { key: "contractingBoqCustody", title: "المشاريع والمستخلصات وعُهد المهندسين", shortLabel: "المستخلصات والعهد", description: "ربحية المشاريع، مستخلصات الإنجاز وضمان الأعمال، وتصفية عهد المهندسين.", category: "الإدارة" },
  { key: "autoPartsFitment", title: "أرقام القطع والتوافقية والبدائل", shortLabel: "قطع الغيار والبدائل", description: "البحث برقم OEM أو موديل السيارة، مقارنة البدائل، وموقع الممر/الرف والضمان.", category: "المخزون والأصناف" },
  { key: "autoJobCards", title: "كروت الصيانة ونسب الفنيين", shortLabel: "كروت الصيانة", description: "كروت العمل برقم اللوحة والعداد، فصل القطع عن أجور اليد، ونسبة الميكانيكي.", category: "السيريال والخدمات" },
  { key: "carFleetRental", title: "المركبات والوساطة والأقساط والتأجير", shortLabel: "المعارض والتأجير", description: "تكلفة السيارة بالشاصي، البيع بالعمولة والأقساط، وعقود الإيجار والعداد.", category: "السيريال والخدمات" },
  { key: "transportWaybills", title: "بوالص الشحن والتذاكر وتصفية الرحلة", shortLabel: "الشحن والرحلات", description: "بوالص الطرود ومقاصة الفروع، حجز مقاعد الباصات، وصافي ربح الرحلة.", category: "البيع والتشغيل" },
  { key: "fashionVariantsExchange", title: "مصفوفة المقاسات والألوان والاستبدال", shortLabel: "المتغيرات والاستبدال", description: "توليد باركود مستقل لكل مقاس ولون، طباعة Hang Tags، الاستبدال المباشر وتصفيات المواسم.", category: "المخزون والأصناف" },
  { key: "fabricRollsRemnants", title: "طاقات الأقمشة والفضلات والأمتار", shortLabel: "الطاقات والفضلات", description: "الشراء باللفة والبيع بالكسور العشرية، تتبع رقم اللوت، وتحويل القصاصات لقسم الفضلات.", category: "المخزون والأصناف" },
  { key: "tailoringMeasurementsJobs", title: "قياسات الخياطة وتذاكر العمل والأجور", shortLabel: "القياسات والتفصيل", description: "ملف قياسات دائم، تذكرة عميل وورشة، مراحل التفصيل، وأجور الخياطين بالقطعة.", category: "السيريال والخدمات" },
  { key: "perfumeCompoundingTesters", title: "تركيب العطور والتستر والصلاحية", shortLabel: "التركيب والتستر", description: "خصم الزيوت والكحول والزجاجة بالمل، توليفات الزبائن، وسند التستر كمصروف تسويقي.", category: "المخزون والأصناف" },
  { key: "goldLivePricingScrap", title: "التسعير اللحظي للذهب والكسر والجرد الموحّد", shortLabel: "الذهب والكسر", description: "تحديث سعر الجرام اليومي للعيارات، استبدال الذهب الكسر، والجرد بمكافئ عيار 21/24.", category: "البيع والتشغيل" },
  { key: "salonServicesCommissions", title: "خدمات الصالون ونسب الكادر والحجوزات", shortLabel: "خدمات ونسب الصالون", description: "فوترة سريعة للخدمات والباقات، توزيع النسب لعدة موظفين، حجوزات العربون والمستهلكات.", category: "السيريال والخدمات" },
  { key: "mobileImeiRepair", title: "سيريال الجوالات والاستبدال والصيانة والشحن", shortLabel: "IMEI وصيانة وشحن", description: "إجبارية IMEI والضمان، استبدال المستعمل ببيانات البائع، تذاكر الصيانة، وشرائح الرصيد.", category: "السيريال والخدمات" },
  { key: "pcBuildsQuotes", title: "تجميعات الكمبيوتر والصيانة وعروض الشركات", shortLabel: "تجميعات وعروض", description: "تجميع قطع PC بسيريال مستقل لكل قطعة، عقود صيانة الشبكات، وعروض أسعار رسمية.", category: "السيريال والخدمات" },
  { key: "wifiVouchersPos", title: "كروت Wi-Fi ونقاط البيع والمشتركين", shortLabel: "كروت Wi-Fi وموزعين", description: "دفعات الكروت بالسيريال، تصفية البقالات بالعمولة، تنبيهات المشتركين، ومصاريف الأبراج.", category: "العدادات والمحطات" },
  { key: "stationeryCopierPress", title: "الباقات المدرسية وعداد التصوير والمطابع", shortLabel: "قرطاسية وعداد تصوير", description: "تعدد الوحدات والباقات المدرسية، مطابقة عداد التصوير مع الصندوق، وأوامر المطابع.", category: "البيع والتشغيل" },
  { key: "adMeteringStudio", title: "تمتير اللوحات وحجوزات استوديوهات التصوير", shortLabel: "دعاية واستوديو", description: "حساب مساحة البنرات واللوحات ورولات الخامات، ومواعيد المصورين والعربون والتسليم.", category: "البيع والتشغيل" },
  { key: "furnitureCustomOrders", title: "طلبيات تفصيل الأثاث والأبعاد والعربون", shortLabel: "تفصيل وأبعاد", description: "حساب المساحة والأطوال للمجالس والسجاد، جدول الدفعات والعربون، ومراحل الإنتاج والتركيب.", category: "البيع والتشغيل" },
  { key: "applianceSerialDelivery", title: "سيريال الأجهزة والضمان والتوصيل والتركيب", shortLabel: "سيريال وتوصيل", description: "تتبع السيريال الإلزامي وتاريخ انتهاء الضمان، جدولة التوصيل والتركيب، وخطة التقسيط.", category: "السيريال والخدمات" },
  { key: "housewareSetSplitting", title: "تفكيك أطقم الأدوات المنزلية والوحدات", shortLabel: "تفكيك الأطقم", description: "فتح الأطقم وتحويلها لقطع مفردة بتوزيع عادل للتكلفة حسب القيمة البيعية وتسجيل الكسر.", category: "المخزون والأصناف" },
  { key: "agriSuppliesSeasonal", title: "المبيدات والبدائل وديون الموسم", shortLabel: "مبيدات ومواسم", description: "المادة الفعالة، الآفة، فترة الأمان، تشغيلات البذور، وجدولة الديون حتى الحصاد.", category: "المخزون والأصناف" },
  { key: "poultryFlockFcr", title: "دورات الدواجن والنافق ومعامل FCR", shortLabel: "دورات الدواجن", description: "تكاليف الدورة المستقلة، النافق اليومي، معامل التحويل الغذائي، وإنتاج البيض.", category: "البيع والتشغيل" },
  { key: "livestockAuctionCrates", title: "قطعان المواشي والدلالة وعهدة الصناديق", shortLabel: "مواشي ودلالة", description: "تكلفة الرأس الفعلية، المواليد والنافق، تصفية المزارعين بالعمولة، وعهدة الصناديق.", category: "البيع والتشغيل" },
  { key: "vanSalesPriceTiers", title: "سيارات التوزيع وشرائح التسعير والبونص", shortLabel: "المناديب والجملة", description: "سندات التحميل وتصفية العهدة، التحويلات المخزنية، 4 شرائح تسعير، فروق العملة، البونص، وعمولة المندوب.", category: "البيع والتشغيل" },
  { key: "laundryCarWashTickets", title: "تذاكر المغاسل والباقات وغسيل السيارات", shortLabel: "مغاسل وسيارات", description: "تذاكر الملابس المرقمة بمراحلها والرفوف والباقات، وتسعير السيارات باللمس وعمولة العامل.", category: "السيريال والخدمات" },
  { key: "realEstateOwnerBroker", title: "العقارات وتصفية الملاك والسمسرة", shortLabel: "عقارات وسمسرة", description: "عقود الإيجار وتوليد الاستحقاق، المصاريف المشتركة، تصفية المالك، وتقاسم عمولة السمسرة.", category: "السيريال والخدمات" },
  { key: "schoolGuardianCourses", title: "حسابات أولياء الأمور والأقساط والدورات", shortLabel: "مدارس ومعاهد", description: "ربط الإخوة بولي الأمر، الخصومات والأقساط الدراسية، وحصص المدربين بالمعاهد.", category: "السيريال والخدمات" },
  { key: "customProfileWizard", title: "معالج تهيئة النشاط المخصص", shortLabel: "المعالج المخصص", description: "6 أسئلة ذكية لتفعيل الأنماط التشغيلية وتخصيص مسميات النظام مباشرة.", category: "الإدارة" },
  { key: "payroll", title: "الموظفون والرواتب", shortLabel: "الرواتب", description: "إدارة الموظفين ومسيّر الرواتب الشهرية والعمولات.", category: "الإدارة" },
];

export const LABEL_FIELDS: { key: keyof BusinessLabels; label: string; group: "الأطراف" | "الأصناف والمخازن" | "الفواتير" | "الأقسام" }[] = [
  { key: "customer", label: "مفرد العميل", group: "الأطراف" },
  { key: "customers", label: "جمع العملاء", group: "الأطراف" },
  { key: "supplier", label: "مفرد المورد", group: "الأطراف" },
  { key: "suppliers", label: "جمع الموردين", group: "الأطراف" },
  { key: "item", label: "مفرد الصنف", group: "الأصناف والمخازن" },
  { key: "items", label: "جمع الأصناف", group: "الأصناف والمخازن" },
  { key: "warehouse", label: "مفرد المخزن", group: "الأصناف والمخازن" },
  { key: "warehouses", label: "جمع المخازن", group: "الأصناف والمخازن" },
  { key: "saleInvoice", label: "مفرد فاتورة البيع", group: "الفواتير" },
  { key: "saleInvoices", label: "جمع فواتير المبيعات", group: "الفواتير" },
  { key: "purchaseInvoice", label: "مفرد فاتورة الشراء", group: "الفواتير" },
  { key: "purchaseInvoices", label: "جمع فواتير المشتريات", group: "الفواتير" },
  { key: "pos", label: "مسمى نقطة البيع", group: "الأقسام" },
  { key: "inventory", label: "مسمى المخزون", group: "الأقسام" },
  { key: "metering", label: "مسمى التمتير / العدادات", group: "الأقسام" },
];

export const BASE_FEATURES: FeatureFlags = {
  inventory: false,
  expiryDates: false,
  batchNumbers: false,
  barcode: false,
  tables: false,
  kitchenOrders: false,
  meterReadings: false,
  operatingHours: false,
  cylinderTracking: false,
  meteringDimensions: false,
  serialNumbers: false,
  warranty: false,
  variants: false,
  appointments: false,
  pos: false,
  manufacturing: false,
  quotes: false,
  payroll: true,
  scaleBarcode: false,
  sellByAmount: false,
  wasteTracking: false,
  disassembly: false,
  dailyMarketCycle: false,
  quickPriceBoard: false,
  loyaltyOffers: false,
  repSettlement: false,
  insuranceBilling: false,
  doctorCommissions: false,
  labPackages: false,
  opticalRx: false,
  coldChainDevices: false,
  diningTablesKds: false,
  cafeModifiers: false,
  hotelRoomsFolio: false,
  eventHallContracts: false,
  waterPumpPartners: false,
  powerLossBilling: false,
  fuelPumpsTanks: false,
  gasCylindersCustody: false,
  solarBundlesScrap: false,
  materialsTripsPartial: false,
  plumbingPaintTint: false,
  workshopDimensionsJobs: false,
  ceramicCartonsShade: false,
  contractingBoqCustody: false,
  autoPartsFitment: false,
  autoJobCards: false,
  carFleetRental: false,
  transportWaybills: false,
  fashionVariantsExchange: false,
  fabricRollsRemnants: false,
  tailoringMeasurementsJobs: false,
  perfumeCompoundingTesters: false,
  goldLivePricingScrap: false,
  salonServicesCommissions: false,
  mobileImeiRepair: false,
  pcBuildsQuotes: false,
  wifiVouchersPos: false,
  stationeryCopierPress: false,
  adMeteringStudio: false,
  furnitureCustomOrders: false,
  applianceSerialDelivery: false,
  housewareSetSplitting: false,
  agriSuppliesSeasonal: false,
  poultryFlockFcr: false,
  livestockAuctionCrates: false,
  vanSalesPriceTiers: false,
  laundryCarWashTickets: false,
  realEstateOwnerBroker: false,
  schoolGuardianCourses: false,
  customProfileWizard: false,
};

export const BASE_LABELS: BusinessLabels = {
  customer: "عميل",
  customers: "العملاء",
  supplier: "مورد",
  suppliers: "الموردون",
  item: "صنف",
  items: "الأصناف",
  saleInvoice: "فاتورة بيع",
  saleInvoices: "فواتير المبيعات",
  purchaseInvoice: "فاتورة شراء",
  purchaseInvoices: "فواتير المشتريات",
  warehouse: "مستودع",
  warehouses: "المخازن والمستودعات",
  pos: "نقطة البيع (POS)",
  inventory: "المخزون والمستودعات",
  metering: "التمتير والمقاسات",
  dashboardSubtitle: "نظام الإدارة المالية والمحاسبية المتكامل",
};

export interface BusinessProfileTemplate {
  id: BusinessProfileId;
  sectorId: BusinessSectorId;
  sectorName: string;
  name: string;
  tagline: string;
  description: string;
  highlights: string[];
  icon: ProfileIconKey;
  gradient: string;
  edgeColor: string;
  glowColor: string;
  badgeText: string;
  coreEngines: CoreEngineId[];
  features: FeatureFlags;
  labels: BusinessLabels;
  quickActionIds: string[];
  defaultUnits: string[];
  expenseCategories: string[];
}

export interface StoredBusinessProfile {
  profileId: BusinessProfileId;
  configured: boolean;
  featureOverrides?: Partial<FeatureFlags>;
  labelOverrides?: Partial<BusinessLabels>;
  updatedAt: string;
}

export interface ResolvedBusinessProfile extends BusinessProfileTemplate {
  configured: boolean;
  featureOverrides: Partial<FeatureFlags>;
  labelOverrides: Partial<BusinessLabels>;
}

export function buildFeaturesFromEngines(
  engines: CoreEngineId[],
  overrides?: Partial<FeatureFlags>,
): FeatureFlags {
  const next: FeatureFlags = { ...BASE_FEATURES };
  for (const engineId of engines) {
    const meta = CORE_ENGINES[engineId];
    if (!meta) continue;
    for (const key of meta.enablesFeatures as FeatureKey[]) {
      next[key] = true;
    }
  }
  return { ...next, ...(overrides ?? {}) };
}

export function buildCustomQuickActions(features: FeatureFlags): string[] {
  const picks: string[] = [];
  const push = (id: string) => {
    if (!picks.includes(id) && picks.length < 9) picks.push(id);
  };
  if (features.pos) push("pos");
  if (features.meterReadings || features.meteringDimensions) push("metering");
  push("sale-modal");
  push("purchase-modal");
  push("receipt-modal");
  push("payment-modal");
  if (features.inventory) push("inventory");
  if (features.quotes) push("quotes");
  if (features.payroll) push("payroll");
  push("parties");
  push("cash-banks");
  push("simple-entry");
  push("journal-modal");
  push("audit-tools");
  push("reports");
  return picks.slice(0, 9);
}

interface ActivityInput {
  id: BusinessProfileId;
  sectorId: BusinessSectorId;
  name: string;
  tagline: string;
  description: string;
  highlights: string[];
  icon: ProfileIconKey;
  coreEngines: CoreEngineId[];
  features?: Partial<FeatureFlags>;
  labels?: Partial<BusinessLabels>;
  quickActionIds?: string[];
  defaultUnits: string[];
  expenseCategories: string[];
  badgeText?: string;
}

function defineActivity(input: ActivityInput): BusinessProfileTemplate {
  const sector = BUSINESS_SECTORS[input.sectorId];
  const features = buildFeaturesFromEngines(input.coreEngines, input.features);
  const labels: BusinessLabels = { ...BASE_LABELS, ...(input.labels ?? {}) };
  const quickActionIds = input.quickActionIds ?? buildCustomQuickActions(features);
  const badgeText =
    input.badgeText ??
    input.coreEngines
      .slice(0, 2)
      .map((e) => CORE_ENGINES[e].shortLabel)
      .join(" + ");

  return {
    id: input.id,
    sectorId: input.sectorId,
    sectorName: sector.shortName,
    name: input.name,
    tagline: input.tagline,
    description: input.description,
    highlights: input.highlights,
    icon: input.icon,
    gradient: sector.gradient,
    edgeColor: sector.edgeColor,
    glowColor: sector.glowColor,
    badgeText: badgeText || "عام ومتكامل",
    coreEngines: input.coreEngines,
    features,
    labels,
    quickActionIds,
    defaultUnits: input.defaultUnits,
    expenseCategories: input.expenseCategories,
  };
}

export const ALL_BUSINESS_PROFILE_LIST: BusinessProfileTemplate[] = [
  // =========================================================================
  // 1. قطاع التجزئة والتموين والغذائيات (7 أنشطة)
  // =========================================================================
  defineActivity({
    id: "grocery",
    sectorId: "retail_food",
    name: "البقالات والتموينات",
    tagline: "تجزئة سريعة وبيع آجل",
    description: "باركود، تعدد وحدات (حبة/كرتون)، بيع بالوزن والمبلغ، تحديث أسعار يومي، بيع آجل للزبائن، ومتابعة الصلاحية.",
    highlights: ["باركود وميزان", "تعدد وحدات", "بيع آجل وصلاحية"],
    icon: "shopping-basket",
    coreEngines: ["retail_fast", "expiry_batches"],
    features: {
      wasteTracking: true,
      quickPriceBoard: true,
      scaleBarcode: true,
      sellByAmount: true,
      loyaltyOffers: false,
    },
    badgeText: "باركود + كاشير",
    labels: {
      customers: "العملاء وحسابات الآجل",
      item: "منتج / سلعة",
      items: "المنتجات والباركود",
      pos: "نقطة البيع والكاشير",
      inventory: "المخزون والجرد",
      dashboardSubtitle: "نظام محاسبة البقالات والتموينات",
    },
    quickActionIds: ["pos", "sale-modal", "purchase-modal", "receipt-modal", "payment-modal", "inventory", "audit-tools", "cash-banks", "reports"],
    defaultUnits: ["حبة", "كرتون", "درزن", "كيلو", "باكيت", "شدة", "كيس", "علبة", "لتر", "قارورة", "جرام", "صندوق"],
    expenseCategories: ["إيجار المحل", "رواتب العمال", "كهرباء وثلاجات", "أكياس وتغليف", "نقل وتنزيل", "توالف ونقص جرد", "صيانة ثلاجات", "مصاريف توصيل"],
  }),
  defineActivity({
    id: "supermarket",
    sectorId: "retail_food",
    name: "السوبرماركت والمولات",
    tagline: "نقاط بيع سريعة وجرد مستمر",
    description: "ورديات كاشير متعددة، عروض وخصومات، جرد مستمر، وصلاحية تشغيلات.",
    highlights: ["نقاط بيع سريعة", "عروض وخصومات", "جرد مستمر"],
    icon: "store",
    coreEngines: ["retail_fast", "expiry_batches"],
    features: { quotes: true, scaleBarcode: true, loyaltyOffers: true, wasteTracking: true },
    labels: {
      item: "سلعة / منتج",
      items: "الأصناف والباركود",
      pos: "كاشير السوبرماركت (POS)",
      warehouses: "المخازن والفروع",
    },
    defaultUnits: ["حبة", "كرتون", "باكيت", "عبوة", "كيلو", "لتر", "شدة"],
    expenseCategories: ["إيجار المول", "رواتب الكاشيرية", "كهرباء ومولدات", "دعاية وعروض", "توالف ومنتهي الصلاحية", "نظافة وحراسة"],
  }),
  defineActivity({
    id: "produce",
    sectorId: "retail_food",
    name: "محلات الخضار والفواكه",
    tagline: "بيع بالوزن ومشتريات يومية",
    description: "البيع بالكيلو والسلة، متابعة التالف اليومي، والمشتريات اليومية من السوق.",
    highlights: ["البيع بالوزن", "تالف يومي", "مشتريات سوق يومية"],
    icon: "leaf",
    coreEngines: ["retail_fast", "expiry_batches"],
    features: { barcode: false, sellByAmount: true, quickPriceBoard: true, wasteTracking: true },
    labels: {
      customer: "زبون",
      customers: "الزبائن والمطاعم",
      supplier: "مزارع / سوق",
      suppliers: "المزارعون والموردون",
      item: "صنف طازج",
      items: "الخضار والفواكه",
      inventory: "المخزون والتالف اليومي",
    },
    defaultUnits: ["كيلو", "نصف كيلو", "سلة", "صندوق", "ربطة", "كيس", "حبة"],
    expenseCategories: ["مواصلات ونقل سوق", "تالف يومي", "إيجار المحل", "أكياس وعبوات", "أجور عمال", "تبريد وكهرباء"],
  }),
  defineActivity({
    id: "butchery",
    sectorId: "retail_food",
    name: "الملاحم والدواجن والأسماك",
    tagline: "ميزان وتقطيع وجرد يومي",
    description: "البيع بالميزان، تجهيز وتقطيع، وصفات تحضير، وجرد يومي سريع.",
    highlights: ["ميزان", "تقطيع وتجهيز", "جرد يومي"],
    icon: "beef",
    coreEngines: ["retail_fast", "expiry_batches"],
    features: { manufacturing: true, disassembly: true, sellByAmount: true, scaleBarcode: true, wasteTracking: true },
    labels: {
      item: "نوع لحم / دجاج / سمك",
      items: "الأصناف والوزن",
      pos: "كاشير الميزان (POS)",
      inventory: "الثلاجات والجرد اليومي",
    },
    defaultUnits: ["كيلو", "نصف كيلو", "حبة", "ذبيحة", "صندوق", "طبق"],
    expenseCategories: ["كهرباء وتبريد", "ثلج ومواد تغليف", "ذبح ونقل", "إيجار المحل", "رواتب الجزارين", "نظافة وتعقيم"],
  }),
  defineActivity({
    id: "bakery",
    sectorId: "retail_food",
    name: "المخابز والأفران والحلويات",
    tagline: "إنتاج يومي وتوزيع مندوبين",
    description: "مواد خام (دقيق/سكر/زيت)، وصفات إنتاج يومية (BOM)، وتوزيع للمندوبين.",
    highlights: ["مواد خام", "إنتاج يومي", "توزيع للمندوبين"],
    icon: "croissant",
    coreEngines: ["retail_fast", "expiry_batches", "restaurant_orders"],
    features: { tables: false, kitchenOrders: false, manufacturing: true, repSettlement: true, wasteTracking: true, appointments: true },
    labels: {
      customers: "العملاء والمندوبون",
      item: "منتج مخبوز / خام",
      items: "المخبوزات والمواد الخام",
      inventory: "مخزون الدقيق والمنتجات",
    },
    defaultUnits: ["حبة", "صحن", "كيلو", "شوال", "كرتون", "علبة", "صاج"],
    expenseCategories: ["دقيق ومواد خام", "غاز وكهرباء الأفران", "رواتب الخبازين", "علب وكراتين تغليف", "مصاريف توزيع", "توالف مرتجعات"],
  }),
  defineActivity({
    id: "spices_honey",
    sectorId: "retail_food",
    name: "محلات العسل والبهارات والعطارة",
    tagline: "جرام وكيلو وخلطات خاصة",
    description: "البيع بالجرام والكيلو، تركيب الخلطات والعسل، ومتابعة تواريخ الصلاحية.",
    highlights: ["البيع بالجرام والكيلو", "خلطات", "تواريخ صلاحية"],
    icon: "sparkles",
    coreEngines: ["retail_fast", "expiry_batches"],
    features: { manufacturing: true, sellByAmount: true, scaleBarcode: true },
    labels: {
      item: "عسل / بهار / عشبة",
      items: "العسل والبهارات والخلطات",
    },
    defaultUnits: ["جرام", "أوقية", "نصف كيلو", "كيلو", "علبة", "قرص", "عبوة زجاجية"],
    expenseCategories: ["عبوات وتغليف فاخر", "إيجار المحل", "رواتب الموظفين", "نقل وشحن", "دعاية وتسويق", "فحص جودة"],
  }),
  defineActivity({
    id: "qat_trade",
    sectorId: "retail_food",
    name: "تجارة القات (جملة وتجزئة / رعوي)",
    tagline: "مزارعين، عمولات، وحسابات آجلة",
    description: "متابعة الموردين والمزارعين، العمولات، المصاريف اليومية المشتركة، والحسابات الآجلة السريعة.",
    highlights: ["موردين ومزارعين", "عمولات", "حسابات آجلة سريعة"],
    icon: "sprout",
    coreEngines: ["retail_fast"],
    features: { barcode: false, dailyMarketCycle: true, sellByAmount: true, wasteTracking: true },
    labels: {
      customer: "مقوّت / زبون",
      customers: "العملاء والحسابات الآجلة",
      supplier: "مزارع / مورد",
      suppliers: "المزارعون والموردون",
      item: "نوع / ربطة",
      items: "الأنواع والأسعار",
      saleInvoice: "بيعة / فاتورة",
      saleInvoices: "المبيعات اليومية",
      purchaseInvoice: "شحنة / توريد",
      purchaseInvoices: "التوريدات والمزارع",
    },
    defaultUnits: ["ربطة", "علاقية", "كيس", "وزنة", "فرشة", "شدة"],
    expenseCategories: ["عمولات ودلالة", "مواصلات وشحن سريع", "مصاريف يومية مشتركة", "ثلج وأكياس", "أجور عمال", "إيجار السوق"],
  }),

  // =========================================================================
  // 2. القطاع الصحي والطبي (5 أنشطة)
  // =========================================================================
  defineActivity({
    id: "pharmacy",
    sectorId: "health_medical",
    name: "الصيدليات ومخازن الأدوية",
    tagline: "تواريخ انتهاء وتشغيلة وباركود",
    description: "تواريخ الانتهاء، رقم التشغيلة، الاسم العلمي والبدائل، والبيع بالشريط والحبة.",
    highlights: ["تواريخ انتهاء", "رقم التشغيلة", "بيع بالشريط والحبة"],
    icon: "pill",
    coreEngines: ["retail_fast", "expiry_batches"],
    features: { quotes: true, insuranceBilling: true, wasteTracking: true, quickPriceBoard: true },
    badgeText: "صلاحية + باركود",
    labels: {
      customer: "عميل / مريض",
      customers: "العملاء والمرضى",
      supplier: "شركة أدوية",
      suppliers: "شركات الأدوية",
      item: "دواء / مستحضر",
      items: "الأدوية والمستحضرات",
      saleInvoice: "فاتورة صرف / بيع",
      saleInvoices: "فواتير المبيعات والصرف",
      purchaseInvoice: "فاتورة توريد أدوية",
      purchaseInvoices: "فواتير شراء الأدوية",
      warehouse: "مستودع أدوية",
      warehouses: "مستودعات الأدوية",
      pos: "كاشير الصيدلية (POS)",
      inventory: "مخزون الأدوية",
      dashboardSubtitle: "نظام محاسبة الصيدليات ومراقبة الصلاحية",
    },
    quickActionIds: ["pos", "sale-modal", "purchase-modal", "receipt-modal", "payment-modal", "inventory", "parties", "audit-tools", "reports"],
    defaultUnits: ["علبة", "شريط", "قرص", "كبسولة", "عبوة", "زجاجة", "كرتون", "أمبولة", "كيس", "بخاخ", "أنبوب", "محلول"],
    expenseCategories: ["إيجار الصيدلية", "رواتب الصيادلة", "كهرباء وتبريد الثلاجات", "توالف ومنتهي الصلاحية", "مرتجع شركات منتهي", "شحن وتوصيل مبرد", "تراخيص ورسوم", "نظافة ومستلزمات"],
  }),
  defineActivity({
    id: "clinic",
    sectorId: "health_medical",
    name: "العيادات والمراكز الطبية",
    tagline: "حجوزات وملفات مرضى وكشفيات",
    description: "ملفات مرضى، حجوزات ومواعيد، كشفيات وخدمات طبية، ومتابعة نسب الأطباء.",
    highlights: ["ملفات مرضى", "حجوزات ومواعيد", "نسب الأطباء"],
    icon: "stethoscope",
    coreEngines: ["services_appointments"],
    features: { pos: true, inventory: false, doctorCommissions: true },
    labels: {
      customer: "مريض",
      customers: "المرضى والمراجعون",
      supplier: "شركة تأمين / مورد",
      suppliers: "الموردون وشركات التأمين",
      item: "كشفية / خدمة طبية",
      items: "الكشفيات والخدمات الطبية",
      saleInvoice: "سند / فاتورة كشفية",
      saleInvoices: "فواتير الكشفيات والخدمات",
      pos: "الاستقبال والتحصيل",
    },
    defaultUnits: ["كشفية", "جلسة", "فحص", "إجراء", "باقة", "زيارة"],
    expenseCategories: ["نسب وأجور الأطباء", "رواتب التمريض والاستقبال", "مستلزمات طبية ومستهلكات", "إيجار العيادة", "كهرباء ونظافة", "صيانة أجهزة"],
  }),
  defineActivity({
    id: "medical_lab",
    sectorId: "health_medical",
    name: "المختبرات الطبية",
    tagline: "فحوصات وباقات تحاليل",
    description: "إدارة الفحوصات وباقات التحاليل الطبية، حجوزات المراجعين، ومخزون المحاليل.",
    highlights: ["فحوصات طبية", "باقات تحاليل", "مخزون المحاليل"],
    icon: "flask",
    coreEngines: ["services_appointments", "expiry_batches"],
    features: { pos: true, labPackages: true },
    labels: {
      customer: "مراجع / مريض",
      customers: "المرضى والجهات المحولة",
      item: "تحليل / باقة",
      items: "الفحوصات والمحاليل",
      saleInvoice: "فاتورة تحاليل",
      saleInvoices: "فواتير الفحوصات",
      pos: "استقبال العينات والتحاليل",
    },
    defaultUnits: ["فحص", "باقة", "عينة", "كيت (Kit)", "عبوة محلول"],
    expenseCategories: ["محاليل وكواشف مخبرية", "رواتب الأخصائيين", "عمولات الأطباء والعيادات", "معايرة وصيانة الأجهزة", "إيجار وكهرباء", "نفايات طبية"],
  }),
  defineActivity({
    id: "optics",
    sectorId: "health_medical",
    name: "محلات النظارات والبصريات",
    tagline: "مقاسات نظر وتفصيل ومواعيد",
    description: "إدارة مقاسات النظر والعدسات والإطارات، طلبات التفصيل، ومواعيد التسليم.",
    highlights: ["مقاسات نظر", "تفصيل عدسات", "مواعيد تسليم"],
    icon: "glasses",
    coreEngines: ["retail_fast", "variants_matrix", "services_appointments"],
    features: { opticalRx: true },
    labels: {
      customer: "عميل / مراجع",
      customers: "العملاء وملفات النظر",
      item: "إطار / عدسة",
      items: "الإطارات والعدسات",
      saleInvoice: "أمر تفصيل / بيع",
      saleInvoices: "فواتير النظارات والطلبات",
    },
    defaultUnits: ["نظارة", "إطار", "عدسة", "زوج عدسات", "علبة", "محلول"],
    expenseCategories: ["قص وتجهيز العدسات", "إيجار المعرض", "رواتب الفنيين", "دعاية وتسويق", "صيانة أجهزة فحص"],
  }),
  defineActivity({
    id: "medical_vet_supplies",
    sectorId: "health_medical",
    name: "المستلزمات الطبية والبيطرية",
    tagline: "صلاحية وأجهزة بضمان",
    description: "مستلزمات بفترات صلاحية وتشغيلات، وأجهزة طبية وبيطرية بأرقام تسلسلية وضمان.",
    highlights: ["تواريخ صلاحية", "أجهزة بضمان", "عروض أسعار"],
    icon: "heart-pulse",
    coreEngines: ["retail_fast", "expiry_batches", "serials_warranty"],
    features: { quotes: true, coldChainDevices: true },
    labels: {
      customers: "العيادات والمزارع والعملاء",
      item: "مستلزم / جهاز",
      items: "المستلزمات والأجهزة",
    },
    defaultUnits: ["جهاز", "علبة", "كرتون", "طقم", "عبوة", "قطعة"],
    expenseCategories: ["نقل وتخزين مبرد", "صيانة وضمان أجهزة", "رواتب المندوبين", "إيجار المستودع", "رسوم وتراخيص"],
  }),

  // =========================================================================
  // 3. قطاع المطاعم والضيافة (4 أنشطة)
  // =========================================================================
  defineActivity({
    id: "restaurant",
    sectorId: "restaurants_hospitality",
    name: "المطاعم والبوفيهات",
    tagline: "طاولات، شاشة مطبخ، وسفري/توصيل",
    description: "إدارة الطاولات، شاشة المطبخ، إضافات الوجبات، ووصفات التحضير (BOM).",
    highlights: ["إدارة طاولات", "شاشة مطبخ", "سفري / محلي / توصيل"],
    icon: "utensils",
    coreEngines: ["restaurant_orders", "expiry_batches"],
    features: { diningTablesKds: true, manufacturing: true },
    badgeText: "طاولات + وصفات",
    labels: {
      customer: "زبون",
      customers: "الزبائن والولاء",
      supplier: "مورد مواد غذائية",
      suppliers: "موردو المواد الغذائية",
      item: "وجبة / مكوّن",
      items: "قائمة الوجبات والمكونات",
      saleInvoice: "طلب / فاتورة وجبات",
      saleInvoices: "فواتير الطلبات والمبيعات",
      purchaseInvoice: "فاتورة مواد خام",
      purchaseInvoices: "مشتريات المطبخ والمواد",
      warehouse: "مخزن المطبخ",
      warehouses: "مخازن المطبخ والثلاجات",
      pos: "كاشير الطلبات والطاولات",
      inventory: "مخزون المطبخ والمواد",
      dashboardSubtitle: "نظام محاسبة المطاعم والكاشير والطاولات",
    },
    quickActionIds: ["pos", "sale-modal", "purchase-modal", "receipt-modal", "payment-modal", "inventory", "cash-banks", "payroll", "reports"],
    defaultUnits: ["وجبة", "طبق", "كيلو", "لتر", "علبة", "كرتون", "رغيف", "كوب"],
    expenseCategories: ["إيجار المطعم", "رواتب الطهاة والعمال", "غاز المطبخ والكهرباء", "علب وأدوات تغليف سفري", "توصيل طلبات", "صيانة ونظافة"],
  }),
  defineActivity({
    id: "cafe",
    sectorId: "restaurants_hospitality",
    name: "الكافيهات ومحلات العصائر",
    tagline: "أحجام متعددة ووصفات ومكونات",
    description: "إدارة المشروبات بأحجام مختلفة، وصفات التحضير (BOM)، والبيع السريع.",
    highlights: ["أحجام مختلفة", "وصفات ومكونات", "طلبات سريعة"],
    icon: "coffee",
    coreEngines: ["restaurant_orders", "variants_matrix", "expiry_batches"],
    features: { cafeModifiers: true, manufacturing: true },
    labels: {
      item: "مشروب / مكوّن",
      items: "قائمة المشروبات والمكونات",
      pos: "كاشير الكافيه (POS)",
      inventory: "مخزون البن والمكونات",
    },
    defaultUnits: ["كوب صغير", "كوب وسط", "كوب كبير", "كيلو بن", "لتر حليب", "عبوة"],
    expenseCategories: ["بن وفواكه ومواد خام", "أكواب ومواد تغليف", "إيجار الكافيه", "رواتب الباريستا", "كهرباء ومياه", "صيانة ماكينات القهوة"],
  }),
  defineActivity({
    id: "hotel",
    sectorId: "restaurants_hospitality",
    name: "الفنادق والشقق المفروشة",
    tagline: "حجز غرف وخدمات إضافية ونزلاء",
    description: "حجوزات بالليلة أو الشهر، حسابات النزلاء، خدمات إضافية، وعربون.",
    highlights: ["حجز بالليلة/الشهر", "خدمات إضافية", "حسابات نزلاء"],
    icon: "hotel",
    coreEngines: ["services_appointments"],
    features: { inventory: false, pos: true, hotelRoomsFolio: true },
    labels: {
      customer: "نزيل",
      customers: "النزلاء والحجوزات",
      item: "غرفة / شقة / خدمة",
      items: "الغرف والخدمات الإضافية",
      saleInvoice: "فاتورة إقامة",
      saleInvoices: "فواتير النزلاء والإقامة",
      pos: "الاستقبال والحجوزات",
    },
    defaultUnits: ["ليلة", "أسبوع", "شهر", "غرفة", "جناح", "خدمة"],
    expenseCategories: ["كهرباء ومياه وديزل", "رواتب الاستقبال والنظافة", "مفروشات ومغسلة", "صيانة الغرف والتكييف", "ضرائب ورسوم سياحة", "ضيافة ولوازم"],
  }),
  defineActivity({
    id: "event_hall",
    sectorId: "restaurants_hospitality",
    name: "قاعات الأفراح والمناسبات",
    tagline: "حجوزات بالتاريخ وعربون ودفعات",
    description: "تنظيم الحجوزات بالتاريخ، استلام العربون والدفعات، وتسعير الباقات والإضافات.",
    highlights: ["حجوزات بالتاريخ", "عربون ودفعات", "إضافات وباقات"],
    icon: "party-popper",
    coreEngines: ["services_appointments"],
    features: { inventory: false, quotes: true, eventHallContracts: true },
    labels: {
      customer: "صاحب مناسبة",
      customers: "الحجوزات والعملاء",
      item: "باقة / خدمة مناسبة",
      items: "الباقات والإضافات",
      saleInvoice: "عقد حجز",
      saleInvoices: "عقود الحجوزات",
    },
    defaultUnits: ["حفل", "ليلة", "قاعة", "باقة", "ساعة إضافية", "خدمة"],
    expenseCategories: ["كهرباء ومولدات القاعة", "ضيافة وتجهيزات", "رواتب الموظفين والنظافة", "صيانة وديكور", "أمن وحراسة", "تسويق وإعلانات"],
  }),

  // =========================================================================
  // 4. قطاع المحطات والطاقة والمياه (5 أنشطة)
  // =========================================================================
  defineActivity({
    id: "water_station",
    sectorId: "stations_energy_water",
    name: "محطات المياه والآبار (السقاية)",
    tagline: "ساعات ضخ، عدادات، وأرباح شركاء",
    description: "ساعات الضخ أو قراءات العدادات، خصومات الغيوم/الأعطال، توزيع أرباح الشركاء، وأجور العمال.",
    highlights: ["ساعات ضخ / عدادات", "خصومات غيوم/أعطال", "توزيع أرباح شركاء"],
    icon: "droplets",
    coreEngines: ["meters_subscriptions"],
    features: { inventory: true, cylinderTracking: true, pos: true, waterPumpPartners: true },
    badgeText: "عدادات + ساعات ضخ",
    labels: {
      customer: "مشترك / مزارع",
      customers: "المشتركون والعملاء",
      supplier: "مورد فلاتر / صيانة",
      suppliers: "موردو الفلاتر والصيانة",
      item: "ساعة ضخ / متر مكعب",
      items: "الكميات والعبوات والفلاتر",
      saleInvoice: "فاتورة مياه / سقاية",
      saleInvoices: "فواتير المياه والاشتراكات",
      purchaseInvoice: "فاتورة مواد / صيانة",
      purchaseInvoices: "مشتريات المحطة والصيانة",
      warehouse: "خزان / مستودع",
      warehouses: "الخزانات والمستودعات",
      pos: "تحصيل وتعبئة سريعة",
      inventory: "مخزون العبوات والفلاتر",
      metering: "قراءات العدادات وساعات الضخ",
      dashboardSubtitle: "نظام محاسبة محطات المياه والآبار",
    },
    quickActionIds: ["sale-modal", "pos", "receipt-modal", "payment-modal", "purchase-modal", "parties", "inventory", "cash-banks", "reports"],
    defaultUnits: ["ساعة ضخ", "متر مكعب", "جالون", "دبة 20 لتر", "وايت", "فلتر"],
    expenseCategories: ["ديزل وكهرباء المضخات", "خصومات غيوم وأعطال", "أجور العمال والمشغلين", "توزيع أرباح الشركاء", "فلاتر وصيانة البئر", "زيوت وقطع غيار"],
  }),
  defineActivity({
    id: "power_station",
    sectorId: "stations_energy_water",
    name: "محطات الكهرباء التجارية",
    tagline: "عدادات مشتركين، فاقد، وديزل",
    description: "قراءات العدادات، فواتير شهرية للمشتركين، حساب الفاقد، ومصروفات الديزل والصيانة.",
    highlights: ["قراءات عدادات", "فواتير شهرية", "فاقد وديزل وصيانة"],
    icon: "zap",
    coreEngines: ["meters_subscriptions"],
    features: { inventory: true, pos: false, powerLossBilling: true },
    badgeText: "عدادات + تشغيل",
    labels: {
      customer: "مشترك",
      customers: "المشتركون والعدادات",
      supplier: "مورد وقود / قطع",
      suppliers: "موردو الوقود والقطع",
      item: "تعرفة / قطعة غيار",
      items: "التعرفات وقطع الغيار",
      saleInvoice: "فاتورة استهلاك كهرباء",
      saleInvoices: "فواتير المشتركين",
      purchaseInvoice: "فاتورة وقود / صيانة",
      purchaseInvoices: "مشتريات الوقود والقطع",
      warehouse: "مخزن الوقود والقطع",
      warehouses: "خزانات الوقود والمخازن",
      pos: "تحصيل فوري",
      inventory: "مخزون الوقود والقطع",
      metering: "قراءات العدادات والاستهلاك",
      dashboardSubtitle: "نظام محاسبة محطات الكهرباء والاشتراكات",
    },
    quickActionIds: ["sale-modal", "receipt-modal", "payment-modal", "purchase-modal", "inventory", "parties", "cash-banks", "payroll", "reports"],
    defaultUnits: ["كيلوواط", "لتر ديزل", "ساعة تشغيل", "برميل", "قطعة", "متر كابل"],
    expenseCategories: ["وقود وديزل المولدات", "زيوت وشحوم", "صيانة وقطع غيار المولدات", "رواتب الفنيين والمحصلين", "صيانة الشبكة والفاقد", "إيجار المحطة"],
  }),
  defineActivity({
    id: "fuel_station",
    sectorId: "stations_energy_water",
    name: "محطات الوقود (البترول والديزل)",
    tagline: "طرمبات، ورديات، ومخزون خزانات",
    description: "قراءات الطرمبات والعدادات لكل وردية، تسليم العمال، وجرد مخزون الخزانات.",
    highlights: ["قراءات الطرمبات", "ورديات العمال", "مخزون الخزانات"],
    icon: "fuel",
    coreEngines: ["meters_subscriptions", "retail_fast"],
    features: { barcode: false, fuelPumpsTanks: true },
    labels: {
      customers: "العملاء وحسابات الآجل",
      item: "وقود / زيت",
      items: "الوقود والزيوت",
      warehouse: "خزان وقود",
      warehouses: "خزانات الوقود",
      pos: "وردية الطرمبات",
      metering: "قراءات الطرمبات والعدادات",
    },
    defaultUnits: ["لتر", "دبة 20 لتر", "برميل", "مقطورة", "علبة زيت"],
    expenseCategories: ["رواتب العمال والورديات", "كهرباء ومولدات", "نقل وتفريغ الوقود", "تبخر وفروق خزانات", "صيانة الطرمبات", "حراسة ورسوم"],
  }),
  defineActivity({
    id: "gas_station",
    sectorId: "stations_energy_water",
    name: "محطات ووكالات الغاز",
    tagline: "أسطوانات فارغ/مليان وعهدة عملاء",
    description: "تتبع الأسطوانات المملوءة والفارغة، عهدة الأسطوانات لدى الزبائن والموزعين، وقراءات العدادات.",
    highlights: ["فارغ / مليان", "عهدة الأسطوانات", "عدادات التعبئة"],
    icon: "flame",
    coreEngines: ["meters_subscriptions", "retail_fast"],
    features: { cylinderTracking: true, barcode: false, gasCylindersCustody: true },
    badgeText: "أسطوانات + عدادات",
    labels: {
      customer: "عميل / وكيل غاز",
      customers: "العملاء والوكلاء",
      supplier: "مورد / محطة تعبئة",
      suppliers: "موردو الغاز والتعبئة",
      item: "أسطوانة / لتر غاز",
      items: "الأسطوانات والكميات",
      saleInvoice: "فاتورة بيع / تعبئة",
      saleInvoices: "فواتير المبيعات والتعبئة",
      purchaseInvoice: "فاتورة توريد غاز",
      purchaseInvoices: "فواتير توريد الغاز",
      warehouse: "مستودع أسطوانات / خزان",
      warehouses: "الخزانات ومستودعات الأسطوانات",
      pos: "نقطة بيع وتعبئة الغاز",
      inventory: "مخزون الأسطوانات والخزانات",
      metering: "قراءات عدادات التعبئة",
      dashboardSubtitle: "نظام محاسبة محطات الغاز وتتبع الأسطوانات",
    },
    quickActionIds: ["pos", "sale-modal", "purchase-modal", "receipt-modal", "payment-modal", "inventory", "cash-banks", "parties", "reports"],
    defaultUnits: ["أسطوانة", "لتر", "كيلو", "طن", "مقطورة", "صمام"],
    expenseCategories: ["نقل وتفريغ الغاز", "صيانة المضخات والعدادات", "رواتب العمال والحراسة", "فحص واستبدال الصمامات", "كهرباء ومياه", "رسوم السلامة"],
  }),
  defineActivity({
    id: "solar_energy",
    sectorId: "stations_energy_water",
    name: "محلات الطاقة الشمسية والبطاريات",
    tagline: "سيريال، ضمان، وعروض منظومات",
    description: "أرقام تسلسلية للألواح والبطاريات والانفرترات، فترات ضمان، وعروض أسعار منظومات.",
    highlights: ["أرقام تسلسلية", "فترات ضمان", "عروض أسعار منظومات"],
    icon: "sun",
    coreEngines: ["serials_warranty", "retail_fast"],
    features: { quotes: true, solarBundlesScrap: true },
    labels: {
      item: "لوح / بطارية / انفرتر",
      items: "المنظومات والبطاريات",
    },
    defaultUnits: ["منظومة", "لوح", "بطارية", "انفرتر", "متر كابل", "قطعة"],
    expenseCategories: ["تركيب ومشوار فرق العمل", "نقل وشحن", "صيانة واستبدال ضمان", "إيجار المعرض", "رواتب المهندسين", "دعاية وتسويق"],
  }),

  // =========================================================================
  // 5. قطاع البناء والمقاولات والورش (5 أنشطة)
  // =========================================================================
  defineActivity({
    id: "building_materials",
    sectorId: "construction_workshops",
    name: "مطاريح ومواد البناء",
    tagline: "نيس، كري، بلك، حديد، بالرد والقلاب",
    description: "بيع بالقلاب والرد والكيس، متابعة حسابات السائقين والديزل، والعملاء الآجلين.",
    highlights: ["نيس/كري/بلك/إسمنت", "حسابات السائقين", "بيع بالقلاب والرد"],
    icon: "blocks",
    coreEngines: ["retail_fast"],
    features: { quotes: true, materialsTripsPartial: true, quickPriceBoard: true, wasteTracking: true },
    labels: {
      customers: "المقاولون والعملاء",
      suppliers: "الكسارات والمصانع والسائقون",
      item: "مادة بناء",
      items: "مواد البناء والردود",
    },
    defaultUnits: ["قلاب", "رد", "متر مكعب", "كيس", "طن", "ألف بلكة", "بلكة", "سيخ", "شاحنة / بابور", "لوري", "صندوق", "برميل"],
    expenseCategories: [
      "ديزل القلابات والمعدات",
      "أجور السائقين والعمال",
      "تحميل وتنزيل (حمالة)",
      "صيانة وإطارات",
      "مغاسل وتشحيم وقطع غيار",
      "إيجار المطرح",
      "رسوم طريق وميزان",
      "عمولات سماسرة ومندوبين",
    ],
  }),
  defineActivity({
    id: "plumbing_paint",
    sectorId: "construction_workshops",
    name: "محلات السباكة والكهرباء والدهانات",
    tagline: "أصناف متعددة، خلط ألوان، ومرتجعات",
    description: "دليل أصناف واسع بالباركود، خلط ألوان ومقاسات، وإدارة مرنة للمرتجعات.",
    highlights: ["أصناف كثيرة", "خلط ألوان", "مرتجعات مرنة"],
    icon: "wrench",
    coreEngines: ["retail_fast", "variants_matrix"],
    features: { quotes: true, plumbingPaintTint: true },
    labels: {
      item: "صنف / لون / مقاس",
      items: "السباكة والكهرباء والدهانات",
    },
    defaultUnits: ["حبة", "ماسورة", "لفة سلك", "جالون", "برميل", "كرتون", "طقم"],
    expenseCategories: ["نقل وتنزيل بضاعة", "إيجار المحل", "رواتب البائعين", "صيانة ماكينة التلوين", "كهرباء ومستلزمات"],
  }),
  defineActivity({
    id: "aluminum_carpentry",
    sectorId: "construction_workshops",
    name: "ورش الألمنيوم والحدادة والنجارة",
    tagline: "تمتير مقاسات، عربون، وتسليم أعمال",
    description: "حساب الطول × العرض × العدد، استلام دفعات وعربون، وجدولة تسليم الأعمال.",
    highlights: ["تمتير طول × عرض", "دفعات وعربون", "تسليم أعمال"],
    icon: "ruler",
    coreEngines: ["metering_dimensions", "services_appointments"],
    features: { inventory: true, quotes: true, manufacturing: true, workshopDimensionsJobs: true },
    labels: {
      item: "مقطع / عمل مفصّل",
      items: "المقاطع والمواد والأعمال",
      metering: "التمتير والمقاسات",
    },
    defaultUnits: ["متر مربع", "متر طولي", "قطعة", "باب", "شباك", "لوح", "كيلو"],
    expenseCategories: ["كهرباء الورشة", "أجور الحرفيين والفنيين", "نقل وتركيب بالموقع", "إكسسوارات ومسامير", "إيجار الورشة", "صيانة معدات"],
  }),
  defineActivity({
    id: "marble_ceramic_glass",
    sectorId: "construction_workshops",
    name: "محلات الرخام والسيراميك والزجاج",
    tagline: "متر مربع، كرتون، وهالك وكسر",
    description: "البيع بالمتر المربع والكرتون، حساب الهالك والكسر، وتمتير الأبعاد.",
    highlights: ["متر مربع وكرتون", "هالك وكسر", "تمتير"],
    icon: "layers",
    coreEngines: ["metering_dimensions", "retail_fast"],
    features: { quotes: true, ceramicCartonsShade: true },
    labels: {
      item: "بلاط / رخام / لوح زجاج",
      items: "الرخام والسيراميك والزجاج",
      metering: "التمتير والمقاسات",
    },
    defaultUnits: ["متر مربع", "كرتون", "لوح", "متر طولي", "حبة"],
    expenseCategories: ["نقل وتنزيل", "كسر وهالك", "أجور قص وتلميع", "إيجار المعرض والمستودع", "رواتب العمال"],
  }),
  defineActivity({
    id: "contracting",
    sectorId: "construction_workshops",
    name: "شركات المقاولات والمكاتب الهندسية",
    tagline: "مشاريع ومستخلصات ومصروفات مستقلة",
    description: "إدارة المشاريع ومراكز التكلفة، المستخلصات والدفعات، ومصروفات كل مشروع على حدة.",
    highlights: ["مشاريع ومستخلصات", "مراكز تكلفة", "عروض أسعار"],
    icon: "hard-hat",
    coreEngines: ["services_appointments"],
    features: { inventory: true, quotes: true, contractingBoqCustody: true },
    labels: {
      customer: "مالك مشروع / جهة",
      customers: "العملاء والمشاريع",
      supplier: "مقاول باطن / مورد",
      suppliers: "مقاولو الباطن والموردون",
      saleInvoice: "مستخلص / مطالبة",
      saleInvoices: "المستخلصات والمطالبات",
    },
    defaultUnits: ["متر مكعب", "متر مربع", "مقطوعية", "بند", "طن", "يوم عمل"],
    expenseCategories: ["مقاولو باطن", "أجور مهندسين وعمال", "مواد بناء بالموقع", "إيجار معدات وحفارات", "ديزل ونقل", "إشراف ومصاريف إدارية"],
  }),

  // =========================================================================
  // 6. قطاع السيارات والنقل (4 أنشطة)
  // =========================================================================
  defineActivity({
    id: "auto_parts",
    sectorId: "auto_transport",
    name: "محلات قطع غيار السيارات والدراجات",
    tagline: "أرقام القطع، بدائل، وموديلات",
    description: "تنظيم أرقام القطع (Part Numbers)، البدائل، والسيارات المتوافقة مع الباركود والضمان.",
    highlights: ["أرقام القطع", "بدائل", "باركود وضمان"],
    icon: "cog",
    coreEngines: ["retail_fast"],
    features: { quotes: true, warranty: true, autoPartsFitment: true },
    labels: {
      item: "قطعة غيار",
      items: "قطع الغيار والبدائل",
    },
    defaultUnits: ["قطعة", "طقم", "كرتون", "علبة", "زوج", "لتر"],
    expenseCategories: ["شحن واستيراد قطع", "إيجار المحل", "رواتب البائعين", "مرتجعات واستبدال", "كهرباء ومستلزمات"],
  }),
  defineActivity({
    id: "auto_workshop",
    sectorId: "auto_transport",
    name: "ورش صيانة السيارات والكهرباء والبناشر",
    tagline: "كروت صيانة وأجور يد وقطع غيار",
    description: "إدارة كروت الصيانة برقم اللوحة، أجور اليد + قطع الغيار، والضمان.",
    highlights: ["كروت صيانة", "أجور يد + قطع", "رقم اللوحة"],
    icon: "wrench",
    coreEngines: ["services_appointments"],
    features: { inventory: true, pos: true, warranty: true, autoJobCards: true },
    labels: {
      customer: "مالك مركبة",
      customers: "العملاء والمركبات",
      item: "خدمة / قطعة غيار",
      items: "الخدمات وقطع الغيار",
      saleInvoice: "كرت صيانة / فاتورة",
      saleInvoices: "كروت الصيانة والفواتير",
    },
    defaultUnits: ["خدمة", "قطعة", "لتر زيت", "إطار", "ساعة عمل", "طقم"],
    expenseCategories: ["رواتب ونسب الفنيين", "زيوت وشحوم مستهلكة", "كهرباء وكمبرسر", "صيانة عدة الورشة", "إيجار الورشة"],
  }),
  defineActivity({
    id: "car_showroom",
    sectorId: "auto_transport",
    name: "معارض بيع وتأجير السيارات",
    tagline: "رقم الشاصي، أقساط، وعقود إيجار",
    description: "تتبع رقم الشاصي، عقود الإيجار اليومي والشهري، البيع بالأقساط، والعربون.",
    highlights: ["رقم الشاصي", "أقساط وعقود", "إيجار يومي/شهري"],
    icon: "car",
    coreEngines: ["services_appointments"],
    features: { inventory: true, quotes: true, warranty: true, carFleetRental: true },
    labels: {
      customer: "مشتري / مستأجر",
      customers: "العملاء والمستأجرون",
      item: "مركبة / سيارة",
      items: "المركبات والسيارات",
      saleInvoice: "عقد بيع / إيجار",
      saleInvoices: "عقود البيع والتأجير",
    },
    defaultUnits: ["سيارة", "يوم إيجار", "شهر إيجار", "قسط"],
    expenseCategories: ["تنظيف وتجهيز السيارات", "صيانة وإصلاح", "عمولات وسطاء", "إيجار المعرض", "تأمين ورسوم مرورية"],
  }),
  defineActivity({
    id: "transport_shipping",
    sectorId: "auto_transport",
    name: "مكاتب النقل والشحن والباصات",
    tagline: "بوالص شحن، رحلات، وعمولات سائقين",
    description: "إصدار بوالص الشحن، حساب مصاريف الرحلات، وعمولات السائقين.",
    highlights: ["بوالص شحن", "مصاريف رحلات", "عمولات سائقين"],
    icon: "truck",
    coreEngines: ["services_appointments"],
    features: { inventory: false, pos: true, transportWaybills: true },
    labels: {
      customer: "مرسل / عميل",
      customers: "العملاء والشركات",
      supplier: "سائق / ناقل",
      suppliers: "السائقون وملاك الشاحنات",
      item: "بوليصة / تذكرة / رحلة",
      items: "خطوط السير والخدمات",
      saleInvoice: "بوليصة شحن / تذكرة",
      saleInvoices: "بوالص الشحن والرحلات",
    },
    defaultUnits: ["بوليصة", "تذكرة", "طرد", "طن", "رحلة", "كرتون"],
    expenseCategories: ["ديزل ومحروقات", "عمولات وأجور السائقين", "صيانة وإطارات", "رسوم طريق وجمرك", "إيجار المكتب والموقف"],
  }),

  // =========================================================================
  // 7. قطاع الأزياء والمستلزمات الشخصية (6 أنشطة)
  // =========================================================================
  defineActivity({
    id: "clothing_shoes",
    sectorId: "fashion_personal",
    name: "محلات الملابس والأحذية والشنط",
    tagline: "مصفوفة المقاسات والألوان والمواسم",
    description: "إدارة المقاسات والألوان (Variants)، الباركود، المواسم، والبيع السريع.",
    highlights: ["مقاسات وألوان", "مواسم", "باركود وكاشير"],
    icon: "shirt",
    coreEngines: ["retail_fast", "variants_matrix"],
    features: { fashionVariantsExchange: true },
    labels: {
      item: "موديل / مقاس",
      items: "الملابس والأحذية والشنط",
    },
    defaultUnits: ["قطعة", "طقم", "زوج", "درزن", "كرتون"],
    expenseCategories: ["إيجار المعرض", "رواتب البائعين", "أكياس وتغليف", "دعاية وعروض مواسم", "شحن ونقل بضاعة"],
  }),
  defineActivity({
    id: "fabrics",
    sectorId: "fashion_personal",
    name: "محلات الأقمشة والمنسوجات",
    tagline: "بيع بالمتر والطقة والألوان",
    description: "البيع بالمتر والطقة، تتبع الألوان والأقمشة، والقص بالكسور العشرية والفضلات.",
    highlights: ["البيع بالمتر والطقة", "أرقام اللوت", "الفضلات"],
    icon: "layers",
    coreEngines: ["variants_matrix", "retail_fast"],
    features: { fabricRollsRemnants: true },
    labels: {
      item: "قماش / طقة",
      items: "الأقمشة والمنسوجات",
    },
    defaultUnits: ["متر", "ياردة", "طقة", "ثوب", "لفة"],
    expenseCategories: ["شحن ونقل", "إيجار المحل", "رواتب البائعين", "تغليف وأكياس", "دعاية وتسويق"],
  }),
  defineActivity({
    id: "tailoring",
    sectorId: "fashion_personal",
    name: "محلات الخياطة والتفصيل",
    tagline: "مقاسات الزبون، عربون، ومواعيد تسليم",
    description: "حفظ مقاسات الزبائن، استلام العربون والدفعات، وتواريخ التسليم.",
    highlights: ["مقاسات الزبون", "عربون", "تاريخ التسليم"],
    icon: "scissors",
    coreEngines: ["services_appointments"],
    features: { inventory: true, pos: true, tailoringMeasurementsJobs: true },
    labels: {
      item: "تفصيل / ثوب",
      items: "الأقمشة والتفصيل",
      saleInvoice: "أمر تفصيل",
      saleInvoices: "أوامر التفصيل والتسليم",
    },
    defaultUnits: ["ثوب", "بدلة", "عباية", "متر قماش", "قطعة"],
    expenseCategories: ["أجور الخياطين", "خيوط وأزرار ولوازم", "كهرباء وإيجار", "صيانة ماكينات الخياطة", "أكياس وعلاقات"],
  }),
  defineActivity({
    id: "perfumes_cosmetics",
    sectorId: "fashion_personal",
    name: "محلات العطور ومستحضرات التجميل",
    tagline: "تعبئة بالمل وتواريخ صلاحية",
    description: "تعبئة العطور بالمل والأحجام، متابعة تواريخ الصلاحية، والبيع السريع بالباركود.",
    highlights: ["تعبئة بالمل", "تواريخ صلاحية", "باركود وكاشير"],
    icon: "sparkles",
    coreEngines: ["retail_fast", "expiry_batches", "variants_matrix"],
    features: { manufacturing: true, perfumeCompoundingTesters: true },
    labels: {
      item: "عطر / مستحضر",
      items: "العطور ومستحضرات التجميل",
    },
    defaultUnits: ["مل", "عبوة", "تولة", "نصف تولة", "طقم", "علبة"],
    expenseCategories: ["زجاجات وتغليف فاخر", "إيجار المعرض", "رواتب البائعين", "دعاية ومؤثرين", "شحن وتوصيل"],
  }),
  defineActivity({
    id: "gold_jewelry",
    sectorId: "fashion_personal",
    name: "محلات الذهب والمجوهرات",
    tagline: "وزن بالجرام، عيار، وسعر المصنعية",
    description: "متابعة الوزن بالجرام والعيارات 24/22/21/18/14، سعر المصنعية، وتحديث سعر الذهب اليومي.",
    highlights: ["الوزن بالجرام", "عيار 24/22/21/18/14", "سعر المصنعية"],
    icon: "gem",
    coreEngines: ["retail_fast"],
    features: { inventory: true, barcode: true, pos: true, goldLivePricingScrap: true },
    labels: {
      item: "قطعة ذهب / مجوهرات",
      items: "المشغولات والذهب",
      warehouse: "خزينة عرض",
      warehouses: "الخزائن وصالات العرض",
    },
    defaultUnits: ["جرام", "سبيكة", "جنيه ذهب", "طقم", "قطعة", "أونصة"],
    expenseCategories: ["أجور مصنعية وصياغة", "حراسة وتأمين", "علب وتغليف فاخر", "إيجار المحل", "رواتب الصاغة والبائعين"],
  }),
  defineActivity({
    id: "salon",
    sectorId: "fashion_personal",
    name: "صالونات الحلاقة والتجميل",
    tagline: "خدمات بدون مخزون ونسب العاملين",
    description: "فوترة سريعة للخدمات بدون مخزون، حجوزات ومواعيد، ومتابعة نسب الحلاقين والموظفين.",
    highlights: ["خدمات بدون مخزون", "نسب الحلاقين", "مواعيد"],
    icon: "scissors",
    coreEngines: ["services_appointments"],
    features: { inventory: false, pos: true, salonServicesCommissions: true },
    labels: {
      item: "خدمة حلاقة / تجميل",
      items: "قائمة الخدمات والباقات",
      pos: "كاشير الصالون",
    },
    defaultUnits: ["خدمة", "جلسة", "باقة", "موعد"],
    expenseCategories: ["نسب وأجور الحلاقين", "مواد استهلاكية وكريمات", "كهرباء ومياه", "إيجار الصالون", "نظافة وتعقيم"],
  }),

  // =========================================================================
  // 8. قطاع التقنية والاتصالات والقرطاسية (5 أنشطة)
  // =========================================================================
  defineActivity({
    id: "mobile_electronics",
    sectorId: "tech_telecom_stationery",
    name: "محلات الجوالات والإلكترونيات",
    tagline: "سيريال IMEI، صيانة، وضمان",
    description: "تتبع أرقام IMEI والسيريال، قسم صيانة واستلام أجهزة، ضمان، وبيع سريع.",
    highlights: ["أرقام IMEI", "قسم صيانة", "ضمان"],
    icon: "smartphone",
    coreEngines: ["serials_warranty", "retail_fast"],
    features: { mobileImeiRepair: true },
    labels: {
      item: "جهاز / إكسسوار",
      items: "الجوالات والإلكترونيات",
      pos: "كاشير الجوالات (POS)",
    },
    defaultUnits: ["جهاز", "حبة", "طقم", "كرتون", "خدمة صيانة"],
    expenseCategories: ["قطع غيار صيانة", "استبدال وضمان", "إيجار المعرض", "رواتب الفنيين والبائعين", "دعاية وتسويق"],
  }),
  defineActivity({
    id: "computer_networks",
    sectorId: "tech_telecom_stationery",
    name: "محلات الكمبيوتر والشبكات",
    tagline: "تجميعات، أرقام تسلسلية، وصيانة",
    description: "تجميع أجهزة (BOM)، أرقام تسلسلية وضمان للقطع، وعروض أسعار للشركات.",
    highlights: ["تجميعات", "أرقام تسلسلية", "صيانة وضمان"],
    icon: "laptop",
    coreEngines: ["serials_warranty", "retail_fast"],
    features: { manufacturing: true, quotes: true, pcBuildsQuotes: true },
    labels: {
      item: "جهاز / قطعة / تجميعة",
      items: "أجهزة الكمبيوتر والشبكات",
    },
    defaultUnits: ["جهاز", "قطعة", "متر كابل", "راوتر", "طقم", "ساعة صيانة"],
    expenseCategories: ["شحن واستيراد", "ضمان واستبدال", "إيجار المحل", "رواتب المهندسين", "مواصلات تركيب"],
  }),
  defineActivity({
    id: "wifi_network",
    sectorId: "tech_telecom_stationery",
    name: "شبكات الإنترنت اللاسلكية (Wi-Fi)",
    tagline: "كروت، اشتراكات، ونقاط موزعين",
    description: "طباعة وبيع كروت الإنترنت، اشتراكات شهرية، وحسابات نقاط البيع والموزعين.",
    highlights: ["بيع كروت", "اشتراكات شهرية", "موزعون ونقاط بيع"],
    icon: "wifi",
    coreEngines: ["meters_subscriptions", "retail_fast"],
    features: { barcode: false, wifiVouchersPos: true },
    labels: {
      customer: "مشترك / نقطة بيع",
      customers: "المشتركون والموزعون",
      item: "فئة كرت / باقة",
      items: "الكروت والباقات والأجهزة",
      metering: "الاشتراكات والباقات",
    },
    defaultUnits: ["كرت", "باقة شهرية", "دفتر كروت", "قطعة", "اشتراك"],
    expenseCategories: ["خطوط وباندويدث الإنترنت", "كهرباء وديزل البث", "صيانة الأبراج والصحون", "عمولات نقاط البيع", "إيجار المواقع"],
  }),
  defineActivity({
    id: "stationery_printing",
    sectorId: "tech_telecom_stationery",
    name: "المكتبات والقرطاسية والمطابع",
    tagline: "قرطاسية، عداد تصوير، ومطابع",
    description: "مبيعات تجزئة للقرطاسية، باقات مدرسية، تدقيق عداد التصوير، وأوامر المطابع.",
    highlights: ["باقات مدرسية", "عداد التصوير", "أوامر المطابع"],
    icon: "book-open",
    coreEngines: ["retail_fast"],
    features: { quotes: true, stationeryCopierPress: true },
    labels: {
      item: "قرطاسية / مطبوعة",
      items: "القرطاسية والمطبوعات",
    },
    defaultUnits: ["حبة", "دفتر", "علبة", "ورقة", "رزمة", "باقة"],
    expenseCategories: ["أحبار وورق ومواد طباعة", "صيانة الطابعات والآلات", "كهرباء وإيجار", "رواتب المصممين والعمال"],
  }),
  defineActivity({
    id: "advertising_photo",
    sectorId: "tech_telecom_stationery",
    name: "مكاتب الدعاية والإعلان واستوديوهات التصوير",
    tagline: "طلبات تصميم وطباعة ودفعات",
    description: "طلبات تصميم وتصوير وطباعة بمواعيد تسليم، تمتير لوحات، وعربون ودفعات.",
    highlights: ["طلبات تصميم", "دفعات وعربون", "تمتير لوحات"],
    icon: "camera",
    coreEngines: ["services_appointments", "metering_dimensions"],
    features: { inventory: true, quotes: true, adMeteringStudio: true },
    labels: {
      item: "تصميم / جلسة / لوحة",
      items: "خدمات التصميم والطباعة",
      saleInvoice: "أمر عمل / فاتورة",
      saleInvoices: "أوامر العمل والفواتير",
    },
    defaultUnits: ["تصميم", "جلسة تصوير", "متر مربع", "لوحة", "ألبوم", "فيديو"],
    expenseCategories: ["طباعة خارجية وخامات", "رواتب المصممين والمصورين", "إيجار الاستوديو", "إضاءة وصيانة كاميرات", "تسويق"],
  }),

  // =========================================================================
  // 9. قطاع الأثاث والأجهزة المنزلية (3 أنشطة)
  // =========================================================================
  defineActivity({
    id: "furniture_carpets",
    sectorId: "furniture_appliances",
    name: "معارض الأثاث والمفروشات والسجاد",
    tagline: "تمتير سجاد، تفصيل مجالس، وتركيب",
    description: "تمتير السجاد والموكيت، تفصيل المجالس بالعربون، وجدولة التوصيل والتركيب.",
    highlights: ["تمتير سجاد", "تفصيل مجالس", "توصيل وتركيب"],
    icon: "sofa",
    coreEngines: ["metering_dimensions", "services_appointments", "variants_matrix"],
    features: { inventory: true, quotes: true, furnitureCustomOrders: true },
    labels: {
      item: "قطعة أثاث / سجاد",
      items: "الأثاث والمفروشات والسجاد",
      metering: "تمتير السجاد والمجالس",
    },
    defaultUnits: ["طقم", "قطعة", "متر مربع", "متر طولي", "لفة موكيت", "مجلس"],
    expenseCategories: ["توصيل وتركيب", "أقمشة وإسفنج وتفصيل", "إيجار المعرض الكبير", "رواتب الموظفين والنجارين", "دعاية وتسويق"],
  }),
  defineActivity({
    id: "home_appliances",
    sectorId: "furniture_appliances",
    name: "محلات الأجهزة الكهربائية",
    tagline: "أرقام تسلسلية، ضمان، وأقساط",
    description: "تتبع السيريال والضمان للأجهزة الكهربائية، والبيع النقدي وبالتقسيط.",
    highlights: ["أرقام تسلسلية", "ضمان", "بيع بالتقسيط"],
    icon: "tv",
    coreEngines: ["serials_warranty", "retail_fast"],
    features: { quotes: true, applianceSerialDelivery: true },
    labels: {
      item: "جهاز كهربائي",
      items: "الأجهزة الكهربائية",
    },
    defaultUnits: ["جهاز", "طقم", "كرتون", "قطعة"],
    expenseCategories: ["نقل وتوصيل للعملاء", "تركيب وضمان", "إيجار المعرض", "رواتب البائعين", "دعاية وعروض"],
  }),
  defineActivity({
    id: "housewares",
    sectorId: "furniture_appliances",
    name: "محلات الأدوات المنزلية والأواني",
    tagline: "تجزئة وجملة وتعدد وحدات",
    description: "بيع بالتجزئة والجملة مع تعدد الوحدات (حبة/طقم/كرتون) وباركود سريع.",
    highlights: ["تجزئة وجملة", "تعدد وحدات", "باركود"],
    icon: "utensils-crossed",
    coreEngines: ["retail_fast", "variants_matrix"],
    features: { quotes: true, housewareSetSplitting: true },
    labels: {
      item: "أداة / طقم أوانٍ",
      items: "الأدوات المنزلية والأواني",
    },
    defaultUnits: ["حبة", "طقم", "درزن", "كرتون", "قطعة"],
    expenseCategories: ["شحن ونقل بضاعة", "كسر وتوالف", "إيجار المعرض", "رواتب البائعين", "تغليف وأكياس"],
  }),

  // =========================================================================
  // 10. قطاع الزراعة والثروة الحيوانية (3 أنشطة)
  // =========================================================================
  defineActivity({
    id: "agri_supplies",
    sectorId: "agriculture_livestock",
    name: "محلات المبيدات والأسمدة والبذور",
    tagline: "صلاحية وبيع آجل حتى الموسم",
    description: "تتبع تواريخ الصلاحية والتشغيلات، والبيع الآجل للمزارعين حتى موسم الحصاد.",
    highlights: ["تواريخ انتهاء", "بيع آجل للموسم", "تشغيلات"],
    icon: "wheat",
    coreEngines: ["retail_fast", "expiry_batches"],
    features: { quotes: true, agriSuppliesSeasonal: true },
    labels: {
      customer: "مزارع / عميل",
      customers: "المزارعون وحسابات الموسم",
      item: "مبيد / سماد / بذور",
      items: "المبيدات والأسمدة والبذور",
    },
    defaultUnits: ["عبوة", "كيس 50 كجم", "لتر", "كيلو", "كرتون", "جالون"],
    expenseCategories: ["نقل وتخزين", "توالف ومنتهي الصلاحية", "رواتب المهندسين الزراعيين", "إيجار المحل والمستودع", "رسوم وتراخيص"],
  }),
  defineActivity({
    id: "poultry_farm",
    sectorId: "agriculture_livestock",
    name: "مزارع الدواجن والأعلاف",
    tagline: "دورات تربية، علف، أدوية، ونافق",
    description: "متابعة تكلفة العلف والأدوية والنافق لكل دورة تربية، ومبيعات الدفعة.",
    highlights: ["دورات تربية", "علف وأدوية", "نافق ومبيعات الدورة"],
    icon: "sprout",
    coreEngines: ["expiry_batches", "meters_subscriptions"],
    features: { inventory: true, pos: true, meterReadings: false, operatingHours: true, manufacturing: false, poultryFlockFcr: true },
    labels: {
      item: "علف / دواء / طير",
      items: "الأعلاف والأدوية والإنتاج",
    },
    defaultUnits: ["طير", "كيلو", "شوال علف", "طبق بيض", "عبوة دواء", "طن"],
    expenseCategories: ["أعلاف ومركزات", "أدوية ولقاحات بيطرية", "نافق ونفوق", "كهرباء وتدفئة وغاز", "رواتب العمال والطبيب", "نشارة وتطهير"],
  }),
  defineActivity({
    id: "livestock_trade",
    sectorId: "agriculture_livestock",
    name: "تجارة المواشي والأسواق الزراعية",
    tagline: "مشتريات بالرأس أو السلة وعمولات دلالة",
    description: "بيع وشراء بالرأس أو الوزن أو السلة، متابعة عمولات الدلالة، والحسابات الآجلة.",
    highlights: ["بالرأس أو السلة", "عمولات دلالة", "حسابات آجلة"],
    icon: "wheat",
    coreEngines: ["retail_fast"],
    features: { barcode: false, livestockAuctionCrates: true },
    labels: {
      customers: "المشترون والتجار",
      suppliers: "المربون والموردون",
      item: "رأس / نوع ماشية",
      items: "المواشي والمنتجات الزراعية",
    },
    defaultUnits: ["رأس", "زوج", "سلة", "كيلو قائم", "قطيع"],
    expenseCategories: ["عمولات دلالة وسمسرة", "أعلاف ورعاية يومية", "نقل وتحميل", "أطباء وأدوية بيطرية", "رسوم السوق"],
  }),

  // =========================================================================
  // 11. التجارة العامة والخدمات الأخرى (5 أنشطة)
  // =========================================================================
  defineActivity({
    id: "general_trade",
    sectorId: "general_services",
    name: "التجارة العامة والجملة والموزعين",
    tagline: "تعدد مخازن، مندوبين، وعملات",
    description: "تجربة ميزان الكاملة للتجارة العامة، تعدد المخازن، سيارات التوزيع، تعدد العملات، وتسعير جملة وتجزئة.",
    highlights: ["تعدد مخازن", "تعدد عملات", "جملة وتجزئة"],
    icon: "briefcase",
    coreEngines: ["retail_fast", "metering_dimensions"],
    features: { quotes: true, manufacturing: true, vanSalesPriceTiers: true, repSettlement: true },
    badgeText: "شامل ومتكامل",
    labels: {
      dashboardSubtitle: "نظام الإدارة المالية والمحاسبية الشامل",
    },
    quickActionIds: ["sale-modal", "purchase-modal", "receipt-modal", "payment-modal", "simple-entry", "journal-modal", "pos", "quotes", "metering"],
    defaultUnits: ["حبة", "كرتون", "متر", "متر مربع", "كيلو", "طن", "درزن", "طقم"],
    expenseCategories: ["رواتب وأجور", "إيجارات", "كهرباء ومياه واتصالات", "نقل وشحن", "دعاية وتسويق", "صيانة ونثريات"],
  }),
  defineActivity({
    id: "laundry_carwash",
    sectorId: "general_services",
    name: "مغاسل الملابس ومغاسل السيارات",
    tagline: "تذاكر استلام وخدمات سريعة",
    description: "تذاكر استلام وتسليم سريعة، تسعير الخدمات، ومواعيد التسليم للعملاء.",
    highlights: ["تذاكر استلام", "خدمات سريعة", "بدون مخزون"],
    icon: "droplets",
    coreEngines: ["services_appointments"],
    features: { inventory: false, pos: true, laundryCarWashTickets: true },
    labels: {
      item: "خدمة غسيل / كي",
      items: "قائمة الخدمات والأسعار",
      saleInvoice: "تذكرة استلام",
      saleInvoices: "تذاكر الاستلام والتسليم",
      pos: "كاشير الاستلام",
    },
    defaultUnits: ["قطعة", "غسيل وكوي", "غسيل سيارة", "سجادة", "بطانية", "طقم"],
    expenseCategories: ["منظفات ومواد غسيل", "كهرباء ومياه", "رواتب العمال", "أكياس وعلاقات", "صيانة الغسالات والمضخات", "إيجار المحل"],
  }),
  defineActivity({
    id: "real_estate",
    sectorId: "general_services",
    name: "المكاتب العقارية وإدارة الأملاك",
    tagline: "إيجارات شهرية وعمولات سمسرة",
    description: "إدارة الإيجارات الشهرية، عمولات السمسرة، عقود المستأجرين، وصيانة العقارات.",
    highlights: ["إيجارات شهرية", "عمولات سمسرة", "صيانة عقارات"],
    icon: "building",
    coreEngines: ["services_appointments", "meters_subscriptions"],
    features: { inventory: false, quotes: true, realEstateOwnerBroker: true },
    labels: {
      customer: "مستأجر / مشتري",
      customers: "المستأجرون والعملاء",
      supplier: "مالك عقار / فني",
      suppliers: "ملاك العقارات والصيانة",
      item: "عقار / وحدة / إيجار",
      items: "العقارات والوحدات",
      saleInvoice: "عقد / مطالبة إيجار",
      saleInvoices: "فواتير الإيجارات والعمولات",
    },
    defaultUnits: ["شهر إيجار", "عقد سنوي", "عمولة سمسرة", "شقة", "محل", "أرض"],
    expenseCategories: ["صيانة العقارات", "رواتب المحصلين والوسطاء", "كهرباء ومياه مشتركة", "إعلانات وتسويق عقاري", "إيجار المكتب"],
  }),
  defineActivity({
    id: "schools_institutes",
    sectorId: "general_services",
    name: "المدارس والمعاهد الخاصة",
    tagline: "رسوم طلاب، أقساط، ورواتب معلمين",
    description: "إدارة رسوم الطلاب والأقساط الدراسية، الاشتراكات، ومسيرات رواتب المعلمين.",
    highlights: ["رسوم طلاب", "أقساط", "رواتب معلمين"],
    icon: "graduation-cap",
    coreEngines: ["services_appointments", "meters_subscriptions"],
    features: { inventory: false, payroll: true, schoolGuardianCourses: true },
    labels: {
      customer: "طالب / ولي أمر",
      customers: "الطلاب وأولياء الأمور",
      item: "رسوم / دورة / قسط",
      items: "الرسوم والدورات الدراسية",
      saleInvoice: "سند / فاتورة رسوم",
      saleInvoices: "فواتير الرسوم والأقساط",
    },
    defaultUnits: ["فصل دراسي", "سنة دراسية", "قسط شهري", "دورة تدريبية", "باص نقل", "كتاب"],
    expenseCategories: ["رواتب المعلمين والإداريين", "إيجار المبنى", "كهرباء ومياه", "باصات ونقل طلاب", "طباعة ومناهج", "صيانة ونظافة"],
  }),
  defineActivity({
    id: "custom",
    sectorId: "general_services",
    name: "نشاط مخصص (Custom)",
    tagline: "اضبط الأنماط والميزات بنفسك",
    description: "اختر من الأنماط التشغيلية الثمانية أو الميزات الفردية ما يناسب عملك بدقة.",
    highlights: ["تخصيص حر", "8 أنماط تشغيلية", "مرونة كاملة"],
    icon: "sliders",
    coreEngines: ["retail_fast"],
    features: { quotes: true, customProfileWizard: true },
    badgeText: "تخصيص حر",
    labels: {
      dashboardSubtitle: "نظام محاسبي مخصص حسب احتياجات منشأتك",
    },
    quickActionIds: ["sale-modal", "purchase-modal", "receipt-modal", "payment-modal", "simple-entry", "journal-modal", "pos", "parties", "reports"],
    defaultUnits: ["حبة", "كرتون", "متر", "كيلو", "خدمة", "ساعة"],
    expenseCategories: ["رواتب وأجور", "إيجار", "كهرباء ومياه", "تشغيل وصيانة", "نقل ومواصلات", "مصروفات متنوعة"],
  }),
];

export const BUSINESS_PROFILES: Record<string, BusinessProfileTemplate> = Object.fromEntries(
  ALL_BUSINESS_PROFILE_LIST.map((p) => [p.id, p]),
);

/** Classic 8 featured templates kept exported for backward compatibility. */
export const BUSINESS_PROFILE_LIST: BusinessProfileTemplate[] = [
  BUSINESS_PROFILES.pharmacy,
  BUSINESS_PROFILES.grocery,
  BUSINESS_PROFILES.restaurant,
  BUSINESS_PROFILES.power_station,
  BUSINESS_PROFILES.gas_station,
  BUSINESS_PROFILES.water_station,
  BUSINESS_PROFILES.general_trade,
  BUSINESS_PROFILES.custom,
];

export function getProfilesBySector(sectorId: BusinessSectorId): BusinessProfileTemplate[] {
  return ALL_BUSINESS_PROFILE_LIST.filter((p) => p.sectorId === sectorId);
}

export function searchBusinessProfiles(
  query: string,
  sectorId?: BusinessSectorId | "all",
): BusinessProfileTemplate[] {
  const q = query.trim().toLowerCase();
  return ALL_BUSINESS_PROFILE_LIST.filter((p) => {
    if (sectorId && sectorId !== "all" && p.sectorId !== sectorId) return false;
    if (!q) return true;
    const haystack = [
      p.name,
      p.tagline,
      p.description,
      p.sectorName,
      BUSINESS_SECTORS[p.sectorId]?.name ?? "",
      ...p.highlights,
      ...p.coreEngines.map((e) => CORE_ENGINES[e].title),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function isEngineEnabled(features: FeatureFlags, engineId: CoreEngineId): boolean {
  const meta = CORE_ENGINES[engineId];
  if (!meta) return false;
  return (meta.enablesFeatures as FeatureKey[]).every((k) => Boolean(features[k]));
}

export function getActiveCoreEngines(features: FeatureFlags): CoreEngineId[] {
  return CORE_ENGINE_LIST.filter((e) => isEngineEnabled(features, e.id)).map((e) => e.id);
}

export function toggleCoreEngine(
  features: FeatureFlags,
  engineId: CoreEngineId,
  enabled: boolean,
): FeatureFlags {
  const meta = CORE_ENGINES[engineId];
  if (!meta) return features;
  const next: FeatureFlags = { ...features };
  for (const key of meta.enablesFeatures as FeatureKey[]) {
    if (enabled) {
      next[key] = true;
    } else if (key !== "inventory" && key !== "pos") {
      // Keep inventory/pos untouched when disabling a secondary engine unless toggled directly.
      next[key] = false;
    }
  }
  if (!enabled && engineId === "retail_fast") {
    next.barcode = false;
    next.pos = false;
  }
  if (!enabled && engineId === "restaurant_orders") {
    next.tables = false;
    next.kitchenOrders = false;
    next.manufacturing = false;
  }
  return next;
}

export const BUSINESS_PROFILE_EVENT = "mizan-business-profile-changed";
const STORAGE_PREFIX = "mizan-business-profile:";

export function profileStorageKey(companyId: string): string {
  return `${STORAGE_PREFIX}${companyId || "primary"}`;
}

export function createStoredProfile(
  profileId: BusinessProfileId,
  options?: {
    configured?: boolean;
    featureOverrides?: Partial<FeatureFlags>;
    labelOverrides?: Partial<BusinessLabels>;
  },
): StoredBusinessProfile {
  return {
    profileId,
    configured: options?.configured ?? true,
    featureOverrides: options?.featureOverrides,
    labelOverrides: options?.labelOverrides,
    updatedAt: new Date().toISOString(),
  };
}

export function resolveBusinessProfile(stored: StoredBusinessProfile | null | undefined): ResolvedBusinessProfile {
  const base = BUSINESS_PROFILES[stored?.profileId ?? "general_trade"] ?? BUSINESS_PROFILES.general_trade;
  const featureOverrides: Partial<FeatureFlags> = stored?.featureOverrides ? { ...stored.featureOverrides } : {};
  const labelOverrides: Partial<BusinessLabels> = stored?.labelOverrides ? { ...stored.labelOverrides } : {};
  const features: FeatureFlags = { ...base.features, ...featureOverrides };
  const labels: BusinessLabels = { ...base.labels };
  for (const key of Object.keys(labelOverrides) as (keyof BusinessLabels)[]) {
    const val = labelOverrides[key];
    if (typeof val === "string" && val.trim().length > 0) {
      labels[key] = val.trim();
    }
  }
  const quickActionIds =
    base.id === "custom" ? buildCustomQuickActions(features) : [...base.quickActionIds];

  return {
    ...base,
    configured: stored?.configured ?? false,
    features,
    labels,
    quickActionIds,
    featureOverrides,
    labelOverrides,
  };
}

export function isNavSlugEnabled(slug: string, profile: ResolvedBusinessProfile): boolean {
  const f = profile.features;
  switch (slug) {
    case "pos":
      return f.pos;
    case "quotes":
      return f.quotes;
    case "inventory":
    case "items":
    case "audit-tools":
      return f.inventory;
    case "manufacturing":
      return f.manufacturing;
    case "metering":
      return f.meteringDimensions || f.meterReadings;
    case "payroll":
      return f.payroll;
    case "retail-ops":
      return (
        profile.sectorId === "retail_food" ||
        f.wasteTracking ||
        f.disassembly ||
        f.dailyMarketCycle ||
        f.quickPriceBoard ||
        f.loyaltyOffers ||
        f.repSettlement ||
        f.scaleBarcode
      );
    case "health-ops":
      return (
        profile.sectorId === "health_medical" ||
        f.insuranceBilling ||
        f.doctorCommissions ||
        f.labPackages ||
        f.opticalRx ||
        f.coldChainDevices
      );
    case "hospitality-ops":
      return (
        profile.sectorId === "restaurants_hospitality" ||
        f.diningTablesKds ||
        f.cafeModifiers ||
        f.hotelRoomsFolio ||
        f.eventHallContracts
      );
    case "stations-ops":
      return (
        profile.sectorId === "stations_energy_water" ||
        f.waterPumpPartners ||
        f.powerLossBilling ||
        f.fuelPumpsTanks ||
        f.gasCylindersCustody ||
        f.solarBundlesScrap
      );
    case "construction-ops":
      return (
        profile.sectorId === "construction_workshops" ||
        f.materialsTripsPartial ||
        f.plumbingPaintTint ||
        f.workshopDimensionsJobs ||
        f.ceramicCartonsShade ||
        f.contractingBoqCustody
      );
    case "auto-ops":
      return (
        profile.sectorId === "auto_transport" ||
        f.autoPartsFitment ||
        f.autoJobCards ||
        f.carFleetRental ||
        f.transportWaybills
      );
    case "fashion-ops":
      return (
        profile.sectorId === "fashion_personal" ||
        f.fashionVariantsExchange ||
        f.fabricRollsRemnants ||
        f.tailoringMeasurementsJobs ||
        f.perfumeCompoundingTesters ||
        f.goldLivePricingScrap ||
        f.salonServicesCommissions
      );
    case "tech-ops":
      return (
        profile.sectorId === "tech_telecom_stationery" ||
        f.mobileImeiRepair ||
        f.pcBuildsQuotes ||
        f.wifiVouchersPos ||
        f.stationeryCopierPress ||
        f.adMeteringStudio
      );
    case "furniture-ops":
      return (
        profile.sectorId === "furniture_appliances" ||
        f.furnitureCustomOrders ||
        f.applianceSerialDelivery ||
        f.housewareSetSplitting
      );
    case "agri-ops":
      return (
        profile.sectorId === "agriculture_livestock" ||
        f.agriSuppliesSeasonal ||
        f.poultryFlockFcr ||
        f.livestockAuctionCrates
      );
    case "services-ops":
      return (
        profile.sectorId === "general_services" ||
        f.vanSalesPriceTiers ||
        f.laundryCarWashTickets ||
        f.realEstateOwnerBroker ||
        f.schoolGuardianCourses ||
        f.customProfileWizard
      );
    default:
      return true;
  }
}

export function getStationsOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "water_station":
      return "الضخ والعدادات والشركاء";
    case "power_station":
      return "الخطوط والفاقد والتكاليف";
    case "fuel_station":
      return "الطرمبات والخزانات والبونات";
    case "gas_station":
      return "الأسطوانات والعهدة والتوزيع";
    case "solar_energy":
      return "السيريال والمنظومات والسكراب";
    default:
      return "عمليات المحطات والطاقة";
  }
}

export function getConstructionOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "building_materials":
      return "القلابات والتسليم الجزئي";
    case "plumbing_paint":
      return "الألوان والفنيون والمرتجعات";
    case "aluminum_carpentry":
      return "التمتير وأوامر الورشة";
    case "marble_ceramic_glass":
      return "الكراتين والطبعة والكسر";
    case "contracting":
      return "المشاريع والمستخلصات والعهد";
    default:
      return "عمليات البناء والمقاولات";
  }
}

export function getAutoOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "auto_parts":
      return "أرقام القطع والتوافق والبدائل";
    case "auto_workshop":
      return "كروت الصيانة ونسب الفنيين";
    case "car_showroom":
      return "المعارض والأقساط والتأجير";
    case "transport_shipping":
      return "بوالص الشحن وتصفية الرحلات";
    default:
      return "عمليات السيارات والنقل";
  }
}

export function getFashionOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "clothing_shoes":
      return "المتغيرات والاستبدال والمواسم";
    case "fabrics":
      return "طاقات الأقمشة والفضلات";
    case "tailoring":
      return "القياسات وتذاكر التفصيل";
    case "perfumes_cosmetics":
      return "تركيب العطور والتستر";
    case "gold_jewelry":
      return "الذهب والتسعير والكسر";
    case "salon":
      return "خدمات ونسب الصالون";
    default:
      return "الأزياء والمستلزمات الشخصية";
  }
}

export function getTechOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "mobile_electronics":
      return "IMEI والصيانة والشحن";
    case "computer_networks":
      return "التجميعات وعروض الشركات";
    case "wifi_network":
      return "الكروت والموزعون والمشتركون";
    case "stationery_printing":
      return "الباقات وعداد التصوير والمطابع";
    case "advertising_photo":
      return "تمتير اللوحات والاستوديو";
    default:
      return "التقنية والاتصالات والقرطاسية";
  }
}

export function getFurnitureOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "furniture_carpets":
      return "طلبيات التفصيل والأبعاد";
    case "home_appliances":
      return "السيريال والضمان والتوصيل";
    case "housewares":
      return "تفكيك الأطقم والقطع";
    default:
      return "الأثاث والأجهزة المنزلية";
  }
}

export function getAgriOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "agri_supplies":
      return "المبيدات والبدائل وديون الموسم";
    case "poultry_farm":
      return "دورات الدواجن ومعامل FCR";
    case "livestock_trade":
      return "القطعان والدلالة وعهدة الصناديق";
    default:
      return "الزراعة والمواشي والدواجن";
  }
}

export function getServicesOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "general_trade":
      return "المناديب وشرائح التسعير والجملة";
    case "laundry_carwash":
      return "تذاكر المغاسل وغسيل السيارات";
    case "real_estate":
      return "العقارات وتصفية الملاك والسمسرة";
    case "schools_institutes":
      return "أولياء الأمور والأقساط والدورات";
    case "custom":
      return "معالج النشاط المخصص";
    default:
      return "التجارة العامة والخدمات";
  }
}

export function getHospitalityOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "restaurant":
      return "الطاولات وشاشة المطبخ (KDS)";
    case "cafe":
      return "الأحجام والخلطات والولاء";
    case "hotel":
      return "الغرف والنزلاء والفوليو";
    case "event_hall":
      return "حجوزات وعقود القاعات";
    default:
      return "عمليات المطاعم والضيافة";
  }
}

export function getHealthOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "pharmacy":
      return "الأدوية والبدائل والتأمين";
    case "clinic":
      return "المرضى والمواعيد ونسب الأطباء";
    case "medical_lab":
      return "التحاليل والباقات والمحاليل";
    case "optics":
      return "مقاسات النظر والتفصيل";
    case "medical_vet_supplies":
      return "التبريد والأجهزة والضمان";
    default:
      return "العمليات الطبية والصحية";
  }
}

export function getRetailOpsNavLabel(profile: ResolvedBusinessProfile): string {
  switch (profile.id) {
    case "qat_trade":
      return "دورة السوق والتصفية";
    case "butchery":
      return "التفكيك والفاقد اليومي";
    case "produce":
      return "الأسعار اليومية والتالف";
    case "bakery":
      return "المناديب والبايت والحجوزات";
    case "spices_honey":
      return "الخلطات والجودة والتجزئة";
    case "supermarket":
      return "العروض والميزان والولاء";
    case "grocery":
      return "أدوات البقالة والصلاحية";
    case "pharmacy":
      return "الأسعار والتوالف والصلاحية";
    case "building_materials":
      return "أسعار اليوم والتالف";
    default:
      return "أدوات التجزئة والغذائيات";
  }
}

export function getNavLabel(slug: string, fallback: string, profile: ResolvedBusinessProfile): string {
  const l = profile.labels;
  switch (slug) {
    case "pos":
      return l.pos || fallback;
    case "sales":
      return l.saleInvoices || fallback;
    case "purchases":
      return l.purchaseInvoices || fallback;
    case "inventory":
      return l.warehouses || l.inventory || fallback;
    case "items":
      return l.items || fallback;
    case "returns":
      return profile.id === "optics" ? "تعديل وضمان قياس النظر" : fallback;
    case "metering":
      return l.metering || fallback;
    case "retail-ops":
      return getRetailOpsNavLabel(profile);
    case "health-ops":
      return getHealthOpsNavLabel(profile);
    case "hospitality-ops":
      return getHospitalityOpsNavLabel(profile);
    case "stations-ops":
      return getStationsOpsNavLabel(profile);
    case "construction-ops":
      return getConstructionOpsNavLabel(profile);
    case "auto-ops":
      return getAutoOpsNavLabel(profile);
    case "fashion-ops":
      return getFashionOpsNavLabel(profile);
    case "tech-ops":
      return getTechOpsNavLabel(profile);
    case "furniture-ops":
      return getFurnitureOpsNavLabel(profile);
    case "agri-ops":
      return getAgriOpsNavLabel(profile);
    case "services-ops":
      return getServicesOpsNavLabel(profile);
    case "parties": {
      const combined = `${l.customers} و${l.suppliers}`;
      return combined.length > 26 ? `${l.customers} والموردون` : combined;
    }
    default:
      return fallback;
  }
}

export function getActiveFeatureBadges(profile: ResolvedBusinessProfile): string[] {
  return FEATURE_META.filter((m) => profile.features[m.key]).map((m) => m.shortLabel);
}

export function loadStoredBusinessProfile(companyId: string): StoredBusinessProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(profileStorageKey(companyId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBusinessProfile>;
    if (!parsed || typeof parsed.profileId !== "string" || !(parsed.profileId in BUSINESS_PROFILES)) {
      return null;
    }
    return {
      profileId: parsed.profileId as BusinessProfileId,
      configured: Boolean(parsed.configured),
      featureOverrides: parsed.featureOverrides && typeof parsed.featureOverrides === "object" ? parsed.featureOverrides : undefined,
      labelOverrides: parsed.labelOverrides && typeof parsed.labelOverrides === "object" ? parsed.labelOverrides : undefined,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveStoredBusinessProfile(companyId: string, profile: StoredBusinessProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(profileStorageKey(companyId), JSON.stringify(profile));
    window.dispatchEvent(new Event(BUSINESS_PROFILE_EVENT));
  } catch {
    // Ignore storage quota.
  }
}

export function clearStoredBusinessProfile(companyId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(profileStorageKey(companyId));
    window.dispatchEvent(new Event(BUSINESS_PROFILE_EVENT));
  } catch {
    // Ignore quota.
  }
}
