import type { BusinessSectorId } from "./business-sectors";

export type TableDomain = "catalog" | "core" | "accounting" | "inventory" | "hr_assets" | "sector_ops";

export interface SqliteTableMeta {
  name: string;
  titleAr: string;
  domain: TableDomain;
  description: string;
  sectorId?: BusinessSectorId;
}

export const DOMAIN_LABELS: Record<TableDomain, string> = {
  catalog: "فهرس القطاعات والأنشطة والأقسام",
  core: "المنشأة والإدارة والتهيئة",
  accounting: "المحاسبة والقيود والأطراف",
  inventory: "الأصناف والمخازن ونقطة البيع",
  hr_assets: "الموارد البشرية والأصول الثابتة",
  sector_ops: "القطاعات التشغيلية المتخصصة (11 قطاعاً)",
};

export const SECTOR_OPS_TABLE_MAP: Record<BusinessSectorId, { table: string; storagePrefix: string; route: string }> = {
  retail_food: { table: "ops_retail_food", storagePrefix: "mizan-retail-ops:", route: "/retail-ops" },
  health_medical: { table: "ops_health_medical", storagePrefix: "mizan-health-ops:", route: "/health-ops" },
  restaurants_hospitality: { table: "ops_hospitality", storagePrefix: "mizan-hospitality-ops:", route: "/hospitality-ops" },
  stations_energy_water: { table: "ops_stations_energy", storagePrefix: "mizan-stations-ops:", route: "/stations-ops" },
  construction_workshops: { table: "ops_construction", storagePrefix: "mizan-construction-ops:", route: "/construction-ops" },
  auto_transport: { table: "ops_auto_transport", storagePrefix: "mizan-auto-ops:", route: "/auto-ops" },
  fashion_personal: { table: "ops_fashion_personal", storagePrefix: "mizan-fashion-ops:", route: "/fashion-ops" },
  tech_telecom_stationery: { table: "ops_tech_media", storagePrefix: "mizan-tech-ops:", route: "/tech-ops" },
  furniture_appliances: { table: "ops_furniture_appliances", storagePrefix: "mizan-furniture-ops:", route: "/furniture-ops" },
  agriculture_livestock: { table: "ops_agriculture", storagePrefix: "mizan-agri-ops:", route: "/agri-ops" },
  general_services: { table: "ops_general_services", storagePrefix: "mizan-services-ops:", route: "/services-ops" },
};

/** Optional companion "Pro Suite" localStorage prefixes per sector synced into ops_records and state_json.proSuite. */
export const SECTOR_PRO_STORAGE_PREFIX: Partial<Record<BusinessSectorId, string>> = {
  health_medical: "mizan-medical-pro:",
  stations_energy_water: "mizan-stations-pro:",
  construction_workshops: "mizan-construction-pro:",
};

