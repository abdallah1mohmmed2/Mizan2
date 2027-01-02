/**
 * ميزان الذكي – بيانات العرض التجريبية (Demo Data)
 * جميع الأسماء والأرقام هنا وهمية لأغراض العرض فقط.
 * تُولَّد القيود بشكل حتمي (seeded) وكلها متوازنة، وتُحسب منها كل أرقام لوحة التحكم.
 */
import type { CurCode } from "./format";

export const DEMO_TODAY = "2026-05-18";
export const FISCAL_START = "2026-01-01";
export const CLOSED_THROUGH = "2026-01-31"; // الفترات المقفلة
export const BASE_CUR: CurCode = "YER";
export const DEFAULT_RATES: Record<CurCode, number> = { YER: 1, SAR: 425, USD: 1600 };

export const COMPANY = {
  name: "شركة الأمل للتجارة العامة",
  branch: "الفرع الرئيسي – صنعاء",
  user: "أحمد الحداد",
  role: "محاسب رئيسي",
};

export interface CompanyProfile {
  name: string;
  activity: string;
  phone: string;
  address: string;
  baseCurrency: CurCode;
  fiscalYearStart: string;
  closedThrough?: string;
  defaultTaxRate?: number;
  taxNumber?: string;
  branch: string;
  user: string;
  role: string;
  logoDataUrl?: string;
  invoiceFooter?: string;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  city: string;
  phone: string;
  active: boolean;
}

export type AccType = "asset" | "liability" | "equity" | "revenue" | "expense";
export type AccRole =
  | "cash" | "bank" | "ar" | "ap" | "inventory" | "cogs" | "sales" | "salesReturn" | "fxGain" | "fxLoss";

export interface Account {
  code: string;
  name: string;
  type: AccType;
  parent?: string;
  leaf: boolean;
  role?: AccRole;
  cur?: CurCode;
  nature?: "dr" | "cr";
  active?: boolean;
}

export const ACCOUNTS: Account[] = [
  { code: "1", name: "الأصول", type: "asset", leaf: false },
  { code: "11", name: "الأصول المتداولة", type: "asset", parent: "1", leaf: false },
  { code: "1101", name: "الصندوق الرئيسي", type: "asset", parent: "11", leaf: true, role: "cash", cur: "YER" },
  { code: "1102", name: "صندوق فرع عدن", type: "asset", parent: "11", leaf: true, role: "cash", cur: "YER" },
  { code: "111", name: "البنوك", type: "asset", parent: "11", leaf: false },
  { code: "1111", name: "بنك الكريمي – ريال يمني", type: "asset", parent: "111", leaf: true, role: "bank", cur: "YER" },
  { code: "1112", name: "البنك الأهلي – ريال سعودي", type: "asset", parent: "111", leaf: true, role: "bank", cur: "SAR" },
  { code: "1113", name: "حساب بنكي – دولار أمريكي", type: "asset", parent: "111", leaf: true, role: "bank", cur: "USD" },
  { code: "1121", name: "العملاء (الذمم المدينة)", type: "asset", parent: "11", leaf: true, role: "ar" },
  { code: "1131", name: "المخزون السلعي", type: "asset", parent: "11", leaf: true, role: "inventory" },
  { code: "12", name: "الأصول الثابتة", type: "asset", parent: "1", leaf: false },
  { code: "1201", name: "الأثاث والمعدات", type: "asset", parent: "12", leaf: true },
  { code: "1202", name: "المركبات", type: "asset", parent: "12", leaf: true },
  { code: "1209", name: "مجمع إهلاك الأصول الثابتة", type: "asset", parent: "12", leaf: true, nature: "cr" },
  { code: "2", name: "الخصوم", type: "liability", leaf: false },
  { code: "21", name: "الخصوم المتداولة", type: "liability", parent: "2", leaf: false },
  { code: "2101", name: "الموردون (الذمم الدائنة)", type: "liability", parent: "21", leaf: true, role: "ap" },
  { code: "2102", name: "رواتب مستحقة", type: "liability", parent: "21", leaf: true },
  { code: "2103", name: "ضريبة القيمة المضافة المستحقة", type: "liability", parent: "21", leaf: true },
  { code: "3", name: "حقوق الملكية", type: "equity", leaf: false },
  { code: "3101", name: "رأس المال", type: "equity", parent: "3", leaf: true },
  { code: "3201", name: "الأرباح المحتجزة", type: "equity", parent: "3", leaf: true },
  { code: "4", name: "الإيرادات", type: "revenue", leaf: false },
  { code: "41", name: "إيرادات المبيعات", type: "revenue", parent: "4", leaf: false },
  { code: "4101", name: "المبيعات", type: "revenue", parent: "41", leaf: true, role: "sales" },
  { code: "4102", name: "مردودات المبيعات", type: "revenue", parent: "41", leaf: true, role: "salesReturn", nature: "dr" },
  { code: "42", name: "إيرادات أخرى", type: "revenue", parent: "4", leaf: false },
  { code: "4201", name: "أرباح فروق العملة", type: "revenue", parent: "42", leaf: true, role: "fxGain" },
  { code: "4202", name: "أرباح تسوية المخزون", type: "revenue", parent: "42", leaf: true },
  { code: "5", name: "التكاليف والمصروفات", type: "expense", leaf: false },
  { code: "51", name: "تكلفة المبيعات", type: "expense", parent: "5", leaf: false },
  { code: "5101", name: "تكلفة البضاعة المباعة", type: "expense", parent: "51", leaf: true, role: "cogs" },
  { code: "52", name: "المصروفات التشغيلية", type: "expense", parent: "5", leaf: false },
  { code: "5201", name: "الرواتب والأجور", type: "expense", parent: "52", leaf: true },
  { code: "5202", name: "إيجارات", type: "expense", parent: "52", leaf: true },
  { code: "5203", name: "كهرباء ومياه", type: "expense", parent: "52", leaf: true },
  { code: "5204", name: "نقل وشحن", type: "expense", parent: "52", leaf: true },
  { code: "5205", name: "دعاية وتسويق", type: "expense", parent: "52", leaf: true },
  { code: "5206", name: "إهلاك الأصول الثابتة", type: "expense", parent: "52", leaf: true },
  { code: "5207", name: "اتصالات وإنترنت", type: "expense", parent: "52", leaf: true },
  { code: "5208", name: "مصروفات عامة وإدارية", type: "expense", parent: "52", leaf: true },
  { code: "5209", name: "خسائر فروق العملة", type: "expense", parent: "52", leaf: true, role: "fxLoss" },
  { code: "5210", name: "خسائر وتسويات المخزون", type: "expense", parent: "52", leaf: true },
];

