import type { JEntry } from "@/lib/demo-data";
import type { CurCode } from "@/lib/format";

/**
 * Mizan Local-First browser store.
 * IndexedDB is the durable local source for the current Next.js web client.
 * Desktop/mobile SQLite adapters can implement the same snapshot contract later.
 */
const DB_NAME = "mizan-smart-erp";
const DB_VERSION = 1;
const STORE_NAME = "app-state";
const SNAPSHOT_KEY = "primary";

export interface LocalSnapshot {
  schemaVersion: 1;
  entries: JEntry[];
  rates: Record<CurCode, number>;
  displayCur: CurCode;
  updatedAt: string;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("التخزين المحلي IndexedDB غير متاح في هذا المتصفح."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("تعذر فتح قاعدة البيانات المحلية."));
    request.onblocked = () => reject(new Error("تحديث قاعدة البيانات المحلية متوقف بسبب نافذة أخرى مفتوحة."));
  });
}

export async function readLocalSnapshot(): Promise<LocalSnapshot | null> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
      request.onsuccess = () => resolve((request.result as LocalSnapshot | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("تعذرت قراءة البيانات المحلية."));
      transaction.onabort = () => reject(transaction.error ?? new Error("أُلغيت قراءة البيانات المحلية."));
    });
  } finally {
    database.close();
  }
}

export async function writeLocalSnapshot(snapshot: Omit<LocalSnapshot, "updatedAt">): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(
        { ...snapshot, updatedAt: new Date().toISOString() } satisfies LocalSnapshot,
        SNAPSHOT_KEY,
      );
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("تعذر حفظ البيانات المحلية."));
      transaction.onabort = () => reject(transaction.error ?? new Error("أُلغيت عملية حفظ البيانات المحلية."));
    });
  } finally {
    database.close();
  }
}
