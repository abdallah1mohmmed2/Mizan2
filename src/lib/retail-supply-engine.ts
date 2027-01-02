import type { EntryInput } from "./accounting";
import type { Item, JEntry, Party, SourceDocumentLine, Warehouse } from "./demo-data";
import { round2, type CurCode } from "./format";
import { computeLoyaltyPoints, computePromoDiscount } from "./retail-food-ops";

// =============================================================================
// Retail Supply Cycle Engine (Pure, Additive, Legacy-Safe)
// =============================================================================

export const RETAIL_CYCLE_STORAGE_PREFIX = "mizan-retail-cycle:";
export const RETAIL_CYCLE_BACKUP_PREFIX = "mizan-retail-cycle-backup:";
export const RETAIL_CYCLE_CORRUPT_PREFIX = "mizan-retail-cycle-corrupt:";
export const RETAIL_CYCLE_SYNC_BASE_PREFIX = "mizan-retail-cycle-sync-base:";
const RETAIL_DEVICE_ID_KEY = "mizan-device-id";
export const MAX_APPLIED_OP_KEYS = 1000;

export interface RetailStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}

export function retailCycleStorageKey(scopeId: string): string {
  return `${RETAIL_CYCLE_STORAGE_PREFIX}${scopeId}`;
}

export function retailCycleBackupKey(scopeId: string): string {
  return `${RETAIL_CYCLE_BACKUP_PREFIX}${scopeId}`;
}

export function retailCycleCorruptPrefix(scopeId: string): string {
  return `${RETAIL_CYCLE_CORRUPT_PREFIX}${scopeId}:`;
}

export interface ItemBatch {
  id: string;
  itemCode: string;
  warehouseId: string;
  batchNo: string;
  expiryDate: string; // YYYY-MM-DD (empty string = non-perishable)
  mfgDate?: string;
  receivedDate: string;
  qtyReceived: number;
  qtyRemaining: number;
  unitCost: number;
  supplierId?: string;
  supplierName?: string;
  entryNo?: string;
  opKey?: string;
  updatedAt?: string;
}

export interface PromoRule {
  id: string;
  name: string;
  active: boolean;
  promoType: "percent" | "buy_x_get_y";
  scope: "all" | "category" | "item";
  targetCode?: string;
  percent?: number;
  buyX?: number;
  getY?: number;
  /**
   * "included_in_qty": cashier scans paid + free units together (legacy default; free units receive 100% discount).
   * "extra_bonus": cashier enters only paid units and bonus free units are added automatically to delivered stock & FEFO deductions.
   */
  bonusMode?: "included_in_qty" | "extra_bonus";
  startDate?: string;
  endDate?: string;
  updatedAt?: string;
}

export interface LoyaltyTransaction {
  id: string;
  date: string;
  type: "earn" | "redeem" | "adjust";
  points: number;
  amountValue: number;
  entryNo?: string;
  note?: string;
}

export interface CustomerLoyaltyAccount {
  partyId: string;
  partyName: string;
  pointsEarned: number;
  pointsRedeemed: number;
  pointsBalance: number;
  history: LoyaltyTransaction[];
}

export interface LoyaltyConfig {
  enabled: boolean;
  spendPerPoint: number;
  pointValue: number;
  minRedeemPoints: number;
}

export interface PurchaseReceiptLog {
  id: string;
  date: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  total: number;
  paidAmount: number;
  dueAmount: number;
  lineCount: number;
  entryNo?: string;
  opKey?: string;
}

export interface RetailCycleState {
  batches: ItemBatch[];
  promos: PromoRule[];
  loyaltyConfig: LoyaltyConfig;
  loyaltyAccounts: Record<string, CustomerLoyaltyAccount>;
  purchases: PurchaseReceiptLog[];
  /** Monotonic optimistic-concurrency revision for local multi-tab & cloud sync safety. */
  revision?: number;
  /** ISO timestamp of the latest committed mutation. */
  updatedAt?: string;
  /** Identifier of the device that wrote the latest mutation. */
  updatedByDevice?: string;
  /** Recently applied operational keys for idempotent crash-recovery (prevents double batch/loyalty updates). */
  appliedOpKeys?: string[];
  /** ISO timestamps for retained applied opKeys so eviction advances the watermark oldest-first. */
  appliedOpKeyTimestamps?: Record<string, string>;
  /**
   * Monotonic ISO timestamp watermark of the newest evicted opKey.
   * Any delayed op with missing timestamp or createdAt <= cutoff is blocked from automatic replay.
   */
  appliedOpKeyCutoffAt?: string;
  /**
   * Per-opKey batch quantity deltas retained inside the opKey window so even a
   * 2-way merge (when sync baseline is missing) sums independent concurrent sales accurately.
   */
  appliedOpDeltas?: Record<string, Array<{ batchId: string; delta: number }>>;
}

function maxIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb)) return tb >= ta ? b : a;
  return b >= a ? b : a;
}

function minIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb)) return tb <= ta ? b : a;
  return tb <= ta ? b : a;
}

function normalizeAppliedOpLedger(args: {
  keys?: string[];
  timestamps?: Record<string, string>;
  deltas?: Record<string, Array<{ batchId: string; delta: number }>>;
  cutoffAt?: string;
  limit?: number;
  fallbackNowIso?: string;
}): {
  appliedOpKeys?: string[];
  appliedOpKeyTimestamps?: Record<string, string>;
  appliedOpKeyCutoffAt?: string;
  appliedOpDeltas?: Record<string, Array<{ batchId: string; delta: number }>>;
} {
  const limit = args.limit ?? MAX_APPLIED_OP_KEYS;
  const cleanKeys = Array.from(
    new Set((args.keys ?? []).filter((k): k is string => typeof k === "string" && k.trim().length > 0).map((k) => k.trim())),
  );
  const tsIn = args.timestamps ?? {};
  const tsMap = new Map<string, string>();
  const deltaIn = args.deltas ?? {};
  const deltaMap = new Map<string, Array<{ batchId: string; delta: number }>>();
  for (const k of cleanKeys) {
    const t = tsIn[k];
    if (typeof t === "string" && t.trim() && Number.isFinite(Date.parse(t))) {
      tsMap.set(k, t);
    }
    const dList = deltaIn[k];
    if (Array.isArray(dList) && dList.length > 0) {
      const cleanD = dList.filter(
        (item): item is { batchId: string; delta: number } =>
          Boolean(item && typeof item.batchId === "string" && item.batchId.trim() && Number.isFinite(item.delta) && item.delta !== 0),
      );
      if (cleanD.length > 0) deltaMap.set(k, cleanD);
    }
  }
  let cutoff = typeof args.cutoffAt === "string" && Number.isFinite(Date.parse(args.cutoffAt)) ? args.cutoffAt : undefined;
  let retained = cleanKeys;
  if (cleanKeys.length > limit) {
    // Evict oldest keys first; keys without timestamps are treated as oldest relative to dated keys,
    // and trigger a conservative cutoff advance if evicted.
    const indexed = cleanKeys.map((k, idx) => {
      const t = tsMap.get(k);
      const ms = t ? Date.parse(t) : Number.NEGATIVE_INFINITY;
      return { k, idx, t, ms };
    });
    indexed.sort((a, b) => (a.ms !== b.ms ? a.ms - b.ms : a.idx - b.idx));
    const evictCount = indexed.length - limit;
    const evicted = indexed.slice(0, evictCount);
    const kept = indexed.slice(evictCount);
    let sawEvictedWithoutTs = false;
    for (const e of evicted) {
      if (e.t) cutoff = maxIso(cutoff, e.t);
      else sawEvictedWithoutTs = true;
    }
    if (sawEvictedWithoutTs && !cutoff) {
      // Conservative watermark when legacy timestamp-less keys are evicted.
      cutoff = args.fallbackNowIso ?? new Date().toISOString();
    } else if (sawEvictedWithoutTs && kept[0]?.t) {
      cutoff = maxIso(cutoff, kept[0].t);
    }
    retained = kept.map((x) => x.k);
  }
  const retainedTs: Record<string, string> = {};
  const retainedDeltas: Record<string, Array<{ batchId: string; delta: number }>> = {};
  for (const k of retained) {
    const t = tsMap.get(k);
    if (t) retainedTs[k] = t;
    const d = deltaMap.get(k);
    if (d) retainedDeltas[k] = d;
  }
  return {
    ...(retained.length > 0 ? { appliedOpKeys: retained } : {}),
    ...(Object.keys(retainedTs).length > 0 ? { appliedOpKeyTimestamps: retainedTs } : {}),
    ...(cutoff ? { appliedOpKeyCutoffAt: cutoff } : {}),
    ...(Object.keys(retainedDeltas).length > 0 ? { appliedOpDeltas: retainedDeltas } : {}),
  };
}

export type OpKeyLedgerStatus = "applied" | "evicted_unknown" | "new";

export function checkOpKeyLedger(
  state: Pick<RetailCycleState, "appliedOpKeys" | "appliedOpKeyCutoffAt">,
  opKey: string,
  opCreatedAt?: string,
): OpKeyLedgerStatus {
  const cleanKey = opKey.trim();
  if (!cleanKey) return "new";
  if ((state.appliedOpKeys ?? []).includes(cleanKey)) return "applied";
  if (state.appliedOpKeyCutoffAt) {
    const cutoffMs = Date.parse(state.appliedOpKeyCutoffAt);
    const opMs = opCreatedAt ? Date.parse(opCreatedAt) : Number.NaN;
    if (!Number.isFinite(opMs) || opMs <= cutoffMs) {
      return "evicted_unknown";
    }
  }
  return "new";
}

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  enabled: true,
  spendPerPoint: 100,
  pointValue: 1,
  minRedeemPoints: 10,
};

export function createEmptyRetailCycleState(): RetailCycleState {
  return {
    batches: [],
    promos: [],
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG },
    loyaltyAccounts: {},
    purchases: [],
    revision: 0,
  };
}

function getDefaultStorage(): RetailStorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getOrCreateRetailDeviceId(storage?: RetailStorageLike | null): string {
  const store = storage ?? getDefaultStorage();
  if (!store) return "device-local";
  try {
    const existing = store.getItem(RETAIL_DEVICE_ID_KEY);
    if (existing && existing.trim()) return existing.trim();
    const id = makeLocalId("DEV");
    store.setItem(RETAIL_DEVICE_ID_KEY, id);
    return id;
  } catch {
    return "device-local";
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Strictly validates and normalizes a serialized RetailCycleState JSON payload.
 * Returns null if the JSON is corrupted or structurally invalid so callers never
 * silently treat damaged data as an empty state.
 */
export function parseValidRetailCycleState(raw: string): RetailCycleState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  if (parsed.batches !== undefined && !Array.isArray(parsed.batches)) return null;
  if (parsed.promos !== undefined && !Array.isArray(parsed.promos)) return null;
  if (parsed.purchases !== undefined && !Array.isArray(parsed.purchases)) return null;
  if (parsed.loyaltyAccounts !== undefined && !isPlainObject(parsed.loyaltyAccounts)) return null;
  if (parsed.loyaltyConfig !== undefined && !isPlainObject(parsed.loyaltyConfig)) return null;

  const hasKnownKey =
    "batches" in parsed ||
    "promos" in parsed ||
    "purchases" in parsed ||
    "loyaltyAccounts" in parsed ||
    "loyaltyConfig" in parsed;
  if (!hasKnownKey && Object.keys(parsed).length > 0) return null;

  const revRaw = parsed.revision;
  const revision = typeof revRaw === "number" && Number.isFinite(revRaw) && revRaw >= 0 ? Math.floor(revRaw) : 0;

  return {
    batches: Array.isArray(parsed.batches) ? (parsed.batches as ItemBatch[]) : [],
    promos: Array.isArray(parsed.promos) ? (parsed.promos as PromoRule[]) : [],
    loyaltyConfig: {
      ...DEFAULT_LOYALTY_CONFIG,
      ...(isPlainObject(parsed.loyaltyConfig) ? (parsed.loyaltyConfig as Partial<LoyaltyConfig>) : {}),
    },
    loyaltyAccounts: isPlainObject(parsed.loyaltyAccounts)
      ? (parsed.loyaltyAccounts as Record<string, CustomerLoyaltyAccount>)
      : {},
    purchases: Array.isArray(parsed.purchases) ? (parsed.purchases as PurchaseReceiptLog[]) : [],
    revision,
    ...(typeof parsed.updatedAt === "string" && parsed.updatedAt ? { updatedAt: parsed.updatedAt } : {}),
    ...(typeof parsed.updatedByDevice === "string" && parsed.updatedByDevice
      ? { updatedByDevice: parsed.updatedByDevice }
      : {}),
    ...normalizeAppliedOpLedger({
      keys: Array.isArray(parsed.appliedOpKeys) ? (parsed.appliedOpKeys as string[]) : undefined,
      timestamps: isPlainObject(parsed.appliedOpKeyTimestamps)
        ? (parsed.appliedOpKeyTimestamps as Record<string, string>)
        : undefined,
      deltas: isPlainObject(parsed.appliedOpDeltas)
        ? (parsed.appliedOpDeltas as Record<string, Array<{ batchId: string; delta: number }>>)
        : undefined,
      cutoffAt: typeof parsed.appliedOpKeyCutoffAt === "string" ? parsed.appliedOpKeyCutoffAt : undefined,
    }),
  };
}

function listCorruptKeys(store: RetailStorageLike, scopeId: string): string[] {
  const prefix = retailCycleCorruptPrefix(scopeId);
  const out: string[] = [];
  if (typeof store.length !== "number" || typeof store.key !== "function") return out;
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && k.startsWith(prefix)) out.push(k);
  }
  return out.sort().reverse();
}

