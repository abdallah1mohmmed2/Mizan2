import {
  LayoutDashboard, BookOpen, ListTree, Receipt, Landmark, Users, ShoppingCart, Building, Scale,
  ShoppingBag, Undo2, Warehouse, Barcode, UserCog, Coins, BarChart3, Network,
  ShieldCheck, DatabaseBackup, Bot, ScrollText, GitBranch, Banknote, Store, Factory, Upload,
  Cloud, ArrowLeftRight, FileSpreadsheet, Ruler, ClipboardCheck, Trash2, SlidersHorizontal,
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
    title: "1. الرئيسية والأدوات العامة",
    items: [
      { slug: "", title: "لوحة التحكم", icon: LayoutDashboard, ready: true, desc: "الشاشة الرئيسية بالأزرار الـ 9 السريعة وبطاقات أرصدة الأقسام والمؤشرات.", features: [], phase: "المرحلة 1" },
      { slug: "settings", title: "الإعدادات واستوديو النماذج", icon: SlidersHorizontal, ready: true, desc: "تخصيص الأزرار الـ 9، نماذج واتساب/SMS، الطباعة، والمظهر.", features: [], phase: "المرحلة 5" },
      { slug: "reports", title: "التقارير والتحليلات", icon: BarChart3, ready: true, desc: "التقارير المالية والمخزنية والضريبية.", features: [], phase: "المرحلة 2" },
      { slug: "trash", title: "سلة المحذوفات", icon: Trash2, ready: true, desc: "استعادة أو حذف نهائي للمستندات المحذوفة.", features: [], phase: "المرحلة 5" },
      { slug: "assistant", title: "المساعد المحاسبي الذكي", icon: Bot, ready: true, desc: "إجابات فورية مبنية على أرقام دفتر الأستاذ الفعلية.", features: [], phase: "المرحلة 5" },
    ],
  },
  {
    title: "2. العمليات المالية والحسابات",
    items: [
      { slug: "transfers", title: "قيد بسيط / حوالة / صرف", icon: ArrowLeftRight, ready: true, desc: "قيد ثنائي بالتفقيط، حوالات باستخراج نصي تلقائي، وصرف عملات.", features: [], phase: "المرحلة 5" },
      { slug: "journal", title: "القيود اليومية والمركبة", icon: BookOpen, ready: true, desc: "إنشاء وترحيل وعكس وطباعة القيود اليومية.", features: [], phase: "المرحلة 1" },
      { slug: "vouchers", title: "سندات القبض والصرف", icon: Receipt, ready: true, desc: "سندات القبض والصرف متعددة العملات.", features: [], phase: "المرحلة 2" },
      { slug: "cash-banks", title: "الصناديق والبنوك", icon: Landmark, ready: true, desc: "إدارة الصناديق والتحويلات الداخلية وكشوف الحركة.", features: [], phase: "المرحلة 2" },
      { slug: "parties", title: "العملاء والموردون", icon: Users, ready: true, desc: "بطاقات العملاء والموردين وكشوف الحساب وحدود الائتمان.", features: [], phase: "المرحلة 2" },
      { slug: "opening-balances", title: "الأرصدة الافتتاحية", icon: Scale, ready: true, desc: "إدخال الأرصدة الافتتاحية المتوازنة.", features: [], phase: "المرحلة 2" },
    ],
  },
  {
    title: "3. الفواتير والمخازن والكاشير",
    items: [
      { slug: "pos", title: "الكاشير (POS) والورديات", icon: Store, ready: true, desc: "بيع سريع بالباركود مع الورديات والطباعة الحرارية.", features: [], phase: "المرحلة 4" },
      { slug: "sales", title: "المبيعات وفواتير البيع", icon: ShoppingCart, ready: true, desc: "فواتير البيع النقدية والآجلة.", features: [], phase: "المرحلة 2" },
      { slug: "purchases", title: "المشتريات وفواتير الشراء", icon: ShoppingBag, ready: true, desc: "فواتير الشراء والموردين.", features: [], phase: "المرحلة 2" },
      { slug: "returns", title: "المرتجعات", icon: Undo2, ready: true, desc: "مرتجعات المبيعات والمشتريات.", features: [], phase: "المرحلة 2" },
      { slug: "quotes", title: "عروض الأسعار والطلبيات", icon: FileSpreadsheet, ready: true, desc: "إعداد عروض الأسعار والطلبيات وتحويلها لفواتير.", features: [], phase: "المرحلة 5" },
      { slug: "inventory", title: "إدارة المخازن والمستودعات", icon: Warehouse, ready: true, desc: "أرصدة وتحويلات وتسويات المستودعات.", features: [], phase: "المرحلة 3" },
      { slug: "items", title: "الأصناف والباركود", icon: Barcode, ready: true, desc: "بطاقات الأصناف والأسعار وحدود الطلب.", features: [], phase: "المرحلة 3" },
      { slug: "audit-tools", title: "الجرد والأسعار وتدقيق الصرف", icon: ClipboardCheck, ready: true, desc: "جرد أعمى، تحديث جماعي للأسعار، وفحص أسعار صرف الفواتير.", features: [], phase: "المرحلة 5" },
      { slug: "manufacturing", title: "التصنيع وقوائم المواد", icon: Factory, ready: true, desc: "قوائم المواد (BOM) وأوامر الإنتاج.", features: [], phase: "المرحلة 4" },
    ],
  },
  {
    title: "4. التمتير والمقاسات والأصول",
    items: [
      { slug: "metering", title: "التمتير والمقاسات", icon: Ruler, ready: true, desc: "صيغ أبعاد مخصصة وتقريب المتر وترحيل فوري.", features: [], phase: "المرحلة 5" },
      { slug: "payroll", title: "الموظفون والرواتب", icon: UserCog, ready: true, desc: "دليل الموظفين ومسيّر الرواتب الشهري.", features: [], phase: "المرحلة 4" },
      { slug: "fixed-assets", title: "الأصول الثابتة والإهلاك", icon: Banknote, ready: true, desc: "سجل الأصول والإهلاك الشهري والاستبعاد.", features: [], phase: "المرحلة 4" },
    ],
  },
  {
    title: "5. دليل الحسابات والعملات",
    items: [
      { slug: "accounts", title: "دليل الحسابات", icon: ListTree, ready: true, desc: "شجرة الحسابات متعددة المستويات.", features: [], phase: "المرحلة 2" },
      { slug: "currencies", title: "العملات وأسعار الصرف", icon: Coins, ready: true, desc: "إدارة العملات وإعادة تقييم فروق العملة.", features: [], phase: "المرحلة 2" },
      { slug: "cost-centers", title: "مراكز التكلفة", icon: Network, ready: true, desc: "توزيع الإيرادات والمصروفات على مراكز التكلفة.", features: [], phase: "المرحلة 3" },
    ],
  },
  {
    title: "6. النسخ الاحتياطي والسحابة",
    items: [
      { slug: "cloud", title: "المزامنة السحابية (Firebase)", icon: Cloud, ready: true, desc: "تسجيل Google، أدوار RBAC، ومزامنة الأجهزة وحل التعارضات.", features: [], phase: "المرحلة 5" },
      { slug: "backup", title: "النسخ الاحتياطي والاستعادة", icon: DatabaseBackup, ready: true, desc: "تصدير واستيراد JSON ببصمة SHA-256.", features: [], phase: "المرحلة 3" },
      { slug: "import", title: "استيراد البيانات (Excel / CSV)", icon: Upload, ready: true, desc: "استيراد الحسابات والأطراف والأصناف.", features: [], phase: "المرحلة 4" },
    ],
  },
  {
    title: "7. الشركة والصلاحيات والتدقيق",
    items: [
      { slug: "company", title: "ملف الشركة وترحيل العملة", icon: Building, ready: true, desc: "بيانات المنشأة وكلمة مرور المدير وترحيل العملة.", features: [], phase: "المرحلة 1" },
      { slug: "branches", title: "الفروع والشركات والتقرير الموحّد", icon: GitBranch, ready: true, desc: "تعدد الشركات المعزولة والفروع والتقرير المجمّع.", features: [], phase: "المرحلة 3" },
      { slug: "users", title: "المستخدمون والأدوار المحلية", icon: ShieldCheck, ready: true, desc: "إدارة مشغلي الجهاز ومصفوفة الصلاحيات.", features: [], phase: "المرحلة 3" },
      { slug: "audit", title: "سجل العمليات والتدقيق", icon: ScrollText, ready: true, desc: "سجل غير قابل للتعديل لكل العمليات.", features: [], phase: "المرحلة 3" },
    ],
  },
];

export const ALL_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);
export const hrefOf = (it: NavItem) => (it.slug ? `/${it.slug}` : "/");
