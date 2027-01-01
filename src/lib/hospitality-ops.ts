import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// Shared Types & Settlement Helpers
// =============================================================================
export type SettlementMethod = "cash" | "bank" | "credit";

export const SETTLEMENT_METHOD_LABELS: Record<SettlementMethod, string> = {
  cash: "نقداً (الصندوق)",
  bank: "تحويل / بطاقة (البنك)",
  credit: "آجل (ذمم عملاء)",
};

export function resolveSettlementAccount(
  method: SettlementMethod,
  cashAcc = "1101",
  bankAcc = "1111",
): string {
  if (method === "bank") return bankAcc || "1111";
  if (method === "credit") return "1121";
  return cashAcc || "1101";
}

export function isValidPhoneBasic(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

export interface HospitalityWasteLogRecord {
  id: string;
  scope: "restaurant" | "cafe";
  date: string;
  itemName: string;
  quantity: number;
  unitLabel: string;
  estimatedCost: number;
  reason: string;
  entryNo?: string;
}

export function buildHospitalityWasteEntryInput(input: {
  date: string;
  scope: "restaurant" | "cafe";
  itemName: string;
  quantity: number;
  unitLabel: string;
  estimatedCost: number;
  reason: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const cost = round2(Math.max(0, input.estimatedCost));
  if (cost <= 0 || !input.itemName.trim()) return null;
  const scopeLabel = input.scope === "cafe" ? "تالف كافيه" : "هالك مطبخ";
  const desc = `${scopeLabel}: ${input.itemName.trim()} (${input.quantity} ${input.unitLabel}) — ${input.reason || "تالف يومي"}`;
  return {
    date: input.date,
    type: "adjustment",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: "5210", dr: cost, cr: 0, memo: desc },
      { acc: "1131", dr: 0, cr: cost, memo: desc },
    ],
  };
}

// =============================================================================
// 1. Restaurants: Tables, Merge/Transfer/Split, Reservations, Delivery & KDS
// =============================================================================
export type OrderChannel = "dine_in" | "takeaway" | "delivery";
export type TableStatus = "available" | "occupied" | "awaiting_bill";
export type KdsStation = "kitchen" | "grill" | "bar";
export type KdsOrderStatus = "new" | "preparing" | "ready" | "served" | "cancelled";

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  dine_in: "محلي (صالة)",
  takeaway: "سفري",
  delivery: "توصيل",
};

export const KDS_STATION_LABELS: Record<KdsStation, string> = {
  kitchen: "المطبخ الرئيسي",
  grill: "قسم الشواية",
  bar: "البار والمشروبات",
};

export interface TableOrderItem {
  itemCode?: string;
  name: string;
  qty: number;
  price: number;
}

export interface DiningTableRecord {
  id: string;
  label: string;
  seats: number;
  section?: string;
  status: TableStatus;
  currentTotal: number;
  mergedWith?: string;
  orderNote?: string;
  waiterName?: string;
  guestCount?: number;
  openedAtIso?: string;
  activeOrderItems?: TableOrderItem[];
}

export interface TableReservationRecord {
  id: string;
  date: string;
  time: string;
  guestName: string;
  phone: string;
  partySize: number;
  tableId?: string;
  tableLabel?: string;
  status: "confirmed" | "seated" | "cancelled";
  note?: string;
}

export interface KdsTicketRecord {
  id: string;
  channel: OrderChannel;
  tableId?: string;
  tableOrCustomer: string;
  station: KdsStation;
  itemsSummary: string;
  itemsDetail?: TableOrderItem[];
  modifiers: string;
  totalAmount: number;
  deliveryFee: number;
  driverName?: string;
  address?: string;
  waiterName?: string;
  codSettled?: boolean;
  cancelReason?: string;
  status: KdsOrderStatus;
  createdAtTime: string;
  createdAtIso?: string;
  settled?: boolean;
}

/** Advances KDS ticket status forward without looping served tickets back to new. */
export function nextKdsStatus(current: KdsOrderStatus): KdsOrderStatus {
  switch (current) {
    case "new":
      return "preparing";
    case "preparing":
      return "ready";
    case "ready":
      return "served";
    case "served":
      return "served";
    case "cancelled":
      return "cancelled";
  }
}

export function computeKdsElapsedMinutes(createdAtIso?: string, nowMs = Date.now()): number {
  if (!createdAtIso) return 0;
  const parsed = Date.parse(createdAtIso);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.floor((nowMs - parsed) / 60000));
}

export function getKdsSlaLevel(elapsedMinutes: number): "ok" | "warn" | "late" {
  if (elapsedMinutes >= 20) return "late";
  if (elapsedMinutes >= 10) return "warn";
  return "ok";
}

export function splitBillEqual(totalAmount: number, peopleCount: number): {
  perPerson: number;
  remainder: number;
} {
  const total = Math.max(0, round2(totalAmount));
  const n = Math.max(1, Math.floor(peopleCount));
  const perPerson = round2(total / n);
  const remainder = round2(total - perPerson * n);
  return { perPerson, remainder };
}

