"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { useApp } from "../AppProvider";
import { Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import { DEMO_TODAY, ITEMS, PARTIES } from "@/lib/demo-data";
import { partyBalances } from "@/lib/accounting";
import { fmtNum } from "@/lib/format";

interface L { item: string; qty: string; price: string }
const CASH = [["1101", "الصندوق الرئيسي"], ["1102", "صندوق فرع عدن"], ["1111", "بنك الكريمي"]] as const;

export function InvoiceModal({ kind }: { kind: "sale" | "purchase" }) {
  const { entries, submitEntry, closeModal, toast, money } = useApp();
  const sale = kind === "sale";
  const [date, setDate] = useState(DEMO_TODAY);
  const [pay, setPay] = useState<"cash" | "credit">("credit");
  const [party, setParty] = useState("");
  const [cash, setCash] = useState("1101");
  const [lines, setLines] = useState<L[]>([{ item: "", qty: "1", price: "" }]);
  const [override, setOverride] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const parties = PARTIES.filter((p) => p.kind === (sale ? "customer" : "supplier"));
  const bal = useMemo(() => partyBalances(entries, sale ? "customer" : "supplier"), [entries, sale]);
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  const cogs = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (ITEMS.find((i) => i.code === l.item)?.cost ?? 0), 0);
  const p = PARTIES.find((x) => x.id === party);
  const newBal = (bal.get(party) ?? 0) + total;
  const overLimit = sale && pay === "credit" && !!p?.limit && newBal > p.limit;

  const upd = (i: number, v: Partial<L>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...v } : l)));
  const pickItem = (i: number, code: string) => {
    const it = ITEMS.find((x) => x.code === code);
    upd(i, { item: code, price: it ? String(sale ? it.price : it.cost) : "" });
  };

  const submit = () => {
    const errs: string[] = [];
    const valid = lines.filter((l) => l.item);
    if (!valid.length) errs.push("أضف صنفاً واحداً على الأقل.");
    valid.forEach((l, i) => {
      const it = ITEMS.find((x) => x.code === l.item)!;
      if (!(Number(l.qty) > 0)) errs.push(`السطر ${i + 1}: الكمية يجب أن تكون أكبر من صفر.`);
      if (!(Number(l.price) > 0)) errs.push(`السطر ${i + 1}: السعر يجب أن يكون أكبر من صفر.`);
      if (sale && Number(l.qty) > it.stock) errs.push(`السطر ${i + 1}: الكمية المطلوبة من «${it.name}» أكبر من المتوفر في المخزون (${it.stock}).`);
    });
    if (pay === "credit" && !party) errs.push(`يرجى اختيار ${sale ? "العميل" : "المورد"} للفاتورة الآجلة.`);
    if (overLimit && !override) errs.push("هذه الفاتورة تتجاوز حد الائتمان للعميل. أكّد التجاوز بصلاحية المدير للمتابعة.");
    if (errs.length) { setErrors(errs); return; }

    const t = Math.round(total);
    const c = Math.round(cogs);
    const partyId = pay === "credit" ? party : undefined;
    const name = p?.name ?? (sale ? "عميل نقدي" : "مورد نقدي");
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
      type: sale ? "sales" : "purchase", cur: "YER", rate: 1, lines: lns, auto: true,
    }, "post");
    if (!r.ok) { setErrors(r.errors); return; }
    toast("success", `تم إصدار ${sale ? "فاتورة البيع" : "فاتورة الشراء"} وترحيلها`, `رقم الفاتورة ${r.entry!.no} – القيد المحاسبي مُولَّد تلقائياً ومتوازن.`);
    closeModal();
  };

  return (
    <Modal title={sale ? "فاتورة بيع جديدة" : "فاتورة شراء جديدة"} size="lg" onClose={closeModal}
      subtitle={sale ? "تُولِّد قيد الإيراد وقيد تكلفة البضاعة المباعة تلقائياً" : "تُولِّد قيد المخزون والذمم الدائنة تلقائياً"}
      footer={<>
        <div className="text-sm font-bold text-navy-900">الإجمالي: <span className="num text-lg">{fmtNum(total)}</span> ر.ي</div>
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
              {parties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        ) : (
          <Field label={sale ? "الإيداع في" : "الدفع من"} className="col-span-2">
            <select value={cash} onChange={(e) => setCash(e.target.value)} className={inputCls}>
              {CASH.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          </Field>
        )}
      </div>

      <div className="rounded-lg border border-line">
        <div className="hidden grid-cols-[2fr_.7fr_1fr_1fr_40px] gap-2 rounded-t-lg bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900 md:grid">
          <span>الصنف</span><span>الكمية</span><span>{sale ? "سعر البيع" : "سعر الشراء"}</span><span>الإجمالي</span><span />
        </div>
        <div className="divide-y divide-line">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-3 items-center gap-2 p-3 md:grid-cols-[2fr_.7fr_1fr_1fr_40px]">
              <select value={l.item} onChange={(e) => pickItem(i, e.target.value)} aria-label="الصنف" className={`${inputCls} col-span-3 md:col-span-1`}>
                <option value="">اختر الصنف…</option>
                {ITEMS.map((it) => <option key={it.code} value={it.code}>{it.name} {sale ? `(متوفر ${it.stock})` : ""}</option>)}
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
