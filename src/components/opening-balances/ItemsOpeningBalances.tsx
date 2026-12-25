"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Eye, LockKeyhole, Package, PackagePlus, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import { buildBatchStockOpeningEntry, getOpenedStockItemCodes } from "@/lib/inventory";
import { CURRENCIES, fmtDate, fmtMoney, fmtNum, localISODate, round2 } from "@/lib/format";

interface ItemOpeningDraftRow {
  itemCode: string;
  quantity: string;
  unitCost: string;
}

const blankRow = (): ItemOpeningDraftRow => ({ itemCode: "", quantity: "", unitCost: "" });

export function ItemsOpeningBalances() {
  const {
    accounts, items, warehouses, entries, company,
    submitEntry, openModal, toast, storageReady, storageError,
  } = useApp();

  const activeWarehouses = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const activeItems = useMemo(() => items.filter((it) => it.active !== false), [items]);
  const equityAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.type === "equity" || a.code === "3101") && (!a.cur || a.cur === company.baseCurrency)),
    [accounts, company.baseCurrency],
  );

  const [date, setDate] = useState(localISODate);
  const [warehouseId, setWarehouseId] = useState(() => activeWarehouses[0]?.id ?? "");
  const [counterAccount, setCounterAccount] = useState(() => equityAccounts.find((a) => a.code === "3101")?.code ?? equityAccounts[0]?.code ?? "3101");
  const [description, setDescription] = useState("أرصدة افتتاحية للأصناف");
  const [rows, setRows] = useState<ItemOpeningDraftRow[]>([blankRow()]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const openedCodes = useMemo(() => getOpenedStockItemCodes(entries), [entries]);
  const postedStockOpenings = useMemo(
    () => entries
      .filter((e) => e.type === "opening" && e.document?.kind === "stockIn" && !e.reversedBy)
      .slice()
      .reverse(),
    [entries],
  );

  const baseCur = company.baseCurrency;
  const baseSym = CURRENCIES[baseCur].symbol;
  const effectiveWarehouseId = activeWarehouses.some((w) => w.id === warehouseId)
    ? warehouseId
    : (activeWarehouses[0]?.id ?? "");

  const updateRow = (idx: number, patch: Partial<ItemOpeningDraftRow>) => {
    setRows((current) => current.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleSelectItem = (idx: number, code: string) => {
    const it = activeItems.find((i) => i.code === code);
    updateRow(idx, {
      itemCode: code,
      unitCost: it && it.cost > 0 ? String(it.cost) : "",
    });
  };

  const computed = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const normCode = row.itemCode.trim().toUpperCase();
      if (normCode) counts.set(normCode, (counts.get(normCode) ?? 0) + 1);
    }
    const dupCodes = new Set<string>();
    for (const [c, n] of counts) {
      if (n > 1) dupCodes.add(c);
    }

    const details = rows.map((row) => {
      const item = activeItems.find((i) => i.code === row.itemCode);
      const qty = Number(row.quantity) || 0;
      const cost = Number(row.unitCost) || 0;
      const value = qty > 0 && cost > 0 ? round2(qty * cost) : 0;
      const normCode = row.itemCode.trim().toUpperCase();
      const alreadyOpened = normCode ? openedCodes.has(normCode) : false;
      return { item, qty, cost, value, alreadyOpened };
    });

    const totalQty = round2(details.reduce((s, d) => (d.item && d.qty > 0 && d.cost > 0 ? s + d.qty : s), 0));
    const totalValue = round2(details.reduce((s, d) => (d.item && d.qty > 0 && d.cost > 0 ? s + d.value : s), 0));
    const validCount = details.filter((d) => d.item && d.qty > 0 && d.cost > 0).length;

    return { details, totalQty, totalValue, validCount, dupCodes };
  }, [activeItems, openedCodes, rows]);

  const submit = () => {
    if (saving) return;
    setErrors([]);

    const alreadyOpenedHits = computed.details
      .filter((d) => d.item && d.alreadyOpened)
      .map((d) => d.item!.name);
    if (alreadyOpenedHits.length > 0) {
      setErrors([`يوجد رصيد افتتاحي مسجل مسبقاً للأصناف: ${alreadyOpenedHits.join("، ")}. استخدم سند إدخال مخزني لأي تعديل إضافي.`]);
      return;
    }

    const built = buildBatchStockOpeningEntry({
      date,
      warehouseId: effectiveWarehouseId,
      currency: baseCur,
      counterAccount,
      description,
      rows: rows.map((r) => {
        const it = activeItems.find((i) => i.code === r.itemCode);
        return {
          code: r.itemCode,
          name: it?.name ?? "",
          unit: it?.unit ?? "قطعة",
          quantity: Number(r.quantity),
          unitCost: Number(r.unitCost),
        };
      }),
    });
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }

    setSaving(true);
    const res = submitEntry(built.entry, "post");
    setSaving(false);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }

    toast(
      "success",
      "تم ترحيل الأرصدة الافتتاحية للأصناف",
      `قيد ${res.entry?.no} بقيمة ${fmtMoney(built.totalValue, baseCur)} (${rows.length} صنف)`,
    );
    setRows([blankRow()]);
    setDescription("أرصدة افتتاحية للأصناف");
  };

  const whName = (id?: string) => warehouses.find((w) => w.id === id)?.name ?? id ?? "—";

  return (
    <div className="space-y-5">
      <Panel>
        <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-navy-50 text-navy-800">
            <Package size={20} />
          </span>
          <div>
            <h2 className="font-extrabold text-navy-900">بيانات جرد بداية المدة للأصناف</h2>
            <p className="text-xs text-muted">
              يُرحَّل قيد افتتاحي متوازن تلقائياً: مدين المخزون (1131) / دائن الحساب المقابل المختار.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="تاريخ الأرصدة">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputCls}
              disabled={!storageReady || saving}
            />
          </Field>
          <Field label="المستودع">
            <select
              value={effectiveWarehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              className={inputCls}
              disabled={!storageReady || saving}
            >
              {activeWarehouses.length === 0 && <option value="">لا توجد مستودعات نشطة</option>}
              {activeWarehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </Field>
          <Field label="الحساب المقابل (دائن)">
            <select
              value={counterAccount}
              onChange={(e) => setCounterAccount(e.target.value)}
              className={inputCls}
              disabled={!storageReady || saving}
            >
              {equityAccounts.map((acc) => (
                <option key={acc.code} value={acc.code}>{acc.code} — {acc.name}</option>
              ))}
            </select>
          </Field>
          <Field label="بيان القيد" className="md:col-span-3">
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputCls}
              disabled={!storageReady || saving}
            />
          </Field>
        </div>
      </Panel>

      <Panel>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-extrabold text-navy-900">أصناف الرصيد الافتتاحي</h2>
            <p className="mt-1 text-xs text-muted">اختر كل صنف وأدخل كميته وتكلفة الوحدة ({CURRENCIES[baseCur].name}).</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn
              size="sm"
              variant="outline"
              onClick={() => openModal({
                kind: "quick-item",
                onCreated: (createdCode) => {
                  setRows((current) => {
                    const emptyIdx = current.findIndex((r) => !r.itemCode);
                    if (emptyIdx >= 0) {
                      return current.map((r, i) => (i === emptyIdx ? { ...r, itemCode: createdCode } : r));
                    }
                    return [...current, { itemCode: createdCode, quantity: "", unitCost: "" }];
                  });
                },
              })}
              disabled={!storageReady || saving}
            >
              <PackagePlus size={15} /> صنف سريع
            </Btn>
            <Btn size="sm" onClick={() => setRows((current) => [...current, blankRow()])} disabled={!storageReady || saving}>
              <Plus size={15} /> إضافة صنف للجدول
            </Btn>
          </div>
        </div>

        <ErrorList errors={errors} />

        {activeItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line p-8 text-center text-xs text-muted">
            لا توجد أصناف مسجلة بعد. استخدم زر «صنف سريع» أعلاه أو انتقل إلى شاشة الأصناف لإضافة الأصناف أولاً.
          </div>
        ) : (
          <div className="space-y-3">
            {rows.map((row, idx) => {
              const detail = computed.details[idx];
              const isDup = row.itemCode && computed.dupCodes.has(row.itemCode.trim().toUpperCase());
              return (
                <div key={idx} className="rounded-lg border border-line bg-surface-2/30 p-3">
                  <div className="grid grid-cols-1 items-end gap-2.5 md:grid-cols-[2fr_.9fr_1fr_1fr_40px]">
                    <Field label={`الصنف — ${idx + 1}`}>
                      <select
                        value={row.itemCode}
                        onChange={(e) => handleSelectItem(idx, e.target.value)}
                        aria-label={`الصنف في السطر ${idx + 1}`}
                        className={inputCls}
                        disabled={!storageReady || saving}
                      >
                        <option value="">اختر الصنف…</option>
                        {activeItems.map((it) => (
                          <option key={it.code} value={it.code}>
                            {it.code} — {it.name} ({it.unit}){openedCodes.has(it.code.toUpperCase()) ? " [له رصيد افتتاحي]" : ""}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={detail.item ? `الكمية (${detail.item.unit})` : "الكمية"}>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={row.quantity}
                        onChange={(e) => updateRow(idx, { quantity: e.target.value })}
                        placeholder="0"
                        className={`${inputCls} num`}
                        disabled={!storageReady || saving}
                      />
                    </Field>
                    <Field label={`تكلفة الوحدة (${baseSym})`}>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={row.unitCost}
                        onChange={(e) => updateRow(idx, { unitCost: e.target.value })}
                        placeholder="0"
                        className={`${inputCls} num`}
                        disabled={!storageReady || saving}
                      />
                    </Field>
                    <Field label={`الإجمالي (${baseSym})`}>
                      <div className="num flex h-9 items-center rounded-md border border-line bg-surface px-3 text-sm font-extrabold text-ink">
                        {fmtNum(detail.value, CURRENCIES[baseCur].dec)}
                      </div>
                    </Field>
                    <button
                      type="button"
                      onClick={() => setRows((current) => (current.length > 1 ? current.filter((_, i) => i !== idx) : [blankRow()]))}
                      disabled={saving}
                      aria-label="حذف السطر"
                      className="grid h-9 place-items-center rounded-md text-bad hover:bg-bad-soft disabled:opacity-30"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {(detail.alreadyOpened || isDup) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-warn">
                      <AlertTriangle size={13} />
                      {detail.alreadyOpened && <span>هذا الصنف له رصيد افتتاحي مرحّل مسبقاً.</span>}
                      {isDup && <span>هذا الصنف مكرر في القائمة الحالية.</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <span className="font-bold text-navy-900">الأصناف الصالحة: <b className="num">{computed.validCount}</b></span>
            <span className="font-bold text-navy-900">إجمالي الكميات: <b className="num">{fmtNum(computed.totalQty, 2)}</b></span>
            <span className="font-bold text-accent">إجمالي القيمة: <b className="num">{fmtMoney(computed.totalValue, baseCur)}</b></span>
          </div>
          <Btn
            variant="primary"
            onClick={submit}
            disabled={!storageReady || Boolean(storageError) || saving || activeItems.length === 0 || computed.totalValue <= 0}
          >
            <LockKeyhole size={15} /> {saving ? "جارٍ الترحيل…" : "ترحيل أرصدة الأصناف الافتتاحية"}
          </Btn>
        </div>
      </Panel>

      <Panel title={`سجل الأرصدة الافتتاحية للأصناف (${postedStockOpenings.length})`} icon={<Package size={16} className="text-blue-mid" />}>
        <div className="hidden scroll-thin overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">التاريخ</th>
                <th className="px-3 py-2 text-start">رقم القيد</th>
                <th className="px-3 py-2 text-start">المستودع</th>
                <th className="px-3 py-2 text-center">الأصناف</th>
                <th className="px-3 py-2 text-end">إجمالي القيمة</th>
                <th className="px-3 py-2 text-center">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {postedStockOpenings.map((entry) => {
                const docLines = entry.document?.lines ?? [];
                const val = docLines.reduce((s, l) => s + (l.costTotal ?? l.lineTotal), 0);
                return (
                  <tr key={entry.id} className="border-t border-line">
                    <td className="num px-3 py-2">{fmtDate(entry.date)}</td>
                    <td className="num px-3 py-2 font-mono font-bold text-blue-mid" dir="ltr">{entry.no}</td>
                    <td className="px-3 py-2">{whName(entry.document?.warehouseId)}</td>
                    <td className="px-3 py-2 text-center">
                      <Badge tone="blue">{docLines.length} صنف</Badge>
                    </td>
                    <td className="num px-3 py-2 text-end font-bold text-ok">{fmtMoney(val, entry.cur)}</td>
                    <td className="px-3 py-2 text-center">
                      <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: entry.id })}>
                        <Eye size={14} /> عرض القيد
                      </Btn>
                    </td>
                  </tr>
                );
              })}
              {postedStockOpenings.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-xs text-muted">لا توجد أرصدة افتتاحية للأصناف بعد.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-line md:hidden">
          {postedStockOpenings.map((entry) => {
            const docLines = entry.document?.lines ?? [];
            const val = docLines.reduce((s, l) => s + (l.costTotal ?? l.lineTotal), 0);
            return (
              <div key={entry.id} className="flex items-center justify-between gap-2 p-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="num font-mono font-bold text-blue-mid" dir="ltr">{entry.no}</span>
                    <Badge tone="blue">{docLines.length} صنف</Badge>
                  </div>
                  <div className="mt-0.5 text-muted">{fmtDate(entry.date)} · {whName(entry.document?.warehouseId)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="num font-bold text-ok">{fmtMoney(val, entry.cur)}</span>
                  <button type="button" onClick={() => openModal({ kind: "entry", id: entry.id })} className="rounded p-1.5 text-accent hover:bg-surface-2" aria-label="عرض القيد">
                    <Eye size={15} />
                  </button>
                </div>
              </div>
            );
          })}
          {postedStockOpenings.length === 0 && (
            <div className="p-6 text-center text-xs text-muted">لا توجد أرصدة افتتاحية للأصناف بعد.</div>
          )}
        </div>
      </Panel>
    </div>
  );
}