export interface Party {
  id: string;
  name: string;
  kind: "customer" | "supplier";
  limit?: number;
  city: string;
  phone: string;
  cur?: CurCode;
  active?: boolean;
}

export const PARTIES: Party[] = [
  { id: "C01", name: "مؤسسة الرحمة التجارية", kind: "customer", limit: 15_000_000, city: "صنعاء", phone: "777 100 201" },
  { id: "C02", name: "بقالة السلام", kind: "customer", limit: 10_000_000, city: "صنعاء", phone: "777 100 202" },
  { id: "C03", name: "سوبر ماركت الفجر", kind: "customer", limit: 20_000_000, city: "عدن", phone: "777 100 203" },
  { id: "C04", name: "شركة الجزيرة للمواد الغذائية", kind: "customer", limit: 25_000_000, city: "الحديدة", phone: "777 100 204" },
  { id: "C05", name: "مطعم وكافتيريا الواحة", kind: "customer", limit: 5_000_000, city: "تعز", phone: "777 100 205" },
  { id: "C06", name: "مؤسسة البركة", kind: "customer", limit: 10_000_000, city: "إب", phone: "777 100 206" },
  { id: "C07", name: "مجمع الأمين التجاري", kind: "customer", limit: 18_000_000, city: "صنعاء", phone: "777 100 207" },
  { id: "C08", name: "بقالة النخيل", kind: "customer", limit: 20_000_000, city: "عدن", phone: "777 100 208" },
  { id: "C09", name: "فندق الياسمين", kind: "customer", limit: 8_000_000, city: "المكلا", phone: "777 100 209" },
  { id: "C10", name: "جمعية الخير الاستهلاكية", kind: "customer", limit: 7_000_000, city: "ذمار", phone: "777 100 210" },
  { id: "S01", name: "شركة الوفاء للاستيراد", kind: "supplier", city: "الحديدة", phone: "733 200 301" },
  { id: "S02", name: "مصنع اليمن للزيوت", kind: "supplier", city: "عدن", phone: "733 200 302" },
  { id: "S03", name: "شركة النجمة للسكر والدقيق", kind: "supplier", city: "عدن", phone: "733 200 303" },
  { id: "S04", name: "مؤسسة التقوى للمواد الغذائية", kind: "supplier", city: "صنعاء", phone: "733 200 304" },
  { id: "S05", name: "شركة الخليج للتجارة (دولار)", kind: "supplier", city: "دبي", phone: "+971 4 000 0305", cur: "USD" },
  { id: "S06", name: "مصنع الصفا للمياه", kind: "supplier", city: "صنعاء", phone: "733 200 306" },
];

