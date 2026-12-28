"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, History, ShieldCheck, Upload } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Panel } from "@/components/ui/ui";
import { buildBackupEnvelope, validateBackupJson, type BackupValidationResult } from "@/lib/backup";
import { readCurrencyMigrationBackups } from "@/lib/local-store";
import { CURRENCIES, fmtDateLong, localISODate } from "@/lib/format";
import { SqliteDirectBackupCard } from "./SqliteDirectBackupCard";

type StoredBackupItem = Awaited<ReturnType<typeof readCurrencyMigrationBackups>>[number];

function triggerJsonDownload(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BackupManager() {
  const { getCurrentSnapshot, restoreBackup, toast, storageReady } = useApp();
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [validation, setValidation] = useState<BackupValidationResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [storedBackups, setStoredBackups] = useState<StoredBackupItem[]>([]);

  const loadStored = () => {
    void readCurrencyMigrationBackups()
      .then((rows) => setStoredBackups(rows.sort((a, b) => b.backedUpAt.localeCompare(a.backedUpAt))))
      .catch(() => setStoredBackups([]));
  };

  useEffect(() => {
    if (storageReady) loadStored();
  }, [storageReady]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const env = await buildBackupEnvelope(getCurrentSnapshot());
      triggerJsonDownload(`mizan-backup-${localISODate()}.json`, env);
      toast("success", "تم تصدير النسخة الاحتياطية", "تم تضمين بصمة SHA-256 للتحقق من سلامة الملف.");
    } catch (error) {
      toast("error", "تعذر تصدير النسخة الاحتياطية", error instanceof Error ? error.message : "خطأ غير متوقع.");
    } finally {
      setExporting(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    setConfirmed(false);
    setValidation(null);
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const res = await validateBackupJson(text);
    setValidation(res);
  };

  const handleRestore = async () => {
    if (!validation?.ok || !confirmed) return;
    setRestoring(true);
    try {
      const res = await restoreBackup(validation.envelope.snapshot);
      if (!res.ok) { toast("error", "فشلت الاستعادة", res.error); return; }
      toast("success", "تمت استعادة النسخة الاحتياطية بنجاح", "حُفظت لقطة أمان للوضع السابق تلقائياً داخل التخزين المحلي.");
      setValidation(null);
      setFileName("");
      setConfirmed(false);
      loadStored();
    } finally {
      setRestoring(false);
    }
  };

  const downloadStored = async (item: StoredBackupItem) => {
    const { backupId, backedUpAt, updatedAt, ...snap } = item;
    void backupId; void backedUpAt; void updatedAt;
    const env = await buildBackupEnvelope(snap);
    triggerJsonDownload(`mizan-safety-backup-${item.backedUpAt.slice(0, 10)}.json`, env);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">النسخ الاحتياطي والاستعادة</span></nav>
        <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">النسخ الاحتياطي والاستعادة</h1>
        <p className="text-xs text-muted">نقل مباشر لملف قاعدة بيانات SQLite (mizan.db) مع دمج WAL وترقية تلقائية للمخطط، أو تصدير JSON ببصمة SHA-256.</p>
      </header>

      <SqliteDirectBackupCard />

      <Panel title="تصدير نسخة احتياطية كاملة (JSON)" icon={<DatabaseBackup size={17} className="text-blue-mid" />} bodyClass="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-xl text-xs leading-relaxed text-muted">
          يشمل الملف: بيانات الشركة، الفروع، دليل الحسابات، العملاء والموردين، الأصناف، المستودعات، مراكز التكلفة، الأصول الثابتة، الموظفين والرواتب، ورديات POS، قوائم المواد وأوامر الإنتاج، المستخدمين المحليين، أسعار الصرف، وجميع القيود والمستندات.
        </div>
        <Btn variant="primary" onClick={handleExport} disabled={!storageReady || exporting}>
          <Download size={15} /> {exporting ? "جارٍ التصدير…" : "تصدير ملف JSON"}
        </Btn>
      </Panel>

      <Panel title="استيراد واستعادة نسخة احتياطية" icon={<Upload size={17} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-paper p-6 text-center hover:border-blue-mid">
          <Upload size={24} className="text-blue-mid" />
          <span className="text-sm font-bold text-navy-900">{fileName || "اختر ملف نسخة احتياطية (JSON)"}</span>
          <span className="text-xs text-muted">يتم التحقق من البصمة وتوازن جميع القيود وعدم التكرار قبل عرض زر الاستعادة</span>
          <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => void handleFile(e.target.files?.[0])} />
        </label>

        {validation && !validation.ok && <ErrorList errors={validation.errors} />}

        {validation?.ok && (
          <div className="space-y-3 rounded-lg border border-green-200 bg-ok-soft/50 p-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-ok"><ShieldCheck size={18} /> تم التحقق من سلامة النسخة وبصمة SHA-256</div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded bg-white p-2.5"><span className="text-muted">الشركة:</span> <b className="block text-navy-900">{validation.summary.companyName}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">العملة الأساسية:</span> <b className="block text-navy-900">{CURRENCIES[validation.summary.baseCurrency].name}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">عدد القيود:</span> <b className="num block text-navy-900">{validation.summary.entries}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">الحسابات:</span> <b className="num block text-navy-900">{validation.summary.accounts}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">الأطراف:</span> <b className="num block text-navy-900">{validation.summary.parties}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">الأصناف / المستودعات:</span> <b className="num block text-navy-900">{validation.summary.items} / {validation.summary.warehouses}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">مراكز التكلفة:</span> <b className="num block text-navy-900">{validation.summary.costCenters}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">الأصول الثابتة:</span> <b className="num block text-navy-900">{validation.summary.fixedAssets}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">الموظفون / المسيّرات:</span> <b className="num block text-navy-900">{validation.summary.employees} / {validation.summary.payrollRuns}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">ورديات POS:</span> <b className="num block text-navy-900">{validation.summary.posShifts}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">BOM / أوامر الإنتاج:</span> <b className="num block text-navy-900">{validation.summary.boms} / {validation.summary.productionOrders}</b></div>
              <div className="rounded bg-white p-2.5"><span className="text-muted">المستخدمون / الفروع:</span> <b className="num block text-navy-900">{validation.summary.localUsers} / {validation.summary.branches}</b></div>
            </div>
            <div className="flex items-start gap-2 rounded bg-warn-soft p-2.5 text-xs text-warn">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>ستستبدل الاستعادة البيانات الحالية على هذا الجهاز. سيحتفظ النظام تلقائياً بنسخة أمان من الوضع الحالي في السجل أدناه.</span>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-navy-900">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              أؤكد مراجعة محتوى النسخة الاحتياطية وأوافق على استعادتها
            </label>
            <Btn variant="success" disabled={!confirmed || restoring} onClick={handleRestore}>
              <CheckCircle2 size={15} /> {restoring ? "جارٍ الاستعادة…" : "تنفيذ الاستعادة الآمنة"}
            </Btn>
          </div>
        )}
      </Panel>

      <Panel title="نسخ الأمان المحفوظة محلياً (ترحيل العملة / ما قبل الاستعادة)" icon={<History size={16} className="text-blue-mid" />}>
        <div className="divide-y divide-line text-sm">
          {storedBackups.map((item) => (
            <div key={item.backupId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <div className="flex items-center gap-2 font-bold text-navy-900">
                  <span>{item.company?.name ?? "نسخة محلية"}</span>
                  <Badge tone="navy">{item.entries.length} قيد</Badge>
                  {item.company?.baseCurrency && <Badge tone="blue">{item.company.baseCurrency}</Badge>}
                </div>
                <div className="text-xs text-muted">{fmtDateLong(item.backedUpAt.slice(0, 10))} • <span dir="ltr">{item.backupId.slice(0, 24)}</span></div>
              </div>
              <Btn size="sm" onClick={() => void downloadStored(item)}><Download size={14} /> تنزيل</Btn>
            </div>
          ))}
          {storedBackups.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد نسخ أمان داخلية محفوظة بعد (تُنشأ تلقائياً عند ترحيل العملة أو الاستعادة).</div>}
        </div>
      </Panel>
    </div>
  );
}
