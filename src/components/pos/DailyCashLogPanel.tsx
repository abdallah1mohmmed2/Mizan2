"use client";

import { useMemo, useState } from "react";
import { Calendar, Receipt, Wallet } from "lucide-react";
import { Badge, Panel } from "@/components/ui/ui";
import { buildDailyCashSummary } from "@/lib/category-funds";
import { fmtDate, localISODate } from "@/lib/format";
import type { Account, Item, JEntry } from "@/lib/demo-data";
import type { ItemExtendedMeta } from "@/lib/items-pos-store";

interface DailyCashLogPanelProps {
  entries: JEntry[];
  accounts: Account[];
  items: Item[];
  itemMeta: Record<string, ItemExtendedMeta>;
  categoryFundMap: Record<string, string>;
  categories: string[];
  baseCurrency: string;
  money: (amount: number) => string;
  onOpenEntry: (entryId: string) => void;
}

/** Daily cash sales stream and per-category cash fund inflow summary displayed below POS. */
export function DailyCashLogPanel({
  entries,
  accounts,
  items,
  itemMeta,
  categoryFundMap,
  categories,
  baseCurrency,
  money,
  onOpenEntry,
}: DailyCashLogPanelProps) {
  const [selectedDate, setSelectedDate] = useState(localISODate);
  const [fundFilter, setFundFilter] = useState("");
  const today = localISODate();

  const summary = useMemo(
    () =>
      buildDailyCashSummary({
        entries,
        date: selectedDate,
        accounts,
        items,
        itemMeta,
        categoryFundMap,
        categories,
        baseCurrency,
      }),
    [entries, selectedDate, accounts, items, itemMeta, categoryFundMap, categories, baseCurrency],
  );

  const visibleRows = useMemo(
    () => (fundFilter ? summary.rows.filter((r) => r.fundCode === fundFilter) : summary.rows),
    [summary.rows, fundFilter],
  );

  const visibleTotal = useMemo(
    () => visibleRows.reduce((s, r) => s + r.lineTotal, 0),
    [visibleRows],
  );

  // Show funds linked to categories or having activity on the selected date (plus main cash box).
  const displayedFunds = useMemo(
    () => summary.funds.filter((f) => f.category || f.salesIn > 0 || f.otherIn > 0 || f.cashOut > 0 || f.accountCode === "1101"),
    [summary.funds],
  );

  return (
    <Panel
      title="الحركة النقدية اليومية"
      icon={<Wallet size={16} className="text-ok" />}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Calendar size={13} className="text-muted" />
            <span className="hidden text-xs font-bold text-muted sm:inline">التاريخ:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setFundFilter("");
              }}
              aria-label="تاريخ حركة الصناديق"
              className="h-8 w-[148px] shrink-0 rounded-lg border border-line bg-surface-2 px-2.5 text-xs text-ink transition-colors hover:border-line-strong focus:border-accent focus:bg-surface"
            />
          </div>
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => {
                setSelectedDate(today);
                setFundFilter("");
              }}
              className="h-8 shrink-0 rounded-md border border-line bg-surface px-2.5 text-xs font-bold text-ink hover:bg-surface-2"
            >
              اليوم
            </button>
          )}
          <Badge tone="green">إجمالي الداخل: {money(summary.totalSalesIn)}</Badge>
        </div>
      }
      bodyClass="p-4 space-y-4"
    >
      {/* مداخيل الصناديق حسب اليوم المختار */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-muted">
            الصناديق · {fmtDate(selectedDate)}
          </span>
          {fundFilter && (
            <button
              type="button"
              onClick={() => setFundFilter("")}
              className="rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-bold text-accent hover:bg-surface-2"
            >
              الكل
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {displayedFunds.map((fund) => {
            const active = fundFilter === fund.accountCode;
            return (
              <button
                key={fund.accountCode}
                type="button"
                onClick={() => setFundFilter(active ? "" : fund.accountCode)}
                className={`rounded-lg border p-3 text-start transition ${
                  active
                    ? "border-accent bg-blue-soft/40 ring-1 ring-accent/40"
                    : fund.salesIn > 0
                      ? "border-ok-border bg-ok-soft/30 hover:border-ok"
                      : "border-line bg-surface-2/40 hover:border-accent/50"
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] text-muted">
                  <span className="truncate font-bold text-ink">{fund.accountName}</span>
                  <span className="num shrink-0 font-mono" dir="ltr">{fund.accountCode}</span>
                </div>
                <div className={`num mt-1.5 text-base font-extrabold ${fund.salesIn > 0 ? "text-ok" : "text-muted"}`}>
                  {money(fund.salesIn)}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-muted">
                  <span>{fund.txCount} عملية</span>
                  {fund.category && <span className="truncate">{fund.category}</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* قائمة آخر المبيعات النقدية */}
      <div className="overflow-hidden rounded-lg border border-line">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/60 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-ink">
            <Receipt size={14} className="text-accent" />
            <span>
              الأصناف المباعة نقداً ({visibleRows.length})
              {fundFilter ? ` — ${displayedFunds.find((f) => f.accountCode === fundFilter)?.accountName ?? fundFilter}` : ""}
            </span>
          </div>
          {visibleRows.length > 0 && (
            <span className="num font-extrabold text-ok">المجموع: {money(visibleTotal)}</span>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[700px] text-right text-xs">
            <thead className="bg-navy-50 text-navy-900">
              <tr>
                <th className="px-3 py-2">الصنف</th>
                <th className="px-3 py-2">الفئة / الصندوق</th>
                <th className="px-3 py-2 text-center">الكمية</th>
                <th className="px-3 py-2 text-end">سعر الوحدة</th>
                <th className="px-3 py-2 text-end">الإجمالي</th>
                <th className="px-3 py-2 text-center">القيد</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.rowKey} className="border-t border-line hover:bg-surface-2/50">
                  <td className="px-3 py-2">
                    <div className="font-bold text-ink">{row.itemName}</div>
                    <div className="font-mono text-[10.5px] text-muted" dir="ltr">{row.itemCode}</div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-semibold text-ink">{row.fundName}</div>
                    <div className="text-[10.5px] text-muted">{row.category}</div>
                  </td>
                  <td className="num px-3 py-2 text-center font-semibold">
                    {row.quantity} {row.unit}
                  </td>
                  <td className="num px-3 py-2 text-end">{money(row.unitPrice)}</td>
                  <td className="num px-3 py-2 text-end font-extrabold text-ok">{money(row.lineTotal)}</td>
                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => onOpenEntry(row.entryId)}
                      className="num font-mono font-bold text-blue-mid hover:underline"
                      dir="ltr"
                    >
                      {row.entryNo}
                    </button>
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-muted">
                    لا توجد مبيعات نقدية.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked List */}
        <div className="divide-y divide-line md:hidden">
          {visibleRows.map((row) => (
            <div key={row.rowKey} className="space-y-1 p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-bold text-ink">{row.itemName}</div>
                  <div className="text-[11px] text-muted">
                    {row.fundName} · {row.quantity} {row.unit} × {money(row.unitPrice)}
                  </div>
                </div>
                <span className="num shrink-0 font-extrabold text-ok">{money(row.lineTotal)}</span>
              </div>
              <div className="flex items-center justify-between text-[10.5px] text-muted">
                <span>{row.category}</span>
                <button
                  type="button"
                  onClick={() => onOpenEntry(row.entryId)}
                  className="num font-mono font-bold text-blue-mid hover:underline"
                  dir="ltr"
                >
                  {row.entryNo}
                </button>
              </div>
            </div>
          ))}
          {visibleRows.length === 0 && (
            <div className="p-6 text-center text-xs text-muted">
              لا توجد مبيعات نقدية.
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