/** Returns exact per-person shares summing strictly to totalAmount (remainder goes to person 1). */
export function computeSplitBillShares(totalAmount: number, peopleCount: number): number[] {
  const n = Math.max(1, Math.floor(peopleCount));
  const { perPerson, remainder } = splitBillEqual(totalAmount, n);
  return Array.from({ length: n }, (_, idx) => (idx === 0 ? round2(perPerson + remainder) : perPerson));
}

export function computeCustomSplitSummary(totalAmount: number, customAmounts: number[]): {
  total: number;
  allocated: number;
  difference: number;
  balanced: boolean;
} {
  const total = Math.max(0, round2(totalAmount));
  const allocated = round2(customAmounts.reduce((s, a) => s + Math.max(0, Number(a) || 0), 0));
  const difference = round2(total - allocated);
  return {
    total,
    allocated,
    difference,
    balanced: Math.abs(difference) < 0.01,
  };
}

export function computeChannelRevenueSummary(tickets: KdsTicketRecord[]): {
  dineInTotal: number;
  dineInCount: number;
  takeawayTotal: number;
  takeawayCount: number;
  deliveryTotal: number;
  deliveryCount: number;
  deliveryFeesTotal: number;
  pendingCodTotal: number;
  grandTotal: number;
} {
  let dineInTotal = 0;
  let dineInCount = 0;
  let takeawayTotal = 0;
  let takeawayCount = 0;
  let deliveryTotal = 0;
  let deliveryCount = 0;
  let deliveryFeesTotal = 0;
  let pendingCodTotal = 0;

  for (const t of tickets) {
    if (t.status === "cancelled") continue;
    const amt = Math.max(0, t.totalAmount);
    if (t.channel === "dine_in") {
      dineInTotal = round2(dineInTotal + amt);
      dineInCount += 1;
    } else if (t.channel === "takeaway") {
      takeawayTotal = round2(takeawayTotal + amt);
      takeawayCount += 1;
    } else {
      deliveryTotal = round2(deliveryTotal + amt);
      deliveryCount += 1;
      deliveryFeesTotal = round2(deliveryFeesTotal + Math.max(0, t.deliveryFee));
      if (!t.codSettled) pendingCodTotal = round2(pendingCodTotal + amt);
    }
  }

  return {
    dineInTotal,
    dineInCount,
    takeawayTotal,
    takeawayCount,
    deliveryTotal,
    deliveryCount,
    deliveryFeesTotal,
    pendingCodTotal,
    grandTotal: round2(dineInTotal + takeawayTotal + deliveryTotal),
  };
}

export function mergeTables(
  tables: DiningTableRecord[],
  fromId: string,
  intoId: string,
): DiningTableRecord[] {
  if (fromId === intoId) return tables;
  const from = tables.find((t) => t.id === fromId);
  const into = tables.find((t) => t.id === intoId);
  if (!from || !into) return tables;
  return tables.map((t) => {
    if (t.id === intoId) {
      return {
        ...t,
        status: "occupied",
        currentTotal: round2(t.currentTotal + from.currentTotal),
        mergedWith: t.mergedWith ? `${t.mergedWith} + ${from.label}` : from.label,
        orderNote: [t.orderNote, from.orderNote].filter(Boolean).join(" | "),
        waiterName: t.waiterName || from.waiterName,
        guestCount: (t.guestCount ?? 0) + (from.guestCount ?? 0) || undefined,
        openedAtIso: t.openedAtIso || from.openedAtIso,
        activeOrderItems: [...(t.activeOrderItems ?? []), ...(from.activeOrderItems ?? [])],
      };
    }
    if (t.id === fromId) {
      return {
        ...t,
        status: "available",
        currentTotal: 0,
        orderNote: "",
        mergedWith: undefined,
        waiterName: undefined,
        guestCount: undefined,
        openedAtIso: undefined,
        activeOrderItems: [],
      };
    }
    return t;
  });
}

export function transferTableOrder(
  tables: DiningTableRecord[],
  fromId: string,
  toId: string,
): DiningTableRecord[] {
  if (fromId === toId) return tables;
  const from = tables.find((t) => t.id === fromId);
  if (!from) return tables;
  return tables.map((t) => {
    if (t.id === toId) {
      return {
        ...t,
        status: from.status === "available" ? "occupied" : from.status,
        currentTotal: from.currentTotal,
        orderNote: from.orderNote,
        waiterName: from.waiterName,
        guestCount: from.guestCount,
        openedAtIso: from.openedAtIso,
        activeOrderItems: from.activeOrderItems ?? [],
      };
    }
    if (t.id === fromId) {
      return {
        ...t,
        status: "available",
        currentTotal: 0,
        orderNote: "",
        mergedWith: undefined,
        waiterName: undefined,
        guestCount: undefined,
        openedAtIso: undefined,
        activeOrderItems: [],
      };
    }
    return t;
  });
}

