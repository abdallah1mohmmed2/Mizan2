"use client";

import { useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { fmtDate, fmtMoney, localISODate, round2 } from "@/lib/format";
import type { JEntry, SourceDocumentLine } from "@/lib/demo-data";
import { itemWarehouseBalance } from "@/lib/inventory";

type Mode = "returns" | "vouchers";
type InvoiceEntry = JEntry & { document: NonNullable<JEntry["document"]> };


function allocatedToInvoice(entries: JEntry[], invoice: InvoiceEntry): number {
  return round2(entries.filter((entry) => entry.status === "posted" && !entry.reversedBy && entry.document?.originalEntryId === invoice.id)
    .reduce((sum, entry) => {
      const doc = entry.document!;
      if (doc.kind === "receipt" || doc.kind === "payment") return sum + (doc.allocatedAmount ?? 0);
      if (doc.kind === "salesReturn" || doc.kind === "purchaseReturn")
        return sum + doc.lines.reduce((total, line) => total + line.lineTotal, 0);
      return sum;
    }, 0));
}

function returnedQuantity(entries: JEntry[], invoice: InvoiceEntry, itemCode: string): number {
  return entries.filter((entry) => entry.status === "posted" && !entry.reversedBy && entry.document?.originalEntryId === invoice.id)
    .filter((entry) => entry.document?.kind === "salesReturn" || entry.document?.kind === "purchaseReturn")
    .reduce((sum, entry) => sum + (entry.document?.lines ?? []).filter((line) => line.itemCode === itemCode).reduce((q, line) => q + line.quantity, 0), 0);
}

export function OperationsManager({ mode }: { mode: Mode }) {
  const { entries, accounts, items, warehouses, submitEntry, toast, storageReady, storageError } = useApp();
  const [invoiceId, setInvoiceId] = useState("");
  const [date, setDate] = useState(localISODate);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [amount, setAmount] = useState("");
  const [settlementAccount, setSettlementAccount] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [savedNo, setSavedNo] = useState("");

  const invoices = useMemo(() => entries.filter((entry): entry is InvoiceEntry =>
    entry.status === "posted" && !entry.reversedBy && !!entry.document &&
    (mode === "returns"
      ? entry.document.kind === "sale" || entry.document.kind === "purchase"
      : entry.document.kind === "sale" || entry.document.kind === "purchase")
  ).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no)), [entries, mode]);
  const invoice = invoices.find((entry) => entry.id === invoiceId);
  const isSales = invoice?.document.kind === "sale";
  const isReceipt = invoice?.document.kind === "sale";
  const cur = invoice?.cur ?? "YER";
  const rate = invoice?.rate ?? 1;
  const cashAccounts = accounts.filter((account) => account.leaf && (account.role === "cash" || account.role === "bank") && (!account.cur || account.cur === cur));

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
  const invoiceRemaining = invoice ? Math.max(0, round2(invoice.document.dueAmount - allocatedToInvoice(entries, invoice))) : 0;
  const parsedAmount = round2(Number(amount));
  const voucherRemaining = invoice ? Math.max(0, round2(invoiceRemaining)) : 0;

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

  const saveVoucher = () => {
    const nextErrors: string[] = [];
    if (!invoice) nextErrors.push("اختر فاتورة لتسوية رصيدها.");
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) nextErrors.push("أدخل مبلغاً صحيحاً أكبر من صفر.");
    if (parsedAmount > voucherRemaining) nextErrors.push("المبلغ يتجاوز الرصيد المفتوح على الفاتورة.");
    if (!cashAccounts.some((account) => account.code === settlementAccount)) nextErrors.push("اختر صندوقاً أو بنكاً مطابقاً لعملة الفاتورة.");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z"))) nextErrors.push("تاريخ السند غير صالح.");
    if (nextErrors.length) { setErrors(nextErrors); return; }
    const kind = isReceipt ? "receipt" : "payment";
    const lines = isReceipt
      ? [{ acc: settlementAccount, dr: parsedAmount, cr: 0 }, { acc: "1121", dr: 0, cr: parsedAmount, party: invoice!.document.partyId }]
      : [{ acc: "2101", dr: parsedAmount, cr: 0, party: invoice!.document.partyId }, { acc: settlementAccount, dr: 0, cr: parsedAmount }];
    const result = submitEntry({
      date, desc: `${isReceipt ? "سند قبض" : "سند صرف"} لتسوية الفاتورة ${invoice!.no} – ${invoice!.document.partyName}`,
      type: kind, cur, rate, lines, auto: true,
      document: {
        kind, partyId: invoice!.document.partyId, partyName: invoice!.document.partyName,
        paidAmount: parsedAmount, dueAmount: Math.max(0, round2(voucherRemaining - parsedAmount)),
        settlementAccount, originalEntryId: invoice!.id, allocatedAmount: parsedAmount, lines: [],
      },
    }, "post");
    if (!result.ok || !result.entry) { setErrors(result.errors.length ? result.errors : ["تعذر ترحيل السند."]); return; }
    setSavedNo(result.entry.no); setErrors([]); setAmount("");
    toast("success", "تم ترحيل السند وربطه بالفاتورة", result.entry.no);
  };

  if (!storageReady) return <div className="p-6 text-sm text-muted">جارٍ تحميل البيانات المحلية…</div>;
  if (storageError) return <div className="rounded-xl border border-bad/30 bg-bad-soft p-5 text-sm text-bad">{storageError}</div>;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header><h1 className="text-2xl font-extrabold text-navy-900">{mode === "returns" ? "مرتجعات البيع والشراء" : "سندات القبض والصرف"}</h1><p className="mt-1 text-sm text-muted">عمليات مرتبطة بالفاتورة الأصلية، بقيود مزدوجة وتحديث تلقائي لرصيد الطرف والمخزون.</p></header>
      <section className="rounded-xl border border-line bg-white p-4 md:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-muted">الفاتورة الأصلية<select value={invoiceId} onChange={(e) => { setInvoiceId(e.target.value); setQuantities({}); setAmount(""); setSettlementAccount(""); setErrors([]); }} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"><option value="">اختر الفاتورة</option>{invoices.map((entry) => <option key={entry.id} value={entry.id}>{entry.no} · {entry.document.partyName} · {fmtDate(entry.date)} · {entry.document.kind === "sale" ? "بيع" : "شراء"}</option>)}</select></label>
          <label className="text-xs font-semibold text-muted">تاريخ العملية<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"/></label>
        </div>

        {invoice && mode === "returns" && (
          <div className="mt-4 space-y-3">
            <div className="rounded-lg bg-navy-50 p-3 text-sm"><div className="font-bold">{isSales ? "مرتجع مبيعات" : "مرتجع مشتريات"} · {invoice.document.partyName}</div><div className="mt-1 text-xs text-muted">الفاتورة {invoice.no} · المستودع: {invoice.document.warehouseId ?? "غير محدد"}</div></div>
            <div className="overflow-x-auto rounded-lg border border-line"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-navy-50 text-xs"><tr><th className="p-3">الصنف</th><th className="p-3">المباع / المشترى</th><th className="p-3">المتاح للمرتجع</th><th className="p-3">سعر الوحدة</th><th className="p-3">كمية الإرجاع</th><th className="p-3">الإجمالي</th></tr></thead><tbody>{returnLines.map((line) => <tr key={line.index} className="border-t border-line"><td className="p-3 font-semibold">{line.source.itemName}</td><td className="p-3">{line.source.quantity} {line.source.unit}</td><td className="p-3">{line.remaining}</td><td className="p-3">{fmtMoney(line.source.unitPrice, cur)}</td><td className="p-3"><input type="number" min="0" max={line.remaining} step="any" value={quantities[line.index] ?? "0"} onChange={(e) => setQuantities((current) => ({ ...current, [line.index]: e.target.value }))} className="h-9 w-24 rounded border border-line px-2"/></td><td className="p-3 font-bold">{fmtMoney(line.lineTotal, cur)}</td></tr>)}</tbody></table></div>
            <div className="flex flex-wrap justify-between gap-2 text-sm"><span>إجمالي المرتجع: <b>{fmtMoney(returnTotal, cur)}</b></span>{isSales && <span>تكلفة المخزون المعاد: <b>{fmtMoney(returnCost, cur)}</b></span>}</div>
            <p className="rounded-md bg-warn-soft p-3 text-xs text-warn">يرحّل المرتجع على حساب العميل أو المورد ويعيد الكمية إلى المستودع في مرتجع البيع، أو يخصمها في مرتجع الشراء. إذا كان الطرف قد سدد الفاتورة بالكامل فقد يتحول رصيده إلى دائن / مدين لصالحه.</p>
          </div>
        )}

        {invoice && mode === "vouchers" && (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-navy-50 p-3"><div className="text-xs text-muted">نوع السند</div><div className="mt-1 font-bold">{isReceipt ? "قبض من عميل" : "صرف لمورد"}</div></div>
              <div className="rounded-lg bg-navy-50 p-3"><div className="text-xs text-muted">المتبقي قبل السند</div><div className="mt-1 font-bold">{fmtMoney(voucherRemaining, cur)}</div></div>
              <label className="text-xs font-semibold text-muted">مبلغ السند<input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3 text-sm"/></label>
            </div>
            <label className="block max-w-md text-xs font-semibold text-muted">الصندوق / البنك<select value={settlementAccount} onChange={(e) => setSettlementAccount(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm"><option value="">اختر الحساب المالي</option>{cashAccounts.map((account) => <option key={account.code} value={account.code}>{account.name}</option>)}</select></label>
            <div className="rounded-lg bg-blue-soft p-3 text-sm">الرصيد بعد السند: <b>{fmtMoney(Math.max(0, voucherRemaining - (Number.isFinite(parsedAmount) ? parsedAmount : 0)), cur)}</b></div>
          </div>
        )}

        {errors.length > 0 && <ul className="mt-4 list-disc rounded-lg border border-bad/30 bg-bad-soft p-3 pe-8 text-sm text-bad">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
        {savedNo && <div className="mt-3 rounded-lg bg-ok-soft p-3 text-sm font-bold text-ok">تم ترحيل العملية: {savedNo}</div>}
        <div className="mt-4 flex justify-end">
          {mode === "returns"
            ? <button onClick={saveReturn} disabled={!invoice} className="h-11 rounded-lg bg-navy-800 px-5 text-sm font-bold text-white disabled:opacity-50">ترحيل المرتجع</button>
            : <button onClick={saveVoucher} disabled={!invoice} className="h-11 rounded-lg bg-navy-800 px-5 text-sm font-bold text-white disabled:opacity-50">ترحيل السند وربطه بالفاتورة</button>}
        </div>
      </section>
    </div>
  );
}