export type EntryType =
  | "opening" | "sales" | "purchase" | "receipt" | "payment" | "expense"
  | "manual" | "depreciation" | "fx" | "reversal" | "return" | "adjustment" | "transfer";

export interface JLine {
  acc: string;
  dr: number; // بعملة القيد
  cr: number; // بعملة القيد
  party?: string;
  costCenter?: string;
  memo?: string;
}

export interface SourceDocumentLine {
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  costTotal?: number;
  discount?: number;
  isFree?: boolean;
  /** Optional explicit direction for mixed atomic adjustment entries (e.g. combined stocktake). */
  direction?: "in" | "out";
  /** Optional batch traceability for sales returns, purchase returns, and spoilage. */
  batchId?: string;
  batchNo?: string;
  /** Optional FEFO batch allocation breakdown used to compute exact COGS and link sales returns. */
  batchAllocations?: { batchId: string; batchNo: string; qty: number; unitCost: number }[];
  displayUnit?: string;
  unitFactor?: number;
  displayQty?: number;
}

export interface SourceDocument {
  kind: "sale" | "purchase" | "salesReturn" | "purchaseReturn" | "receipt" | "payment" | "stockIn" | "stockOut" | "transfer";
  partyId: string;
  partyName: string;
  paidAmount: number;
  dueAmount: number;
  settlementAccount?: string;
  warehouseId?: string;
  originalEntryId?: string;
  originalEntryNo?: string;
  batchId?: string;
  batchNo?: string;
  allocatedAmount?: number;
  fromWarehouseId?: string;
  toWarehouseId?: string;
  dueDate?: string;
  subtotal?: number;
  discountTotal?: number;
  taxRate?: number;
  taxAmount?: number;
  extraCharges?: number;
  note?: string;
  invoiceMode?: "items" | "free";
  paymentMethod?: "cash" | "bank" | "cheque" | "transfer";
  targetMode?: "party" | "account";
  targetAccountCode?: string;
  targetAccountName?: string;
  allocations?: { entryId: string; entryNo: string; amount: number }[];
  salesRep?: string;
  costCenter?: string;
  attachment?: string;
  lines: SourceDocumentLine[];
}

export interface JEntry {
  id: string;
  no: string;
  date: string;
  desc: string;
  type: EntryType;
  cur: CurCode;
  rate: number; // سعر الصرف التاريخي الأصلي وقت العملية
  /** السعر المكافئ بوحدة العملة الأساسية الحالية؛ لا يستبدل rate التاريخي. */
  baseRate?: number;
  /** العملة الأساسية التي كان rate التاريخي مقوماً بها. */
  rateBaseCurrency?: CurCode;
  /** العملة التي يمثلها baseRate الحالي. */
  baseRateCurrency?: CurCode;
  lines: JLine[];
  status: "posted" | "draft";
  auto: boolean;
  user: string;
  reverses?: string;
  reversedBy?: string;
  reversalReason?: string;
  reversedAt?: string;
  reversedByUser?: string;
  refNo?: string;
  attachment?: string;
  openingKey?: string;
  opKey?: string;
  document?: SourceDocument;
}

export interface ItemAltUnit {
  name: string;
  factor: number;
  price: number;
  barcode?: string;
  cost?: number;
  wholesalePrice?: number;
  minPrice?: number;
  isDefaultSale?: boolean;
  isDefaultPurchase?: boolean;
}

export interface Item {
  code: string;
  barcode: string;
  name: string;
  unit: string;
  cost: number;
  price: number;
  stock: number;
  reorder: number;
  sold: number; // الكمية المباعة منذ بداية السنة (عرض)
  prevSold: number;
  active?: boolean;
  altUnits?: ItemAltUnit[];
  /** Owning business activity ID for strict per-activity isolation. */
  activityId?: string;
}

export interface Warehouse {
  id: string;
  name: string;
  location: string;
  active: boolean;
}

