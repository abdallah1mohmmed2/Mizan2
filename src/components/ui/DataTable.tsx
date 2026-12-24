"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Printer, Search } from "lucide-react";
import { Btn } from "./ui";
import { plain } from "@/lib/format";

export interface Col<T> {
  key: string;
  header: string;
  render: (r: T) => ReactNode;
  sort?: (r: T) => string | number;
  csv?: (r: T) => string | number;
  align?: "start" | "end" | "center";
  hideMobile?: boolean;
  className?: string;
}

export interface TableFilter<T> {
  label: string;
  options: { value: string; label: string }[];
  test: (r: T, v: string) => boolean;
}

export function DataTable<T>({
  rows, cols, rowKey, onRowClick, searchText, filters, pageSize, exportName, footer,
  toolbar = true, emptyText = "لا توجد بيانات مطابقة", initialSort, dense = false, extra,
  printTitle, mobileCard, stickyHeader = false,
}: {
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void;
  searchText?: (r: T) => string; filters?: TableFilter<T>[]; pageSize?: number; exportName?: string;
  footer?: ReactNode; toolbar?: boolean; emptyText?: string; dense?: boolean; extra?: ReactNode;
  initialSort?: { key: string; dir: "asc" | "desc" };
  printTitle?: string;
  mobileCard?: (r: T) => ReactNode;
  stickyHeader?: boolean;
}) {
  const [q, setQ] = useState("");
  const [fv, setFv] = useState<Record<number, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(initialSort ?? null);
  const [page, setPage] = useState(0);

  const data = useMemo(() => {
    let r = rows;
    const needle = q.trim().toLowerCase();
    if (needle && searchText) r = r.filter((x) => searchText(x).toLowerCase().includes(needle));
    filters?.forEach((f, i) => {
      const v = fv[i];
      if (v) r = r.filter((x) => f.test(x, v));
    });
    if (sort) {
      const c = cols.find((x) => x.key === sort.key);
      if (c?.sort) {
        const s = c.sort;
        r = [...r].sort((a, b) => {
          const va = s(a), vb = s(b);
          const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "ar");
          return sort.dir === "asc" ? cmp : -cmp;
        });
      }
    }
    return r;
  }, [rows, q, fv, sort, cols, searchText, filters]);

  const pages = pageSize ? Math.max(1, Math.ceil(data.length / pageSize)) : 1;
  const cur = Math.min(page, pages - 1);
  const view = pageSize ? data.slice(cur * pageSize, cur * pageSize + pageSize) : data;

  const toggleSort = (c: Col<T>) => {
    if (!c.sort) return;
    setSort((s) => (s?.key !== c.key ? { key: c.key, dir: "asc" } : s.dir === "asc" ? { key: c.key, dir: "desc" } : null));
  };

  const exportCsv = () => {
    const head = cols.map((c) => `"${c.header}"`).join(",");
    const body = data.map((r) => cols.map((c) => {
      const v = c.csv ? c.csv(r) : c.sort ? c.sort(r) : "";
      return `"${plain(String(v)).replace(/"/g, '""')}"`;
    }).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + head + "\n" + body], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${exportName ?? "mizan-export"}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const al = (a?: string) => (a === "end" ? "text-end" : a === "center" ? "text-center" : "text-start");
  const pad = dense ? "px-3 py-2" : "px-3.5 py-2.5";

  return (
    <div>
      {printTitle && (
        <div className="print-only mb-2 border-b border-line-strong pb-2 text-center">
          <div className="text-base font-extrabold text-ink">{printTitle}</div>
          <div className="text-[11px] text-muted">عدد السجلات: {data.length}</div>
        </div>
      )}
      {toolbar && (searchText || filters || exportName || printTitle || extra) && (
        <div className="no-print flex flex-wrap items-center gap-2 border-b border-line bg-surface-2/60 px-3 py-2.5">
          {searchText && (
            <div className="relative min-w-[160px] flex-1 md:max-w-xs">
              <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(0); }}
                placeholder="بحث في الجدول…"
                aria-label="بحث في الجدول"
                className="h-8 w-full rounded-lg border border-line bg-surface ps-8 pe-2.5 text-xs text-ink placeholder:text-muted focus:border-accent"
              />
            </div>
          )}
          {filters?.map((f, i) => (
            <select
              key={f.label}
              aria-label={f.label}
              value={fv[i] ?? ""}
              onChange={(e) => { setFv((s) => ({ ...s, [i]: e.target.value })); setPage(0); }}
              className="h-8 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink focus:border-accent"
            >
              <option value="">{f.label}: الكل</option>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ))}
          <div className="ms-auto flex items-center gap-2">
            {extra}
            <span className="num hidden text-xs text-muted sm:inline">{data.length} سجل</span>
            {printTitle && <Btn size="sm" onClick={() => window.print()} title="طباعة"><Printer size={13} /> طباعة</Btn>}
            {exportName && <Btn size="sm" onClick={exportCsv} title="تصدير إلى ملف CSV (يفتح في Excel)"><Download size={13} /> تصدير</Btn>}
          </div>
        </div>
      )}
      {mobileCard && (
        <div className="divide-y divide-line md:hidden">
          {view.map((r) => (
            <div
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={`p-3.5 transition-colors ${onRowClick ? "cursor-pointer active:bg-surface-2" : ""}`}
            >
              {mobileCard(r)}
            </div>
          ))}
          {!view.length && <div className="px-3 py-8 text-center text-sm text-muted">{emptyText}</div>}
        </div>
      )}
      <div className={`scroll-thin overflow-x-auto ${stickyHeader ? "max-h-[70dvh] overflow-y-auto print:max-h-none print:overflow-visible" : ""} ${mobileCard ? "hidden md:block print:block" : ""}`}>
        <table className="w-full border-collapse text-[13px]">
          <thead className={stickyHeader ? "sticky top-0 z-10" : ""}>
            <tr className="bg-surface-2 text-sub">
              {cols.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`whitespace-nowrap border-b border-line ${pad} text-xs font-bold ${al(c.align)} ${c.hideMobile ? "hidden md:table-cell" : ""} ${c.sort ? "cursor-pointer select-none transition-colors hover:bg-surface-3 hover:text-ink" : ""}`}
                  onClick={() => toggleSort(c)}
                  aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  <span className="inline-flex items-center gap-1">
                    {c.header}
                    {c.sort && (sort?.key === c.key ? (sort.dir === "asc" ? <ArrowUp size={12} className="text-accent" /> : <ArrowDown size={12} className="text-accent" />) : <ArrowUpDown size={11} className="opacity-40" />)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r) => (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                onKeyDown={onRowClick ? (e) => e.key === "Enter" && onRowClick(r) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                className={`border-b border-line/70 transition-colors odd:bg-surface even:bg-surface-2/35 ${
                  onRowClick ? "cursor-pointer hover:bg-blue-soft/75 focus-visible:bg-blue-soft" : "hover:bg-surface-2/60"
                }`}
              >
                {cols.map((c) => (
                  <td key={c.key} className={`${pad} align-middle ${al(c.align)} ${c.hideMobile ? "hidden md:table-cell" : ""} ${c.className ?? ""}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
            {!view.length && <tr><td colSpan={cols.length} className="px-3 py-10 text-center text-sm text-muted">{emptyText}</td></tr>}
          </tbody>
          {footer && <tfoot className="border-t-2 border-line-strong bg-surface-2 font-bold text-ink">{footer}</tfoot>}
        </table>
      </div>
      {pageSize && pages > 1 && (
        <div className="no-print flex items-center justify-between border-t border-line bg-surface-2/40 px-3 py-2 text-xs text-muted">
          <span className="num">صفحة {cur + 1} من {pages}</span>
          <div className="flex gap-1.5">
            <Btn size="sm" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label="السابق"><ChevronRight size={14} /> السابق</Btn>
            <Btn size="sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label="التالي">التالي <ChevronLeft size={14} /></Btn>
          </div>
        </div>
      )}
    </div>
  );
}