/** Exact 48-table normalized SQLite 3 catalog covering all 11 sectors, 52 activities, EMR, and core ERP modules. */
export const SQLITE_TABLES_META: SqliteTableMeta[] = [
  // Catalog (3)
  { name: "sectors_catalog", titleAr: "دليل القطاعات (11 قطاعاً)", domain: "catalog", description: "القطاعات الاقتصادية الرئيسية وترتيبها وأيقوناتها." },
  { name: "activities_catalog", titleAr: "دليل الأنشطة (52 نشاطاً)", domain: "catalog", description: "ربط كل نشاط بقطاعه وميزاته ومسار تشغيله وجدوله." },
  { name: "modules_catalog", titleAr: "دليل شاشات وأقسام النظام", domain: "catalog", description: "كافة شاشات ميزان وربطها بالجداول الأساسية." },

  // Core & Admin (6)
  { name: "companies", titleAr: "الشركات ومساحات العمل", domain: "core", description: "الشركات المعزولة، العملة الأساسية، وأسعار الصرف." },
  { name: "branches", titleAr: "الفروع", domain: "core", description: "فروع كل شركة وبيانات التواصل والحالة." },
  { name: "local_users", titleAr: "المستخدمون والصلاحيات", domain: "core", description: "المشغلون والأدوار وبصمة رمز الدخول." },
  { name: "audit_logs", titleAr: "سجل التدقيق", domain: "core", description: "سجل التغييرات وترحيلات العملة والنسخ الاحتياطي." },
  { name: "trash_items", titleAr: "سلة المحذوفات", domain: "core", description: "السجلات المحذوفة مؤقتاً القابلة للاستعادة." },
  { name: "app_preferences", titleAr: "التفضيلات وإعدادات المظهر", domain: "core", description: "الأزرار السريعة، القوالب، إعدادات الطباعة والمظهر." },

  // Accounting & Parties (9)
  { name: "accounts", titleAr: "دليل الحسابات", domain: "accounting", description: "شجرة الحسابات الفرعية والرئيسية متعددة العملات." },
  { name: "cost_centers", titleAr: "مراكز التكلفة", domain: "accounting", description: "مراكز التكلفة والموازنات التقديرية." },
  { name: "currencies_meta", titleAr: "العملات وأسعار الصرف", domain: "accounting", description: "بيانات العملات وأسعارها مقابل العملة الأساسية." },
  { name: "parties", titleAr: "العملاء والموردون", domain: "accounting", description: "ملفات الأطراف وحدود الائتمان والبيانات الإضافية." },
  { name: "journal_entries", titleAr: "القيود اليومية (الرأس)", domain: "accounting", description: "رؤوس القيود والفواتير والسندات والقيود العكسية." },
  { name: "journal_lines", titleAr: "سطور القيود اليومية", domain: "accounting", description: "المدين والدائن مرتبطاً بالحساب والطرف ومركز التكلفة." },
  { name: "journal_templates", titleAr: "قوالب القيود الجاهزة", domain: "accounting", description: "قوالب القيد المتكررة لتسريع الإدخال." },
  { name: "journal_recurring_rules", titleAr: "قواعد القيود الدورية", domain: "accounting", description: "جداول القيود التلقائية الشهرية والسنوية." },
  { name: "quotes", titleAr: "عروض الأسعار والطلبيات", domain: "accounting", description: "عروض الأسعار القابلة للتحويل إلى فواتير." },

  // Inventory, POS, Manufacturing & Metering (13)
  { name: "item_categories", titleAr: "تصنيفات الأصناف والصناديق", domain: "inventory", description: "تصنيفات الأصناف وربط كل تصنيف بصندوقه." },
  { name: "unit_catalog", titleAr: "دليل وحدات القياس", domain: "inventory", description: "الوحدات الافتراضية والمخصصة لكل منشأة." },
  { name: "warehouses", titleAr: "المخازن والمستودعات", domain: "inventory", description: "المخازن والفروع وحالة التفعيل." },
  { name: "items", titleAr: "الأصناف والباركود", domain: "inventory", description: "الأسعار، التكلفة، الباركود، والوحدات البديلة." },
  { name: "warehouse_stocks", titleAr: "أرصدة المخازن", domain: "inventory", description: "كمية كل صنف داخل كل مخزن." },
  { name: "stocktakes", titleAr: "محاضر الجرد", domain: "inventory", description: "جلسات الجرد الأعمى والفروقات المخزنية." },
  { name: "manufacturing_boms", titleAr: "قوائم المواد (BOM)", domain: "inventory", description: "وصفات التصنيع والخلطات ومكوناتها." },
  { name: "production_orders", titleAr: "أوامر الإنتاج", domain: "inventory", description: "أوامر التشغيل وتكلفة المواد والتصنيع." },
  { name: "pos_shifts", titleAr: "ورديات نقطة البيع", domain: "inventory", description: "مبيعات الوردية، النقدي، الآجل، والعهدة." },
  { name: "pos_parked_carts", titleAr: "السلات المعلّقة (POS)", domain: "inventory", description: "الفواتير المؤقتة المحفوظة في الكاشير." },
  { name: "pos_receipts", titleAr: "آخر إيصالات الكاشير", domain: "inventory", description: "سجل الإيصالات الحرارية الأخيرة." },
  { name: "metering_accounts", titleAr: "حسابات العدادات والتمتير", domain: "inventory", description: "أرقام العدادات والقراءات الأخيرة والأسعار." },
  { name: "metering_invoices", titleAr: "فواتير العدادات والتمتير", domain: "inventory", description: "مطالبات الاستهلاك والمقاسات الدورية." },

  // HR & Fixed Assets (3)
  { name: "employees", titleAr: "الموظفون", domain: "hr_assets", description: "بيانات الموظفين والرواتب والبدلات." },
  { name: "payroll_runs", titleAr: "مسيّرات الرواتب", domain: "hr_assets", description: "الاستحقاق والصرف والقيود المرتبطة." },
  { name: "fixed_assets", titleAr: "الأصول الثابتة والإهلاك", domain: "hr_assets", description: "سجل الأصول وطريقة وسجل الإهلاك." },

  // Specialized Sector Ops (11 dedicated + 1 flattened queryable table = 12)
  { name: "ops_retail_food", titleAr: "قطاع التجزئة والغذائيات", domain: "sector_ops", sectorId: "retail_food", description: "البقالة، السوبرماركت، الخضار، الملاحم، المخابز، العطارة، القات." },
  { name: "ops_health_medical", titleAr: "القطاع الصحي والطبي", domain: "sector_ops", sectorId: "health_medical", description: "الصيدليات، العيادات، المختبرات، النظارات، المستلزمات الطبية." },
  { name: "ops_hospitality", titleAr: "قطاع المطاعم والضيافة", domain: "sector_ops", sectorId: "restaurants_hospitality", description: "المطاعم وKDS، الكافيهات، الفنادق، القاعات." },
  { name: "ops_stations_energy", titleAr: "قطاع المحطات والطاقة والمياه", domain: "sector_ops", sectorId: "stations_energy_water", description: "المياه، الكهرباء، الوقود، الغاز، الطاقة الشمسية." },
  { name: "ops_construction", titleAr: "قطاع البناء والمقاولات والورش", domain: "sector_ops", sectorId: "construction_workshops", description: "مواد البناء، السباكة والدهانات، الورش، السيراميك، المقاولات." },
  { name: "ops_auto_transport", titleAr: "قطاع السيارات والنقل", domain: "sector_ops", sectorId: "auto_transport", description: "قطع الغيار، الورش، المعارض والتأجير، النقل والشحن." },
  { name: "ops_fashion_personal", titleAr: "قطاع الأزياء والذهب والصالونات", domain: "sector_ops", sectorId: "fashion_personal", description: "الملابس، الأقمشة، الخياطة، العطور، الذهب، الصالونات." },
  { name: "ops_tech_media", titleAr: "قطاع التقنية والاتصالات والقرطاسية", domain: "sector_ops", sectorId: "tech_telecom_stationery", description: "الجوالات، الكمبيوتر، Wi-Fi، المكتبات، الدعاية والتصوير." },
  { name: "ops_furniture_appliances", titleAr: "قطاع الأثاث والأجهزة المنزلية", domain: "sector_ops", sectorId: "furniture_appliances", description: "الأثاث والسجاد، الأجهزة الكهربائية، الأدوات المنزلية." },
  { name: "ops_agriculture", titleAr: "قطاع الزراعة والمواشي والدواجن", domain: "sector_ops", sectorId: "agriculture_livestock", description: "المبيدات والمواسم، الدواجن ومعامل FCR، المواشي والدلالة." },
  { name: "ops_general_services", titleAr: "قطاع التجارة العامة والخدمات", domain: "sector_ops", sectorId: "general_services", description: "المناديب والجملة، المغاسل، العقارات، المدارس، النشاط المخصص." },
  { name: "ops_records", titleAr: "السجلات التشغيلية الموحّدة", domain: "sector_ops", description: "فهرس علائقي موحّد قابل للاستعلام بـ SQL لكل سجل تشغيلي داخل القطاعات." },
  // Integrated Clinics & Medical Centers (exact 2 clinical tables)
  { name: "medical_visits", titleAr: "الزيارات السريرية (EMR)", domain: "sector_ops", sectorId: "health_medical", description: "زيارات المرضى، الأقسام الطبية، العلامات الحيوية، التشخيص، وبيانات التخصص الديناميكية." },
  { name: "prescriptions_and_orders", titleAr: "الروشتات وطلبات المختبر والأشعة", domain: "sector_ops", sectorId: "health_medical", description: "الروشتات (rx) وطلبات المختبر (lab) والأشعة (radiology) ومعمل الأسنان (dental_lab)." },
];

