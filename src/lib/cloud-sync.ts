"use client";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type FieldValue,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { db } from "./firebase";
import { handleFirestoreError, OperationType } from "./firestore-errors";
import {
  detectSyncConflict,
  reassembleChunks,
  sanitizeWorkspaceId,
  sanitizeWorkspaceName,
  serializeSnapshotCanonical,
  sha256Hex,
  splitSnapshotIntoChunks,
  summarizeSnapshot,
  type CloudWorkspaceSummary,
  type SyncDiffState,
} from "./cloud-sync-utils";
import type { CurCode } from "./format";
import type { LocalSnapshot } from "./local-store";
import type { UserRole } from "./demo-data";

export interface UserWorkspaceRefDoc {
  workspaceId: string;
  name: string;
  baseCurrency: CurCode;
  role: UserRole;
  ownerId: string;
  createdAt?: Timestamp | FieldValue;
  updatedAt?: Timestamp | FieldValue;
}

export interface WorkspaceDoc {
  id: string;
  ownerId: string;
  name: string;
  baseCurrency: CurCode;
  version: number;
  contentHash: string;
  chunkCount: number;
  summary: CloudWorkspaceSummary;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkspaceMemberDoc {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  addedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SyncLogDoc {
  id: string;
  action:
    | "push"
    | "pull"
    | "conflict_overwrite"
    | "member_add"
    | "member_update"
    | "member_remove"
    | "einvoice_submit";
  actorUid: string;
  actorEmail: string;
  version: number;
  note: string;
  createdAt?: Timestamp;
}

export interface CloudEInvoiceDoc {
  id: string;
  entryId: string;
  invoiceNo: string;
  standard: "zatca-ubl-2.1" | "eta-json";
  uuid: string;
  invoiceHash: string;
  previousHash: string;
  status: "draft" | "validated" | "queued" | "sandbox_verified" | "cleared" | "reported" | "rejected";
  issueDate: string;
  currency: CurCode;
  total: number;
  vatTotal: number;
  qrBase64: string;
  gatewayMessage: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SyncAnchor {
  workspaceId: string;
  version: number;
  contentHash: string;
  syncedAt: string;
  hasRetailBase?: boolean;
}

function anchorKey(companyId: string): string {
  return `mizan-sync-anchor:${companyId}`;
}

export function readSyncAnchor(companyId: string): SyncAnchor | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(anchorKey(companyId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncAnchor>;
    if (
      typeof parsed.workspaceId === "string" &&
      typeof parsed.version === "number" &&
      typeof parsed.contentHash === "string" &&
      typeof parsed.syncedAt === "string"
    ) {
      return parsed as SyncAnchor;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSyncAnchor(companyId: string, anchor: SyncAnchor): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(anchorKey(companyId), JSON.stringify(anchor));
  } catch {
    // Ignore storage quota issues for sync anchor metadata.
  }
}

export function clearSyncAnchor(companyId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(anchorKey(companyId));
  } catch {
    // Ignore storage quota issues.
  }
}

function actorEmailOf(user: User): string {
  return (user.email || `${user.uid}@user.local`).slice(0, 200);
}

function actorNameOf(user: User): string {
  return (user.displayName || user.email?.split("@")[0] || "مستخدم ميزان").slice(0, 120);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email: actorEmailOf(user),
        displayName: actorNameOf(user),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        payload.photoURL = user.photoURL.slice(0, 500);
      }
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        displayName: actorNameOf(user),
        email: actorEmailOf(user),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        patch.photoURL = user.photoURL.slice(0, 500);
      }
      await updateDoc(ref, patch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listMyWorkspaceRefs(uid: string): Promise<UserWorkspaceRefDoc[]> {
  const path = `userWorkspaces/${uid}/refs`;
  try {
    const q = query(collection(db, "userWorkspaces", uid, "refs"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserWorkspaceRefDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getWorkspaceMeta(workspaceId: string): Promise<WorkspaceDoc | null> {
  const safeId = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeId}`;
  try {
    const snap = await getDoc(doc(db, "workspaces", safeId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<WorkspaceDoc, "id">) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createCloudWorkspaceFromSnapshot(
  user: User,
  name: string,
  snapshot: Omit<LocalSnapshot, "updatedAt">,
): Promise<{ workspaceId: string; version: number; contentHash: string }> {
  const workspaceId = sanitizeWorkspaceId(`ws_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`);
  const safeName = sanitizeWorkspaceName(name, snapshot.company?.name || "مساحة عمل ميزان");
  const baseCurrency: CurCode = snapshot.company?.baseCurrency ?? "YER";
  const serialized = serializeSnapshotCanonical(snapshot);
  const contentHash = await sha256Hex(serialized);
  const chunks = splitSnapshotIntoChunks(serialized);
  const summary = summarizeSnapshot(snapshot, {
    email: actorEmailOf(user),
    name: actorNameOf(user),
  });

  const wsRef = doc(db, "workspaces", workspaceId);
  const memberRef = doc(db, "workspaces", workspaceId, "members", user.uid);
  const pointerRef = doc(db, "userWorkspaces", user.uid, "refs", workspaceId);
  const logId = `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const logRef = doc(db, "workspaces", workspaceId, "syncLog", logId);

  try {
    const batch = writeBatch(db);
    batch.set(wsRef, {
      ownerId: user.uid,
      name: safeName,
      baseCurrency,
      version: 1,
      contentHash,
      chunkCount: chunks.length,
      summary,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid: user.uid,
      email: actorEmailOf(user),
      displayName: actorNameOf(user),
      role: "admin",
      addedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(pointerRef, {
      workspaceId,
      name: safeName,
      baseCurrency,
      role: "admin",
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    chunks.forEach((data, index) => {
      batch.set(doc(db, "workspaces", workspaceId, "chunks", `chunk_${index}`), {
        index,
        version: 1,
        data,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    });
    batch.set(logRef, {
      action: "push",
      actorUid: user.uid,
      actorEmail: actorEmailOf(user),
      version: 1,
      note: `إنشاء مساحة العمل السحابية ورفع اللقطة الأولى (${summary.entriesCount} قيد).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { workspaceId, version: 1, contentHash };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${workspaceId}`);
  }
}

export async function checkWorkspaceSyncState(
  workspaceId: string,
  companyId: string,
  localSnapshot: Omit<LocalSnapshot, "updatedAt">,
): Promise<{ workspace: WorkspaceDoc; diff: SyncDiffState }> {
  const workspace = await getWorkspaceMeta(workspaceId);
  if (!workspace) {
    throw new Error("مساحة العمل السحابية غير موجودة أو لم يعد لديك صلاحية الوصول إليها.");
  }
  const localSerialized = serializeSnapshotCanonical(localSnapshot);
  const localHash = await sha256Hex(localSerialized);
  const anchor = readSyncAnchor(companyId);
  const matchingAnchor = anchor && anchor.workspaceId === workspace.id ? anchor : null;

  const diff = detectSyncConflict({
    localHash,
    lastSyncedHash: matchingAnchor?.contentHash ?? null,
    lastSyncedVersion: matchingAnchor?.version ?? null,
    cloudHash: workspace.contentHash,
    cloudVersion: workspace.version,
    localSnapshot,
    cloudSummary: workspace.summary,
  });

  return { workspace, diff };
}

export async function pushSnapshotToWorkspace(params: {
  user: User;
  workspaceId: string;
  snapshot: Omit<LocalSnapshot, "updatedAt">;
  expectedCloudVersion: number;
  isConflictOverwrite?: boolean;
  note?: string;
}): Promise<{ version: number; contentHash: string }> {
  const safeId = sanitizeWorkspaceId(params.workspaceId);
  const serialized = serializeSnapshotCanonical(params.snapshot);
  const contentHash = await sha256Hex(serialized);
  const chunks = splitSnapshotIntoChunks(serialized);
  const safeName = sanitizeWorkspaceName(params.snapshot.company?.name || "مساحة عمل ميزان");
  const baseCurrency: CurCode = params.snapshot.company?.baseCurrency ?? "YER";
  const summary = summarizeSnapshot(params.snapshot, {
    email: actorEmailOf(params.user),
    name: actorNameOf(params.user),
  });

  const wsRef = doc(db, "workspaces", safeId);
  const logId = `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const logRef = doc(db, "workspaces", safeId, "syncLog", logId);

  try {
    const nextVersion = await runTransaction(db, async (tx) => {
      const snap = await tx.get(wsRef);
      if (!snap.exists()) {
        throw new Error("مساحة العمل غير موجودة.");
      }
      const currentVersion = Number(snap.data().version ?? 0);
      if (currentVersion !== params.expectedCloudVersion) {
        throw new Error(
          `تعارض إصدارات: تم تحديث السحابة إلى الإصدار ${currentVersion} بينما إصدارك المرجعي ${params.expectedCloudVersion}. أعد الفحص قبل الرفع.`,
        );
      }
      const newVersion = currentVersion + 1;
      tx.update(wsRef, {
        name: safeName,
        baseCurrency,
        version: newVersion,
        contentHash,
        chunkCount: chunks.length,
        summary,
        updatedAt: serverTimestamp(),
      });
      chunks.forEach((data, index) => {
        tx.set(doc(db, "workspaces", safeId, "chunks", `chunk_${index}`), {
          index,
          version: newVersion,
          data,
          updatedBy: params.user.uid,
          updatedAt: serverTimestamp(),
        });
      });
      tx.set(logRef, {
        action: params.isConflictOverwrite ? "conflict_overwrite" : "push",
        actorUid: params.user.uid,
        actorEmail: actorEmailOf(params.user),
        version: newVersion,
        note: (
          params.note ||
          (params.isConflictOverwrite
            ? `اعتماد النسخة المحلية واستبدال السحابة (${summary.entriesCount} قيد).`
            : `رفع تحديث محلي إلى السحابة (${summary.entriesCount} قيد).`)
        ).slice(0, 400),
        createdAt: serverTimestamp(),
      });
      return newVersion;
    });

    return { version: nextVersion, contentHash };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${safeId}`);
  }
}

export async function pullSnapshotFromWorkspace(
  workspaceId: string,
): Promise<{ workspace: WorkspaceDoc; snapshot: Omit<LocalSnapshot, "updatedAt"> }> {
  const safeId = sanitizeWorkspaceId(workspaceId);
  const workspace = await getWorkspaceMeta(safeId);
  if (!workspace) {
    throw new Error("مساحة العمل غير موجودة.");
  }
  const chunksPath = `workspaces/${safeId}/chunks`;
  try {
    const q = query(collection(db, "workspaces", safeId, "chunks"), limit(20));
    const snap = await getDocs(q);
    const activeChunks = snap.docs
      .map((d) => d.data() as { index: number; version: number; data: string })
      .filter((c) => c.index < workspace.chunkCount);
    const raw = reassembleChunks(activeChunks);
    const actualHash = await sha256Hex(raw);
    if (actualHash !== workspace.contentHash) {
      throw new Error("تعذر التحقق من سلامة البيانات السحابية (بصمة SHA-256 غير متطابقة). أعد المحاولة.");
    }
    const parsed = JSON.parse(raw) as Omit<LocalSnapshot, "updatedAt">;
    return { workspace, snapshot: parsed };
  } catch (err) {
    if (err instanceof Error && err.message.includes("SHA-256")) throw err;
    handleFirestoreError(err, OperationType.LIST, chunksPath);
  }
}

export async function logCloudAction(params: {
  user: User;
  workspaceId: string;
  action: SyncLogDoc["action"];
  version: number;
  note: string;
}): Promise<void> {
  const safeId = sanitizeWorkspaceId(params.workspaceId);
  const logId = `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const path = `workspaces/${safeId}/syncLog/${logId}`;
  try {
    await setDoc(doc(db, "workspaces", safeId, "syncLog", logId), {
      action: params.action,
      actorUid: params.user.uid,
      actorEmail: actorEmailOf(params.user),
      version: params.version,
      note: params.note.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberDoc[]> {
  const safeId = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeId}/members`;
  try {
    const q = query(collection(db, "workspaces", safeId, "members"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WorkspaceMemberDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertWorkspaceMember(params: {
  actor: User;
  workspace: WorkspaceDoc;
  memberUid: string;
  email: string;
  displayName: string;
  role: UserRole;
}): Promise<void> {
  const safeWsId = sanitizeWorkspaceId(params.workspace.id);
  const safeUid = sanitizeWorkspaceId(params.memberUid);
  const memberRef = doc(db, "workspaces", safeWsId, "members", safeUid);
  const pointerRef = doc(db, "userWorkspaces", safeUid, "refs", safeWsId);
  const logId = `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const logRef = doc(db, "workspaces", safeWsId, "syncLog", logId);

  try {
    const existingMember = await getDoc(memberRef);
    const batch = writeBatch(db);
    if (!existingMember.exists()) {
      batch.set(memberRef, {
        uid: safeUid,
        email: params.email.trim().slice(0, 200),
        displayName: params.displayName.trim().slice(0, 120) || "عضو فريق",
        role: params.role,
        addedBy: params.actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(pointerRef, {
        workspaceId: safeWsId,
        name: sanitizeWorkspaceName(params.workspace.name),
        baseCurrency: params.workspace.baseCurrency,
        role: params.role,
        ownerId: params.workspace.ownerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(logRef, {
        action: "member_add",
        actorUid: params.actor.uid,
        actorEmail: actorEmailOf(params.actor),
        version: params.workspace.version,
        note: `إضافة العضو ${params.displayName} بدور ${params.role}.`.slice(0, 400),
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(memberRef, {
        email: params.email.trim().slice(0, 200),
        displayName: params.displayName.trim().slice(0, 120) || "عضو فريق",
        role: params.role,
        updatedAt: serverTimestamp(),
      });
      const pointerSnap = await getDoc(pointerRef);
      if (pointerSnap.exists()) {
        batch.update(pointerRef, {
          name: sanitizeWorkspaceName(params.workspace.name),
          baseCurrency: params.workspace.baseCurrency,
          role: params.role,
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(logRef, {
        action: "member_update",
        actorUid: params.actor.uid,
        actorEmail: actorEmailOf(params.actor),
        version: params.workspace.version,
        note: `تحديث دور العضو ${params.displayName} إلى ${params.role}.`.slice(0, 400),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${safeWsId}/members/${safeUid}`);
  }
}

export async function removeWorkspaceMember(params: {
  actor: User;
  workspace: WorkspaceDoc;
  memberUid: string;
}): Promise<void> {
  const safeWsId = sanitizeWorkspaceId(params.workspace.id);
  const safeUid = sanitizeWorkspaceId(params.memberUid);
  if (safeUid === params.workspace.ownerId) {
    throw new Error("لا يمكن إزالة مالك مساحة العمل.");
  }
  const memberRef = doc(db, "workspaces", safeWsId, "members", safeUid);
  const pointerRef = doc(db, "userWorkspaces", safeUid, "refs", safeWsId);
  try {
    await deleteDoc(memberRef);
    try {
      await deleteDoc(pointerRef);
    } catch {
      // Pointer may already be removed by the user.
    }
    await logCloudAction({
      user: params.actor,
      workspaceId: safeWsId,
      action: "member_remove",
      version: params.workspace.version,
      note: `إزالة العضو ${safeUid} من مساحة العمل.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workspaces/${safeWsId}/members/${safeUid}`);
  }
}

export async function listSyncLogs(workspaceId: string): Promise<SyncLogDoc[]> {
  const safeId = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeId}/syncLog`;
  try {
    const q = query(
      collection(db, "workspaces", safeId, "syncLog"),
      orderBy("createdAt", "desc"),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SyncLogDoc, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudEInvoiceRecord(params: {
  actor: User;
  workspaceId: string;
  record: Omit<CloudEInvoiceDoc, "id" | "createdBy" | "createdAt" | "updatedAt">;
}): Promise<void> {
  const safeWsId = sanitizeWorkspaceId(params.workspaceId);
  const invoiceId = sanitizeWorkspaceId(params.record.entryId);
  const ref = doc(db, "workspaces", safeWsId, "einvoices", invoiceId);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...params.record,
        entryId: invoiceId,
        invoiceNo: params.record.invoiceNo.slice(0, 80),
        uuid: params.record.uuid.slice(0, 80),
        invoiceHash: params.record.invoiceHash.slice(0, 64),
        previousHash: params.record.previousHash.slice(0, 64),
        qrBase64: params.record.qrBase64.slice(0, 2000),
        gatewayMessage: params.record.gatewayMessage.slice(0, 500),
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        status: params.record.status,
        gatewayMessage: params.record.gatewayMessage.slice(0, 500),
        qrBase64: params.record.qrBase64.slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${safeWsId}/einvoices/${invoiceId}`);
  }
}

export async function listCloudEInvoices(workspaceId: string): Promise<CloudEInvoiceDoc[]> {
  const safeWsId = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeWsId}/einvoices`;
  try {
    const q = query(collection(db, "workspaces", safeWsId, "einvoices"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CloudEInvoiceDoc, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