export function buildTableSettlementEntryInput(input: {
  date: string;
  tableLabel: string;
  subtotal: number;
  serviceCharge?: number;
  tip?: number;
  taxRate?: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  partyId?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const sub = round2(Math.max(0, input.subtotal));
  const svc = round2(Math.max(0, input.serviceCharge ?? 0));
  const tip = round2(Math.max(0, input.tip ?? 0));
  const rate = Math.max(0, input.taxRate ?? 0);
  const taxable = round2(sub + svc);
  const tax = rate > 0 ? round2((taxable * rate) / 100) : 0;
  const revenue = round2(taxable + tip);
  const gross = round2(revenue + tax);
  if (gross <= 0) return null;

  const drAcc = resolveSettlementAccount(input.paymentMethod ?? "cash", input.cashAcc, input.bankAcc);
  const desc = `تحصيل حساب ${input.tableLabel}`;
  const lines: EntryInput["lines"] = [
    { acc: drAcc, dr: gross, cr: 0, memo: desc, party: input.paymentMethod === "credit" ? input.partyId : undefined },
    { acc: "4101", dr: 0, cr: revenue, memo: desc },
  ];
  if (tax > 0) {
    lines.push({ acc: "2103", dr: 0, cr: tax, memo: `ضريبة ${rate}% — ${input.tableLabel}` });
  }
  return {
    date: input.date,
    type: "sales",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines,
  };
}

// =============================================================================
// 2. Cafes & Juice Bars: Custom Sizes/Milk/Extras, Combos, Queue & Loyalty
// =============================================================================
export type DrinkSize = "small" | "medium" | "large";

export const DRINK_SIZE_DELTA: Record<DrinkSize, { label: string; delta: number }> = {
  small: { label: "صغير", delta: 0 },
  medium: { label: "وسط", delta: 200 },
  large: { label: "كبير", delta: 400 },
};

export interface CafeSizeOption {
  id: string;
  label: string;
  delta: number;
}

export interface CafeMilkOption {
  id: string;
  label: string;
  surcharge: number;
}

export interface CafeModifierExtra {
  id?: string;
  label: string;
  price: number;
}

export interface CafeComboRecord {
  id: string;
  name: string;
  description: string;
  price: number;
  happyHourOnly?: boolean;
  happyHourPrice?: number;
}

export interface BaristaOrderRecord {
  id: string;
  orderNo: string;
  drinkName: string;
  sizeLabel: string;
  milkLabel?: string;
  sugarLabel?: string;
  extrasLabels: string[];
  quantity: number;
  unitTotal: number;
  lineTotal: number;
  paymentMethod: SettlementMethod;
  status: "queued" | "preparing" | "ready" | "served" | "cancelled";
  createdAtTime: string;
  createdAtIso?: string;
  entryNo?: string;
}

export function computeCafeItemPrice(
  basePrice: number,
  size: DrinkSize,
  extras: CafeModifierExtra[],
  quantity = 1,
): { unitTotal: number; lineTotal: number } {
  const base = Math.max(0, basePrice);
  const sizeDelta = DRINK_SIZE_DELTA[size].delta;
  const extrasSum = extras.reduce((s, e) => s + Math.max(0, e.price), 0);
  const unitTotal = round2(base + sizeDelta + extrasSum);
  return { unitTotal, lineTotal: round2(unitTotal * Math.max(1, quantity)) };
}

export function computeCafeCustomPrice(input: {
  basePrice: number;
  sizeDelta: number;
  milkSurcharge: number;
  extras: CafeModifierExtra[];
  quantity: number;
  discountPct?: number;
}): { unitTotal: number; subtotal: number; discountAmount: number; lineTotal: number } {
  const base = Math.max(0, input.basePrice);
  const sizeDelta = Math.max(0, input.sizeDelta);
  const milk = Math.max(0, input.milkSurcharge);
  const extrasSum = input.extras.reduce((s, e) => s + Math.max(0, e.price), 0);
  const unitTotal = round2(base + sizeDelta + milk + extrasSum);
  const qty = Math.max(1, input.quantity);
  const subtotal = round2(unitTotal * qty);
  const pct = Math.min(100, Math.max(0, input.discountPct ?? 0));
  const discountAmount = round2((subtotal * pct) / 100);
  return {
    unitTotal,
    subtotal,
    discountAmount,
    lineTotal: round2(subtotal - discountAmount),
  };
}

export function buildCafeSaleEntryInput(input: {
  date: string;
  orderNo: string;
  description: string;
  totalAmount: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const total = round2(Math.max(0, input.totalAmount));
  if (total <= 0) return null;
  const drAcc = resolveSettlementAccount(input.paymentMethod ?? "cash", input.cashAcc, input.bankAcc);
  const desc = `مبيعات كافيه #${input.orderNo} — ${input.description}`;
  return {
    date: input.date,
    type: "sales",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: drAcc, dr: total, cr: 0, memo: desc },
      { acc: "4101", dr: 0, cr: total, memo: desc },
    ],
  };
}

export interface LoyaltyCardRecord {
  id: string;
  customerName: string;
  phone: string;
  stamps: number;
  goal: number;
  redeemedCount: number;
  expiresAt?: string;
  lastStampAt?: string;
  notes?: string;
}

export function computeStampLoyalty(stamps: number, goal = 5): {
  currentStamps: number;
  goal: number;
  remainingToFree: number;
  freeReady: boolean;
} {
  const g = Math.max(1, Math.floor(goal));
  const s = Math.max(0, Math.floor(stamps));
  return {
    currentStamps: s,
    goal: g,
    remainingToFree: Math.max(0, g - s),
    freeReady: s >= g,
  };
}

