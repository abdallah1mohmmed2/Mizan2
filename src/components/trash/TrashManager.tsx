"use client";

import { useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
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
import { fmtDate, fmtMoney } from "@/lib/format";

export function TrashManager() {
  const { activeCompanyId, toast } = useApp();
  const [rows, setRows] = useState<TrashRecord[]>(() => loadTrash(activeCompanyId));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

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
    const q = search.trim().toLowerCase();
    return !q || r.title.toLowerCase().includes(q) || r.partyName.toLowerCase().includes(q);
  });

  const restoreIds = (ids: string[]) => {
    const toRestore = rows.filter((r) => ids.includes(r.id));
    for (const r of toRestore) {
      if (r.kind === "quote" && r.payload) {
        const list = loadQuotes(activeCompanyId);
        saveQuotes(activeCompanyId, [r.payload as QuoteDoc, ...list]);
      } else if (r.kind === "metering" && r.payload) {
        const list = loadMeteringInvoices(activeCompanyId);
        saveMeteringInvoices(activeCompanyId, [r.payload as MeteringInvoice, ...list]);
      } else if (r.kind === "stocktake" && r.payload) {
        const list = loadStocktakes(activeCompanyId);
        saveStocktakes(activeCompanyId, [r.payload as StocktakeSession, ...list]);
      }
    }
    persist(rows.filter((r) => !ids.includes(r.id)));
    setSelected(new Set());
    toast("success", `تمت استعادة ${toRestore.length} عنصر`);
  };

  const deleteForever = (ids: string[]) => {
    persist(rows.filter((r) => !ids.includes(r.id)));
    setSelected(new Set());
    toast("info", `تم الحذف النهائي لـ ${ids.length} عنصر`);
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">الأدوات العامة / <span className="font-bold text-navy-800">سلة المحذوفات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">سلة المحذوفات</h1>
          <p className="text-xs text-muted">استعادة أو حذف نهائي لعروض الأسعار وفواتير التمتير وجلسات الجرد المحذوفة (القيود المرحّلة محمية ولا تُحذف، بل تُعكس محاسبياً).</p>
        </div>
        <input value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputCls} w-64`} placeholder="بحث في السلة…" />
      </header>

      <Panel
        title={`العناصر المحذوفة (${filtered.length})`}
        icon={<Trash2 size={16} className="text-bad" />}
        actions={
          selected.size > 0 && (
            <div className="flex gap-1.5">
              <Btn size="sm" variant="primary" onClick={() => restoreIds([...selected])}><RotateCcw size={13} /> استعادة ({selected.size})</Btn>
              <Btn size="sm" variant="danger" onClick={() => deleteForever([...selected])}><Trash2 size={13} /> حذف نهائي</Btn>
            </div>
          )
        }
      >
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="p-2 text-center">
                  <input type="checkbox" checked={filtered.length > 0 && selected.size === filtered.length} onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((x) => x.id)) : new Set())} />
                </th>
                <th className="px-3 py-2 text-start">العنصر</th>
                <th className="px-3 py-2 text-start">النوع</th>
                <th className="px-3 py-2 text-start">الطرف / المستودع</th>
                <th className="px-3 py-2 text-end">المبلغ</th>
                <th className="px-3 py-2 text-center">تاريخ الحذف</th>
                <th className="px-3 py-2 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="p-2 text-center">
                    <input type="checkbox" checked={selected.has(r.id)} onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(r.id);
                      else next.delete(r.id);
                      setSelected(next);
                    }} />
                  </td>
                  <td className="px-3 py-2 font-bold">{r.title}</td>
                  <td className="px-3 py-2"><Badge tone="gray">{r.kind === "quote" ? "عرض/طلبية" : r.kind === "metering" ? "تمتير" : "جرد"}</Badge></td>
                  <td className="px-3 py-2 text-xs text-muted">{r.partyName}</td>
                  <td className="num px-3 py-2 text-end">{r.amount !== undefined && r.cur ? fmtMoney(r.amount, r.cur) : "—"}</td>
                  <td className="num px-3 py-2 text-center text-xs">{fmtDate(r.deletedAt.slice(0, 10))}</td>
                  <td className="px-3 py-2">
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
