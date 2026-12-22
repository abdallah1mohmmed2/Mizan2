"use client";

import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useApp } from "../AppProvider";
import { Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import { accountOriginalBalance, partyBalances } from "@/lib/accounting";
import { CURRENCIES, fmtMoney, fmtNum, type CurCode } from "@/lib/format";

const localISODate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export function VoucherModal({ kind }: { kind: "receipt" | "payment" }) {
  const { entries, accounts, parties: allParties, submitEntry, closeModal, toast, rates, money, storageReady, storageError, company } = useApp();
  const isReceipt = kind === "receipt";
  const [date, setDate] = useState(localISODate);
  const [party, setParty] = useState("");
  const [cash, setCash] = useState(() => accounts.find((a) => a.leaf && (a.role === "cash" || a.role === "bank"))?.code ?? "");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [rateStr, setRateStr] = useState(() => { const account = accounts.find((a) => a.leaf && (a.role === "cash" || a.role === "bank")); return String(account?.cur ? rates[account.cur] : 1); });
  const [errors, setErrors] = useState<string[]>([]);

  const cashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")),
    [accounts],
  );
  const cashAcc = cashAccounts.find((a) => a.code === cash);
  const cur: CurCode = cashAcc?.cur ?? company.baseCurrency;
  const rate = cur === company.baseCurrency ? 1 : Number(rateStr);
  const amt = amount.trim() === "" ? 0 : Number(amount);
  const parties = allParties.filter((p) => p.kind === (isReceipt ? "customer" : "supplier") && p.active !== false);
  const selectedParty = parties.find((p) => p.id === party);
  const bal = useMemo(() => partyBalances(entries, isReceipt ? "customer" : "supplier"), [entries, isReceipt]);
  const pBal = party ? bal.get(party) ?? 0 : 0;
  const cashBal = cashAcc ? accountOriginalBalance(entries, cashAcc.code) : 0;
  const warn = selectedParty && amt > 0 && Number.isFinite(rate) && amt * rate > pBal + 0.5
    ? `المبلغ أكبر من رصيد ${isReceipt ? "العميل" : "المورد"} الحالي، وسيتحول الفائض إلى رصيد ${isReceipt ? "دائن للعميل" : "مدين على المورد"}.`
    : "";

  const submit = () => {
    const errs: string[] = [];
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(`${date}T00:00:00Z`)) &&
      new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
    if (!validDate) errs.push("تاريخ السند غير صالح.");
    if (!cashAcc) errs.push("لا يوجد صندوق أو بنك صالح؛ أضف حساباً مالياً فرعياً أولاً.");
    if (!selectedParty) errs.push(`يرجى اختيار ${isReceipt ? "عميل" : "مورد"} نشط ومسجل فعلياً.`);
    if (!Number.isFinite(amt) || !(amt > 0)) errs.push("يرجى إدخال مبلغ أكبر من صفر.");
    if (!Number.isFinite(rate) || rate <= 0) errs.push("سعر الصرف يجب أن يكون رقماً موجباً وصالحاً.");
    if (!isReceipt && cashAcc && Number.isFinite(amt) && amt > cashBal + 0.000001)
      errs.push(`رصيد «${cashAcc.name}» (${fmtMoney(cashBal, cur)}) غير كافٍ لإتمام سند الصرف.`);
    if (errs.length) { setErrors(errs); return; }

    const pName = selectedParty!.name;
    const r = submitEntry({
      date,
      desc: note.trim() || `${isReceipt ? "سند قبض من" : "سند صرف إلى"} ${pName}`,
      type: kind,
      cur,
      rate,
      auto: false,
      lines: isReceipt
        ? [{ acc: cashAcc!.code, dr: amt, cr: 0 }, { acc: "1121", dr: 0, cr: amt, party }]
        : [{ acc: "2101", dr: amt, cr: 0, party }, { acc: cashAcc!.code, dr: 0, cr: amt }],
    }, "post");
    if (!r.ok) { setErrors(r.errors); return; }
    toast("success", `تم حفظ ${isReceipt ? "سند القبض" : "سند الصرف"} وترحيله`, `رقم السند ${r.entry!.no} وتم توليد القيد المحاسبي تلقائياً.`);
    closeModal();
  };

  return (
    <Modal title={isReceipt ? "سند قبض جديد" : "سند صرف جديد"} size="md" onClose={closeModal}
      subtitle={isReceipt ? "استلام مبلغ من عميل – مدين: الصندوق/البنك، دائن: العملاء" : "دفع مبلغ لمورد – مدين: الموردون، دائن: الصندوق/البنك"}
      footer={<><span className="text-xs text-muted">يُرحَّل السند ويولّد قيداً متوازناً تلقائياً</span><div className="flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant={isReceipt ? "success" : "primary"} onClick={submit} disabled={!storageReady || !!storageError}>حفظ وترحيل</Btn></div></>}>
      <ErrorList errors={errors} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
        <Field label={isReceipt ? "الصندوق / البنك المستلِم" : "الصندوق / البنك الدافع"}>
          <select value={cash} onChange={(e) => { setCash(e.target.value); const selected = cashAccounts.find((a) => a.code === e.target.value); setRateStr(String(selected?.cur ? rates[selected.cur] : 1)); }} className={inputCls}>
            {cashAccounts.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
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
        <Field label="سعر الصرف المحفوظ" hint={cur === company.baseCurrency ? "العملة الأساسية الحالية" : `المكافئ: ${Number.isFinite(amt * rate) ? fmtNum(amt * rate) : "—"} ${CURRENCIES[company.baseCurrency].symbol}`}>
          <input type="number" min={0} step="any" value={cur === company.baseCurrency ? 1 : rateStr} disabled={cur === company.baseCurrency} onChange={(e) => setRateStr(e.target.value)} className={`${inputCls} num disabled:bg-slate-100`} />
        </Field>
        <Field label="البيان / ملاحظات" className="col-span-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري – يُولَّد بيان تلقائي إن تُرك فارغاً" className={inputCls} />
        </Field>
      </div>
      {cashAcc && <p className="mt-3 text-xs text-muted">رصيد {cashAcc.name}: <b className="text-navy-900">{fmtMoney(cashBal, cur)}</b></p>}
      {warn && <p className="mt-3 flex items-start gap-1.5 rounded-md bg-warn-soft p-2.5 text-xs font-semibold text-warn"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{warn}</p>}
      {!parties.length && <p className="mt-3 rounded-md bg-warn-soft p-2.5 text-xs text-warn">لا توجد {isReceipt ? "عملاء" : "موردون"} مسجلون ونشطون. أضف الطرف أولاً من شاشة العملاء والموردين.</p>}
      {!cashAccounts.length && <p className="mt-3 rounded-md bg-warn-soft p-2.5 text-xs text-warn">لا توجد حسابات صناديق أو بنوك فرعية في دليل الحسابات.</p>}
    </Modal>
  );
}