export function buildLoyaltyRedemptionEntryInput(input: {
  date: string;
  customerName: string;
  freeCupValue: number;
  baseCurrency: CurCode;
}): EntryInput | null {
  const val = round2(Math.max(0, input.freeCupValue));
  if (val <= 0) return null;
  const desc = `استبدال مكافأة ولاء (كوب مجاني) — ${input.customerName}`;
  return {
    date: input.date,
    type: "adjustment",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: "5205", dr: val, cr: 0, memo: desc },
      { acc: "4101", dr: 0, cr: val, memo: desc },
    ],
  };
}

// =============================================================================
// 3. Hotels & Furnished Apartments: Room Rack, Folio, Night Audit & Housekeeping
// =============================================================================
export type RoomStatus = "available" | "reserved" | "occupied" | "cleaning" | "maintenance";
export type RoomType = "single" | "double" | "suite" | "apartment_2br";
export type HotelStayType = "nightly" | "weekly" | "monthly";

export const ROOM_TYPE_LABELS: Record<RoomType, string> = {
  single: "مفردة",
  double: "مزدوجة",
  suite: "جناح",
  apartment_2br: "شقة غرفتين",
};

export const STAY_TYPE_LABELS: Record<HotelStayType, string> = {
  nightly: "ليلي",
  weekly: "أسبوعي",
  monthly: "شهري",
};

export interface HotelFolioExtraItem {
  id?: string;
  label: string;
  amount: number;
  date?: string;
  source?: "manual" | "pos" | "restaurant";
}

export interface HotelRoomRecord {
  id: string;
  roomNo: string;
  floor?: string;
  roomType: RoomType;
  dailyRate: number;
  status: RoomStatus;
  guestName?: string;
  guestIdNo?: string;
  guestPhone?: string;
  guestNationality?: string;
  companions?: number;
  stayType?: HotelStayType;
  checkIn?: string;
  checkOut?: string;
  expectedCheckOut?: string;
  deposit?: number;
  depositEntryNo?: string;
  folioExtras?: HotelFolioExtraItem[];
  lastAuditDate?: string;
  housekeepingNote?: string;
}

export interface HousekeepingTaskRecord {
  id: string;
  roomId: string;
  roomNo: string;
  taskType: "cleaning" | "maintenance" | "inspection";
  assignee: string;
  priority: "normal" | "urgent";
  note: string;
  status: "open" | "in_progress" | "done";
  createdAt: string;
}

export function computeStayNights(checkIn?: string, checkOut?: string): number {
  if (!checkIn || !checkOut) return 1;
  const start = Date.parse(`${checkIn}T00:00:00Z`);
  const end = Date.parse(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 1;
  const diffDays = Math.round((end - start) / 86400000);
  return Math.max(1, diffDays);
}

export function computeHotelFolioSummary(
  room: Pick<HotelRoomRecord, "dailyRate" | "deposit" | "folioExtras">,
  nights: number,
  taxRate = 0,
): {
  roomCharge: number;
  extrasTotal: number;
  subtotal: number;
  taxAmount: number;
  grossTotal: number;
  deposit: number;
  netBalanceDue: number;
} {
  const n = Math.max(1, Math.floor(nights));
  const roomCharge = round2(Math.max(0, room.dailyRate) * n);
  const extrasTotal = round2((room.folioExtras ?? []).reduce((s, e) => s + Math.max(0, e.amount), 0));
  const subtotal = round2(roomCharge + extrasTotal);
  const rate = Math.max(0, taxRate);
  const taxAmount = rate > 0 ? round2((subtotal * rate) / 100) : 0;
  const grossTotal = round2(subtotal + taxAmount);
  const deposit = round2(Math.max(0, room.deposit ?? 0));
  return {
    roomCharge,
    extrasTotal,
    subtotal,
    taxAmount,
    grossTotal,
    deposit,
    netBalanceDue: round2(grossTotal - deposit),
  };
}

export function computeOccupancyRate(rooms: Pick<HotelRoomRecord, "status">[]): {
  total: number;
  occupied: number;
  available: number;
  cleaning: number;
  maintenance: number;
  occupancyPct: number;
} {
  const total = rooms.length;
  const occupied = rooms.filter((r) => r.status === "occupied").length;
  const available = rooms.filter((r) => r.status === "available").length;
  const cleaning = rooms.filter((r) => r.status === "cleaning").length;
  const maintenance = rooms.filter((r) => r.status === "maintenance").length;
  const occupancyPct = total > 0 ? round2((occupied / total) * 100) : 0;
  return { total, occupied, available, cleaning, maintenance, occupancyPct };
}

export function buildHotelDepositEntryInput(input: {
  date: string;
  roomNo: string;
  guestName: string;
  amount: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.amount));
  if (amt <= 0) return null;
  const drAcc = resolveSettlementAccount(input.paymentMethod === "credit" ? "cash" : (input.paymentMethod ?? "cash"), input.cashAcc, input.bankAcc);
  const desc = `تأمين مسترد غرفة ${input.roomNo} — النزيل: ${input.guestName || "نزيل"}`;
  return {
    date: input.date,
    type: "receipt",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: drAcc, dr: amt, cr: 0, memo: desc },
      { acc: "2102", dr: 0, cr: amt, memo: desc },
    ],
  };
}