export const DEFAULT_WAREHOUSES: Warehouse[] = [
  { id: "WH-MAIN", name: "المستودع الرئيسي", location: "", active: true },
];

export interface CostCenter {
  id: string;
  code: string;
  name: string;
  parent?: string;
  budget?: number;
  active: boolean;
}

export interface DepreciationHistoryItem {
  period: string; // YYYY-MM
  date: string;   // YYYY-MM-DD
  amount: number;
  entryId: string;
}

export interface FixedAsset {
  id: string;
  code: string;
  name: string;
  category: string;
  assetAccount: string; // e.g. 1201, 1202
  purchaseDate: string; // YYYY-MM-DD
  cost: number;
  salvageValue: number;
  usefulLifeMonths: number;
  method: "straightLine" | "decliningBalance";
  accumulatedOpening: number;
  depreciationHistory?: DepreciationHistoryItem[];
  location?: string;
  costCenter?: string;
  status: "active" | "disposed";
  disposedAt?: string;
  disposalProceeds?: number;
  disposalEntryId?: string;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  role: string;
  department: string;
  hireDate: string;
  baseSalary: number;
  allowances: number;
  deductions: number;
  phone: string;
  costCenter?: string;
  active: boolean;
}

export interface PayrollLine {
  employeeId: string;
  code: string;
  name: string;
  baseSalary: number;
  allowances: number;
  overtime?: number;
  bonus?: number;
  gross: number;
  deductions: number;
  absenceDeduction?: number;
  advanceDeduction?: number;
  net: number;
  costCenter?: string;
  paid?: boolean;
  paidAt?: string;
  paidEntryId?: string;
}

export interface PayrollRun {
  id: string;
  period: string; // YYYY-MM
  date: string;   // YYYY-MM-DD
  status: "posted" | "partial" | "paid" | "reversed";
  lines: PayrollLine[];
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  paidAmount?: number;
  accrualEntryId: string;
  paymentEntryId?: string;
  paidFromAccount?: string;
  paidAt?: string;
}

export interface PosShiftMovement {
  id: string;
  kind: "in" | "out";
  amount: number;
  reason: string;
  at: string;
  entryId?: string;
  entryNo?: string;
}

export interface PosShift {
  id: string;
  openedAt: string;
  openedBy: string;
  warehouseId: string;
  cashAccount: string;
  openingCash: number;
  cashSales: number;
  bankSales?: number;
  creditSales: number;
  totalDiscount?: number;
  cashReturns?: number;
  cashIns?: number;
  cashOuts?: number;
  movements?: PosShiftMovement[];
  taxCollected: number;
  salesCount: number;
  entryIds: string[];
  status: "open" | "closed";
  closedAt?: string;
  countedCash?: number;
  expectedCash?: number;
  variance?: number;
  adjustmentEntryId?: string;
  note?: string;
}

export interface BomComponent {
  itemCode: string;
  quantity: number;
}

export interface BillOfMaterial {
  id: string;
  code: string;
  name: string;
  finishedItemCode: string;
  outputQty: number;
  overheadCost: number;
  components: BomComponent[];
  active: boolean;
}

export interface ProductionOrder {
  id: string;
  no: string;
  date: string;
  bomId: string;
  bomName: string;
  finishedItemCode: string;
  outputQty: number;
  warehouseId: string;
  batches: number;
  rawCost: number;
  overheadCost: number;
  totalCost: number;
  issueEntryId: string;
  receiptEntryId: string;
}

export type UserRole = "admin" | "accountant" | "sales" | "warehouse" | "viewer";

export interface LocalUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  pinHash?: string;
}

