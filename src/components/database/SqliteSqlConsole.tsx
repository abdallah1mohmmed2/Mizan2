"use client";

import { useState } from "react";
import { Download, Play, Terminal } from "lucide-react";
import { Badge, Btn } from "@/components/ui/ui";
import {
  READY_SQL_QUERIES,
  queryResultToCsv,
  type SqlQueryResult,
} from "@/lib/sqlite-db";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

interface Props {
  onRunQuery: (sql: string) => SqlQueryResult;
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function SqliteSqlConsole({ onRunQuery, toast }: Props) {
  const [sql, setSql] = useState(READY_SQL_QUERIES[0].sql);
  const [result, setResult] = useState<SqlQueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const execute = (queryToRun: string) => {
    setError(null);
    try {
      const res = onRunQuery(queryToRun);
      setResult(res);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "خطأ أثناء تنفيذ الاستعلام.");
    }
  };

  const handleExportCsv = () => {
    if (!result || result.columns.length === 0) return;
    const csv = "\uFEFF" + queryResultToCsv(result);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mizan-sqlite-query.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast("success", "تم تصدير نتائج الاستعلام إلى CSV.");
  };

  return (
    <section className={`${CARD} p-5 space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
          <Terminal className="h-5 w-5 text-blue-600" />
          محرر استعلامات SQLite (قراءة آمنة)
        </h2>
        <Badge tone="blue">SELECT / PRAGMA / WITH</Badge>
      </div>

      <div className="flex flex-wrap gap-2">
        {READY_SQL_QUERIES.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => {
              setSql(q.sql);
              execute(q.sql);
            }}
            className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink transition hover:border-blue-300"
          >
            {q.label}
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="sqlite-console-input" className="sr-only">استعلام SQL</label>
        <textarea
          id="sqlite-console-input"
          dir="ltr"
          rows={4}
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          className="w-full rounded-2xl border border-line bg-slate-900 p-4 font-mono text-xs text-emerald-300 focus:border-blue-400 focus:outline-none"
          placeholder="SELECT * FROM sectors_catalog;"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Btn variant="primary" size="sm" onClick={() => execute(sql)}>
            <Play className="h-4 w-4" />
            تنفيذ الاستعلام
          </Btn>
          {result && result.rows.length > 0 && (
            <Btn variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-4 w-4" />
              تصدير CSV
            </Btn>
          )}
        </div>
        {result && (
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Badge tone="green">{result.rowCount} صف</Badge>
            <span>{result.durationMs} مللي ثانية</span>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
          {error}
        </div>
      )}

      {result && result.columns.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/90 text-muted">
              <tr>
                {result.columns.map((col) => (
                  <th key={col} className="whitespace-nowrap px-3 py-2.5 font-mono font-bold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.rows.slice(0, 100).map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-blue-50/30">
                  {row.map((val, cIdx) => (
                    <td key={cIdx} className="max-w-xs truncate px-3 py-2 font-mono text-[11px] text-ink" title={val === null ? "NULL" : String(val)}>
                      {val === null ? <span className="text-muted">NULL</span> : String(val)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {result.rows.length > 100 && (
            <div className="border-t border-line bg-slate-50 px-3 py-2 text-xs text-muted">
              تم عرض أول 100 صف من أصل {result.rows.length} صفاً. استخدم «تصدير CSV» لتحميل الكل.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
