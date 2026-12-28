export type BusinessSectorId =
  | "retail_food"
  | "health_medical"
  | "restaurants_hospitality"
  | "stations_energy_water"
  | "construction_workshops"
  | "auto_transport"
  | "fashion_personal"
  | "tech_telecom_stationery"
  | "furniture_appliances"
  | "agriculture_livestock"
  | "general_services";

export type CoreEngineId =
  | "retail_fast"
  | "expiry_batches"
  | "metering_dimensions"
  | "meters_subscriptions"
  | "serials_warranty"
  | "restaurant_orders"
  | "variants_matrix"
  | "services_appointments";

export type ProfileIconKey =
  | "shopping-basket"
  | "store"
  | "leaf"
  | "beef"
  | "croissant"
  | "sparkles"
  | "sprout"
  | "pill"
  | "stethoscope"
  | "flask"
  | "glasses"
  | "heart-pulse"
  | "utensils"
  | "coffee"
  | "hotel"
  | "party-popper"
  | "droplets"
  | "zap"
  | "fuel"
  | "flame"
  | "sun"
  | "blocks"
  | "wrench"
  | "ruler"
  | "layers"
  | "hard-hat"
  | "cog"
  | "car"
  | "truck"
  | "shirt"
  | "scissors"
  | "gem"
  | "smartphone"
  | "laptop"
  | "wifi"
  | "book-open"
  | "camera"
  | "sofa"
  | "tv"
  | "utensils-crossed"
  | "wheat"
  | "briefcase"
  | "building"
  | "graduation-cap"
  | "sliders";

export interface CoreEngineMeta {
  id: CoreEngineId;
  title: string;
  shortLabel: string;
  description: string;
  badgeColor: string;
  /** Feature flags that turn on when this engine is enabled. */
  enablesFeatures: string[];
}

export const CORE_ENGINE_LIST: CoreEngineMeta[] = [
  {
    id: "retail_fast",
    title: "نمط التجزئة السريع",
    shortLabel: "تجزئة وباركود",
    description: "باركود، تعدد وحدات قياس، نقطة بيع سريعة، وتسعير مرن.",
    badgeColor: "#2563eb",
    enablesFeatures: ["inventory", "barcode", "pos"],
  },
  {
    id: "expiry_batches",
    title: "نمط الصلاحية والدفعات",
    shortLabel: "صلاحية وتشغيلة",
    description: "تواريخ انتهاء الصلاحية وأرقام التشغيلات والتنبيه قبل الانتهاء.",
    badgeColor: "#059669",
    enablesFeatures: ["inventory", "expiryDates", "batchNumbers"],
  },
  {
    id: "metering_dimensions",
    title: "نمط المقاسات والتمتير",
    shortLabel: "مقاسات وتمتير",
    description: "حساب الطول × العرض × العدد أو المتر المربع مع التقريب والهالك.",
    badgeColor: "#0891b2",
    enablesFeatures: ["meteringDimensions"],
  },
  {
    id: "meters_subscriptions",
    title: "نمط العدادات والاشتراكات",
    shortLabel: "عدادات واشتراكات",
    description: "قراءة سابقة وحالية، ساعات تشغيل، وفوترة المشتركين الدورية.",
    badgeColor: "#d97706",
    enablesFeatures: ["meterReadings", "operatingHours"],
  },
  {
    id: "serials_warranty",
    title: "نمط الأرقام التسلسلية والضمان",
    shortLabel: "سيريال وضمان",
    description: "تتبع IMEI / Serial Number، فترات الضمان، واستلام الصيانة.",
    badgeColor: "#7c3aed",
    enablesFeatures: ["inventory", "serialNumbers", "warranty"],
  },
  {
    id: "restaurant_orders",
    title: "نمط المطاعم والطلبات",
    shortLabel: "طاولات ومطبخ",
    description: "إدارة الطاولات، شاشة المطبخ، الإضافات، والوصفات (BOM).",
    badgeColor: "#ea580c",
    enablesFeatures: ["pos", "tables", "kitchenOrders", "manufacturing"],
  },
  {
    id: "variants_matrix",
    title: "نمط الألوان والمقاسات",
    shortLabel: "ألوان ومقاسات",
    description: "مصفوفة المقاسات والألوان أو العيارات والأحجام للأصناف.",
    badgeColor: "#db2777",
    enablesFeatures: ["inventory", "variants"],
  },
  {
    id: "services_appointments",
    title: "نمط الخدمات والمواعيد",
    shortLabel: "خدمات ومواعيد",
    description: "خدمات بدون مخزون، حجوزات ومواعيد، عربون ودفعات مسبقة.",
    badgeColor: "#4f46e5",
    enablesFeatures: ["appointments", "quotes"],
  },
];

export const CORE_ENGINES: Record<CoreEngineId, CoreEngineMeta> = Object.fromEntries(
  CORE_ENGINE_LIST.map((e) => [e.id, e]),
) as Record<CoreEngineId, CoreEngineMeta>;

export interface BusinessSectorMeta {
  id: BusinessSectorId;
  order: number;
  name: string;
  shortName: string;
  description: string;
  icon: ProfileIconKey;
  gradient: string;
  edgeColor: string;
  glowColor: string;
}

