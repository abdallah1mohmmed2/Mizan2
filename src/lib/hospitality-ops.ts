import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Restaurants: Tables, Merge/Transfer/Split, Delivery & KDS Stations
// =============================================================================
export type OrderChannel = "dine_in" | "takeaway" | "delivery";
export type TableStatus = "available" | "occupied" | "awaiting_bill";
export type KdsStation = "kitchen" | "grill" | "bar";
export type KdsOrderStatus = "new" | "preparing" | "ready" | "served";

export const KDS_STATION_LABELS: Record<KdsStation, string> = {
  kitchen: "المطبخ الرئيسي",
  grill: "قسم الشواية",
  bar: "البار والمشروبات",
};

export interface DiningTableRecord {
  id: string;
  label: string; // e.g. طاولة 1
  seats: number;
  status: TableStatus;
  currentTotal: number;
  mergedWith?: string;
  orderNote?: string;
}

export interface KdsTicketRecord {
  id: string;
  channel: OrderChannel;
  tableOrCustomer: string;
  station: KdsStation;
  itemsSummary: string;
  modifiers: string; // بدون بصل، سبايسي...
  totalAmount: number;
  deliveryFee: number;
  driverName?: string;
  address?: string;
  status: KdsOrderStatus;
  createdAtTime: string;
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
      };
    }
    if (t.id === fromId) {
      return { ...t, status: "available", currentTotal: 0, orderNote: "", mergedWith: undefined };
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
      };
    }
    if (t.id === fromId) {
      return { ...t, status: "available", currentTotal: 0, orderNote: "", mergedWith: undefined };
    }
    return t;
  });
}

// =============================================================================
// 2. Cafes & Juice Bars: Sizes/Modifiers, Combos & Stamp Loyalty Card
// =============================================================================
export type DrinkSize = "small" | "medium" | "large";

export const DRINK_SIZE_DELTA: Record<DrinkSize, { label: string; delta: number }> = {
  small: { label: "صغير", delta: 0 },
  medium: { label: "وسط", delta: 200 },
  large: { label: "كبير", delta: 400 },
};

export interface CafeModifierExtra {
  label: string;
  price: number;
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

export interface LoyaltyCardRecord {
  id: string;
  customerName: string;
  phone: string;
  stamps: number;
  goal: number; // e.g. 5 cups -> 6th free
  redeemedCount: number;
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

// =============================================================================
// 3. Hotels & Furnished Apartments: Room Rack, Folio & Occupancy
// =============================================================================
export type RoomStatus = "available" | "reserved" | "occupied" | "cleaning" | "maintenance";
export type RoomType = "single" | "double" | "suite" | "apartment_2br";

export const ROOM_TYPE_LABELS: Record<RoomType, string> = {
  single: "مفردة",
  double: "مزدوجة",
  suite: "جناح",
  apartment_2br: "شقة غرفتين",
};

export interface HotelRoomRecord {
  id: string;
  roomNo: string;
  roomType: RoomType;
  dailyRate: number;
  status: RoomStatus;
  guestName?: string;
  guestIdNo?: string;
  companions?: number;
  checkIn?: string;
  checkOut?: string;
  deposit?: number;
  folioExtras?: { label: string; amount: number }[];
}

export function computeHotelFolioSummary(room: Pick<HotelRoomRecord, "dailyRate" | "deposit" | "folioExtras">, nights: number): {
  roomCharge: number;
  extrasTotal: number;
  grossTotal: number;
  deposit: number;
  netBalanceDue: number; // positive => guest pays, negative => refund to guest
} {
  const n = Math.max(1, Math.floor(nights));
  const roomCharge = round2(Math.max(0, room.dailyRate) * n);
  const extrasTotal = round2((room.folioExtras ?? []).reduce((s, e) => s + Math.max(0, e.amount), 0));
  const grossTotal = round2(roomCharge + extrasTotal);
  const deposit = round2(Math.max(0, room.deposit ?? 0));
  return {
    roomCharge,
    extrasTotal,
    grossTotal,
    deposit,
    netBalanceDue: round2(grossTotal - deposit),
  };
}

export function computeOccupancyRate(rooms: Pick<HotelRoomRecord, "status">[]): {
  total: number;
  occupied: number;
  available: number;
  occupancyPct: number;
} {
  const total = rooms.length;
  const occupied = rooms.filter((r) => r.status === "occupied").length;
  const available = rooms.filter((r) => r.status === "available").length;
  const occupancyPct = total > 0 ? round2((occupied / total) * 100) : 0;
  return { total, occupied, available, occupancyPct };
}

export function buildHotelFolioEntryInput(input: {
  date: string;
  roomNo: string;
  guestName: string;
  grossTotal: number;
  baseCurrency: CurCode;
}): EntryInput | null {
  const total = round2(Math.max(0, input.grossTotal));
  if (total <= 0) return null;
  const desc = `تصفية إقامة غرفة ${input.roomNo} — النزيل: ${input.guestName || "نزيل"}`;
  return {
    date: input.date,
    type: "sales",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: "1101", dr: total, cr: 0, memo: desc },
      { acc: "4101", dr: 0, cr: total, memo: desc },
    ],
  };
}

