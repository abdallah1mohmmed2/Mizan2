import type { EntryInput } from "./accounting";
import type { BusinessLabels, FeatureFlags } from "./business-profiles";
import { round2, type CurCode } from "./format";

const STORAGE_PREFIX = "mizan-services-ops:";

export type PriceTierKey = "wholesale" | "semi_wholesale" | "distributor" | "retail";

export const PRICE_TIER_LABELS: Record<PriceTierKey, string> = {
  wholesale: "جملة",
  semi_wholesale: "نص جملة",
  distributor: "موزع",
  retail: "تجزئة",
};

export interface VanLoadLine {
  id: string;
  itemName: string;
  qtyLoaded: number;
  qtyCashSold: number;
  qtyCreditSold: number;
  qtyReturned: number;
  unitPrice: number;
}

export interface VanLoadSheet {
  id: string;
  sheetNo: string;
  repName: string;
  vehiclePlate: string;
  warehouseName: string;
  loadDate: string;
  currency: CurCode;
  commissionBase: "sales" | "collected";
  commissionPct: number;
  status: "open" | "settled";
  lines: VanLoadLine[];
}

export interface WarehouseTransfer {
  id: string;
  transferNo: string;
  fromWarehouse: string;
  toWarehouse: string;
  itemName: string;
  qty: number;
  unit: string;
  date: string;
  status: "in_transit" | "received";
}

export interface PriceTierItem {
  id: string;
  sku: string;
  name: string;
  unit: string;
  currency: CurCode;
  bonusRule: { buyQty: number; freeQty: number };
  prices: Record<PriceTierKey, number>;
}

export type LaundryServiceType = "normal" | "steam" | "iron" | "express";
export type LaundryStage = "washing" | "ironing" | "ready" | "delivered";

export const LAUNDRY_SERVICE_LABELS: Record<LaundryServiceType, string> = {
  normal: "غسيل عادي",
  steam: "غسيل بخار",
  iron: "كي فقط",
  express: "مستعجل (×2)",
};

export const LAUNDRY_SERVICE_MULTIPLIERS: Record<LaundryServiceType, number> = {
  normal: 1,
  steam: 1.4,
  iron: 0.6,
  express: 2,
};

export const LAUNDRY_STAGE_LABELS: Record<LaundryStage, string> = {
  washing: "قيد الغسيل",
  ironing: "في الكي",
  ready: "جاهز للاستلام",
  delivered: "تم التسليم",
};

export const LAUNDRY_STAGE_ORDER: LaundryStage[] = ["washing", "ironing", "ready", "delivered"];

export interface LaundryTicket {
  id: string;
  ticketNo: string;
  customerName: string;
  phone: string;
  garmentType: string;
  service: LaundryServiceType;
  qty: number;
  basePrice: number;
  rackNo: string;
  notes: string;
  stage: LaundryStage;
  currency: CurCode;
  paid: boolean;
}

export interface LaundryPackage {
  id: string;
  customerName: string;
  planName: string;
  totalPieces: number;
  usedPieces: number;
  expiryDate: string;
  fee: number;
  currency: CurCode;
}

export type VehicleSize = "small" | "suv" | "bus";
export type WashType = "exterior" | "interior" | "underbody" | "polish";

export const VEHICLE_SIZE_LABELS: Record<VehicleSize, string> = {
  small: "سيارة صغيرة",
  suv: "وسط / جيب",
  bus: "كبيرة / باص",
};

export const WASH_TYPE_LABELS: Record<WashType, string> = {
  exterior: "خارجي",
  interior: "داخلي",
  underbody: "بستم",
  polish: "تلميع شامل",
};

export interface CarWashTicket {
  id: string;
  ticketNo: string;
  plateNo: string;
  size: VehicleSize;
  washType: WashType;
  workerName: string;
  price: number;
  workerCommission: number;
  currency: CurCode;
  date: string;
}

export interface LeaseContract {
  id: string;
  unitName: string;
  buildingName: string;
  tenantName: string;
  ownerName: string;
  cycle: "monthly" | "annual";
  rentAmount: number;
  depositAmount: number;
  dueDate: string;
  monthsOverdue: number;
  currency: CurCode;
  officeFeePct: number;
  sharedExpenses: number;
  status: "active" | "overdue" | "settled";
}

