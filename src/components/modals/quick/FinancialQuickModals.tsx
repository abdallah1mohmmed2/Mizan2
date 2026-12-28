"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, ClipboardPaste, Coins, Landmark, Send } from "lucide-react";
import { useApp } from "../../AppProvider";
import { Btn, ErrorList, Field, Modal, inputCls } from "../../ui/ui";
import { accountBalance, accountOriginalBalance, validateEntry } from "@/lib/accounting";
import { CURRENCIES, CUR_CODES, fmtNum, localISODate, round2, type CurCode } from "@/lib/format";
import { parseRemittanceMessage, tafqeet } from "@/lib/tafqeet";
import { HelpToggle, InlineCalcButton, LiveBalanceBar, ReceiptCameraButton, VoiceInputButton } from "./QuickWidgets";

/** فورم قيد بسيط سريع */
export function SimpleEntryModal() {
  const { accounts, parties, entries, company, rates, submitEntry, closeModal, toast, money } = useApp();
  const leaf = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);
  const activeCustomers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);
  const activeSuppliers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "supplier"), [parties]);
  const [date, setDate] = useState(localISODate);
  const [fromSearch, setFromSearch] = useState("");
  const [toSearch, setToSearch] = useState("");
  const [fromAcc, setFromAcc] = useState(leaf.find((a) => a.code === "1101")?.code ?? leaf[0]?.code ?? "");
  const [toAcc, setToAcc] = useState(leaf.find((a) => a.code === "5208")?.code ?? leaf[1]?.code ?? "");
  const [fromParty, setFromParty] = useState("");
  const [toParty, setToParty] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [refNo, setRefNo] = useState("");
  const [imgName, setImgName] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const partyRoleOf = (code: string) => {
    const a = accounts.find((x) => x.code === code);
    if (a?.role === "ar" || code === "1121") return "customer" as const;
    if (a?.role === "ap" || code === "2101") return "supplier" as const;
    return null;
  };
  const fromPartyRole = partyRoleOf(fromAcc);
  const toPartyRole = partyRoleOf(toAcc);

  const filteredFrom = useMemo(() => {
    const q = fromSearch.trim().toLowerCase();
    return q ? leaf.filter((a) => a.name.toLowerCase().includes(q) || a.code.includes(q)) : leaf;
  }, [leaf, fromSearch]);

  const filteredTo = useMemo(() => {
    const q = toSearch.trim().toLowerCase();
    return q ? leaf.filter((a) => a.name.toLowerCase().includes(q) || a.code.includes(q)) : leaf;
  }, [leaf, toSearch]);

  const swap = () => {
    setFromAcc(toAcc);
    setToAcc(fromAcc);
    setFromParty(toParty);
    setToParty(fromParty);
  };

  const numAmt = Number(amount) || 0;

  const save = () => {
    const val = round2(numAmt);
    if (val <= 0) { setErrors(["أدخل مبلغاً أكبر من صفر."]); return; }
    if (!fromAcc || !toAcc || fromAcc === toAcc) { setErrors(["اختر حسابين مختلفين للطرفين."]); return; }
    if (fromPartyRole && !fromParty) { setErrors([`اختر ${fromPartyRole === "customer" ? "العميل" : "المورد"} للطرف الدائن.`]); return; }
    if (toPartyRole && !toParty) { setErrors([`اختر ${toPartyRole === "customer" ? "العميل" : "المورد"} للطرف المدين.`]); return; }
    const rate = cur === company.baseCurrency ? 1 : rates[cur];
    const text = `${desc.trim() || "قيد بسيط"}${refNo.trim() ? ` #${refNo.trim()}` : ""}${imgName ? ` [مرفق: ${imgName}]` : ""}`;
    const res = submitEntry(
      {
        date,
        type: "manual",
        cur,
        rate,
        auto: false,
        desc: text,
        lines: [
          { acc: toAcc, dr: val, cr: 0, memo: text, ...(toPartyRole ? { party: toParty } : {}) },
          { acc: fromAcc, dr: 0, cr: val, memo: text, ...(fromPartyRole ? { party: fromParty } : {}) },
        ],
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    toast("success", "تم ترحيل القيد البسيط", res.entry?.no);
    closeModal();
  };

  return (
    <Modal title="قيد بسيط جديد" subtitle="قيد من حساب إلى حساب مع الرصيد اللحظي والتفقيط التلقائي" size="lg" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}>حفظ وترحيل</Btn></div>}>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
          <Field label="رقم المستند (اختياري)"><input value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="مثال: DOC-104" className={inputCls} /></Field>
        </div>

        <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-lg border border-line bg-slate-50/70 p-3">
            <div className="mb-1.5 text-xs font-extrabold text-bad">من حساب (الدائن)</div>
            <input value={fromSearch} onChange={(e) => setFromSearch(e.target.value)} placeholder="بحث بالاسم أو الرمز…" className={`${inputCls} mb-1.5`} />
            <select value={fromAcc} onChange={(e) => { setFromAcc(e.target.value); setFromParty(""); }} className={inputCls}>
              {filteredFrom.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
            </select>
            {fromPartyRole && (
              <select value={fromParty} onChange={(e) => setFromParty(e.target.value)} className={`${inputCls} mt-1.5`} aria-label={fromPartyRole === "customer" ? "العميل (الدائن)" : "المورد (الدائن)"}>
                <option value="">اختر {fromPartyRole === "customer" ? "العميل" : "المورد"}…</option>
                {(fromPartyRole === "customer" ? activeCustomers : activeSuppliers).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            <LiveBalanceBar label="الرصيد اللحظي" amountText={money(accountBalance(entries, fromAcc))} />
          </div>

          <button type="button" onClick={swap} title="عكس الاتجاه" aria-label="عكس الاتجاه"
            className="mx-auto mt-1 grid h-10 w-10 place-items-center rounded-full border border-navy-200 bg-white text-navy-800 shadow-sm hover:bg-navy-50 md:mt-10">
            <ArrowLeftRight size={18} />
          </button>

          <div className="rounded-lg border border-line bg-slate-50/70 p-3">
            <div className="mb-1.5 text-xs font-extrabold text-ok">إلى حساب (المدين)</div>
            <input value={toSearch} onChange={(e) => setToSearch(e.target.value)} placeholder="بحث بالاسم أو الرمز…" className={`${inputCls} mb-1.5`} />
            <select value={toAcc} onChange={(e) => { setToAcc(e.target.value); setToParty(""); }} className={inputCls}>
              {filteredTo.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
            </select>
            {toPartyRole && (
              <select value={toParty} onChange={(e) => setToParty(e.target.value)} className={`${inputCls} mt-1.5`} aria-label={toPartyRole === "customer" ? "العميل (المدين)" : "المورد (المدين)"}>
                <option value="">اختر {toPartyRole === "customer" ? "العميل" : "المورد"}…</option>
                {(toPartyRole === "customer" ? activeCustomers : activeSuppliers).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            <LiveBalanceBar label="الرصيد اللحظي" amountText={money(accountBalance(entries, toAcc))} />
          </div>
        </div>

        <div className="rounded-lg border border-line bg-white p-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_130px_auto_auto]">
            <Field label="المبلغ">
              <input type="number" step="any" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={`${inputCls} num text-base font-bold`} />
            </Field>
            <Field label="العملة">
              <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
                {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
              </select>
            </Field>
            <div className="flex items-end"><InlineCalcButton currentValue={amount} onResult={setAmount} /></div>
            <div className="flex items-end"><VoiceInputButton numericOnly onText={setAmount} /></div>
          </div>
          <div className="mt-2 rounded bg-navy-50 px-2.5 py-1.5 text-xs font-bold text-navy-800">
            {tafqeet(numAmt, cur)}
          </div>
        </div>

        <Field label="البيان">
          <div className="flex gap-1.5">
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="اكتب تفاصيل القيد…" className={inputCls} />
            <VoiceInputButton onText={(t) => setDesc((v) => (v ? `${v} ${t}` : t))} />
            <ReceiptCameraButton imageName={imgName} onPick={(n) => setImgName(n)} />
          </div>
          {imgName && <span className="mt-1 block text-[11px] font-bold text-ok">تم إرفاق صورة السند: {imgName}</span>}
        </Field>
      </div>
    </Modal>
  );
}

/** فورم حوالة جديدة سريع */
export function RemittanceModal() {
  const { accounts, parties, entries, company, rates, submitEntry, closeModal, toast } = useApp();
  const cashBanks = useMemo(() => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")), [accounts]);
  const allLeaf = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);
  const activeCustomers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);
  const activeSuppliers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "supplier"), [parties]);
  const [date, setDate] = useState(localISODate);
  const [dir, setDir] = useState<"in" | "out">("in");
  const [cashAcc, setCashAcc] = useState(cashBanks[0]?.code ?? "1101");
  const [counterAcc, setCounterAcc] = useState(allLeaf.find((a) => a.code === "1121")?.code ?? allLeaf[0]?.code ?? "");
  const [partyId, setPartyId] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [amount, setAmount] = useState("");
  const [commission, setCommission] = useState("0");
  const [sender, setSender] = useState("");
  const [receiver, setReceiver] = useState("");
  const [transferComp, setTransferComp] = useState("");
  const [refNo, setRefNo] = useState("");
  const [desc, setDesc] = useState("");
  const [pasteBox, setPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [imgName, setImgName] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const counterAccountMeta = accounts.find((a) => a.code === counterAcc);
  const counterPartyRole =
    counterAccountMeta?.role === "ar" || counterAcc === "1121"
      ? "customer"
      : counterAccountMeta?.role === "ap" || counterAcc === "2101"
        ? "supplier"
        : null;

  const applyParsedText = (raw: string) => {
    const p = parseRemittanceMessage(raw);
    if (p.amount) setAmount(String(p.amount));
    if (p.currency) setCur(p.currency);
    if (p.refNo) setRefNo(p.refNo);
    if (p.sender) setSender(p.sender);
    if (p.receiver) setReceiver(p.receiver);
    if (p.company) setTransferComp(p.company);
    if (Object.keys(p).length === 0) {
      setPasteBox(true);
      toast("warn", "لم يُعثر على بيانات تلقائياً — عدّل النص يدوياً");
    } else {
      setPasteBox(false);
      toast("success", "تم استخراج بيانات الحوالة من الرسالة");
    }
  };

  const handleSmartPaste = async () => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        const txt = await navigator.clipboard.readText();
        if (txt.trim()) { setPasteText(txt); applyParsedText(txt); return; }
      } catch {
        // Fallback to manual paste area.
      }
    }
    setPasteBox((v) => !v);
  };

  const cashMeta = cashBanks.find((c) => c.code === cashAcc);
  const cashCur = cashMeta?.cur ?? company.baseCurrency;
  const origBal = accountOriginalBalance(entries, cashAcc, company.baseCurrency);

  const save = () => {
    const val = round2(Number(amount) || 0);
    const comm = round2(Math.max(0, Number(commission) || 0));
    if (val <= 0) { setErrors(["أدخل مبلغ الحوالة."]); return; }
    if (!cashAcc || !counterAcc || cashAcc === counterAcc) { setErrors(["اختر الصندوق والحساب المقابل بشكل صحيح."]); return; }
    if (counterPartyRole && !partyId) { setErrors([`اختر ${counterPartyRole === "customer" ? "العميل" : "المورد"} للحساب المقابل.`]); return; }
    const rate = cur === company.baseCurrency ? 1 : rates[cur];
    const summary = desc.trim() || `حوالة ${dir === "in" ? "واردة" : "صادرة"}${refNo ? ` #${refNo}` : ""}${transferComp ? ` عبر ${transferComp}` : ""}${sender ? ` من ${sender}` : ""}${receiver ? ` إلى ${receiver}` : ""}${imgName ? ` [مرفق: ${imgName}]` : ""}`;
    const counterPartyField = counterPartyRole ? { party: partyId } : {};
    const lines =
      dir === "in"
        ? [
            { acc: cashAcc, dr: round2(val - comm), cr: 0, memo: summary },
            ...(comm > 0 ? [{ acc: "5208", dr: comm, cr: 0, memo: `عمولة حوالة ${refNo}` }] : []),
            { acc: counterAcc, dr: 0, cr: val, memo: summary, ...counterPartyField },
          ]
        : [
            { acc: counterAcc, dr: val, cr: 0, memo: summary, ...counterPartyField },
            ...(comm > 0 ? [{ acc: "5208", dr: comm, cr: 0, memo: `عمولة حوالة ${refNo}` }] : []),
            { acc: cashAcc, dr: 0, cr: round2(val + comm), memo: summary },
          ];
    const res = submitEntry({ date, type: dir === "in" ? "receipt" : "payment", cur, rate, auto: false, desc: summary, lines }, "post");
    if (!res.ok) { setErrors(res.errors); return; }
    toast("success", "تم ترحيل الحوالة", res.entry?.no);
    closeModal();
  };

  return (
    <Modal title="حوالة جديدة" subtitle="لصق الرسالة النصية وتعبئة بيانات الحوالة تلقائياً" size="lg" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}><Send size={15} /> حفظ وترحيل</Btn></div>}>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
          <Field label="الصندوق / البنك">
            <select value={cashAcc} onChange={(e) => setCashAcc(e.target.value)} className={inputCls}>
              {cashBanks.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="الحساب المقابل">
            <select value={counterAcc} onChange={(e) => { setCounterAcc(e.target.value); setPartyId(""); }} className={inputCls}>
              {allLeaf.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
            </select>
          </Field>
        </div>

        {counterPartyRole && (
          <Field label={counterPartyRole === "customer" ? "العميل *" : "المورد *"}>
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)} className={inputCls}>
              <option value="">اختر {counterPartyRole === "customer" ? "العميل" : "المورد"}…</option>
              {(counterPartyRole === "customer" ? activeCustomers : activeSuppliers).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}

        <button type="button" onClick={() => void handleSmartPaste()}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-blue-mid bg-blue-soft text-xs font-extrabold text-blue-mid hover:bg-blue-100">
          <ClipboardPaste size={16} /> لصق رسالة وتعبئة البيانات تلقائياً
        </button>

        {pasteBox && (
          <div className="rounded-lg border border-line bg-slate-50 p-2.5">
            <textarea rows={2} value={pasteText} onChange={(e) => setPasteText(e.target.value)}
              placeholder="الصق نص رسالة الحوالة هنا ثم اضغط استخراج…" className="w-full rounded border border-line bg-white p-2 text-xs" />
            <div className="mt-1.5 flex justify-end gap-2">
              <Btn size="sm" onClick={() => setPasteBox(false)}>إخفاء</Btn>
              <Btn size="sm" variant="primary" onClick={() => applyParsedText(pasteText)}>استخراج البيانات</Btn>
            </div>
          </div>
        )}

        <LiveBalanceBar label={`رصيد ${cashMeta?.name ?? "الصندوق"}`} amountText={`${fmtNum(origBal, CURRENCIES[cashCur].dec)} ${CURRENCIES[cashCur].symbol}`} />

        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => setDir("in")}
            className={`h-9 rounded-md border text-xs font-extrabold ${dir === "in" ? "border-ok bg-ok text-white" : "border-line bg-white text-navy-800"}`}>حوالة واردة</button>
          <button type="button" onClick={() => setDir("out")}
            className={`h-9 rounded-md border text-xs font-extrabold ${dir === "out" ? "border-bad bg-bad text-white" : "border-line bg-white text-navy-800"}`}>حوالة صادرة</button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px_110px_auto]">
          <Field label="المبلغ"><input type="number" step="any" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
          <Field label="العمولة"><input type="number" step="any" min={0} value={commission} onChange={(e) => setCommission(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="العملة">
            <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
              {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
            </select>
          </Field>
          <div className="flex items-end"><InlineCalcButton currentValue={amount} onResult={setAmount} /></div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="اسم المرسل"><input value={sender} onChange={(e) => setSender(e.target.value)} className={inputCls} /></Field>
          <Field label="اسم المستلم"><input value={receiver} onChange={(e) => setReceiver(e.target.value)} className={inputCls} /></Field>
          <Field label="شركة التحويل"><input value={transferComp} onChange={(e) => setTransferComp(e.target.value)} placeholder="النجم / الكريمي / العمقي…" className={inputCls} /></Field>
          <Field label="رقم الحوالة"><input value={refNo} onChange={(e) => setRefNo(e.target.value)} dir="ltr" className={`${inputCls} num`} /></Field>
        </div>

        <Field label="البيان">
          <div className="flex gap-1.5">
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="ملاحظة الحوالة…" className={inputCls} />
            <VoiceInputButton onText={(t) => setDesc((v) => (v ? `${v} ${t}` : t))} />
            <ReceiptCameraButton imageName={imgName} onPick={(n) => setImgName(n)} />
          </div>
        </Field>
      </div>
    </Modal>
  );
}

/** فورم صرف عملات سريع */
export function FxExchangeModal() {
  const { accounts, parties, company, rates, submitEntry, closeModal, toast } = useApp();
  const leaf = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);
  const cashBanks = useMemo(() => leaf.filter((a) => a.role === "cash" || a.role === "bank"), [leaf]);
  const activeCustomers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);
  const activeSuppliers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "supplier"), [parties]);
  const [date, setDate] = useState(localISODate);
  const [acc, setAcc] = useState(leaf.find((a) => a.code === "1121")?.code ?? leaf[0]?.code ?? "");
  const [cashAcc, setCashAcc] = useState(cashBanks[0]?.code ?? "1101");
  const [partyId, setPartyId] = useState("");
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [target, setTarget] = useState<"account" | "cash">("cash");
  const [fromCur, setFromCur] = useState<CurCode>("USD");
  const [toCur, setToCur] = useState<CurCode>(company.baseCurrency);
  const [fromRate, setFromRate] = useState(String(rates.USD || 1));
  const [toRate, setToRate] = useState(String(rates[company.baseCurrency] || 1));
  const [fromAmount, setFromAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [imgName, setImgName] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const accMeta = accounts.find((a) => a.code === acc);
  const accPartyRole =
    accMeta?.role === "ar" || acc === "1121"
      ? "customer"
      : accMeta?.role === "ap" || acc === "2101"
        ? "supplier"
        : null;
  const needsParty = target === "account" || Boolean(accPartyRole);

  const nFrom = Number(fromAmount) || 0;
  const rFrom = Number(fromRate) || 1;
  const rTo = Number(toRate) || 1;
  const baseVal = round2(nFrom * rFrom);
  const nTo = rTo > 0 ? round2(baseVal / rTo) : 0;

  const save = () => {
    if (nFrom <= 0 || nTo <= 0) { setErrors(["أدخل المبلغ وأسعار الصرف بشكل صحيح."]); return; }
    if (fromCur === toCur) { setErrors(["اختر عملتين مختلفتين للمصارفة."]); return; }
    if (needsParty && accPartyRole && !partyId) {
      setErrors([`اختر ${accPartyRole === "customer" ? "العميل" : "المورد"} للحساب المحدد.`]);
      return;
    }
    const counterpart = cashAcc || cashBanks[0]?.code || "1101";
    if (counterpart === acc) {
      setErrors(["اختر صندوقاً/بنكاً مختلفاً عن الحساب المقابل."]);
      return;
    }
    const partyField = accPartyRole ? { party: partyId } : {};
    const text = `${mode === "buy" ? "شراء" : "بيع"} ${nFrom} ${fromCur} ← ${nTo} ${toCur} (${desc.trim() || "صرف عملات"})${imgName ? ` [مرفق: ${imgName}]` : ""}`;
    const res = submitEntry(
      {
        date,
        type: "fx",
        cur: company.baseCurrency,
        rate: 1,
        auto: false,
        desc: text,
        lines:
          mode === "buy"
            ? [{ acc, dr: baseVal, cr: 0, memo: text, ...partyField }, { acc: counterpart, dr: 0, cr: baseVal, memo: text }]
            : [{ acc: counterpart, dr: baseVal, cr: 0, memo: text }, { acc, dr: 0, cr: baseVal, memo: text, ...partyField }],
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    toast("success", "تم ترحيل عملية صرف العملات", res.entry?.no);
    closeModal();
  };

  return (
    <Modal title="صرف عملات" subtitle="تحويل بين عملتين مع التفقيط الفوري للطرفين" size="lg" onClose={closeModal}
      footer={
        <>
          <HelpToggle text="تُسجّل المصارفة بالمعادل الأساسي للعملة. اختر (مصارفة نقدية) للصرف المباشر عبر الصندوق أو (في حساب عميل) للقيد على الحساب المختار." />
          <div className="flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}><Coins size={15} /> حفظ</Btn></div>
        </>
      }>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
          <Field label="الصندوق / البنك">
            <select value={cashAcc} onChange={(e) => setCashAcc(e.target.value)} className={inputCls}>
              {cashBanks.map((c) => <option key={c.code} value={c.code}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
          <Field label="الحساب">
            <select value={acc} onChange={(e) => { setAcc(e.target.value); setPartyId(""); }} className={inputCls}>
              {leaf.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
            </select>
          </Field>
        </div>

        {needsParty && accPartyRole && (
          <Field label={accPartyRole === "customer" ? "العميل *" : "المورد *"}>
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)} className={inputCls}>
              <option value="">اختر {accPartyRole === "customer" ? "العميل" : "المورد"}…</option>
              {(accPartyRole === "customer" ? activeCustomers : activeSuppliers).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-line bg-slate-50 p-3">
            <div className="mb-2 text-xs font-extrabold text-navy-900">من (العملة الأولى)</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="العملة">
                <select value={fromCur} onChange={(e) => { const c = e.target.value as CurCode; setFromCur(c); setFromRate(String(rates[c] || 1)); }} className={inputCls}>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
                </select>
              </Field>
              <Field label="سعر الصرف"><input type="number" step="any" min={0} value={fromRate} onChange={(e) => setFromRate(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>
            <Field label="المبلغ" className="mt-2"><input type="number" step="any" min={0} value={fromAmount} onChange={(e) => setFromAmount(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
            <div className="mt-2 rounded bg-white px-2 py-1 text-[11px] font-bold text-navy-800">{tafqeet(nFrom, fromCur)}</div>
          </div>

          <div className="rounded-lg border border-line bg-blue-soft/40 p-3">
            <div className="mb-2 text-xs font-extrabold text-blue-mid">إلى (العملة المقابلة)</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="العملة">
                <select value={toCur} onChange={(e) => { const c = e.target.value as CurCode; setToCur(c); setToRate(String(rates[c] || 1)); }} className={inputCls}>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
                </select>
              </Field>
              <Field label="سعر الصرف"><input type="number" step="any" min={0} value={toRate} onChange={(e) => setToRate(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>
            <Field label="المبلغ المقابل" className="mt-2"><input readOnly value={fmtNum(nTo)} className={`${inputCls} num bg-white font-extrabold text-blue-mid`} /></Field>
            <div className="mt-2 rounded bg-white px-2 py-1 text-[11px] font-bold text-blue-mid">{tafqeet(nTo, toCur)}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setMode("buy")} className={`h-9 rounded-md border text-xs font-bold ${mode === "buy" ? "border-ok bg-ok text-white" : "border-line bg-white"}`}>شراء</button>
            <button type="button" onClick={() => setMode("sell")} className={`h-9 rounded-md border text-xs font-bold ${mode === "sell" ? "border-bad bg-bad text-white" : "border-line bg-white"}`}>بيع</button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setTarget("cash")} className={`h-9 rounded-md border text-xs font-bold ${target === "cash" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white"}`}>نقدية بالصندوق</button>
            <button type="button" onClick={() => setTarget("account")} className={`h-9 rounded-md border text-xs font-bold ${target === "account" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white"}`}>في حساب عميل</button>
          </div>
        </div>

        <Field label="البيان">
          <div className="flex gap-1.5">
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="ملاحظة عملية المصارفة…" className={inputCls} />
            <ReceiptCameraButton imageName={imgName} onPick={(n) => setImgName(n)} />
          </div>
        </Field>
      </div>
    </Modal>
  );
}

/** فورم تحويل بين الصناديق / البنوك */
export function CashBankTransferModal() {
  const { accounts, company, rates, submitEntry, closeModal, toast } = useApp();
  const cashBanks = useMemo(() => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")), [accounts]);
  const leaf = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);
  const [date, setDate] = useState(localISODate);
  const [fromCode, setFromCode] = useState(cashBanks[0]?.code ?? "");
  const [toCode, setToCode] = useState(cashBanks[1]?.code ?? cashBanks[0]?.code ?? "");
  const [intermediary, setIntermediary] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [imgName, setImgName] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const numAmt = Number(amount) || 0;

  const save = () => {
    const val = round2(numAmt);
    if (val <= 0) { setErrors(["أدخل مبلغ التحويل."]); return; }
    if (!fromCode || !toCode || fromCode === toCode) { setErrors(["اختر صندوقين/بنكين مختلفين."]); return; }
    const rate = cur === company.baseCurrency ? 1 : rates[cur];
    const fromName = cashBanks.find((c) => c.code === fromCode)?.name ?? fromCode;
    const toName = cashBanks.find((c) => c.code === toCode)?.name ?? toCode;
    const text = `${desc.trim() || `تحويل من ${fromName} إلى ${toName}`}${imgName ? ` [مرفق: ${imgName}]` : ""}`;
    if (intermediary) {
      const e1 = { date, type: "transfer" as const, cur, rate, auto: false, desc: `${text} (وسيط - خروج)`, lines: [{ acc: intermediary, dr: val, cr: 0, memo: text }, { acc: fromCode, dr: 0, cr: val, memo: text }] };
      const e2 = { date, type: "transfer" as const, cur, rate, auto: false, desc: `${text} (وسيط - دخول)`, lines: [{ acc: toCode, dr: val, cr: 0, memo: text }, { acc: intermediary, dr: 0, cr: val, memo: text }] };
      const preErrs = [...validateEntry(e1, "post"), ...validateEntry(e2, "post")];
      if (preErrs.length) { setErrors(Array.from(new Set(preErrs))); return; }
      const r1 = submitEntry(e1, "post");
      if (!r1.ok) { setErrors(r1.errors); return; }
      const r2 = submitEntry(e2, "post");
      if (!r2.ok) { setErrors(r2.errors); return; }
      toast("success", "تم التحويل عبر الحساب الوسيط", `${r1.entry?.no} / ${r2.entry?.no}`);
    } else {
      const r = submitEntry({ date, type: "transfer", cur, rate, auto: false, desc: text, lines: [{ acc: toCode, dr: val, cr: 0, memo: text }, { acc: fromCode, dr: 0, cr: val, memo: text }] }, "post");
      if (!r.ok) { setErrors(r.errors); return; }
      toast("success", "تم تنفيذ التحويل بين الصناديق/البنوك", r.entry?.no);
    }
    closeModal();
  };

  return (
    <Modal title="تحويل بين الصناديق / البنوك" subtitle="تحويل مباشر أو عبر حساب وسيط" size="md" onClose={closeModal}
      footer={
        <>
          <HelpToggle text="عند اختيار حساب وسيط يُسجّل التحويل على قيدين متوازنين (خروج للوسيط ثم دخول للبنك/الصندوق المستلم) لضبط التحويلات قيد التسوية." />
          <div className="flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}><Landmark size={15} /> حفظ التحويل</Btn></div>
        </>
      }>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="من صندوق / بنك">
            <select value={fromCode} onChange={(e) => setFromCode(e.target.value)} className={inputCls}>
              {cashBanks.map((c) => <option key={c.code} value={c.code}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
          <Field label="إلى صندوق / بنك">
            <select value={toCode} onChange={(e) => setToCode(e.target.value)} className={inputCls}>
              {cashBanks.map((c) => <option key={c.code} value={c.code}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="الحساب الوسيط (اختياري)">
          <select value={intermediary} onChange={(e) => setIntermediary(e.target.value)} className={inputCls}>
            <option value="">تحويل مباشر بدون وسيط</option>
            {leaf.filter((a) => a.code !== fromCode && a.code !== toCode).map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px_auto]">
          <Field label="المبلغ"><input type="number" step="any" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
          <Field label="العملة">
            <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
              {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
            </select>
          </Field>
          <div className="flex items-end"><InlineCalcButton currentValue={amount} onResult={setAmount} /></div>
        </div>
        <div className="rounded bg-navy-50 px-2.5 py-1.5 text-xs font-bold text-navy-800">{tafqeet(numAmt, cur)}</div>
        <Field label="البيان">
          <div className="flex gap-1.5">
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="سبب التحويل أو رقم الإشعار…" className={inputCls} />
            <VoiceInputButton onText={(t) => setDesc((v) => (v ? `${v} ${t}` : t))} />
            <ReceiptCameraButton imageName={imgName} onPick={(n) => setImgName(n)} />
          </div>
        </Field>
      </div>
    </Modal>
  );
}
