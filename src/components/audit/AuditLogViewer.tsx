"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Download, ScrollText } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Panel } from "@/components/ui/ui";
import { DataTable, type Col } from "@/components/ui/DataTable";
import { readCurrencyMigrationAudit, type StoredMigrationAudit } from "@/lib/local-store";
import { entryTotalBase, TYPE_LABEL } from "@/lib/accounting";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtDate, fmtDateLong } from "@/lib/format";
import type { JEntry } from "@/lib/demo-data";

export function AuditLogViewer() {
  const { entries, company, money, openModal, storageReady } = useApp();
  const [migrations, setMigrations] = useState<StoredMigrationAudit[]>([]);

  useEffect(() => {
    if (!storageReady) return;
    void readCurrencyMigrationAudit()
      .then((rows) => setMigrations([...rows].sort((a, b) => b.at.localeCompare(a.at))))
      .catch(() => setMigrations([]));
  }, [storageReady]);

  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)),
    [entries],
  );

  const cols: Col<JEntry>[] = [
    { key: "date", header: "التاريخ", render: (e) => <span className="num text-xs">{fmtDate(e.date)}</span>, sort: (e) => e.date + e.id, csv: (e) => e.date },
    { key: "no", header: "الرقم", render: (e) => <span className="num font-bold text-blue-mid" dir="ltr">{e.no}</span>, sort: (e) => e.no, csv: (e) => e.no },
    { key: "type", header: "نوع العملية", render: (e) => <Badge tone="navy">{TYPE_LABEL[e.type]}</Badge>, sort: (e) => TYPE_LABEL[e.type], csv: (e) => TYPE_LABEL[e.type] },
    { key: "desc", header: "الوصف", render: (e) => <span className="line-clamp-1 max-w-md">{e.desc}</span>, sort: (e) => e.desc, csv: (e) => e.desc, hideMobile: true },
    { key: "user", header: "المستخدم", render: (e) => e.user, sort: (e) => e.user, csv: (e) => e.user },
    { key: "amt", header: `المبلغ (${CURRENCIES[company.baseCurrency].symbol})`, align: "end", render: (e) => <span className="num font-bold">{money(entryTotalBase(e))}</span>, sort: (e) => entryTotalBase(e), csv: (e) => entryTotalBase(e) },
    { key: "status", header: "الحالة الرقابية", align: "center", render: (e) => e.reversedBy ? <Badge tone="red">معكوس</Badge> : e.reverses ? <Badge tone="amber">قيد عكسي</Badge> : e.status === "posted" ? <Badge tone="green">مرحّل</Badge> : <Badge tone="gray">مسودة</Badge>, sort: (e) => e.status, csv: (e) => e.reversedBy ? "معكوس" : e.status },
  ];

  const exportMigrationsCsv = () => {
    downloadCsv(
      "currency-migration-audit",
      ["التاريخ", "من عملة", "إلى عملة", "سعر التحويل", "عامل التحويل", "الموافق", "القيود", "الأصناف", "الأطراف"],
      migrations.map((m) => [m.at, m.from, m.to, m.approvedRate, m.factor, m.approvedBy, m.entriesCount, m.itemsCount, m.partiesCount]),
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header>
        <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">سجل العمليات والتدقيق</span></nav>
        <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">سجل العمليات والتدقيق</h1>
        <p className="text-xs text-muted">سجل غير قابل للتعديل لعمليات ترحيل العملة الأساسية وجميع القيود اليومية والقيود العكسية.</p>
      </header>

      <Panel title="سجل ترحيل العملة الأساسية" icon={<ArrowRightLeft size={16} className="text-blue-mid" />}
        actions={migrations.length > 0 && <Btn size="sm" onClick={exportMigrationsCsv}><Download size={14} /> تصدير CSV</Btn>}>
        <div className="divide-y divide-line text-sm">
          {migrations.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <div className="font-bold text-navy-900">{CURRENCIES[m.from].name} ← {CURRENCIES[m.to].name}</div>
                <div className="text-xs text-muted">{fmtDateLong(m.at.slice(0, 10))} • الموافق: {m.approvedBy} • السعر المعتمد: <b dir="ltr">{m.approvedRate}</b></div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="navy">{m.entriesCount} قيد</Badge>
                <Badge tone="blue">{m.itemsCount} صنف</Badge>
                <Badge tone="gray">{m.partiesCount} طرف</Badge>
              </div>
            </div>
          ))}
          {migrations.length === 0 && <div className="p-6 text-center text-xs text-muted">لم تُنفّذ أي عملية ترحيل للعملة الأساسية حتى الآن.</div>}
        </div>
      </Panel>

      <Panel title="السجل المحاسبي للعمليات والقيود" icon={<ScrollText size={16} className="text-blue-mid" />}>
        <DataTable rows={sortedEntries} cols={cols} rowKey={(e) => e.id} pageSize={15} exportName="audit-entries"
          onRowClick={(e) => openModal({ kind: "entry", id: e.id })}
          searchText={(e) => `${e.no} ${e.desc} ${e.user}`}
          filters={[
            { label: "النوع", options: Array.from(new Set(sortedEntries.map((e) => e.type))).map((t) => ({ value: t, label: TYPE_LABEL[t] })), test: (e, v) => e.type === v },
            { label: "الحالة", options: [{ value: "posted", label: "مرحّل" }, { value: "draft", label: "مسودة" }, { value: "reversed", label: "معكوس" }], test: (e, v) => v === "reversed" ? Boolean(e.reversedBy) : e.status === v },
          ]} />
      </Panel>
    </div>
  );
}