export interface BrokerShare {
  id: string;
  name: string;
  sharePct: number;
}

export interface BrokerageListing {
  id: string;
  title: string;
  location: string;
  areaLabel: string;
  askingPrice: number;
  ownerName: string;
  currency: CurCode;
  commissionPct: number;
  brokers: BrokerShare[];
}

export type StudentDiscountType = "none" | "sibling" | "excellence" | "staff";

export const DISCOUNT_LABELS: Record<StudentDiscountType, string> = {
  none: "بدون خصم",
  sibling: "خصم الأخوة",
  excellence: "خصم التفوق",
  staff: "خصم أبناء العاملين",
};

export interface StudentEnrollment {
  id: string;
  name: string;
  grade: string;
  annualTuition: number;
  discountType: StudentDiscountType;
  discountPct: number;
}

export interface GuardianAccount {
  id: string;
  guardianName: string;
  phone: string;
  currency: CurCode;
  students: StudentEnrollment[];
}

export interface TuitionInstallment {
  id: string;
  guardianId: string;
  studentName: string;
  title: string;
  amount: number;
  paidAmount: number;
  dueDate: string;
  currency: CurCode;
}

export interface TrainingCourse {
  id: string;
  title: string;
  trainerName: string;
  startDate: string;
  totalHours: number;
  studentCount: number;
  feePerStudent: number;
  paidTotal: number;
  trainerPayMode: "hourly" | "percent";
  trainerRate: number;
  currency: CurCode;
  trainerPaid: boolean;
}

export interface CustomWizardAnswers {
  hasInventory: boolean;
  hasBarcodeUnits: boolean;
  hasExpiryOrSerial: boolean;
  hasMetering: boolean;
  hasPos: boolean;
  hasMultiCurrency: boolean;
}

export interface CustomWizardLabels {
  customer: string;
  item: string;
  saleInvoice: string;
}

export interface ServicesOpsState {
  vanSheets: VanLoadSheet[];
  transfers: WarehouseTransfer[];
  priceItems: PriceTierItem[];
  laundryTickets: LaundryTicket[];
  laundryPackages: LaundryPackage[];
  carWashTickets: CarWashTicket[];
  leases: LeaseContract[];
  listings: BrokerageListing[];
  guardians: GuardianAccount[];
  installments: TuitionInstallment[];
  courses: TrainingCourse[];
  wizardAnswers: CustomWizardAnswers;
  wizardLabels: CustomWizardLabels;
}

export function computeVanSettlement(sheet: Pick<VanLoadSheet, "lines" | "commissionBase" | "commissionPct">) {
  let qtyLoaded = 0;
  let qtyCashSold = 0;
  let qtyCreditSold = 0;
  let qtyReturned = 0;
  let cashSales = 0;
  let creditSales = 0;
  let returnsValue = 0;

  for (const l of sheet.lines) {
    qtyLoaded += l.qtyLoaded;
    qtyCashSold += l.qtyCashSold;
    qtyCreditSold += l.qtyCreditSold;
    qtyReturned += l.qtyReturned;
    cashSales = round2(cashSales + l.qtyCashSold * l.unitPrice);
    creditSales = round2(creditSales + l.qtyCreditSold * l.unitPrice);
    returnsValue = round2(returnsValue + l.qtyReturned * l.unitPrice);
  }

  const qtyRemaining = qtyLoaded - qtyCashSold - qtyCreditSold - qtyReturned;
  const totalSales = round2(cashSales + creditSales);
  const commissionBaseAmount = sheet.commissionBase === "collected" ? cashSales : totalSales;
  const commissionAmount = round2((commissionBaseAmount * sheet.commissionPct) / 100);

  return {
    qtyLoaded,
    qtyCashSold,
    qtyCreditSold,
    qtyReturned,
    qtyRemaining,
    cashSales,
    creditSales,
    returnsValue,
    totalSales,
    commissionAmount,
  };
}

export function computeWholesaleBonus(qtyOrdered: number, buyQty: number, freeQty: number) {
  if (qtyOrdered <= 0 || buyQty <= 0 || freeQty <= 0) {
    return { freeUnits: 0, totalDelivered: Math.max(0, qtyOrdered) };
  }
  const freeUnits = Math.floor(qtyOrdered / buyQty) * freeQty;
  return { freeUnits, totalDelivered: qtyOrdered + freeUnits };
}

