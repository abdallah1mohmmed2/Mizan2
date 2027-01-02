import type { EntryInput } from "./accounting";
import type { JEntry } from "./demo-data";

export type OpSyncStatus = "pending" | "journal_posted" | "posted";

export type PendingOpModule = "restaurant" | "stations" | "construction" | "pos" | "retail";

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
  /** Stored during Phase 1 so crash-recovery can safely retry posting if no entry exists yet. */
  entryInput?: EntryInput;
  payload?: TPayload;
}

export interface CancelledOpAudit {
  opKey: string;
  module: PendingOpModule;
  kind: string;
  label: string;
  amount?: number;
  reason: string;
  cancelledAt: string;
  originalCreatedAt: string;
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

export function cancelledOpsStorageKey(scopeId: string): string {
  return `mizan-cancelled-ops:${scopeId || "primary"}`;
}

export function makeOpKey(module: PendingOpModule, kind: string, recordId: string): string {
  const cleanId = (recordId || "").trim() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `op:${module}:${kind}:${cleanId}`;
}

export function findMatchingEntry(entries: JEntry[], op: Pick<PendingOpRecord, "opKey" | "entryId">): JEntry | undefined {
  return (
    entries.find((e) => e.opKey === op.opKey) ??
    (op.entryId ? entries.find((e) => e.id === op.entryId) : undefined)
  );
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

export function loadCancelledOps(scopeId: string, storage?: StorageLike | null): CancelledOpAudit[] {
  const s = getBrowserStorage(storage);
  if (!s) return [];
  try {
    const raw = s.getItem(cancelledOpsStorageKey(scopeId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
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

/**
 * Safely deletes a pending op by opKey.
 * Uses setItem fallback only if removeItem throws? No — surfaces failure strictly so callers never hide an uncleaned op.
 */
export function removePendingOp(scopeId: string, opKey: string, storage?: StorageLike | null): boolean {
  const s = getBrowserStorage(storage);
  if (!s) return true;
  const current = loadPendingOps(scopeId, s);
  const next = current.filter((item) => item.opKey !== opKey);
  if (next.length === current.length) return true;
  return savePendingOps(scopeId, next, s);
}

/**
 * Guards against silently dismissing unresolved ops that already have a posted journal entry.
 */
export function canCancelPendingOp(
  op: PendingOpRecord,
  entries: JEntry[],
): { allowed: boolean; reason?: string } {
  const matched = findMatchingEntry(entries, op);
  if (matched) {
    return {
      allowed: false,
      reason: `لا يمكن إلغاء العملية لأن القيد المحاسبي #${matched.no} مرحّل بالفعل؛ يجب إتمام المصالحة أو عكس القيد محاسبياً أولاً.`,
    };
  }
  if (op.status === "journal_posted") {
    return {
      allowed: false,
      reason: `العملية مسجّلة بأن قيدها ${op.entryNo ? `#${op.entryNo} ` : ""}قد رُحّل؛ يُمنع تجاهلها قبل التحقق من دفتر القيود.`,
    };
  }
  return { allowed: true };
}

/**
 * Performs a documented cancellation of an unposted pending op.
 * Writes an audit record BEFORE removing the pending op; never cancels if a journal entry exists.
 */
export function cancelPendingOp(args: {
  scopeId: string;
  op: PendingOpRecord;
  entries: JEntry[];
  reason: string;
  storage?: StorageLike | null;
  now?: string;
}): { ok: true; audit: CancelledOpAudit } | { ok: false; error: string } {
  const { scopeId, op, entries, reason, storage, now = new Date().toISOString() } = args;
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, error: "يجب إدخال سبب واضح لإلغاء العملية المعلّقة وتوثيقه." };
  }
  const guard = canCancelPendingOp(op, entries);
  if (!guard.allowed) {
    return { ok: false, error: guard.reason || "لا يمكن إلغاء هذه العملية." };
  }
  const s = getBrowserStorage(storage);
  const audit: CancelledOpAudit = {
    opKey: op.opKey,
    module: op.module,
    kind: op.kind,
    label: op.label,
    amount: op.amount,
    reason: cleanReason,
    cancelledAt: now,
    originalCreatedAt: op.createdAt,
  };
  if (s) {
    try {
      const existing = loadCancelledOps(scopeId, s);
      s.setItem(cancelledOpsStorageKey(scopeId), JSON.stringify([audit, ...existing]));
    } catch (err) {
      console.warn(`[mizan] Failed to record cancelled op audit for ${scopeId}:`, err);
      return { ok: false, error: "تعذر توثيق سجل الإلغاء محلياً — تم الإبقاء على العملية المعلّقة." };
    }
  }
  const removed = removePendingOp(scopeId, op.opKey, storage);
  if (!removed) {
    return { ok: false, error: "تم توثيق سبب الإلغاء لكن تعذر إزالة العملية من قائمة المعلّقات — أعد المحاولة بعد تحرير مساحة التخزين." };
  }
  return { ok: true, audit };
}

export type SubmitEntryResult = { ok: boolean; errors: string[]; entry?: JEntry };

export interface TwoPhaseOpArgs<TPayload = unknown> {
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
  | { ok: true; phase: "committed_cleanup_failed"; opKey: string; entry: JEntry; reusedExisting: boolean; warning: string }
  | { ok: false; phase: "pending_save_failed"; opKey: string; error: string }
  | { ok: false; phase: "journal_failed"; opKey: string; errors: string[] }
  | { ok: false; phase: "finalize_failed"; opKey: string; entry: JEntry; error: string };

/**
 * Executes a two-phase operational + journal transaction with idempotent opKey protection:
 *  1) Saves a durable `pending` intent (including entryInput) BEFORE touching the journal.
 *     If local storage fails here, nothing is posted — preventing orphan journal entries.
 *  2) Reuses an existing posted entry matching `opKey` if already present, otherwise posts with `opKey`.
 *     If journal posting fails, rolls back the pending state and clears the intent.
 *  3) Records `journal_posted` on the intent, persists the finalized domain state, and removes the intent.
 *     If Phase 3 save or cleanup fails, the intent remains safely visible for idempotent reconciliation.
 */
export function executeTwoPhaseOp<TPayload = unknown>(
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

  const existingEntry = findMatchingEntry(entries, { opKey });

  // Phase 1: Durably persist pending intent (with entryInput for crash recovery) BEFORE posting to ledger
  const pendingRecord: PendingOpRecord<TPayload> = {
    opKey,
    module,
    kind,
    label,
    amount,
    createdAt: now,
    status: existingEntry ? "journal_posted" : "pending",
    ...(existingEntry ? { entryId: existingEntry.id, entryNo: existingEntry.no } : {}),
    entryInput: { ...entryInput, opKey },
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

  const cleaned = removePendingOp(scopeId, opKey, storage);
  if (!cleaned) {
    return {
      ok: true,
      phase: "committed_cleanup_failed",
      opKey,
      entry: postedEntry,
      reusedExisting,
      warning: `تم ترحيل القيد #${postedEntry.no} وحفظ السجل بنجاح، لكن تعذر حذف العملية من قائمة المعلّقات — عند إعادة المصالحة لن يتكرر القيد أو السجل.`,
    };
  }

  return {
    ok: true,
    phase: "committed",
    opKey,
    entry: postedEntry,
    reusedExisting,
  };
}

export type ReconcileResult =
  | { ok: true; cleared: true; reposted: boolean; matchedEntry: JEntry }
  | {
      ok: false;
      phase: "missing_journal" | "needs_manual_action" | "journal_failed" | "finalize_failed" | "cleanup_failed";
      error: string;
      errors?: string[];
      matchedEntry?: JEntry;
    };

/**
 * Strictly reconciles a pending op against the accounting ledger:
 *  - Entry EXISTS: completes the operational record WITHOUT posting a duplicate journal entry.
 *  - Entry MISSING + status `journal_posted`: halts reconciliation and demands manual ledger check.
 *  - Entry MISSING + status `pending` + saved `entryInput` + `retrySubmitEntry`: safely re-posts with original `opKey`,
 *    then completes the operational record.
 *  - Entry MISSING + no safe retry data: halts reconciliation (NEVER completes an operational record without an entry!).
 *  - Cleanup failure when removing the pending op is reported explicitly as `cleanup_failed` instead of silently dropped.
 */
export function reconcilePendingOp<TPayload = unknown>(args: {
  scopeId: string;
  op: PendingOpRecord<TPayload>;
  entries: JEntry[];
  retrySubmitEntry?: (inp: EntryInput, mode: "post" | "draft") => SubmitEntryResult;
  applyFinal: (entry: JEntry, op: PendingOpRecord<TPayload>) => boolean;
  storage?: StorageLike | null;
}): ReconcileResult {
  const { scopeId, op, entries, retrySubmitEntry, applyFinal, storage } = args;
  let matchedEntry = findMatchingEntry(entries, op);
  let reposted = false;

  if (!matchedEntry) {
    // Never finalize a journal_posted op if its ledger entry is missing!
    if (op.status === "journal_posted") {
      return {
        ok: false,
        phase: "missing_journal",
        error: `العملية تشير إلى ترحيل القيد ${op.entryNo ? `#${op.entryNo} ` : ""}لكنه غير موجود في دفتر القيود الحالي — أُوقفت المصالحة لحماية التطابق. يرجى التحقق من النسخة الاحتياطية أو مراجعة القيود يدوياً.`,
      };
    }

    // Pending op with no journal entry yet: retry safely only if entryInput & submitter exist
    if (op.entryInput && retrySubmitEntry) {
      const postRes = retrySubmitEntry({ ...op.entryInput, opKey: op.opKey }, "post");
      if (!postRes.ok || !postRes.entry) {
        return {
          ok: false,
          phase: "journal_failed",
          errors: postRes.errors,
          error: postRes.errors[0] || "تعذرت إعادة ترحيل القيد للعملية المعلّقة؛ بقيت العملية محفوظة بانتظار المعالجة.",
        };
      }
      matchedEntry = postRes.entry;
      reposted = true;
      upsertPendingOp(
        scopeId,
        {
          ...op,
          status: "journal_posted",
          entryId: matchedEntry.id,
          entryNo: matchedEntry.no,
        },
        storage,
      );
    } else {
      return {
        ok: false,
        phase: "needs_manual_action",
        error: "لا يوجد قيد محاسبي مقابل لهذه العملية المعلّقة ولا تتوفر بيانات القيد لإعادة الترحيل الآمن — لم يُستكمل السجل التشغيلي. يمكنك إعادة الإدخال أو الإلغاء الموثّق.",
      };
    }
  } else if (op.status !== "journal_posted" || !op.entryNo) {
    upsertPendingOp(
      scopeId,
      {
        ...op,
        status: "journal_posted",
        entryId: matchedEntry.id,
        entryNo: matchedEntry.no,
      },
      storage,
    );
  }

  const applied = applyFinal(matchedEntry, op);
  if (!applied) {
    return {
      ok: false,
      phase: "finalize_failed",
      matchedEntry,
      error: `تم التحقق من القيد #${matchedEntry.no} لكن ما زال التخزين المحلي يمنع إتمام السجل التشغيلي؛ أعد المحاولة بعد تحرير مساحة.`,
    };
  }

  const removed = removePendingOp(scopeId, op.opKey, storage);
  if (!removed) {
    return {
      ok: false,
      phase: "cleanup_failed",
      matchedEntry,
      error: `تمت مطابقة القيد #${matchedEntry.no} واستكمال السجل، لكن تعذر حذف العملية من قائمة المعلّقات — ستبقى ظاهرة لحمايتك، ولن يتكرر القيد أو السجل عند إعادة المحاولة.`,
    };
  }

  return { ok: true, cleared: true, reposted, matchedEntry };
}
