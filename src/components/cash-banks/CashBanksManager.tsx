"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Download, FileText, Landmark, Plus, Printer, Search } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { ReceiptCameraButton } from "@/components/modals/quick/QuickWidgets";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { accountBalance, accountOriginalBalance, TYPE_LABEL } from "@/lib/accounting";
import type { EntryType } from "@/lib/demo-data";
import { CUR_CODES, CURRENCIES, fmtDate, fmtMoney, fmtNum, localISODate, round2, type CurCode } from "@/lib/format";
import { buildGeneralLedger } from "@/lib/reports";

function csvCell(val: string | number): string {
  const s = String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function CashBanksManager() {
  const { accounts, entries, company, costCenters, rates, money, addAccount, submitEntry, openModal, toast } = useApp();
  const cashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")),
    [accounts],
  );
  const expenseAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && a.type === "expense"),
    [accounts],
  );
  const activeCostCenters = costCenters.filter((c) => c.active !== false);

  // Transfer state
  const [fromCode, setFromCode] = useState("");
  const [toCode, setToCode] = useState("");
  const [date, setDate] = useState(localISODate);
  const [amount, setAmount] = useState("");
  const [fxRate, setFxRate] = useState("");
  const [fee, setFee] = useState("");
  const [feeAcc, setFeeAcc] = useState("5208");
  const [costCenter, setCostCenter] = useState("");
  const [attachment, setAttachment] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  // Statement filters
  const [selectedCode, setSelectedCode] = useState<string>("");
  const [stSearch, setStSearch] = useState("");
  const [stType, setStType] = useState<"all" | EntryType>("all");
  const [stFrom, setStFrom] = useState("");
  const [stTo, setStTo] = useState("");

  // New account modal
  const [addOpen, setAddOpen] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<"cash" | "bank">("cash");
  const [newCur, setNewCur] = useState<CurCode>(company.baseCurrency);

  const activeStatementCode = selectedCode || cashAccounts[0]?.code || "";
  const activeAcc = cashAccounts.find((a) => a.code === activeStatementCode);
  const activeCur = activeAcc?.cur ?? company.baseCurrency;
  const statement = useMemo(() => buildGeneralLedger(entries, activeAcc), [entries, activeAcc]);

  const statementRows = useMemo(() => {
    const q = stSearch.trim().toLowerCase();
    const withOrig = [] as Array<(typeof statement.rows)[number] & { origDr: number; origCr: number; origRunning: number }>;
    let origRunning = 0;
    for (const r of statement.rows) {
      const origDr = r.cur === activeCur ? r.origDr : r.baseDr / (rates[activeCur] || 1);
      const origCr = r.cur === activeCur ? r.origCr : r.baseCr / (rates[activeCur] || 1);
      origRunning = round2(origRunning + origDr - origCr);
      withOrig.push({ ...r, origDr: round2(origDr), origCr: round2(origCr), origRunning });
    }
    return withOrig
      .filter((r) => (stType === "all" ? true : r.type === stType))
      .filter((r) => (!stFrom || r.date >= stFrom) && (!stTo || r.date <= stTo))
      .filter((r) => !q || `${r.no} ${r.desc}`.toLowerCase().includes(q));
  }, [statement, stType, stFrom, stTo, stSearch, activeCur, rates]);

  const fromAcc = cashAccounts.find((a) => a.code === fromCode);
  const toAcc = cashAccounts.find((a) => a.code === toCode);
  const fromCur = fromAcc?.cur ?? company.baseCurrency;
  const toCur = toAcc?.cur ?? company.baseCurrency;
  const isCrossCur = Boolean(fromAcc && toAcc && fromCur !== toCur);

  const parsedFxRate = Number(fxRate);
  const fromBaseRate = fromCur === company.baseCurrency ? 1 : rates[fromCur] || 1;
  const toBaseRate = toCur === company.baseCurrency ? 1 : rates[toCur] || 1;
  const effectiveRate = !isCrossCur
    ? 1
    : Number.isFinite(parsedFxRate) && parsedFxRate > 0
      ? parsedFxRate
      : toBaseRate > 0
        ? round2(fromBaseRate / toBaseRate)
        : 1;

  const amtNum = Number(amount) || 0;
  const receivedAmt = round2(amtNum * effectiveRate);
  const totalBase = cashAccounts.reduce((s, a) => s + accountBalance(entries, a.code), 0);
  const baseDec = CURRENCIES[company.baseCurrency].dec;
  const fromAvail = fromAcc ? accountOriginalBalance(entries, fromAcc.code, company.baseCurrency) : 0;

  const submitTransfer = () => {
    const errs: string[] = [];
    const amt = round2(Number(amount));
    const feeAmt = fee.trim() ? round2(Number(fee)) : 0;
    if (!fromAcc || !toAcc) errs.push("اختر حساب المصدر وحساب الوجهة.");
    else if (fromAcc.code === toAcc.code) errs.push("لا يمكن التحويل إلى نفس الحساب.");
    if (!Number.isFinite(amt) || amt <= 0) errs.push("مبلغ التحويل يجب أن يكون أكبر من صفر.");
    if (!Number.isFinite(feeAmt) || feeAmt < 0) errs.push("رسوم التحويل يجب أن تكون صفراً أو موجبة.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errs.push("تاريخ التحويل غير صالح.");
    if (company.closedThrough && date <= company.closedThrough) {
      errs.push(`الفترة المالية مغلقة حتى ${company.closedThrough}؛ لا يمكن الترحيل بهذا التاريخ.`);
    }
    if (fromAcc && Number.isFinite(amt) && Number.isFinite(feeAmt) && amt + feeAmt > fromAvail + 0.005) {
      errs.push(`الرصيد المتاح في «${fromAcc.name}» (${fmtMoney(fromAvail, fromCur)}) غير كافٍ.`);
    }
    if (errs.length) { setErrors(errs); return; }

    const ccSuffix = costCenter ? ` [${costCenter}]` : "";
    const resolvedFeeAcc = expenseAccounts.some((a) => a.code === feeAcc) ? feeAcc : "5208";

    if (!isCrossCur) {
      const rate = fromCur === company.baseCurrency ? 1 : rates[fromCur] || 1;
      const totalCredit = round2(amt + feeAmt);
      const res = submitEntry(
        {
          date,
          desc: (note.trim() || `تحويل من ${fromAcc!.name} إلى ${toAcc!.name}`) + ccSuffix,
          type: "transfer",
          cur: fromCur,
          rate,
          auto: false,
          attachment: attachment || undefined,
          lines: [
            { acc: toAcc!.code, dr: amt, cr: 0 },
            ...(feeAmt > 0 ? [{ acc: resolvedFeeAcc, dr: feeAmt, cr: 0, memo: "عمولة تحويل" }] : []),
            { acc: fromAcc!.code, dr: 0, cr: totalCredit },
          ],
        },
        "post",
      );
      if (!res.ok) { setErrors(res.errors); return; }
      toast("success", "تم تنفيذ التحويل وترحيل القيد", `رقم القيد ${res.entry?.no}`);
    } else {
      const fromRate = fromCur === company.baseCurrency ? 1 : rates[fromCur] || 1;
      const toRate = toCur === company.baseCurrency ? 1 : rates[toCur] || 1;
      const outBase = round2((amt + feeAmt) * fromRate);
      const feeBase = round2(feeAmt * fromRate);
      const inBase = round2(receivedAmt * toRate);
      const fxDiff = round2(outBase - feeBase - inBase);
      const descTxt = (note.trim() || `تحويل عملات ${fmtMoney(amt, fromCur)} ← ${fmtMoney(receivedAmt, toCur)} (${fromAcc!.name} ← ${toAcc!.name})`) + ccSuffix;
      const res = submitEntry(
        {
          date,
          desc: descTxt,
          type: "fx",
          cur: company.baseCurrency,
          rate: 1,
          auto: false,
          attachment: attachment || undefined,
          lines: [
            { acc: toAcc!.code, dr: inBase, cr: 0, memo: `${receivedAmt} ${toCur}` },
            ...(feeBase > 0 ? [{ acc: resolvedFeeAcc, dr: feeBase, cr: 0, memo: "رسوم تحويل" }] : []),
            ...(fxDiff > 0.009 ? [{ acc: "5209", dr: fxDiff, cr: 0, memo: "فروق عملة" }] : []),
            { acc: fromAcc!.code, dr: 0, cr: outBase, memo: `${amt + feeAmt} ${fromCur}` },
            ...(fxDiff < -0.009 ? [{ acc: "4201", dr: 0, cr: Math.abs(fxDiff), memo: "فروق عملة" }] : []),
          ],
        },
        "post",
      );
      if (!res.ok) { setErrors(res.errors); return; }
      toast("success", "تم تنفيذ التحويل بين العملتين", `رقم القيد ${res.entry?.no}`);
    }
    setErrors([]);
    setAmount("");
    setFxRate("");
    setFee("");
    setNote("");
    setAttachment("");
  };

  const handleCreateAccount = () => {
    const code = newCode.trim();
    const name = newName.trim();
    if (!code || !name) { toast("error", "أدخل رقم واسم الحساب."); return; }
    const res = addAccount({
      code,
      name,
      type: "asset",
      parent: newRole === "bank" ? "111" : "110",
      leaf: true,
      role: newRole,
      cur: newCur,
    });
    if (!res.ok) { toast("error", "تعذر إنشاء الحساب", res.error); return; }
    toast("success", "تمت إضافة الصندوق/البنك", `${code} — ${name}`);
    setAddOpen(false);
    setNewCode("");
    setNewName("");
  };

  const exportCsv = () => {
    if (!activeAcc) return;
    const header = ["التاريخ", "رقم القيد", "النوع", "البيان", "مدين", "دائن", `الرصيد (${company.baseCurrency})`, ...(activeCur !== company.baseCurrency ? [`الرصيد (${activeCur})`] : [])];
    const rows = statementRows.map((r) => [
      r.date, r.no, TYPE_LABEL[r.type], r.desc, r.baseDr, r.baseCr, r.runningBalance,
      ...(activeCur !== company.baseCurrency ? [r.origRunning] : []),
    ]);
    const csv = "\uFEFF" + [header.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cash-statement-${activeAcc.code}-${localISODate()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">الصناديق والبنوك</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الصناديق والبنوك</h1>
          <p className="text-xs text-muted">الأرصدة الحية، التحويلات الداخلية والمتعددة العملات مع فروق الصرف، وكشوفات الحساب المفصّلة.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Btn size="sm" variant="primary" onClick={() => setAddOpen(true)} className="no-print"><Plus size={14} /> صندوق / بنك جديد</Btn>
          <div className="rounded-lg border border-line bg-white px-4 py-1.5 text-end">
            <div className="text-[10px] text-muted">إجمالي النقدية والبنوك</div>
            <div className="num text-base font-extrabold text-navy-900">{money(totalBase)}</div>
          </div>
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
              className={`rounded-xl border p-4 text-start transition ${active ? "border-accent bg-navy-50/60 shadow-sm" : "border-line bg-white hover:border-navy-200"}`}>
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

      <Panel title="تحويل بين الصناديق والبنوك (نفس العملة أو بين عملتين)" icon={<ArrowLeftRight size={17} className="text-blue-mid" />} bodyClass="p-4 space-y-3" className="no-print">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={fromAcc ? `من حساب (متاح: ${fmtMoney(fromAvail, fromCur)})` : "من حساب"}>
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
          <Field label={`المبلغ (${fromCur})`}><input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
          <Field label="رسوم التحويل (اختياري)"><input type="number" min="0" step="any" value={fee} onChange={(e) => setFee(e.target.value)} className={`${inputCls} num`} placeholder="0" /></Field>
        </div>

        {isCrossCur && (
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-accent/30 bg-blue-soft p-3 text-xs sm:grid-cols-2">
            <Field label={`سعر التحويل (1 ${fromCur} = ؟ ${toCur})`}>
              <input type="number" min="0.0001" step="any" value={fxRate} onChange={(e) => setFxRate(e.target.value)} placeholder={String(effectiveRate)} className={`${inputCls} num bg-white`} />
            </Field>
            <div className="flex flex-col justify-center">
              <span className="text-muted">المبلغ المودع في «{toAcc?.name}»</span>
              <span className="num text-base font-extrabold text-navy-900">{fmtMoney(receivedAmt, toCur)}</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2.5">
          {Number(fee) > 0 && (
            <Field label="حساب العمولة" className="min-w-44 flex-1">
              <select value={feeAcc} onChange={(e) => setFeeAcc(e.target.value)} className={inputCls}>
                {expenseAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </Field>
          )}
          {activeCostCenters.length > 0 && (
            <Field label="مركز التكلفة" className="min-w-40 flex-1">
              <select value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className={inputCls}>
                <option value="">بدون</option>
                {activeCostCenters.map((c) => <option key={c.id} value={c.name}>{c.code} - {c.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="البيان / المرجع" className="min-w-[220px] flex-[2]">
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="مثال: تغذية صندوق الفرع أو إيداع بنكي" />
          </Field>
          <div className="shrink-0"><ReceiptCameraButton imageName={attachment} onPick={(n) => setAttachment(n ?? "")} /></div>
          <Btn variant="primary" onClick={submitTransfer} disabled={!fromCode || !toCode || !amount}>تنفيذ التحويل وترحيل القيد</Btn>
        </div>
      </Panel>

      <Panel
        title={activeAcc ? `كشف حركة: ${activeAcc.name} (${activeAcc.code})` : "كشف الحركة"}
        icon={<FileText size={16} className="text-blue-mid" />}
        actions={
          <div className="no-print flex items-center gap-1.5">
            {activeAcc && <span className="num text-xs font-bold text-navy-900">الرصيد: {money(statement.closingBalance)}</span>}
            <Btn size="sm" variant="outline" onClick={exportCsv} disabled={statementRows.length === 0}><Download size={13} /> CSV</Btn>
            <Btn size="sm" onClick={() => window.print()}><Printer size={13} /></Btn>
          </div>
        }
      >
        <div className="no-print grid grid-cols-2 gap-2 border-b border-line p-3 sm:grid-cols-4">
          <div className="relative col-span-2 sm:col-span-1">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={stSearch} onChange={(e) => setStSearch(e.target.value)} placeholder="بحث بالقيد أو البيان…" className="h-9 w-full rounded-md border border-line bg-paper pe-3 ps-8 text-xs" />
          </div>
          <select value={stType} onChange={(e) => setStType(e.target.value as "all" | EntryType)} className={inputCls}>
            <option value="all">كل أنواع العمليات</option>
            {(Object.keys(TYPE_LABEL) as EntryType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
          <input type="date" value={stFrom} onChange={(e) => setStFrom(e.target.value)} className={inputCls} aria-label="من تاريخ" />
          <input type="date" value={stTo} onChange={(e) => setStTo(e.target.value)} className={inputCls} aria-label="إلى تاريخ" />
        </div>

        <div className="hidden scroll-thin overflow-x-auto md:block">
          <table className="w-full min-w-[740px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">التاريخ</th>
                <th className="px-3 py-2 text-start">القيد</th>
                <th className="px-3 py-2 text-start">النوع</th>
                <th className="px-3 py-2 text-start">البيان</th>
                <th className="px-3 py-2 text-end">مدين</th>
                <th className="px-3 py-2 text-end">دائن</th>
                <th className="px-3 py-2 text-end">الرصيد ({CURRENCIES[company.baseCurrency].symbol})</th>
                {activeCur !== company.baseCurrency && <th className="px-3 py-2 text-end">الرصيد ({activeCur})</th>}
              </tr>
            </thead>
            <tbody>
              {statementRows.map((r, i) => (
                <tr key={`${r.entryId}-${i}`} onClick={() => openModal({ kind: "entry", id: r.entryId })} className="cursor-pointer border-t border-line hover:bg-blue-soft/40">
                  <td className="num px-3 py-2 text-xs">{fmtDate(r.date)}</td>
                  <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{r.no}</td>
                  <td className="px-3 py-2"><Badge tone="navy">{TYPE_LABEL[r.type]}</Badge></td>
                  <td className="px-3 py-2">{r.desc}</td>
                  <td className="num px-3 py-2 text-end">{r.baseDr ? fmtNum(r.baseDr, baseDec) : "—"}</td>
                  <td className="num px-3 py-2 text-end">{r.baseCr ? fmtNum(r.baseCr, baseDec) : "—"}</td>
                  <td className="num px-3 py-2 text-end font-bold">{fmtNum(r.runningBalance, baseDec)}</td>
                  {activeCur !== company.baseCurrency && <td className="num px-3 py-2 text-end font-bold text-blue-mid">{fmtMoney(r.origRunning, activeCur)}</td>}
                </tr>
              ))}
              {statementRows.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-muted">لا توجد حركات مطابقة.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-line md:hidden">
          {statementRows.map((r, i) => (
            <button key={`${r.entryId}-${i}`} type="button" onClick={() => openModal({ kind: "entry", id: r.entryId })} className="block w-full space-y-1 p-3.5 text-start text-xs hover:bg-paper">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-blue-mid" dir="ltr">{r.no}</span>
                <Badge tone="navy">{TYPE_LABEL[r.type]}</Badge>
              </div>
              <div className="truncate font-semibold text-navy-900">{r.desc}</div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted">{fmtDate(r.date)}</span>
                <span className="num font-bold text-navy-900">الرصيد: {fmtNum(r.runningBalance, baseDec)}</span>
              </div>
            </button>
          ))}
          {statementRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد حركات مطابقة.</div>}
        </div>
      </Panel>

      {addOpen && (
        <Modal
          title="إضافة صندوق أو حساب بنكي جديد"
          size="sm"
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <Btn size="sm" onClick={() => setAddOpen(false)}>إلغاء</Btn>
              <Btn size="sm" variant="primary" onClick={handleCreateAccount}>حفظ الحساب</Btn>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="النوع">
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as "cash" | "bank")} className={inputCls}>
                <option value="cash">صندوق نقدي</option>
                <option value="bank">حساب بنكي</option>
              </select>
            </Field>
            <Field label="رقم الحساب"><input value={newCode} onChange={(e) => setNewCode(e.target.value)} dir="ltr" placeholder="مثال: 1105 أو 1115" className={inputCls} /></Field>
            <Field label="اسم الصندوق / البنك"><input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="مثال: صندوق المبيعات" className={inputCls} /></Field>
            <Field label="العملة">
              <select value={newCur} onChange={(e) => setNewCur(e.target.value as CurCode)} className={inputCls}>
                {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
