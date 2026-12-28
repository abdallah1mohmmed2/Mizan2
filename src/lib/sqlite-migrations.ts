import type { Database } from "sql.js";
import { SQLITE_DDL, SQLITE_SCHEMA_VERSION } from "./sqlite-schema";

export const SQLITE_EXPORT_FILENAME = "mizan.db";
export const MAX_SQLITE_IMPORT_BYTES = 100 * 1024 * 1024; // 100 MB safety cap
export const SQLITE_MAGIC_BYTES = new Uint8Array([
  0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66,
  0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00,
]); // "SQLite format 3\0"

export const MIGRATION_HISTORY_PREF_KEY = "sqlite_schema_migrations";

export interface SqliteMigrationStep {
  version: number;
  name: string;
  descriptionAr: string;
  apply: (db: Database) => void;
}

export interface SqliteMigrationRecord {
  version: number;
  name: string;
  appliedAt: string;
}

export interface SqliteMigrationReport {
  fromVersion: number;
  toVersion: number;
  migrated: boolean;
  appliedSteps: SqliteMigrationRecord[];
}

export interface WalCheckpointResult {
  executed: boolean;
  journalMode: string;
  busy: number;
  logPages: number;
  checkpointedPages: number;
}

export interface PreparedSqliteExport {
  bytes: Uint8Array;
  byteSize: number;
  schemaVersion: number;
  integrity: string;
  walCheckpoint: WalCheckpointResult;
  exportedAt: string;
}

export function hasSqliteMagicHeader(bytes: Uint8Array): boolean {
  if (!bytes || bytes.byteLength < SQLITE_MAGIC_BYTES.length) return false;
  for (let i = 0; i < SQLITE_MAGIC_BYTES.length; i++) {
    if (bytes[i] !== SQLITE_MAGIC_BYTES[i]) return false;
  }
  return true;
}

export function validateSqliteFileBytes(bytes: Uint8Array): string | null {
  if (!bytes || bytes.byteLength === 0) {
    return "الملف المحدد فارغ ولا يحتوي على قاعدة بيانات SQLite.";
  }
  if (bytes.byteLength > MAX_SQLITE_IMPORT_BYTES) {
    return "حجم الملف يتجاوز الحد الأقصى المسموح به (100 ميجابايت).";
  }
  if (!hasSqliteMagicHeader(bytes)) {
    return "هذا الملف ليس قاعدة بيانات SQLite 3 صالحة (ترويسة SQLite format 3 غير مطابقة).";
  }
  return null;
}

export function getSqliteSchemaVersion(db: Database): number {
  const res = db.exec("PRAGMA user_version;");
  const val = res[0]?.values?.[0]?.[0];
  return typeof val === "number" && Number.isFinite(val) ? val : 0;
}

export function setSqliteSchemaVersion(db: Database, version: number): void {
  const safeVer = Math.max(0, Math.floor(version));
  db.run(`PRAGMA user_version = ${safeVer};`);
}

function tableExists(db: Database, tableName: string): boolean {
  const res = db.exec(
    `SELECT 1 FROM sqlite_master WHERE type='table' AND name='${tableName.replace(/'/g, "''")}' LIMIT 1;`,
  );
  return (res[0]?.values?.length ?? 0) > 0;
}

function columnExists(db: Database, tableName: string, columnName: string): boolean {
  if (!tableExists(db, tableName)) return false;
  const res = db.exec(`PRAGMA table_info("${tableName.replace(/"/g, '""')}");`);
  const rows = res[0]?.values ?? [];
  return rows.some((r) => String(r[1]) === columnName);
}

function readMigrationHistory(db: Database): SqliteMigrationRecord[] {
  if (!tableExists(db, "app_preferences")) return [];
  try {
    const res = db.exec(
      `SELECT value_json FROM app_preferences WHERE pref_key = '${MIGRATION_HISTORY_PREF_KEY}' LIMIT 1;`,
    );
    const raw = res[0]?.values?.[0]?.[0];
    if (typeof raw !== "string" || !raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SqliteMigrationRecord[]) : [];
  } catch {
    return [];
  }
}

