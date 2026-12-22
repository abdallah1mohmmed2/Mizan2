"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, Printer, FileText, Save } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { SourceDocumentLine } from "@/lib/demo-data";
import { itemWarehouseBalance } from "@/lib/inventory";
import { CURRENCIES, CUR_CODES, fmtDate, fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";

type InvoiceKind = "sale" | "purchase";
type InvoiceLine = { itemCode: string; quantity: string; unitPrice: string };

const initialLine = (): InvoiceLine => ({ itemCode: "", quantity: "1", unitPrice: "" });

export function InvoiceManager({ kind }: { kind: InvoiceKind }) {
  const isSale = kind === "sale";
  const { parties, entries, accounts, items, warehouses, rates, company, submitEntry, toast, storageReady, storageError } = useApp();
  const [partyId, setPartyId] = useState("");
  const [date, setDate] = useState(localISODate);
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [rate, setRate] = useState("1");
  const [paid, setPaid] = useState("0");
  const [settlementAccount, setSettlementAccount] = useState("");
  const [warehouseId, setWarehouseId] = useState(warehouses.find((warehouse) => warehouse.active)?.id ?? "");
  const [lines, setLines] = useState<InvoiceLine[]>([initialLine()]);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedNo, setSavedNo] = useState("");

  const partyKind = isSale ? "customer" : "supplier";
  const availableParties = parties.filter((p) => p.kind === partyKind && p.active !== false);
  const cashAccounts = accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === cur);
  const selectedParty = availableParties.find((p) => p.id === partyId);
  const availableItems = items.filter((item) => item.active !== false);
  const availableWarehouses = warehouses.filter((warehouse) => warehouse.active);

  const calculated = useMemo(() => {
    const parsedRate = Number(rate);
    const details = lines.map((line) => {
      const item = items.find((candidate) => candidate.code === line.itemCode);
      const quantity = Number(line.quantity);
      const unitPrice = Number(line.unitPrice);
      const valid = !!item && Number.isFinite(quantity) && quantity > 0 &&
        Number.isFinite(unitPrice) && unitPrice > 0;
      return { item, quantity, unitPrice, valid, total: valid ? round2(quantity * unitPrice) : 0 };
    });
    const total = round2(details.reduce((sum, line) => sum + line.total, 0));
    const costTotal = isSale && Number.isFinite(parsedRate) && parsedRate > 0
      ? round2(details.reduce((sum, line) => sum + (line.item && line.valid ? line.item.cost * line.quantity / parsedRate : 0), 0))
      : 0;
    const paidAmount = round2(Number(paid));
    const paidValid = Number.isFinite(paidAmount) && paidAmount >= 0 && paidAmount <= total;
    return { details, total, costTotal, paidAmount, paidValid, due: round2(total - (paidValid ? paidAmount : 0)) };
  }, [lines, rate, paid, isSale, items]);

  const documentEntries = entries
    .filter((entry) => entry.status === "posted" && !entry.reversedBy && entry.document?.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));

  const updateLine = (index: number, patch: Partial<InvoiceLine>) => {
    setLines((current) => current.map((line, i) => {
      if (i !== index) return line;
      const next = { ...line, ...patch };
      if (patch.itemCode) {
        const item = items.find((candidate) => candidate.code === patch.itemCode);
        const divisor = Number(rate) > 0 ? Number(rate) : 1;
        next.unitPrice = item ? String(round2((isSale ? item.price : item.cost) / divisor)) : "";
      }
      return next;
    }));
  };

  const changeCurrency = (next: CurCode) => {
    setCur(next);
    setRate(String(next === company.baseCurrency ? 1 : rates[next]));
    setLines((current) => current.map((line) => {
      const item = items.find((candidate) => candidate.code === line.itemCode);
      return { ...line, unitPrice: item ? String(round2((isSale ? item.price : item.cost) / rates[next])) : "" };
    }));
    setSettlementAccount("");
  };

  const saveInvoice = () => {
    const nextErrors: string[] = [];
    if (!storageReady) nextErrors.push("انتظر حتى يكتمل تحميل قاعدة البيانات المحلية.");
    if (storageError) nextErrors.push(storageError);
    if (!selectedParty) nextErrors.push(isSale ? "اختر عميلاً نشطاً." : "اختر مورداً نشطاً.");
    if (!availableWarehouses.some((warehouse) => warehouse.id === warehouseId)) nextErrors.push("اختر مستودعاً نشطاً.");
    const requestedByItem = new Map<string, number>();
    for (const line of calculated.details) if (line.valid && line.item) requestedByItem.set(line.item.code, (requestedByItem.get(line.item.code) ?? 0) + line.quantity);
    if (isSale && [...requestedByItem.entries()].some(([code, quantity]) => itemWarehouseBalance(entries, items, warehouses, code, warehouseId) < quantity)) nextErrors.push("إجمالي الكمية المطلوبة للصنف يتجاوز الرصيد المتاح في المستودع المحدد.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z")) ||
      new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date) nextErrors.push("تاريخ الفاتورة غير صالح.");
    if (!Number.isFinite(Number(rate)) || Number(rate) <= 0) nextErrors.push("سعر الصرف يجب أن يكون أكبر من صفر.");
    if (calculated.details.length === 0 || calculated.details.some((line) => !line.valid)) nextErrors.push("أكمل الصنف والكمية والسعر في جميع الأسطر.");
    if (calculated.total <= 0) nextErrors.push("إجمالي الفاتورة يجب أن يكون أكبر من صفر.");
    if (!calculated.paidValid) nextErrors.push("المبلغ المدفوع يجب أن يكون بين صفر وإجمالي الفاتورة.");
    if (calculated.paidAmount > 0 && !cashAccounts.some((account) => account.code === settlementAccount))
      nextErrors.push("اختر صندوقاً أو بنكاً مطابقاً لعملة الفاتورة للمبلغ المدفوع.");
    if (nextErrors.length) { setErrors(nextErrors); return; }

    const documentLines: SourceDocumentLine[] = calculated.details.map((line) => ({
      itemCode: line.item!.code,
      itemName: line.item!.name,
      unit: line.item!.unit,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.total,
      ...(isSale ? { costTotal: round2(line.item!.cost * line.quantity / Number(rate)) } : {}),
    }));
    const journalLines = isSale
      ? [
          ...(calculated.paidAmount > 0 ? [{ acc: settlementAccount, dr: calculated.paidAmount, cr: 0 }] : []),
          ...(calculated.due > 0 ? [{ acc: "1121", dr: calculated.due, cr: 0, party: partyId }] : []),
          { acc: "4101", dr: 0, cr: calculated.total },
          ...(calculated.costTotal > 0 ? [
            { acc: "5101", dr: calculated.costTotal, cr: 0 },
            { acc: "1131", dr: 0, cr: calculated.costTotal },
          ] : []),
        ]
      : [
          { acc: "1131", dr: calculated.total, cr: 0 },
          ...(calculated.paidAmount > 0 ? [{ acc: settlementAccount, dr: 0, cr: calculated.paidAmount }] : []),
          ...(calculated.due > 0 ? [{ acc: "2101", dr: 0, cr: calculated.due, party: partyId }] : []),
        ];

    const result = submitEntry({
      date, desc: `${isSale ? "فاتورة بيع" : "فاتورة شراء"} – ${selectedParty!.name}`,
      type: isSale ? "sales" : "purchase", cur, rate: Number(rate), lines: journalLines,
      auto: true,
      document: {
        kind, partyId, partyName: selectedParty!.name, paidAmount: calculated.paidAmount,
        dueAmount: calculated.due, settlementAccount: calculated.paidAmount > 0 ? settlementAccount : undefined,
        warehouseId, lines: documentLines,
      },
    }, "post");
    if (!result.ok || !result.entry) {
      setErrors(result.errors.length ? result.errors : ["تعذر إنشاء الفاتورة."]);
      return;
    }
    setSavedNo(result.entry.no);
    setErrors([]);
    toast("success", "تم ترحيل الفاتورة", `${result.entry.no} · ${selectedParty!.name}`);
    setPartyId("");
    setPaid("0");
    setSettlementAccount("");
    setLines([initialLine()]);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav className="mb-1 text-xs text-muted"><Link href="/parties" className="hover:text-blue-mid">العملاء والموردون</Link> / <span className="font-bold text-navy-800">{isSale ? "المبيعات" : "المشتريات"}</span></nav>
          <h1 className="text-2xl font-extrabold text-navy-900">{isSale ? "فواتير المبيعات" : "فواتير المشتريات"}</h1>
          <p className="mt-1 text-sm text-muted">فواتير فعلية محفوظة محلياً ومرتبطة بقيد مزدوج مرحّل وكشف حساب الطرف.</p>
        </div>
        <button onClick={() => window.print()} className="no-print inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm font-bold text-navy-800"><Printer size={16}/> طباعة السجل</button>
      </header>

      {storageError && <div className="rounded-lg border border-bad/30 bg-bad-soft p-3 text-sm text-bad">{storageError}</div>}
      {!storageReady && <div className="rounded-lg border border-line bg-white p-3 text-sm text-muted">جارٍ تحميل السجل المحلي…</div>}
      {savedNo && <div className="rounded-lg border border-ok/30 bg-ok-soft p-3 text-sm font-bold text-ok">تم ترحيل الفاتورة {savedNo} بنجاح. ستجدها في سجل الفواتير وكشف حساب الطرف.</div>}

      <section className="rounded-xl border border-line bg-white p-4 md:p-5">
        <div className="mb-4 flex items-center gap-2"><FileText size={18} className="text-blue-mid"/><h2 className="font-bold text-navy-900">إنشاء فاتورة {isSale ? "بيع" : "شراء"}</h2></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-semibold text-muted">{isSale ? "العميل" : "المورد"}<select value={partyId} onChange={(e) => setPartyId(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"><option value="">اختر {isSale ? "العميل" : "المورد"}</option>{availableParties.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}</select></label>
          <label className="text-xs font-semibold text-muted">تاريخ الفاتورة<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"/></label>
          <label className="text-xs font-semibold text-muted">العملة<select value={cur} onChange={(e) => changeCurrency(e.target.value as CurCode)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink">{CUR_CODES.map((code) => <option key={code} value={code}>{CURRENCIES[code].name}</option>)}</select></label>
          <label className="text-xs font-semibold text-muted">سعر الصرف إلى {CURRENCIES[company.baseCurrency].name}<input type="number" min="0.000001" step="any" value={rate} onChange={(e) => setRate(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"/></label>\n          <label className="text-xs font-semibold text-muted">المستودع<select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"><option value="">اختر المستودع</option>{availableWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label>
        </div>

        <div className="mt-5 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[720px] text-right text-sm">
            <thead className="bg-navy-50 text-xs text-navy-800"><tr><th className="px-3 py-3">الصنف</th><th className="px-3 py-3">الكمية</th><th className="px-3 py-3">سعر الوحدة</th><th className="px-3 py-3">الإجمالي</th><th className="px-3 py-3"> </th></tr></thead>
            <tbody>{lines.map((line, index) => {
              const detail = calculated.details[index];
              return <tr key={index} className="border-t border-line">
                <td className="px-3 py-2"><select value={line.itemCode} onChange={(e) => updateLine(index, { itemCode: e.target.value })} className="h-10 w-full rounded-md border border-line bg-white px-2"><option value="">اختر الصنف</option>{availableItems.map((item) => <option key={item.code} value={item.code}>{item.name} ({item.code}) · المتاح {itemWarehouseBalance(entries, items, warehouses, item.code, warehouseId)}</option>)}</select></td>
                <td className="px-3 py-2"><input type="number" min="0.001" step="any" value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} className="h-10 w-24 rounded-md border border-line px-2"/></td>
                <td className="px-3 py-2"><input type="number" min="0.001" step="any" value={line.unitPrice} onChange={(e) => updateLine(index, { unitPrice: e.target.value })} className="h-10 w-32 rounded-md border border-line px-2"/></td>
                <td className="whitespace-nowrap px-3 py-2 font-bold">{fmtMoney(detail?.total ?? 0, cur)}</td>
                <td className="px-3 py-2"><button type="button" onClick={() => setLines((current) => current.length > 1 ? current.filter((_, i) => i !== index) : [initialLine()])} aria-label="حذف السطر" className="rounded-md p-2 text-bad hover:bg-bad-soft"><Trash2 size={16}/></button></td>
              </tr>;
            })}</tbody>
          </table>
          <div className="border-t border-line p-3"><button onClick={() => setLines((current) => [...current, initialLine()])} className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-xs font-bold"><Plus size={15}/> إضافة صنف</button></div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-navy-50 p-3"><div className="text-xs text-muted">إجمالي الفاتورة</div><div className="mt-1 text-lg font-extrabold text-navy-900">{fmtMoney(calculated.total, cur)}</div></div>
          <label className="text-xs font-semibold text-muted">المبلغ المدفوع الآن<input type="number" min="0" step="any" value={paid} onChange={(e) => setPaid(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"/></label>
          <div className="rounded-lg bg-blue-soft p-3"><div className="text-xs text-muted">المتبقي على {isSale ? "العميل" : "المورد"}</div><div className="mt-1 text-lg font-extrabold text-navy-900">{fmtMoney(calculated.due, cur)}</div></div>
        </div>
        {calculated.paidAmount > 0 && <label className="mt-3 block max-w-md text-xs font-semibold text-muted">الصندوق / البنك المستلم أو المصروف<select value={settlementAccount} onChange={(e) => setSettlementAccount(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"><option value="">اختر الحساب المالي</option>{cashAccounts.map((account) => <option key={account.code} value={account.code}>{account.name}</option>)}</select></label>}
        {errors.length > 0 && <div className="mt-4 rounded-lg border border-bad/30 bg-bad-soft p-3 text-sm text-bad"><ul className="list-disc space-y-1 pe-5">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul></div>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-xs leading-relaxed text-muted">سيُنشأ قيد متوازن تلقائياً: المبيعات تشمل تكلفة البضاعة، والمشتريات تزيد حساب المخزون، والمدفوع والمتبقي يوزعان على الصندوق/البنك والذمم.</p>
          <button onClick={saveInvoice} disabled={!storageReady || !!storageError} className="inline-flex h-11 items-center gap-2 rounded-lg bg-navy-800 px-5 text-sm font-bold text-white disabled:opacity-50"><Save size={16}/> ترحيل الفاتورة</button>
        </div>
        <p className="mt-3 rounded-md bg-navy-50 p-3 text-xs leading-relaxed text-navy-800">تُسجل حركة الكمية في المستودع المحدد، وتُحتسب أرصدة المخزون من الفواتير والمرتجعات والتسويات والتحويلات المرحّلة.</p>
      </section>

      <section className="overflow-hidden rounded-xl border border-line bg-white print-flat">
        <div className="flex items-center justify-between border-b border-line p-4"><h2 className="font-bold text-navy-900">سجل الفواتير المرحّلة</h2><span className="text-xs text-muted">{documentEntries.length} فاتورة</span></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-right text-sm">
            <thead className="bg-navy-50 text-xs text-navy-800"><tr><th className="px-3 py-3">التاريخ</th><th className="px-3 py-3">رقم القيد / الفاتورة</th><th className="px-3 py-3">الطرف</th><th className="px-3 py-3">الإجمالي</th><th className="px-3 py-3">المدفوع</th><th className="px-3 py-3">المتبقي</th><th className="px-3 py-3">التفاصيل</th></tr></thead>
            <tbody>{documentEntries.map((entry) => {
              const doc = entry.document!;
              const total = round2(doc.lines.reduce((sum, line) => sum + line.lineTotal, 0));
              return <tr key={entry.id} className="border-t border-line">
                <td className="whitespace-nowrap px-3 py-3">{fmtDate(entry.date)}</td><td className="px-3 py-3 font-mono text-xs">{entry.no}</td><td className="px-3 py-3 font-semibold">{doc.partyName}</td>
                <td className="whitespace-nowrap px-3 py-3">{fmtMoney(total, entry.cur)}</td><td className="whitespace-nowrap px-3 py-3">{fmtMoney(doc.paidAmount, entry.cur)}</td><td className="whitespace-nowrap px-3 py-3">{fmtMoney(doc.dueAmount, entry.cur)}</td>
                <td className="px-3 py-3"><details className="min-w-40"><summary className="cursor-pointer text-xs font-bold text-blue-mid">عرض الأصناف ({doc.lines.length})</summary><ul className="mt-2 space-y-1 text-xs">{doc.lines.map((line, index) => <li key={index}>{line.itemName}: {line.quantity} {line.unit} × {fmtMoney(line.unitPrice, entry.cur)} = {fmtMoney(line.lineTotal, entry.cur)}</li>)}</ul></details></td>
              </tr>;
            })}{documentEntries.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد فواتير مرحّلة حتى الآن.</td></tr>}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