// =============================================================================
// 4. Wedding & Event Halls: Slot Conflict Guard, Contracts & Event Profit
// =============================================================================
export type EventSlot = "afternoon" | "evening" | "full_day";

export const EVENT_SLOT_LABELS: Record<EventSlot, string> = {
  afternoon: "مقيل / غداء",
  evening: "سهرة / عشاء",
  full_day: "يوم كامل",
};

export interface EventBookingRecord {
  id: string;
  eventDate: string; // YYYY-MM-DD
  slot: EventSlot;
  clientName: string;
  phone: string;
  basePrice: number;
  addonsPrice: number;
  addonsDesc: string; // كوشة، صوتيات، إضاءة، ضيافة...
  paidAmount: number; // عربون + دفعات
  eventExpenses: number; // ديزل، عمال، تنظيف...
  status: "booked" | "completed" | "cancelled";
}

/** Prevents double booking on the same date & overlapping slot. */
export function hasEventBookingConflict(
  existing: EventBookingRecord[],
  date: string,
  slot: EventSlot,
  excludeId?: string,
): EventBookingRecord | null {
  const target = existing.find((b) => {
    if (b.id === excludeId) return false;
    if (b.status === "cancelled") return false;
    if (b.eventDate !== date) return false;
    if (slot === "full_day" || b.slot === "full_day") return true;
    return b.slot === slot;
  });
  return target ?? null;
}

export function computeEventContractSummary(b: Pick<EventBookingRecord, "basePrice" | "addonsPrice" | "paidAmount" | "eventExpenses">): {
  contractTotal: number;
  paidAmount: number;
  remaining: number;
  netProfit: number;
} {
  const contractTotal = round2(Math.max(0, b.basePrice) + Math.max(0, b.addonsPrice));
  const paidAmount = round2(Math.max(0, b.paidAmount));
  const remaining = round2(Math.max(0, contractTotal - paidAmount));
  const netProfit = round2(contractTotal - Math.max(0, b.eventExpenses));
  return { contractTotal, paidAmount, remaining, netProfit };
}

// =============================================================================
// Per-Company Local Storage for Hospitality Operational Logs
// =============================================================================
export interface HospitalityOpsState {
  tables: DiningTableRecord[];
  kdsTickets: KdsTicketRecord[];
  loyaltyCards: LoyaltyCardRecord[];
  rooms: HotelRoomRecord[];
  eventBookings: EventBookingRecord[];
}

export const DEFAULT_HOSPITALITY_STATE: HospitalityOpsState = {
  tables: [
    { id: "T1", label: "طاولة 1", seats: 4, status: "available", currentTotal: 0 },
    { id: "T2", label: "طاولة 2", seats: 4, status: "available", currentTotal: 0 },
    { id: "T3", label: "طاولة 3", seats: 6, status: "available", currentTotal: 0 },
    { id: "T4", label: "طاولة 4", seats: 2, status: "available", currentTotal: 0 },
    { id: "T5", label: "عوائل 1", seats: 8, status: "available", currentTotal: 0 },
    { id: "T6", label: "عوائل 2", seats: 8, status: "available", currentTotal: 0 },
  ],
  kdsTickets: [],
  loyaltyCards: [],
  rooms: [
    { id: "R101", roomNo: "101", roomType: "single", dailyRate: 15000, status: "available" },
    { id: "R102", roomNo: "102", roomType: "double", dailyRate: 25000, status: "available" },
    { id: "R201", roomNo: "201", roomType: "suite", dailyRate: 45000, status: "available" },
    { id: "R202", roomNo: "202", roomType: "apartment_2br", dailyRate: 60000, status: "available" },
  ],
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
      tables: Array.isArray(p.tables) && p.tables.length > 0 ? p.tables : DEFAULT_HOSPITALITY_STATE.tables,
      kdsTickets: Array.isArray(p.kdsTickets) ? p.kdsTickets : [],
      loyaltyCards: Array.isArray(p.loyaltyCards) ? p.loyaltyCards : [],
      rooms: Array.isArray(p.rooms) && p.rooms.length > 0 ? p.rooms : DEFAULT_HOSPITALITY_STATE.rooms,
      eventBookings: Array.isArray(p.eventBookings) ? p.eventBookings : [],
    };
  } catch {
    return DEFAULT_HOSPITALITY_STATE;
  }
}

export function saveHospitalityState(companyId: string, state: HospitalityOpsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(hospKey(companyId), JSON.stringify(state));
  } catch {
    // Ignore storage quota.
  }
}