export const ITEMS: Item[] = [
  { code: "P001", barcode: "6281000000011", name: "أرز بسمتي 5 كجم", unit: "كيس", cost: 6200, price: 7400, stock: 840, reorder: 300, sold: 5240, prevSold: 0 },
  { code: "P002", barcode: "6281000000028", name: "سكر أبيض 50 كجم", unit: "كيس", cost: 21500, price: 24500, stock: 190, reorder: 250, sold: 3910, prevSold: 0 },
  { code: "P003", barcode: "6281000000035", name: "زيت طبخ 1.5 لتر", unit: "كرتون", cost: 14800, price: 17000, stock: 520, reorder: 200, sold: 4630, prevSold: 0 },
  { code: "P004", barcode: "6281000000042", name: "دقيق أبيض 50 كجم", unit: "كيس", cost: 19000, price: 21800, stock: 410, reorder: 300, sold: 3380, prevSold: 0 },
  { code: "P005", barcode: "6281000000059", name: "شاي أحمر 400 جم", unit: "كرتون", cost: 11200, price: 13000, stock: 260, reorder: 120, sold: 1870, prevSold: 0 },
  { code: "P006", barcode: "6281000000066", name: "حليب بودرة 2.5 كجم", unit: "علبة", cost: 9800, price: 11500, stock: 95, reorder: 150, sold: 2240, prevSold: 0 },
  { code: "P007", barcode: "6281000000073", name: "مياه معدنية 330 مل", unit: "كرتون", cost: 1900, price: 2400, stock: 1900, reorder: 600, sold: 9120, prevSold: 0 },
  { code: "P008", barcode: "6281000000080", name: "معكرونة 400 جم", unit: "كرتون", cost: 7400, price: 8700, stock: 330, reorder: 150, sold: 1560, prevSold: 0 },
  { code: "P009", barcode: "6281000000097", name: "عدس أحمر 25 كجم", unit: "كيس", cost: 24000, price: 27500, stock: 140, reorder: 80, sold: 980, prevSold: 0 },
  { code: "P010", barcode: "6281000000103", name: "صابون غسيل 3 كجم", unit: "كرتون", cost: 8300, price: 9800, stock: 60, reorder: 100, sold: 1140, prevSold: 0 },
  { code: "P011", barcode: "6281000000110", name: "بسكويت مشكل", unit: "كرتون", cost: 5100, price: 6200, stock: 480, reorder: 200, sold: 2760, prevSold: 0 },
  { code: "P012", barcode: "6281000000127", name: "فاصوليا معلبة", unit: "كرتون", cost: 6900, price: 8100, stock: 270, reorder: 120, sold: 890, prevSold: 0 },
];

/* ------------------------------------------------------------------ */
/* المولّد الحتمي للقيود                                              */
/* ------------------------------------------------------------------ */

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const s2t = (s: string) => Date.parse(`${s}T00:00:00Z`);
const t2s = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY = 86_400_000;