export const BUSINESS_SECTOR_LIST: BusinessSectorMeta[] = [
  {
    id: "retail_food",
    order: 1,
    name: "قطاع التجزئة والتموين والغذائيات",
    shortName: "التجزئة والغذائيات",
    description: "بقالات، سوبرماركت، خضار، ملاحم، مخابز، عطارة، وتجارة القات.",
    icon: "shopping-basket",
    gradient: "linear-gradient(145deg, #3b82f6 0%, #2563eb 100%)",
    edgeColor: "#1d4ed8",
    glowColor: "rgba(37,99,235,0.28)",
  },
  {
    id: "health_medical",
    order: 2,
    name: "القطاع الصحي والطبي",
    shortName: "الصحي والطبي",
    description: "صيدليات، عيادات، مختبرات، نظارات وبصريات، ومستلزمات طبية.",
    icon: "pill",
    gradient: "linear-gradient(145deg, #10b981 0%, #059669 100%)",
    edgeColor: "#047857",
    glowColor: "rgba(16,185,129,0.28)",
  },
  {
    id: "restaurants_hospitality",
    order: 3,
    name: "قطاع المطاعم والضيافة",
    shortName: "المطاعم والضيافة",
    description: "مطاعم وبوفيهات، كافيهات، فنادق وشقق مفروشة، وقاعات أفراح.",
    icon: "utensils",
    gradient: "linear-gradient(145deg, #f97316 0%, #ea580c 100%)",
    edgeColor: "#c2410c",
    glowColor: "rgba(249,115,22,0.28)",
  },
  {
    id: "stations_energy_water",
    order: 4,
    name: "قطاع المحطات والطاقة والمياه",
    shortName: "المحطات والطاقة",
    description: "مياه وآبار، كهرباء، وقود، غاز وأسطوانات، وطاقة شمسية.",
    icon: "zap",
    gradient: "linear-gradient(145deg, #f59e0b 0%, #d97706 100%)",
    edgeColor: "#b45309",
    glowColor: "rgba(245,158,11,0.3)",
  },
  {
    id: "construction_workshops",
    order: 5,
    name: "قطاع البناء والمقاولات والورش",
    shortName: "البناء والورش",
    description: "مطاريح ومواد بناء، سباكة ودهانات، ألمنيوم، رخام، ومقاولات.",
    icon: "hard-hat",
    gradient: "linear-gradient(145deg, #0ea5e9 0%, #0284c7 100%)",
    edgeColor: "#0369a1",
    glowColor: "rgba(2,132,199,0.28)",
  },
  {
    id: "auto_transport",
    order: 6,
    name: "قطاع السيارات والنقل",
    shortName: "السيارات والنقل",
    description: "قطع غيار، ورش صيانة وبناشر، معارض سيارات، ونقل وشحن.",
    icon: "car",
    gradient: "linear-gradient(145deg, #f43f5e 0%, #e11d48 100%)",
    edgeColor: "#be123c",
    glowColor: "rgba(244,63,94,0.28)",
  },
  {
    id: "fashion_personal",
    order: 7,
    name: "قطاع الأزياء والمستلزمات الشخصية",
    shortName: "الأزياء والذهب",
    description: "ملابس وأحذية، أقمشة، خياطة، عطور، ذهب ومجوهرات، وصالونات.",
    icon: "shirt",
    gradient: "linear-gradient(145deg, #ec4899 0%, #db2777 100%)",
    edgeColor: "#be185d",
    glowColor: "rgba(236,72,153,0.28)",
  },
  {
    id: "tech_telecom_stationery",
    order: 8,
    name: "قطاع التقنية والاتصالات والقرطاسية",
    shortName: "التقنية والاتصالات",
    description: "جوالات، كمبيوتر، شبكات Wi-Fi، مكتبات ومطابع، ودعاية وتصوير.",
    icon: "smartphone",
    gradient: "linear-gradient(145deg, #8b5cf6 0%, #7c3aed 100%)",
    edgeColor: "#5b21b6",
    glowColor: "rgba(139,92,246,0.28)",
  },
  {
    id: "furniture_appliances",
    order: 9,
    name: "قطاع الأثاث والأجهزة المنزلية",
    shortName: "الأثاث والأجهزة",
    description: "أثاث ومفروشات وسجاد، أجهزة كهربائية، وأدوات منزلية.",
    icon: "sofa",
    gradient: "linear-gradient(145deg, #14b8a6 0%, #0d9488 100%)",
    edgeColor: "#0f766e",
    glowColor: "rgba(20,184,166,0.28)",
  },
  {
    id: "agriculture_livestock",
    order: 10,
    name: "قطاع الزراعة والثروة الحيوانية",
    shortName: "الزراعة والمواشي",
    description: "مبيدات وأسمدة، مزارع دواجن وأعلاف، وتجارة مواشي وأسواق زراعية.",
    icon: "wheat",
    gradient: "linear-gradient(145deg, #84cc16 0%, #65a30d 100%)",
    edgeColor: "#4d7c0f",
    glowColor: "rgba(132,204,22,0.28)",
  },
  {
    id: "general_services",
    order: 11,
    name: "التجارة العامة والخدمات الأخرى",
    shortName: "التجارة والخدمات",
    description: "تجارة جملة وموزعون، مغاسل، عقارات، مدارس ومعاهد، ونشاط مخصص.",
    icon: "briefcase",
    gradient: "linear-gradient(145deg, #6366f1 0%, #4f46e5 100%)",
    edgeColor: "#3730a3",
    glowColor: "rgba(99,102,241,0.28)",
  },
];

export const BUSINESS_SECTORS: Record<BusinessSectorId, BusinessSectorMeta> = Object.fromEntries(
  BUSINESS_SECTOR_LIST.map((s) => [s.id, s]),
) as Record<BusinessSectorId, BusinessSectorMeta>;
