import type { LocalSnapshot } from "./local-store";
import type { CurCode } from "./format";

export const MAX_CHUNK_CHARS = 400_000;
export const MAX_CHUNK_COUNT = 20;

export interface CloudWorkspaceSummary {
  entriesCount: number;
  accountsCount: number;
  partiesCount: number;
  itemsCount: number;
  branchesCount: number;
  updatedByEmail: string;
  updatedByName: string;
}

export interface SyncDiffState {
  status: "in_sync" | "local_ahead" | "cloud_ahead" | "conflict";
  reason: string;
  localHash: string;
  cloudHash: string;
  localBaseVersion: number | null;
  cloudVersion: number;
  localCounts: {
    entries: number;
    accounts: number;
    parties: number;
    items: number;
    branches: number;
  };
  cloudCounts: {
    entries: number;
    accounts: number;
    parties: number;
    items: number;
    branches: number;
  };
}

/**
 * Strips undefined values cleanly and computes a canonical JSON string so
 * SHA-256 hashes match consistently across browser and Node.
 */
export function serializeSnapshotCanonical(snapshot: Omit<LocalSnapshot, "updatedAt">): string {
  return JSON.stringify(snapshot);
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function splitSnapshotIntoChunks(serialized: string, maxChunkSize = MAX_CHUNK_CHARS): string[] {
  if (!serialized) return ["{}"];
  const chunks: string[] = [];
  for (let i = 0; i < serialized.length; i += maxChunkSize) {
    chunks.push(serialized.slice(i, i + maxChunkSize));
  }
  if (chunks.length > MAX_CHUNK_COUNT) {
    throw new Error(`حجم البيانات يتجاوز الحد الأقصى للمزامنة السحابية (${MAX_CHUNK_COUNT} جزءاً).`);
  }
  return chunks;
}

export function reassembleChunks(chunks: Array<{ index: number; data: string }>): string {
  const ordered = [...chunks].sort((a, b) => a.index - b.index);
  for (let i = 0; i < ordered.length; i++) {
    if (ordered[i].index !== i) {
      throw new Error(`فقدان جزء من البيانات السحابية (الجزء رقم ${i}). أعد المحاولة.`);
    }
  }
  return ordered.map((c) => c.data).join("");
}

export function summarizeSnapshot(
  snapshot: Omit<LocalSnapshot, "updatedAt">,
  actor: { email: string; name: string },
): CloudWorkspaceSummary {
  return {
    entriesCount: snapshot.entries?.length ?? 0,
    accountsCount: snapshot.accounts?.length ?? 0,
    partiesCount: snapshot.parties?.length ?? 0,
    itemsCount: snapshot.items?.length ?? 0,
    branchesCount: snapshot.branches?.length ?? 0,
    updatedByEmail: (actor.email || "unknown@local").slice(0, 200),
    updatedByName: (actor.name || "مستخدم").slice(0, 120),
  };
}

export function sanitizeWorkspaceName(name: string, fallback = "مساحة عمل ميزان"): string {
  const cleaned = name.trim().slice(0, 120);
  return cleaned || fallback;
}

export function sanitizeWorkspaceId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  if (!cleaned) {
    throw new Error("معرّف مساحة العمل غير صالح.");
  }
  return cleaned;
}