function generate(): JEntry[] {
  const rnd = mulberry32(20260518);
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const roundTo = (n: number, s: number) => Math.round(n / s) * s;
  const out: JEntry[] = [];
  const counters: Record<string, number> = {};
  let seq = 0;

  const add = (p: {
    prefix: string; date: string; desc: string; type: EntryType; lines: JLine[];
    cur?: CurCode; rate?: number; auto?: boolean; user?: string; status?: "posted" | "draft";
    reverses?: string;
  }): JEntry => {
    counters[p.prefix] = (counters[p.prefix] ?? 0) + 1;
    seq += 1;
    const e: JEntry = {
      id: `E${String(seq).padStart(5, "0")}`,
      no: `${p.prefix}-${String(counters[p.prefix]).padStart(5, "0")}`,
      date: p.date,
      desc: p.desc,
      type: p.type,
      cur: p.cur ?? "YER",
      rate: p.rate ?? 1,
      lines: p.lines,
      status: p.status ?? "posted",
      auto: p.auto ?? false,
      user: p.user ?? "أحمد الحداد",
      reverses: p.reverses,
    };
    out.push(e);
    return e;
  };

  const customers = PARTIES.filter((p) => p.kind === "customer");
  const suppliers = PARTIES.filter((p) => p.kind === "supplier");
  const custBal: Record<string, number> = {};
  const suppBal: Record<string, number> = {};
  let usdBal = 30_000;

  // ---- أرصدة افتتاحية
  const openAR: Record<string, number> = { C01: 6e6, C02: 1.5e6, C03: 4e6, C04: 9e6, C05: 1e6, C06: 3e6, C07: 5.5e6, C08: 1e6, C09: 2e6, C10: 2e6 };
  const openAP: Record<string, number> = { S01: 9e6, S02: 6e6, S03: 5e6, S04: 3e6, S05: 3e6, S06: 2e6 };
  const dr: JLine[] = [
    { acc: "1101", dr: 18_000_000, cr: 0 },
    { acc: "1102", dr: 6_500_000, cr: 0 },
    { acc: "1111", dr: 150_000_000, cr: 0 },
    ...Object.entries(openAR).map(([p, v]) => ({ acc: "1121", dr: v, cr: 0, party: p })),
    { acc: "1131", dr: 120_000_000, cr: 0 },
    { acc: "1201", dr: 25_000_000, cr: 0 },
    { acc: "1202", dr: 40_000_000, cr: 0 },
  ];
  const cr: JLine[] = [
    { acc: "1209", dr: 0, cr: 8_000_000 },
    ...Object.entries(openAP).map(([p, v]) => ({ acc: "2101", dr: 0, cr: v, party: p })),
  ];
  const sumDr = dr.reduce((s, l) => s + l.dr, 0);
  const sumCr = cr.reduce((s, l) => s + l.cr, 0);
  cr.push({ acc: "3101", dr: 0, cr: sumDr - sumCr });
  add({ prefix: "JV", date: FISCAL_START, desc: "قيد افتتاحي – الأرصدة الافتتاحية بالريال اليمني", type: "opening", lines: [...dr, ...cr], auto: false });
  add({ prefix: "JV", date: FISCAL_START, desc: "قيد افتتاحي – رصيد البنك الأهلي بالريال السعودي", type: "opening", cur: "SAR", rate: 425,
    lines: [{ acc: "1112", dr: 120_000, cr: 0 }, { acc: "3101", dr: 0, cr: 120_000 }] });
  add({ prefix: "JV", date: FISCAL_START, desc: "قيد افتتاحي – رصيد الحساب بالدولار", type: "opening", cur: "USD", rate: 1600,
    lines: [{ acc: "1113", dr: 30_000, cr: 0 }, { acc: "3101", dr: 0, cr: 30_000 }] });
  for (const [p, v] of Object.entries(openAR)) custBal[p] = v;
  for (const [p, v] of Object.entries(openAP)) suppBal[p] = v;

  const custW: Record<string, number> = { C01: 2, C02: 1, C03: 2, C04: 3.2, C05: 0.8, C06: 1.2, C07: 2.4, C08: 0.7, C09: 1, C10: 1 };
  const custLowPay: Record<string, number> = { C04: 0.35, C07: 0.45, C03: 0.6, C08: 0.3, C02: 0.4 };
  const wPick = <T extends { id: string }>(arr: T[], w: (x: T) => number) => {
    const tot = arr.reduce((s, x) => s + w(x), 0);
    let r = rnd() * tot;
    for (const x of arr) { r -= w(x); if (r <= 0) return x; }
    return arr[arr.length - 1];
  };

  const start = s2t(FISCAL_START);
  const end = s2t(DEMO_TODAY);
  for (let t = start; t <= end; t += DAY) {
    const date = t2s(t);
    const dt = new Date(t);
    const dom = dt.getUTCDate();
    const month = dt.getUTCMonth();
    const g = 1 + 0.045 * month;
    const friday = dt.getUTCDay() === 5;
    if (friday) continue;

    // مبيعات نقدية يومية
    {
      const amt = roundTo(between(0.9e6, 1.7e6) * g, 500);
      const cost = roundTo(amt * between(0.68, 0.72), 100);
      add({ prefix: "INV", date, desc: "مبيعات نقدية – إقفال اليوم", type: "sales", auto: true, lines: [
        { acc: "1101", dr: amt, cr: 0 }, { acc: "4101", dr: 0, cr: amt },
        { acc: "5101", dr: cost, cr: 0 }, { acc: "1131", dr: 0, cr: cost },
      ] });
    }
    // فاتورة آجلة
    if (rnd() < 0.58) {
      const c = wPick(customers, (x) => custW[x.id]);
      const amt = roundTo(between(1.4e6, 5.2e6) * g, 500);
      const cost = roundTo(amt * between(0.68, 0.72), 100);
      custBal[c.id] += amt;
      add({ prefix: "INV", date, desc: `فاتورة بيع آجل – ${c.name}`, type: "sales", auto: true, lines: [
        { acc: "1121", dr: amt, cr: 0, party: c.id }, { acc: "4101", dr: 0, cr: amt },
        { acc: "5101", dr: cost, cr: 0 }, { acc: "1131", dr: 0, cr: cost },
      ] });
    }
    // مرتجع مبيعات
    if (rnd() < 0.035) {
      const c = wPick(customers, (x) => custW[x.id]);
      const amt = roundTo(between(0.2e6, 0.7e6), 500);
      const cost = roundTo(amt * 0.7, 100);
      custBal[c.id] -= amt;
      add({ prefix: "SR", date, desc: `مرتجع مبيعات – ${c.name}`, type: "return", auto: true, lines: [
        { acc: "4102", dr: amt, cr: 0 }, { acc: "1121", dr: 0, cr: amt, party: c.id },
        { acc: "1131", dr: cost, cr: 0 }, { acc: "5101", dr: 0, cr: cost },
      ] });
    }
    // سند قبض
    if (rnd() < 0.5) {
      const cands = customers.filter((x) => custBal[x.id] > 600_000);
      if (cands.length) {
        const c = wPick(cands, (x) => custLowPay[x.id] ?? 1);
        const portion = between(0.4, 0.95) * (custLowPay[c.id] ? 0.5 : 1);
        const amt = Math.max(roundTo(custBal[c.id] * portion, 1000), 200_000);
        const use = Math.min(amt, custBal[c.id]);
        const r = rnd();
        if (r < 0.14) {
          const sar = roundTo(use / 425, 10);
          custBal[c.id] -= sar * 425;
          add({ prefix: "RV", date, desc: `سند قبض بالريال السعودي – ${c.name}`, type: "receipt", cur: "SAR", rate: 425, lines: [
            { acc: "1112", dr: sar, cr: 0 }, { acc: "1121", dr: 0, cr: sar, party: c.id },
          ] });
        } else {
          custBal[c.id] -= use;
          add({ prefix: "RV", date, desc: `سند قبض – ${c.name}`, type: "receipt", lines: [
            { acc: r < 0.75 ? "1111" : "1101", dr: use, cr: 0 }, { acc: "1121", dr: 0, cr: use, party: c.id },
          ] });
        }
      }
    }
    // فاتورة شراء
    if (rnd() < 0.31) {
      const s = suppliers[Math.floor(rnd() * suppliers.length)];
      const baseAmt = roundTo(between(4.5e6, 9.5e6), 1000);
      if (s.id === "S05") {
        const usd = roundTo(baseAmt / 1600, 10);
        suppBal[s.id] += usd * 1600;
        add({ prefix: "PUR", date, desc: `فاتورة شراء بالدولار – ${s.name}`, type: "purchase", auto: true, cur: "USD", rate: 1600, lines: [
          { acc: "1131", dr: usd, cr: 0 }, { acc: "2101", dr: 0, cr: usd, party: s.id },
        ] });
      } else {
        suppBal[s.id] += baseAmt;
        add({ prefix: "PUR", date, desc: `فاتورة شراء آجل – ${s.name}`, type: "purchase", auto: true, lines: [
          { acc: "1131", dr: baseAmt, cr: 0 }, { acc: "2101", dr: 0, cr: baseAmt, party: s.id },
        ] });
      }
    }
    // سند صرف لمورد
    if (rnd() < 0.42) {
      const cands = suppliers.filter((x) => suppBal[x.id] > 1_500_000);
      if (cands.length) {
        const s = cands[Math.floor(rnd() * cands.length)];
        const usd = roundTo((suppBal[s.id] * between(0.5, 0.9)) / 1600, 10);
        if (s.id === "S05" && usd <= usdBal - 2000) {
          usdBal -= usd;
          suppBal[s.id] -= usd * 1600;
          add({ prefix: "PV", date, desc: `سند صرف بالدولار – ${s.name}`, type: "payment", cur: "USD", rate: 1600, lines: [
            { acc: "2101", dr: usd, cr: 0, party: s.id }, { acc: "1113", dr: 0, cr: usd },
          ] });
        } else {
          const amt = roundTo(suppBal[s.id] * between(0.5, 0.95), 1000);
          suppBal[s.id] -= amt;
          add({ prefix: "PV", date, desc: `سند صرف – ${s.name}`, type: "payment", lines: [
            { acc: "2101", dr: amt, cr: 0, party: s.id }, { acc: "1111", dr: 0, cr: amt },
          ] });
        }
      }
    }
    // إيداع نقدي أسبوعي في البنك (السبت)
    if (dt.getUTCDay() === 6) {
      add({ prefix: "JV", date, desc: "إيداع نقدي من الصندوق الرئيسي في بنك الكريمي", type: "transfer", lines: [
        { acc: "1111", dr: 9_000_000, cr: 0 }, { acc: "1101", dr: 0, cr: 9_000_000 },
      ] });
    }
    // المصروفات الدورية
    const exp = (acc: string, amt: number, desc: string, from = "1101") =>
      add({ prefix: "PV", date, desc, type: "expense", lines: [
        { acc, dr: amt, cr: 0 }, { acc: from, dr: 0, cr: amt },
      ] });
    if (dom === 3) exp("5202", 2_500_000, "إيجار المخزن والمعرض – شهري");
    if (dom === 8) exp("5207", roundTo(between(330_000, 400_000), 1000), "فواتير الاتصالات والإنترنت");
    if (dom === 12) exp("5203", date === "2026-05-12" ? 3_900_000 : roundTo(between(820_000, 980_000), 1000), "فاتورة الكهرباء والمياه");
    if (dom === 15) exp("5205", roundTo(between(0.9e6, 1.4e6), 1000), "حملة دعاية وتسويق");
    if (dom === 6 || dom === 14 || dom === 22) exp("5204", roundTo(between(380_000, 760_000), 1000), "أجور نقل وشحن بضائع");
    if (dom === 9 || dom === 24) exp("5208", roundTo(between(180_000, 520_000), 1000), "مصروفات إدارية ونثرية");
    if (dom === 26) exp("5201", roundTo(9_000_000 + month * 90_000, 1000), "رواتب الموظفين عن الشهر", "1111");
    if (dom === 28) {
      add({ prefix: "JV", date, desc: "قيد إهلاك الأصول الثابتة – شهري", type: "depreciation", auto: true, lines: [
        { acc: "5206", dr: 800_000, cr: 0 }, { acc: "1209", dr: 0, cr: 800_000 },
      ] });
    }
  }

  // ---- حالات خاصة للعرض
  add({ prefix: "JV", date: "2026-02-27", desc: "خسارة فرق عملة محققة – الحساب بالدولار", type: "fx", auto: true, lines: [
    { acc: "5209", dr: 95_000, cr: 0 }, { acc: "1113", dr: 0, cr: 95_000 },
  ] });
  add({ prefix: "JV", date: "2026-04-30", desc: "ربح فرق عملة محقق – البنك الأهلي (ريال سعودي)", type: "fx", auto: true, lines: [
    { acc: "1112", dr: 180_000, cr: 0 }, { acc: "4201", dr: 0, cr: 180_000 },
  ] });

  // قيد خاطئ ثم عكسه ثم تصحيحه
  const wrong = add({ prefix: "PV", date: "2026-05-10", desc: "حملة إعلانية – مسجلة بالخطأ على نقل وشحن", type: "expense", lines: [
    { acc: "5204", dr: 1_200_000, cr: 0 }, { acc: "1101", dr: 0, cr: 1_200_000 },
  ] });
  const rev = add({ prefix: "JV", date: "2026-05-11", desc: `قيد عكسي للقيد ${wrong.no} – تصحيح تصنيف`, type: "reversal", auto: true, reverses: wrong.id, lines: [
    { acc: "1101", dr: 1_200_000, cr: 0 }, { acc: "5204", dr: 0, cr: 1_200_000 },
  ] });
  wrong.reversedBy = rev.id;
  add({ prefix: "PV", date: "2026-05-11", desc: "حملة إعلانية – قيد تصحيحي على الدعاية والتسويق", type: "expense", lines: [
    { acc: "5205", dr: 1_200_000, cr: 0 }, { acc: "1101", dr: 0, cr: 1_200_000 },
  ] });

  // قيد في يوم عطلة (جمعة)
  add({ prefix: "JV", date: "2026-05-15", desc: "تسوية مصروفات ضيافة – قيد يدوي", type: "adjustment", lines: [
    { acc: "5208", dr: 750_000, cr: 0 }, { acc: "1101", dr: 0, cr: 750_000 },
  ] });

  // مسودات
  add({ prefix: "JV", date: "2026-05-17", desc: "تسوية جرد المخزون – مسودة", type: "adjustment", status: "draft", lines: [
    { acc: "5208", dr: 300_000, cr: 0 }, { acc: "1131", dr: 0, cr: 300_000 },
  ] });
  add({ prefix: "JV", date: "2026-05-18", desc: "مصروفات صيانة – مسودة غير متوازنة", type: "manual", status: "draft", lines: [
    { acc: "5208", dr: 150_000, cr: 0 }, { acc: "1101", dr: 0, cr: 120_000 },
  ] });

  out.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)));
  return out;
}

export const SEED_ENTRIES: JEntry[] = generate();