function writeMigrationHistory(db: Database, records: SqliteMigrationRecord[], now: string): void {
  if (!tableExists(db, "app_preferences")) return;
  db.run(
    `INSERT OR REPLACE INTO app_preferences (pref_key, value_json, updated_at) VALUES (?, ?, ?);`,
    [MIGRATION_HISTORY_PREF_KEY, JSON.stringify(records), now],
  );
}

/**
 * Forward-only, idempotent SQLite migrations.
 * Preserves the exact 46-table normalized schema contract by storing version in
 * SQLite's native PRAGMA user_version and recording audit history inside app_preferences.
 */
export const SQLITE_MIGRATIONS: SqliteMigrationStep[] = [
  {
    version: 1,
    name: "ensure_base_46_tables",
    descriptionAr: "ضمان وجود الـ 46 جدولاً والعروض التقارير الأساسية.",
    apply: (db) => {
      db.run(SQLITE_DDL);
      // Reset user_version temporarily to 1 so subsequent migrations run deterministically.
      setSqliteSchemaVersion(db, 1);
    },
  },
  {
    version: 2,
    name: "sync_indexes_and_transfer_metadata",
    descriptionAr: "إضافة فهارس الأداء للمزامنة بين الهاتف والويندوز وتحديث بيانات القيود.",
    apply: (db) => {
      if (tableExists(db, "journal_entries")) {
        if (!columnExists(db, "journal_entries", "base_rate")) {
          db.run(`ALTER TABLE journal_entries ADD COLUMN base_rate REAL NOT NULL DEFAULT 1;`);
        }
        db.run(`CREATE INDEX IF NOT EXISTS idx_entries_company_status ON journal_entries(company_id, status);`);
      }
      if (tableExists(db, "ops_records")) {
        db.run(`CREATE INDEX IF NOT EXISTS idx_ops_records_date ON ops_records(company_id, record_date);`);
      }
      // Reconcile older v1 databases missing any newer tables/views without touching existing rows.
      db.run(SQLITE_DDL);
      setSqliteSchemaVersion(db, 2);
    },
  },
  {
    version: 3,
    name: "add_integrated_clinic_tables",
    descriptionAr: "إضافة جدولي الزيارات السريرية (medical_visits) والروشتات وطلبات المختبر والأشعة (prescriptions_and_orders).",
    apply: (db) => {
      db.run(SQLITE_DDL);
      db.run(`CREATE INDEX IF NOT EXISTS idx_medical_visits_patient ON medical_visits(company_id, patient_id);`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_medical_visits_doctor ON medical_visits(company_id, doctor_id);`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_medical_visits_dept ON medical_visits(company_id, department_type);`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_rx_orders_visit ON prescriptions_and_orders(company_id, visit_id);`);
      setSqliteSchemaVersion(db, 3);
    },
  },
];

export function runSqliteMigrations(
  db: Database,
  targetVersion = SQLITE_SCHEMA_VERSION,
  now = new Date().toISOString(),
): SqliteMigrationReport {
  const fromVersion = getSqliteSchemaVersion(db);
  if (fromVersion > targetVersion) {
    throw new Error(
      `إصدار قاعدة البيانات المستوردة (v${fromVersion}) أحدث من إصدار التطبيق الحالي (v${targetVersion}). يرجى تحديث التطبيق أولاً ثم إعادة الاستيراد.`,
    );
  }
  if (fromVersion === targetVersion) {
    return { fromVersion, toVersion: targetVersion, migrated: false, appliedSteps: [] };
  }

  const pending = SQLITE_MIGRATIONS.filter((m) => m.version > fromVersion && m.version <= targetVersion).sort(
    (a, b) => a.version - b.version,
  );
  const appliedSteps: SqliteMigrationRecord[] = [];
  const existingHistory = readMigrationHistory(db);

  db.run("PRAGMA foreign_keys = OFF;");
  db.run("BEGIN TRANSACTION;");
  try {
    for (const step of pending) {
      step.apply(db);
      setSqliteSchemaVersion(db, step.version);
      appliedSteps.push({
        version: step.version,
        name: step.name,
        appliedAt: now,
      });
    }
    setSqliteSchemaVersion(db, targetVersion);
    const mergedHistory = [...existingHistory, ...appliedSteps];
    writeMigrationHistory(db, mergedHistory, now);
    db.run("COMMIT;");
  } catch (err) {
    db.run("ROLLBACK;");
    throw err;
  } finally {
    db.run("PRAGMA foreign_keys = ON;");
  }

  return {
    fromVersion,
    toVersion: targetVersion,
    migrated: appliedSteps.length > 0,
    appliedSteps,
  };
}

/**
 * Executes PRAGMA wal_checkpoint(TRUNCATE) to flush any pending WAL frames into the
 * main SQLite database file before copying/exporting.
 */
export function runWalCheckpointTruncate(db: Database): WalCheckpointResult {
  let journalMode = "memory";
  try {
    const jmRes = db.exec("PRAGMA journal_mode;");
    const jmVal = jmRes[0]?.values?.[0]?.[0];
    if (typeof jmVal === "string" && jmVal) journalMode = jmVal.toLowerCase();
  } catch {
    journalMode = "unknown";
  }

  let busy = 0;
  let logPages = 0;
  let checkpointedPages = 0;
  let executed = false;

  try {
    const res = db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    executed = true;
    const row = res[0]?.values?.[0];
    if (row && row.length >= 3) {
      busy = Number(row[0]) || 0;
      logPages = Number(row[1]) || 0;
      checkpointedPages = Number(row[2]) || 0;
    }
  } catch {
    executed = false;
  }

  return { executed, journalMode, busy, logPages, checkpointedPages };
}

export function prepareSqliteForExport(
  db: Database,
  exportedAt = new Date().toISOString(),
): PreparedSqliteExport {
  const walCheckpoint = runWalCheckpointTruncate(db);
  setSqliteSchemaVersion(db, SQLITE_SCHEMA_VERSION);
  const integrityRes = db.exec("PRAGMA integrity_check;");
  const integrity = String(integrityRes[0]?.values?.[0]?.[0] ?? "unknown");
  if (integrity !== "ok") {
    throw new Error(`تعذر تصدير قاعدة البيانات — فشل فحص السلامة: ${integrity}`);
  }
  const raw = db.export();
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  return {
    bytes: copy,
    byteSize: copy.byteLength,
    schemaVersion: getSqliteSchemaVersion(db),
    integrity,
    walCheckpoint,
    exportedAt,
  };
}

export function downloadOrShareSqliteBlob(
  bytes: Uint8Array,
  filename = SQLITE_EXPORT_FILENAME,
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: "application/x-sqlite3" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function shareSqliteFileIfSupported(
  bytes: Uint8Array,
  filename = SQLITE_EXPORT_FILENAME,
): Promise<"shared" | "downloaded"> {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof File !== "undefined") {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const file = new File([copy], filename, { type: "application/x-sqlite3" });
    const canShareFiles =
      typeof navigator.canShare === "function" ? navigator.canShare({ files: [file] }) : false;
    if (canShareFiles) {
      await navigator.share({
        title: "نسخة ميزان الذكي الاحتياطية (mizan.db)",
        text: "ملف قاعدة بيانات SQLite موحد بعد تنفيذ WAL Checkpoint.",
        files: [file],
      });
      return "shared";
    }
  }
  downloadOrShareSqliteBlob(bytes, filename);
  return "downloaded";
}