export function buildHotelFolioEntryInput(input: {
  date: string;
  roomNo: string;
  guestName: string;
  grossTotal: number;
  deposit?: number;
  taxAmount?: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  partyId?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const gross = round2(Math.max(0, input.grossTotal));
  if (gross <= 0) return null;
  const deposit = round2(Math.max(0, input.deposit ?? 0));
  const tax = round2(Math.min(gross, Math.max(0, input.taxAmount ?? 0)));
  const revenue = round2(gross - tax);
  const settlementAcc = resolveSettlementAccount(input.paymentMethod ?? "cash", input.cashAcc, input.bankAcc);
  const refundAcc = resolveSettlementAccount(input.paymentMethod === "credit" ? "cash" : (input.paymentMethod ?? "cash"), input.cashAcc, input.bankAcc);
  const desc = `تصفية إقامة غرفة ${input.roomNo} — النزيل: ${input.guestName || "نزيل"}`;

  const lines: EntryInput["lines"] = [];
  if (deposit > 0) {
    lines.push({ acc: "2102", dr: deposit, cr: 0, memo: `مقاصة تأمين غرفة ${input.roomNo}` });
  }
  const balance = round2(gross - deposit);
  if (balance > 0) {
    lines.push({
      acc: settlementAcc,
      dr: balance,
      cr: 0,
      memo: desc,
      party: input.paymentMethod === "credit" ? input.partyId : undefined,
    });
  } else if (balance < 0) {
    lines.push({
      acc: refundAcc,
      dr: 0,
      cr: Math.abs(balance),
      memo: `استرداد فائض تأمين غرفة ${input.roomNo}`,
    });
  }
  lines.push({ acc: "4101", dr: 0, cr: revenue, memo: desc });
  if (tax > 0) {
    lines.push({ acc: "2103", dr: 0, cr: tax, memo: `ضريبة إقامة وسياحة — غرفة ${input.roomNo}` });
  }

  return {
    date: input.date,
    type: "sales",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines,
  };
}

export function buildNightAuditEntryInput(input: {
  date: string;
  rooms: HotelRoomRecord[];
  baseCurrency: CurCode;
}): { entry: EntryInput | null; auditedRoomIds: string[]; totalAccrued: number } {
  const eligible = input.rooms.filter(
    (r) => r.status === "occupied" && r.dailyRate > 0 && r.lastAuditDate !== input.date,
  );
  if (eligible.length === 0) return { entry: null, auditedRoomIds: [], totalAccrued: 0 };
  const totalAccrued = round2(eligible.reduce((s, r) => s + Math.max(0, r.dailyRate), 0));
  const desc = `التدقيق الليلي (${input.date}) — استحقاق إيجار ${eligible.length} غرفة`;
  return {
    auditedRoomIds: eligible.map((r) => r.id),
    totalAccrued,
    entry: {
      date: input.date,
      type: "manual",
      cur: input.baseCurrency,
      rate: 1,
      auto: true,
      desc,
      lines: [
        { acc: "1121", dr: totalAccrued, cr: 0, memo: desc },
        { acc: "4101", dr: 0, cr: totalAccrued, memo: desc },
      ],
    },
  };
}

export function transferHotelGuest(
  rooms: HotelRoomRecord[],
  fromRoomId: string,
  toRoomId: string,
): HotelRoomRecord[] {
  if (fromRoomId === toRoomId) return rooms;
  const from = rooms.find((r) => r.id === fromRoomId);
  const to = rooms.find((r) => r.id === toRoomId);
  if (!from || !to || from.status !== "occupied") return rooms;
  return rooms.map((r) => {
    if (r.id === toRoomId) {
      return {
        ...r,
        status: "occupied",
        guestName: from.guestName,
        guestIdNo: from.guestIdNo,
        guestPhone: from.guestPhone,
        guestNationality: from.guestNationality,
        companions: from.companions,
        stayType: from.stayType,
        checkIn: from.checkIn,
        expectedCheckOut: from.expectedCheckOut,
        deposit: from.deposit,
        depositEntryNo: from.depositEntryNo,
        folioExtras: [...(r.folioExtras ?? []), ...(from.folioExtras ?? [])],
        lastAuditDate: from.lastAuditDate,
      };
    }
    if (r.id === fromRoomId) {
      return {
        ...r,
        status: "cleaning",
        guestName: undefined,
        guestIdNo: undefined,
        guestPhone: undefined,
        guestNationality: undefined,
        companions: 0,
        stayType: undefined,
        checkIn: undefined,
        expectedCheckOut: undefined,
        deposit: 0,
        depositEntryNo: undefined,
        folioExtras: [],
        lastAuditDate: undefined,
      };
    }
    return r;
  });
}

// =============================================================================
// 4. Wedding & Event Halls: Multi-Hall, BEO, Installments, Expenses & Calendar
// =============================================================================
export type EventSlot = "afternoon" | "evening" | "full_day";

export const EVENT_SLOT_LABELS: Record<EventSlot, string> = {
  afternoon: "مقيل / غداء",
  evening: "سهرة / عشاء",
  full_day: "يوم كامل",
};

export interface HallRecord {
  id: string;
  name: string;
  capacity: number;
  defaultBasePrice: number;
  location?: string;
}

export interface EventPaymentRecord {
  id: string;
  date: string;
  amount: number;
  method: SettlementMethod;
  note?: string;
  entryNo?: string;
}

export interface EventExpenseRecord {
  id: string;
  date: string;
  category: string;
  amount: number;
  method: SettlementMethod;
  note?: string;
  entryNo?: string;
}

export interface EventBookingRecord {
  id: string;
  contractNo?: string;
  hallId?: string;
  hallName?: string;
  eventDate: string; // start date YYYY-MM-DD
  endDate?: string; // optional multi-day end date YYYY-MM-DD
  slot: EventSlot;
  clientName: string;
  phone: string;
  guestCount?: number;
  layoutStyle?: string;
  supervisor?: string;
  basePrice: number;
  addonsPrice: number;
  addonsDesc: string;
  beoNotes?: string;
  taxRate?: number;
  paidAmount: number;
  eventExpenses: number;
  payments?: EventPaymentRecord[];
  expenses?: EventExpenseRecord[];
  settledAt?: string;
  refundAmount?: number;
  status: "booked" | "completed" | "cancelled";
}

function normalizeDateRange(start: string, end?: string): [string, string] {
  const s = start || "";
  const e = end && end >= s ? end : s;
  return [s, e];
}

/** Prevents double booking across halls, multi-day ranges, and overlapping slots. */
export function hasEventBookingConflict(
  existing: EventBookingRecord[],
  date: string,
  slot: EventSlot,
  excludeId?: string,
  hallId?: string,
  endDate?: string,
): EventBookingRecord | null {
  const [newStart, newEnd] = normalizeDateRange(date, endDate);
  const target = existing.find((b) => {
    if (b.id === excludeId) return false;
    if (b.status === "cancelled") return false;
    if (hallId && b.hallId && b.hallId !== hallId) return false;
    const [bStart, bEnd] = normalizeDateRange(b.eventDate, b.endDate);
    const datesOverlap = newStart <= bEnd && bStart <= newEnd;
    if (!datesOverlap) return false;
    if (slot === "full_day" || b.slot === "full_day") return true;
    return b.slot === slot;
  });
  return target ?? null;
}

export function computeEventContractSummary(
  b: Pick<EventBookingRecord, "basePrice" | "addonsPrice" | "paidAmount" | "eventExpenses" | "taxRate" | "payments" | "expenses">,
): {
  subtotal: number;
  taxAmount: number;
  contractTotal: number;
  paidAmount: number;
  remaining: number;
  totalExpenses: number;
  netProfit: number;
} {
  const subtotal = round2(Math.max(0, b.basePrice) + Math.max(0, b.addonsPrice));
  const rate = Math.max(0, b.taxRate ?? 0);
  const taxAmount = rate > 0 ? round2((subtotal * rate) / 100) : 0;
  const contractTotal = round2(subtotal + taxAmount);
  const paidFromLog = Array.isArray(b.payments) && b.payments.length > 0
    ? round2(b.payments.reduce((s, p) => s + Math.max(0, p.amount), 0))
    : round2(Math.max(0, b.paidAmount));
  const totalExpenses = Array.isArray(b.expenses) && b.expenses.length > 0
    ? round2(b.expenses.reduce((s, e) => s + Math.max(0, e.amount), 0))
    : round2(Math.max(0, b.eventExpenses));
  const remaining = round2(Math.max(0, contractTotal - paidFromLog));
  const netProfit = round2(subtotal - totalExpenses);
  return { subtotal, taxAmount, contractTotal, paidAmount: paidFromLog, remaining, totalExpenses, netProfit };
}

export function buildEventDepositEntryInput(input: {
  date: string;
  clientName: string;
  hallName?: string;
  amount: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  label?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.amount));
  if (amt <= 0) return null;
  const drAcc = resolveSettlementAccount(input.paymentMethod === "credit" ? "cash" : (input.paymentMethod ?? "cash"), input.cashAcc, input.bankAcc);
  const desc = `${input.label || "عربون / دفعة حجز قاعة"}${input.hallName ? ` (${input.hallName})` : ""} — ${input.clientName}`;
  return {
    date: input.date,
    type: "receipt",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: drAcc, dr: amt, cr: 0, memo: desc },
      { acc: "2102", dr: 0, cr: amt, memo: desc },
    ],
  };
}

