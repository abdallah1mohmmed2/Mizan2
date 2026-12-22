"use client";

import { useMemo } from "react";
import { Plus } from "lucide-react";
import { useApp } from "../AppProvider";
import { Badge, Btn, Panel } from "../ui/ui";
import { DataTable, type Col } from "../ui/DataTable";
import { entryTotalBase, TYPE_LABEL } from "@/lib/accounting";
import { CURRENCIES, fmtDate } from "@/lib/format";
import type { JEntry } from "@/lib/demo-data";

/** عرض مبدئي لقائمة القيود (نفس مكوّن الجدول المستخدم في لوحة التحكم) – الوحدة الكاملة في المرحلة 2 */
export function JournalList() {
  const { entries, money, openModal, company } = useApp();
  const rows = useMemo(() => [...entries].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)), [entries]);
  const cols: Col<JEntry>[] = [
    { key: "date", header: "التاريخ", render: (e) => <span className="num text-xs">{fmtDate(e.date)}</span>, sort: (e) => e.date + e.id, csv: (e) => e.date },
    { key: "no", header: "الرقم", render: (e) => <span className="num font-bold text-blue-mid" dir="ltr">{e.no}</span>, sort: (e) => e.no, csv: (e) => e.no },
    { key: "desc", header: "البيان", render: (e) => e.desc, sort: (e) => e.desc, csv: (e) => e.desc, hideMobile: true },
    { key: "type", header: "النوع", render: (e) => <Badge tone="navy">{TYPE_LABEL[e.type]}</Badge>, sort: (e) => TYPE_LABEL[e.type], csv: (e) => TYPE_LABEL[e.type] },
    { key: "user", header: "المستخدم", render: (e) => e.user, sort: (e) => e.user, csv: (e) => e.user, hideMobile: true },
    { key: "amt", header: `المبلغ (${CURRENCIES[company.baseCurrency].symbol})`, align: "end", render: (e) => <span className="num font-bold">{money(entryTotalBase(e))}</span>, sort: (e) => entryTotalBase(e), csv: (e) => entryTotalBase(e) },
    { key: "st", header: "الحالة", align: "center", render: (e) => e.reversedBy ? <Badge tone="red">معكوس</Badge> : e.status === "posted" ? <Badge tone="green">مرحّل</Badge> : <Badge tone="amber">مسودة</Badge>, sort: (e) => e.status, csv: (e) => e.status },
  ];
  const types = Array.from(new Set(rows.map((e) => e.type))).map((t) => ({ value: t, label: TYPE_LABEL[t] }));
  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">القيود اليومية</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">القيود اليومية</h1>
          <p className="text-xs text-muted">عرض مبدئي – كل القيود (المرحّلة والمسودات) مع الفرز والتصفية والتصدير. انقر على قيد لعرضه.</p>
        </div>
        <Btn variant="primary" onClick={() => openModal({ kind: "journal" })}><Plus size={16} /> قيد جديد</Btn>
      </div>
      <Panel>
        <DataTable rows={rows} cols={cols} rowKey={(e) => e.id} pageSize={15} exportName="journal-entries" onRowClick={(e) => openModal({ kind: "entry", id: e.id })}
          searchText={(e) => `${e.no} ${e.desc} ${e.user}`} filters={[
            { label: "النوع", options: types, test: (e, v) => e.type === v },
            { label: "الحالة", options: [{ value: "posted", label: "مرحّل" }, { value: "draft", label: "مسودة" }], test: (e, v) => e.status === v },
            { label: "الشهر", options: ["01", "02", "03", "04", "05"].map((m) => ({ value: m, label: `شهر ${Number(m)}` })), test: (e, v) => e.date.slice(5, 7) === v },
          ]} />
      </Panel>
    </div>
  );
}
