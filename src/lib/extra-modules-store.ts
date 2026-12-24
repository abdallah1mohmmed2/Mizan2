import type { CurCode } from "./format";

export interface QuoteLine {
  itemCode?: string;
  name: string;
  unit: string;
  qty: number;
  price: number;
  discount?: number;
  unitFactor?: number;
}

export type QuoteStatus = "open" | "accepted" | "rejected" | "expired" | "converted";

export interface QuoteDoc {
  id: string;
  no: string;
  kind: "quote" | "order";
  direction: "sale" | "purchase";
  date: string;
  validUntil?: string;
  partyId?: string;
  partyName: string;
  cur: CurCode;
  rate: number;
  mode: "items" | "free";
  warehouseId?: string;
  note: string;
  lines: QuoteLine[];
  invoiceDiscount?: number;
  taxRate?: number;
  taxAmount?: number;
  total: number;
  status: QuoteStatus;
  convertedEntryNo?: string;
}

export interface MeteringAccount {
  id: string;
  name: string;
  note: string;
  formula: "lxw" | "axh" | "custom";
  dim1Label: string;
  dim2Label: string;
}

export interface MeteringLine {
  id: string;
  dim1: number;
  dim2: number;
  qty: number;
  pricePerMeter: number;
  note: string;
  unitArea: number;
  totalMeters: number;
  lineTotal: number;
}

export interface MeteringInvoice {
  id: string;
  no: string;
  date: string;
  accountId: string;
  customerName: string;
  partyId?: string;
  jobName: string;
  cur: CurCode;
  unit: "m" | "cm";
  roundUnderMeterToOne: boolean;
  lines: MeteringLine[];
  totalMeters: number;
  totalQty: number;
  subtotal?: number;
  discount?: number;
  taxRate?: number;
  taxAmount?: number;
  totalAmount: number;
  note?: string;
  postedEntryNo?: string;
}

export interface StocktakeCountRow {
  itemCode: string;
  itemName: string;
  unit: string;
  bookQty: number;
  countedQty: number;
  expiryDate?: string;
  cost: number;
}

export interface StocktakeSession {
  id: string;
  name: string;
  warehouseId: string;
  date: string;
  mode: "summary" | "expiry";
  blind: boolean;
  note: string;
  status: "open" | "posted";
  rows: StocktakeCountRow[];
  adjustmentEntryNo?: string;
  adjustmentOutEntryNo?: string;
  postedAt?: string;
}

export interface TrashRecord {
  id: string;
  kind: "quote" | "metering" | "stocktake" | "note" | "party";
  title: string;
  partyName: string;
  amount?: number;
  cur?: CurCode;
  deletedAt: string;
  payload: unknown;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota warnings.
  }
}

export const DEFAULT_METERING_ACCOUNTS: MeteringAccount[] = [
  { id: "MA-1", name: "نجارة وأبواب خشبية", note: "حساب المساحة طول × عرض", formula: "lxw", dim1Label: "الطول", dim2Label: "العرض" },
  { id: "MA-2", name: "دهانات ولياسة وجدران", note: "حساب مساحة × ارتفاع", formula: "axh", dim1Label: "المساحة/العرض", dim2Label: "الارتفاع" },
];

export const loadQuotes = (companyId: string) =>
  readJson<QuoteDoc[]>(`mizan-quotes:${companyId}`, []);
export const saveQuotes = (companyId: string, rows: QuoteDoc[]) =>
  writeJson(`mizan-quotes:${companyId}`, rows);

export const loadMeteringAccounts = (companyId: string) =>
  readJson<MeteringAccount[]>(`mizan-metering-accounts:${companyId}`, DEFAULT_METERING_ACCOUNTS);
export const saveMeteringAccounts = (companyId: string, rows: MeteringAccount[]) =>
  writeJson(`mizan-metering-accounts:${companyId}`, rows);

export const loadMeteringInvoices = (companyId: string) =>
  readJson<MeteringInvoice[]>(`mizan-metering-invoices:${companyId}`, []);
export const saveMeteringInvoices = (companyId: string, rows: MeteringInvoice[]) =>
  writeJson(`mizan-metering-invoices:${companyId}`, rows);

export const loadStocktakes = (companyId: string) =>
  readJson<StocktakeSession[]>(`mizan-stocktakes:${companyId}`, []);
export const saveStocktakes = (companyId: string, rows: StocktakeSession[]) =>
  writeJson(`mizan-stocktakes:${companyId}`, rows);

export const loadTrash = (companyId: string) =>
  readJson<TrashRecord[]>(`mizan-trash:${companyId}`, []);
export const saveTrash = (companyId: string, rows: TrashRecord[]) =>
  writeJson(`mizan-trash:${companyId}`, rows);

export function pushToTrash(companyId: string, item: Omit<TrashRecord, "id" | "deletedAt">): void {
  const list = loadTrash(companyId);
  const next: TrashRecord = {
    ...item,
    id: `TR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    deletedAt: new Date().toISOString(),
  };
  saveTrash(companyId, [next, ...list].slice(0, 200));
}

export function computeMeteringLine(params: {
  dim1: number;
  dim2: number;
  qty: number;
  pricePerMeter: number;
  unit: "m" | "cm";
  roundUnderMeterToOne: boolean;
}): { unitArea: number; totalMeters: number; lineTotal: number } {
  const d1 = params.unit === "cm" ? params.dim1 / 100 : params.dim1;
  const d2 = params.unit === "cm" ? params.dim2 / 100 : params.dim2;
  const rawArea = Math.max(0, d1 * d2);
  const unitArea = params.roundUnderMeterToOne && rawArea > 0 && rawArea < 1 ? 1 : Number(rawArea.toFixed(4));
  const totalMeters = Number((unitArea * Math.max(0, params.qty)).toFixed(4));
  const lineTotal = Number((totalMeters * Math.max(0, params.pricePerMeter)).toFixed(2));
  return { unitArea, totalMeters, lineTotal };
}
