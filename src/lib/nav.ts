import {
  LayoutDashboard, BookOpen, ListTree, Receipt, Landmark, Users, ShoppingCart, Building, Scale,
  ShoppingBag, Undo2, Warehouse, Barcode, UserCog, Building2, Coins, BarChart3, Network,
  ShieldCheck, DatabaseBackup, Bot, ScrollText, GitBranch, Banknote, type LucideIcon,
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
    title: "الرئيسية",
    items: [
      { slug: "", title: "لوحة التحكم", icon: LayoutDashboard, ready: true, desc: "", features: [], phase: "المرحلة 1" },
    ],
  },
  {
    title: "المحاسبة العامة",
    items: [
      { slug: "opening-balances", title: "الأرصدة الافتتاحية", icon: Scale, ready: true, desc: "إدخال أرصدة الحسابات والعملاء والموردين بتاريخ افتتاح محدد وترحيلها بقيد متوازن.", features: ["دعم العملات المتعددة", "منع تكرار القيد الافتتاحي", "التحقق من توازن المدين والدائن"], phase: "المرحلة 2" },
      { slug: "accounts", title: "دليل الحسابات", icon: ListTree, ready: true, desc: "شجرة حسابات متعددة المستويات مع طبيعة الحساب والعملة وحسابات التحكم.", features: ["إضافة وتعديل الحسابات الرئيسية والفرعية", "ربط الحسابات بمراكز التكلفة", "منع حذف حساب عليه حركة"], phase: "المرحلة 2" },
      { slug: "journal", title: "القيود اليومية", icon: BookOpen, ready: true, desc: "عرض كل القيود المرحّلة والمسودات مع الفرز والتصفية والتصدير.", features: [], phase: "المرحلة 1 (عرض مبدئي)" },
      { slug: "vouchers", title: "سندات القبض والصرف", icon: Receipt, ready: true, desc: "إدارة سندات القبض والصرف النقدية والبنكية مع الطباعة.", features: ["سندات متعددة العملات", "ربط السند بفاتورة أو عميل/مورد", "طباعة A4 وحرارية"], phase: "المرحلة 2" },
      { slug: "cash-banks", title: "الصناديق والبنوك", icon: Landmark, desc: "كشوفات الصناديق والحسابات البنكية، التحويلات والتسوية البنكية.", features: ["تحويل بين الصناديق والبنوك", "التسوية البنكية", "أرصدة بالعملة الأصلية والأساسية"], phase: "المرحلة 2" },
      { slug: "currencies", title: "العملات وأسعار الصرف", icon: Coins, desc: "إدارة العملات وأسعار الصرف وفروق العملة مع حفظ السعر لكل معاملة.", features: ["العملة الأساسية", "سجل تاريخي للأسعار", "حساب فروق العملة"], phase: "المرحلة 2" },
      { slug: "cost-centers", title: "مراكز التكلفة", icon: Network, desc: "توزيع الإيرادات والمصروفات على مراكز التكلفة وتحليل ربحية كل مركز.", features: ["شجرة مراكز التكلفة", "تقارير ربحية", "توزيع تلقائي"], phase: "المرحلة 3" },
    ],
  },
  {
    title: "المبيعات والمشتريات",
    items: [
      { slug: "parties", title: "العملاء والموردون", icon: Users, ready: true, desc: "بطاقات العملاء والموردين وكشوف الحساب وحدود الائتمان.", features: ["كشف حساب تفصيلي", "حدود الائتمان وأعمار الديون", "مراسلات وتذكيرات"], phase: "المرحلة 2" },
      { slug: "sales", title: "المبيعات وفواتير البيع", icon: ShoppingCart, ready: true, desc: "فواتير البيع النقدية والآجلة مع توليد القيود تلقائياً.", features: ["فاتورة بيع بالباركود", "طباعة حرارية", "ربط المخزون وتكلفة البضاعة"], phase: "المرحلة 2" },
      { slug: "purchases", title: "المشتريات وفواتير الشراء", icon: ShoppingBag, ready: true, desc: "فواتير الشراء وأوامر التوريد وتسجيل المدفوعات للموردين.", features: ["أوامر شراء", "تكلفة الاستيراد", "مشتريات بعملات أجنبية"], phase: "المرحلة 2" },
      { slug: "returns", title: "المرتجعات", icon: Undo2, ready: true, desc: "مرتجعات المبيعات والمشتريات مع القيود العكسية للمخزون.", features: ["مرتجع جزئي أو كلي", "ربط بالفاتورة الأصلية"], phase: "المرحلة 2" },
    ],
  },
  {
    title: "المخزون",
    items: [
      { slug: "inventory", title: "المخزون والمستودعات", icon: Warehouse, ready: true, desc: "حركة المخزون والمستودعات والجرد والتحويل بين المستودعات.", features: ["أرصدة لكل مستودع", "الجرد والتسويات", "حدود إعادة الطلب"], phase: "المرحلة 3" },
      { slug: "items", title: "الأصناف والباركود", icon: Barcode, ready: true, desc: "بطاقات الأصناف ووحدات القياس والباركود وقوائم الأسعار.", features: ["طباعة ملصقات الباركود", "وحدات متعددة", "قوائم أسعار"], phase: "المرحلة 3" },
    ],
  },
  {
    title: "الموارد والأصول",
    items: [
      { slug: "payroll", title: "الموظفون والرواتب", icon: UserCog, desc: "بيانات الموظفين وكشوف الرواتب والسلف والاستقطاعات.", features: ["مسيّر رواتب شهري", "سلف واستقطاعات", "قيد رواتب تلقائي"], phase: "المرحلة 4" },
      { slug: "fixed-assets", title: "الأصول الثابتة والإهلاك", icon: Banknote, desc: "سجل الأصول وجداول الإهلاك والقيود الشهرية التلقائية.", features: ["طرق إهلاك متعددة", "استبعاد الأصول", "قيود إهلاك آلية"], phase: "المرحلة 4" },
    ],
  },
  {
    title: "التقارير",
    items: [
      { slug: "reports", title: "التقارير المالية", icon: BarChart3, desc: "ميزان المراجعة، دفتر الأستاذ، اليومية، قائمة الدخل، الميزانية، والتدفقات النقدية.", features: ["ميزان المراجعة", "الميزانية العمومية وقائمة الدخل", "إقفال الفترات المالية", "تصدير PDF وExcel"], phase: "المرحلة 2" },
    ],
  },
  {
    title: "الإدارة والنظام",
    items: [
      { slug: "company", title: "ملف الشركة", icon: Building, ready: true, desc: "بيانات المنشأة والعملة الأساسية والسنة المالية.", features: ["بيانات الشركة والفرع", "العملة الأساسية", "بداية السنة المالية"], phase: "المرحلة 1" },
      { slug: "assistant", title: "المساعد المحاسبي الذكي", icon: Bot, desc: "اسأل عن بياناتك المحاسبية الفعلية. تتوفر نسخة أولية من نافذة المساعد من الشريط العلوي.", features: ["أسئلة حرة مبنية على بياناتك", "تفسير القيود والتحذير من الأخطاء"], phase: "المرحلة 5" },
      { slug: "branches", title: "الفروع والمؤسسات", icon: GitBranch, desc: "إدارة الشركات والفروع مع عزل كامل لبيانات كل شركة.", features: ["تعدد الشركات", "تقارير موحدة", "صلاحيات لكل فرع"], phase: "المرحلة 3" },
      { slug: "users", title: "المستخدمون والصلاحيات", icon: ShieldCheck, desc: "الأدوار والصلاحيات الدقيقة لكل شاشة وعملية.", features: ["أدوار وصلاحيات", "قيود على الفترات والمبالغ", "مصادقة ثنائية"], phase: "المرحلة 3" },
      { slug: "backup", title: "النسخ الاحتياطي والاستعادة", icon: DatabaseBackup, desc: "نسخ احتياطي مجدول محلي وسحابي مع استعادة آمنة.", features: ["جدولة تلقائية", "تشفير النسخ", "استعادة نقطة زمنية"], phase: "المرحلة 3" },
      { slug: "audit", title: "سجل العمليات والتدقيق", icon: ScrollText, desc: "سجل غير قابل للتعديل لكل عملية: من، متى، ماذا تغيّر.", features: ["قبل/بعد التعديل", "تصفية بالمستخدم والوحدة", "تصدير للمدققين"], phase: "المرحلة 3" },
    ],
  },
];

export const ALL_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);
export const hrefOf = (it: NavItem) => (it.slug ? `/${it.slug}` : "/");