export function buildEventExpenseEntryInput(input: {
  date: string;
  clientName: string;
  category: string;
  amount: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.amount));
  if (amt <= 0) return null;
  const crAcc = resolveSettlementAccount(input.paymentMethod === "credit" ? "cash" : (input.paymentMethod ?? "cash"), input.cashAcc, input.bankAcc);
  const desc = `مصروف حفل (${input.category}) — ${input.clientName}`;
  return {
    date: input.date,
    type: "payment",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: "5208", dr: amt, cr: 0, memo: desc },
      { acc: crAcc, dr: 0, cr: amt, memo: desc },
    ],
  };
}

export function buildEventSettlementEntryInput(input: {
  date: string;
  clientName: string;
  hallName?: string;
  subtotal: number;
  taxAmount?: number;
  paidDeposits: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  partyId?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const sub = round2(Math.max(0, input.subtotal));
  const tax = round2(Math.max(0, input.taxAmount ?? 0));
  const gross = round2(sub + tax);
  if (gross <= 0) return null;
  const dep = round2(Math.max(0, input.paidDeposits));
  const remaining = round2(gross - dep);
  const settlementAcc = resolveSettlementAccount(input.paymentMethod ?? "cash", input.cashAcc, input.bankAcc);
  const refundAcc = resolveSettlementAccount(input.paymentMethod === "credit" ? "cash" : (input.paymentMethod ?? "cash"), input.cashAcc, input.bankAcc);
  const desc = `تصفية عقد حجز قاعة${input.hallName ? ` (${input.hallName})` : ""} — ${input.clientName}`;
  const lines: EntryInput["lines"] = [];
  if (dep > 0) {
    lines.push({ acc: "2102", dr: dep, cr: 0, memo: `تسوية دفعات وعربون مقدم — ${input.clientName}` });
  }
  if (remaining > 0) {
    lines.push({
      acc: settlementAcc,
      dr: remaining,
      cr: 0,
      memo: desc,
      party: input.paymentMethod === "credit" ? input.partyId : undefined,
    });
  } else if (remaining < 0) {
    lines.push({
      acc: refundAcc,
      dr: 0,
      cr: Math.abs(remaining),
      memo: `استرداد فائض عربون — ${input.clientName}`,
    });
  }
  lines.push({ acc: "4101", dr: 0, cr: sub, memo: desc });
  if (tax > 0) {
    lines.push({ acc: "2103", dr: 0, cr: tax, memo: `ضريبة عقد القاعة — ${input.clientName}` });
  }
  return {
    date: input.date,
    type: "sales",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines,
  };
}

export function buildEventCancellationRefundEntryInput(input: {
  date: string;
  clientName: string;
  refundAmount: number;
  paymentMethod?: SettlementMethod;
  cashAcc?: string;
  bankAcc?: string;
  baseCurrency: CurCode;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.refundAmount));
  if (amt <= 0) return null;
  const crAcc = resolveSettlementAccount(input.paymentMethod === "credit" ? "cash" : (input.paymentMethod ?? "cash"), input.cashAcc, input.bankAcc);
  const desc = `استرداد عربون إلغاء حجز قاعة — ${input.clientName}`;
  return {
    date: input.date,
    type: "payment",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: "2102", dr: amt, cr: 0, memo: desc },
      { acc: crAcc, dr: 0, cr: amt, memo: desc },
    ],
  };
}