export function computeFxDifference(foreignAmount: number, bookedRate: number, settledRate: number) {
  const diff = round2(foreignAmount * (settledRate - bookedRate));
  return {
    diff,
    isGain: diff > 0,
    isLoss: diff < 0,
    absAmount: Math.abs(diff),
  };
}

export function computeLaundryTicketTotal(ticket: Pick<LaundryTicket, "qty" | "basePrice" | "service">) {
  const mult = LAUNDRY_SERVICE_MULTIPLIERS[ticket.service] ?? 1;
  return round2(ticket.qty * ticket.basePrice * mult);
}

export function getNextLaundryStage(stage: LaundryStage): LaundryStage | null {
  const idx = LAUNDRY_STAGE_ORDER.indexOf(stage);
  if (idx < 0 || idx >= LAUNDRY_STAGE_ORDER.length - 1) return null;
  return LAUNDRY_STAGE_ORDER[idx + 1];
}

export function buildWhatsAppReadyMessage(ticket: LaundryTicket): string {
  const total = computeLaundryTicketTotal(ticket);
  return `مرحباً ${ticket.customerName}، طلبك رقم ${ticket.ticketNo} (${ticket.garmentType} × ${ticket.qty}) جاهز للاستلام على الرف ${ticket.rackNo}. الإجمالي: ${total.toLocaleString("en-US")} ${ticket.currency}.`;
}

const CAR_WASH_BASE: Record<VehicleSize, number> = {
  small: 2500,
  suv: 3500,
  bus: 5500,
};

const CAR_WASH_ADD: Record<WashType, number> = {
  exterior: 0,
  interior: 1500,
  underbody: 2000,
  polish: 4500,
};

export function computeCarWashPricing(size: VehicleSize, washType: WashType, commissionPct = 25) {
  const price = round2((CAR_WASH_BASE[size] ?? 2500) + (CAR_WASH_ADD[washType] ?? 0));
  const workerCommission = round2((price * commissionPct) / 100);
  return { price, workerCommission };
}

export function computeOwnerSettlement(input: {
  collectedRent: number;
  sharedExpenses: number;
  officeFeePct: number;
}) {
  const officeFee = round2((input.collectedRent * input.officeFeePct) / 100);
  const netOwnerPayout = round2(input.collectedRent - input.sharedExpenses - officeFee);
  return { officeFee, netOwnerPayout };
}

export function computeBrokerageSplit(askingPrice: number, commissionPct: number, brokers: BrokerShare[]) {
  const totalCommission = round2((askingPrice * commissionPct) / 100);
  const totalSharePct = round2(brokers.reduce((s, b) => s + b.sharePct, 0));
  const shares = brokers.map((b) => ({
    ...b,
    amount: round2((totalCommission * b.sharePct) / 100),
  }));
  return {
    totalCommission,
    totalSharePct,
    isValidSplit: Math.abs(totalSharePct - 100) < 0.01,
    shares,
  };
}

export function computeStudentNetTuition(student: Pick<StudentEnrollment, "annualTuition" | "discountPct">) {
  const discountAmount = round2((student.annualTuition * student.discountPct) / 100);
  const netTuition = round2(Math.max(0, student.annualTuition - discountAmount));
  return { discountAmount, netTuition };
}

export function computeGuardianSummary(
  guardian: GuardianAccount,
  installments: TuitionInstallment[],
  today: string,
) {
  let totalGross = 0;
  let totalDiscount = 0;
  let totalNet = 0;
  for (const s of guardian.students) {
    const r = computeStudentNetTuition(s);
    totalGross = round2(totalGross + s.annualTuition);
    totalDiscount = round2(totalDiscount + r.discountAmount);
    totalNet = round2(totalNet + r.netTuition);
  }
  const linked = installments.filter((i) => i.guardianId === guardian.id);
  const totalPaid = round2(linked.reduce((s, i) => s + i.paidAmount, 0));
  const scheduledTotal = round2(linked.reduce((s, i) => s + i.amount, 0));
  const totalRemaining = round2(Math.max(0, scheduledTotal - totalPaid));
  const overdueCount = linked.filter((i) => i.paidAmount < i.amount && i.dueDate < today).length;
  return { totalGross, totalDiscount, totalNet, totalPaid, scheduledTotal, totalRemaining, overdueCount };
}

