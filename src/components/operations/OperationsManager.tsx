"use client";

import { useMemo, useState } from "react";
import { Download, Eye, Printer, RotateCcw, Search } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Panel, inputCls } from "@/components/ui/ui";
import { CURRENCIES, fmtDate, fmtMoney, localISODate, round2 } from "@/lib/format";
import { downloadCsv } from "@/lib/reports";
import type { JEntry, SourceDocumentLine } from "@/lib/demo-data";
import { itemWarehouseBalance } from "@/lib/inventory";
import { consumePendingPreAction } from "@/lib/quick-forms-store";
import { VouchersManager } from "@/components/vouchers/VouchersManager";

type Mode = "returns" | "vouchers";
type InvoiceEntry = JEntry & { document: NonNullable<JEntry["document"]> };

function returnedQuantity(entries: JEntry[], invoice: InvoiceEntry, itemCode: string): number {
  return entries.filter((entry) => entry.status === "posted" && !entry.reversedBy && entry.document?.originalEntryId === invoice.id)
    .filter((entry) => entry.document?.kind === "salesReturn" || entry.document?.kind === "purchaseReturn")
    .reduce((sum, entry) => sum + (entry.document?.lines ?? []).filter((line) => line.itemCode === itemCode).reduce((q, line) => q + line.quantity, 0), 0);
}

export function OperationsManager({ mode }: { mode: Mode }) {
  if (mode === "vouchers") return <VouchersManager />;
  return <ReturnsManager />;
}