export const SQLITE_SCHEMA_VERSION = 3;

export const SQLITE_DDL = `-- ============================================================================
-- Mizan Smart ERP — Unified SQLite 3 Schema (v${SQLITE_SCHEMA_VERSION})
-- Exact Tables: ${SQLITE_TABLES_META.length} Normalized Tables + 3 Reporting Views
-- Covers: All 11 Sectors, All 52 Activities, and All Core ERP Modules
-- ============================================================================

PRAGMA foreign_keys = ON;
PRAGMA user_version = ${SQLITE_SCHEMA_VERSION};

-- 1. sectors_catalog
CREATE TABLE IF NOT EXISTS sectors_catalog (
  id TEXT PRIMARY KEY,
  order_no INTEGER NOT NULL,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  description TEXT NOT NULL,
  ops_table TEXT NOT NULL,
  ops_route TEXT NOT NULL
);

-- 2. activities_catalog (All 52 activities)
CREATE TABLE IF NOT EXISTS activities_catalog (
  id TEXT PRIMARY KEY,
  sector_id TEXT NOT NULL REFERENCES sectors_catalog(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  has_inventory INTEGER NOT NULL CHECK (has_inventory IN (0, 1)),
  has_pos INTEGER NOT NULL CHECK (has_pos IN (0, 1)),
  has_barcode INTEGER NOT NULL CHECK (has_barcode IN (0, 1)),
  has_expiry INTEGER NOT NULL CHECK (has_expiry IN (0, 1)),
  has_serial INTEGER NOT NULL CHECK (has_serial IN (0, 1)),
  has_metering INTEGER NOT NULL CHECK (has_metering IN (0, 1)),
  ops_route TEXT NOT NULL,
  ops_table TEXT NOT NULL,
  core_engines_json TEXT NOT NULL,
  features_json TEXT NOT NULL,
  labels_json TEXT NOT NULL
);

-- 3. modules_catalog
CREATE TABLE IF NOT EXISTS modules_catalog (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  group_name TEXT NOT NULL,
  phase TEXT NOT NULL,
  description TEXT NOT NULL,
  primary_tables TEXT NOT NULL
);

-- 4. companies
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  activity TEXT NOT NULL DEFAULT '',
  base_currency TEXT NOT NULL CHECK (base_currency IN ('YER', 'SAR', 'USD')),
  display_currency TEXT NOT NULL CHECK (display_currency IN ('YER', 'SAR', 'USD')),
  profile_id TEXT NOT NULL DEFAULT 'general_trade',
  configured INTEGER NOT NULL DEFAULT 0 CHECK (configured IN (0, 1)),
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  tax_number TEXT NOT NULL DEFAULT '',
  fiscal_year_start TEXT NOT NULL DEFAULT '',
  closed_through TEXT,
  rates_json TEXT NOT NULL,
  profile_overrides_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 5. branches
CREATE TABLE IF NOT EXISTS branches (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (company_id, id)
);

-- 6. local_users
CREATE TABLE IF NOT EXISTS local_users (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  pin_hash TEXT,
  PRIMARY KEY (company_id, id)
);

-- 7. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT NOT NULL
);

-- 8. trash_items
CREATE TABLE IF NOT EXISTS trash_items (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 9. app_preferences
CREATE TABLE IF NOT EXISTS app_preferences (
  pref_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 10. accounts
CREATE TABLE IF NOT EXISTS accounts (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
  parent_code TEXT,
  is_leaf INTEGER NOT NULL CHECK (is_leaf IN (0, 1)),
  role TEXT,
  currency TEXT,
  nature TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (company_id, code)
);

-- 11. cost_centers
CREATE TABLE IF NOT EXISTS cost_centers (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  parent_id TEXT,
  budget REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (company_id, id)
);

-- 12. currencies_meta
CREATE TABLE IF NOT EXISTS currencies_meta (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (company_id, code)
);

-- 13. parties
CREATE TABLE IF NOT EXISTS parties (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('customer', 'supplier')),
  credit_limit REAL NOT NULL DEFAULT 0,
  city TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  currency TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  extra_json TEXT,
  PRIMARY KEY (company_id, id)
);

-- 14. journal_entries
CREATE TABLE IF NOT EXISTS journal_entries (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  entry_no TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('posted', 'draft')),
  currency TEXT NOT NULL CHECK (currency IN ('YER', 'SAR', 'USD')),
  exchange_rate REAL NOT NULL CHECK (exchange_rate > 0),
  base_rate REAL,
  description TEXT NOT NULL,
  ref_no TEXT,
  is_auto INTEGER NOT NULL DEFAULT 0 CHECK (is_auto IN (0, 1)),
  user_name TEXT NOT NULL DEFAULT '',
  reverses_id TEXT,
  reversed_by_id TEXT,
  total_dr REAL NOT NULL DEFAULT 0 CHECK (total_dr >= 0),
  total_cr REAL NOT NULL DEFAULT 0 CHECK (total_cr >= 0),
  document_json TEXT,
  PRIMARY KEY (company_id, id)
);

-- 15. journal_lines
CREATE TABLE IF NOT EXISTS journal_lines (
  line_pk INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  account_code TEXT NOT NULL,
  dr REAL NOT NULL DEFAULT 0 CHECK (dr >= 0),
  cr REAL NOT NULL DEFAULT 0 CHECK (cr >= 0),
  party_id TEXT,
  cost_center_id TEXT,
  memo TEXT,
  FOREIGN KEY (company_id, entry_id) REFERENCES journal_entries(company_id, id) ON DELETE CASCADE
);

-- 16. journal_templates
CREATE TABLE IF NOT EXISTS journal_templates (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 17. journal_recurring_rules
CREATE TABLE IF NOT EXISTS journal_recurring_rules (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 18. quotes
CREATE TABLE IF NOT EXISTS quotes (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  quote_no TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '',
  total REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'YER',
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 19. item_categories
CREATE TABLE IF NOT EXISTS item_categories (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  fund_account_code TEXT,
  PRIMARY KEY (company_id, name)
);

-- 20. unit_catalog
CREATE TABLE IF NOT EXISTS unit_catalog (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  unit_name TEXT NOT NULL,
  PRIMARY KEY (company_id, unit_name)
);

-- 21. warehouses
CREATE TABLE IF NOT EXISTS warehouses (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (company_id, id)
);

-- 22. items
CREATE TABLE IF NOT EXISTS items (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  barcode TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  cost REAL NOT NULL DEFAULT 0,
  price REAL NOT NULL DEFAULT 0,
  stock REAL NOT NULL DEFAULT 0,
  reorder_level REAL NOT NULL DEFAULT 0,
  sold REAL NOT NULL DEFAULT 0,
  prev_sold REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  alt_units_json TEXT,
  meta_json TEXT,
  activity_id TEXT NOT NULL DEFAULT 'general_trade',
  PRIMARY KEY (company_id, code)
);

-- 23. warehouse_stocks
CREATE TABLE IF NOT EXISTS warehouse_stocks (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  item_code TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (company_id, item_code, warehouse_id)
);

-- 24. stocktakes
CREATE TABLE IF NOT EXISTS stocktakes (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  take_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 25. manufacturing_boms
CREATE TABLE IF NOT EXISTS manufacturing_boms (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  finished_item_code TEXT NOT NULL,
  output_qty REAL NOT NULL,
  overhead_cost REAL NOT NULL DEFAULT 0,
  components_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (company_id, id)
);

-- 26. production_orders
CREATE TABLE IF NOT EXISTS production_orders (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  order_no TEXT NOT NULL,
  order_date TEXT NOT NULL,
  bom_id TEXT NOT NULL,
  finished_item_code TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  output_qty REAL NOT NULL,
  total_cost REAL NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 27. pos_shifts
CREATE TABLE IF NOT EXISTS pos_shifts (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  opened_by TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  cash_account TEXT NOT NULL,
  opening_cash REAL NOT NULL DEFAULT 0,
  cash_sales REAL NOT NULL DEFAULT 0,
  credit_sales REAL NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 28. pos_parked_carts
CREATE TABLE IF NOT EXISTS pos_parked_carts (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 29. pos_receipts
CREATE TABLE IF NOT EXISTS pos_receipts (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  receipt_no TEXT NOT NULL DEFAULT '',
  total REAL NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 30. metering_accounts
CREATE TABLE IF NOT EXISTS metering_accounts (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 31. metering_invoices
CREATE TABLE IF NOT EXISTS metering_invoices (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  invoice_date TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 32. employees
CREATE TABLE IF NOT EXISTS employees (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  department TEXT NOT NULL,
  hire_date TEXT NOT NULL,
  base_salary REAL NOT NULL DEFAULT 0,
  allowances REAL NOT NULL DEFAULT 0,
  deductions REAL NOT NULL DEFAULT 0,
  phone TEXT NOT NULL DEFAULT '',
  cost_center TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (company_id, id)
);

-- 33. payroll_runs
CREATE TABLE IF NOT EXISTS payroll_runs (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  period TEXT NOT NULL,
  run_date TEXT NOT NULL,
  status TEXT NOT NULL,
  total_gross REAL NOT NULL DEFAULT 0,
  total_deductions REAL NOT NULL DEFAULT 0,
  total_net REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  lines_json TEXT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- 34. fixed_assets
CREATE TABLE IF NOT EXISTS fixed_assets (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  asset_account TEXT NOT NULL,
  purchase_date TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  salvage_value REAL NOT NULL DEFAULT 0,
  useful_life_months INTEGER NOT NULL DEFAULT 60,
  method TEXT NOT NULL,
  accumulated_opening REAL NOT NULL DEFAULT 0,
  history_json TEXT,
  PRIMARY KEY (company_id, id)
);

-- 35. ops_retail_food (Sector 1 — 7 activities)
CREATE TABLE IF NOT EXISTS ops_retail_food (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 36. ops_health_medical (Sector 2 — 5 activities)
CREATE TABLE IF NOT EXISTS ops_health_medical (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 37. ops_hospitality (Sector 3 — 4 activities)
CREATE TABLE IF NOT EXISTS ops_hospitality (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 38. ops_stations_energy (Sector 4 — 5 activities)
CREATE TABLE IF NOT EXISTS ops_stations_energy (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 39. ops_construction (Sector 5 — 5 activities)
CREATE TABLE IF NOT EXISTS ops_construction (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 40. ops_auto_transport (Sector 6 — 4 activities)
CREATE TABLE IF NOT EXISTS ops_auto_transport (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 41. ops_fashion_personal (Sector 7 — 6 activities)
CREATE TABLE IF NOT EXISTS ops_fashion_personal (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 42. ops_tech_media (Sector 8 — 5 activities)
CREATE TABLE IF NOT EXISTS ops_tech_media (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 43. ops_furniture_appliances (Sector 9 — 3 activities)
CREATE TABLE IF NOT EXISTS ops_furniture_appliances (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 44. ops_agriculture (Sector 10 — 3 activities)
CREATE TABLE IF NOT EXISTS ops_agriculture (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 45. ops_general_services (Sector 11 — 5 activities)
CREATE TABLE IF NOT EXISTS ops_general_services (
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 46. ops_records (Unified queryable rows flattened from all 11 sectors & 52 activities)
CREATE TABLE IF NOT EXISTS ops_records (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  sector_id TEXT NOT NULL REFERENCES sectors_catalog(id) ON DELETE CASCADE,
  collection_name TEXT NOT NULL,
  record_key TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'YER',
  record_date TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (company_id, sector_id, collection_name, record_key)
);

-- 47. medical_visits (Dynamic EMR across all clinic specialties)
CREATE TABLE IF NOT EXISTS medical_visits (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  department_type TEXT NOT NULL,
  visit_date TEXT NOT NULL,
  vitals_json TEXT NOT NULL DEFAULT '{}',
  diagnosis TEXT NOT NULL DEFAULT '',
  clinical_data_json TEXT NOT NULL DEFAULT '{}',
  invoice_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  updated_at TEXT NOT NULL
);

-- 48. prescriptions_and_orders (rx, lab, radiology, dental_lab)
CREATE TABLE IF NOT EXISTS prescriptions_and_orders (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  visit_id TEXT NOT NULL REFERENCES medical_visits(id) ON DELETE CASCADE,
  order_type TEXT NOT NULL CHECK (order_type IN ('rx', 'lab', 'radiology', 'dental_lab')),
  details_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_activities_sector ON activities_catalog(sector_id);
CREATE INDEX IF NOT EXISTS idx_entries_company_date ON journal_entries(company_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_lines_entry ON journal_lines(company_id, entry_id);
CREATE INDEX IF NOT EXISTS idx_lines_account ON journal_lines(company_id, account_code);
CREATE INDEX IF NOT EXISTS idx_items_barcode ON items(company_id, barcode);
CREATE INDEX IF NOT EXISTS idx_items_activity ON items(company_id, activity_id);
CREATE INDEX IF NOT EXISTS idx_ops_records_lookup ON ops_records(company_id, sector_id, collection_name);
CREATE INDEX IF NOT EXISTS idx_entries_company_status ON journal_entries(company_id, status);
CREATE INDEX IF NOT EXISTS idx_ops_records_date ON ops_records(company_id, record_date);
CREATE INDEX IF NOT EXISTS idx_medical_visits_patient ON medical_visits(company_id, patient_id);
CREATE INDEX IF NOT EXISTS idx_medical_visits_doctor ON medical_visits(company_id, doctor_id);
CREATE INDEX IF NOT EXISTS idx_medical_visits_dept ON medical_visits(company_id, department_type);
CREATE INDEX IF NOT EXISTS idx_rx_orders_visit ON prescriptions_and_orders(company_id, visit_id);

-- Reporting Views
CREATE VIEW IF NOT EXISTS v_trial_balance AS
SELECT
  a.company_id,
  a.code,
  a.name,
  a.type,
  ROUND(COALESCE(SUM(l.dr * COALESCE(e.base_rate, e.exchange_rate)), 0), 2) AS total_dr,
  ROUND(COALESCE(SUM(l.cr * COALESCE(e.base_rate, e.exchange_rate)), 0), 2) AS total_cr,
  ROUND(COALESCE(SUM((l.dr - l.cr) * COALESCE(e.base_rate, e.exchange_rate)), 0), 2) AS net_balance
FROM accounts a
LEFT JOIN journal_lines l
  ON l.company_id = a.company_id AND l.account_code = a.code
LEFT JOIN journal_entries e
  ON e.company_id = l.company_id AND e.id = l.entry_id AND e.status = 'posted'
WHERE a.is_leaf = 1
GROUP BY a.company_id, a.code, a.name, a.type
ORDER BY a.code;

CREATE VIEW IF NOT EXISTS v_activity_coverage AS
SELECT
  s.order_no,
  s.id AS sector_id,
  s.short_name AS sector_name,
  a.id AS activity_id,
  a.name AS activity_name,
  a.ops_table,
  a.ops_route,
  (SELECT COUNT(*) FROM ops_records r WHERE r.sector_id = s.id) AS sector_record_count
FROM activities_catalog a
JOIN sectors_catalog s ON s.id = a.sector_id
ORDER BY s.order_no, a.id;

CREATE VIEW IF NOT EXISTS v_ops_summary AS
SELECT
  sector_id,
  collection_name,
  COUNT(*) AS rows_count,
  ROUND(SUM(amount), 2) AS total_amount
FROM ops_records
GROUP BY sector_id, collection_name
ORDER BY sector_id, collection_name;
`;
