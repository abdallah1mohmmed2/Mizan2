import type { JEntry } from "@/lib/demo-data";
import type { CurCode } from "@/lib/format";

const DB_NAME = "mizan-smart-erp";
const DB_VERSION = 2;
const STORE_NAME = "app-state";
const SNAPSHOT_KEY = "primary";
const REGISTRY_KEY = "companies-registry";
const BACKUP_STORE = "currency-migration-backups";
const AUDIT_STORE = "currency-migration-audit";
const SECURITY_STORE = "local-security";

export interface CompanyWorkspaceMeta {
  id: string;
  name: string;
  baseCurrency: CurCode;
  createdAt: string;
}

export interface CompaniesRegistry {
  activeCompanyId: string;
  companies: CompanyWorkspaceMeta[];
}

export function snapshotKeyForCompany(companyId = SNAPSHOT_KEY): string {
  const id = companyId.trim();
  if (!id || id === SNAPSHOT_KEY) return SNAPSHOT_KEY;
  return `company:${id}`;
}

export interface LocalSnapshot {
  schemaVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  company?: import("@/lib/demo-data").CompanyProfile;
  branches?: import("@/lib/demo-data").Branch[];
  accounts?: import("@/lib/demo-data").Account[];
  parties?: import("@/lib/demo-data").Party[];
  items?: import("@/lib/demo-data").Item[];
  warehouses?: import("@/lib/demo-data").Warehouse[];
  costCenters?: import("@/lib/demo-data").CostCenter[];
  fixedAssets?: import("@/lib/demo-data").FixedAsset[];
  employees?: import("@/lib/demo-data").Employee[];
  payrollRuns?: import("@/lib/demo-data").PayrollRun[];
  posShifts?: import("@/lib/demo-data").PosShift[];
  boms?: import("@/lib/demo-data").BillOfMaterial[];
  productionOrders?: import("@/lib/demo-data").ProductionOrder[];
  localUsers?: import("@/lib/demo-data").LocalUser[];
  retailCycle?: import("@/lib/retail-supply-engine").RetailCycleState;
  entries: JEntry[];
  rates: Record<CurCode, number>;
  displayCur: CurCode;
  updatedAt: string;
}
export interface ManagerCredential {
  algorithm: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  hash: string;
  createdAt: string;
}
export interface StoredMigrationAudit {
  id: string;
  at: string;
  from: CurCode;
  to: CurCode;
  approvedBy: string;
  approvedRate: number;
  factor: number;
  ratesBefore: Record<CurCode, number>;
  ratesAfter: Record<CurCode, number>;
  entriesCount: number;
  itemsCount: number;
  partiesCount: number;
}
export interface AtomicMigrationInput {
  snapshot: Omit<LocalSnapshot, "updatedAt">;
  audit: StoredMigrationAudit;
  expectedSnapshotUpdatedAt: string;
}
type BackupSnapshot = LocalSnapshot & { backupId: string; backedUpAt: string };

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("التخزين المحلي IndexedDB غير متاح في هذا المتصفح."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      if (!db.objectStoreNames.contains(BACKUP_STORE)) db.createObjectStore(BACKUP_STORE);
      if (!db.objectStoreNames.contains(AUDIT_STORE)) db.createObjectStore(AUDIT_STORE);
      if (!db.objectStoreNames.contains(SECURITY_STORE)) db.createObjectStore(SECURITY_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("تعذر فتح قاعدة البيانات المحلية."));
    request.onblocked = () => reject(new Error("تحديث قاعدة البيانات المحلية متوقف بسبب نافذة أخرى مفتوحة."));
  });
}

function transactionError(tx: IDBTransaction, fallback: string): Error {
  return tx.error ?? new Error(fallback);
}

export async function readLocalSnapshot(companyId = SNAPSHOT_KEY): Promise<LocalSnapshot | null> {
  const db = await openDatabase();
  const key = snapshotKeyForCompany(companyId);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve((request.result as LocalSnapshot | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("تعذرت قراءة البيانات المحلية."));
      tx.onabort = () => reject(transactionError(tx, "أُلغيت قراءة البيانات المحلية."));
    });
  } finally { db.close(); }
}