function quarantineCorruptPayload(store: RetailStorageLike, scopeId: string, raw: string): string | undefined {
  try {
    const existingKeys = listCorruptKeys(store, scopeId);
    for (const k of existingKeys) {
      if (store.getItem(k) === raw) return k;
    }
    const qKey = `${retailCycleCorruptPrefix(scopeId)}${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    store.setItem(qKey, raw);
    // Keep up to 5 quarantine copies to avoid blowing storage quota.
    const all = listCorruptKeys(store, scopeId);
    if (all.length > 5 && typeof store.removeItem === "function") {
      for (const oldKey of all.slice(5)) store.removeItem(oldKey);
    }
    return qKey;
  } catch {
    return undefined;
  }
}

export type RetailCycleLoadStatus = "ok" | "empty" | "recovered_backup" | "corrupt_blocked";

export interface RetailCycleLoadResult {
  state: RetailCycleState;
  status: RetailCycleLoadStatus;
  revision: number;
  backupAvailable: boolean;
  rawCorruptKey?: string;
  rawCorruptPayload?: string;
  error?: string;
}

export function loadRetailCycleStateSafe(
  scopeId: string,
  storage?: RetailStorageLike | null,
): RetailCycleLoadResult {
  const empty = createEmptyRetailCycleState();
  const store = storage ?? getDefaultStorage();
  if (!store) return { state: empty, status: "empty", revision: 0, backupAvailable: false };

  let backupState: RetailCycleState | null = null;
  try {
    const backupRaw = store.getItem(retailCycleBackupKey(scopeId));
    if (backupRaw) backupState = parseValidRetailCycleState(backupRaw);
  } catch {
    backupState = null;
  }

  let raw: string | null = null;
  try {
    raw = store.getItem(retailCycleStorageKey(scopeId));
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذر قراءة التخزين المحلي.";
    if (backupState) {
      return {
        state: backupState,
        status: "recovered_backup",
        revision: backupState.revision ?? 0,
        backupAvailable: true,
        error: message,
      };
    }
    return {
      state: empty,
      status: "corrupt_blocked",
      revision: 0,
      backupAvailable: false,
      error: message,
    };
  }

  if (raw === null || raw === "") {
    if (backupState) {
      return {
        state: backupState,
        status: "recovered_backup",
        revision: backupState.revision ?? 0,
        backupAvailable: true,
        error: "البيانات الأساسية مفقودة؛ تم تحميل آخر نسخة احتياطية سليمة مؤقتاً لحمايتها.",
      };
    }
    return { state: empty, status: "empty", revision: 0, backupAvailable: false };
  }

  const parsed = parseValidRetailCycleState(raw);
  if (parsed) {
    return {
      state: parsed,
      status: "ok",
      revision: parsed.revision ?? 0,
      backupAvailable: backupState !== null,
    };
  }

  // Primary payload is corrupt: quarantine raw text and NEVER delete or overwrite it automatically.
  const rawCorruptKey = quarantineCorruptPayload(store, scopeId, raw);
  if (backupState) {
    return {
      state: backupState,
      status: "recovered_backup",
      revision: backupState.revision ?? 0,
      backupAvailable: true,
      rawCorruptKey,
      rawCorruptPayload: raw,
      error: "تم رصد تلف في سجل الدفعات/العروض الأساسي؛ تم عزله وحفظه، واستُعيدت النسخة الاحتياطية مؤقتاً.",
    };
  }

  return {
    state: empty,
    status: "corrupt_blocked",
    revision: 0,
    backupAvailable: false,
    rawCorruptKey,
    rawCorruptPayload: raw,
    error: "تعذر قراءة سجل الدفعات/العروض بسبب تلف في البيانات المحفوظة؛ أُوقفت الكتابة التلقائية لحماية السجل الأصلي.",
  };
}

export function loadRetailCycleState(scopeId: string, storage?: RetailStorageLike | null): RetailCycleState {
  return loadRetailCycleStateSafe(scopeId, storage).state;
}

export interface RetailCycleSaveOptions {
  expectedRevision?: number;
  forceRecover?: boolean;
  storage?: RetailStorageLike | null;
  deviceId?: string;
  nowIso?: string;
}

export interface RetailCycleSaveResult {
  ok: boolean;
  reason: "ok" | "conflict" | "corrupt_blocked" | "storage_error";
  revision?: number;
  state?: RetailCycleState;
  currentRevision?: number;
  latestState?: RetailCycleState;
  error?: string;
}

function notifyRetailCycleUpdated(scopeId: string): void {
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("mizan-retail-cycle-updated", { detail: { scopeId } }));
    } catch {
      // Ignore event dispatch failures outside standard DOM.
    }
  }
}

export function saveRetailCycleStateChecked(
  scopeId: string,
  state: RetailCycleState,
  opts?: RetailCycleSaveOptions,
): RetailCycleSaveResult {
  const store = opts?.storage ?? getDefaultStorage();
  if (!store) {
    return { ok: false, reason: "storage_error", error: "التخزين المحلي غير متاح." };
  }

  const primaryKey = retailCycleStorageKey(scopeId);
  const backupKey = retailCycleBackupKey(scopeId);
  let existingRaw: string | null = null;
  try {
    existingRaw = store.getItem(primaryKey);
  } catch (err) {
    return {
      ok: false,
      reason: "storage_error",
      error: err instanceof Error ? err.message : "تعذر الوصول إلى التخزين المحلي.",
    };
  }

  let currentParsed: RetailCycleState | null = null;
  if (existingRaw !== null && existingRaw !== "") {
    currentParsed = parseValidRetailCycleState(existingRaw);
    if (!currentParsed) {
      // Quarantine raw payload before refusing or explicitly recovering.
      quarantineCorruptPayload(store, scopeId, existingRaw);
      if (!opts?.forceRecover) {
        return {
          ok: false,
          reason: "corrupt_blocked",
          error: "تم حظر الكتابة فوق سجل الدفعات/العروض التالف لحماية البيانات القديمة؛ استخدم خيار الاستعادة أو التصدير أولاً.",
        };
      }
    }
  }

  const currentRevision = currentParsed?.revision ?? 0;
  if (
    currentParsed &&
    opts?.expectedRevision !== undefined &&
    currentRevision !== opts.expectedRevision
  ) {
    return {
      ok: false,
      reason: "conflict",
      currentRevision,
      latestState: currentParsed,
      error: `تم حفظ تحديث أحدث من تبويب أو جهاز آخر (الإصدار ${currentRevision} مقابل ${opts.expectedRevision}).`,
    };
  }

  const nextRevision = Math.max(currentRevision, state.revision ?? 0) + 1;
  const nextState: RetailCycleState = {
    batches: Array.isArray(state.batches) ? state.batches : [],
    promos: Array.isArray(state.promos) ? state.promos : [],
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG, ...(state.loyaltyConfig ?? {}) },
    loyaltyAccounts: state.loyaltyAccounts && typeof state.loyaltyAccounts === "object" ? state.loyaltyAccounts : {},
    purchases: Array.isArray(state.purchases) ? state.purchases : [],
    ...normalizeAppliedOpLedger({
      keys: state.appliedOpKeys,
      timestamps: state.appliedOpKeyTimestamps,
      deltas: state.appliedOpDeltas,
      cutoffAt: state.appliedOpKeyCutoffAt,
      fallbackNowIso: opts?.nowIso,
    }),
    revision: nextRevision,
    updatedAt: opts?.nowIso ?? new Date().toISOString(),
    updatedByDevice: opts?.deviceId ?? getOrCreateRetailDeviceId(store),
  };

  try {
    // Save rolling backup of the previous valid payload BEFORE overwriting primary.
    if (existingRaw && currentParsed) {
      try {
        store.setItem(backupKey, existingRaw);
      } catch {
        // Best-effort backup; do not block saving valid primary if only backup slot hits quota.
      }
    }
    store.setItem(primaryKey, JSON.stringify(nextState));
    notifyRetailCycleUpdated(scopeId);
    return { ok: true, reason: "ok", revision: nextRevision, state: nextState };
  } catch (err) {
    console.warn("Failed to persist retail cycle state", err);
    return {
      ok: false,
      reason: "storage_error",
      error: err instanceof Error ? err.message : "فشل الحفظ؛ قد تكون مساحة التخزين ممتلئة.",
    };
  }
}

export function saveRetailCycleState(scopeId: string, state: RetailCycleState): boolean {
  return saveRetailCycleStateChecked(scopeId, state).ok;
}

export function restoreRetailCycleFromBackup(
  scopeId: string,
  storage?: RetailStorageLike | null,
): RetailCycleSaveResult {
  const store = storage ?? getDefaultStorage();
  if (!store) return { ok: false, reason: "storage_error", error: "التخزين المحلي غير متاح." };
  const backupRaw = store.getItem(retailCycleBackupKey(scopeId));
  if (!backupRaw) return { ok: false, reason: "corrupt_blocked", error: "لا توجد نسخة احتياطية محفوظة للاستعادة." };
  const parsed = parseValidRetailCycleState(backupRaw);
  if (!parsed) return { ok: false, reason: "corrupt_blocked", error: "النسخة الاحتياطية غير صالحة." };
  return saveRetailCycleStateChecked(scopeId, parsed, { forceRecover: true, storage: store });
}

export function exportCorruptRetailPayloads(
  scopeId: string,
  storage?: RetailStorageLike | null,
): Array<{ key: string; raw: string }> {
  const store = storage ?? getDefaultStorage();
  if (!store) return [];
  const out: Array<{ key: string; raw: string }> = [];
  const primaryRaw = store.getItem(retailCycleStorageKey(scopeId));
  if (primaryRaw && !parseValidRetailCycleState(primaryRaw)) {
    out.push({ key: retailCycleStorageKey(scopeId), raw: primaryRaw });
  }
  for (const k of listCorruptKeys(store, scopeId)) {
    const val = store.getItem(k);
    if (val !== null) out.push({ key: k, raw: val });
  }
  return out;
}

export function retailCycleSyncBaseKey(scopeId: string, workspaceId: string): string {
  return `${RETAIL_CYCLE_SYNC_BASE_PREFIX}${scopeId}:${workspaceId}`;
}

export function saveRetailCycleSyncBase(
  scopeId: string,
  workspaceId: string,
  state: RetailCycleState | null | undefined,
  storage?: RetailStorageLike | null,
): boolean {
  const store = storage ?? getDefaultStorage();
  if (!store || !workspaceId.trim() || !state) return false;
  try {
    store.setItem(retailCycleSyncBaseKey(scopeId, workspaceId.trim()), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("Failed to persist retail cycle sync baseline", err);
    return false;
  }
}

export function readRetailCycleSyncBase(
  scopeId: string,
  workspaceId: string,
  storage?: RetailStorageLike | null,
): RetailCycleState | null {
  const store = storage ?? getDefaultStorage();
  if (!store || !workspaceId.trim()) return null;
  try {
    const raw = store.getItem(retailCycleSyncBaseKey(scopeId, workspaceId.trim()));
    if (!raw) return null;
    return parseValidRetailCycleState(raw);
  } catch {
    return null;
  }
}

export function clearRetailCycleSyncBase(
  scopeId: string,
  workspaceId: string,
  storage?: RetailStorageLike | null,
): void {
  const store = storage ?? getDefaultStorage();
  if (!store || !workspaceId.trim() || typeof store.removeItem !== "function") return;
  try {
    store.removeItem(retailCycleSyncBaseKey(scopeId, workspaceId.trim()));
  } catch {
    // Ignore storage cleanup errors.
  }
}

export interface PosPendingRetailPayload {
  opKey: string;
  /** Original creation timestamp of the operation; required to verify safety after opKey eviction. */
  opCreatedAt?: string;
  allocations: FefoAllocationItem[];
  loyalty?: {
    partyId: string;
    partyName: string;
    date: string;
    netSaleAmount: number;
    redeemedPoints: number;
    redeemedDiscount: number;
    entryNo?: string;
    config?: LoyaltyConfig;
  };
}

/**
 * Pure, idempotent updater applying POS FEFO batch deductions and loyalty
 * mutations exactly once per `opKey`, guarded by both retained keys and
 * eviction watermark (`appliedOpKeyCutoffAt`).
 */
export function applyPosRetailCycleDelta(
  state: RetailCycleState,
  payload: PosPendingRetailPayload,
  opts?: { nowIso?: string; maxAppliedKeys?: number },
): {
  state: RetailCycleState;
  alreadyApplied: boolean;
  blockedByEviction?: boolean;
  batchError?: string;
  earnedPoints: number;
} {
  const opKey = payload.opKey.trim();
  const status = checkOpKeyLedger(state, opKey, payload.opCreatedAt);
  if (status === "applied") {
    return { state, alreadyApplied: true, earnedPoints: 0 };
  }
  if (status === "evicted_unknown") {
    return {
      state,
      alreadyApplied: false,
      blockedByEviction: true,
      earnedPoints: 0,
    };
  }
  let nextBatches = state.batches;
  if (payload.allocations.length > 0) {
    const dedRes = deductBatchesFefoChecked(state.batches, payload.allocations);
    if (!dedRes.ok) {
      return {
        state,
        alreadyApplied: false,
        batchError: dedRes.error,
        earnedPoints: 0,
      };
    }
    nextBatches = dedRes.batches;
  }
  let nextLoyalty = state.loyaltyAccounts;
  let earnedPoints = 0;
  if (payload.loyalty && payload.loyalty.partyId.trim()) {
    const cfg = payload.loyalty.config ?? state.loyaltyConfig;
    if (cfg.enabled) {
      const lylRes = applyLoyaltyAfterSale(state.loyaltyAccounts, {
        ...payload.loyalty,
        config: cfg,
      });
      nextLoyalty = lylRes.nextAccounts;
      earnedPoints = lylRes.earnedPoints;
    }
  }
  const stamp =
    payload.opCreatedAt && Number.isFinite(Date.parse(payload.opCreatedAt))
      ? payload.opCreatedAt
      : opts?.nowIso ?? new Date().toISOString();
  const batchDeltas = payload.allocations
    .filter((a) => a.qty > 0)
    .map((a) => ({ batchId: a.batchId, delta: round2(-a.qty) }));
  const ledger = normalizeAppliedOpLedger({
    keys: opKey ? [...(state.appliedOpKeys ?? []), opKey] : state.appliedOpKeys,
    timestamps: opKey
      ? { ...(state.appliedOpKeyTimestamps ?? {}), [opKey]: stamp }
      : state.appliedOpKeyTimestamps,
    deltas:
      opKey && batchDeltas.length > 0
        ? { ...(state.appliedOpDeltas ?? {}), [opKey]: batchDeltas }
        : state.appliedOpDeltas,
    cutoffAt: state.appliedOpKeyCutoffAt,
    limit: opts?.maxAppliedKeys ?? MAX_APPLIED_OP_KEYS,
    fallbackNowIso: stamp,
  });
  return {
    state: {
      ...state,
      batches: nextBatches,
      loyaltyAccounts: nextLoyalty,
      ...ledger,
    },
    alreadyApplied: false,
    earnedPoints,
  };
}

export interface CommitPosRetailCycleResult {
  ok: boolean;
  alreadyApplied: boolean;
  state?: RetailCycleState;
  earnedPoints: number;
  reason:
    | "ok"
    | "already_applied"
    | "corrupt_blocked"
    | "storage_error"
    | "conflict"
    | "opkey_evicted"
    | "insufficient_batch_qty";
  error?: string;
}

/**
 * Persists a POS sale's FEFO batch deductions and loyalty updates idempotently
 * using optimistic concurrency + one automatic conflict retry.
 */
export function commitPosRetailCycleWithOpKey(
  scopeId: string,
  payload: PosPendingRetailPayload,
  opts?: { storage?: RetailStorageLike | null; deviceId?: string; nowIso?: string; maxAppliedKeys?: number },
): CommitPosRetailCycleResult {
  const load = loadRetailCycleStateSafe(scopeId, opts?.storage);
  if (load.status === "corrupt_blocked") {
    return {
      ok: false,
      alreadyApplied: false,
      earnedPoints: 0,
      reason: "corrupt_blocked",
      error: "سجل الدفعات/الولاء المحلي تالف؛ أُوقفت الكتابة لحماية البيانات القديمة.",
    };
  }
  const firstDelta = applyPosRetailCycleDelta(load.state, payload, {
    nowIso: opts?.nowIso,
    maxAppliedKeys: opts?.maxAppliedKeys,
  });
  if (firstDelta.alreadyApplied) {
    return {
      ok: true,
      alreadyApplied: true,
      state: load.state,
      earnedPoints: 0,
      reason: "already_applied",
    };
  }
  if (firstDelta.blockedByEviction) {
    return {
      ok: false,
      alreadyApplied: false,
      earnedPoints: 0,
      reason: "opkey_evicted",
      error:
        "تجاوزت هذه العملية نافذة المفاتيح المحتفظ بها محلياً (أقدم من آخر عملية مُرحّلة)؛ أُوقفت إعادة التطبيق التلقائي لمنع تكرار الخصم — راجع الدفعات وكشف العميل يدوياً.",
    };
  }
  if (firstDelta.batchError) {
    return {
      ok: false,
      alreadyApplied: false,
      earnedPoints: 0,
      reason: "insufficient_batch_qty",
      error: firstDelta.batchError,
    };
  }
  const saveRes = saveRetailCycleStateChecked(scopeId, firstDelta.state, {
    expectedRevision: load.status === "ok" ? load.revision : undefined,
    storage: opts?.storage,
    deviceId: opts?.deviceId,
    nowIso: opts?.nowIso,
  });
  if (saveRes.ok && saveRes.state) {
    return {
      ok: true,
      alreadyApplied: false,
      state: saveRes.state,
      earnedPoints: firstDelta.earnedPoints,
      reason: "ok",
    };
  }
  if (saveRes.reason === "conflict" && saveRes.latestState) {
    const retryDelta = applyPosRetailCycleDelta(saveRes.latestState, payload, {
      nowIso: opts?.nowIso,
      maxAppliedKeys: opts?.maxAppliedKeys,
    });
    if (retryDelta.alreadyApplied) {
      return {
        ok: true,
        alreadyApplied: true,
        state: saveRes.latestState,
        earnedPoints: 0,
        reason: "already_applied",
      };
    }
    if (retryDelta.blockedByEviction) {
      return {
        ok: false,
        alreadyApplied: false,
        earnedPoints: 0,
        reason: "opkey_evicted",
        error:
          "تجاوزت هذه العملية نافذة المفاتيح المحتفظ بها محلياً بعد التحديث المتزامن؛ أُوقفت إعادة التطبيق التلقائي لمنع تكرار الخصم.",
      };
    }
    if (retryDelta.batchError) {
      return {
        ok: false,
        alreadyApplied: false,
        earnedPoints: 0,
        reason: "insufficient_batch_qty",
        error: retryDelta.batchError,
      };
    }
    const retrySave = saveRetailCycleStateChecked(scopeId, retryDelta.state, {
      expectedRevision: saveRes.currentRevision,
      storage: opts?.storage,
      deviceId: opts?.deviceId,
      nowIso: opts?.nowIso,
    });
    if (retrySave.ok && retrySave.state) {
      return {
        ok: true,
        alreadyApplied: false,
        state: retrySave.state,
        earnedPoints: retryDelta.earnedPoints,
        reason: "ok",
      };
    }
    return {
      ok: false,
      alreadyApplied: false,
      earnedPoints: 0,
      reason: retrySave.reason,
      error: retrySave.error ?? "تعذر دمج تحديث الدفعات/الولاء المتزامن.",
    };
  }
  return {
    ok: false,
    alreadyApplied: false,
    earnedPoints: 0,
    reason: saveRes.reason,
    error: saveRes.error ?? "تعذر حفظ تحديث الدفعات/الولاء محلياً.",
  };
}

/**
 * Safely persists a restored `retailCycle` state while retaining a rollback snapshot
 * of the previous raw localStorage payload in case the outer snapshot restore fails.
 */
export function restoreRetailCycleChecked(
  scopeId: string,
  nextState: RetailCycleState,
  storage?: RetailStorageLike | null,
): { ok: true; rollback: () => void } | { ok: false; error: string } {
  const store = storage ?? getDefaultStorage();
  if (!store) {
    return { ok: false, error: "التخزين المحلي غير متاح لحفظ سجل الدفعات والعروض." };
  }
  const primaryKey = retailCycleStorageKey(scopeId);
  let previousRaw: string | null = null;
  try {
    previousRaw = store.getItem(primaryKey);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "تعذر قراءة سجل الدفعات الحالي قبل الاستعادة.",
    };
  }
  let stateToSave = nextState;
  if (previousRaw) {
    const prevParsed = parseValidRetailCycleState(previousRaw);
    if (prevParsed?.appliedOpKeyCutoffAt) {
      const mergedCutoff = maxIso(prevParsed.appliedOpKeyCutoffAt, nextState.appliedOpKeyCutoffAt);
      if (mergedCutoff) {
        stateToSave = { ...nextState, appliedOpKeyCutoffAt: mergedCutoff };
      }
    }
  }
  const saved = saveRetailCycleStateChecked(scopeId, stateToSave, {
    forceRecover: true,
    storage: store,
  });
  if (!saved.ok) {
    return {
      ok: false,
      error: saved.error ?? "تعذر حفظ سجل الدفعات والعروض المستعاد محلياً.",
    };
  }
  return {
    ok: true,
    rollback: () => {
      try {
        if (previousRaw === null) {
          store.removeItem?.(primaryKey);
        } else {
          store.setItem(primaryKey, previousRaw);
        }
        notifyRetailCycleUpdated(scopeId);
      } catch {
        // Best-effort rollback only.
      }
    },
  };
}

/**
 * Conflict-safe 2-way (or exact 3-way when `base` is provided) merge of two RetailCycleState
 * snapshots from different devices/tabs. Guarantees:
 * - Newly created promos, purchases, batches & loyalty transactions from BOTH devices are kept.
 * - Sold/deducted batch quantities are never silently resurrected.
 * - Loyalty balances stay mathematically consistent with deduplicated transaction history.
 */
export function mergeRetailCycleStates(
  local: RetailCycleState,
  remote: RetailCycleState,
  base?: RetailCycleState | null,
  opts?: { nowIso?: string; deviceId?: string },
): RetailCycleState {
  const localTs = local.updatedAt ?? "";
  const remoteTs = remote.updatedAt ?? "";
  const remoteIsNewer =
    remoteTs !== localTs
      ? remoteTs > localTs
      : (remote.revision ?? 0) > (local.revision ?? 0);

  // 1. Batches (3-way exact delta if base exists; conservative min(qtyRemaining) otherwise)
  const batchKey = (b: ItemBatch) => b.id || `${b.itemCode}|${b.warehouseId}|${b.batchNo}|${b.opKey ?? ""}`;
  const baseBatchMap = new Map((base?.batches ?? []).map((b) => [batchKey(b), b]));
  const localBatchMap = new Map(local.batches.map((b) => [batchKey(b), b]));
  const remoteBatchMap = new Map(remote.batches.map((b) => [batchKey(b), b]));
  const allBatchKeys = new Set([...localBatchMap.keys(), ...remoteBatchMap.keys()]);
  const mergedBatches: ItemBatch[] = [];
  for (const k of allBatchKeys) {
    const l = localBatchMap.get(k);
    const r = remoteBatchMap.get(k);
    const b = baseBatchMap.get(k);
    if (l && !r) {
      mergedBatches.push(l);
      continue;
    }
    if (r && !l) {
      mergedBatches.push(r);
      continue;
    }
    if (!l || !r) continue;
    const qtyReceived = Math.max(l.qtyReceived, r.qtyReceived);
    let qtyRemaining: number;
    if (b) {
      const deltaL = l.qtyRemaining - b.qtyRemaining;
      const deltaR = r.qtyRemaining - b.qtyRemaining;
      qtyRemaining = round2(Math.max(0, Math.min(qtyReceived, b.qtyRemaining + deltaL + deltaR)));
    } else {
      // Improved 2-way merge: when sync baseline is missing, sum disjoint opKey deltas
      // recorded on each side so independent concurrent sales on the same batch are not lost.
      const batchIdKey = l.id || r.id;
      const localKeySet = new Set(local.appliedOpKeys ?? []);
      const remoteKeySet = new Set(remote.appliedOpKeys ?? []);
      let remoteOnlyDelta = 0;
      let localOnlyDelta = 0;
      let hasRemoteOnly = false;
      let hasLocalOnly = false;
      let deltasComplete = !local.appliedOpKeyCutoffAt && !remote.appliedOpKeyCutoffAt;

      for (const rk of remoteKeySet) {
        if (localKeySet.has(rk)) continue;
        const dList = remote.appliedOpDeltas?.[rk];
        if (!dList) {
          deltasComplete = false;
          continue;
        }
        for (const d of dList) {
          if (d.batchId === batchIdKey) {
            remoteOnlyDelta = round2(remoteOnlyDelta + d.delta);
            hasRemoteOnly = true;
          }
        }
      }
      for (const lk of localKeySet) {
        if (remoteKeySet.has(lk)) continue;
        const dList = local.appliedOpDeltas?.[lk];
        if (!dList) {
          deltasComplete = false;
          continue;
        }
        for (const d of dList) {
          if (d.batchId === batchIdKey) {
            localOnlyDelta = round2(localOnlyDelta + d.delta);
            hasLocalOnly = true;
          }
        }
      }

      if (hasLocalOnly || hasRemoteOnly) {
        const candFromLocal = round2(l.qtyRemaining + remoteOnlyDelta);
        const candFromRemote = round2(r.qtyRemaining + localOnlyDelta);
        if (deltasComplete && Math.abs(candFromLocal - candFromRemote) <= 0.001) {
          qtyRemaining = round2(Math.max(0, Math.min(qtyReceived, candFromLocal)));
        } else {
          // Safe fallback: apply known disjoint deductions from both sides without resurrecting sold stock.
          qtyRemaining = round2(Math.max(0, Math.min(qtyReceived, Math.min(candFromLocal, candFromRemote, l.qtyRemaining, r.qtyRemaining))));
        }
      } else {
        // Conservative 2-way merge fallback for legacy states without op deltas.
        qtyRemaining = round2(Math.max(0, Math.min(l.qtyRemaining, r.qtyRemaining)));
      }
    }
    const pickMeta = (r.updatedAt ?? "") > (l.updatedAt ?? "") || (!l.updatedAt && remoteIsNewer) ? r : l;
    mergedBatches.push({
      ...pickMeta,
      qtyReceived,
      qtyRemaining,
      entryNo: l.entryNo || r.entryNo,
      opKey: l.opKey || r.opKey,
    });
  }

  // 2. Promos (union by id; newer timestamp wins for edits to the same promo)
  const promoMap = new Map<string, PromoRule>();
  for (const p of local.promos) promoMap.set(p.id, p);
  for (const r of remote.promos) {
    const l = promoMap.get(r.id);
    if (!l) {
      promoMap.set(r.id, r);
      continue;
    }
    const rTime = r.updatedAt ?? "";
    const lTime = l.updatedAt ?? "";
    if (rTime > lTime || (rTime === lTime && remoteIsNewer)) {
      promoMap.set(r.id, r);
    }
  }
  const mergedPromos = Array.from(promoMap.values());

  // 3. Purchases (union by opKey or id, newest first)
  const purMap = new Map<string, PurchaseReceiptLog>();
  const purKey = (p: PurchaseReceiptLog) => p.opKey?.trim() || p.id;
  for (const p of local.purchases) purMap.set(purKey(p), p);
  for (const r of remote.purchases) {
    const k = purKey(r);
    const l = purMap.get(k);
    if (!l) purMap.set(k, r);
    else if (!l.entryNo && r.entryNo) purMap.set(k, { ...l, entryNo: r.entryNo });
  }
  const mergedPurchases = Array.from(purMap.values())
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 200);

  // 4. Loyalty accounts (deduplicate history by tx id; preserve legacy balances without history)
  const allPartyIds = new Set([
    ...Object.keys(local.loyaltyAccounts ?? {}),
    ...Object.keys(remote.loyaltyAccounts ?? {}),
  ]);
  const mergedLoyalty: Record<string, CustomerLoyaltyAccount> = {};
  for (const pid of allPartyIds) {
    const l = local.loyaltyAccounts?.[pid];
    const r = remote.loyaltyAccounts?.[pid];
    if (l && !r) {
      mergedLoyalty[pid] = l;
      continue;
    }
    if (r && !l) {
      mergedLoyalty[pid] = r;
      continue;
    }
    if (!l || !r) continue;
    const txMap = new Map<string, LoyaltyTransaction>();
    for (const tx of l.history ?? []) txMap.set(tx.id, tx);
    for (const tx of r.history ?? []) if (!txMap.has(tx.id)) txMap.set(tx.id, tx);
    const mergedHistory = Array.from(txMap.values())
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
      .slice(0, 200);

    const histEarned = mergedHistory.reduce((s, tx) => s + (tx.type === "earn" ? tx.points : 0), 0);
    const histRedeemed = mergedHistory.reduce((s, tx) => s + (tx.type === "redeem" ? tx.points : 0), 0);
    const b = base?.loyaltyAccounts?.[pid];
    let pointsEarned: number;
    let pointsRedeemed: number;
    if (b) {
      pointsEarned = Math.max(0, b.pointsEarned + (l.pointsEarned - b.pointsEarned) + (r.pointsEarned - b.pointsEarned));
      pointsRedeemed = Math.max(0, b.pointsRedeemed + (l.pointsRedeemed - b.pointsRedeemed) + (r.pointsRedeemed - b.pointsRedeemed));
    } else {
      // Guard legacy totals that may predate trimmed history.
      pointsEarned = Math.max(histEarned, l.pointsEarned, r.pointsEarned);
      pointsRedeemed = Math.max(histRedeemed, l.pointsRedeemed, r.pointsRedeemed);
    }
    const pointsBalance = Math.max(0, pointsEarned - pointsRedeemed);
    mergedLoyalty[pid] = {
      partyId: pid,
      partyName: remoteIsNewer ? (r.partyName || l.partyName) : (l.partyName || r.partyName),
      pointsEarned,
      pointsRedeemed,
      pointsBalance,
      history: mergedHistory,
    };
  }

  const mergedTimestamps: Record<string, string> = {};
  for (const [k, v] of Object.entries(local.appliedOpKeyTimestamps ?? {})) {
    mergedTimestamps[k] = v;
  }
  for (const [k, v] of Object.entries(remote.appliedOpKeyTimestamps ?? {})) {
    mergedTimestamps[k] = minIso(mergedTimestamps[k], v) ?? v;
  }
  const mergedDeltas: Record<string, Array<{ batchId: string; delta: number }>> = {};
  for (const [k, v] of Object.entries(local.appliedOpDeltas ?? {})) {
    mergedDeltas[k] = v;
  }
  for (const [k, v] of Object.entries(remote.appliedOpDeltas ?? {})) {
    if (!mergedDeltas[k]) mergedDeltas[k] = v;
  }
  const mergedLedger = normalizeAppliedOpLedger({
    keys: [...(local.appliedOpKeys ?? []), ...(remote.appliedOpKeys ?? [])],
    timestamps: mergedTimestamps,
    deltas: mergedDeltas,
    cutoffAt: maxIso(local.appliedOpKeyCutoffAt, remote.appliedOpKeyCutoffAt),
    fallbackNowIso: opts?.nowIso,
  });

  return {
    batches: mergedBatches,
    promos: mergedPromos,
    loyaltyConfig: remoteIsNewer
      ? { ...DEFAULT_LOYALTY_CONFIG, ...(remote.loyaltyConfig ?? {}) }
      : { ...DEFAULT_LOYALTY_CONFIG, ...(local.loyaltyConfig ?? {}) },
    loyaltyAccounts: mergedLoyalty,
    purchases: mergedPurchases,
    ...mergedLedger,
    revision: Math.max(local.revision ?? 0, remote.revision ?? 0) + 1,
    updatedAt: opts?.nowIso ?? new Date().toISOString(),
    updatedByDevice: opts?.deviceId ?? local.updatedByDevice ?? remote.updatedByDevice ?? "device-local",
  };
}

const makeLocalId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

const daysBetweenIso = (fromIso: string, toIso: string): number => {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
};

// 1. Supplier Purchase Cycle
export interface SupplierPurchaseLineInput {
  itemCode: string;
  itemName: string;
  unit: string;
  unitFactor: number;
  quantity: number;
  unitCost: number;
  batchNo?: string;
  expiryDate?: string;
  mfgDate?: string;
}

export interface SupplierPurchasePlanInput {
  date: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  baseCurrency: CurCode;
  rate?: number;
  taxRate?: number;
  discountTotal?: number;
  paidAmount?: number;
  settlementAccount?: string;
  note?: string;
  opKey?: string;
  lines: SupplierPurchaseLineInput[];
}

export interface SupplierPurchasePlan {
  ok: boolean;
  error?: string;
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  entryInput: EntryInput | null;
  batchesToAdd: ItemBatch[];
  logRecord: PurchaseReceiptLog | null;
}

export function buildSupplierPurchasePlan(input: SupplierPurchasePlanInput): SupplierPurchasePlan {
  const fail = (error: string): SupplierPurchasePlan => ({
    ok: false, error, subtotal: 0, discountTotal: 0, taxAmount: 0, total: 0, paidAmount: 0, dueAmount: 0,
    entryInput: null, batchesToAdd: [], logRecord: null,
  });

  if (!input.warehouseId.trim()) return fail("اختر مستودع الاستلام.");
  const validLines = input.lines.filter((l) => l.itemCode.trim() && l.quantity > 0 && l.unitCost >= 0);
  if (validLines.length === 0) return fail("أضف صنفاً واحداً على الأقل بكمية صحيحة.");

  const rawSubtotal = round2(validLines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
  const discountTotal = round2(Math.min(rawSubtotal, Math.max(0, input.discountTotal ?? 0)));
  const netBeforeTax = round2(Math.max(0, rawSubtotal - discountTotal));
  const taxPct = Math.max(0, Math.min(100, input.taxRate ?? 0));
  const taxAmount = round2((netBeforeTax * taxPct) / 100);
  const total = round2(netBeforeTax + taxAmount);
  if (total <= 0) return fail("إجمالي فاتورة الشراء يجب أن يكون أكبر من صفر.");

  const paidAmount = round2(Math.min(total, Math.max(0, input.paidAmount ?? 0)));
  const dueAmount = round2(Math.max(0, total - paidAmount));
  if (dueAmount > 0 && !input.supplierId.trim()) {
    return fail("اختر المورد لتسجيل الرصيد الآجل على حساب الموردين (2101).");
  }

  const settlementAcc = input.settlementAccount?.trim() || "1101";
  const opKey = input.opKey?.trim() || makeLocalId("PUR-OP");
  const docLines: SourceDocumentLine[] = [];
  const batchesToAdd: ItemBatch[] = [];

  let remainingNet = netBeforeTax;
  validLines.forEach((l, idx) => {
    const factor = Number.isFinite(l.unitFactor) && l.unitFactor > 0 ? l.unitFactor : 1;
    const baseQty = round2(l.quantity * factor);
    const lineGross = round2(l.quantity * l.unitCost);
    const lineNet =
      idx === validLines.length - 1
        ? round2(Math.max(0, remainingNet))
        : rawSubtotal > 0
          ? round2((lineGross / rawSubtotal) * netBeforeTax)
          : lineGross;
    remainingNet = round2(remainingNet - lineNet);
    const baseUnitCost = baseQty > 0 ? round2(lineNet / baseQty) : 0;

    docLines.push({
      itemCode: l.itemCode.trim().toUpperCase(),
      itemName: l.itemName.trim() || l.itemCode.trim(),
      unit: l.unit.trim() || "حبة",
      quantity: baseQty,
      unitPrice: baseUnitCost,
      lineTotal: lineNet,
      costTotal: lineNet,
      displayUnit: l.unit.trim() || "حبة",
      unitFactor: factor,
      displayQty: round2(l.quantity),
    });

    batchesToAdd.push({
      id: makeLocalId("BAT"),
      itemCode: l.itemCode.trim().toUpperCase(),
      warehouseId: input.warehouseId.trim(),
      batchNo: (l.batchNo ?? "").trim() || `B-${input.date.replace(/-/g, "")}-${idx + 1}`,
      expiryDate: (l.expiryDate ?? "").trim(),
      ...(l.mfgDate?.trim() ? { mfgDate: l.mfgDate.trim() } : {}),
      receivedDate: input.date,
      qtyReceived: baseQty,
      qtyRemaining: baseQty,
      unitCost: baseUnitCost,
      supplierId: input.supplierId.trim() || undefined,
      supplierName: input.supplierName.trim() || undefined,
      opKey,
    });
  });

  const desc = `فاتورة شراء وتوريد مخزني${input.supplierName ? ` — ${input.supplierName}` : ""}${input.note?.trim() ? ` (${input.note.trim()})` : ""}`;
  const lines: EntryInput["lines"] = [{ acc: "1131", dr: netBeforeTax, cr: 0, memo: desc }];
  if (taxAmount > 0) lines.push({ acc: "2103", dr: taxAmount, cr: 0, memo: `ضريبة مدخلات مشتريات (${taxPct}%)` });
  if (paidAmount > 0) lines.push({ acc: settlementAcc, dr: 0, cr: paidAmount, memo: `سداد نقدي لمشتريات ${input.supplierName || ""}`.trim() });
  if (dueAmount > 0) lines.push({ acc: "2101", dr: 0, cr: dueAmount, party: input.supplierId.trim(), memo: `ذمة مورد — ${input.supplierName || input.supplierId}` });

  const entryInput: EntryInput = {
    date: input.date,
    type: "purchase",
    cur: input.baseCurrency,
    rate: input.rate && input.rate > 0 ? input.rate : 1,
    auto: true,
    opKey,
    desc,
    lines,
    document: {
      kind: "purchase",
      partyId: input.supplierId.trim(),
      partyName: input.supplierName.trim() || "مورد نقدي",
      paidAmount,
      dueAmount,
      settlementAccount: settlementAcc,
      warehouseId: input.warehouseId.trim(),
      subtotal: rawSubtotal,
      discountTotal,
      taxRate: taxPct,
      taxAmount,
      note: input.note?.trim() || undefined,
      lines: docLines,
    },
  };

  const logRecord: PurchaseReceiptLog = {
    id: makeLocalId("PR"),
    date: input.date,
    supplierId: input.supplierId.trim(),
    supplierName: input.supplierName.trim() || "مورد نقدي",
    warehouseId: input.warehouseId.trim(),
    total,
    paidAmount,
    dueAmount,
    lineCount: docLines.length,
    opKey,
  };

  return { ok: true, subtotal: rawSubtotal, discountTotal, taxAmount, total, paidAmount, dueAmount, entryInput, batchesToAdd, logRecord };
}

// 2. Multi-Batch FEFO Allocation & Expiry Alerts
export interface BatchAlertSummary {
  expired: (ItemBatch & { daysLeft: number; costValue: number })[];
  critical: (ItemBatch & { daysLeft: number; costValue: number })[];
  soon: (ItemBatch & { daysLeft: number; costValue: number })[];
  ok: (ItemBatch & { daysLeft: number | null; costValue: number })[];
  expiredValue: number;
  criticalValue: number;
  soonValue: number;
}

export function classifyBatchAlerts(
  batches: ItemBatch[],
  todayIso: string,
  opts?: { criticalDays?: number; soonDays?: number },
): BatchAlertSummary {
  const criticalDays = opts?.criticalDays ?? 7;
  const soonDays = opts?.soonDays ?? 30;
  const expired: BatchAlertSummary["expired"] = [];
  const critical: BatchAlertSummary["critical"] = [];
  const soon: BatchAlertSummary["soon"] = [];
  const ok: BatchAlertSummary["ok"] = [];

  for (const b of batches) {
    if (b.qtyRemaining <= 0.0001) continue;
    const costValue = round2(b.qtyRemaining * b.unitCost);
    if (!b.expiryDate) { ok.push({ ...b, daysLeft: null, costValue }); continue; }
    const daysLeft = daysBetweenIso(todayIso, b.expiryDate);
    if (daysLeft < 0) expired.push({ ...b, daysLeft, costValue });
    else if (daysLeft <= criticalDays) critical.push({ ...b, daysLeft, costValue });
    else if (daysLeft <= soonDays) soon.push({ ...b, daysLeft, costValue });
    else ok.push({ ...b, daysLeft, costValue });
  }

  const byExpiry = (a: { expiryDate: string }, b: { expiryDate: string }) =>
    (a.expiryDate || "9999-12-31").localeCompare(b.expiryDate || "9999-12-31");
  expired.sort(byExpiry); critical.sort(byExpiry); soon.sort(byExpiry); ok.sort(byExpiry);

  return {
    expired, critical, soon, ok,
    expiredValue: round2(expired.reduce((s, x) => s + x.costValue, 0)),
    criticalValue: round2(critical.reduce((s, x) => s + x.costValue, 0)),
    soonValue: round2(soon.reduce((s, x) => s + x.costValue, 0)),
  };
}

export interface FefoAllocationItem {
  batchId: string;
  batchNo: string;
  expiryDate: string;
  qty: number;
  unitCost: number;
  expired: boolean;
}

export interface FefoAllocationResult {
  ok: boolean;
  allocations: FefoAllocationItem[];
  allocatedQty: number;
  untrackedRemainder: number;
  blockedByExpiry: boolean;
  expiredOnlyQty: number;
  earliestExpiry?: string;
}

export function allocateFefoBatches(
  batches: ItemBatch[],
  itemCode: string,
  warehouseId: string,
  qty: number,
  todayIso: string,
  opts?: { allowExpired?: boolean },
): FefoAllocationResult {
  const code = itemCode.trim().toUpperCase();
  const need = round2(Math.max(0, qty));
  if (need <= 0) {
    return { ok: true, allocations: [], allocatedQty: 0, untrackedRemainder: 0, blockedByExpiry: false, expiredOnlyQty: 0 };
  }

  const matching = batches.filter(
    (b) => b.itemCode.trim().toUpperCase() === code && (!warehouseId || b.warehouseId === warehouseId) && b.qtyRemaining > 0.0001,
  );
  if (matching.length === 0) {
    return { ok: true, allocations: [], allocatedQty: 0, untrackedRemainder: need, blockedByExpiry: false, expiredOnlyQty: 0 };
  }

  const isExpired = (b: ItemBatch) => Boolean(b.expiryDate) && b.expiryDate < todayIso;
  const sortFefo = (a: ItemBatch, b: ItemBatch) => {
    const expA = a.expiryDate || "9999-12-31";
    const expB = b.expiryDate || "9999-12-31";
    if (expA !== expB) return expA.localeCompare(expB);
    return a.receivedDate.localeCompare(b.receivedDate);
  };

  const valid = matching.filter((b) => !isExpired(b)).sort(sortFefo);
  const expired = matching.filter((b) => isExpired(b)).sort(sortFefo);
  const expiredOnlyQty = round2(expired.reduce((s, b) => s + b.qtyRemaining, 0));

  const pool = opts?.allowExpired ? [...valid, ...expired] : valid;
  const allocations: FefoAllocationItem[] = [];
  let remaining = need;

  for (const b of pool) {
    if (remaining <= 0.0001) break;
    const take = round2(Math.min(b.qtyRemaining, remaining));
    if (take <= 0) continue;
    allocations.push({ batchId: b.id, batchNo: b.batchNo, expiryDate: b.expiryDate, qty: take, unitCost: b.unitCost, expired: isExpired(b) });
    remaining = round2(remaining - take);
  }

  const allocatedQty = round2(need - remaining);
  const blockedByExpiry = remaining > 0.0001 && expiredOnlyQty > 0.0001 && !opts?.allowExpired;

  return {
    ok: !blockedByExpiry,
    allocations,
    allocatedQty,
    untrackedRemainder: round2(Math.max(0, remaining)),
    blockedByExpiry,
    expiredOnlyQty,
    earliestExpiry: valid[0]?.expiryDate || expired[0]?.expiryDate || undefined,
  };
}

export interface BatchDeductionShortage {
  batchId: string;
  batchNo?: string;
  requestedQty: number;
  availableQty: number;
  reason: "missing_batch" | "insufficient_qty" | "invalid_qty";
}

export type DeductBatchesResult =
  | { ok: true; batches: ItemBatch[] }
  | { ok: false; error: string; shortages: BatchDeductionShortage[] };

/**
 * Strictly validates and deducts FEFO batch allocations without silently clamping
 * shortages to zero or ignoring missing batch IDs.
 */
export function deductBatchesFefoChecked(
  batches: ItemBatch[],
  allocations: FefoAllocationItem[],
): DeductBatchesResult {
  if (allocations.length === 0) return { ok: true, batches };
  const dedMap = new Map<string, { qty: number; batchNo?: string }>();
  const shortages: BatchDeductionShortage[] = [];

  for (const a of allocations) {
    if (!Number.isFinite(a.qty) || a.qty < 0) {
      shortages.push({
        batchId: a.batchId,
        batchNo: a.batchNo,
        requestedQty: a.qty,
        availableQty: 0,
        reason: "invalid_qty",
      });
      continue;
    }
    if (a.qty <= 0) continue;
    const prev = dedMap.get(a.batchId);
    dedMap.set(a.batchId, {
      qty: round2((prev?.qty ?? 0) + a.qty),
      batchNo: prev?.batchNo || a.batchNo,
    });
  }

  const batchMap = new Map(batches.map((b) => [b.id, b]));
  for (const [batchId, req] of dedMap.entries()) {
    const found = batchMap.get(batchId);
    if (!found) {
      shortages.push({
        batchId,
        batchNo: req.batchNo,
        requestedQty: req.qty,
        availableQty: 0,
        reason: "missing_batch",
      });
      continue;
    }
    if (req.qty > found.qtyRemaining + 0.0001) {
      shortages.push({
        batchId,
        batchNo: found.batchNo,
        requestedQty: req.qty,
        availableQty: round2(found.qtyRemaining),
        reason: "insufficient_qty",
      });
    }
  }

  if (shortages.length > 0) {
    const first = shortages[0];
    const label = first.batchNo || first.batchId;
    const error =
      first.reason === "missing_batch"
        ? `الدفعة (${label}) غير موجودة في السجل الحالي — رُفض الخصم لمنع فقدان الدقة المخزنية.`
        : first.reason === "invalid_qty"
          ? `كمية الخصم للدفعة (${label}) غير صالحة.`
          : `رصيد الدفعة (${label}) غير كافٍ: المطلوب ${first.requestedQty} والمتاح ${first.availableQty}.`;
    return { ok: false, error, shortages };
  }

  return {
    ok: true,
    batches: batches.map((b) => {
      const req = dedMap.get(b.id);
      if (!req) return b;
      const nextQty = round2(b.qtyRemaining - req.qty);
      return { ...b, qtyRemaining: nextQty <= 0.0001 ? 0 : nextQty };
    }),
  };
}

export function deductBatchesFefo(batches: ItemBatch[], allocations: FefoAllocationItem[]): ItemBatch[] {
  const res = deductBatchesFefoChecked(batches, allocations);
  if (!res.ok) throw new Error(res.error);
  return res.batches;
}

export function deductSpecificBatchChecked(
  batches: ItemBatch[],
  batchId: string,
  qty: number,
): DeductBatchesResult {
  if (!batchId) {
    return {
      ok: false,
      error: "معرّف الدفعة مطلوب لإتمام الخصم.",
      shortages: [{ batchId: "", requestedQty: qty, availableQty: 0, reason: "missing_batch" }],
    };
  }
  if (!Number.isFinite(qty) || qty < 0) {
    return {
      ok: false,
      error: "كمية الخصم المحددة غير صالحة.",
      shortages: [{ batchId, requestedQty: qty, availableQty: 0, reason: "invalid_qty" }],
    };
  }
  const cleanQty = round2(qty);
  if (cleanQty <= 0) return { ok: true, batches };
  return deductBatchesFefoChecked(batches, [
    { batchId, batchNo: "", expiryDate: "", qty: cleanQty, unitCost: 0, expired: false },
  ]);
}

export function deductSpecificBatch(batches: ItemBatch[], batchId: string, qty: number): ItemBatch[] {
  const res = deductSpecificBatchChecked(batches, batchId, qty);
  if (!res.ok) throw new Error(res.error);
  return res.batches;
}

export function restoreBatchQty(
  batches: ItemBatch[],
  opts: { batchId?: string; itemCode: string; warehouseId: string; qty: number; unitCost: number; date: string; batchNo?: string; expiryDate?: string },
): ItemBatch[] {
  const addQty = round2(Math.max(0, opts.qty));
  if (addQty <= 0) return batches;
  if (opts.batchId && batches.some((b) => b.id === opts.batchId)) {
    return batches.map((b) => (b.id === opts.batchId ? { ...b, qtyRemaining: round2(b.qtyRemaining + addQty) } : b));
  }
  const code = opts.itemCode.trim().toUpperCase();
  const idx = batches.findIndex((b) => b.itemCode.trim().toUpperCase() === code && b.warehouseId === opts.warehouseId);
  if (idx >= 0 && !opts.batchNo && !opts.expiryDate) {
    return batches.map((b, i) => (i === idx ? { ...b, qtyRemaining: round2(b.qtyRemaining + addQty) } : b));
  }
  return [
    {
      id: makeLocalId("BAT"),
      itemCode: code,
      warehouseId: opts.warehouseId,
      batchNo: opts.batchNo?.trim() || `RET-${opts.date.replace(/-/g, "")}`,
      expiryDate: opts.expiryDate?.trim() || "",
      receivedDate: opts.date,
      qtyReceived: addQty,
      qtyRemaining: addQty,
      unitCost: round2(Math.max(0, opts.unitCost)),
    },
    ...batches,
  ];
}

// 3. Live POS Promotions & Customer Loyalty
export interface PromoCartLineInput {
  itemCode: string;
  category?: string;
  quantity: number;
  unitPrice: number;
}

export interface EvaluatedPromoLine {
  lineIndex: number;
  itemCode: string;
  promoId: string;
  promoName: string;
  discount: number;
  freeQty: number;
  /** Extra free units delivered ON TOP of billed cart line quantity (must be added to warehouse & FEFO deductions). */
  bonusFreeQty: number;
}

export function isPromoActiveOnDate(rule: PromoRule, dateIso: string): boolean {
  if (!rule.active) return false;
  if (rule.startDate && dateIso < rule.startDate) return false;
  if (rule.endDate && dateIso > rule.endDate) return false;
  return true;
}

export function evaluateCartPromotions(
  cartLines: PromoCartLineInput[],
  promos: PromoRule[],
  dateIso: string,
): {
  totalDiscount: number;
  totalBonusFreeQty: number;
  freeQtyByLine: number[];
  appliedLines: EvaluatedPromoLine[];
} {
  const activePromos = promos.filter((p) => isPromoActiveOnDate(p, dateIso));
  const freeQtyByLine = cartLines.map(() => 0);
  if (activePromos.length === 0 || cartLines.length === 0) {
    return { totalDiscount: 0, totalBonusFreeQty: 0, freeQtyByLine, appliedLines: [] };
  }
  const appliedLines: EvaluatedPromoLine[] = [];
  cartLines.forEach((line, lineIndex) => {
    const code = line.itemCode.trim().toUpperCase();
    const cat = (line.category ?? "").trim().toLowerCase();
    let best: EvaluatedPromoLine | null = null;
    for (const rule of activePromos) {
      const target = (rule.targetCode ?? "").trim();
      const matches =
        rule.scope === "all" ||
        (rule.scope === "item" && target.toUpperCase() === code) ||
        (rule.scope === "category" && cat && target.toLowerCase() === cat);
      if (!matches) continue;
      if (rule.promoType === "buy_x_get_y" && rule.bonusMode === "extra_bonus") {
        const buyX = Math.max(1, Math.floor(rule.buyX ?? 2));
        const getY = Math.max(1, Math.floor(rule.getY ?? 1));
        const bonusFreeQty = Math.floor(Math.max(0, line.quantity) / buyX) * getY;
        const impliedBenefit = round2(bonusFreeQty * Math.max(0, line.unitPrice));
        const bestBenefit = best ? best.discount + round2(best.bonusFreeQty * Math.max(0, line.unitPrice)) : 0;
        if (bonusFreeQty > 0 && (!best || impliedBenefit > bestBenefit)) {
          best = {
            lineIndex,
            itemCode: line.itemCode,
            promoId: rule.id,
            promoName: rule.name,
            discount: 0,
            freeQty: bonusFreeQty,
            bonusFreeQty,
          };
        }
        continue;
      }
      const res = computePromoDiscount({
        quantity: line.quantity, unitPrice: line.unitPrice, promoType: rule.promoType,
        percent: rule.percent, buyX: rule.buyX, getY: rule.getY,
      });
      const bestBenefit = best ? best.discount + round2(best.bonusFreeQty * Math.max(0, line.unitPrice)) : 0;
      if (res.discount > 0 && (!best || res.discount > bestBenefit)) {
        best = {
          lineIndex,
          itemCode: line.itemCode,
          promoId: rule.id,
          promoName: rule.name,
          discount: res.discount,
          freeQty: res.freeQty,
          bonusFreeQty: 0,
        };
      }
    }
    if (best) {
      appliedLines.push(best);
      freeQtyByLine[lineIndex] = best.bonusFreeQty;
    }
  });
  return {
    totalDiscount: round2(appliedLines.reduce((s, l) => s + l.discount, 0)),
    totalBonusFreeQty: round2(freeQtyByLine.reduce((s, q) => s + q, 0)),
    freeQtyByLine,
    appliedLines,
  };
}

/**
 * Computes exact COGS from FEFO batch allocations using each allocated batch's
 * actual unitCost, falling back to `fallbackUnitCost` only for untracked remainder.
 */
export function computeFefoCost(result: FefoAllocationResult, fallbackUnitCost: number): number {
  const safeFallback = Math.max(0, Number.isFinite(fallbackUnitCost) ? fallbackUnitCost : 0);
  const trackedCost = result.allocations.reduce((s, a) => s + a.qty * Math.max(0, a.unitCost), 0);
  const untrackedCost = Math.max(0, result.untrackedRemainder) * safeFallback;
  return round2(trackedCost + untrackedCost);
}

export function computeLoyaltyRedemption(
  account: CustomerLoyaltyAccount | undefined,
  requestedPoints: number,
  maxDiscountAllowed: number,
  config: LoyaltyConfig = DEFAULT_LOYALTY_CONFIG,
): { pointsToRedeem: number; discountAmount: number; error?: string } {
  if (!config.enabled || requestedPoints <= 0) return { pointsToRedeem: 0, discountAmount: 0 };
  const req = Math.floor(requestedPoints);
  const avail = Math.floor(account?.pointsBalance ?? 0);
  if (avail < config.minRedeemPoints) {
    return { pointsToRedeem: 0, discountAmount: 0, error: `الرصيد المتاح (${avail}) أقل من الحد الأدنى للاستبدال (${config.minRedeemPoints} نقطة).` };
  }
  if (req > avail) {
    return { pointsToRedeem: 0, discountAmount: 0, error: `النقاط المطلوبة (${req}) تتجاوز رصيد العميل (${avail}).` };
  }
  const pv = config.pointValue > 0 ? config.pointValue : 1;
  const maxPtsByTotal = Math.floor(Math.max(0, maxDiscountAllowed) / pv);
  const pointsToRedeem = Math.max(0, Math.min(req, maxPtsByTotal));
  return { pointsToRedeem, discountAmount: round2(pointsToRedeem * pv) };
}

export function applyLoyaltyAfterSale(
  accounts: Record<string, CustomerLoyaltyAccount>,
  params: {
    partyId: string;
    partyName: string;
    date: string;
    netSaleAmount: number;
    redeemedPoints: number;
    redeemedDiscount: number;
    entryNo?: string;
    config?: LoyaltyConfig;
  },
): { nextAccounts: Record<string, CustomerLoyaltyAccount>; earnedPoints: number } {
  const cfg = params.config ?? DEFAULT_LOYALTY_CONFIG;
  if (!cfg.enabled || !params.partyId.trim()) return { nextAccounts: accounts, earnedPoints: 0 };
  const id = params.partyId.trim();
  const prev: CustomerLoyaltyAccount = accounts[id] ?? {
    partyId: id, partyName: params.partyName.trim() || id, pointsEarned: 0, pointsRedeemed: 0, pointsBalance: 0, history: [],
  };
  const redeemed = Math.max(0, Math.min(prev.pointsBalance, Math.floor(params.redeemedPoints)));
  const earned = computeLoyaltyPoints(params.netSaleAmount, cfg.spendPerPoint);
  const nextHistory = [...prev.history];
  if (redeemed > 0) {
    nextHistory.unshift({ id: makeLocalId("LYL"), date: params.date, type: "redeem", points: redeemed, amountValue: round2(params.redeemedDiscount), entryNo: params.entryNo, note: "استبدال نقاط في فاتورة كاشير" });
  }
  if (earned > 0) {
    nextHistory.unshift({ id: makeLocalId("LYL"), date: params.date, type: "earn", points: earned, amountValue: round2(params.netSaleAmount), entryNo: params.entryNo, note: "مكافأة نقاط عن فاتورة بيع" });
  }
  return {
    nextAccounts: {
      ...accounts,
      [id]: {
        partyId: id,
        partyName: params.partyName.trim() || prev.partyName,
        pointsEarned: prev.pointsEarned + earned,
        pointsRedeemed: prev.pointsRedeemed + redeemed,
        pointsBalance: Math.max(0, prev.pointsBalance - redeemed + earned),
        history: nextHistory.slice(0, 120),
      },
    },
    earnedPoints: earned,
  };
}

// 4. Stocktake Variances, Spoilage, Sales Return & Purchase Return
export interface StocktakeVarianceLine {
  itemCode: string;
  itemName: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  unitCost: number;
}

export function buildStocktakeVarianceEntries(input: {
  date: string;
  warehouseId: string;
  baseCurrency: CurCode;
  note?: string;
  opKeyPrefix?: string;
  lines: StocktakeVarianceLine[];
}): {
  /** Single atomic balanced entry covering BOTH shortage & surplus variances together. */
  combinedEntry: EntryInput | null;
  shortageEntry: EntryInput | null;
  surplusEntry: EntryInput | null;
  shortageLines: { itemCode: string; diffQty: number; value: number }[];
  surplusLines: { itemCode: string; diffQty: number; value: number }[];
} {
  const shortageLines: { itemCode: string; itemName: string; unit: string; diffQty: number; unitCost: number; value: number }[] = [];
  const surplusLines: { itemCode: string; itemName: string; unit: string; diffQty: number; unitCost: number; value: number }[] = [];

  for (const l of input.lines) {
    const diff = round2(l.countedQty - l.systemQty);
    if (Math.abs(diff) <= 0.0001) continue;
    const cost = Math.max(0, l.unitCost);
    if (diff < 0) {
      const absQty = round2(Math.abs(diff));
      shortageLines.push({ itemCode: l.itemCode.trim().toUpperCase(), itemName: l.itemName, unit: l.unit || "حبة", diffQty: absQty, unitCost: cost, value: round2(absQty * cost) });
    } else {
      surplusLines.push({ itemCode: l.itemCode.trim().toUpperCase(), itemName: l.itemName, unit: l.unit || "حبة", diffQty: diff, unitCost: cost, value: round2(diff * cost) });
    }
  }

  const prefix = input.opKeyPrefix?.trim() || makeLocalId("STK");
  const noteSuffix = input.note?.trim() ? ` — ${input.note.trim()}` : "";

  let shortageEntry: EntryInput | null = null;
  const shortageTotal = round2(shortageLines.reduce((s, r) => s + r.value, 0));
  if (shortageLines.length > 0 && shortageTotal > 0) {
    const desc = `تسوية عجز جرد مخزني (${shortageLines.length} أصناف)${noteSuffix}`;
    shortageEntry = {
      date: input.date, type: "adjustment", cur: input.baseCurrency, rate: 1, auto: true, opKey: `${prefix}-SHORT`, desc,
      lines: [{ acc: "5210", dr: shortageTotal, cr: 0, memo: desc }, { acc: "1131", dr: 0, cr: shortageTotal, memo: desc }],
      document: {
        kind: "stockOut", partyId: "", partyName: "تسوية عجز جرد", paidAmount: 0, dueAmount: 0, warehouseId: input.warehouseId,
        note: input.note?.trim() || undefined,
        lines: shortageLines.map((r) => ({ itemCode: r.itemCode, itemName: r.itemName, unit: r.unit, quantity: r.diffQty, unitPrice: r.unitCost, lineTotal: r.value, costTotal: r.value, direction: "out" as const })),
      },
    };
  }

  let surplusEntry: EntryInput | null = null;
  const surplusTotal = round2(surplusLines.reduce((s, r) => s + r.value, 0));
  if (surplusLines.length > 0 && surplusTotal > 0) {
    const desc = `تسوية فائض جرد مخزني (${surplusLines.length} أصناف)${noteSuffix}`;
    surplusEntry = {
      date: input.date, type: "adjustment", cur: input.baseCurrency, rate: 1, auto: true, opKey: `${prefix}-SURP`, desc,
      lines: [{ acc: "1131", dr: surplusTotal, cr: 0, memo: desc }, { acc: "4202", dr: 0, cr: surplusTotal, memo: desc }],
      document: {
        kind: "stockIn", partyId: "", partyName: "تسوية فائض جرد", paidAmount: 0, dueAmount: 0, warehouseId: input.warehouseId,
        note: input.note?.trim() || undefined,
        lines: surplusLines.map((r) => ({ itemCode: r.itemCode, itemName: r.itemName, unit: r.unit, quantity: r.diffQty, unitPrice: r.unitCost, lineTotal: r.value, costTotal: r.value, direction: "in" as const })),
      },
    };
  }

  let combinedEntry: EntryInput | null = null;
  if (shortageEntry && surplusEntry) {
    const totalCount = shortageLines.length + surplusLines.length;
    const desc = `تسوية جرد مخزني موحدة (${shortageLines.length} عجز · ${surplusLines.length} فائض)${noteSuffix}`;
    combinedEntry = {
      date: input.date,
      type: "adjustment",
      cur: input.baseCurrency,
      rate: 1,
      auto: true,
      opKey: `${prefix}-COMB`,
      desc,
      lines: [
        { acc: "5210", dr: shortageTotal, cr: 0, memo: `عجز جرد (${shortageLines.length} أصناف)` },
        { acc: "1131", dr: 0, cr: shortageTotal, memo: `تخفيض مخزون لعجز جرد` },
        { acc: "1131", dr: surplusTotal, cr: 0, memo: `زيادة مخزون لفائض جرد` },
        { acc: "4202", dr: 0, cr: surplusTotal, memo: `فائض جرد (${surplusLines.length} أصناف)` },
      ],
      document: {
        kind: "stockIn",
        partyId: "",
        partyName: `تسوية جرد شاملة (${totalCount} أصناف)`,
        paidAmount: 0,
        dueAmount: 0,
        warehouseId: input.warehouseId,
        note: input.note?.trim() || undefined,
        lines: [
          ...shortageLines.map((r) => ({
            itemCode: r.itemCode, itemName: r.itemName, unit: r.unit, quantity: r.diffQty,
            unitPrice: r.unitCost, lineTotal: r.value, costTotal: r.value, direction: "out" as const,
          })),
          ...surplusLines.map((r) => ({
            itemCode: r.itemCode, itemName: r.itemName, unit: r.unit, quantity: r.diffQty,
            unitPrice: r.unitCost, lineTotal: r.value, costTotal: r.value, direction: "in" as const,
          })),
        ],
      },
    };
  } else {
    combinedEntry = shortageEntry ?? surplusEntry;
  }

  return {
    combinedEntry,
    shortageEntry,
    surplusEntry,
    shortageLines: shortageLines.map(({ itemCode, diffQty, value }) => ({ itemCode, diffQty, value })),
    surplusLines: surplusLines.map(({ itemCode, diffQty, value }) => ({ itemCode, diffQty, value })),
  };
}

export interface StocktakeBatchMismatch {
  itemCode: string;
  itemName: string;
  systemQty: number;
  batchQty: number;
  countedQty: number;
  /** systemQty - batchQty (non-zero means tracked batches drifted from ledger balance). */
  trackingDiff: number;
  /** Uncovered shortage amount when shortage exceeds available tracked batch total. */
  shortageUncovered: number;
}

/**
 * Detects ANY tracking drift between ledger warehouse balance and tracked FEFO
 * batch totals BEFORE posting a stocktake entry so mismatches are never passed silently.
 */
export function validateStocktakeBatchAlignment(
  batches: ItemBatch[],
  warehouseId: string,
  lines: StocktakeVarianceLine[],
): { ok: true; mismatches: [] } | { ok: false; mismatches: StocktakeBatchMismatch[] } {
  const mismatches: StocktakeBatchMismatch[] = [];
  for (const l of lines) {
    const code = l.itemCode.trim().toUpperCase();
    const itemBatches = batches.filter(
      (b) => b.itemCode.trim().toUpperCase() === code && b.warehouseId === warehouseId,
    );
    if (itemBatches.length === 0) continue;
    const batchQty = round2(itemBatches.reduce((s, b) => s + Math.max(0, b.qtyRemaining), 0));
    const trackingDiff = round2(l.systemQty - batchQty);
    const shortage = Math.max(0, round2(l.systemQty - l.countedQty));
    const shortageUncovered = shortage > batchQty + 0.0001 ? round2(shortage - batchQty) : 0;
    if (Math.abs(trackingDiff) > 0.0001 || shortageUncovered > 0.0001) {
      mismatches.push({
        itemCode: code,
        itemName: l.itemName,
        systemQty: round2(l.systemQty),
        batchQty,
        countedQty: round2(l.countedQty),
        trackingDiff,
        shortageUncovered,
      });
    }
  }
  if (mismatches.length > 0) return { ok: false, mismatches };
  return { ok: true, mismatches: [] };
}

/**
 * Applies physical stocktake variances (both shortages and surpluses) to batch
 * records so remaining batch quantities stay aligned with counted stock.
 * Throws if a tracked item has an uncovered shortage unless explicit reconciliation
 * targets (`reconcileBatchToCounted`) are supplied.
 */
export function applyStocktakeToBatches(
  batches: ItemBatch[],
  params: {
    warehouseId: string;
    date: string;
    shortageLines: { itemCode: string; diffQty: number }[];
    surplusLines: { itemCode: string; diffQty: number }[];
    items: Item[];
    reconcileBatchToCounted?: Array<{ itemCode: string; countedQty: number; unitCost: number }>;
  },
): ItemBatch[] {
  let next = batches;
  const reconciledCodes = new Set<string>();
  if (params.reconcileBatchToCounted && params.reconcileBatchToCounted.length > 0) {
    // Explicit user-approved reconciliation: bring tracked batches for mismatched items
    // EXACTLY to countedQty, then continue applying normal shortage/surplus lines for all other items.
    for (const target of params.reconcileBatchToCounted) {
      const code = target.itemCode.trim().toUpperCase();
      const currentBatches = next.filter(
        (b) => b.itemCode.trim().toUpperCase() === code && b.warehouseId === params.warehouseId,
      );
      if (currentBatches.length === 0) continue;
      reconciledCodes.add(code);
      const curTotal = round2(currentBatches.reduce((s, b) => s + Math.max(0, b.qtyRemaining), 0));
      const desired = round2(Math.max(0, target.countedQty));
      const delta = round2(desired - curTotal);
      if (Math.abs(delta) <= 0.0001) continue;
      if (delta < 0) {
        const alloc = allocateFefoBatches(next, code, params.warehouseId, Math.abs(delta), params.date, { allowExpired: true });
        if (alloc.untrackedRemainder > 0.0001) {
          throw new Error(`تعذر تسوية فرق التتبع للصنف ${code}: المتبقي المطلوب خصمه (${alloc.untrackedRemainder}) غير متاح في الدفعات.`);
        }
        next = deductBatchesFefo(next, alloc.allocations);
      } else {
        next = restoreBatchQty(next, {
          itemCode: code,
          warehouseId: params.warehouseId,
          qty: delta,
          unitCost: target.unitCost,
          date: params.date,
          batchNo: `STK-TRK-${params.date.replace(/-/g, "")}`,
        });
      }
    }
  }

  for (const s of params.shortageLines) {
    if (s.diffQty <= 0.0001) continue;
    const code = s.itemCode.trim().toUpperCase();
    if (reconciledCodes.has(code)) continue;
    const hasBatches = next.some(
      (b) => b.itemCode.trim().toUpperCase() === code && b.warehouseId === params.warehouseId,
    );
    if (!hasBatches) continue;
    const alloc = allocateFefoBatches(next, code, params.warehouseId, s.diffQty, params.date, { allowExpired: true });
    if (alloc.untrackedRemainder > 0.0001) {
      throw new Error(
        `فرق تتبع غير معالج للصنف (${code}): عجز الجرد (${s.diffQty}) يتجاوز مجموع الدفعات المتاحة (${alloc.allocatedQty}). عالج فرق التتبع صراحةً قبل الترحيل.`,
      );
    }
    if (alloc.allocations.length > 0) {
      next = deductBatchesFefo(next, alloc.allocations);
    }
  }
  for (const s of params.surplusLines) {
    if (s.diffQty <= 0.0001) continue;
    const code = s.itemCode.trim().toUpperCase();
    if (reconciledCodes.has(code)) continue;
    const it = params.items.find((i) => i.code.trim().toUpperCase() === code);
    next = restoreBatchQty(next, {
      itemCode: s.itemCode,
      warehouseId: params.warehouseId,
      qty: s.diffQty,
      unitCost: it?.cost ?? 0,
      date: params.date,
      batchNo: `STK-${params.date.replace(/-/g, "")}`,
    });
  }
  return next;
}

/** Unified durable pending-op payload for RetailSupplyCyclePanel operations (purchase, spoilage, stocktake, returns). */
export type RetailPendingPayload =
  | {
      kind: "purchase";
      opKey: string;
      opCreatedAt: string;
      entryNo?: string;
      batchesToAdd: ItemBatch[];
      logRecord: PurchaseReceiptLog;
    }
  | {
      kind: "spoilage";
      opKey: string;
      opCreatedAt: string;
      batchId: string;
      batchNo?: string;
      qty: number;
    }
  | {
      kind: "stocktake";
      opKey: string;
      opCreatedAt: string;
      warehouseId: string;
      date: string;
      shortageLines: { itemCode: string; diffQty: number }[];
      surplusLines: { itemCode: string; diffQty: number }[];
      itemsSnapshot: Array<Pick<Item, "code" | "name" | "unit" | "cost" | "price" | "stock" | "reorder" | "sold" | "prevSold" | "active" | "barcode">>;
      reconcileBatchToCounted?: Array<{ itemCode: string; countedQty: number; unitCost: number }>;
    }
  | {
      kind: "sales_return";
      opKey: string;
      opCreatedAt: string;
      batchId?: string;
      itemCode: string;
      warehouseId: string;
      qty: number;
      unitCost: number;
      date: string;
      batchNo?: string;
      originalEntryId?: string;
    }
  | {
      kind: "purchase_return";
      opKey: string;
      opCreatedAt: string;
      batchId?: string;
      batchNo?: string;
      qty: number;
    };

export function applyRetailPendingDelta(
  state: RetailCycleState,
  payload: RetailPendingPayload,
  opts?: { nowIso?: string; maxAppliedKeys?: number },
): {
  state: RetailCycleState;
  alreadyApplied: boolean;
  blockedByEviction?: boolean;
  error?: string;
} {
  const opKey = payload.opKey.trim();
  const status = checkOpKeyLedger(state, opKey, payload.opCreatedAt);
  if (status === "applied") {
    return { state, alreadyApplied: true };
  }
  if (status === "evicted_unknown") {
    return {
      state,
      alreadyApplied: false,
      blockedByEviction: true,
      error: "تجاوزت هذه العملية نافذة المفاتيح المحتفظ بها محلياً؛ أُوقفت إعادة التطبيق التلقائي لمنع التكرار.",
    };
  }

  let nextBatches = state.batches;
  let nextPurchases = state.purchases;
  const batchDeltas: Array<{ batchId: string; delta: number }> = [];

  if (payload.kind === "purchase") {
    const stamped = payload.batchesToAdd.map((b) => ({
      ...b,
      ...(payload.entryNo ? { entryNo: payload.entryNo } : {}),
      opKey,
    }));
    const existingIds = new Set(nextBatches.map((b) => b.id));
    const uniqueNew = stamped.filter((b) => !existingIds.has(b.id));
    nextBatches = [...uniqueNew, ...nextBatches];
    const logItem = payload.entryNo ? { ...payload.logRecord, entryNo: payload.entryNo, opKey } : { ...payload.logRecord, opKey };
    nextPurchases = [logItem, ...nextPurchases.filter((p) => (p.opKey?.trim() || p.id) !== (logItem.opKey?.trim() || logItem.id))].slice(0, 200);
  } else if (payload.kind === "spoilage") {
    const ded = deductSpecificBatchChecked(nextBatches, payload.batchId, payload.qty);
    if (!ded.ok) return { state, alreadyApplied: false, error: ded.error };
    nextBatches = ded.batches;
    batchDeltas.push({ batchId: payload.batchId, delta: round2(-payload.qty) });
  } else if (payload.kind === "stocktake") {
    const prevMap = new Map(nextBatches.map((b) => [b.id, b.qtyRemaining]));
    try {
      nextBatches = applyStocktakeToBatches(nextBatches, {
        warehouseId: payload.warehouseId,
        date: payload.date,
        shortageLines: payload.shortageLines,
        surplusLines: payload.surplusLines,
        items: payload.itemsSnapshot,
        reconcileBatchToCounted: payload.reconcileBatchToCounted,
      });
    } catch (err) {
      return {
        state,
        alreadyApplied: false,
        error: err instanceof Error ? err.message : "تعذر تحديث دفعات الجرد.",
      };
    }
    for (const b of nextBatches) {
      const prev = prevMap.get(b.id);
      if (prev !== undefined) {
        const diff = round2(b.qtyRemaining - prev);
        if (Math.abs(diff) > 0.0001) batchDeltas.push({ batchId: b.id, delta: diff });
      }
    }
  } else if (payload.kind === "sales_return") {
    const prevMap = new Map(nextBatches.map((b) => [b.id, b.qtyRemaining]));
    nextBatches = restoreBatchQty(nextBatches, {
      batchId: payload.batchId,
      itemCode: payload.itemCode,
      warehouseId: payload.warehouseId,
      qty: payload.qty,
      unitCost: payload.unitCost,
      date: payload.date,
      batchNo: payload.batchNo,
    });
    for (const b of nextBatches) {
      const prev = prevMap.get(b.id);
      if (prev !== undefined) {
        const diff = round2(b.qtyRemaining - prev);
        if (Math.abs(diff) > 0.0001) batchDeltas.push({ batchId: b.id, delta: diff });
      }
    }
  } else if (payload.kind === "purchase_return" && payload.batchId) {
    const ded = deductSpecificBatchChecked(nextBatches, payload.batchId, payload.qty);
    if (!ded.ok) return { state, alreadyApplied: false, error: ded.error };
    nextBatches = ded.batches;
    batchDeltas.push({ batchId: payload.batchId, delta: round2(-payload.qty) });
  }

  const stamp =
    payload.opCreatedAt && Number.isFinite(Date.parse(payload.opCreatedAt))
      ? payload.opCreatedAt
      : opts?.nowIso ?? new Date().toISOString();
  const ledger = normalizeAppliedOpLedger({
    keys: opKey ? [...(state.appliedOpKeys ?? []), opKey] : state.appliedOpKeys,
    timestamps: opKey
      ? { ...(state.appliedOpKeyTimestamps ?? {}), [opKey]: stamp }
      : state.appliedOpKeyTimestamps,
    deltas:
      opKey && batchDeltas.length > 0
        ? { ...(state.appliedOpDeltas ?? {}), [opKey]: batchDeltas }
        : state.appliedOpDeltas,
    cutoffAt: state.appliedOpKeyCutoffAt,
    limit: opts?.maxAppliedKeys ?? MAX_APPLIED_OP_KEYS,
    fallbackNowIso: stamp,
  });
  return {
    state: {
      ...state,
      batches: nextBatches,
      purchases: nextPurchases,
      ...ledger,
    },
    alreadyApplied: false,
  };
}

export function commitRetailPendingOpWithOpKey(
  scopeId: string,
  payload: RetailPendingPayload,
  opts?: { storage?: RetailStorageLike | null; deviceId?: string; nowIso?: string; maxAppliedKeys?: number },
): {
  ok: boolean;
  alreadyApplied: boolean;
  state?: RetailCycleState;
  reason: "ok" | "already_applied" | "corrupt_blocked" | "storage_error" | "conflict" | "opkey_evicted" | "validation_error";
  error?: string;
} {
  const load = loadRetailCycleStateSafe(scopeId, opts?.storage);
  if (load.status === "corrupt_blocked") {
    return {
      ok: false,
      alreadyApplied: false,
      reason: "corrupt_blocked",
      error: "سجل الدفعات/العروض المحلي تالف؛ أُوقفت الكتابة لحماية البيانات القديمة.",
    };
  }
  const first = applyRetailPendingDelta(load.state, payload, {
    nowIso: opts?.nowIso,
    maxAppliedKeys: opts?.maxAppliedKeys,
  });
  if (first.alreadyApplied) {
    return { ok: true, alreadyApplied: true, state: load.state, reason: "already_applied" };
  }
  if (first.blockedByEviction) {
    return { ok: false, alreadyApplied: false, reason: "opkey_evicted", error: first.error };
  }
  if (first.error) {
    return { ok: false, alreadyApplied: false, reason: "validation_error", error: first.error };
  }
  const saveRes = saveRetailCycleStateChecked(scopeId, first.state, {
    expectedRevision: load.status === "ok" ? load.revision : undefined,
    storage: opts?.storage,
    deviceId: opts?.deviceId,
    nowIso: opts?.nowIso,
  });
  if (saveRes.ok && saveRes.state) {
    return { ok: true, alreadyApplied: false, state: saveRes.state, reason: "ok" };
  }
  if (saveRes.reason === "conflict" && saveRes.latestState) {
    const retry = applyRetailPendingDelta(saveRes.latestState, payload, {
      nowIso: opts?.nowIso,
      maxAppliedKeys: opts?.maxAppliedKeys,
    });
    if (retry.alreadyApplied) {
      return { ok: true, alreadyApplied: true, state: saveRes.latestState, reason: "already_applied" };
    }
    if (retry.blockedByEviction) {
      return { ok: false, alreadyApplied: false, reason: "opkey_evicted", error: retry.error };
    }
    if (retry.error) {
      return { ok: false, alreadyApplied: false, reason: "validation_error", error: retry.error };
    }
    const retrySave = saveRetailCycleStateChecked(scopeId, retry.state, {
      expectedRevision: saveRes.currentRevision,
      storage: opts?.storage,
      deviceId: opts?.deviceId,
      nowIso: opts?.nowIso,
    });
    if (retrySave.ok && retrySave.state) {
      return { ok: true, alreadyApplied: false, state: retrySave.state, reason: "ok" };
    }
    return {
      ok: false,
      alreadyApplied: false,
      reason: retrySave.reason,
      error: retrySave.error ?? "تعذر حفظ تحديث الدفعات بعد التعارض.",
    };
  }
  return {
    ok: false,
    alreadyApplied: false,
    reason: saveRes.reason,
    error: saveRes.error ?? "تعذر حفظ تحديث الدفعات محلياً.",
  };
}

/** Returns remaining returnable quantity for an item against a specific original posted sale invoice. */
export function computeRemainingReturnableQty(
  entries: JEntry[],
  originalEntryId: string,
  itemCode: string,
): number {
  const code = itemCode.trim().toUpperCase();
  const orig = entries.find((e) => e.id === originalEntryId && e.status === "posted" && !e.reversedBy);
  if (!orig || !orig.document || orig.document.kind !== "sale") return 0;
  const soldQty = round2(
    orig.document.lines
      .filter((l) => l.itemCode.trim().toUpperCase() === code)
      .reduce((s, l) => s + l.quantity, 0),
  );
  const alreadyReturned = round2(
    entries
      .filter((e) => e.status === "posted" && !e.reversedBy && e.document?.kind === "salesReturn" && e.document.originalEntryId === originalEntryId)
      .flatMap((e) => e.document?.lines ?? [])
      .filter((l) => l.itemCode.trim().toUpperCase() === code)
      .reduce((s, l) => s + l.quantity, 0),
  );
  return round2(Math.max(0, soldQty - alreadyReturned));
}

/** Returns remaining returnable quantity for a SPECIFIC batch allocation on the original sale invoice. */
export function computeRemainingReturnableQtyForBatch(
  entries: JEntry[],
  originalEntryId: string,
  itemCode: string,
  batchId: string,
): number | null {
  const code = itemCode.trim().toUpperCase();
  const orig = entries.find((e) => e.id === originalEntryId && e.status === "posted" && !e.reversedBy);
  if (!orig || !orig.document || orig.document.kind !== "sale") return null;
  const allocs = orig.document.lines
    .filter((l) => l.itemCode.trim().toUpperCase() === code)
    .flatMap((l) => l.batchAllocations ?? [])
    .filter((a) => a.batchId === batchId);
  if (allocs.length === 0) return null;
  const soldInBatch = round2(allocs.reduce((s, a) => s + a.qty, 0));
  const returnedInBatch = round2(
    entries
      .filter((e) => e.status === "posted" && !e.reversedBy && e.document?.kind === "salesReturn" && e.document.originalEntryId === originalEntryId)
      .flatMap((e) => e.document?.lines ?? [])
      .filter((l) => l.itemCode.trim().toUpperCase() === code && (l.batchId === batchId))
      .reduce((s, l) => s + l.quantity, 0),
  );
  return round2(Math.max(0, soldInBatch - returnedInBatch));
}

export interface OverReturnViolation {
  originalEntryId: string;
  originalEntryNo: string;
  itemCode: string;
  batchId?: string;
  soldQty: number;
  returnedQty: number;
  excessQty: number;
}

/**
 * Audits posted sales returns across combined entries (e.g. after merging two offline
 * devices) to detect duplicate/over-returns against any original invoice or batch.
 */
export function detectOverReturnedSales(entries: JEntry[]): OverReturnViolation[] {
  const violations: OverReturnViolation[] = [];
  const postedSales = entries.filter((e) => e.status === "posted" && !e.reversedBy && e.document?.kind === "sale");
  const activeReturns = entries.filter(
    (e) => e.status === "posted" && !e.reversedBy && e.document?.kind === "salesReturn" && Boolean(e.document.originalEntryId),
  );

  for (const sale of postedSales) {
    const relReturns = activeReturns.filter((r) => r.document?.originalEntryId === sale.id);
    if (relReturns.length === 0) continue;
    const soldByItem = new Map<string, number>();
    const soldByItemBatch = new Map<string, number>();
    for (const l of sale.document?.lines ?? []) {
      const code = l.itemCode.trim().toUpperCase();
      soldByItem.set(code, round2((soldByItem.get(code) ?? 0) + l.quantity));
      for (const a of l.batchAllocations ?? []) {
        const bk = `${code}|${a.batchId}`;
        soldByItemBatch.set(bk, round2((soldByItemBatch.get(bk) ?? 0) + a.qty));
      }
    }
    const retByItem = new Map<string, number>();
    const retByItemBatch = new Map<string, number>();
    for (const r of relReturns) {
      for (const l of r.document?.lines ?? []) {
        const code = l.itemCode.trim().toUpperCase();
        retByItem.set(code, round2((retByItem.get(code) ?? 0) + l.quantity));
        if (l.batchId) {
          const bk = `${code}|${l.batchId}`;
          retByItemBatch.set(bk, round2((retByItemBatch.get(bk) ?? 0) + l.quantity));
        }
      }
    }
    for (const [code, retQty] of retByItem.entries()) {
      const soldQty = soldByItem.get(code) ?? 0;
      if (retQty > soldQty + 0.0001) {
        violations.push({
          originalEntryId: sale.id,
          originalEntryNo: sale.no,
          itemCode: code,
          soldQty,
          returnedQty: retQty,
          excessQty: round2(retQty - soldQty),
        });
      }
    }
    for (const [bk, retQty] of retByItemBatch.entries()) {
      const soldQty = soldByItemBatch.get(bk);
      if (soldQty !== undefined && retQty > soldQty + 0.0001) {
        const [itemCode, batchId] = bk.split("|");
        violations.push({
          originalEntryId: sale.id,
          originalEntryNo: sale.no,
          itemCode,
          batchId,
          soldQty,
          returnedQty: retQty,
          excessQty: round2(retQty - soldQty),
        });
      }
    }
  }
  return violations;
}

/**
 * Validates deduplicated entries from local and remote devices BEFORE applying
 * a merge locally or pushing to the cloud, blocking commit on any over-return.
 */
export function validateMergeEntriesNoOverReturns(
  localEntries: JEntry[],
  remoteEntries: JEntry[],
):
  | { ok: true; violations: [] }
  | { ok: false; violations: OverReturnViolation[]; error: string } {
  const combined = new Map<string, JEntry>();
  for (const e of remoteEntries) {
    combined.set(e.opKey?.trim() || e.id, e);
  }
  for (const e of localEntries) {
    const key = e.opKey?.trim() || e.id;
    if (!combined.has(key)) combined.set(key, e);
  }
  const violations = detectOverReturnedSales(Array.from(combined.values()));
  if (violations.length === 0) return { ok: true, violations: [] };
  const first = violations[0];
  const batchHint = first.batchId ? ` (دفعة ${first.batchId})` : "";
  return {
    ok: false,
    violations,
    error: `أُوقف الدمج والرفع قبل الاعتماد: تم رصد ${violations.length} مخالفة مرتجعات زائدة/مكررة بين الجهازين (أبرزها الفاتورة #${first.originalEntryNo} للصنف ${first.itemCode}${batchHint}: مباع ${first.soldQty}، مرتجع ${first.returnedQty}، زيادة ${first.excessQty}). عالج/اعكس المرتجع الزائد أولاً ثم أعد الدمج.`,
  };
}

/** Lists batch allocations recorded on the original sale entry for a given item. */
export function listOriginalSaleBatches(
  entry: JEntry | undefined,
  itemCode: string,
): { batchId: string; batchNo: string; qty: number; unitCost: number }[] {
  if (!entry?.document || entry.document.kind !== "sale") return [];
  const code = itemCode.trim().toUpperCase();
  return entry.document.lines
    .filter((l) => l.itemCode.trim().toUpperCase() === code)
    .flatMap((l) => l.batchAllocations ?? []);
}

/** Validates explicit batch selection and remaining quantity before posting a purchase return. */
export function validatePurchaseReturnBatch(
  batches: ItemBatch[],
  params: { itemCode: string; warehouseId: string; batchId?: string; qty: number },
): { ok: true; batch: ItemBatch | null } | { ok: false; error: string } {
  const code = params.itemCode.trim().toUpperCase();
  const activeForItem = batches.filter(
    (b) => b.itemCode.trim().toUpperCase() === code && b.warehouseId === params.warehouseId && b.qtyRemaining > 0.0001,
  );
  if (activeForItem.length === 0) {
    return { ok: true, batch: null };
  }
  if (!params.batchId?.trim()) {
    return { ok: false, error: "اختر الدفعة المحددة المراد إرجاعها للمورد قبل ترحيل مرتجع المشتريات." };
  }
  const picked = activeForItem.find((b) => b.id === params.batchId);
  if (!picked) {
    return { ok: false, error: "الدفعة المحددة غير موجودة أو رصيدها صفر في هذا المستودع." };
  }
  if (params.qty > picked.qtyRemaining + 0.0001) {
    return { ok: false, error: `الكمية المرتجعة (${params.qty}) تتجاوز الرصيد المتاح في الدفعة ${picked.batchNo} (${picked.qtyRemaining}).` };
  }
  return { ok: true, batch: picked };
}

export function buildSpoilageWriteOffEntry(input: {
  date: string; warehouseId: string; itemCode: string; itemName: string; unit: string;
  quantity: number; unitCost: number; reason: string; batchNo?: string; baseCurrency: CurCode; opKey?: string;
}): EntryInput | null {
  const qty = round2(Math.max(0, input.quantity));
  const cost = round2(Math.max(0, input.unitCost));
  const total = round2(qty * cost);
  if (total <= 0) return null;
  const code = input.itemCode.trim().toUpperCase();
  const batchHint = input.batchNo?.trim() ? ` [دفعة: ${input.batchNo.trim()}]` : "";
  const desc = `إتلاف وشطب بضاعة: ${input.itemName} (${qty} ${input.unit})${batchHint} — ${input.reason || "تالف / منتهي"}`;
  return {
    date: input.date, type: "adjustment", cur: input.baseCurrency, rate: 1, auto: true,
    opKey: input.opKey?.trim() || makeLocalId("SPL-OP"), desc,
    lines: [{ acc: "5210", dr: total, cr: 0, memo: desc }, { acc: "1131", dr: 0, cr: total, memo: desc }],
    document: {
      kind: "stockOut", partyId: "", partyName: "تسوية تالف ومنتهي الصلاحية", paidAmount: 0, dueAmount: 0, warehouseId: input.warehouseId,
      note: input.reason || undefined,
      lines: [{ itemCode: code, itemName: input.itemName, unit: input.unit || "حبة", quantity: qty, unitPrice: cost, lineTotal: total, costTotal: total }],
    },
  };
}

export function buildSalesReturnEntry(input: {
  date: string; warehouseId: string; partyId?: string; partyName?: string; itemCode: string; itemName: string; unit: string;
  quantity: number; unitPrice: number; unitCost: number; taxRate?: number; refundMode: "cash" | "credit";
  settlementAccount?: string; reason?: string; baseCurrency: CurCode; opKey?: string;
  originalEntryId?: string; originalEntryNo?: string; batchId?: string; batchNo?: string;
  remainingReturnableQty?: number;
}): EntryInput | null {
  const qty = round2(Math.max(0, input.quantity));
  if (input.remainingReturnableQty !== undefined && qty > input.remainingReturnableQty + 0.0001) {
    return null;
  }
  const price = round2(Math.max(0, input.unitPrice));
  const cost = round2(Math.max(0, input.unitCost));
  const netRevenue = round2(qty * price);
  if (qty <= 0 || netRevenue <= 0) return null;
  const taxPct = Math.max(0, Math.min(100, input.taxRate ?? 0));
  const taxAmount = round2((netRevenue * taxPct) / 100);
  const totalRefund = round2(netRevenue + taxAmount);
  const cogsTotal = round2(qty * cost);
  const settlementAcc = input.settlementAccount?.trim() || "1101";
  const code = input.itemCode.trim().toUpperCase();
  const isCredit = input.refundMode === "credit" && Boolean(input.partyId?.trim());
  const refHint = input.originalEntryNo?.trim() ? ` [فاتورة: ${input.originalEntryNo.trim()}]` : "";
  const batchHint = input.batchNo?.trim() ? ` [دفعة: ${input.batchNo.trim()}]` : "";
  const desc = `مرتجع مبيعات: ${input.itemName} (${qty} ${input.unit})${refHint}${batchHint}${input.partyName ? ` — ${input.partyName}` : ""}`;

  const lines: EntryInput["lines"] = [{ acc: "4102", dr: netRevenue, cr: 0, memo: desc }];
  if (taxAmount > 0) lines.push({ acc: "2103", dr: taxAmount, cr: 0, memo: `عكس ضريبة مبيعات (${taxPct}%)` });
  lines.push(
    isCredit
      ? { acc: "1121", dr: 0, cr: totalRefund, party: input.partyId!.trim(), memo: `تخفيض ذمة عميل — ${input.partyName || input.partyId}` }
      : { acc: settlementAcc, dr: 0, cr: totalRefund, memo: "رد نقدي لمرتجع مبيعات" },
  );
  if (cogsTotal > 0) {
    lines.push({ acc: "1131", dr: cogsTotal, cr: 0, memo: `إرجاع بضاعة للمخزون — ${input.itemName}${batchHint}` });
    lines.push({ acc: "5101", dr: 0, cr: cogsTotal, memo: `عكس تكلفة بضاعة مباعة — ${input.itemName}` });
  }

  return {
    date: input.date, type: "return", cur: input.baseCurrency, rate: 1, auto: true,
    opKey: input.opKey?.trim() || makeLocalId("SRT-OP"), desc, lines,
    document: {
      kind: "salesReturn", partyId: isCredit ? input.partyId!.trim() : (input.partyId?.trim() || ""),
      partyName: input.partyName?.trim() || "عميل نقدي",
      paidAmount: isCredit ? 0 : totalRefund, dueAmount: isCredit ? totalRefund : 0,
      settlementAccount: settlementAcc, warehouseId: input.warehouseId,
      ...(input.originalEntryId?.trim() ? { originalEntryId: input.originalEntryId.trim() } : {}),
      ...(input.originalEntryNo?.trim() ? { originalEntryNo: input.originalEntryNo.trim() } : {}),
      ...(input.batchId?.trim() ? { batchId: input.batchId.trim() } : {}),
      ...(input.batchNo?.trim() ? { batchNo: input.batchNo.trim() } : {}),
      subtotal: netRevenue, taxRate: taxPct, taxAmount, note: input.reason?.trim() || undefined,
      lines: [{
        itemCode: code, itemName: input.itemName, unit: input.unit || "حبة", quantity: qty, unitPrice: price,
        lineTotal: netRevenue, costTotal: cogsTotal,
        ...(input.batchId?.trim() ? { batchId: input.batchId.trim() } : {}),
        ...(input.batchNo?.trim() ? { batchNo: input.batchNo.trim() } : {}),
      }],
    },
  };
}

export function buildPurchaseReturnEntry(input: {
  date: string; warehouseId: string; supplierId?: string; supplierName?: string; itemCode: string; itemName: string; unit: string;
  quantity: number; unitCost: number; taxRate?: number; refundMode: "cash" | "credit";
  settlementAccount?: string; reason?: string; baseCurrency: CurCode; opKey?: string;
  batchId?: string; batchNo?: string; originalEntryId?: string; originalEntryNo?: string;
}): EntryInput | null {
  const qty = round2(Math.max(0, input.quantity));
  const cost = round2(Math.max(0, input.unitCost));
  const netCost = round2(qty * cost);
  if (qty <= 0 || netCost <= 0) return null;
  const taxPct = Math.max(0, Math.min(100, input.taxRate ?? 0));
  const taxAmount = round2((netCost * taxPct) / 100);
  const totalRefund = round2(netCost + taxAmount);
  const settlementAcc = input.settlementAccount?.trim() || "1101";
  const code = input.itemCode.trim().toUpperCase();
  const isCredit = input.refundMode === "credit" && Boolean(input.supplierId?.trim());
  const batchHint = input.batchNo?.trim() ? ` [دفعة: ${input.batchNo.trim()}]` : "";
  const desc = `مرتجع مشتريات: ${input.itemName} (${qty} ${input.unit})${batchHint}${input.supplierName ? ` — ${input.supplierName}` : ""}`;

  const lines: EntryInput["lines"] = [
    isCredit
      ? { acc: "2101", dr: totalRefund, cr: 0, party: input.supplierId!.trim(), memo: `تخفيض ذمة مورد — ${input.supplierName || input.supplierId}` }
      : { acc: settlementAcc, dr: totalRefund, cr: 0, memo: "استرداد نقدي من مورد" },
    { acc: "1131", dr: 0, cr: netCost, memo: `إخراج بضاعة مرتجعة للمورد — ${input.itemName}${batchHint}` },
  ];
  if (taxAmount > 0) lines.push({ acc: "2103", dr: 0, cr: taxAmount, memo: `عكس ضريبة مدخلات (${taxPct}%)` });

  return {
    date: input.date, type: "return", cur: input.baseCurrency, rate: 1, auto: true,
    opKey: input.opKey?.trim() || makeLocalId("PRT-OP"), desc, lines,
    document: {
      kind: "purchaseReturn", partyId: input.supplierId?.trim() || "",
      partyName: input.supplierName?.trim() || "مورد",
      paidAmount: isCredit ? 0 : totalRefund, dueAmount: isCredit ? totalRefund : 0,
      settlementAccount: settlementAcc, warehouseId: input.warehouseId,
      ...(input.originalEntryId?.trim() ? { originalEntryId: input.originalEntryId.trim() } : {}),
      ...(input.originalEntryNo?.trim() ? { originalEntryNo: input.originalEntryNo.trim() } : {}),
      ...(input.batchId?.trim() ? { batchId: input.batchId.trim() } : {}),
      ...(input.batchNo?.trim() ? { batchNo: input.batchNo.trim() } : {}),
      subtotal: netCost, taxRate: taxPct, taxAmount, note: input.reason?.trim() || undefined,
      lines: [{
        itemCode: code, itemName: input.itemName, unit: input.unit || "حبة", quantity: qty, unitPrice: cost,
        lineTotal: netCost, costTotal: netCost,
        ...(input.batchId?.trim() ? { batchId: input.batchId.trim() } : {}),
        ...(input.batchNo?.trim() ? { batchNo: input.batchNo.trim() } : {}),
      }],
    },
  };
}

// 5. Real Computed Reports (GL-Reconciled)
const isActivePosted = (e: JEntry) => e.status === "posted" && !e.reversedBy && !e.reverses;

export interface ItemProfitabilityRow {
  itemCode: string; itemName: string; unit: string;
  qtySold: number; qtyReturned: number; netQty: number;
  grossRevenue: number; returnsRevenue: number; netRevenue: number;
  cogs: number; grossProfit: number; marginPct: number;
}

export function buildItemProfitabilityReport(
  entries: JEntry[],
  items: Item[],
  opts?: { fromDate?: string; toDate?: string },
): { rows: ItemProfitabilityRow[]; totalNetRevenue: number; totalCogs: number; totalGrossProfit: number; avgMarginPct: number } {
  const itemMap = new Map(items.map((i) => [i.code.trim().toUpperCase(), i]));
  const acc = new Map<string, ItemProfitabilityRow>();

  const ensure = (code: string, fallbackName: string, fallbackUnit: string): ItemProfitabilityRow => {
    const k = code.trim().toUpperCase();
    let row = acc.get(k);
    if (!row) {
      const it = itemMap.get(k);
      row = {
        itemCode: k, itemName: it?.name ?? fallbackName, unit: it?.unit ?? fallbackUnit,
        qtySold: 0, qtyReturned: 0, netQty: 0, grossRevenue: 0, returnsRevenue: 0, netRevenue: 0, cogs: 0, grossProfit: 0, marginPct: 0,
      };
      acc.set(k, row);
    }
    return row;
  };

  for (const e of entries) {
    if (!isActivePosted(e) || !e.document) continue;
    if (opts?.fromDate && e.date < opts.fromDate) continue;
    if (opts?.toDate && e.date > opts.toDate) continue;
    const rate = e.rate > 0 ? e.rate : 1;
    const kind = e.document.kind;
    if (kind !== "sale" && kind !== "salesReturn") continue;

    // Exclude line-level discounts already baked into lineTotal so netRevenue reconciles exactly with GL 4101 - 4102
    const docLines = e.document.lines;
    const lineGrossSum = docLines.reduce((s, l) => s + Math.max(0, l.lineTotal), 0);
    const docSubtotal = e.document.subtotal ?? lineGrossSum;
    const alreadySubtractedLineDisc = Math.max(0, docSubtotal - lineGrossSum);
    const invoiceLevelDisc = Math.max(0, (e.document.discountTotal ?? 0) - alreadySubtractedLineDisc);
    const effectiveNetDoc = Math.max(0, lineGrossSum - invoiceLevelDisc);
    const discountScale = lineGrossSum > 0 && invoiceLevelDisc > 0 ? Math.min(1, effectiveNetDoc / lineGrossSum) : 1;

    for (const l of docLines) {
      if (!l.itemCode) continue;
      const r = ensure(l.itemCode, l.itemName, l.unit);
      const rev = round2(l.lineTotal * discountScale * rate);
      const item = itemMap.get(l.itemCode.trim().toUpperCase());
      const cogs = round2((l.costTotal !== undefined ? l.costTotal : (item?.cost ?? 0) * l.quantity) * rate);
      if (kind === "sale") {
        r.qtySold = round2(r.qtySold + l.quantity);
        r.grossRevenue = round2(r.grossRevenue + rev);
        r.cogs = round2(r.cogs + cogs);
      } else {
        r.qtyReturned = round2(r.qtyReturned + l.quantity);
        r.returnsRevenue = round2(r.returnsRevenue + rev);
        r.cogs = round2(r.cogs - cogs);
      }
    }
  }

  const rows = Array.from(acc.values())
    .map((r) => {
      const netQty = round2(r.qtySold - r.qtyReturned);
      const netRevenue = round2(r.grossRevenue - r.returnsRevenue);
      const grossProfit = round2(netRevenue - r.cogs);
      const marginPct = netRevenue > 0 ? round2((grossProfit / netRevenue) * 100) : 0;
      return { ...r, netQty, netRevenue, grossProfit, marginPct };
    })
    .sort((a, b) => b.grossProfit - a.grossProfit);

  const totalNetRevenue = round2(rows.reduce((s, r) => s + r.netRevenue, 0));
  const totalCogs = round2(rows.reduce((s, r) => s + r.cogs, 0));
  const totalGrossProfit = round2(totalNetRevenue - totalCogs);
  return { rows, totalNetRevenue, totalCogs, totalGrossProfit, avgMarginPct: totalNetRevenue > 0 ? round2((totalGrossProfit / totalNetRevenue) * 100) : 0 };
}

export interface ItemMovementRow {
  date: string; entryNo: string; kind: string; label: string; partyName: string;
  warehouseId: string; qtyIn: number; qtyOut: number; runningBalance: number; unitPrice: number;
}

const MOVEMENT_LABELS: Record<string, string> = {
  opening: "رصيد افتتاحي", purchase: "شراء وتوريد", sale: "بيع", salesReturn: "مرتجع مبيعات",
  purchaseReturn: "مرتجع مشتريات", stockIn: "إدخال / فائض جرد", stockOut: "إخراج / تالف / عجز جرد", transfer: "تحويل مخزني",
};

export function buildItemMovementReport(
  entries: JEntry[], items: Item[], warehouses: Warehouse[], itemCode: string, warehouseId?: string,
): ItemMovementRow[] {
  const code = itemCode.trim().toUpperCase();
  const it = items.find((i) => i.code.trim().toUpperCase() === code);
  const openingWh = warehouses[0]?.id ?? "";
  const rows: ItemMovementRow[] = [];
  let running = 0;

  if (it && it.stock > 0 && (!warehouseId || warehouseId === openingWh)) {
    running = round2(it.stock);
    rows.push({ date: "—", entryNo: "OPEN", kind: "opening", label: MOVEMENT_LABELS.opening, partyName: "—", warehouseId: openingWh, qtyIn: running, qtyOut: 0, runningBalance: running, unitPrice: it.cost });
  }

  const ordered = entries
    .filter((e) => isActivePosted(e) && Boolean(e.document))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));

  for (const e of ordered) {
    const d = e.document!;
    for (const l of d.lines) {
      if (l.itemCode.trim().toUpperCase() !== code) continue;
      if (d.kind === "transfer") {
        if ((!warehouseId || warehouseId === d.fromWarehouseId) && d.fromWarehouseId) {
          running = round2(running - l.quantity);
          rows.push({ date: e.date, entryNo: e.no, kind: "transfer", label: "تحويل صادر", partyName: d.partyName, warehouseId: d.fromWarehouseId, qtyIn: 0, qtyOut: round2(l.quantity), runningBalance: running, unitPrice: l.unitPrice });
        }
        if ((!warehouseId || warehouseId === d.toWarehouseId) && d.toWarehouseId) {
          running = round2(running + l.quantity);
          rows.push({ date: e.date, entryNo: e.no, kind: "transfer", label: "تحويل وارد", partyName: d.partyName, warehouseId: d.toWarehouseId, qtyIn: round2(l.quantity), qtyOut: 0, runningBalance: running, unitPrice: l.unitPrice });
        }
        continue;
      }
      if (warehouseId && d.warehouseId && d.warehouseId !== warehouseId) continue;
      const defaultIn = d.kind === "purchase" || d.kind === "salesReturn" || d.kind === "stockIn";
      const defaultOut = d.kind === "sale" || d.kind === "purchaseReturn" || d.kind === "stockOut";
      const isIn = l.direction ? l.direction === "in" : defaultIn;
      const isOut = l.direction ? l.direction === "out" : defaultOut;
      if (!isIn && !isOut) continue;
      const label = l.direction ? (l.direction === "in" ? "فائض جرد" : "عجز جرد") : (MOVEMENT_LABELS[d.kind] ?? d.kind);
      running = round2(running + (isIn ? l.quantity : -l.quantity));
      rows.push({ date: e.date, entryNo: e.no, kind: l.direction ? (l.direction === "in" ? "stockIn" : "stockOut") : d.kind, label, partyName: d.partyName, warehouseId: d.warehouseId ?? "", qtyIn: isIn ? round2(l.quantity) : 0, qtyOut: isOut ? round2(l.quantity) : 0, runningBalance: running, unitPrice: l.unitPrice });
    }
  }
  return rows;
}

