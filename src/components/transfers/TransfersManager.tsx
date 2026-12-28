"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Calculator, ClipboardPaste, Coins, Repeat2, Send } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import { accountBalance } from "@/lib/accounting";
import { CURRENCIES, CUR_CODES, fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";
import { parseRemittanceMessage, tafqeet } from "@/lib/tafqeet";

type Tab = "simple" | "remittance" | "fx";

function safeEvalSimpleMath(expr: string): number | null {
  const cleaned = expr.replace(/[^0-9+\-*/().\s]/g, "").trim();
  if (!cleaned) return null;
  try {
    const val = Function(`"use strict"; return (${cleaned});`)() as unknown;
    return typeof val === "number" && Number.isFinite(val) && val >= 0 ? round2(val) : null;
  } catch {
    return null;
  }
}

export function TransfersManager() {
  const { accounts, entries, rates, company, submitEntry, toast } = useApp();
  const [tab, setTab] = useState<Tab>("simple");
  const [errors, setErrors] = useState<string[]>([]);
  const [calcExpr, setCalcExpr] = useState("");
  const [showCalc, setShowCalc] = useState(false);

  const leafAccounts = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);
  const cashBanks = useMemo(
    () => leafAccounts.filter((a) => a.role === "cash" || a.role === "bank"),
    [leafAccounts],
  );

  // Simple Entry state
  const [date, setDate] = useState(localISODate());
  const [fromAcc, setFromAcc] = useState("1101");
  const [toAcc, setToAcc] = useState("5208");
  const [amount, setAmount] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [desc, setDesc] = useState("");
  const [refNo, setRefNo] = useState("");

  // Remittance state
  const [pasteText, setPasteText] = useState("");
  const [remDir, setRemDir] = useState<"in" | "out">("in");
  const [remCash, setRemCash] = useState("1101");
  const [remCounter, setRemCounter] = useState("1121");
  const [remAmount, setRemAmount] = useState("");
  const [remCommission, setRemCommission] = useState("0");
  const [remCur, setRemCur] = useState<CurCode>(company.baseCurrency);
  const [remSender, setRemSender] = useState("");
  const [remReceiver, setRemReceiver] = useState("");
  const [remCompany, setRemCompany] = useState("");
  const [remNo, setRemNo] = useState("");
  const [remDesc, setRemDesc] = useState("");

  // FX Exchange state
  const [fxMode, setFxMode] = useState<"buy" | "sell">("buy");
  const [fxTarget, setFxTarget] = useState<"cash" | "account">("cash");
  const [fxAcc, setFxAcc] = useState("1101");
  const [fxFromCur, setFxFromCur] = useState<CurCode>("USD");
  const [fxToCur, setFxToCur] = useState<CurCode>(company.baseCurrency);
  const [fxFromRate, setFxFromRate] = useState(String(rates.USD));
  const [fxToRate, setFxToRate] = useState(String(rates[company.baseCurrency]));
  const [fxAmount, setFxAmount] = useState("");
  const [fxDesc, setFxDesc] = useState("");

  const fromBal = accountBalance(entries, fromAcc);
  const toBal = accountBalance(entries, toAcc);
  const remCashBal = accountBalance(entries, remCash);

  const fxFromNum = Number(fxAmount) || 0;
  const fxRateFromNum = Number(fxFromRate) || rates[fxFromCur] || 1;
  const fxRateToNum = Number(fxToRate) || rates[fxToCur] || 1;
  const fxBaseValue = fxFromNum * fxRateFromNum;
  const fxToAmount = fxRateToNum > 0 ? round2(fxBaseValue / fxRateToNum) : 0;

  const submitSimple = () => {
    const val = round2(Number(amount) || 0);
    if (val <= 0) { setErrors(["أدخل مبلغاً أكبر من صفر."]); return; }
    if (!fromAcc || !toAcc || fromAcc === toAcc) { setErrors(["اختر حسابين مختلفين (من / إلى)."]); return; }
    const rate = cur === company.baseCurrency ? 1 : rates[cur];
    const text = desc.trim() || `قيد بسيط${refNo.trim() ? ` (${refNo.trim()})` : ""}`;
    const res = submitEntry(
      {
        date,
        type: "manual",
        cur,
        rate,
        auto: false,
        desc: text,
        lines: [
          { acc: toAcc, dr: val, cr: 0, memo: text },
          { acc: fromAcc, dr: 0, cr: val, memo: text },
        ],
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]);
    setAmount("");
    setDesc("");
    setRefNo("");
    toast("success", "تم ترحيل القيد البسيط", res.entry?.no);
  };

  const applyPaste = () => {
    const parsed = parseRemittanceMessage(pasteText);
    if (parsed.amount) setRemAmount(String(parsed.amount));
    if (parsed.currency) setRemCur(parsed.currency);
    if (parsed.refNo) setRemNo(parsed.refNo);
    if (parsed.sender) setRemSender(parsed.sender);
    if (parsed.receiver) setRemReceiver(parsed.receiver);
    if (parsed.company) setRemCompany(parsed.company);
    if (Object.keys(parsed).length === 0) {
      toast("warn", "لم يُعثر على بيانات واضحة في النص الملصوق");
    } else {
      toast("success", "تم استخراج بيانات الحوالة من الرسالة");
    }
  };

  const submitRemittance = () => {
    const val = round2(Number(remAmount) || 0);
    const comm = round2(Math.max(0, Number(remCommission) || 0));
    if (val <= 0) { setErrors(["أدخل مبلغ الحوالة."]); return; }
    const rate = remCur === company.baseCurrency ? 1 : rates[remCur];
    const summary = `حوالة ${remDir === "in" ? "واردة" : "صادرة"}${remNo ? ` #${remNo}` : ""}${remCompany ? ` عبر ${remCompany}` : ""}${remSender ? ` من ${remSender}` : ""}${remReceiver ? ` إلى ${remReceiver}` : ""}`;
    const descFinal = remDesc.trim() || summary;

    const lines =
      remDir === "in"
        ? [
            { acc: remCash, dr: round2(val - comm), cr: 0, memo: descFinal },
            ...(comm > 0 ? [{ acc: "5208", dr: comm, cr: 0, memo: `عمولة حوالة ${remNo}` }] : []),
            { acc: remCounter, dr: 0, cr: val, memo: descFinal },
          ]
        : [
            { acc: remCounter, dr: val, cr: 0, memo: descFinal },
            ...(comm > 0 ? [{ acc: "5208", dr: comm, cr: 0, memo: `عمولة حوالة ${remNo}` }] : []),
            { acc: remCash, dr: 0, cr: round2(val + comm), memo: descFinal },
          ];

    const res = submitEntry({ date, type: remDir === "in" ? "receipt" : "payment", cur: remCur, rate, auto: false, desc: descFinal, lines }, "post");
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]);
    setRemAmount("");
    setRemCommission("0");
    setRemNo("");
    setRemDesc("");
    setPasteText("");
    toast("success", "تم ترحيل الحوالة بنجاح", res.entry?.no);
  };

  const submitFx = () => {
    if (fxFromNum <= 0 || fxToAmount <= 0) { setErrors(["أدخل المبلغ وسعري الصرف بشكل صحيح."]); return; }
    if (fxFromCur === fxToCur) { setErrors(["اختر عملتين مختلفتين للمصارفة."]); return; }
    const baseAmt = round2(fxBaseValue);
    const counterpart = fxTarget === "cash" ? (cashBanks[0]?.code ?? "1101") : fxAcc;
    const label = `${fxMode === "buy" ? "شراء" : "بيع"} ${fxFromNum} ${fxFromCur} ← ${fxToAmount} ${fxToCur} (${fxDesc.trim() || "صرف عملات"})`;
    const res = submitEntry(
      {
        date,
        type: "fx",
        cur: company.baseCurrency,
        rate: 1,
        auto: false,
        desc: label,
        lines:
          fxMode === "buy"
            ? [
                { acc: fxAcc, dr: baseAmt, cr: 0, memo: label },
                { acc: counterpart === fxAcc ? "1111" : counterpart, dr: 0, cr: baseAmt, memo: label },
              ]
            : [
                { acc: counterpart === fxAcc ? "1111" : counterpart, dr: baseAmt, cr: 0, memo: label },
                { acc: fxAcc, dr: 0, cr: baseAmt, memo: label },
              ],
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]);
    setFxAmount("");
    setFxDesc("");
    toast("success", "تم تسجيل عملية صرف العملات", res.entry?.no);
  };

  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">القيد البسيط والحوالات وصرف العملات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">القيد البسيط والحوالات وصرف العملات</h1>
          <p className="text-xs text-muted">تنفيذ القيود الثنائية السريعة مع التفقيط النصي، واستخراج الحوالات من الرسائل، ومصارفة العملات.</p>
        </div>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-44`} aria-label="التاريخ" />
      </header>

      <div role="tablist" className="flex flex-wrap gap-1.5 rounded-lg border border-line bg-white p-1">
        {([
          ["simple", "قيد بسيط (من / إلى)", <ArrowLeftRight key="a" size={15} />],
          ["remittance", "حوالة جديدة", <Send key="b" size={15} />],
          ["fx", "صرف عملات", <Coins key="c" size={15} />],
        ] as const).map(([k, l, ic]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setErrors([]); }}
            className={`flex flex-1 min-w-36 items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold ${tab === k ? "bg-navy-800 text-white" : "text-navy-800 hover:bg-navy-50"}`}>
            {ic}{l}
          </button>
        ))}
      </div>

      <ErrorList errors={errors} />

      {tab === "simple" && (
        <Panel title="قيد بسيط بين حسابين" icon={<ArrowLeftRight size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr] items-center">
            <div className="rounded-lg border border-line bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-navy-900">من حساب (دائن)</span>
                <Badge tone="amber">الرصيد: {fmtMoney(fromBal, company.baseCurrency)}</Badge>
              </div>
              <select value={fromAcc} onChange={(e) => setFromAcc(e.target.value)} className={inputCls}>
                {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <Btn size="sm" variant="ghost" aria-label="عكس الحسابين" onClick={() => { const t = fromAcc; setFromAcc(toAcc); setToAcc(t); }} className="mx-auto">
              <Repeat2 size={18} className="text-blue-mid" />
            </Btn>
            <div className="rounded-lg border border-line bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-navy-900">إلى حساب (مدين)</span>
                <Badge tone="amber">الرصيد: {fmtMoney(toBal, company.baseCurrency)}</Badge>
              </div>
              <select value={toAcc} onChange={(e) => setToAcc(e.target.value)} className={inputCls}>
                {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="المبلغ">
              <div className="flex gap-1.5">
                <input type="number" step="any" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} num font-bold`} placeholder="0.00" />
                <Btn size="sm" variant="ghost" onClick={() => setShowCalc((v) => !v)} title="حاسبة سريعة"><Calculator size={16} /></Btn>
              </div>
            </Field>
            <Field label="العملة">
              <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
                {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
              </select>
            </Field>
            <Field label="رقم المستند / المرجع">
              <input value={refNo} onChange={(e) => setRefNo(e.target.value)} className={inputCls} dir="ltr" placeholder="اختياري" />
            </Field>
          </div>

          {showCalc && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-soft p-2.5">
              <input dir="ltr" value={calcExpr} onChange={(e) => setCalcExpr(e.target.value)} placeholder="مثال: 1500*3 + 250" className={`${inputCls} max-w-xs bg-white`} />
              <Btn size="sm" variant="primary" onClick={() => {
                const v = safeEvalSimpleMath(calcExpr);
                if (v !== null) { setAmount(String(v)); setShowCalc(false); }
                else toast("warn", "تعبير حسابي غير صالح");
              }}>تطبيق النتيجة</Btn>
            </div>
          )}

          <div className="rounded-md border border-line bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900">
            التفقيط: {tafqeet(Number(amount) || 0, cur)}
          </div>

          <Field label="البيان / التفاصيل">
            <input value={desc} onChange={(e) => setDesc(e.target.value)} className={inputCls} placeholder="وصف العملية المالية" />
          </Field>

          <div className="flex justify-end gap-2">
            <Btn variant="primary" onClick={submitSimple}>حفظ وترحيل القيد</Btn>
          </div>
        </Panel>
      )}

      {tab === "remittance" && (
        <Panel title="تسجيل حوالة مالية جديدة" icon={<Send size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="rounded-lg border border-blue-200 bg-blue-soft p-3 space-y-2">
            <div className="text-xs font-bold text-blue-mid">لصق رسالة حوالة وتعبئة الحقول تلقائياً</div>
            <textarea rows={2} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className={`${inputCls} h-auto py-2 bg-white`} placeholder="الصق نص رسالة SMS أو واتساب الحوالة هنا…" />
            <Btn size="sm" onClick={applyPaste}><ClipboardPaste size={14} /> استخراج وتعبئة البيانات</Btn>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <Btn size="sm" variant={remDir === "in" ? "primary" : "ghost"} onClick={() => setRemDir("in")}>حوالة واردة (قبض)</Btn>
              <Btn size="sm" variant={remDir === "out" ? "primary" : "ghost"} onClick={() => setRemDir("out")}>حوالة صادرة (صرف)</Btn>
            </div>
            <Badge tone="amber">رصيد الصندوق: {fmtMoney(remCashBal, company.baseCurrency)}</Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="الصندوق / البنك">
              <select value={remCash} onChange={(e) => setRemCash(e.target.value)} className={inputCls}>
                {cashBanks.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </Field>
            <Field label="الحساب المقابل">
              <select value={remCounter} onChange={(e) => setRemCounter(e.target.value)} className={inputCls}>
                {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </Field>
            <Field label="مبلغ الحوالة"><input type="number" step="any" min="0" value={remAmount} onChange={(e) => setRemAmount(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
            <Field label="العمولة"><input type="number" step="any" min="0" value={remCommission} onChange={(e) => setRemCommission(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="العملة">
              <select value={remCur} onChange={(e) => setRemCur(e.target.value as CurCode)} className={inputCls}>
                {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
              </select>
            </Field>
            <Field label="شركة التحويل"><input value={remCompany} onChange={(e) => setRemCompany(e.target.value)} className={inputCls} placeholder="النجم / الكريمي / …" /></Field>
            <Field label="رقم الحوالة"><input dir="ltr" value={remNo} onChange={(e) => setRemNo(e.target.value)} className={inputCls} /></Field>
            <Field label="اسم المرسل"><input value={remSender} onChange={(e) => setRemSender(e.target.value)} className={inputCls} /></Field>
            <Field label="اسم المستلم"><input value={remReceiver} onChange={(e) => setRemReceiver(e.target.value)} className={inputCls} /></Field>
            <Field label="البيان" className="sm:col-span-3"><input value={remDesc} onChange={(e) => setRemDesc(e.target.value)} className={inputCls} placeholder="ملاحظات الحوالة" /></Field>
          </div>

          <div className="rounded-md border border-line bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900">
            التفقيط: {tafqeet(Number(remAmount) || 0, remCur)}
          </div>

          <div className="flex justify-end">
            <Btn variant="primary" onClick={submitRemittance}>حفظ وترحيل الحوالة</Btn>
          </div>
        </Panel>
      )}

      {tab === "fx" && (
        <Panel title="عملية صرف ومصارفة عملات" icon={<Coins size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Btn size="sm" variant={fxMode === "buy" ? "primary" : "ghost"} onClick={() => setFxMode("buy")}>شراء عملة</Btn>
            <Btn size="sm" variant={fxMode === "sell" ? "primary" : "ghost"} onClick={() => setFxMode("sell")}>بيع عملة</Btn>
            <span className="mx-2 h-6 w-px bg-line self-center" />
            <Btn size="sm" variant={fxTarget === "cash" ? "primary" : "ghost"} onClick={() => setFxTarget("cash")}>مصارفة نقدية بالصندوق</Btn>
            <Btn size="sm" variant={fxTarget === "account" ? "primary" : "ghost"} onClick={() => setFxTarget("account")}>مصارفة في حساب عميل</Btn>
          </div>

          <Field label="الحساب / الصندوق المستهدف">
            <select value={fxAcc} onChange={(e) => setFxAcc(e.target.value)} className={inputCls}>
              {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
            </select>
          </Field>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-line bg-slate-50 p-3 space-y-2.5">
              <div className="text-xs font-bold text-navy-900">من عملة</div>
              <div className="grid grid-cols-2 gap-2">
                <select value={fxFromCur} onChange={(e) => { const c = e.target.value as CurCode; setFxFromCur(c); setFxFromRate(String(rates[c])); }} className={inputCls}>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
                </select>
                <input type="number" step="any" value={fxFromRate} onChange={(e) => setFxFromRate(e.target.value)} className={`${inputCls} num`} placeholder="سعر الصرف" />
              </div>
              <input type="number" step="any" min="0" value={fxAmount} onChange={(e) => setFxAmount(e.target.value)} className={`${inputCls} num font-bold`} placeholder="المبلغ" />
              <div className="text-[11px] font-semibold text-muted">{tafqeet(fxFromNum, fxFromCur)}</div>
            </div>

            <div className="rounded-lg border border-line bg-navy-50/60 p-3 space-y-2.5">
              <div className="text-xs font-bold text-navy-900">إلى عملة (المبلغ المقابل)</div>
              <div className="grid grid-cols-2 gap-2">
                <select value={fxToCur} onChange={(e) => { const c = e.target.value as CurCode; setFxToCur(c); setFxToRate(String(rates[c])); }} className={inputCls}>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
                </select>
                <input type="number" step="any" value={fxToRate} onChange={(e) => setFxToRate(e.target.value)} className={`${inputCls} num`} placeholder="سعر الصرف" />
              </div>
              <div className="rounded-md border border-line bg-white px-3 py-2 text-base font-extrabold num text-navy-900">{fmtMoney(fxToAmount, fxToCur)}</div>
              <div className="text-[11px] font-semibold text-muted">{tafqeet(fxToAmount, fxToCur)}</div>
            </div>
          </div>

          <Field label="البيان"><input value={fxDesc} onChange={(e) => setFxDesc(e.target.value)} className={inputCls} placeholder="تفاصيل عملية المصارفة" /></Field>
          <div className="flex justify-end">
            <Btn variant="primary" onClick={submitFx}>حفظ عملية صرف العملات</Btn>
          </div>
        </Panel>
      )}
    </div>
  );
}