export function computeCourseMetrics(course: TrainingCourse) {
  const grossRevenue = round2(course.studentCount * course.feePerStudent);
  const remaining = round2(Math.max(0, grossRevenue - course.paidTotal));
  const trainerShare =
    course.trainerPayMode === "hourly"
      ? round2(course.totalHours * course.trainerRate)
      : round2((course.paidTotal * course.trainerRate) / 100);
  const netInstituteMargin = round2(course.paidTotal - trainerShare);
  return { grossRevenue, remaining, trainerShare, netInstituteMargin };
}

export interface CustomWizardQuestion {
  key: keyof CustomWizardAnswers;
  title: string;
  yesLabel: string;
  noLabel: string;
  desc: string;
}

export const CUSTOM_WIZARD_QUESTIONS: CustomWizardQuestion[] = [
  {
    key: "hasInventory",
    title: "هل يعتمد نشاطك على مخزون سلع أم خدمات فقط؟",
    yesLabel: "نعم، لدي مخزون سلع",
    noLabel: "لا، خدمات فقط",
    desc: "يتحكم في إظهار المخازن، الأصناف، وأدوات الجرد.",
  },
  {
    key: "hasBarcodeUnits",
    title: "هل تستخدم الباركود أو تعدد الوحدات؟",
    yesLabel: "نعم، باركود ووحدات",
    noLabel: "لا، وحدة واحدة",
    desc: "يفعّل المسح الضوئي والباركود وتعدد وحدات القياس.",
  },
  {
    key: "hasExpiryOrSerial",
    title: "هل تتتبع تواريخ الصلاحية أم الأرقام التسلسلية والضمان؟",
    yesLabel: "نعم، صلاحية أو سيريال",
    noLabel: "لا يلزم",
    desc: "يفعّل حقول الانتهاء والتشغيلة أو السيريال والضمان.",
  },
  {
    key: "hasMetering",
    title: "هل تبيع بالمقاسات (طول × عرض) أو العدادات؟",
    yesLabel: "نعم، تمتير وعدادات",
    noLabel: "لا، بالعدد الثابت",
    desc: "يفعّل شاشة التمتير وحساب المساحات والأبعاد.",
  },
  {
    key: "hasPos",
    title: "هل تحتاج كاشير سريع (POS) أم فواتير رسمية فقط؟",
    yesLabel: "نعم، كاشير سريع",
    noLabel: "فواتير عادية فقط",
    desc: "يظهر شاشة نقطة البيع السريعة بالورديات والطباعة الحرارية.",
  },
  {
    key: "hasMultiCurrency",
    title: "هل تتعامل بعملات متعددة (YER / SAR / USD)؟",
    yesLabel: "نعم، تعدد عملات",
    noLabel: "عملة واحدة فقط",
    desc: "يفعّل أدوات شرائح التسعير وعروض الأسعار وتعدد العملات.",
  },
];

export function computeWizardFeatureOverrides(answers: CustomWizardAnswers): Partial<FeatureFlags> {
  return {
    inventory: answers.hasInventory,
    barcode: answers.hasInventory && answers.hasBarcodeUnits,
    expiryDates: answers.hasExpiryOrSerial,
    batchNumbers: answers.hasExpiryOrSerial,
    serialNumbers: answers.hasExpiryOrSerial,
    warranty: answers.hasExpiryOrSerial,
    meteringDimensions: answers.hasMetering,
    pos: answers.hasPos,
    quotes: answers.hasMultiCurrency,
    vanSalesPriceTiers: answers.hasMultiCurrency,
    customProfileWizard: true,
  };
}

export function computeWizardLabelOverrides(labels: CustomWizardLabels): Partial<BusinessLabels> {
  const out: Partial<BusinessLabels> = {};
  if (labels.customer.trim()) out.customer = labels.customer.trim();
  if (labels.item.trim()) out.item = labels.item.trim();
  if (labels.saleInvoice.trim()) out.saleInvoice = labels.saleInvoice.trim();
  return out;
}

// ============================================================================
// Balanced Journal Entry Builders (all codes verified in src/lib/demo-data.ts)
// ============================================================================

export function cashAccForCur(cur: CurCode): string {
  if (cur === "SAR") return "1112";
  if (cur === "USD") return "1113";
  return "1101";
}

