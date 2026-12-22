"use client";

import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useApp } from "../AppProvider";
import { Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import { ACCOUNTS, DEMO_TODAY, PARTIES } from "@/lib/demo-data";
import { accMap, accountOriginalBalance, partyBalances } from "@/lib/accounting";
import { CURRENCIES, fmtMoney, fmtNum, type CurCode } from "@/lib/format";

const CASH_ACCOUNTS = ACCOUNTS.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank"));

export function VoucherModal({ kind }: { kind: "receipt" | "payment" }) {
  const { entries, submitEntry, closeModal, toast, rates, money } = useApp();
  const isReceipt = kind === "receipt";
  const [date, setDate] = useState(DEMO_TODAY);
  const [party, setParty] = useState("");
  const [cash, setCash] = useState("1111");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [rateStr, setRateStr] = useState("1");
  const [errors, setErrors] = useState<string[]>([]);

  const cashAcc = accMap.get(cash)!;
  const cur: CurCode = cashAcc.cur ?? "YER";
  const rate = cur === "YER" ? 1 : Number(rateStr) || rates[cur];
  const amt = Number(amount) || 0;
  const parties = PARTIES.filter((p) => p.kind === (isReceipt ? "customer" : "supplier"));
  const bal = useMemo(() => partyBalances(entries, isReceipt ? "customer" : "supplier"), [entries, isReceipt]);
  const pBal = party ? bal.get(party) ?? 0 : 0;
  const cashBal = accountOriginalBalance(entries, cash);
  const warn = party && amt * rate > pBal + 0.5 ? `المبلغ أكبر من رصيد ${isReceipt ? "العميل" : "المورد"} الحالي، وسيتحول الفائض إلى رصيد ${isReceipt ? "دائن للعميل" : "مدين على المورد"}.` : "";

  const submit = () => {
    const errs: string[] = [];
    if (!party) errs.push(`يرجى اختيار ${isReceipt ? "العميل" : "المورد"}.`);
    if (!(amt > 0)) errs.push("يرجى إدخال مبلغ أكبر من صفر.");
    if (!isReceipt && amt > cashBal) errs.push(`رصيد «${cashAcc.name}» (${fmtMoney(cashBal, cur)}) غير كافٍ لإتمام سند الصرف.`);
    if (errs.length) { setErrors(errs); return; }
    const pName = PARTIES.find((p) => p.id === party)!.name;
    const r = submitEntry({
      date, desc: note.trim() || `${isReceipt ? "سند قبض من" : "سند صرف إلى"} ${pName}`, type: kind, cur, rate, auto: false,
      lines: isReceipt
        ? [{ acc: cash, dr: amt, cr: 0 }, { acc: "1121", dr: 0, cr: amt, party }]
        : [{ acc: "2101", dr: amt, cr: 0, party }, { acc: cash, dr: 0, cr: amt }],
    }, "post");
    if (!r.ok) { setErrors(r.errors); return; }
    toast("success", `تم حفظ ${isReceipt ? "سند القبض" : "سند الصرف"} وترحيله`, `رقم السند ${r.entry!.no} وتم توليد القيد المحاسبي تلقائياً.`);
    closeModal();
  };

  return (
    <Modal title={isReceipt ? "سند قبض جديد" : "سند صرف جديد"} size="md" onClose={closeModal}
      subtitle={isReceipt ? "استلام مبلغ من عميل – مدين: الصندوق/البنك، دائن: العملاء" : "دفع مبلغ لمورد – مدين: الموردون، دائن: الصندوق/البنك"}
      footer={<><span className="text-xs text-muted">يُرحَّل السند ويولّد قيداً متوازناً تلقائياً</span><div className="flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant={isReceipt ? "success" : "primary"} onClick={submit}>حفظ وترحيل</Btn></div></>}>
      <ErrorList errors={errors} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
        <Field label={isReceipt ? "الصندوق / البنك المستلِم" : "الصندوق / البنك الدافع"}>
          <select value={cash} onChange={(e) => { setCash(e.target.value); const c = accMap.get(e.target.value)?.cur ?? "YER"; setRateStr(String(rates[c])); }} className={inputCls}>
            {CASH_ACCOUNTS.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
          </select>
        </Field>
        <Field label={isReceipt ? "العميل" : "المورد"} className="col-span-2">
          <select value={party} onChange={(e) => setParty(e.target.value)} className={inputCls}>
            <option value="">اختر…</option>
            {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {party && <span className="mt-1 block text-xs text-muted">الرصيد الحالي: <b className="text-navy-900">{money(pBal)}</b></span>}
        </Field>
        <Field label={`المبلغ (${CURRENCIES[cur].name})`}>
          <input type="number" min={0} step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={`${inputCls} num text-base font-bold`} autoFocus />
        </Field>
        <Field label="سعر الصرف المحفوظ" hint={cur === "YER" ? "العملة الأساسية" : `المكافئ: ${fmtNum(amt * rate)} ر.ي`}>
          <input type="number" min={0} step="any" value={cur === "YER" ? 1 : rateStr} disabled={cur === "YER"} onChange={(e) => setRateStr(e.target.value)} className={`${inputCls} num disabled:bg-slate-100`} />
        </Field>
        <Field label="البيان / ملاحظات" className="col-span-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري – يُولَّد بيان تلقائي إن تُرك فارغاً" className={inputCls} />
        </Field>
      </div>
      <p className="mt-3 text-xs text-muted">رصيد {cashAcc.name}: <b className="text-navy-900">{fmtMoney(cashBal, cur)}</b></p>
      {warn && <p className="mt-3 flex items-start gap-1.5 rounded-md bg-warn-soft p-2.5 text-xs font-semibold text-warn"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{warn}</p>}
    </Modal>
  );
}
