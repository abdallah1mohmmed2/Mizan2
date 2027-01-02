"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  Share2,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Panel } from "@/components/ui/ui";
import {
  exportCheckpointSqlite,
  importSqliteBinaryFile,
  loadOrSyncSqlite,
  syncLiveAppToSqlite,
  type SqliteDbStatus,
} from "@/lib/sqlite-db";
import {
  SQLITE_EXPORT_FILENAME,
  downloadOrShareSqliteBlob,
  shareSqliteFileIfSupported,
  type SqliteMigrationReport,
} from "@/lib/sqlite-migrations";
import { SQLITE_SCHEMA_VERSION, SQLITE_TABLES_META } from "@/lib/sqlite-schema";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SqliteDirectBackupCard() {
  const { storageReady, toast } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<SqliteDbStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastCheckpointInfo, setLastCheckpointInfo] = useState<string>("");
  const [importReport, setImportReport] = useState<{
    fileName: string;
    status: SqliteDbStatus;
    migration: SqliteMigrationReport;
  } | null>(null);

  useEffect(() => {
    if (!storageReady) return;
    let active = true;
    loadOrSyncSqlite()
      .then(({ db, status: next }) => {
        if (active) setStatus(next);
        db.close();
      })
      .catch(() => {
        // Keep UI calm; user can trigger manual sync/export
      });
    return () => {
      active = false;
    };
  }, [storageReady]);

  const handleExport = async (mode: "download" | "share") => {
    setBusy(true);
    try {
      const { db, status: synced } = await syncLiveAppToSqlite();
      try {
        const prepared = exportCheckpointSqlite(db);
        setStatus({ ...synced, byteSize: prepared.byteSize, schemaVersion: prepared.schemaVersion });
        const cpLabel = prepared.walCheckpoint.executed
          ? `WAL Checkpoint: OK (${prepared.walCheckpoint.journalMode})`
          : `الوضع: ${prepared.walCheckpoint.journalMode}`;
        setLastCheckpointInfo(`${cpLabel} · ${formatBytes(prepared.byteSize)} · v${prepared.schemaVersion}`);

        if (mode === "share") {
          const outcome = await shareSqliteFileIfSupported(prepared.bytes, SQLITE_EXPORT_FILENAME);
          toast(
            "success",
            outcome === "shared"
              ? `تم فتح المشاركة لملف ${SQLITE_EXPORT_FILENAME}`
              : `تم تحميل ملف ${SQLITE_EXPORT_FILENAME}`,
            `دُمجت جميع العمليات (wal_checkpoint) — المخطط v${prepared.schemaVersion}.`,
          );
        } else {
          downloadOrShareSqliteBlob(prepared.bytes, SQLITE_EXPORT_FILENAME);
          toast(
            "success",
            `تم تصدير النسخة المباشرة ${SQLITE_EXPORT_FILENAME}`,
            `دُمجت الذاكرة المؤقتة (PRAGMA wal_checkpoint(TRUNCATE)) — حجم الملف ${formatBytes(prepared.byteSize)}.`,
          );
        }
      } finally {
        db.close();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // User dismissed native share sheet cleanly
        return;
      }
      toast("error", "تعذر تصدير قاعدة SQLite", err instanceof Error ? err.message : "خطأ غير متوقع.");
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setImportReport(null);
    try {
      const buf = await file.arrayBuffer();
      const { db, status: importedStatus, migrationReport } = await importSqliteBinaryFile(new Uint8Array(buf));
      db.close();
      setStatus(importedStatus);
      setImportReport({ fileName: file.name, status: importedStatus, migration: migrationReport });
      toast(
        "info",
        migrationReport.migrated
          ? `تم استيراد وترقية مرآة SQLite (v${migrationReport.fromVersion} ← v${migrationReport.toVersion}) دون استبدال بيانات التطبيق`
          : `تم استيراد ${file.name} في مرآة SQLite دون استبدال بيانات التطبيق`,
        `${importedStatus.tableCount} جدولاً · ${importedStatus.totalRows.toLocaleString("en-US")} سجلاً — لاستعادة البيانات التشغيلية الكاملة استخدم استعادة JSON أعلاه.`,
      );
    } catch (err) {
      toast("error", "فشل استيراد ملف SQLite", err instanceof Error ? err.message : "الملف غير صالح.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <Panel
      title="النسخ المباشر عبر SQLite (mizan.db) — نقل سريع بين الهاتف والويندوز"
      icon={<Database size={17} className="text-blue-mid" />}
      bodyClass="p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl space-y-1.5 text-xs leading-relaxed text-muted">
          <p>
            تُبنى لقطة محمولة ضمن معاملة SQL واحدة في ملف
            <b className="mx-1 font-mono text-navy-900">{SQLITE_EXPORT_FILENAME}</b>
            تضم الحسابات والفواتير والأصناف والـ 11 قطاعاً و52 نشاطاً للنقل أو الاستعلام الخارجي.
          </p>
          <p className="text-[11px] font-semibold text-amber-800">
            ملاحظة مهمة: استيراد ملف <span dir="ltr" className="font-mono">.db</span> يتحقق من سلامته ويرقّي مخططه ويحفظه داخل مرآة SQLite للمعاينة فقط، ولا يستعيد بيانات التطبيق التشغيلية الأساسية تلقائياً (لاستعادة كاملة تضم الدفعات والـ opKey استخدم ملف النسخة الاحتياطية JSON).
          </p>
          <p className="text-[11px]">
            يُنفَّذ تلقائياً <span dir="ltr" className="font-mono font-bold text-navy-900">PRAGMA wal_checkpoint(TRUNCATE);</span> قبل كل تصدير لضمان دمج آخر العمليات في الملف الرئيسي.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Btn variant="primary" size="sm" disabled={!storageReady || busy} onClick={() => void handleExport("download")}>
            {busy ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
            تصدير {SQLITE_EXPORT_FILENAME}
          </Btn>
          <Btn variant="secondary" size="sm" disabled={!storageReady || busy} onClick={() => void handleExport("share")}>
            <Share2 size={14} />
            مشاركة (واتساب / Drive)
          </Btn>
          <input
            ref={fileRef}
            type="file"
            accept=".db,.sqlite,.sqlite3"
            className="hidden"
            onChange={(e) => void handleImport(e.target.files?.[0] ?? null)}
          />
          <Btn variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}>
            <Upload size={14} />
            استيراد {SQLITE_EXPORT_FILENAME}
          </Btn>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
        <Badge tone="blue">إصدار المخطط: v{status?.schemaVersion ?? SQLITE_SCHEMA_VERSION}</Badge>
        <Badge tone="navy">{status?.tableCount ?? SQLITE_TABLES_META.length} جدولاً</Badge>
        {status && <Badge tone="green">{status.totalRows.toLocaleString("en-US")} سجل</Badge>}
        {status && <Badge tone="gray"><span dir="ltr">{formatBytes(status.byteSize)}</span></Badge>}
        {status?.integrity === "ok" && (
          <Badge tone="green">
            <ShieldCheck size={12} className="inline" /> سلامة: ok
          </Badge>
        )}
        {lastCheckpointInfo && (
          <span className="text-[11px] font-bold text-ok" dir="ltr">
            {lastCheckpointInfo}
          </span>
        )}
      </div>

      {importReport && (
        <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs text-navy-900">
          <div className="flex flex-wrap items-center gap-2 font-extrabold text-amber-900">
            <CheckCircle2 size={15} />
            <span>تم حفظ الملف «{importReport.fileName}» في مرآة SQLite بعد التحقق من سلامته — دون تعديل بيانات التطبيق الأساسية</span>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-navy-800">
            <span>الجداول: <b className="num">{importReport.status.tableCount}</b></span>
            <span>السجلات: <b className="num">{importReport.status.totalRows.toLocaleString("en-US")}</b></span>
            <span>
              حالة المخطط:{" "}
              {importReport.migration.migrated ? (
                <b className="text-blue-mid">
                  ترقية تلقائية v{importReport.migration.fromVersion} ← v{importReport.migration.toVersion} ({importReport.migration.appliedSteps.length} خطوة)
                </b>
              ) : (
                <b className="text-ok">متطابق (v{importReport.migration.toVersion})</b>
              )}
            </span>
          </div>
          <p className="text-[11px] text-amber-800">
            يمكنك معاينة جداوله أو تنفيذ استعلامات SQL عليه من صفحة قاعدة البيانات، أما استعادة بيانات التطبيق الحية فتتم عبر استعادة نسخة JSON الاحتياطية.
          </p>
        </div>
      )}
    </Panel>
  );
}
