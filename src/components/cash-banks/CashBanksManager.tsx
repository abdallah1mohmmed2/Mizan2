"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, FileText, Landmark } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import { accountBalance, accountOriginalBalance, TYPE_LABEL } from "@/lib/accounting";
import { buildGeneralLedger } from "@/lib/reports";
import { CURRENCIES, fmtDate, fmtMoney, fmtNum, localISODate, round2 } from "@/lib/format";

export function CashBanksManager() {
  const { accounts, entries, company, rates, money, submitEntry, openModal, toast } = useApp();
  const cashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")),
    [accounts],
  );
  const [fromCode, setFromCode] = useState("");
  const [toCode, setToCode] = useState("");
  const [date, setDate] = useState(localISODate);
  const [amount, setAmount] = useState("");
  const [fee, setFee] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>("");

  const activeStatementCode = selectedCode || cashAccounts[0]?.code || "";
  const activeAcc = cashAccounts.find((a) => a.code === activeStatementCode);
  const statement = useMemo(
    () => buildGeneralLedger(entries, activeAcc),
    [entries, activeAcc],
  );

  const fromAcc = cashAccounts.find((a) => a.code === fromCode);
  const toAcc = cashAccounts.find((a) => a.code === toCode);
  const totalBase = cashAccounts.reduce((s, a) => s + accountBalance(entries, a.code), 0);
  const baseDec = CURRENCIES[company.baseCurrency].dec;

  const submitTransfer = () => {
    const errs: string[] = [];
    const amt = round2(Number(amount));
    const feeAmt = fee.trim() ? round2(Number(fee)) : 0;
    if (!fromAcc || !toAcc) errs.push("اختر حساب المصدر وحساب الوجهة.");
    else if (fromAcc.code === toAcc.code) errs.push("لا يمكن التحويل إلى نفس الحساب.");
    else if ((fromAcc.cur ?? company.baseCurrency) !== (toAcc.cur ?? company.baseCurrency)) {
      errs.push("التحويل المباشر متاح حالياً بين حسابين بنفس العملة فقط. للتحويل بين عملتين مختلفتين سجّل قيداً يدوياً بفروق العملة.");
    }
    if (!Number.isFinite(amt) || amt <= 0) errs.push("مبلغ التحويل يجب أن يكون أكبر من صفر.");
    if (!Number.isFinite(feeAmt) || feeAmt < 0) errs.push("رسوم التحويل يجب أن تكون صفراً أو موجبة.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errs.push("تاريخ التحويل غير صالح.");

    if (fromAcc && Number.isFinite(amt) && Number.isFinite(feeAmt)) {
      const avail = accountOriginalBalance(entries, fromAcc.code, company.baseCurrency);
      const cur = fromAcc.cur ?? company.baseCurrency;
      if (amt + feeAmt > avail + 0.005) {
        errs.push(`الرصيد المتاح في «${fromAcc.name}» (${fmtMoney(avail, cur)}) غير كافٍ لتغطية المبلغ والرسوم.`);
      }
    }
    if (errs.length) { setErrors(errs); return; }

    const cur = fromAcc!.cur ?? company.baseCurrency;
    const rate = cur === company.baseCurrency ? 1 : rates[cur];
    const totalCredit = round2(amt + feeAmt);
    const lines = [
      { acc: toAcc!.code, dr: amt, cr: 0 },
      ...(feeAmt > 0 ? [{ acc: "5208", dr: feeAmt, cr: 0 }] : []),
      { acc: fromAcc!.code, dr: 0, cr: totalCredit },
    ];
    const res = submitEntry({
      date,
      desc: note.trim() || `تحويل من ${fromAcc!.name} إلى ${toAcc!.name}`,
      type: "transfer",
      cur,
      rate,
      auto: false,
      lines,
    }, "post");
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]);
    setAmount("");
    setFee("");
    setNote("");
    toast("success", "تم تنفيذ التحويل وترحيل القيد", `رقم القيد ${res.entry?.no}`);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">الصناديق والبنوك</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الصناديق والبنوك</h1>
          <p className="text-xs text-muted">الأرصدة الحية بالعملة الأصلية والأساسية، التحويلات الداخلية، وكشوفات الحساب.</p>
        </div>
        <div className="rounded-lg border border-line bg-white px-4 py-2 text-end">
          <div className="text-[11px] text-muted">إجمالي النقدية والبنوك</div>
          <div className="num text-lg font-extrabold text-navy-900">{money(totalBase)}</div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cashAccounts.map((acc) => {
          const cur = acc.cur ?? company.baseCurrency;
          const orig = accountOriginalBalance(entries, acc.code, company.baseCurrency);
          const base = accountBalance(entries, acc.code);
          const active = acc.code === activeStatementCode;
          return (
            <button key={acc.code} onClick={() => setSelectedCode(acc.code)}
              className={`rounded-xl border p-4 text-start transition ${active ? "border-navy-800 bg-navy-50/60 shadow-sm" : "border-line bg-white hover:border-navy-200"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-mid"><Landmark size={15} /> {acc.role === "bank" ? "حساب بنكي" : "صندوق"}</span>
                <Badge tone="navy">{cur}</Badge>
              </div>
              <div className="mt-2 font-extrabold text-navy-900">{acc.name}</div>
              <div className="num mt-1 text-xs text-muted">كود الحساب: {acc.code}</div>
              <div className="num mt-3 text-lg font-extrabold text-navy-900">{fmtMoney(orig, cur)}</div>
              {cur !== company.baseCurrency && <div className="num mt-0.5 text-xs text-muted">المكافئ: {money(base)}</div>}
            </button>
          );
        })}
      </div>

      <Panel title="تحويل بين الصناديق والبنوك" icon={<ArrowLeftRight size={17} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="من حساب">
            <select value={fromCode} onChange={(e) => setFromCode(e.target.value)} className={inputCls}>
              <option value="">اختر المصدر…</option>
              {cashAccounts.map((a) => <option key={a.code} value={a.code}>{a.name} ({a.cur ?? company.baseCurrency})</option>)}
            </select>
          </Field>
          <Field label="إلى حساب">
            <select value={toCode} onChange={(e) => setToCode(e.target.value)} className={inputCls}>
              <option value="">اختر الوجهة…</option>
              {cashAccounts.map((a) => <option key={a.code} value={a.code}>{a.name} ({a.cur ?? company.baseCurrency})</option>)}
            </select>
          </Field>
          <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
          <Field label="المبلغ"><input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
          <Field label="رسوم التحويل (اختياري)"><input type="number" min="0" step="any" value={fee} onChange={(e) => setFee(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="البيان / المرجع" className="min-w-[260px] flex-1">
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="مثال: تغذية صندوق الفرع أو إيداع بنكي" />
          </Field>
          <Btn variant="primary" onClick={submitTransfer} disabled={!fromCode || !toCode || !amount}>تنفيذ التحويل وترحيل القيد</Btn>
        </div>
      </Panel>

      <Panel title={activeAcc ? `كشف حركة: ${activeAcc.name} (${activeAcc.code})` : "كشف الحركة"} icon={<FileText size={16} className="text-blue-mid" />}
        actions={activeAcc && <span className="num text-xs font-bold text-navy-900">الرصيد: {money(statement.closingBalance)}</span>}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[700px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr><th className="px-3 py-2 text-start">التاريخ</th><th className="px-3 py-2 text-start">القيد</th><th className="px-3 py-2 text-start">النوع</th><th className="px-3 py-2 text-start">البيان</th><th className="px-3 py-2 text-end">مدين</th><th className="px-3 py-2 text-end">دائن</th><th className="px-3 py-2 text-end">الرصيد ({CURRENCIES[company.baseCurrency].symbol})</th></tr>
            </thead>
            <tbody>
              {statement.rows.map((r, i) => (
                <tr key={`${r.entryId}-${i}`} onClick={() => openModal({ kind: "entry", id: r.entryId })} className="cursor-pointer border-t border-line hover:bg-blue-soft/40">
                  <td className="num px-3 py-2 text-xs">{fmtDate(r.date)}</td>
                  <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{r.no}</td>
                  <td className="px-3 py-2"><Badge tone="navy">{TYPE_LABEL[r.type]}</Badge></td>
                  <td className="px-3 py-2">{r.desc}</td>
                  <td className="num px-3 py-2 text-end">{r.baseDr ? fmtNum(r.baseDr, baseDec) : "—"}</td>
                  <td className="num px-3 py-2 text-end">{r.baseCr ? fmtNum(r.baseCr, baseDec) : "—"}</td>
                  <td className="num px-3 py-2 text-end font-bold">{fmtNum(r.runningBalance, baseDec)}</td>
                </tr>
              ))}
              {statement.rows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد حركات مسجلة على هذا الحساب.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
