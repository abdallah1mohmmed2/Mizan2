"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { useApp } from "../AppProvider";
import { Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import type { SourceDocumentLine } from "@/lib/demo-data";
import { itemWarehouseBalance } from "@/lib/inventory";
import { partyBalances } from "@/lib/accounting";
import { CURRENCIES, fmtNum, localISODate, round2 } from "@/lib/format";

interface L { item: string; qty: string; price: string }

export function InvoiceModal({ kind }: { kind: "sale" | "purchase" }) {
  const { entries, submitEntry, closeModal, toast, money, items, warehouses, parties, accounts, company } = useApp();
  const sale = kind === "sale";
  const [date, setDate] = useState(localISODate);
  const [pay, setPay] = useState<"cash" | "credit">("credit");
  const [party, setParty] = useState("");
  const [cash, setCash] = useState(() => accounts.find((account) => account.leaf && (account.role === "cash" || account.role === "bank") && (!account.cur || (account.cur ?? company.baseCurrency) === company.baseCurrency))?.code ?? "");
  const [warehouseId, setWarehouseId] = useState(warehouses.find((w) => w.active)?.id ?? "");
  const [lines, setLines] = useState<L[]>([{ item: "", qty: "1", price: "" }]);
  const [override, setOverride] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const availableParties = parties.filter((p) => p.kind === (sale ? "customer" : "supplier") && p.active !== false);
  const availableItems = items.filter((item) => item.active !== false);
  const availableWarehouses = warehouses.filter((warehouse) => warehouse.active);
  const cashAccounts = accounts.filter((account) => account.leaf && (account.role === "cash" || account.role === "bank") && (!account.cur || account.cur === "YER"));
  const bal = useMemo(() => partyBalances(entries, sale ? "customer" : "supplier"), [entries, sale]);
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  const p = availableParties.find((x) => x.id === party);
  const newBal = (bal.get(party) ?? 0) + total;
  const overLimit = sale && pay === "credit" && !!p?.limit && newBal > p.limit;

  const upd = (i: number, v: Partial<L>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...v } : l)));
  const pickItem = (i: number, code: string) => {
    const it = availableItems.find((x) => x.code === code);
    upd(i, { item: code, price: it ? String(sale ? it.price : it.cost) : "" });
  };

  const submit = () => {
    const errs: string[] = [];
    const valid = lines.filter((l) => l.item);
    if (!valid.length) errs.push("أضف صنفاً واحداً على الأقل.");
    const requestedByItem = new Map<string, number>();
    valid.forEach((l, i) => {
      const it = availableItems.find((x) => x.code === l.item);
      if (!it) { errs.push(`السطر ${i + 1}: الصنف المحدد غير موجود أو غير نشط.`); return; }
      if (!(Number(l.qty) > 0) || !Number.isFinite(Number(l.qty))) errs.push(`السطر ${i + 1}: الكمية يجب أن تكون أكبر من صفر.`);
      if (!(Number(l.price) > 0) || !Number.isFinite(Number(l.price))) errs.push(`السطر ${i + 1}: السعر يجب أن يكون أكبر من صفر.`);
      if (Number.isFinite(Number(l.qty)) && Number(l.qty) > 0) requestedByItem.set(it.code, (requestedByItem.get(it.code) ?? 0) + Number(l.qty));
    });
    if (sale) for (const [code, quantity] of requestedByItem) {
      const item = availableItems.find((candidate) => candidate.code === code);
      if (item && quantity > itemWarehouseBalance(entries, items, warehouses, code, warehouseId)) {
        errs.push(`إجمالي الكمية المطلوبة من «${item.name}» يتجاوز الرصيد المتاح في المستودع المحدد.`);
      }
    }
    if (pay === "credit" && !p) errs.push(`يرجى اختيار ${sale ? "عميلاً" : "مورداً"} نشطاً للفاتورة الآجلة.`);
    if (!availableWarehouses.some((w) => w.id === warehouseId)) errs.push("اختر مستودعاً نشطاً.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z")) ||
      new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date) errs.push("تاريخ الفاتورة غير صالح.");
    if (pay === "cash" && !cashAccounts.some((a) => a.code === cash)) errs.push("اختر صندوقاً أو بنكاً نشطاً.");
    if (overLimit && !override) errs.push("هذه الفاتورة تتجاوز حد الائتمان للعميل. أكّد التجاوز بصلاحية المدير للمتابعة.");
    if (errs.length) { setErrors(errs); return; }

    const partyId = pay === "credit" ? party : undefined;
    const name = p?.name ?? (sale ? "عميل نقدي" : "مورد نقدي");
    const documentLines: SourceDocumentLine[] = valid.map((line) => {
      const item = availableItems.find((candidate) => candidate.code === line.item)!;
      const quantity = Number(line.qty);
      const unitPrice = Number(line.price);
      return {
        itemCode: item.code, itemName: item.name, unit: item.unit, quantity, unitPrice,
        lineTotal: round2(quantity * unitPrice),
        ...(sale ? { costTotal: round2(quantity * item.cost) } : {}),
      };
    });
    const t = round2(documentLines.reduce((sum, line) => sum + line.lineTotal, 0));
    const c = round2(documentLines.reduce((sum, line) => sum + (line.costTotal ?? 0), 0));
    const lns = sale
      ? [
          pay === "cash" ? { acc: cash, dr: t, cr: 0 } : { acc: "1121", dr: t, cr: 0, party: partyId },
          { acc: "4101", dr: 0, cr: t },
          { acc: "5101", dr: c, cr: 0 }, { acc: "1131", dr: 0, cr: c },
        ]
      : [
          { acc: "1131", dr: t, cr: 0 },
          pay === "cash" ? { acc: cash, dr: 0, cr: t } : { acc: "2101", dr: 0, cr: t, party: partyId },
        ];
    const r = submitEntry({
      date, desc: `${sale ? "فاتورة بيع" : "فاتورة شراء"} ${pay === "cash" ? "نقدي" : "آجل"} – ${name}`,
      type: sale ? "sales" : "purchase", cur: company.baseCurrency, rate: 1, lines: lns, auto: true,
      document: {
        kind: sale ? "sale" : "purchase", partyId: partyId ?? "", partyName: name,
        paidAmount: pay === "cash" ? t : 0, dueAmount: pay === "credit" ? t : 0,
        settlementAccount: pay === "cash" ? cash : undefined, warehouseId, lines: documentLines,
      },
    }, "post");
    if (!r.ok) { setErrors(r.errors); return; }
    toast("success", `تم إصدار ${sale ? "فاتورة البيع" : "فاتورة الشراء"} وترحيلها`, `رقم الفاتورة ${r.entry!.no} – القيد المحاسبي مُولَّد تلقائياً ومتوازن.`);
    closeModal();
  };

  return (
    <Modal title={sale ? "فاتورة بيع جديدة" : "فاتورة شراء جديدة"} size="lg" onClose={closeModal}
      subtitle={sale ? "تُولِّد قيد الإيراد وقيد تكلفة البضاعة المباعة تلقائياً" : "تُولِّد قيد المخزون والذمم الدائنة تلقائياً"}
      footer={<>
        <div className="text-sm font-bold text-navy-900">الإجمالي: <span className="num text-lg">{fmtNum(total)}</span> {CURRENCIES[company.baseCurrency].symbol}</div>
        <div className="flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={submit}>إصدار وترحيل</Btn></div>
      </>}>
      <ErrorList errors={errors} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
        <Field label="طريقة الدفع">
          <select value={pay} onChange={(e) => setPay(e.target.value as "cash" | "credit")} className={inputCls}>
            <option value="credit">آجل (على الحساب)</option><option value="cash">نقدي</option>
          </select>
        </Field>
        {pay === "credit" ? (
          <Field label={sale ? "العميل" : "المورد"} className="col-span-2">
            <select value={party} onChange={(e) => setParty(e.target.value)} className={inputCls}>
              <option value="">اختر…</option>
              {availableParties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        ) : (
          <Field label={sale ? "الإيداع في" : "الدفع من"} className="col-span-2">
            <select value={cash} onChange={(e) => setCash(e.target.value)} className={inputCls}>
              {cashAccounts.map((account) => <option key={account.code} value={account.code}>{account.name}</option>)}
            </select>
          </Field>
        )}
      </div>

      <Field label="المستودع" className="mb-3 max-w-sm"><select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}><option value="">اختر مستودعاً نشطاً</option>{availableWarehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>

      <div className="rounded-lg border border-line">
        <div className="hidden grid-cols-[2fr_.7fr_1fr_1fr_40px] gap-2 rounded-t-lg bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900 md:grid">
          <span>الصنف</span><span>الكمية</span><span>{sale ? "سعر البيع" : "سعر الشراء"}</span><span>الإجمالي</span><span />
        </div>
        <div className="divide-y divide-line">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-3 items-center gap-2 p-3 md:grid-cols-[2fr_.7fr_1fr_1fr_40px]">
              <select value={l.item} onChange={(e) => pickItem(i, e.target.value)} aria-label="الصنف" className={`${inputCls} col-span-3 md:col-span-1`}>
                <option value="">اختر الصنف…</option>
                {availableItems.map((it) => <option key={it.code} value={it.code}>{it.name} {sale ? `(متوفر ${itemWarehouseBalance(entries, items, warehouses, it.code, warehouseId)})` : ""}</option>)}
              </select>
              <input type="number" min={0} aria-label="الكمية" value={l.qty} onChange={(e) => upd(i, { qty: e.target.value })} className={`${inputCls} num`} />
              <input type="number" min={0} aria-label="السعر" value={l.price} onChange={(e) => upd(i, { price: e.target.value })} className={`${inputCls} num`} />
              <div className="num text-sm font-bold text-navy-900">{fmtNum((Number(l.qty) || 0) * (Number(l.price) || 0))}</div>
              <button onClick={() => lines.length > 1 && setLines((ls) => ls.filter((_, k) => k !== i))} aria-label="حذف" disabled={lines.length <= 1}
                className="grid h-9 place-items-center rounded-md text-bad hover:bg-bad-soft disabled:opacity-30"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <div className="border-t border-line bg-slate-50 px-3 py-2 md:rounded-b-lg">
          <Btn size="sm" onClick={() => setLines((ls) => [...ls, { item: "", qty: "1", price: "" }])}><Plus size={14} /> إضافة صنف</Btn>
        </div>
      </div>

      {sale && pay === "credit" && party && (
        <div className={`mt-3 rounded-md p-2.5 text-xs font-semibold ${overLimit ? "bg-bad-soft text-bad" : "bg-blue-soft text-blue-mid"}`}>
          <div className="flex items-start gap-1.5">
            {overLimit && <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
            <span>الرصيد الحالي {money(bal.get(party) ?? 0)} • بعد الفاتورة {money(newBal)} • حد الائتمان {money(p?.limit ?? 0)}</span>
          </div>
          {overLimit && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-ink">
              <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />
              أؤكد تجاوز حد الائتمان بصلاحية المدير
            </label>
          )}
        </div>
      )}
    </Modal>
  );
}
