import type { JEntry } from "@/lib/demo-data";
import type { CurCode } from "@/lib/format";
import type { CurrencyMigrationAudit } from "@/lib/currency-migration";

const DB_NAME = "mizan-smart-erp";
const DB_VERSION = 2;
const STORE_NAME = "app-state";
const SNAPSHOT_KEY = "primary";
const AUDIT_STORE = "currency-migration-audit";
const BACKUP_STORE = "currency-migration-backups";
const CREDENTIAL_STORE = "manager-credentials";
const CREDENTIAL_KEY = "manager";

export interface ManagerCredential {
  algorithm: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface LocalSnapshot {
  schemaVersion: number;
  entries: JEntry[];
  rates: Record<CurCode, number>;
  displayCur: CurCode;
  updatedAt: string;
  company?: import("@/lib/demo-data").CompanyProfile;
  items?: import("@/lib/demo-data").Item[];
  parties?: import("@/lib/demo-data").Party[];
  warehouses?: import("@/lib/demo-data").Warehouse[];
  [key: string]: unknown;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("التخزين المحلي IndexedDB غير متاح في هذا المتصفح."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of [STORE_NAME, AUDIT_STORE, BACKUP_STORE, CREDENTIAL_STORE]) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("تعذر فتح قاعدة البيانات المحلية."));
    request.onblocked = () => reject(new Error("تحديث قاعدة البيانات المحلية متوقف بسبب نافذة أخرى مفتوحة."));
  });
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("تعذر تنفيذ عملية التخزين المحلي."));
  });
}

export async function readLocalSnapshot(): Promise<LocalSnapshot | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_NAME, "readonly");
    const value = await requestValue(tx.objectStore(STORE_NAME).get(SNAPSHOT_KEY)) as LocalSnapshot | undefined;
    return value ?? null;
  } finally { db.close(); }
}

/** حفظ متفائل الإصدار: تتم المقارنة والكتابة داخل معاملة واحدة لمنع ضياع تحديث متزامن. */
export async function writeLocalSnapshot(
  snapshot: Omit<LocalSnapshot, "updatedAt">,
  expectedSnapshotUpdatedAt?: string | null,
): Promise<string> {
  const db = await openDatabase();
  try {
    return await new Promise<string>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const get = store.get(SNAPSHOT_KEY);
      let revision = "";
      get.onsuccess = () => {
        const current = get.result as LocalSnapshot | undefined;
        if (expectedSnapshotUpdatedAt !== undefined &&
            (current?.updatedAt ?? null) !== expectedSnapshotUpdatedAt) {
          tx.abort();
          reject(new Error("تعارض في إصدار البيانات المحلية؛ أعد تحميل البيانات قبل الحفظ."));
          return;
        }
        revision = new Date().toISOString();
        store.put({ ...snapshot, updatedAt: revision }, SNAPSHOT_KEY);
      };
      get.onerror = () => { reject(get.error ?? new Error("تعذرت قراءة إصدار البيانات.")); };
      tx.oncomplete = () => resolve(revision);
      tx.onerror = () => reject(tx.error ?? new Error("تعذر حفظ البيانات المحلية."));
      tx.onabort = () => reject(tx.error ?? new Error("أُلغيت عملية حفظ البيانات المحلية."));
    });
  } finally { db.close(); }
}

export async function writeCurrencyMigrationAtomically(input: {
  expectedSnapshotUpdatedAt: string;
  audit: CurrencyMigrationAudit;
  snapshot: Omit<LocalSnapshot, "updatedAt">;
}): Promise<string> {
  const db = await openDatabase();
  try {
    return await new Promise<string>((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, AUDIT_STORE, BACKUP_STORE], "readwrite");
      const snapshots = tx.objectStore(STORE_NAME);
      const get = snapshots.get(SNAPSHOT_KEY);
      let revision = "";
      get.onsuccess = () => {
        const current = get.result as LocalSnapshot | undefined;
        if (!current || current.updatedAt !== input.expectedSnapshotUpdatedAt) {
          tx.abort();
          reject(new Error("تعارض في إصدار البيانات المحلية؛ لم يتم تنفيذ ترحيل العملة."));
          return;
        }
        tx.objectStore(BACKUP_STORE).put(current, input.audit.id);
        tx.objectStore(AUDIT_STORE).put(input.audit, input.audit.id);
        revision = new Date().toISOString();
        snapshots.put({ ...input.snapshot, updatedAt: revision }, SNAPSHOT_KEY);
      };
      get.onerror = () => reject(get.error ?? new Error("تعذرت قراءة النسخة السابقة."));
      tx.oncomplete = () => resolve(revision);
      tx.onerror = () => reject(tx.error ?? new Error("فشل حفظ ترحيل العملة الذري."));
      tx.onabort = () => reject(tx.error ?? new Error("أُلغي ترحيل العملة؛ لم تتغير البيانات."));
    });
  } finally { db.close(); }
}

export async function readCurrencyMigrationAudit(): Promise<CurrencyMigrationAudit[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(AUDIT_STORE, "readonly");
    return await requestValue(tx.objectStore(AUDIT_STORE).getAll()) as CurrencyMigrationAudit[];
  } finally { db.close(); }
}

export async function readCurrencyMigrationBackups(): Promise<LocalSnapshot[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(BACKUP_STORE, "readonly");
    return await requestValue(tx.objectStore(BACKUP_STORE).getAll()) as LocalSnapshot[];
  } finally { db.close(); }
}

export async function readManagerCredential(): Promise<ManagerCredential | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(CREDENTIAL_STORE, "readonly");
    return (await requestValue(tx.objectStore(CREDENTIAL_STORE).get(CREDENTIAL_KEY)) as ManagerCredential | undefined) ?? null;
  } finally { db.close(); }
}

export async function saveManagerCredential(credential: ManagerCredential): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CREDENTIAL_STORE, "readwrite");
      tx.objectStore(CREDENTIAL_STORE).add(credential, CREDENTIAL_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("تعذر حفظ كلمة مرور المدير."));
      tx.onabort = () => reject(tx.error ?? new Error("أُلغيت عملية حفظ كلمة مرور المدير."));
    });
  } finally { db.close(); }
}