export interface SupplierSummaryRow {
  supplierId: string; supplierName: string; invoiceCount: number; totalPurchased: number;
  totalReturns: number; totalPaid: number; netPayable: number;
}

export function buildSupplierSummaryReport(entries: JEntry[], parties: Party[]): { rows: SupplierSummaryRow[]; totalPurchased: number; totalReturns: number; totalPayable: number } {
  const suppliers = new Map(parties.filter((p) => p.kind === "supplier").map((p) => [p.id, p]));
  const acc = new Map<string, SupplierSummaryRow>();
  const ensure = (id: string, fallbackName: string): SupplierSummaryRow => {
    let row = acc.get(id);
    if (!row) {
      const p = suppliers.get(id);
      row = { supplierId: id, supplierName: p?.name ?? fallbackName ?? id, invoiceCount: 0, totalPurchased: 0, totalReturns: 0, totalPaid: 0, netPayable: 0 };
      acc.set(id, row);
    }
    return row;
  };
  for (const p of suppliers.values()) ensure(p.id, p.name);

  for (const e of entries) {
    if (!isActivePosted(e)) continue;
    const rate = e.rate > 0 ? e.rate : 1;
    for (const l of e.lines) {
      if (l.acc === "2101" && l.party) {
        const r = ensure(l.party, l.party);
        r.netPayable = round2(r.netPayable + (l.cr - l.dr) * rate);
      }
    }
    const d = e.document;
    if (!d || !d.partyId) continue;
    if (d.kind === "purchase") {
      const r = ensure(d.partyId, d.partyName);
      r.invoiceCount += 1;
      r.totalPurchased = round2(r.totalPurchased + (d.paidAmount + d.dueAmount) * rate);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    } else if (d.kind === "purchaseReturn") {
      const r = ensure(d.partyId, d.partyName);
      r.totalReturns = round2(r.totalReturns + (d.paidAmount + d.dueAmount) * rate);
    } else if (d.kind === "payment") {
      const r = ensure(d.partyId, d.partyName);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    }
  }

  const rows = Array.from(acc.values())
    .filter((r) => r.invoiceCount > 0 || r.totalPurchased > 0 || r.totalReturns > 0 || Math.abs(r.netPayable) > 0.005)
    .sort((a, b) => b.netPayable - a.netPayable || b.totalPurchased - a.totalPurchased);

  return {
    rows,
    totalPurchased: round2(rows.reduce((s, r) => s + r.totalPurchased, 0)),
    totalReturns: round2(rows.reduce((s, r) => s + r.totalReturns, 0)),
    totalPayable: round2(rows.reduce((s, r) => s + r.netPayable, 0)),
  };
}

