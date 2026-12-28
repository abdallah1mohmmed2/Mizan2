import {
  LayoutDashboard, BookOpen, ListTree, Receipt, Landmark, Users, ShoppingCart, Building, Scale,
  ShoppingBag, Undo2, Warehouse, Barcode, UserCog, Coins, BarChart3, Network,
  ShieldCheck, DatabaseBackup, Bot, ScrollText, GitBranch, Banknote, Store, Factory, Upload,
  Cloud, ArrowLeftRight, FileSpreadsheet, Ruler, ClipboardCheck, Trash2, SlidersHorizontal, Stethoscope, UtensilsCrossed, Zap, HardHat, Car, Shirt, Smartphone, Sofa, Sprout, Briefcase, Database,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  slug: string; // "" = الرئيسية
  title: string;
  icon: LucideIcon;
  ready?: boolean;
  desc: string;
  features: string[];
  phase: string;
}
export interface NavGroup { title: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  {
    title: "نظرة عامة",
    items: [
      { slug: "", title: "لوحة التحكم", icon: LayoutDashboard, ready: true, desc: "ملخص المؤشرات المالية، الرسوم البيانية، والإجراءات السريعة.", features: [], phase: "المرحلة 1" },
      { slug: "reports", title: "التقارير المالية", icon: BarChart3, ready: true, desc: "ميزان المراجعة، قائمة الدخل، الميزانية، الضريبة، وأعمار الديون.", features: [], phase: "المرحلة 2" },
      { slug: "assistant", title: "المساعد المحاسبي", icon: Bot, ready: true, desc: "إجابات فورية مستندة إلى أرقام دفتر الأستاذ الفعلية.", features: [], phase: "المرحلة 5" },
    ],
  },
  {
    title: "المبيعات والعملاء",
    items: [
      { slug: "pos", title: "نقطة البيع (POS)", icon: Store, ready: true, desc: "بيع سريع بالباركود مع إدارة الورديات والطباعة الحرارية.", features: [], phase: "المرحلة 4" },
      { slug: "sales", title: "فواتير المبيعات", icon: ShoppingCart, ready: true, desc: "إنشاء وإدارة فواتير البيع النقدية والآجلة.", features: [], phase: "المرحلة 2" },
      { slug: "quotes", title: "عروض الأسعار", icon: FileSpreadsheet, ready: true, desc: "إعداد عروض الأسعار والطلبيات وتحويلها لفواتير.", features: [], phase: "المرحلة 5" },
      { slug: "returns", title: "المرتجعات", icon: Undo2, ready: true, desc: "مرتجعات المبيعات والمشتريات المرتبطة بالفواتير الأصلية.", features: [], phase: "المرحلة 2" },
      { slug: "parties", title: "العملاء والموردون", icon: Users, ready: true, desc: "بطاقات العملاء والموردين وكشوف الحساب وحدود الائتمان.", features: [], phase: "المرحلة 2" },
    ],
  },
  {
    title: "المشتريات والمخزون",
    items: [
      { slug: "purchases", title: "فواتير المشتريات", icon: ShoppingBag, ready: true, desc: "تسجيل فواتير الشراء ومتابعة أرصدة الموردين.", features: [], phase: "المرحلة 2" },
      { slug: "inventory", title: "المخازن والمستودعات", icon: Warehouse, ready: true, desc: "أرصدة وتحويلات وتسويات المستودعات.", features: [], phase: "المرحلة 3" },
      { slug: "items", title: "الأصناف والباركود", icon: Barcode, ready: true, desc: "بطاقات الأصناف والأسعار ووحدات القياس وحدود الطلب.", features: [], phase: "المرحلة 3" },
      { slug: "audit-tools", title: "الجرد والأسعار", icon: ClipboardCheck, ready: true, desc: "الجرد الأعمى، تحديث الأسعار الجماعي، وتدقيق الصرف.", features: [], phase: "المرحلة 5" },
      { slug: "manufacturing", title: "التصنيع والمواد", icon: Factory, ready: true, desc: "قوائم المواد (BOM) وأوامر الإنتاج.", features: [], phase: "المرحلة 4" },
      { slug: "metering", title: "التمتير والمقاسات", icon: Ruler, ready: true, desc: "حساب الأبعاد والأمتار المربعة والترحيل الفوري.", features: [], phase: "المرحلة 5" },
      { slug: "retail-ops", title: "أدوات التجزئة والغذائيات", icon: Store, ready: true, desc: "التفكيك، التالف والبايت، تحديث الأسعار، العروض، باركود الميزان، ودورة السوق اليومية.", features: [], phase: "المرحلة 5" },
      { slug: "health-ops", title: "العمليات الطبية والصحية", icon: Stethoscope, ready: true, desc: "FEFO والبدائل والتأمين، ملفات المرضى ونسب الأطباء، باقات المختبر، مقاسات النظر، وضمان الأجهزة.", features: [], phase: "المرحلة 5" },
      { slug: "hospitality-ops", title: "عمليات المطاعم والضيافة", icon: UtensilsCrossed, ready: true, desc: "خريطة الطاولات وKDS، متغيرات الكافيه والولاء، الغرف والفوليو، وحجوزات القاعات.", features: [], phase: "المرحلة 5" },
      { slug: "stations-ops", title: "عمليات المحطات والطاقة", icon: Zap, ready: true, desc: "الضخ والشركاء، فاقد الكهرباء، الطرمبات والخزانات، عهدة أسطوانات الغاز، ومنظومات الطاقة الشمسية.", features: [], phase: "المرحلة 5" },
      { slug: "construction-ops", title: "عمليات البناء والمقاولات", icon: HardHat, ready: true, desc: "القلابات والتسليم الجزئي، تلوين الدهانات والفنيين، أوامر الورشة، الكراتين والطبعة، والمستخلصات والعهد.", features: [], phase: "المرحلة 5" },
      { slug: "auto-ops", title: "عمليات السيارات والنقل", icon: Car, ready: true, desc: "أرقام القطع والتوافق والبدائل، كروت الصيانة، المعارض والأقساط والتأجير، وبوالص الشحن وتصفية الرحلات.", features: [], phase: "المرحلة 5" },
      { slug: "fashion-ops", title: "الأزياء والمستلزمات الشخصية", icon: Shirt, ready: true, desc: "مصفوفة المقاسات والألوان، طاقات الأقمشة والفضلات، قياسات الخياطة، تركيب العطور والتستر، الذهب والكسر، وخدمات الصالون.", features: [], phase: "المرحلة 5" },
      { slug: "tech-ops", title: "التقنية والاتصالات والقرطاسية", icon: Smartphone, ready: true, desc: "IMEI والصيانة والشحن، تجميعات الكمبيوتر، كروت Wi-Fi والموزعون، عداد التصوير والمطابع، وتمتير اللوحات والاستوديو.", features: [], phase: "المرحلة 5" },
      { slug: "furniture-ops", title: "الأثاث والأجهزة المنزلية", icon: Sofa, ready: true, desc: "طلبيات التفصيل والأبعاد والدفعات، سيريال الأجهزة والضمان والتوصيل والتركيب، وتفكيك أطقم الأدوات المنزلية.", features: [], phase: "المرحلة 5" },
      { slug: "agri-ops", title: "الزراعة والمواشي والدواجن", icon: Sprout, ready: true, desc: "المبيدات والبدائل وديون الموسم، دورات الدواجن والنافق ومعامل FCR، قطعان المواشي وتصفية الدلالة وعهدة الصناديق.", features: [], phase: "المرحلة 5" },
      { slug: "services-ops", title: "التجارة العامة والخدمات", icon: Briefcase, ready: true, desc: "سيارات التوزيع وشرائح التسعير والبونص، تذاكر المغاسل وغسيل السيارات، العقارات وتصفية الملاك والسمسرة، المدارس والأقساط والدورات، ومعالج النشاط المخصص.", features: [], phase: "المرحلة 5" },
    ],
  },
  {
    title: "المحاسبة والمالية",
    items: [
      { slug: "journal", title: "القيود اليومية", icon: BookOpen, ready: true, desc: "إنشاء وترحيل وعكس وطباعة القيود اليومية والمركبة.", features: [], phase: "المرحلة 1" },
      { slug: "transfers", title: "حوالات وصرف سريع", icon: ArrowLeftRight, ready: true, desc: "قيد ثنائي بسيط، حوالات مالية، وصرف عملات.", features: [], phase: "المرحلة 5" },
      { slug: "vouchers", title: "سندات القبض والصرف", icon: Receipt, ready: true, desc: "سندات القبض والصرف متعددة العملات.", features: [], phase: "المرحلة 2" },
      { slug: "cash-banks", title: "الصناديق والبنوك", icon: Landmark, ready: true, desc: "إدارة السيولة والتحويلات الداخلية وكشوف الحركة.", features: [], phase: "المرحلة 2" },
      { slug: "accounts", title: "دليل الحسابات", icon: ListTree, ready: true, desc: "شجرة الحسابات متعددة المستويات.", features: [], phase: "المرحلة 2" },
      { slug: "currencies", title: "العملات وأسعار الصرف", icon: Coins, ready: true, desc: "أسعار الصرف وإعادة تقييم فروق العملة.", features: [], phase: "المرحلة 2" },
      { slug: "cost-centers", title: "مراكز التكلفة", icon: Network, ready: true, desc: "تحليل الإيرادات والمصروفات حسب مراكز التكلفة.", features: [], phase: "المرحلة 3" },
      { slug: "opening-balances", title: "الأرصدة الافتتاحية", icon: Scale, ready: true, desc: "إدخال الأرصدة الافتتاحية المتوازنة للحسابات والأصناف.", features: [], phase: "المرحلة 2" },
    ],
  },
  {
    title: "الموارد والأصول",
    items: [
      { slug: "payroll", title: "الموظفون والرواتب", icon: UserCog, ready: true, desc: "دليل الموظفين ومسيّر الرواتب الشهري.", features: [], phase: "المرحلة 4" },
      { slug: "fixed-assets", title: "الأصول الثابتة", icon: Banknote, ready: true, desc: "سجل الأصول والإهلاك الشهري والاستبعاد.", features: [], phase: "المرحلة 4" },
    ],
  },
  {
    title: "الإدارة والنظام",
    items: [
      { slug: "company", title: "ملف الشركة والعملة", icon: Building, ready: true, desc: "بيانات المنشأة وكلمة مرور المدير وترحيل العملة.", features: [], phase: "المرحلة 1" },
      { slug: "branches", title: "الفروع والشركات", icon: GitBranch, ready: true, desc: "إدارة الشركات المعزولة والفروع والتقرير المجمّع.", features: [], phase: "المرحلة 3" },
      { slug: "users", title: "المستخدمون والصلاحيات", icon: ShieldCheck, ready: true, desc: "إدارة المشغلين ومصفوفة الصلاحيات المحلية.", features: [], phase: "المرحلة 3" },
      { slug: "audit", title: "سجل التدقيق", icon: ScrollText, ready: true, desc: "سجل العمليات والقيود العكسية وترحيلات العملة.", features: [], phase: "المرحلة 3" },
      { slug: "backup", title: "النسخ الاحتياطي", icon: DatabaseBackup, ready: true, desc: "تصدير واستعادة البيانات بصيغة JSON ببصمة SHA-256.", features: [], phase: "المرحلة 3" },
      { slug: "database", title: "قاعدة بيانات SQLite", icon: Database, ready: true, desc: "قاعدة SQLite محلية متكاملة (46 جدولاً) تخدم جميع الـ 11 قطاعاً و52 نشاطاً مع التصدير والاستيراد ومحرر SQL.", features: [], phase: "المرحلة 5" },
      { slug: "import", title: "استيراد البيانات", icon: Upload, ready: true, desc: "استيراد الحسابات والأطراف والأصناف من Excel وCSV.", features: [], phase: "المرحلة 4" },
      { slug: "cloud", title: "المزامنة السحابية", icon: Cloud, ready: true, desc: "ربط الحساب السحابي ومزامنة الأجهزة وحل التعارضات.", features: [], phase: "المرحلة 5" },
      { slug: "settings", title: "الإعدادات والمظهر", icon: SlidersHorizontal, ready: true, desc: "تخصيص الأزرار السريعة، القوالب، الطباعة، والمظهر.", features: [], phase: "المرحلة 5" },
      { slug: "trash", title: "سلة المحذوفات", icon: Trash2, ready: true, desc: "استعادة أو حذف نهائي للمستندات المحذوفة.", features: [], phase: "المرحلة 5" },
    ],
  },
];

export const ALL_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);
export const hrefOf = (it: NavItem) => (it.slug ? `/${it.slug}` : "/");
