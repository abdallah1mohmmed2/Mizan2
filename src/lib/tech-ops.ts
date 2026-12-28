import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Mobile & Electronics (محلات الجوالات والإلكترونيات):
//    IMEI & warranty, Trade-in with seller ID, repair tickets + tech commission,
//    instant airtime/package SIM balances (Yemen Mobile, Sabafon, YOU, Y)
// =============================================================================
export type RepairStage = "inspecting" | "waiting_parts" | "repaired" | "unrepairable" | "delivered";

export const REPAIR_STAGE_LABELS: Record<RepairStage, string> = {
  inspecting: "قيد الفحص",
  waiting_parts: "بانتظار قطعة غيار",
  repaired: "تم الإصلاح",
  unrepairable: "غير قابل للإصلاح",
  delivered: "تم التسليم",
};

export interface MobileDeviceRecord {
  id: string;
  kind: "device" | "accessory";
  model: string;
  imeiOrBarcode: string;
  condition: "new" | "used";
  warrantyLabel: string;
  price: number;
  qty: number;
  sellerName?: string;
  sellerIdNo?: string;
  sellerPhone?: string;
}

export interface MobileRepairTicket {
  id: string;
  ticketNo: string;
  date: string;
  customerName: string;
  deviceModel: string;
  imei: string;
  faultDesc: string;
  deviceState: "working" | "dead" | "cracked_screen";
  lockCode: string;
  partsCost: number;
  laborFee: number;
  techName: string;
  techCommissionPct: number;
  stage: RepairStage;
}

export interface TelecomSimBalance {
  id: string;
  carrier: "يمن موبايل" | "سبأفون" | "يو (YOU)" | "واي (Y)";
  balance: number;
  commissionPct: number;
}

export function validateImei(imei: string): boolean {
  const digits = imei.replace(/\s+/g, "");
  return /^\d{8,17}$/.test(digits);
}

export function computeMobileTradeIn(input: {
  newDevicePrice: number;
  usedDeviceValue: number;
  sellerName: string;
  sellerIdNo: string;
}): { ok: boolean; netPayable: number; error?: string } {
  if (!input.sellerName.trim() || !input.sellerIdNo.trim()) {
    return { ok: false, netPayable: 0, error: "يجب تسجيل اسم بائع الجهاز المستعمل ورقم الهوية." };
  }
  const netPayable = round2(Math.max(0, input.newDevicePrice) - Math.max(0, input.usedDeviceValue));
  return { ok: true, netPayable };
}

export function computeRepairBilling(input: {
  partsCost: number;
  laborFee: number;
  techCommissionPct: number;
}): { total: number; techShare: number; shopNetLabor: number } {
  const parts = Math.max(0, input.partsCost);
  const labor = Math.max(0, input.laborFee);
  const pct = Math.min(100, Math.max(0, input.techCommissionPct));
  const techShare = round2((labor * pct) / 100);
  return {
    total: round2(parts + labor),
    techShare,
    shopNetLabor: round2(labor - techShare),
  };
}

export function computeAirtimeSale(amount: number, commissionPct: number): {
  deductedFromSim: number;
  commissionEarned: number;
} {
  const amt = Math.max(0, amount);
  const pct = Math.min(50, Math.max(0, commissionPct));
  return {
    deductedFromSim: round2(amt),
    commissionEarned: round2((amt * pct) / 100),
  };
}