export interface CustomerSummaryRow {
  customerId: string; customerName: string; invoiceCount: number; totalSales: number;
  totalReturns: number; totalPaid: number; netReceivable: number;
  pointsEarned: number; pointsRedeemed: number; pointsBalance: number;
}

export function buildCustomerSummaryReport(
  entries: JEntry[], parties: Party[], loyaltyAccounts: Record<string, CustomerLoyaltyAccount> = {},
): { rows: CustomerSummaryRow[]; totalSales: number; totalReturns: number; totalReceivable: number; totalLoyaltyBalance: number } {
  const customers = new Map(parties.filter((p) => p.kind === "customer").map((p) => [p.id, p]));
  const acc = new Map<string, CustomerSummaryRow>();
  const ensure = (id: string, fallbackName: string): CustomerSummaryRow => {
    let row = acc.get(id);
    if (!row) {
      const p = customers.get(id);
      const lyl = loyaltyAccounts[id];
      row = {
        customerId: id, customerName: p?.name ?? lyl?.partyName ?? fallbackName ?? id,
        invoiceCount: 0, totalSales: 0, totalReturns: 0, totalPaid: 0, netReceivable: 0,
        pointsEarned: lyl?.pointsEarned ?? 0, pointsRedeemed: lyl?.pointsRedeemed ?? 0, pointsBalance: lyl?.pointsBalance ?? 0,
      };
      acc.set(id, row);
    }
    return row;
  };
  for (const p of customers.values()) ensure(p.id, p.name);
  for (const lyl of Object.values(loyaltyAccounts)) ensure(lyl.partyId, lyl.partyName);

  for (const e of entries) {
    if (!isActivePosted(e)) continue;
    const rate = e.rate > 0 ? e.rate : 1;
    for (const l of e.lines) {
      if (l.acc === "1121" && l.party) {
        const r = ensure(l.party, l.party);
        r.netReceivable = round2(r.netReceivable + (l.dr - l.cr) * rate);
      }
    }
    const d = e.document;
    if (!d || !d.partyId) continue;
    if (d.kind === "sale") {
      const r = ensure(d.partyId, d.partyName);
      r.invoiceCount += 1;
      r.totalSales = round2(r.totalSales + (d.paidAmount + d.dueAmount) * rate);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    } else if (d.kind === "salesReturn") {
      const r = ensure(d.partyId, d.partyName);
      r.totalReturns = round2(r.totalReturns + (d.paidAmount + d.dueAmount) * rate);
    } else if (d.kind === "receipt") {
      const r = ensure(d.partyId, d.partyName);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    }
  }

  const rows = Array.from(acc.values())
    .filter((r) => r.invoiceCount > 0 || r.totalSales > 0 || r.totalReturns > 0 || Math.abs(r.netReceivable) > 0.005 || r.pointsBalance > 0 || r.pointsEarned > 0)
    .sort((a, b) => b.netReceivable - a.netReceivable || b.totalSales - a.totalSales);

  return {
    rows,
    totalSales: round2(rows.reduce((s, r) => s + r.totalSales, 0)),
    totalReturns: round2(rows.reduce((s, r) => s + r.totalReturns, 0)),
    totalReceivable: round2(rows.reduce((s, r) => s + r.netReceivable, 0)),
    totalLoyaltyBalance: rows.reduce((s, r) => s + r.pointsBalance, 0),
  };
}