export function detectSyncConflict(params: {
  localHash: string;
  lastSyncedHash: string | null;
  lastSyncedVersion: number | null;
  cloudHash: string;
  cloudVersion: number;
  localSnapshot: Omit<LocalSnapshot, "updatedAt">;
  cloudSummary: CloudWorkspaceSummary;
}): SyncDiffState {
  const localCounts = {
    entries: params.localSnapshot.entries?.length ?? 0,
    accounts: params.localSnapshot.accounts?.length ?? 0,
    parties: params.localSnapshot.parties?.length ?? 0,
    items: params.localSnapshot.items?.length ?? 0,
    branches: params.localSnapshot.branches?.length ?? 0,
  };
  const cloudCounts = {
    entries: params.cloudSummary.entriesCount,
    accounts: params.cloudSummary.accountsCount,
    parties: params.cloudSummary.partiesCount,
    items: params.cloudSummary.itemsCount,
    branches: params.cloudSummary.branchesCount,
  };

  const base = {
    localHash: params.localHash,
    cloudHash: params.cloudHash,
    localBaseVersion: params.lastSyncedVersion,
    cloudVersion: params.cloudVersion,
    localCounts,
    cloudCounts,
  };

  if (params.localHash === params.cloudHash) {
    return { ...base, status: "in_sync", reason: "البيانات المحلية والسحابية متطابقة تماماً." };
  }

  if (params.lastSyncedVersion === null || params.lastSyncedHash === null) {
    return {
      ...base,
      status: "conflict",
      reason: "تم العثور على نسخة محلية ونسخة سحابية مختلفتين دون سجل مزامنة سابق بينهما.",
    };
  }

  const localChanged = params.localHash !== params.lastSyncedHash;
  const cloudChanged =
    params.cloudVersion !== params.lastSyncedVersion || params.cloudHash !== params.lastSyncedHash;

  if (localChanged && !cloudChanged) {
    return { ...base, status: "local_ahead", reason: "توجد تعديلات محلية جديدة لم تُرفع إلى السحابة بعد." };
  }

  if (!localChanged && cloudChanged) {
    return { ...base, status: "cloud_ahead", reason: "توجد نسخة أحدث على السحابة من جهاز آخر." };
  }

  return {
    ...base,
    status: "conflict",
    reason: "حدث تعديل متزامن على هذا الجهاز وعلى السحابة في الوقت نفسه؛ اختر النسخة المعتمدة.",
  };
}

export function isValidCurCode(cur: unknown): cur is CurCode {
  return cur === "YER" || cur === "SAR" || cur === "USD";
}

export interface RetailCycleSyncCounts {
  batches: number;
  promos: number;
  loyaltyAccounts: number;
  purchases: number;
  revision: number;
}

export function extractRetailCycleCounts(
  snapshot: Pick<LocalSnapshot, "retailCycle"> | null | undefined,
): RetailCycleSyncCounts {
  const rc = snapshot?.retailCycle;
  return {
    batches: rc?.batches?.length ?? 0,
    promos: rc?.promos?.length ?? 0,
    loyaltyAccounts: rc?.loyaltyAccounts ? Object.keys(rc.loyaltyAccounts).length : 0,
    purchases: rc?.purchases?.length ?? 0,
    revision: rc?.revision ?? 0,
  };
}

/**
 * Produces a merged snapshot combining local and remote retailCycle (batches,
 * promos, loyalty accounts, purchases) safely without overwriting newer remote
 * updates or resurrecting sold batch quantities.
 */
export function mergeSnapshotsForRetailSync(
  localSnapshot: Omit<LocalSnapshot, "updatedAt">,
  remoteSnapshot: Omit<LocalSnapshot, "updatedAt">,
  baseSnapshot?: Omit<LocalSnapshot, "updatedAt"> | null,
  mergeFn?: (
    local: NonNullable<LocalSnapshot["retailCycle"]>,
    remote: NonNullable<LocalSnapshot["retailCycle"]>,
    base?: NonNullable<LocalSnapshot["retailCycle"]> | null,
  ) => NonNullable<LocalSnapshot["retailCycle"]>,
): Omit<LocalSnapshot, "updatedAt"> {
  const localRc = localSnapshot.retailCycle;
  const remoteRc = remoteSnapshot.retailCycle;
  if (!localRc && !remoteRc) return remoteSnapshot;
  if (localRc && !remoteRc) return { ...remoteSnapshot, retailCycle: localRc };
  if (!localRc && remoteRc) return remoteSnapshot;
  const mergedRc = mergeFn
    ? mergeFn(localRc!, remoteRc!, baseSnapshot?.retailCycle ?? null)
    : remoteRc!;
  return { ...remoteSnapshot, retailCycle: mergedRc };
}

