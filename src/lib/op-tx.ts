import type { EntryInput } from "./accounting";
import type { JEntry } from "./demo-data";

export type OpSyncStatus = "pending" | "journal_posted" | "posted";

export type PendingOpModule = "restaurant" | "stations" | "construction";

export interface PendingOpRecord<TPayload = unknown> {
  opKey: string;
  module: PendingOpModule;
  kind: string;
  label: string;
  amount?: number;
  createdAt: string;
  status: "pending" | "journal_posted";
  entryId?: string;
  entryNo?: string;
  payload?: TPayload;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function getBrowserStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function pendingOpsStorageKey(scopeId: string): string {
  return `mizan-pending-ops:${scopeId || "primary"}`;
}

export function makeOpKey(module: PendingOpModule, kind: string, recordId: string): string {
  const cleanId = (recordId || "").trim() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `op:${module}:${kind}:${cleanId}`;
}

export function loadPendingOps(scopeId: string, storage?: StorageLike | null): PendingOpRecord[] {
  const s = getBrowserStorage(storage);
  if (!s) return [];
  try {
    const raw = s.getItem(pendingOpsStorageKey(scopeId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingOpRecord =>
        Boolean(item && typeof item === "object" && typeof item.opKey === "string" && typeof item.module === "string"),
    );
  } catch {
    return [];
  }
}

export function savePendingOps(scopeId: string, list: PendingOpRecord[], storage?: StorageLike | null): boolean {
  const s = getBrowserStorage(storage);
  if (!s) return true;
  try {
    const key = pendingOpsStorageKey(scopeId);
    if (list.length === 0 && typeof s.removeItem === "function") {
      s.removeItem(key);
    } else {
      s.setItem(key, JSON.stringify(list));
    }
    return true;
  } catch (err) {
    console.warn(`[mizan] Failed to save pending ops for ${scopeId}:`, err);
    return false;
  }
}

export function upsertPendingOp<TPayload = unknown>(
  scopeId: string,
  record: PendingOpRecord<TPayload>,
  storage?: StorageLike | null,
): boolean {
  const current = loadPendingOps(scopeId, storage);
  const idx = current.findIndex((item) => item.opKey === record.opKey);
  const next = idx >= 0
    ? current.map((item, i) => (i === idx ? (record as PendingOpRecord) : item))
    : [record as PendingOpRecord, ...current];
  return savePendingOps(scopeId, next, storage);
}

export function removePendingOp(scopeId: string, opKey: string, storage?: StorageLike | null): boolean {
  const current = loadPendingOps(scopeId, storage);
  const next = current.filter((item) => item.opKey !== opKey);
  if (next.length === current.length) return true;
  return savePendingOps(scopeId, next, storage);
}

export type SubmitEntryResult = { ok: boolean; errors: string[]; entry?: JEntry };

export interface TwoPhaseOpArgs<TPayload = Record<string, unknown>> {
  scopeId: string;
  opKey: string;
  module: PendingOpModule;
  kind: string;
  label: string;
  amount?: number;
  payload?: TPayload;
  entryInput: EntryInput;
  entries?: JEntry[];
  submitEntry: (inp: EntryInput, mode: "post" | "draft") => SubmitEntryResult;
  persistPending?: () => boolean;
  rollbackPending?: () => void;
  persistFinal: (entry: JEntry) => boolean;
  storage?: StorageLike | null;
  now?: string;
}

export type TwoPhaseOpResult =
  | { ok: true; phase: "committed"; opKey: string; entry: JEntry; reusedExisting: boolean }
  | { ok: false; phase: "pending_save_failed"; opKey: string; error: string }
  | { ok: false; phase: "journal_failed"; opKey: string; errors: string[] }
  | { ok: false; phase: "finalize_failed"; opKey: string; entry: JEntry; error: string };

/**
 * Executes a two-phase operational + journal transaction with idempotent opKey protection:
 *  1) Saves a durable `pending` intent (and optional pending domain state) BEFORE touching the journal.
 *     If local storage is full here, nothing is posted — preventing orphan journal entries.
 *  2) Reuses an existing posted entry matching `opKey` if already present, otherwise posts with `opKey`.
 *     If journal posting fails, rolls back the pending state and clears the intent.
 *  3) Records `journal_posted` on the intent, persists the finalized domain state, and clears the intent.
 *     If Phase 3 storage fails, the pending intent remains ready for one-click reconciliation without double posting.
 */
export function executeTwoPhaseOp<TPayload = Record<string, unknown>>(
  args: TwoPhaseOpArgs<TPayload>,
): TwoPhaseOpResult {
  const {
    scopeId,
    opKey,
    module,
    kind,
    label,
    amount,
    payload,
    entryInput,
    entries = [],
    submitEntry,
    persistPending,
    rollbackPending,
    persistFinal,
    storage,
    now = new Date().toISOString(),
  } = args;

  const existingEntry = entries.find((e) => e.opKey === opKey);

  // Phase 1: Durably persist pending intent BEFORE posting to ledger (unless reconciling an existing entry)
  const pendingRecord: PendingOpRecord<TPayload> = {
    opKey,
    module,
    kind,
    label,
    amount,
    createdAt: now,
    status: existingEntry ? "journal_posted" : "pending",
    ...(existingEntry ? { entryId: existingEntry.id, entryNo: existingEntry.no } : {}),
    payload,
  };

  const intentSaved = upsertPendingOp(scopeId, pendingRecord, storage);
  if (!intentSaved) {
    return {
      ok: false,
      phase: "pending_save_failed",
      opKey,
      error: "تعذر تسجيل حالة العملية المعلّقة محلياً — لم يتم ترحيل أي قيد محاسبي لحماية التطابق.",
    };
  }

  if (persistPending && !existingEntry) {
    const stateSaved = persistPending();
    if (!stateSaved) {
      removePendingOp(scopeId, opKey, storage);
      return {
        ok: false,
        phase: "pending_save_failed",
        opKey,
        error: "تعذر حفظ العملية كحالة معلّقة محلياً — تم الإلغاء قبل ترحيل القيد المحاسبي.",
      };
    }
  }

  // Phase 2: Post journal entry idempotently using opKey
  let postedEntry: JEntry | undefined = existingEntry;
  const reusedExisting = Boolean(existingEntry);

  if (!postedEntry) {
    const res = submitEntry({ ...entryInput, opKey }, "post");
    if (!res.ok || !res.entry) {
      rollbackPending?.();
      removePendingOp(scopeId, opKey, storage);
      return {
        ok: false,
        phase: "journal_failed",
        opKey,
        errors: res.errors.length ? res.errors : ["تعذر ترحيل القيد المحاسبي."],
      };
    }
    postedEntry = res.entry;
  }

  // Phase 3: Mark intent as journal_posted, finalize domain state, then clear intent
  upsertPendingOp(
    scopeId,
    {
      ...pendingRecord,
      status: "journal_posted",
      entryId: postedEntry.id,
      entryNo: postedEntry.no,
    },
    storage,
  );

  const finalized = persistFinal(postedEntry);
  if (!finalized) {
    return {
      ok: false,
      phase: "finalize_failed",
      opKey,
      entry: postedEntry,
      error: `تم ترحيل القيد #${postedEntry.no} وربطه بالمعرّف (${opKey})؛ بانتظار استكمال الحفظ التشغيلي عبر المصالحة دون تكرار القيد.`,
    };
  }

  removePendingOp(scopeId, opKey, storage);
  return {
    ok: true,
    phase: "committed",
    opKey,
    entry: postedEntry,
    reusedExisting,
  };
}

/**
 * Reconciles a single pending op against the current journal entries without re-posting.
 * Returns whether the operational side was completed and cleared.
 */
export function reconcilePendingOp<TPayload = Record<string, unknown>>(args: {
  scopeId: string;
  op: PendingOpRecord<TPayload>;
  entries: JEntry[];
  applyFinal: (entry: JEntry | undefined, op: PendingOpRecord<TPayload>) => boolean;
  storage?: StorageLike | null;
}): { ok: true; cleared: boolean; matchedEntry?: JEntry } | { ok: false; error: string } {
  const { scopeId, op, entries, applyFinal, storage } = args;
  const matchedEntry =
    entries.find((e) => e.opKey === op.opKey) ??
    (op.entryId ? entries.find((e) => e.id === op.entryId) : undefined);

  const ok = applyFinal(matchedEntry, op);
  if (!ok) {
    return { ok: false, error: "ما زال التخزين المحلي لا يسمح بإتمام الحفظ؛ يرجى تحرير مساحة ثم إعادة المحاولة." };
  }
  removePendingOp(scopeId, op.opKey, storage);
  return { ok: true, cleared: true, matchedEntry };
}
