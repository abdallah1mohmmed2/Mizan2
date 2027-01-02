"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Database } from "sql.js";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database as DatabaseIcon,
  Download,
  FileCode2,
  Layers,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  Terminal,
  Upload,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn } from "@/components/ui/ui";
import {
  activitySqliteFilename,
  countHiddenOtherActivityItems,
  loadActivityScopesRegistry,
} from "@/lib/activity-isolation";
import { ALL_BUSINESS_PROFILE_LIST } from "@/lib/business-profiles";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import {
  exportCheckpointSqlite,
  importSqliteBinaryFile,
  loadOrSyncSqlite,
  runReadOnlyQuery,
  syncActivityToSqlite,
  syncLiveAppToSqlite,
  type SqlQueryResult,
  type SqliteDbStatus,
} from "@/lib/sqlite-db";
import {
  SQLITE_EXPORT_FILENAME,
  downloadOrShareSqliteBlob,
} from "@/lib/sqlite-migrations";
import {
  DOMAIN_LABELS,
  SQLITE_DDL,
  SQLITE_SCHEMA_VERSION,
  SQLITE_TABLES_META,
  type TableDomain,
} from "@/lib/sqlite-schema";
import { SqliteSqlConsole } from "./SqliteSqlConsole";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const KPI = "rounded-2xl border border-line/90 bg-white/90 p-4 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