/**
 * Compare-and-swap snapshot write. A tab holding an outdated revision cannot
 * overwrite newer data written by another tab or by a migration.
 */
export async function writeLocalSnapshot(
  snapshot: Omit<LocalSnapshot, "updatedAt">,
  expectedUpdatedAt: string | null,
  companyId = SNAPSHOT_KEY,
): Promise<string> {
  const db = await openDatabase();
  const key = snapshotKeyForCompany(companyId);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const currentRequest = store.get(key);
      const nextUpdatedAt = `${new Date().toISOString()}#${crypto.randomUUID()}`;
      currentRequest.onsuccess = () => {
        const current = currentRequest.result as LocalSnapshot | undefined;
        if ((current?.updatedAt ?? null) !== expectedUpdatedAt) {
          tx.abort();
          return;
        }
        store.put({ ...snapshot, updatedAt: nextUpdatedAt } satisfies LocalSnapshot, key);
      };
      tx.oncomplete = () => resolve(nextUpdatedAt);
      tx.onerror = () => reject(transactionError(tx, "تعذر حفظ البيانات المحلية."));
      tx.onabort = () => reject(transactionError(tx, "تعارض حفظ البيانات مع نسخة أحدث؛ أعد تحميل البيانات قبل المتابعة."));
    });
  } finally { db.close(); }
}

/**
 * One IndexedDB readwrite transaction stores the old snapshot, the new
 * snapshot and its audit. Any exception/abort rolls all three writes back.
 */
export async function writeCurrencyMigrationAtomically(input: AtomicMigrationInput, companyId = SNAPSHOT_KEY): Promise<string> {
  if (!input.audit.id.trim() || !input.expectedSnapshotUpdatedAt) throw new Error("بيانات الترحيل أو إصدار النسخة الحالية غير مكتمل.");
  const db = await openDatabase();
  const key = snapshotKeyForCompany(companyId);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, BACKUP_STORE, AUDIT_STORE], "readwrite");
      const snapshots = tx.objectStore(STORE_NAME);
      const backups = tx.objectStore(BACKUP_STORE);
      const audits = tx.objectStore(AUDIT_STORE);
      const currentRequest = snapshots.get(key);
      const auditRequest = audits.get(input.audit.id);
      let current: LocalSnapshot | undefined;
      let auditExists = false;
      let committedRevision = "";
      let ready = 0;
      const continueWhenReady = () => {
        ready += 1;
        if (ready !== 2) return;
        if (!current || current.updatedAt !== input.expectedSnapshotUpdatedAt) {
          tx.abort();
          return;
        }
        if (auditExists) {
          tx.abort();
          return;
        }
        const now = `${new Date().toISOString()}#${crypto.randomUUID()}`;
        backups.put({ ...current, backupId: input.audit.id, backedUpAt: now } satisfies BackupSnapshot, input.audit.id);
        audits.add({ ...input.audit }, input.audit.id);
        snapshots.put({ ...input.snapshot, updatedAt: now } satisfies LocalSnapshot, key);
        committedRevision = now;

        const keysRequest = backups.getAllKeys();
        const valuesRequest = backups.getAll();
        let keys: IDBValidKey[] | undefined;
        let values: BackupSnapshot[] | undefined;
        const prune = () => {
          if (!keys || !values) return;
          const rows = keys.map((k, index) => ({ key: k, at: values![index]?.backedUpAt ?? "" }))
            .sort((a, b) => b.at.localeCompare(a.at));
          rows.slice(10).forEach((row) => backups.delete(row.key));
        };
        keysRequest.onsuccess = () => { keys = keysRequest.result; prune(); };
        valuesRequest.onsuccess = () => { values = valuesRequest.result as BackupSnapshot[]; prune(); };
      };
      currentRequest.onsuccess = () => { current = currentRequest.result as LocalSnapshot | undefined; continueWhenReady(); };
      auditRequest.onsuccess = () => { auditExists = auditRequest.result !== undefined; continueWhenReady(); };
      tx.oncomplete = () => resolve(committedRevision);
      tx.onerror = () => reject(transactionError(tx, "فشل حفظ الترحيل الذري."));
      tx.onabort = () => reject(transactionError(tx, auditExists
        ? "معرّف سجل الترحيل مستخدم مسبقاً."
        : "أُلغيت عملية الترحيل؛ بقيت النسخة السابقة معتمدة."));
    });
  } finally { db.close(); }
}