export function buildMonthCalendarDays(year: number, monthIndex0: number): {
  dateStr: string;
  day: number;
  weekday: number;
}[] {
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const out: { dateStr: string; day: number; weekday: number }[] = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dt = new Date(year, monthIndex0, d);
    const dateStr = `${year}-${String(monthIndex0 + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    out.push({ dateStr, day: d, weekday: dt.getDay() });
  }
  return out;
}

// =============================================================================
// Clean Starter Templates (EXPLICIT user click only — NEVER auto-injected!)
// =============================================================================
export function buildStarterTables(): DiningTableRecord[] {
  return [
    { id: "T1", label: "طاولة 1", seats: 4, section: "الصالة", status: "available", currentTotal: 0 },
    { id: "T2", label: "طاولة 2", seats: 4, section: "الصالة", status: "available", currentTotal: 0 },
    { id: "T3", label: "طاولة 3", seats: 6, section: "الصالة", status: "available", currentTotal: 0 },
    { id: "T4", label: "عوائل 1", seats: 8, section: "العوائل", status: "available", currentTotal: 0 },
  ];
}

export function buildStarterRooms(baseCurrency: CurCode): HotelRoomRecord[] {
  const scale = baseCurrency === "USD" ? 1 : baseCurrency === "SAR" ? 4 : 500;
  return [
    { id: "R101", roomNo: "101", floor: "1", roomType: "single", dailyRate: 30 * scale, status: "available" },
    { id: "R102", roomNo: "102", floor: "1", roomType: "double", dailyRate: 45 * scale, status: "available" },
    { id: "R201", roomNo: "201", floor: "2", roomType: "suite", dailyRate: 80 * scale, status: "available" },
    { id: "R202", roomNo: "202", floor: "2", roomType: "apartment_2br", dailyRate: 110 * scale, status: "available" },
  ];
}

export function buildStarterHalls(baseCurrency: CurCode): HallRecord[] {
  const scale = baseCurrency === "USD" ? 1 : baseCurrency === "SAR" ? 4 : 500;
  return [
    { id: "H1", name: "القاعة الرئيسية", capacity: 350, defaultBasePrice: 800 * scale, location: "الدور الأرضي" },
    { id: "H2", name: "صالة VIP", capacity: 120, defaultBasePrice: 400 * scale, location: "الدور الأول" },
  ];
}

export function buildStarterCafeCatalog(baseCurrency: CurCode): {
  sizes: CafeSizeOption[];
  milks: CafeMilkOption[];
  sugars: string[];
  extras: CafeModifierExtra[];
} {
  const unit = baseCurrency === "USD" ? 1 : baseCurrency === "SAR" ? 3 : 200;
  return {
    sizes: [
      { id: "small", label: "صغير", delta: 0 },
      { id: "medium", label: "وسط", delta: unit },
      { id: "large", label: "كبير", delta: unit * 2 },
    ],
    milks: [
      { id: "whole", label: "كامل الدسم", surcharge: 0 },
      { id: "oat", label: "شوفان", surcharge: unit },
      { id: "almond", label: "لوز", surcharge: unit },
    ],
    sugars: ["بدون سكر", "سكر خفيف", "سكر وسط", "سكر زيادة"],
    extras: [
      { id: "ex-shot", label: "شوت إسبريسو إضافي", price: unit },
      { id: "ex-syrup", label: "نكهة كراميل / فانيلا", price: unit },
      { id: "ex-cream", label: "كريمة / فوم", price: round2(unit * 0.75) },
    ],
  };
}

// =============================================================================
// Per-Company Local Storage for Hospitality Operational Logs (CLEAN EMPTY DEFAULTS)
// =============================================================================
export interface HospitalityOpsState {
  tables: DiningTableRecord[];
  tableReservations: TableReservationRecord[];
  kdsTickets: KdsTicketRecord[];
  cafeSizes: CafeSizeOption[];
  cafeMilks: CafeMilkOption[];
  cafeSugars: string[];
  cafeExtras: CafeModifierExtra[];
  cafeCombos: CafeComboRecord[];
  baristaQueue: BaristaOrderRecord[];
  loyaltyCards: LoyaltyCardRecord[];
  wasteLogs: HospitalityWasteLogRecord[];
  rooms: HotelRoomRecord[];
  housekeepingTasks: HousekeepingTaskRecord[];
  halls: HallRecord[];
  eventBookings: EventBookingRecord[];
}

export const DEFAULT_HOSPITALITY_STATE: HospitalityOpsState = {
  tables: [],
  tableReservations: [],
  kdsTickets: [],
  cafeSizes: [
    { id: "small", label: "صغير", delta: 0 },
    { id: "medium", label: "وسط", delta: 0 },
    { id: "large", label: "كبير", delta: 0 },
  ],
  cafeMilks: [{ id: "whole", label: "عادي", surcharge: 0 }],
  cafeSugars: ["بدون سكر", "سكر خفيف", "سكر وسط", "سكر زيادة"],
  cafeExtras: [],
  cafeCombos: [],
  baristaQueue: [],
  loyaltyCards: [],
  wasteLogs: [],
  rooms: [],
  housekeepingTasks: [],
  halls: [],
  eventBookings: [],
};

function hospKey(companyId: string): string {
  return `mizan-hospitality-ops:${companyId || "primary"}`;
}

export function loadHospitalityState(companyId: string): HospitalityOpsState {
  if (typeof window === "undefined") return DEFAULT_HOSPITALITY_STATE;
  try {
    const raw = window.localStorage.getItem(hospKey(companyId));
    if (!raw) return DEFAULT_HOSPITALITY_STATE;
    const p = JSON.parse(raw) as Partial<HospitalityOpsState>;
    return {
      tables: Array.isArray(p.tables) ? p.tables : [],
      tableReservations: Array.isArray(p.tableReservations) ? p.tableReservations : [],
      kdsTickets: Array.isArray(p.kdsTickets) ? p.kdsTickets : [],
      cafeSizes: Array.isArray(p.cafeSizes) && p.cafeSizes.length > 0 ? p.cafeSizes : DEFAULT_HOSPITALITY_STATE.cafeSizes,
      cafeMilks: Array.isArray(p.cafeMilks) && p.cafeMilks.length > 0 ? p.cafeMilks : DEFAULT_HOSPITALITY_STATE.cafeMilks,
      cafeSugars: Array.isArray(p.cafeSugars) && p.cafeSugars.length > 0 ? p.cafeSugars : DEFAULT_HOSPITALITY_STATE.cafeSugars,
      cafeExtras: Array.isArray(p.cafeExtras) ? p.cafeExtras : [],
      cafeCombos: Array.isArray(p.cafeCombos) ? p.cafeCombos : [],
      baristaQueue: Array.isArray(p.baristaQueue) ? p.baristaQueue : [],
      loyaltyCards: Array.isArray(p.loyaltyCards) ? p.loyaltyCards : [],
      wasteLogs: Array.isArray(p.wasteLogs) ? p.wasteLogs : [],
      rooms: Array.isArray(p.rooms) ? p.rooms : [],
      housekeepingTasks: Array.isArray(p.housekeepingTasks) ? p.housekeepingTasks : [],
      halls: Array.isArray(p.halls) ? p.halls : [],
      eventBookings: Array.isArray(p.eventBookings) ? p.eventBookings : [],
    };
  } catch {
    return DEFAULT_HOSPITALITY_STATE;
  }
}

export function saveHospitalityState(companyId: string, state: HospitalityOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(hospKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist hospitality-ops state:", err);
    return false;
  }
}