function ReturnsManager() {
  const { entries, items, warehouses, submitEntry, openModal, toast, storageReady, storageError, company } = useApp();
  const [pre] = useState(() =>
    consumePendingPreAction<{ invoiceId?: string; date?: string }>("return"),
  );
  const [invoiceId, setInvoiceId] = useState(() => pre?.invoiceId ?? "");
  const [invoiceQuery, setInvoiceQuery] = useState("");
  const [date, setDate] = useState(() => pre?.date ?? localISODate());
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [savedNo, setSavedNo] = useState("");

  // Returns register filters
  const [regSearch, setRegSearch] = useState("");
  const [regKind, setRegKind] = useState<"all" | "salesReturn" | "purchaseReturn">("all");
  const [regFrom, setRegFrom] = useState("");
  const [regTo, setRegTo] = useState("");

  const invoices = useMemo(() => entries.filter((entry): entry is InvoiceEntry =>
    entry.status === "posted" && !entry.reversedBy && !!entry.document &&
    (entry.document.kind === "sale" || entry.document.kind === "purchase")
  ).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no)), [entries]);

  const filteredInvoices = useMemo(() => {
    const q = invoiceQuery.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((e) =>
      `${e.no} ${e.document.partyName} ${e.date} ${e.document.kind === "sale" ? "بيع" : "شراء"}`.toLowerCase().includes(q),
    );
  }, [invoices, invoiceQuery]);

  const invoice = invoices.find((entry) => entry.id === invoiceId);
  const isSales = invoice?.document.kind === "sale";
  const cur = invoice?.cur ?? company.baseCurrency;
  const rate = invoice?.baseRate ?? invoice?.rate ?? 1;

  const returnLines = invoice ? invoice.document.lines.map((line, index) => {
    const already = returnedQuantity(entries, invoice, line.itemCode);
    const precedingSameItem = invoice.document.lines.slice(0, index).filter((candidate) => candidate.itemCode === line.itemCode).reduce((sum, candidate) => sum + candidate.quantity, 0);
    const remaining = Math.max(0, round2(line.quantity - Math.max(0, already - precedingSameItem)));
    const quantity = Math.max(0, Number(quantities[index] ?? "0") || 0);
    const unitCost = line.costTotal !== undefined && line.quantity > 0 ? line.costTotal / line.quantity : 0;
    return {
      source: line, index, remaining, quantity,
      lineTotal: round2(quantity * line.unitPrice),
      costTotal: round2(quantity * unitCost),
    };
  }) : [];
  const returnTotal = round2(returnLines.reduce((sum, line) => sum + line.lineTotal, 0));
  const returnCost = round2(returnLines.reduce((sum, line) => sum + line.costTotal, 0));

  const returnsRegister = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return entries
      .filter((e): e is InvoiceEntry => Boolean(e.document && (e.document.kind === "salesReturn" || e.document.kind === "purchaseReturn")))
      .filter((e) => (regKind === "all" ? true : e.document.kind === regKind))
      .filter((e) => (!regFrom || e.date >= regFrom) && (!regTo || e.date <= regTo))
      .filter((e) => {
        if (!q) return true;
        const hay = [
          e.no, e.desc, e.document.partyName,
          ...e.document.lines.map((l) => `${l.itemName} ${l.itemCode}`),
        ].join(" ").toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  }, [entries, regKind, regFrom, regTo, regSearch]);

  const registerTotalBase = useMemo(
    () => round2(returnsRegister.filter((e) => !e.reversedBy).reduce((s, e) => s + e.lines.reduce((ls, l) => ls + l.dr, 0) * (e.baseRate ?? e.rate ?? 1), 0)),
    [returnsRegister],
  );

  const exportReturnsCsv = () => {
    downloadCsv(
      `returns-register-${localISODate()}`,
      ["التاريخ", "رقم المرتجع", "النوع", "الطرف", "الفاتورة الأصلية", "الأصناف", "العملة", "الإجمالي", "الحالة"],
      returnsRegister.map((e) => {
        const d = e.document;
        const orig = entries.find((x) => x.id === d.originalEntryId)?.no ?? "—";
        const val = round2(d.lines.reduce((s, l) => s + l.lineTotal, 0));
        return [
          e.date,
          e.no,
          d.kind === "salesReturn" ? "مرتجع مبيعات" : "مرتجع مشتريات",
          d.partyName,
          orig,
          d.lines.map((l) => `${l.itemName} × ${l.quantity}`).join(" | "),
          e.cur,
          val,
          e.reversedBy ? "معكوس" : e.status === "posted" ? "مرحّل" : "مسودة",
        ];
      }),
    );
  };

  const saveReturn = () => {
    const nextErrors: string[] = [];
    if (!invoice || (invoice.document.kind !== "sale" && invoice.document.kind !== "purchase")) nextErrors.push("اختر فاتورة أصلية صالحة.");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z"))) nextErrors.push("تاريخ العملية غير صالح.");
    if (returnTotal <= 0) nextErrors.push("أدخل كمية مرتجعة واحدة على الأقل.");
    if (returnLines.some((line) => line.quantity > line.remaining)) nextErrors.push("الكمية المرتجعة تتجاوز الكمية المتبقية من الفاتورة.");
    const requestedReturnByItem = new Map<string, number>();
    for (const line of returnLines) if (line.quantity > 0) requestedReturnByItem.set(line.source.itemCode, (requestedReturnByItem.get(line.source.itemCode) ?? 0) + line.quantity);
    if (!isSales && [...requestedReturnByItem.entries()].some(([code, quantity]) => itemWarehouseBalance(entries, items, warehouses, code, invoice!.document.warehouseId ?? warehouses[0]?.id ?? "") < quantity)) nextErrors.push("لا يمكن إرجاع كمية شراء أكبر من الرصيد الموجود حالياً في المستودع.");
    if (nextErrors.length) { setErrors(nextErrors); return; }
    const docLines: SourceDocumentLine[] = returnLines.filter((line) => line.quantity > 0).map((line) => ({
      itemCode: line.source.itemCode, itemName: line.source.itemName, unit: line.source.unit,
      quantity: line.quantity, unitPrice: line.source.unitPrice, lineTotal: line.lineTotal,
      ...(isSales ? { costTotal: line.costTotal } : {}),
    }));
    const journalLines = isSales
      ? [
          { acc: "4102", dr: returnTotal, cr: 0 },
          { acc: "1121", dr: 0, cr: returnTotal, party: invoice!.document.partyId },
          ...(returnCost > 0 ? [{ acc: "1131", dr: returnCost, cr: 0 }, { acc: "5101", dr: 0, cr: returnCost }] : []),
        ]
      : [
          { acc: "2101", dr: returnTotal, cr: 0, party: invoice!.document.partyId },
          { acc: "1131", dr: 0, cr: returnTotal },
        ];
    const result = submitEntry({
      date, desc: `${isSales ? "مرتجع مبيعات" : "مرتجع مشتريات"} للفاتورة ${invoice!.no} – ${invoice!.document.partyName}`,
      type: "return", cur, rate, lines: journalLines, auto: true,
      document: {
        kind: isSales ? "salesReturn" : "purchaseReturn", partyId: invoice!.document.partyId,
        partyName: invoice!.document.partyName, paidAmount: 0, dueAmount: 0,
        warehouseId: invoice!.document.warehouseId, originalEntryId: invoice!.id, lines: docLines,
      },
    }, "post");
    if (!result.ok || !result.entry) { setErrors(result.errors.length ? result.errors : ["تعذر ترحيل المرتجع."]); return; }
    setSavedNo(result.entry.no); setErrors([]); setQuantities({});
    toast("success", "تم ترحيل المرتجع", result.entry.no);
  };

  if (!storageReady) return <div className="p-6 text-sm text-muted">جارٍ تحميل البيانات المحلية…</div>;
  if (storageError) return <div className="rounded-xl border border-bad/30 bg-bad-soft p-5 text-sm text-bad">{storageError}</div>;

  const whName = (id?: string) => warehouses.find((w) => w.id === id)?.name ?? (id || "غير محدد");
  const origInvoiceNo = (id?: string) => entries.find((x) => x.id === id)?.no ?? "—";

  return (
    <div className="mx-auto max-w-[1250px] space-y-5">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — سجل مرتجعات البيع والشراء</div>
        <div className="text-xs">
          عدد المرتجعات: {returnsRegister.length} • إجمالي تقريبي: {fmtMoney(registerTotalBase, company.baseCurrency)} • {CURRENCIES[company.baseCurrency].name}
        </div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">المبيعات والمشتريات / <span className="font-bold text-navy-800">مرتجعات البيع والشراء</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">مرتجعات البيع والشراء</h1>
          <p className="mt-0.5 text-xs text-muted">عمليات مرتبطة بالفاتورة الأصلية بقيود مزدوجة وتحديث تلقائي لرصيد الطرف والمخزون، مع سجل كامل قابل للبحث والطباعة.</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Btn size="sm" onClick={exportReturnsCsv} disabled={returnsRegister.length === 0}><Download size={14} /> تصدير CSV</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة السجل</Btn>
        </div>
      </header>

      <Panel className="no-print" title="تسجيل مرتجع جديد" icon={<RotateCcw size={16} className="text-blue-mid" />} bodyClass="p-4 md:p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="بحث سريع في الفواتير">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input value={invoiceQuery} onChange={(e) => setInvoiceQuery(e.target.value)} placeholder="رقم الفاتورة أو اسم الطرف…" className={`${inputCls} ps-8`} />
            </div>
          </Field>
          <Field label="الفاتورة الأصلية">
            <select value={invoiceId} onChange={(e) => { setInvoiceId(e.target.value); setQuantities({}); setErrors([]); }} className={inputCls}>
              <option value="">اختر الفاتورة ({filteredInvoices.length})</option>
              {filteredInvoices.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.no} · {entry.document.partyName} · {fmtDate(entry.date)} · {entry.document.kind === "sale" ? "بيع" : "شراء"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="تاريخ العملية">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </Field>
        </div>

        {invoice && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-navy-50 p-3 text-sm">
              <div>
                <div className="font-bold text-navy-900">{isSales ? "مرتجع مبيعات" : "مرتجع مشتريات"} · {invoice.document.partyName}</div>
                <div className="mt-0.5 text-xs text-muted">الفاتورة {invoice.no} · المستودع: {whName(invoice.document.warehouseId)}</div>
              </div>
              <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: invoice.id })}><Eye size={14} /> عرض الفاتورة</Btn>
            </div>

            {/* Mobile cards for return lines */}
            <div className="divide-y divide-line rounded-lg border border-line md:hidden">
              {returnLines.map((line) => (
                <div key={line.index} className="space-y-2 p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-navy-900">{line.source.itemName}</div>
                    <Badge tone="navy">متاح: {line.remaining}</Badge>
                  </div>
                  <div className="flex flex-wrap justify-between text-[11px] text-muted">
                    <span>الكمية الأصلية: {line.source.quantity} {line.source.unit}</span>
                    <span>السعر: {fmtMoney(line.source.unitPrice, cur)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-semibold text-ink">
                      كمية الإرجاع:
                      <input type="number" min="0" max={line.remaining} step="any" value={quantities[line.index] ?? "0"} onChange={(e) => setQuantities((current) => ({ ...current, [line.index]: e.target.value }))} className="h-9 w-24 rounded border border-line bg-white px-2 text-xs num" />
                    </label>
                    <span className="num font-extrabold text-navy-900">{fmtMoney(line.lineTotal, cur)}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table for return lines */}
            <div className="hidden overflow-x-auto rounded-lg border border-line md:block">
              <table className="w-full min-w-[620px] text-right text-sm">
                <thead className="bg-navy-50 text-xs">
                  <tr>
                    <th className="p-3">الصنف</th>
                    <th className="p-3">المباع / المشترى</th>
                    <th className="p-3">المتاح للمرتجع</th>
                    <th className="p-3">سعر الوحدة</th>
                    <th className="p-3">كمية الإرجاع</th>
                    <th className="p-3 text-end">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {returnLines.map((line) => (
                    <tr key={line.index} className="border-t border-line">
                      <td className="p-3 font-semibold">{line.source.itemName}</td>
                      <td className="p-3">{line.source.quantity} {line.source.unit}</td>
                      <td className="num p-3">{line.remaining}</td>
                      <td className="num p-3">{fmtMoney(line.source.unitPrice, cur)}</td>
                      <td className="p-3">
                        <input type="number" min="0" max={line.remaining} step="any" value={quantities[line.index] ?? "0"} onChange={(e) => setQuantities((current) => ({ ...current, [line.index]: e.target.value }))} className="num h-9 w-24 rounded border border-line px-2" />
                      </td>
                      <td className="num p-3 text-end font-bold">{fmtMoney(line.lineTotal, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span>إجمالي المرتجع: <b className="num">{fmtMoney(returnTotal, cur)}</b></span>
              {isSales && <span>تكلفة المخزون المعاد: <b className="num">{fmtMoney(returnCost, cur)}</b></span>}
            </div>
            <p className="rounded-md bg-warn-soft p-3 text-xs text-warn">
              يرحّل المرتجع على حساب العميل أو المورد ويعيد الكمية إلى المستودع في مرتجع البيع، أو يخصمها في مرتجع الشراء. إذا كان الطرف قد سدد الفاتورة بالكامل فقد يتحول رصيده إلى دائن / مدين لصالحه.
            </p>
          </div>
        )}

        {errors.length > 0 && <ul className="list-disc rounded-lg border border-bad/30 bg-bad-soft p-3 pe-8 text-sm text-bad">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
        {savedNo && <div className="rounded-lg bg-ok-soft p-3 text-sm font-bold text-ok">تم ترحيل العملية: {savedNo}</div>}
        <div className="flex justify-end">
          <Btn variant="primary" onClick={saveReturn} disabled={!invoice}>ترحيل المرتجع</Btn>
        </div>
      </Panel>

      {/* سجل المرتجعات المرحّلة */}
      <Panel title={`سجل المرتجعات المرحّلة (${returnsRegister.length})`} icon={<RotateCcw size={16} className="text-blue-mid" />}>
        <div className="no-print grid grid-cols-1 gap-2 border-b border-line bg-slate-50/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={regSearch} onChange={(e) => setRegSearch(e.target.value)} placeholder="بحث برقم المرتجع، الطرف، الصنف…" className="h-9 w-full rounded-md border border-line bg-white pe-2 ps-8 text-xs" />
          </div>
          <select value={regKind} onChange={(e) => setRegKind(e.target.value as "all" | "salesReturn" | "purchaseReturn")} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
            <option value="all">كل أنواع المرتجعات</option>
            <option value="salesReturn">مرتجع مبيعات</option>
            <option value="purchaseReturn">مرتجع مشتريات</option>
          </select>
          <input type="date" value={regFrom} onChange={(e) => setRegFrom(e.target.value)} aria-label="من تاريخ" className="h-9 rounded-md border border-line bg-white px-2 text-xs" />
          <input type="date" value={regTo} onChange={(e) => setRegTo(e.target.value)} aria-label="إلى تاريخ" className="h-9 rounded-md border border-line bg-white px-2 text-xs" />
        </div>

        {/* Mobile cards */}
        <div className="divide-y divide-line md:hidden">
          {returnsRegister.map((e) => {
            const d = e.document;
            const val = round2(d.lines.reduce((s, l) => s + l.lineTotal, 0));
            const salesRet = d.kind === "salesReturn";
            return (
              <div key={e.id} onClick={() => openModal({ kind: "entry", id: e.id })} className={`space-y-1.5 p-3.5 text-xs ${e.reversedBy ? "opacity-60" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-blue-mid" dir="ltr">{e.no}</span>
                  <div className="flex gap-1">
                    <Badge tone={salesRet ? "amber" : "navy"}>{salesRet ? "مرتجع بيع" : "مرتجع شراء"}</Badge>
                    {e.reversedBy && <Badge tone="red">معكوس</Badge>}
                  </div>
                </div>
                <div className="font-bold text-navy-900">{d.partyName}</div>
                <div className="truncate text-[11px] text-muted">
                  {fmtDate(e.date)} • فاتورة: <span className="font-mono" dir="ltr">{origInvoiceNo(d.originalEntryId)}</span> • {d.lines.map((l) => `${l.itemName} × ${l.quantity}`).join("، ")}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="num font-extrabold text-navy-900">{fmtMoney(val, e.cur)}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-mid"><Eye size={13} /> عرض / طباعة</span>
                </div>
              </div>
            );
          })}
          {returnsRegister.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد مرتجعات مطابقة للبحث.</div>}
        </div>

        {/* Desktop & Print table */}
        <div className="hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[780px] text-right text-xs">
            <thead className="bg-navy-50 font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5">التاريخ</th>
                <th className="px-3 py-2.5">رقم المرتجع</th>
                <th className="px-3 py-2.5">النوع</th>
                <th className="px-3 py-2.5">الطرف</th>
                <th className="px-3 py-2.5">الفاتورة الأصلية</th>
                <th className="px-3 py-2.5">الأصناف</th>
                <th className="px-3 py-2.5 text-end">القيمة</th>
                <th className="no-print px-3 py-2.5 text-center">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {returnsRegister.map((e) => {
                const d = e.document;
                const val = round2(d.lines.reduce((s, l) => s + l.lineTotal, 0));
                const salesRet = d.kind === "salesReturn";
                return (
                  <tr key={e.id} onClick={() => openModal({ kind: "entry", id: e.id })} className={`cursor-pointer hover:bg-blue-soft/30 ${e.reversedBy ? "opacity-60" : ""}`}>
                    <td className="num whitespace-nowrap px-3 py-2.5">{fmtDate(e.date)}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 font-mono font-bold text-blue-mid" dir="ltr">{e.no}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Badge tone={salesRet ? "amber" : "navy"}>{salesRet ? "مرتجع بيع" : "مرتجع شراء"}</Badge>
                      {e.reversedBy && <Badge tone="red" className="ms-1">معكوس</Badge>}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">{d.partyName}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 font-mono text-muted" dir="ltr">{origInvoiceNo(d.originalEntryId)}</td>
                    <td className="max-w-xs truncate px-3 py-2.5 text-muted">{d.lines.map((l) => `${l.itemName} × ${l.quantity}`).join("، ")}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end font-bold">{fmtMoney(val, e.cur)}</td>
                    <td className="no-print px-3 py-2.5 text-center" onClick={(ev) => ev.stopPropagation()}>
                      <button type="button" onClick={() => openModal({ kind: "entry", id: e.id })} title="عرض / طباعة" className="rounded p-1.5 text-blue-mid hover:bg-blue-soft"><Eye size={14} /></button>
                    </td>
                  </tr>
                );
              })}
              {returnsRegister.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-muted">لا توجد مرتجعات مطابقة للبحث.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