export function buildMobileTradeInEntryInput(input: {
  date: string;
  desc: string;
  newPrice: number;
  usedValue: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const n = round2(Math.max(0, input.newPrice));
  const u = round2(Math.max(0, input.usedValue));
  const diff = round2(n - u);
  const lines: EntryInput["lines"] = [];
  if (u > 0) lines.push({ acc: "1131", dr: u, cr: 0, memo: "استلام جهاز مستعمل (Trade-in)" });
  if (diff > 0) lines.push({ acc: "1101", dr: diff, cr: 0, memo: "فرق استبدال محصل نقداً" });
  if (diff < 0) lines.push({ acc: "1101", dr: 0, cr: Math.abs(diff), memo: "فرق استبدال مدفوع للعميل" });
  if (n > 0) lines.push({ acc: "4101", dr: 0, cr: n, memo: input.desc });
  return { date: input.date, desc: input.desc, type: "sales", cur: input.cur ?? "YER", rate: input.rate ?? 1, auto: true, lines };
}

export function buildRepairEntryInput(input: {
  date: string;
  desc: string;
  total: number;
  techShare: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const total = round2(Math.max(0, input.total));
  const tech = round2(Math.max(0, input.techShare));
  const lines: EntryInput["lines"] = [
    { acc: "1101", dr: total, cr: 0, memo: input.desc },
    { acc: "4101", dr: 0, cr: total, memo: "إيراد صيانة وقطع غيار" },
  ];
  if (tech > 0) {
    lines.push({ acc: "5201", dr: tech, cr: 0, memo: "نسبة فني الصيانة" });
    lines.push({ acc: "2102", dr: 0, cr: tech, memo: "مستحقات فني الصيانة" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur: input.cur ?? "YER", rate: input.rate ?? 1, auto: true, lines };
}

// =============================================================================
// 2. Computer & Networks (محلات الكمبيوتر والشبكات):
//    PC Builds with per-part serial & warranty, maintenance contracts,
//    official corporate quotes with specs
// =============================================================================
export interface PcPartItem {
  id: string;
  partType: "CPU" | "Motherboard" | "RAM" | "SSD" | "GPU" | "Case/PSU";
  name: string;
  serialNo: string;
  warrantyMonths: number;
  price: number;
}

export interface PcBuildRecord {
  id: string;
  buildName: string;
  parts: PcPartItem[];
  assemblyFee: number;
  totalPrice: number;
}

export interface CorporateQuoteRecord {
  id: string;
  quoteNo: string;
  date: string;
  companyName: string;
  specsSummary: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export function computePcBuildTotal(parts: Pick<PcPartItem, "price">[], assemblyFee: number): number {
  const sum = parts.reduce((s, p) => s + Math.max(0, p.price), 0);
  return round2(sum + Math.max(0, assemblyFee));
}

// =============================================================================
// 3. Wireless Internet Networks (شبكات الإنترنت اللاسلكية Wi-Fi):
//    Card batches (serial range), POS distributor consignment settlement,
//    monthly subscribers expiry alerts, tower/bandwidth operating profit
// =============================================================================
export interface WifiVoucherBatch {
  id: string;
  denom: 100 | 200 | 500 | 1000;
  fromSerial: number;
  toSerial: number;
  soldCount: number;
}

export interface WifiPosAccount {
  id: string;
  shopName: string;
  denom: number;
  deliveredCards: number;
  returnedCards: number;
  commissionPct: number;
}

export interface WifiSubscriberRecord {
  id: string;
  name: string;
  planSpeed: string;
  monthlyFee: number;
  expiryDate: string;
  paid: boolean;
}

export interface WifiExpenseRecord {
  id: string;
  date: string;
  category: string;
  amount: number;
}

export function computeWifiBatchRemaining(batch: WifiVoucherBatch): { total: number; remaining: number } {
  const total = Math.max(0, batch.toSerial - batch.fromSerial + 1);
  return { total, remaining: Math.max(0, total - batch.soldCount) };
}

export function computeWifiPosSettlement(input: {
  deliveredCards: number;
  returnedCards: number;
  denom: number;
  commissionPct: number;
}): { soldCards: number; grossAmount: number; shopCommission: number; netDue: number } {
  const soldCards = Math.max(0, input.deliveredCards - input.returnedCards);
  const grossAmount = round2(soldCards * Math.max(0, input.denom));
  const shopCommission = round2((grossAmount * Math.min(50, Math.max(0, input.commissionPct))) / 100);
  return { soldCards, grossAmount, shopCommission, netDue: round2(grossAmount - shopCommission) };
}

export function isWifiSubscriberOverdue(expiryDate: string, today: string): boolean {
  return expiryDate < today;
}

export function buildWifiSettlementEntryInput(input: {
  date: string;
  shopName: string;
  grossAmount: number;
  shopCommission: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const gross = round2(Math.max(0, input.grossAmount));
  const comm = round2(Math.max(0, input.shopCommission));
  const netCash = round2(gross - comm);
  const lines: EntryInput["lines"] = [
    { acc: "1101", dr: netCash, cr: 0, memo: `تحصيل تصفية كروت Wi-Fi - ${input.shopName}` },
  ];
  if (comm > 0) lines.push({ acc: "5208", dr: comm, cr: 0, memo: `عمولة نقطة بيع - ${input.shopName}` });
  lines.push({ acc: "4101", dr: 0, cr: gross, memo: `إيراد مبيعات كروت Wi-Fi - ${input.shopName}` });
  return { date: input.date, desc: `تصفية نقطة بيع ${input.shopName}`, type: "sales", cur: input.cur ?? "YER", rate: input.rate ?? 1, auto: true, lines };
}

// =============================================================================
// 4. Stationery, Copiers & Print Press (المكتبات والقرطاسية والمطابع):
//    School bundles, copier daily meter audit vs cash drawer, print press orders
// =============================================================================
export interface CopierAuditRecord {
  id: string;
  date: string;
  machineName: string;
  prevMeter: number;
  currMeter: number;
  pricePerCopy: number;
  copies: number;
  expectedCash: number;
  actualCash: number;
  variance: number;
}

export type PrintStage = "design" | "montage" | "printing" | "binding" | "ready";

export const PRINT_STAGE_LABELS: Record<PrintStage, string> = {
  design: "تصميم",
  montage: "مونتاج",
  printing: "طباعة",
  binding: "قص وتجليد",
  ready: "جاهز للتسليم",
};

export interface PrintPressOrder {
  id: string;
  orderNo: string;
  customerName: string;
  jobTitle: string;
  paperGsm: string;
  copies: number;
  totalPrice: number;
  depositPaid: number;
  stage: PrintStage;
}

export function computeCopierAudit(input: {
  prevMeter: number;
  currMeter: number;
  pricePerCopy: number;
  actualCash: number;
}): { ok: boolean; copies: number; expectedCash: number; variance: number; error?: string } {
  if (input.currMeter < input.prevMeter) {
    return { ok: false, copies: 0, expectedCash: 0, variance: 0, error: "القراءة الحالية أقل من القراءة السابقة." };
  }
  const copies = input.currMeter - input.prevMeter;
  const expectedCash = round2(copies * Math.max(0, input.pricePerCopy));
  const variance = round2(input.actualCash - expectedCash); // negative = shortage
  return { ok: true, copies, expectedCash, variance };
}

// =============================================================================
// 5. Advertising & Photo Studios (مكاتب الدعاية والإعلان واستوديوهات التصوير):
//    Billboard/banner area metering + add-ons, studio booking conflict check
// =============================================================================
export interface AdBannerJob {
  id: string;
  date: string;
  customerName: string;
  material: "بنر" | "فلكس" | "إستيكر" | "لوحة LED";
  lengthM: number;
  widthM: number;
  qty: number;
  ratePerSqm: number;
  addonsTotal: number; // تصميم + هيكل حديد + LED + تركيب
  areaSqm: number;
  totalPrice: number;
}

export interface StudioBookingRecord {
  id: string;
  date: string;
  timeSlot: string;
  photographer: string;
  customerName: string;
  packageName: string;
  totalPrice: number;
  depositPaid: number;
  deliveryDate: string;
}

export function computeAdBannerQuote(input: {
  lengthM: number;
  widthM: number;
  qty: number;
  ratePerSqm: number;
  designFee: number;
  frameFee: number;
  ledFee: number;
  installFee: number;
}): { areaSqm: number; materialTotal: number; addonsTotal: number; totalPrice: number } {
  const areaSqm = round2(Math.max(0, input.lengthM) * Math.max(0, input.widthM) * Math.max(1, input.qty));
  const materialTotal = round2(areaSqm * Math.max(0, input.ratePerSqm));
  const addonsTotal = round2(
    Math.max(0, input.designFee) + Math.max(0, input.frameFee) + Math.max(0, input.ledFee) + Math.max(0, input.installFee),
  );
  return { areaSqm, materialTotal, addonsTotal, totalPrice: round2(materialTotal + addonsTotal) };
}

export function hasPhotographerConflict(
  existing: Pick<StudioBookingRecord, "date" | "timeSlot" | "photographer">[],
  candidate: Pick<StudioBookingRecord, "date" | "timeSlot" | "photographer">,
): boolean {
  return existing.some(
    (b) => b.date === candidate.date && b.timeSlot === candidate.timeSlot && b.photographer === candidate.photographer,
  );
}

// =============================================================================
// Per-Company Local Storage State
// =============================================================================
export interface TechOpsState {
  devices: MobileDeviceRecord[];
  repairs: MobileRepairTicket[];
  sims: TelecomSimBalance[];
  pcBuilds: PcBuildRecord[];
  corporateQuotes: CorporateQuoteRecord[];
  wifiBatches: WifiVoucherBatch[];
  wifiPosAccounts: WifiPosAccount[];
  wifiSubscribers: WifiSubscriberRecord[];
  wifiExpenses: WifiExpenseRecord[];
  copierAudits: CopierAuditRecord[];
  printOrders: PrintPressOrder[];
  adJobs: AdBannerJob[];
  studioBookings: StudioBookingRecord[];
}

export const DEFAULT_TECH_STATE: TechOpsState = {
  devices: [
    { id: "MD1", kind: "device", model: "iPhone 15 Pro 256GB", imeiOrBarcode: "356938035643809", condition: "new", warrantyLabel: "سنة وكيل", price: 520000, qty: 3 },
    { id: "MD2", kind: "device", model: "Samsung S23 Ultra (مستعمل)", imeiOrBarcode: "358912044556677", condition: "used", warrantyLabel: "3 أيام فحص", price: 315000, qty: 1, sellerName: "سالم عبده", sellerIdNo: "0101009988", sellerPhone: "777554433" },
    { id: "MD3", kind: "accessory", model: "شاحن أصلي 65W Type-C", imeiOrBarcode: "629104150021", condition: "new", warrantyLabel: "30 يوم", price: 9500, qty: 24 },
  ],
  repairs: [
    { id: "RP1", ticketNo: "FX-101", date: "2026-12-26", customerName: "طارق الأهدل", deviceModel: "iPhone 13", imei: "351122334455667", faultDesc: "تغيير شاشة OLED", deviceState: "cracked_screen", lockCode: "نمط L", partsCost: 42000, laborFee: 12000, techName: "م. فؤاد", techCommissionPct: 40, stage: "repaired" },
  ],
  sims: [
    { id: "SM1", carrier: "يمن موبايل", balance: 450000, commissionPct: 3.5 },
    { id: "SM2", carrier: "سبأفون", balance: 210000, commissionPct: 4 },
    { id: "SM3", carrier: "يو (YOU)", balance: 185000, commissionPct: 4 },
    { id: "SM4", carrier: "واي (Y)", balance: 75000, commissionPct: 5 },
  ],
  pcBuilds: [
    {
      id: "PB1",
      buildName: "تجميعة Gaming RTX 4060",
      assemblyFee: 15000,
      parts: [
        { id: "PT1", partType: "CPU", name: "Intel i5-13400F", serialNo: "CPU-88321", warrantyMonths: 12, price: 95000 },
        { id: "PT2", partType: "Motherboard", name: "B760M DDR4", serialNo: "MB-44901", warrantyMonths: 12, price: 62000 },
        { id: "PT3", partType: "RAM", name: "16GB (2x8) 3200MHz", serialNo: "RAM-1204", warrantyMonths: 24, price: 24000 },
        { id: "PT4", partType: "SSD", name: "1TB NVMe Gen4", serialNo: "SSD-9910", warrantyMonths: 24, price: 32000 },
        { id: "PT5", partType: "GPU", name: "RTX 4060 8GB", serialNo: "GPU-7721", warrantyMonths: 12, price: 165000 },
      ],
      totalPrice: 393000,
    },
  ],
  corporateQuotes: [
    { id: "CQ1", quoteNo: "QT-801", date: "2026-12-26", companyName: "شركة النور للاستشارات", specsSummary: "5x Core i7 الجيل 13 · 16GB RAM · 512GB NVMe", qty: 5, unitPrice: 340000, total: 1700000 },
  ],
  wifiBatches: [
    { id: "WB1", denom: 200, fromSerial: 10001, toSerial: 11000, soldCount: 640 },
    { id: "WB2", denom: 500, fromSerial: 20001, toSerial: 20500, soldCount: 215 },
  ],
  wifiPosAccounts: [
    { id: "WP1", shopName: "بقالة الأمل", denom: 200, deliveredCards: 300, returnedCards: 45, commissionPct: 12 },
    { id: "WP2", shopName: "سوبرماركت السعيدة", denom: 500, deliveredCards: 150, returnedCards: 20, commissionPct: 10 },
  ],
  wifiSubscribers: [
    { id: "WS1", name: "مكتب المهندس علي", planSpeed: "8 Mbps نانو خاص", monthlyFee: 18000, expiryDate: "2026-12-20", paid: false },
    { id: "WS2", name: "كافيه النسيم", planSpeed: "16 Mbps نانو خاص", monthlyFee: 32000, expiryDate: "2027-01-12", paid: true },
  ],
  wifiExpenses: [
    { id: "WE1", date: "2026-12-01", category: "خط الإنترنت الرئيسي (يمن نت)", amount: 420000 },
    { id: "WE2", date: "2026-12-05", category: "إيجار سطح البرج وديزل", amount: 95000 },
  ],
  copierAudits: [
    { id: "CA1", date: "2026-12-25", machineName: "Canon iR-4545", prevMeter: 128400, currMeter: 129150, pricePerCopy: 30, copies: 750, expectedCash: 22500, actualCash: 22000, variance: -500 },
  ],
  printOrders: [
    { id: "PO1", orderNo: "PR-305", customerName: "مطعم النخبة", jobTitle: "50 دفتر فواتير A5 كربوني", paperGsm: "80 جرام + كرتون 250", copies: 50, totalPrice: 65000, depositPaid: 25000, stage: "printing" },
  ],
  adJobs: [
    { id: "AD1", date: "2026-12-26", customerName: "معرض الخليج", material: "لوحة LED", lengthM: 4, widthM: 1.5, qty: 1, ratePerSqm: 12000, addonsTotal: 85000, areaSqm: 6, totalPrice: 157000 },
  ],
  studioBookings: [
    { id: "SB1", date: "2026-12-28", timeSlot: "17:00", photographer: "عدنان المصور", customerName: "حفل زفاف آل حميد", packageName: "باقة فيديو + ألبوم فاخر", totalPrice: 140000, depositPaid: 50000, deliveryDate: "2027-01-05" },
  ],
};

function techKey(companyId: string): string {
  return `mizan-tech-ops:${companyId || "primary"}`;
}

export function loadTechState(companyId: string): TechOpsState {
  if (typeof window === "undefined") return DEFAULT_TECH_STATE;
  try {
    const raw = window.localStorage.getItem(techKey(companyId));
    if (!raw) return DEFAULT_TECH_STATE;
    const p = JSON.parse(raw) as Partial<TechOpsState>;
    return {
      devices: Array.isArray(p.devices) && p.devices.length > 0 ? p.devices : DEFAULT_TECH_STATE.devices,
      repairs: Array.isArray(p.repairs) ? p.repairs : DEFAULT_TECH_STATE.repairs,
      sims: Array.isArray(p.sims) && p.sims.length > 0 ? p.sims : DEFAULT_TECH_STATE.sims,
      pcBuilds: Array.isArray(p.pcBuilds) ? p.pcBuilds : DEFAULT_TECH_STATE.pcBuilds,
      corporateQuotes: Array.isArray(p.corporateQuotes) ? p.corporateQuotes : DEFAULT_TECH_STATE.corporateQuotes,
      wifiBatches: Array.isArray(p.wifiBatches) ? p.wifiBatches : DEFAULT_TECH_STATE.wifiBatches,
      wifiPosAccounts: Array.isArray(p.wifiPosAccounts) ? p.wifiPosAccounts : DEFAULT_TECH_STATE.wifiPosAccounts,
      wifiSubscribers: Array.isArray(p.wifiSubscribers) ? p.wifiSubscribers : DEFAULT_TECH_STATE.wifiSubscribers,
      wifiExpenses: Array.isArray(p.wifiExpenses) ? p.wifiExpenses : DEFAULT_TECH_STATE.wifiExpenses,
      copierAudits: Array.isArray(p.copierAudits) ? p.copierAudits : DEFAULT_TECH_STATE.copierAudits,
      printOrders: Array.isArray(p.printOrders) ? p.printOrders : DEFAULT_TECH_STATE.printOrders,
      adJobs: Array.isArray(p.adJobs) ? p.adJobs : DEFAULT_TECH_STATE.adJobs,
      studioBookings: Array.isArray(p.studioBookings) ? p.studioBookings : DEFAULT_TECH_STATE.studioBookings,
    };
  } catch {
    return DEFAULT_TECH_STATE;
  }
}

export function saveTechState(companyId: string, state: TechOpsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(techKey(companyId), JSON.stringify(state));
  } catch {
    // Ignore storage quota.
  }
}
