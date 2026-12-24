"use client";

import { useEffect, useState } from "react";
import { Download, Printer, RotateCcw, Search, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Panel, inputCls } from "@/components/ui/ui";
import {
  loadMeteringInvoices,
  loadQuotes,
  loadStocktakes,
  loadTrash,
  saveMeteringInvoices,
  saveQuotes,
  saveStocktakes,
  saveTrash,
  type MeteringInvoice,
  type QuoteDoc,
  type StocktakeSession,
  type TrashRecord,
} from "@/lib/extra-modules-store";
import { downloadCsv } from "@/lib/reports";
import { fmtDate, fmtMoney, localISODate } from "@/lib/format";
import type { Party } from "@/lib/demo-data";

const KIND_LABEL: Record<TrashRecord["kind"], string> = {
  quote: "عرض/طلبية",
  metering: "تمتير",
  stocktake: "جرد",
  note: "إشعار",
  party: "طرف",
};

export function TrashManager() {
  const { activeCompanyId, company, toast, setPartyActive } = useApp();
  const [rows, setRows] = useState<TrashRecord[]>(() => loadTrash(activeCompanyId));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | TrashRecord["kind"]>("all");

  useEffect(() => {
    let cancel = false;
    const id = window.setTimeout(() => { if (!cancel) setRows(loadTrash(activeCompanyId)); }, 0);
    return () => { cancel = true; window.clearTimeout(id); };
  }, [activeCompanyId]);

  const persist = (next: TrashRecord[]) => {
    setRows(next);
    saveTrash(activeCompanyId, next);
  };

  const filtered = rows.filter((r) => {
    if (kindFilter !== "all" && r.kind !== kindFilter) return false;
    const q = search.trim().toLowerCase();
    return !q || r.title.toLowerCase().includes(q) || r.partyName.toLowerCase().includes(q);
  });

  const restoreIds = (ids: string[]) => {
    const toRestore = rows.filter((r) => ids.includes(r.id));
    let restored = 0;
    const keepIds = new Set<string>();
    for (const r of toRestore) {
      if (r.kind === "quote" && r.payload) {
        const list = loadQuotes(activeCompanyId);
        saveQuotes(activeCompanyId, [r.payload as QuoteDoc, ...list]);
        restored += 1;
      } else if (r.kind === "metering" && r.payload) {
        const list = loadMeteringInvoices(activeCompanyId);
        saveMeteringInvoices(activeCompanyId, [r.payload as MeteringInvoice, ...list]);
        restored += 1;
      } else if (r.kind === "stocktake" && r.payload) {
        const list = loadStocktakes(activeCompanyId);
        saveStocktakes(activeCompanyId, [r.payload as StocktakeSession, ...list]);
        restored += 1;
      } else if (r.kind === "party" && r.payload) {
        const party = r.payload as Party;
        const res = setPartyActive(party.id, true);
        if (res.ok) restored += 1;
        else {
          keepIds.add(r.id);
          toast("error", `تعذرت استعادة ${party.name}`, res.error);
        }
      } else if (r.kind === "note") {
        keepIds.add(r.id);
        toast("warn", "سجل عكس قيد محفوظ للمراجعة", "القيود المعكوسة محمية محاسبياً ولا تُستعاد مباشرةً من السلة.");
      }
    }
    const removeIds = new Set(ids.filter((id) => !keepIds.has(id)));
    if (removeIds.size > 0) {
      persist(rows.filter((r) => !removeIds.has(r.id)));
    }
    setSelected(new Set());
    if (restored > 0) toast("success", `تمت استعادة ${restored} عنصر`);
  };

  const deleteForever = (ids: string[]) => {
    persist(rows.filter((r) => !ids.includes(r.id)));
    setSelected(new Set());
    toast("info", `تم الحذف النهائي لـ ${ids.length} عنصر`);
  };

  const exportCsv = () => {
    downloadCsv(
      `trash-${localISODate()}`,
      ["العنصر", "النوع", "الطرف / المستودع", "المبلغ", "العملة", "تاريخ الحذف"],
      filtered.map((r) => [
        r.title,
        KIND_LABEL[r.kind],
        r.partyName,
        r.amount ?? "",
        r.cur ?? "",
        r.deletedAt.slice(0, 10),
      ]),
    );
  };

  const toggleSelect = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — سلة المحذوفات</div>
        <div className="text-xs">عدد العناصر: {filtered.length}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">الأدوات العامة / <span className="font-bold text-navy-800">سلة المحذوفات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">سلة المحذوفات</h1>
          <p className="text-xs text-muted">استعادة أو حذف نهائي لعروض الأسعار وفواتير التمتير وجلسات الجرد المحذوفة (القيود المرحّلة محمية ولا تُحذف، بل تُعكس محاسبياً).</p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn size="sm" onClick={exportCsv} disabled={filtered.length === 0}><Download size={14} /> تصدير CSV</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
        </div>
      </header>

      <Panel
        title={`العناصر المحذوفة (${filtered.length})`}
        icon={<Trash2 size={16} className="text-bad" />}
        actions={
          selected.size > 0 && (
            <div className="no-print flex gap-1.5">
              <Btn size="sm" variant="primary" onClick={() => restoreIds([...selected])}><RotateCcw size={13} /> استعادة ({selected.size})</Btn>
              <Btn size="sm" variant="danger" onClick={() => deleteForever([...selected])}><Trash2 size={13} /> حذف نهائي</Btn>
            </div>
          )
        }
      >
        <div className="no-print flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputCls} h-9 ps-8`} placeholder="بحث في السلة…" />
          </div>
          <div className="w-full sm:w-44 shrink-0">
            <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as "all" | TrashRecord["kind"])} className={`${inputCls} h-9`}>
              <option value="all">كل الأنواع</option>
              <option value="quote">عروض وطلبيات</option>
              <option value="metering">فواتير تمتير</option>
              <option value="stocktake">جلسات جرد</option>
              <option value="note">إشعارات</option>
              <option value="party">أطراف</option>
            </select>
          </div>
        </div>

        {/* Mobile stacked cards */}
        <div className="divide-y divide-line md:hidden">
          {filtered.map((r) => (
            <div key={r.id} className="space-y-2 p-3.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-center gap-2 font-bold text-navy-900">
                  <input type="checkbox" checked={selected.has(r.id)} onChange={(e) => toggleSelect(r.id, e.target.checked)} className="h-4 w-4 accent-navy-800" />
                  <span>{r.title}</span>
                </label>
                <Badge tone="gray">{KIND_LABEL[r.kind]}</Badge>
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                <span>{r.partyName}</span>
                <span className="num">{fmtDate(r.deletedAt.slice(0, 10))}</span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="num font-bold text-navy-900">{r.amount !== undefined && r.cur ? fmtMoney(r.amount, r.cur) : "—"}</span>
                <div className="flex gap-1">
                  <Btn size="sm" variant="ghost" onClick={() => restoreIds([r.id])} title="استعادة"><RotateCcw size={14} className="text-ok" /></Btn>
                  <Btn size="sm" variant="ghost" onClick={() => deleteForever([r.id])} title="حذف نهائي"><Trash2 size={14} className="text-bad" /></Btn>
                </div>
              </div>
            </div>
          ))}
          {filtered.length === 0 && <div className="p-8 text-center text-xs text-muted">سلة المحذوفات فارغة.</div>}
        </div>

        {/* Desktop & Print table */}
        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="no-print p-2 text-center">
                  <input type="checkbox" aria-label="تحديد الكل" checked={filtered.length > 0 && selected.size === filtered.length} onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((x) => x.id)) : new Set())} />
                </th>
                <th className="px-3 py-2 text-start">العنصر</th>
                <th className="px-3 py-2 text-start">النوع</th>
                <th className="px-3 py-2 text-start">الطرف / المستودع</th>
                <th className="px-3 py-2 text-end">المبلغ</th>
                <th className="px-3 py-2 text-center">تاريخ الحذف</th>
                <th className="no-print px-3 py-2 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="no-print p-2 text-center">
                    <input type="checkbox" aria-label={`تحديد ${r.title}`} checked={selected.has(r.id)} onChange={(e) => toggleSelect(r.id, e.target.checked)} />
                  </td>
                  <td className="px-3 py-2 font-bold">{r.title}</td>
                  <td className="px-3 py-2"><Badge tone="gray">{KIND_LABEL[r.kind]}</Badge></td>
                  <td className="px-3 py-2 text-xs text-muted">{r.partyName}</td>
                  <td className="num px-3 py-2 text-end">{r.amount !== undefined && r.cur ? fmtMoney(r.amount, r.cur) : "—"}</td>
                  <td className="num px-3 py-2 text-center text-xs">{fmtDate(r.deletedAt.slice(0, 10))}</td>
                  <td className="no-print px-3 py-2">
                    <div className="flex justify-center gap-1">
                      <Btn size="sm" variant="ghost" onClick={() => restoreIds([r.id])} title="استعادة"><RotateCcw size={14} className="text-ok" /></Btn>
                      <Btn size="sm" variant="ghost" onClick={() => deleteForever([r.id])} title="حذف نهائي"><Trash2 size={14} className="text-bad" /></Btn>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">سلة المحذوفات فارغة.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