export async function readCurrencyMigrationBackups(): Promise<BackupSnapshot[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(BACKUP_STORE, "readonly");
      const request = tx.objectStore(BACKUP_STORE).getAll();
      request.onsuccess = () => resolve(request.result as BackupSnapshot[]);
      request.onerror = () => reject(request.error ?? new Error("تعذرت قراءة النسخ الاحتياطية للترحيل."));
    });
  } finally { db.close(); }
}

export async function readCurrencyMigrationAudit(): Promise<StoredMigrationAudit[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(AUDIT_STORE, "readonly");
      const request = tx.objectStore(AUDIT_STORE).getAll();
      request.onsuccess = () => resolve((request.result as StoredMigrationAudit[]).sort((a, b) => a.at.localeCompare(b.at)));
      request.onerror = () => reject(request.error ?? new Error("تعذرت قراءة سجل ترحيل العملة."));
    });
  } finally { db.close(); }
}

/** استعادة نسخة احتياطية ذرياً مع حفظ لقطة أمان للوضع الحالي قبل الاستبدال */
export async function restoreSnapshotAtomically(
  snapshot: Omit<LocalSnapshot, "updatedAt">,
  label = "pre-restore",
  companyId = SNAPSHOT_KEY,
): Promise<string> {
  const db = await openDatabase();
  const key = snapshotKeyForCompany(companyId);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, BACKUP_STORE], "readwrite");
      const snapshots = tx.objectStore(STORE_NAME);
      const backups = tx.objectStore(BACKUP_STORE);
      const currentReq = snapshots.get(key);
      let committedRevision = "";
      currentReq.onsuccess = () => {
        const current = currentReq.result as LocalSnapshot | undefined;
        const now = `${new Date().toISOString()}#${crypto.randomUUID()}`;
        if (current) {
          const backupId = `${label}-${companyId}-${now}`;
          backups.put({ ...current, backupId, backedUpAt: now } satisfies BackupSnapshot, backupId);
        }
        snapshots.put({ ...snapshot, updatedAt: now } satisfies LocalSnapshot, key);
        committedRevision = now;
      };
      tx.oncomplete = () => resolve(committedRevision);
      tx.onerror = () => reject(transactionError(tx, "فشلت استعادة النسخة الاحتياطية؛ لم تتغير البيانات الحالية."));
      tx.onabort = () => reject(transactionError(tx, "أُلغيت استعادة النسخة الاحتياطية."));
    });
  } finally { db.close(); }
}

export async function readCompaniesRegistry(fallback?: CompanyWorkspaceMeta): Promise<CompaniesRegistry> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(REGISTRY_KEY);
      req.onsuccess = () => {
        const existing = req.result as CompaniesRegistry | undefined;
        if (existing && Array.isArray(existing.companies) && existing.companies.length > 0) {
          resolve(existing);
          return;
        }
        const defaultMeta: CompanyWorkspaceMeta = fallback ?? {
          id: SNAPSHOT_KEY,
          name: "الشركة الرئيسية",
          baseCurrency: "YER",
          createdAt: new Date().toISOString(),
        };
        resolve({ activeCompanyId: defaultMeta.id, companies: [defaultMeta] });
      };
      req.onerror = () => reject(req.error ?? new Error("تعذرت قراءة سجل الشركات."));
    });
  } finally { db.close(); }
}

export async function saveCompaniesRegistry(registry: CompaniesRegistry): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(registry, REGISTRY_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(transactionError(tx, "تعذر حفظ سجل الشركات."));
    });
  } finally { db.close(); }
}