type TabId = "tables" | "coverage" | "sql" | "ddl";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SqliteManager() {
  const {
    toast,
    activeCompanyId,
    workspaceCompanyId,
    companies,
    businessProfile,
    items,
  } = useApp();
  const dbRef = useRef<Database | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [status, setStatus] = useState<SqliteDbStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [exportingActivity, setExportingActivity] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("tables");
  const [domainFilter, setDomainFilter] = useState<TableDomain | "all">("all");
  const [search, setSearch] = useState("");
  const [selectedTable, setSelectedTable] = useState<string>("sectors_catalog");
  const [preview, setPreview] = useState<SqlQueryResult | null>(null);
  const [coverageRows, setCoverageRows] = useState<SqlQueryResult | null>(null);

  const hydrateViews = useCallback((db: Database, tableToPreview: string) => {
    try {
      setPreview(runReadOnlyQuery(db, `SELECT * FROM "${tableToPreview}" LIMIT 25`));
    } catch {
      setPreview(null);
    }
    try {
      setCoverageRows(runReadOnlyQuery(db, `SELECT order_no, sector_name, activity_id, activity_name, ops_table, ops_route, sector_record_count FROM v_activity_coverage`));
    } catch {
      setCoverageRows(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    loadOrSyncSqlite()
      .then(({ db, status: nextStatus }) => {
        if (!mounted) {
          db.close();
          return;
        }
        dbRef.current?.close();
        dbRef.current = db;
        setStatus(nextStatus);
        hydrateViews(db, "sectors_catalog");
      })
      .catch((err) => {
        if (mounted) toast("error", err instanceof Error ? err.message : "تعذر تهيئة قاعدة SQLite.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
      dbRef.current?.close();
      dbRef.current = null;
    };
  }, [hydrateViews, toast]);

  const handleSync = async () => {
    setBusy(true);
    try {
      const { db, status: nextStatus } = await syncLiveAppToSqlite();
      dbRef.current?.close();
      dbRef.current = db;
      setStatus(nextStatus);
      hydrateViews(db, selectedTable);
      toast("success", `تمت مزامنة ${nextStatus.tableCount} جدولاً (${nextStatus.totalRows} صفاً) بنجاح.`);
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "تعذرت مزامنة قاعدة SQLite.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSqlite = () => {
    const db = dbRef.current;
    if (!db) return;
    try {
      const prepared = exportCheckpointSqlite(db);
      downloadOrShareSqliteBlob(prepared.bytes, SQLITE_EXPORT_FILENAME);
      setStatus((prev) =>
        prev ? { ...prev, byteSize: prepared.byteSize, schemaVersion: prepared.schemaVersion, integrity: prepared.integrity } : prev,
      );
      toast(
        "success",
        `تم تصدير ${SQLITE_EXPORT_FILENAME} (${formatBytes(prepared.byteSize)}) بعد تنفيذ PRAGMA wal_checkpoint(TRUNCATE) — إصدار v${prepared.schemaVersion}.`,
      );
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "تعذر تصدير ملف قاعدة البيانات.");
    }
  };

  const realCompany = useMemo(
    () => companies.find((c) => c.id === workspaceCompanyId),
    [companies, workspaceCompanyId],
  );
  const activityFilename = useMemo(
    () => activitySqliteFilename(workspaceCompanyId, businessProfile.id),
    [workspaceCompanyId, businessProfile.id],
  );
  const itemMeta = useMemo(
    () => loadAllItemMeta(activeCompanyId),
    [activeCompanyId],
  );
  const hiddenOtherItemsCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const profileNameMap = useMemo(
    () => new Map(ALL_BUSINESS_PROFILE_LIST.map((p) => [p.id, p.name])),
    [],
  );
  const initializedActivities = (() => {
    const list = loadActivityScopesRegistry(workspaceCompanyId);
    return list.includes(businessProfile.id) ? list : [...list, businessProfile.id];
  })();

  const handleExportActivitySqlite = async () => {
    setExportingActivity(true);
    let actDb: Database | null = null;
    try {
      const result = await syncActivityToSqlite({
        scopeId: activeCompanyId,
        companyName: realCompany?.name ?? "الشركة الرئيسية",
        baseCurrency: realCompany?.baseCurrency ?? "YER",
        createdAt: realCompany?.createdAt,
      });
      actDb = result.db;
      downloadOrShareSqliteBlob(result.bytes, activityFilename);
      toast(
        "success",
        `تم تصدير قاعدة النشاط المعزولة ${activityFilename} (${formatBytes(result.status.byteSize)} · ${result.status.totalRows} صفاً) بعد تنفيذ PRAGMA wal_checkpoint(TRUNCATE).`,
      );
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "تعذر تصدير قاعدة النشاط المعزولة.");
    } finally {
      actDb?.close();
      setExportingActivity(false);
    }
  };

  const handleDownloadDdl = () => {
    const blob = new Blob([SQLITE_DDL], { type: "text/sql;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mizan-smart-erp-schema.sql";
    a.click();
    URL.revokeObjectURL(url);
    toast("success", `تم تحميل مخطط SQL الكامل (${SQLITE_TABLES_META.length} جدولاً).`);
  };

  const handleCopyDdl = async () => {
    try {
      await navigator.clipboard.writeText(SQLITE_DDL);
      toast("success", "تم نسخ مخطط SQL إلى الحافظة.");
    } catch {
      toast("warn", "تعذر النسخ التلقائي؛ استخدم زر التحميل.");
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const { db, status: nextStatus, migrationReport } = await importSqliteBinaryFile(new Uint8Array(buf));
      dbRef.current?.close();
      dbRef.current = db;
      setStatus(nextStatus);
      hydrateViews(db, "sectors_catalog");
      toast(
        "info",
        migrationReport.migrated
          ? `تم استيراد وترقية مرآة SQLite (v${migrationReport.fromVersion} ← v${migrationReport.toVersion}) — دون تعديل البيانات التشغيلية`
          : `تم استيراد ملف SQLite للمعاينة والاستعلام (${nextStatus.tableCount} جدولاً · v${nextStatus.schemaVersion}) — دون تعديل البيانات التشغيلية`,
        "لاستعادة بيانات التطبيق الأساسية كاملة استخدم النسخة الاحتياطية JSON من صفحة النسخ الاحتياطي.",
      );
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "ملف SQLite غير صالح.");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSelectTable = (name: string) => {
    setSelectedTable(name);
    if (!dbRef.current) return;
    try {
      setPreview(runReadOnlyQuery(dbRef.current, `SELECT * FROM "${name}" LIMIT 25`));
    } catch {
      setPreview(null);
    }
  };

  const handleRunQuery = (sql: string): SqlQueryResult => {
    if (!dbRef.current) throw new Error("قاعدة SQLite غير جاهزة بعد.");
    return runReadOnlyQuery(dbRef.current, sql);
  };

  const rowCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of status?.tables ?? []) map.set(t.name, t.rowCount);
    return map;
  }, [status]);

  const filteredTables = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SQLITE_TABLES_META.filter((t) => {
      if (domainFilter !== "all" && t.domain !== domainFilter) return false;
      if (!q) return true;
      return `${t.name} ${t.titleAr} ${t.description}`.toLowerCase().includes(q);
    });
  }, [domainFilter, search]);

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line/90 bg-white/90 px-6 py-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-ink sm:text-2xl">
            <DatabaseIcon className="h-6 w-6 text-blue-600" />
            قاعدة بيانات SQLite الموحّدة ({SQLITE_TABLES_META.length} جدولاً)
          </h1>
          <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
            مرآة SQLite 3 محلية متزامنة للاستعلام والتقارير والتصدير المحمول (الكتابة التشغيلية اليومية تتم حالياً في التخزين المحلي للمتصفح).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Btn variant="primary" size="sm" disabled={busy || loading} onClick={handleSync}>
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
            مزامنة وتحديث
          </Btn>
          <Btn variant="secondary" size="sm" disabled={!status} onClick={handleDownloadSqlite}>
            <Download className="h-4 w-4" />
            تصدير {SQLITE_EXPORT_FILENAME}
          </Btn>
          <Btn variant="secondary" size="sm" onClick={handleDownloadDdl}>
            <FileCode2 className="h-4 w-4" />
            تحميل .sql
          </Btn>
          <input
            ref={fileInputRef}
            type="file"
            accept=".db,.sqlite,.sqlite3"
            className="hidden"
            onChange={(e) => handleImportFile(e.target.files?.[0] ?? null)}
          />
          <Btn variant="outline" size="sm" disabled={busy} onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" />
            استيراد {SQLITE_EXPORT_FILENAME}
          </Btn>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className={KPI}>
          <div className="text-[11px] font-bold text-muted">الجداول</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700">{status?.tableCount ?? SQLITE_TABLES_META.length}</div>
        </div>
        <div className={KPI}>
          <div className="text-[11px] font-bold text-muted">القطاعات</div>
          <div className="mt-1 text-2xl font-extrabold text-ink">{status?.sectorCount ?? 11}</div>
        </div>
        <div className={KPI}>
          <div className="text-[11px] font-bold text-muted">الأنشطة</div>
          <div className="mt-1 text-2xl font-extrabold text-ink">{status?.activityCount ?? 52}</div>
        </div>
        <div className={KPI}>
          <div className="text-[11px] font-bold text-muted">إجمالي السجلات</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">{(status?.totalRows ?? 0).toLocaleString("en-US")}</div>
        </div>
        <div className={KPI}>
          <div className="text-[11px] font-bold text-muted">حجم الملف</div>
          <div className="mt-1 text-2xl font-extrabold text-ink">
            {status ? <span dir="ltr">{formatBytes(status.byteSize)}</span> : "—"}
          </div>
        </div>
        <div className={KPI}>
          <div className="text-[11px] font-bold text-muted">سلامة القاعدة والمخطط</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm font-extrabold text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
            <span>{status?.integrity === "ok" ? "ok" : loading ? "جارٍ" : status?.integrity ?? "—"}</span>
            <Badge tone="blue">v{status?.schemaVersion ?? SQLITE_SCHEMA_VERSION}</Badge>
          </div>
        </div>
      </section>

      <section
        data-testid="sqlite-mirror-notice"
        className="flex items-start gap-3 rounded-2xl border border-amber-300/90 bg-amber-50/90 px-4 py-3 text-xs text-amber-950"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="space-y-1 leading-relaxed">
          <div className="font-extrabold">توضيح معماري: وضع مرآة SQLite الحالية</div>
          <p className="text-[11px] font-medium text-amber-900">
            • <b>مصدر الحقيقة التشغيلي:</b> عمليات الإضافة والتعديل والحذف اليومية تُحفظ حالياً في <span dir="ltr" className="font-mono">localStorage / IndexedDB</span>، ولا تُكتب مباشرةً في SQLite؛ لذا فإن نجاح استعلامات SQL لا يُغني عن اختبار دورة العمليات داخل شاشات التطبيق.
          </p>
          <p className="text-[11px] font-medium text-amber-900">
            • <b>إعادة البناء والاستيراد:</b> تُعاد تعبئة جداول SQLite ضمن معاملة SQL واحدة تحمي من الفشل الجزئي، أما استيراد ملف <span dir="ltr" className="font-mono">.db</span> فيحفظ المرآة للمعاينة والاستعلام فقط <b>ولا يستبدل بيانات التطبيق الأساسية تلقائياً</b> (استخدم النسخة الاحتياطية JSON من صفحة النسخ الاحتياطي لاستعادة البيانات الكاملة).
          </p>
          <p className="text-[11px] font-medium text-amber-900">
            • <b>محوّل Android / Windows الأصلي:</b> غير مُفعَّل في نسخة الويب الحالية وما يزال ضمن الربط المستقبلي خلف واجهة المستودع.
          </p>
        </div>
      </section>

      <section className={`${CARD} p-5`} aria-label="عزل قاعدة البيانات لكل نشاط">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Lock className="h-5 w-5 text-emerald-600" />
              عزل قاعدة البيانات لكل نشاط
            </h2>
            <p className="mt-1 text-xs font-medium text-muted">
              لكل نشاط قاعدة بيانات ومفاتيح تخزين وملف SQLite مستقل تماماً لمنع تداخل الأصناف أو القيود أو الفواتير أو البيانات التشغيلية.
            </p>
          </div>

          <Btn
            variant="primary"
            size="sm"
            disabled={exportingActivity || loading}
            onClick={handleExportActivitySqlite}
          >
            <Download className={`h-4 w-4 ${exportingActivity ? "animate-pulse" : ""}`} />
            {exportingActivity ? "جارٍ تجهيز الملف..." : "تصدير قاعدة هذا النشاط فقط (.db)"}
          </Btn>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-line/80 bg-slate-50/70 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-muted">الشركة الحالية</div>
            <div className="mt-0.5 truncate text-xs font-extrabold text-ink">
              {realCompany?.name ?? "الشركة الرئيسية"}
            </div>
          </div>
          <div className="rounded-2xl border border-line/80 bg-slate-50/70 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-muted">النشاط النشط المعزول</div>
            <div className="mt-0.5 truncate text-xs font-extrabold text-blue-700">
              {businessProfile.name}
            </div>
          </div>
          <div className="rounded-2xl border border-line/80 bg-slate-50/70 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-muted">معرّف النطاق المعزول</div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-bold text-ink" dir="ltr">
              {activeCompanyId}
            </div>
          </div>
          <div className="rounded-2xl border border-line/80 bg-slate-50/70 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-muted">ملف SQLite المستقل</div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-bold text-emerald-700" dir="ltr">
              {activityFilename}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-muted">
              القواعد المعزولة المهيّأة ({initializedActivities.length}):
            </span>
            {initializedActivities.map((actId) => {
              const profileName = profileNameMap.get(actId) ?? actId;
              const isCurrent = actId === businessProfile.id;
              return (
                <span
                  key={actId}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                    isCurrent
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-line bg-surface text-ink"
                  }`}
                >
                  <span>{profileName}</span>
                  <span className="font-mono text-[10px] text-muted" dir="ltr">
                    {actId}
                  </span>
                </span>
              );
            })}
          </div>

          <Badge tone={hiddenOtherItemsCount === 0 ? "green" : "amber"}>
            {hiddenOtherItemsCount === 0
              ? `فحص العزل: 0 صنف من نشاط آخر (${items.length} صنف)`
              : `تحذير: ${hiddenOtherItemsCount} صنف يتبع نشاطاً آخر`}
          </Badge>
        </div>
      </section>

      <nav className="flex flex-wrap gap-2" aria-label="أقسام إدارة قاعدة البيانات">
        {[
          { id: "tables" as const, label: `الجداول (${SQLITE_TABLES_META.length} جدولاً)`, icon: Table2 },
          { id: "coverage" as const, label: "تغطية القطاعات والأنشطة", icon: Layers },
          { id: "sql" as const, label: "محرر SQL", icon: Terminal },
          { id: "ddl" as const, label: "مخطط SQL (DDL)", icon: FileCode2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? "bg-blue-600 text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.5)]"
                  : "border border-line bg-surface text-ink shadow-sm hover:border-blue-300"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {activeTab === "tables" && (
        <div className="grid min-w-0 gap-6 lg:grid-cols-12">
          <section className={`${CARD} min-w-0 p-5 lg:col-span-5`}>
            <div className="mb-3 space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث باسم الجدول أو الوصف..."
                  className="h-9 w-full rounded-xl border border-line bg-surface pr-9 pl-3 text-xs font-semibold text-ink focus:border-blue-400 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDomainFilter("all")}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-bold ${domainFilter === "all" ? "bg-blue-600 text-white" : "border border-line bg-surface text-ink"}`}
                >
                  الكل ({SQLITE_TABLES_META.length})
                </button>
                {(Object.keys(DOMAIN_LABELS) as TableDomain[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDomainFilter(d)}
                    className={`rounded-xl px-2.5 py-1 text-[11px] font-bold ${domainFilter === d ? "bg-blue-600 text-white" : "border border-line bg-surface text-ink"}`}
                  >
                    {DOMAIN_LABELS[d].split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[540px] space-y-1.5 overflow-y-auto pl-1">
              {filteredTables.map((t) => {
                const count = rowCountMap.get(t.name) ?? 0;
                const active = selectedTable === t.name;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => handleSelectTable(t.name)}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-right transition ${
                      active
                        ? "border-blue-400 bg-blue-50/80 shadow-sm"
                        : "border-line/70 bg-slate-50/60 hover:border-blue-300"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-extrabold text-ink">{t.titleAr}</div>
                      <div className="truncate font-mono text-[11px] text-muted">{t.name}</div>
                    </div>
                    <Badge tone={count > 0 ? "green" : "gray"}>{count}</Badge>
                  </button>
                );
              })}
            </div>
          </section>

          <section className={`${CARD} min-w-0 p-5 lg:col-span-7`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-ink">
                  معاينة الجدول: <span className="font-mono text-blue-700">{selectedTable}</span>
                </h2>
                <p className="text-xs text-muted">
                  {SQLITE_TABLES_META.find((m) => m.name === selectedTable)?.description}
                </p>
              </div>
              <Badge tone="blue">{preview?.rowCount ?? 0} صف (بحد أقصى 25 للمعاينة)</Badge>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs font-semibold text-muted">جارٍ تحميل قاعدة SQLite المحلية…</div>
            ) : !preview || preview.columns.length === 0 ? (
              <div className="rounded-2xl border border-line bg-slate-50 py-12 text-center text-xs font-semibold text-muted">
                الجدول جاهز ومربوط بالمخطط — لا توجد صفوف مسجلة فيه حالياً.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-line">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50/90 text-muted">
                    <tr>
                      {preview.columns.map((c) => (
                        <th key={c} className="whitespace-nowrap px-3 py-2 font-mono font-bold">{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {preview.rows.length === 0 ? (
                      <tr>
                        <td colSpan={preview.columns.length} className="px-3 py-8 text-center text-muted">
                          لا توجد بيانات في هذا الجدول حالياً (الهيكل جاهز).
                        </td>
                      </tr>
                    ) : (
                      preview.rows.map((r, i) => (
                        <tr key={i} className="hover:bg-blue-50/30">
                          {r.map((v, j) => (
                            <td key={j} className="max-w-[220px] truncate px-3 py-2 font-mono text-[11px] text-ink" title={v === null ? "NULL" : String(v)}>
                              {v === null ? <span className="text-muted">NULL</span> : String(v)}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "coverage" && (
        <section className={`${CARD} p-5`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                مصفوفة تغطية جميع القطاعات (11) والأنشطة (52) بدون استثناء
              </h2>
              <p className="text-xs text-muted">مستخرجة مباشرة عبر استعلام SQL من عرض <span className="font-mono">v_activity_coverage</span>.</p>
            </div>
            <Badge tone="green">{coverageRows?.rowCount ?? 0} / 52 نشاطاً مغطى</Badge>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-line">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50/90 text-muted">
                <tr>
                  <th className="px-3 py-2.5">القطاع</th>
                  <th className="px-3 py-2.5">النشاط</th>
                  <th className="px-3 py-2.5">المعرّف</th>
                  <th className="px-3 py-2.5">جدول SQLite</th>
                  <th className="px-3 py-2.5">المسار</th>
                  <th className="px-3 py-2.5">سجلات القطاع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(coverageRows?.rows ?? []).map((r, i) => (
                  <tr key={i} className="hover:bg-blue-50/30">
                    <td className="px-3 py-2 font-bold text-ink">{String(r[1])}</td>
                    <td className="px-3 py-2 font-semibold text-ink">{String(r[3])}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted">{String(r[2])}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-blue-700" dir="ltr">{String(r[4])}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted" dir="ltr">{String(r[5])}</td>
                    <td className="px-3 py-2"><Badge tone={Number(r[6]) > 0 ? "green" : "gray"}>{String(r[6])}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === "sql" && <SqliteSqlConsole onRunQuery={handleRunQuery} toast={toast} />}

      {activeTab === "ddl" && (
        <section className={`${CARD} p-5 space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink">مخطط SQLite الكامل (CREATE TABLE — {SQLITE_TABLES_META.length} جدولاً)</h2>
            <div className="flex gap-2">
              <Btn variant="secondary" size="sm" onClick={handleCopyDdl}>
                <Copy className="h-4 w-4" />
                نسخ المخطط
              </Btn>
              <Btn variant="primary" size="sm" onClick={handleDownloadDdl}>
                <Download className="h-4 w-4" />
                تحميل .sql
              </Btn>
            </div>
          </div>
          <pre dir="ltr" className="max-h-[560px] overflow-auto rounded-2xl border border-line bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-sky-200">
            {SQLITE_DDL}
          </pre>
        </section>
      )}
    </div>
  );
}