export function buildVanSettlementEntryInput(p: {
  date: string;
  repName: string;
  sheetNo: string;
  cashSales: number;
  creditSales: number;
  commissionAmount: number;
  customerPartyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = p.cur ?? "YER";
  const rate = p.rate ?? 1;
  const cashAcc = cashAccForCur(cur);
  const totalSales = round2(p.cashSales + p.creditSales);
  const lines: EntryInput["lines"] = [];
  if (p.cashSales > 0) lines.push({ acc: cashAcc, dr: p.cashSales, cr: 0, memo: `نقدية محصلة من المندوب ${p.repName}` });
  if (p.creditSales > 0) {
    if (p.customerPartyId) {
      lines.push({ acc: "1121", dr: p.creditSales, cr: 0, party: p.customerPartyId, memo: `مبيعات آجلة — ${p.sheetNo}` });
    } else {
      lines.push({ acc: cashAcc, dr: p.creditSales, cr: 0, memo: `مبيعات آجلة (قيد مجمع) — ${p.sheetNo}` });
    }
  }
  if (totalSales > 0) lines.push({ acc: "4101", dr: 0, cr: totalSales, memo: `تصفية مبيعات سيارة توزيع ${p.sheetNo}` });
  if (p.commissionAmount > 0) {
    lines.push({ acc: "5201", dr: p.commissionAmount, cr: 0, memo: `عمولة المندوب ${p.repName}` });
    lines.push({ acc: "2102", dr: 0, cr: p.commissionAmount, memo: `عمولة مستحقة للمندوب ${p.repName}` });
  }
  return { date: p.date, type: "manual", cur, rate, auto: true, desc: `تصفية عهدة المندوب ${p.repName} (${p.sheetNo})`, lines };
}

export function buildFxDiffEntryInput(p: {
  date: string;
  label: string;
  absAmount: number;
  isGain: boolean;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = p.cur ?? "YER";
  const rate = p.rate ?? 1;
  const cashAcc = cashAccForCur(cur);
  const lines: EntryInput["lines"] = p.isGain
    ? [
        { acc: cashAcc, dr: p.absAmount, cr: 0, memo: `ربح فرق عملة — ${p.label}` },
        { acc: "4201", dr: 0, cr: p.absAmount, memo: `أرباح فروق العملة` },
      ]
    : [
        { acc: "5209", dr: p.absAmount, cr: 0, memo: `خسارة فرق عملة — ${p.label}` },
        { acc: cashAcc, dr: 0, cr: p.absAmount, memo: `تسوية فرق عملة — ${p.label}` },
      ];
  return { date: p.date, type: "manual", cur, rate, auto: true, desc: `قيد فروق العملة: ${p.label}`, lines };
}

export function buildCarWashEntryInput(p: {
  date: string;
  ticketNo: string;
  workerName: string;
  price: number;
  workerCommission: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = p.cur ?? "YER";
  const rate = p.rate ?? 1;
  const cashAcc = cashAccForCur(cur);
  const lines: EntryInput["lines"] = [
    { acc: cashAcc, dr: p.price, cr: 0, memo: `تحصيل تذكرة غسيل ${p.ticketNo}` },
    { acc: "4101", dr: 0, cr: p.price, memo: `إيراد غسيل سيارات` },
  ];
  if (p.workerCommission > 0) {
    lines.push({ acc: "5201", dr: p.workerCommission, cr: 0, memo: `عمولة العامل ${p.workerName}` });
    lines.push({ acc: "2102", dr: 0, cr: p.workerCommission, memo: `عمولة مستحقة — ${p.workerName}` });
  }
  return { date: p.date, type: "manual", cur, rate, auto: true, desc: `تذكرة غسيل سيارة ${p.ticketNo}`, lines };
}

export function buildLaundryExpenseEntryInput(p: {
  date: string;
  category: "utilities" | "detergents";
  desc: string;
  amount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = p.cur ?? "YER";
  const cashAcc = cashAccForCur(cur);
  const acc = p.category === "utilities" ? "5203" : "5208";
  return {
    date: p.date,
    type: "payment",
    cur,
    rate: p.rate ?? 1,
    auto: true,
    desc: p.desc,
    lines: [
      { acc, dr: p.amount, cr: 0, memo: p.desc },
      { acc: cashAcc, dr: 0, cr: p.amount, memo: "سداد نقدي من الصندوق" },
    ],
  };
}

export function buildOwnerSettlementEntryInput(p: {
  date: string;
  ownerName: string;
  unitName: string;
  collectedRent: number;
  sharedExpenses: number;
  officeFee: number;
  netOwnerPayout: number;
  supplierPartyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = p.cur ?? "YER";
  const cashAcc = cashAccForCur(cur);
  const lines: EntryInput["lines"] = p.supplierPartyId
    ? [{ acc: cashAcc, dr: p.collectedRent, cr: 0, memo: `تحصيل إيجار ${p.unitName}` }]
    : [{ acc: cashAcc, dr: round2(p.officeFee + p.sharedExpenses), cr: 0, memo: `تحصيل عمولة ومصاريف ${p.unitName} بعد تسليم صافي المالك` }];
  if (p.officeFee > 0) lines.push({ acc: "4101", dr: 0, cr: p.officeFee, memo: `عمولة مكتب العقار` });
  if (p.sharedExpenses > 0) lines.push({ acc: "5208", dr: 0, cr: p.sharedExpenses, memo: `استرداد مصاريف صيانة مشتركة` });
  if (p.supplierPartyId && p.netOwnerPayout > 0) {
    lines.push({ acc: "2101", dr: 0, cr: p.netOwnerPayout, party: p.supplierPartyId, memo: `صافي مستحق للمالك ${p.ownerName}` });
  }
  return {
    date: p.date,
    type: "manual",
    cur,
    rate: p.rate ?? 1,
    auto: true,
    desc: `تصفية إيجار المالك ${p.ownerName} — ${p.unitName}`,
    lines,
  };
}

export function buildTuitionReceiptEntryInput(p: {
  date: string;
  guardianName: string;
  studentName: string;
  title: string;
  amount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = p.cur ?? "YER";
  const cashAcc = cashAccForCur(cur);
  return {
    date: p.date,
    type: "receipt",
    cur,
    rate: p.rate ?? 1,
    auto: true,
    desc: `سداد رسوم: ${p.studentName} (${p.title}) — ولي الأمر ${p.guardianName}`,
    lines: [
      { acc: cashAcc, dr: p.amount, cr: 0, memo: `تحصيل نقدي رسوم دراسية` },
      { acc: "4101", dr: 0, cr: p.amount, memo: `إيراد رسوم ${p.title}` },
    ],
  };
}

export function buildTrainerPayoutEntryInput(p: {
  date: string;
  trainerName: string;
  courseTitle: string;
  amount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = p.cur ?? "YER";
  const cashAcc = cashAccForCur(cur);
  return {
    date: p.date,
    type: "payment",
    cur,
    rate: p.rate ?? 1,
    auto: true,
    desc: `صرف مستحقات المدرب ${p.trainerName} — ${p.courseTitle}`,
    lines: [
      { acc: "5201", dr: p.amount, cr: 0, memo: `حصة المدرب ${p.trainerName}` },
      { acc: cashAcc, dr: 0, cr: p.amount, memo: `صرف نقدي من الصندوق` },
    ],
  };
}

// ============================================================================
// Seed Data & Per-Company Storage
// ============================================================================

export const DEFAULT_SERVICES_STATE: ServicesOpsState = {
  vanSheets: [
    {
      id: "VS1",
      sheetNo: "VAN-2026-041",
      repName: "ماجد الحميري",
      vehiclePlate: "1/45821 أمانة",
      warehouseName: "المخزن الرئيسي",
      loadDate: "2026-12-26",
      currency: "YER",
      commissionBase: "collected",
      commissionPct: 2.5,
      status: "open",
      lines: [
        { id: "L1", itemName: "زيت طعام 1.8 لتر (كرتون)", qtyLoaded: 40, qtyCashSold: 22, qtyCreditSold: 10, qtyReturned: 3, unitPrice: 16500 },
        { id: "L2", itemName: "سكر أبيض 10 كجم", qtyLoaded: 60, qtyCashSold: 35, qtyCreditSold: 15, qtyReturned: 2, unitPrice: 6800 },
      ],
    },
    {
      id: "VS2",
      sheetNo: "VAN-2026-042",
      repName: "طارق العريقي",
      vehiclePlate: "2/90114 تعز",
      warehouseName: "فرع الحديدة",
      loadDate: "2026-12-26",
      currency: "SAR",
      commissionBase: "sales",
      commissionPct: 2,
      status: "open",
      lines: [
        { id: "L3", itemName: "دقيق أبيض 50 كجم", qtyLoaded: 50, qtyCashSold: 30, qtyCreditSold: 12, qtyReturned: 0, unitPrice: 78 },
      ],
    },
  ],
  transfers: [
    { id: "TR1", transferNo: "TR-108", fromWarehouse: "المخزن الرئيسي", toWarehouse: "سيارة المندوب ماجد", itemName: "زيت طعام 1.8 لتر", qty: 40, unit: "كرتون", date: "2026-12-26", status: "received" },
    { id: "TR2", transferNo: "TR-109", fromWarehouse: "المخزن الرئيسي", toWarehouse: "فرع عدن", itemName: "حليب مجفف 2.5 كجم", qty: 80, unit: "كرتون", date: "2026-12-25", status: "in_transit" },
  ],
  priceItems: [
    {
      id: "PT1",
      sku: "GT-1001",
      name: "زيت طعام 1.8 لتر (6 عبوات)",
      unit: "كرتون",
      currency: "YER",
      bonusRule: { buyQty: 10, freeQty: 1 },
      prices: { wholesale: 16200, semi_wholesale: 16800, distributor: 15900, retail: 17500 },
    },
    {
      id: "PT2",
      sku: "GT-1002",
      name: "حليب بودرة 900 جم (12 علبة)",
      unit: "كرتون",
      currency: "SAR",
      bonusRule: { buyQty: 20, freeQty: 2 },
      prices: { wholesale: 295, semi_wholesale: 310, distributor: 285, retail: 330 },
    },
  ],
  laundryTickets: [
    { id: "LT1", ticketNo: "LD-401", customerName: "عبدالله الصنعاني", phone: "777123456", garmentType: "ثوب رجالي", service: "steam", qty: 4, basePrice: 800, rackNo: "A-12", notes: "بقعة قهوة خفيفة على الياقة", stage: "ready", currency: "YER", paid: false },
    { id: "LT2", ticketNo: "LD-402", customerName: "فهد المخلافي", phone: "771234987", garmentType: "بدلة رسمية", service: "express", qty: 1, basePrice: 2000, rackNo: "B-04", notes: "تسليم قبل المغرب", stage: "ironing", currency: "YER", paid: true },
    { id: "LT3", ticketNo: "LD-403", customerName: "هاني الشرعبي", phone: "733551100", garmentType: "بطانية كبيرة", service: "normal", qty: 2, basePrice: 2500, rackNo: "C-08", notes: "بدون عطر قوي", stage: "washing", currency: "YER", paid: false },
  ],
  laundryPackages: [
    { id: "LP1", customerName: "محمد القاضي", planName: "باقة 20 ثوب شهرياً", totalPieces: 20, usedPieces: 13, expiryDate: "2027-01-15", fee: 12000, currency: "YER" },
    { id: "LP2", customerName: "ياسر الحاج", planName: "باقة 30 قطعة عائلية", totalPieces: 30, usedPieces: 9, expiryDate: "2027-01-22", fee: 19500, currency: "YER" },
  ],
  carWashTickets: [
    { id: "CW1", ticketNo: "CW-901", plateNo: "1/33210", size: "suv", washType: "underbody", workerName: "أحمد علي", price: 5500, workerCommission: 1375, currency: "YER", date: "2026-12-26" },
    { id: "CW2", ticketNo: "CW-902", plateNo: "2/77812", size: "small", washType: "interior", workerName: "سالم عبده", price: 4000, workerCommission: 1000, currency: "YER", date: "2026-12-26" },
  ],
  leases: [
    { id: "RE1", unitName: "شقة 4 - الدور الثاني", buildingName: "برج النخيل", tenantName: "سامي الأهدل", ownerName: "ورثة الحاج ناصر", cycle: "monthly", rentAmount: 1200, depositAmount: 1200, dueDate: "2026-12-01", monthsOverdue: 1, currency: "SAR", officeFeePct: 10, sharedExpenses: 120, status: "overdue" },
    { id: "RE2", unitName: "محل تجاري #2", buildingName: "مجمع السلام", tenantName: "مؤسسة الأفق", ownerName: "خالد باوزير", cycle: "monthly", rentAmount: 350000, depositAmount: 700000, dueDate: "2026-12-28", monthsOverdue: 0, currency: "YER", officeFeePct: 8, sharedExpenses: 25000, status: "active" },
  ],
  listings: [
    {
      id: "BR1",
      title: "أرض تجارية على شارع الستين",
      location: "صنعاء - الأصبحي",
      areaLabel: "12 لبنة / 533 م²",
      askingPrice: 480000,
      ownerName: "أبو عمار المقطري",
      currency: "SAR",
      commissionPct: 2.5,
      brokers: [
        { id: "BK1", name: "مكتبنا (الرئيسي)", sharePct: 60 },
        { id: "BK2", name: "الوسيط نبيل", sharePct: 40 },
      ],
    },
  ],
  guardians: [
    {
      id: "G1",
      guardianName: "د. عادل الشيباني",
      phone: "777400200",
      currency: "YER",
      students: [
        { id: "S1", name: "أحمد عادل", grade: "الصف الخامس", annualTuition: 240000, discountType: "excellence", discountPct: 15 },
        { id: "S2", name: "سارة عادل", grade: "الصف الثاني", annualTuition: 200000, discountType: "sibling", discountPct: 10 },
      ],
    },
    {
      id: "G2",
      guardianName: "م. وليد السالمي",
      phone: "733900110",
      currency: "SAR",
      students: [
        { id: "S3", name: "يوسف وليد", grade: "الأول ثانوي", annualTuition: 3200, discountType: "staff", discountPct: 20 },
      ],
    },
  ],
  installments: [
    { id: "IN1", guardianId: "G1", studentName: "أحمد عادل", title: "قسط الترم الثاني", amount: 90000, paidAmount: 0, dueDate: "2026-12-15", currency: "YER" },
    { id: "IN2", guardianId: "G1", studentName: "سارة عادل", title: "رسوم الباص والكتب", amount: 55000, paidAmount: 25000, dueDate: "2026-12-20", currency: "YER" },
    { id: "IN3", guardianId: "G2", studentName: "يوسف وليد", title: "قسط التسجيل والترم الأول", amount: 1280, paidAmount: 1280, dueDate: "2026-10-01", currency: "SAR" },
  ],
  courses: [
    { id: "C1", title: "دبلوم المحاسبة التطبيقية", trainerName: "أ. جميل الأصبحي", startDate: "2026-12-10", totalHours: 40, studentCount: 18, feePerStudent: 25000, paidTotal: 400000, trainerPayMode: "percent", trainerRate: 35, currency: "YER", trainerPaid: false },
    { id: "C2", title: "دورة اللغة الإنجليزية (B1)", trainerName: "أ. منى النجار", startDate: "2026-12-18", totalHours: 36, studentCount: 12, feePerStudent: 350, paidTotal: 3850, trainerPayMode: "hourly", trainerRate: 45, currency: "SAR", trainerPaid: false },
  ],
  wizardAnswers: {
    hasInventory: true,
    hasBarcodeUnits: true,
    hasExpiryOrSerial: false,
    hasMetering: false,
    hasPos: true,
    hasMultiCurrency: true,
  },
  wizardLabels: {
    customer: "عميل",
    item: "صنف",
    saleInvoice: "فاتورة بيع",
  },
};

export function loadServicesState(companyId: string): ServicesOpsState {
  if (typeof window === "undefined") return DEFAULT_SERVICES_STATE;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${companyId || "primary"}`);
    if (!raw) return DEFAULT_SERVICES_STATE;
    const parsed = JSON.parse(raw) as Partial<ServicesOpsState>;
    return {
      ...DEFAULT_SERVICES_STATE,
      ...parsed,
      wizardAnswers: { ...DEFAULT_SERVICES_STATE.wizardAnswers, ...(parsed.wizardAnswers ?? {}) },
      wizardLabels: { ...DEFAULT_SERVICES_STATE.wizardLabels, ...(parsed.wizardLabels ?? {}) },
    };
  } catch {
    return DEFAULT_SERVICES_STATE;
  }
}

export function saveServicesState(companyId: string, state: ServicesOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${companyId || "primary"}`, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist services-ops state:", err);
    return false;
  }
}