export async function createIsolatedCompany(
  meta: CompanyWorkspaceMeta,
  initialSnapshot: Omit<LocalSnapshot, "updatedAt">,
  currentPrimaryFallback?: CompanyWorkspaceMeta,
): Promise<{ registry: CompaniesRegistry; revision: string }> {
  if (!meta.id.trim() || meta.id === SNAPSHOT_KEY) throw new Error("معرف الشركة الجديدة غير صالح.");
  const db = await openDatabase();
  const key = snapshotKeyForCompany(meta.id);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const regReq = store.get(REGISTRY_KEY);
      const now = `${new Date().toISOString()}#${crypto.randomUUID()}`;
      let committedRegistry: CompaniesRegistry = { activeCompanyId: meta.id, companies: [meta] };
      let duplicate = false;
      regReq.onsuccess = () => {
        const existing = regReq.result as CompaniesRegistry | undefined;
        const baseCompanies = existing && Array.isArray(existing.companies) && existing.companies.length > 0
          ? existing.companies
          : [currentPrimaryFallback ?? { id: SNAPSHOT_KEY, name: "الشركة الرئيسية", baseCurrency: "YER", createdAt: new Date().toISOString() }];
        if (baseCompanies.some((c) => c.id === meta.id)) {
          duplicate = true;
          tx.abort();
          return;
        }
        committedRegistry = {
          activeCompanyId: existing?.activeCompanyId ?? baseCompanies[0].id,
          companies: [...baseCompanies, meta],
        };
        store.put({ ...initialSnapshot, updatedAt: now } satisfies LocalSnapshot, key);
        store.put(committedRegistry, REGISTRY_KEY);
      };
      tx.oncomplete = () => resolve({ registry: committedRegistry, revision: now });
      tx.onerror = () => reject(transactionError(tx, "تعذر إنشاء مساحة الشركة الجديدة."));
      tx.onabort = () => reject(new Error(duplicate ? "معرف الشركة مستخدم بالفعل." : "أُلغي إنشاء الشركة الجديدة."));
    });
  } finally { db.close(); }
}

export async function deleteIsolatedCompany(companyId: string): Promise<CompaniesRegistry> {
  if (companyId === SNAPSHOT_KEY) throw new Error("لا يمكن حذف الشركة الأساسية.");
  const db = await openDatabase();
  const key = snapshotKeyForCompany(companyId);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const regReq = store.get(REGISTRY_KEY);
      let nextRegistry: CompaniesRegistry | null = null;
      let errMsg = "";
      regReq.onsuccess = () => {
        const existing = regReq.result as CompaniesRegistry | undefined;
        if (!existing || !existing.companies.some((c) => c.id === companyId)) {
          errMsg = "الشركة المطلوب حذفها غير موجودة.";
          tx.abort();
          return;
        }
        if (existing.activeCompanyId === companyId) {
          errMsg = "لا يمكن حذف الشركة النشطة حالياً؛ انتقل إلى شركة أخرى أولاً.";
          tx.abort();
          return;
        }
        if (existing.companies.length <= 1) {
          errMsg = "لا يمكن حذف آخر شركة مسجلة.";
          tx.abort();
          return;
        }
        nextRegistry = {
          activeCompanyId: existing.activeCompanyId,
          companies: existing.companies.filter((c) => c.id !== companyId),
        };
        store.delete(key);
        store.put(nextRegistry, REGISTRY_KEY);
      };
      tx.oncomplete = () => resolve(nextRegistry!);
      tx.onerror = () => reject(transactionError(tx, "تعذر حذف مساحة الشركة."));
      tx.onabort = () => reject(new Error(errMsg || "أُلغي حذف الشركة."));
    });
  } finally { db.close(); }
}

export async function readManagerCredential(): Promise<ManagerCredential | null> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SECURITY_STORE, "readonly");
      const request = tx.objectStore(SECURITY_STORE).get("manager-password");
      request.onsuccess = () => resolve((request.result as ManagerCredential | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("تعذر قراءة إعداد حماية المدير."));
    });
  } finally { db.close(); }
}

export async function saveManagerCredential(credential: ManagerCredential): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SECURITY_STORE, "readwrite");
      const store = tx.objectStore(SECURITY_STORE);
      const existing = store.get("manager-password");
      let alreadyConfigured = false;
      existing.onsuccess = () => {
        alreadyConfigured = existing.result !== undefined;
        if (alreadyConfigured) { tx.abort(); return; }
        store.add(credential, "manager-password");
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(transactionError(tx, "تعذر حفظ كلمة مرور المدير."));
      tx.onabort = () => reject(new Error(alreadyConfigured ? "تم إعداد كلمة مرور المدير بالفعل." : "أُلغيت عملية حفظ كلمة مرور المدير."));
    });
  } finally { db.close(); }
}
