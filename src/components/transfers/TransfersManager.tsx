"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Calculator, ClipboardPaste, Coins, Download, Eye, Printer, Repeat2, Search, Send } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { ReceiptCameraButton } from "@/components/modals/quick/QuickWidgets";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import { accountBalance, accountOriginalBalance, TYPE_LABEL } from "@/lib/accounting";
import type { EntryType } from "@/lib/demo-data";
import { CUR_CODES, CURRENCIES, fmtDate, fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";
import { downloadCsv } from "@/lib/reports";
import { parseRemittanceMessage, tafqeet } from "@/lib/tafqeet";

type Tab = "simple" | "remittance" | "fx";

/** محلّل حسابي آمن بدون eval أو Function */
function safeEvalSimpleMath(expr: string): number | null {
  const tokens = expr.replace(/\s+/g, "").match(/(\d+(?:\.\d+)?|\.\d+|[+\-*/()])/g);
  if (!tokens || tokens.join("") !== expr.replace(/\s+/g, "")) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  const parseExpr = (): number => {
    let val = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  };
  const parseTerm = (): number => {
    let val = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const op = tokens[pos++];
      const rhs = parseFactor();
      if (op === "/" && rhs === 0) return NaN;
      val = op === "*" ? val * rhs : val / rhs;
    }
    return val;
  };
  const parseFactor = (): number => {
    const t = peek();
    if (t === "(") {
      pos++;
      const v = parseExpr();
      if (tokens[pos++] !== ")") return NaN;
      return v;
    }
    if (t === "-") { pos++; return -parseFactor(); }
    if (t === "+") { pos++; return parseFactor(); }
    if (t !== undefined) { pos++; return Number(t); }
    return NaN;
  };
  const res = parseExpr();
  return pos === tokens.length && Number.isFinite(res) && res >= 0 ? round2(res) : null;
}

export function TransfersManager() {
  const { accounts, parties, entries, costCenters, rates, company, submitEntry, openModal, toast } = useApp();
  const [tab, setTab] = useState<Tab>("simple");
  const [errors, setErrors] = useState<string[]>([]);
  const [calcExpr, setCalcExpr] = useState("");
  const [showCalc, setShowCalc] = useState(false);

  const leafAccounts = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);
  const cashBanks = useMemo(
    () => leafAccounts.filter((a) => a.role === "cash" || a.role === "bank"),
    [leafAccounts],
  );
  const activeCostCenters = costCenters.filter((c) => c.active !== false);
  const activeParties = parties.filter((p) => p.active !== false);

  // Simple Entry state
  const [date, setDate] = useState(localISODate);
  const [fromAcc, setFromAcc] = useState("1101");
  const [toAcc, setToAcc] = useState("5208");
  const [amount, setAmount] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [costCenter, setCostCenter] = useState("");
  const [simpleAttach, setSimpleAttach] = useState("");
  const [desc, setDesc] = useState("");
  const [refNo, setRefNo] = useState("");

  // Remittance state
  const [pasteText, setPasteText] = useState("");
  const [remDir, setRemDir] = useState<"in" | "out">("in");
  const [remCash, setRemCash] = useState("1101");
  const [remCounter, setRemCounter] = useState("1121");
  const [remPartyId, setRemPartyId] = useState("");
  const [remAmount, setRemAmount] = useState("");
  const [remCommission, setRemCommission] = useState("0");
  const [remCur, setRemCur] = useState<CurCode>(company.baseCurrency);
  const [remSender, setRemSender] = useState("");
  const [remReceiver, setRemReceiver] = useState("");
  const [remCompany, setRemCompany] = useState("");
  const [remNo, setRemNo] = useState("");
  const [remAttach, setRemAttach] = useState("");
  const [remDesc, setRemDesc] = useState("");

  // FX Exchange state
  const [fxMode, setFxMode] = useState<"buy" | "sell">("buy");
  const [fxFromAcc, setFxFromAcc] = useState("1101");
  const [fxToAcc, setFxToAcc] = useState(cashBanks[1]?.code ?? "1111");
  const [fxFromCur, setFxFromCur] = useState<CurCode>("USD");
  const [fxToCur, setFxToCur] = useState<CurCode>(company.baseCurrency);
  const [fxFromRate, setFxFromRate] = useState(String(rates.USD));
  const [fxToRate, setFxToRate] = useState(String(rates[company.baseCurrency]));
  const [fxAmount, setFxAmount] = useState("");
  const [fxAttach, setFxAttach] = useState("");
  const [fxDesc, setFxDesc] = useState("");

  // Recent register filters
  const [regSearch, setRegSearch] = useState("");
  const [regType, setRegType] = useState<"all" | EntryType>("all");
  const [regFrom, setRegFrom] = useState("");
  const [regTo, setRegTo] = useState("");

  const fromBal = accountBalance(entries, fromAcc);
  const toBal = accountBalance(entries, toAcc);
  const fromAccObj = leafAccounts.find((a) => a.code === fromAcc);
  const curMismatch = Boolean(fromAccObj?.cur && fromAccObj.cur !== cur);

  const remCashObj = cashBanks.find((a) => a.code === remCash);
  const remCashCur = remCashObj?.cur ?? company.baseCurrency;
  const remCashOrigBal = accountOriginalBalance(entries, remCash, company.baseCurrency);

  const fxFromNum = Number(fxAmount) || 0;
  const fxRateFromNum = Number(fxFromRate) || rates[fxFromCur] || 1;
  const fxRateToNum = Number(fxToRate) || rates[fxToCur] || 1;
  const fxDealBase = round2(fxFromNum * fxRateFromNum);
  const fxToAmount = fxRateToNum > 0 ? round2(fxDealBase / fxRateToNum) : 0;
  const fxSysFromBase = round2(fxFromNum * (fxFromCur === company.baseCurrency ? 1 : rates[fxFromCur] || 1));
  const fxSysToBase = round2(fxToAmount * (fxToCur === company.baseCurrency ? 1 : rates[fxToCur] || 1));
  const fxDiff = round2(fxSysFromBase - fxSysToBase);

  const submitSimple = (saveMode: "post" | "draft") => {
    const val = round2(Number(amount) || 0);
    if (val <= 0) { setErrors(["أدخل مبلغاً أكبر من صفر."]); return; }
    if (!fromAcc || !toAcc || fromAcc === toAcc) { setErrors(["اختر حسابين مختلفين (من / إلى)."]); return; }
    const rate = cur === company.baseCurrency ? 1 : rates[cur] || 1;
    const ccSuffix = costCenter ? ` [${costCenter}]` : "";
    const text = (desc.trim() || `قيد بسيط${refNo.trim() ? ` (${refNo.trim()})` : ""}`) + ccSuffix;
    const res = submitEntry(
      {
        date,
        type: "manual",
        cur,
        rate,
        auto: false,
        refNo: refNo.trim() || undefined,
        attachment: simpleAttach || undefined,
        desc: text,
        lines: [
          { acc: toAcc, dr: val, cr: 0, memo: text },
          { acc: fromAcc, dr: 0, cr: val, memo: text },
        ],
      },
      saveMode,
    );
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]);
    setAmount("");
    setDesc("");
    setRefNo("");
    setSimpleAttach("");
    toast("success", saveMode === "post" ? "تم ترحيل القيد البسيط" : "تم حفظ القيد كمسودة", res.entry?.no);
  };

  const applyPaste = () => {
    const parsed = parseRemittanceMessage(pasteText);
    if (parsed.amount) setRemAmount(String(parsed.amount));
    if (parsed.currency) setRemCur(parsed.currency);
    if (parsed.refNo) setRemNo(parsed.refNo);
    if (parsed.sender) setRemSender(parsed.sender);
    if (parsed.receiver) setRemReceiver(parsed.receiver);
    if (parsed.company) setRemCompany(parsed.company);
    if (Object.keys(parsed).length === 0) toast("warn", "لم يُعثر على بيانات واضحة في النص الملصوق");
    else toast("success", "تم استخراج بيانات الحوالة من الرسالة");
  };

  const submitRemittance = () => {
    const val = round2(Number(remAmount) || 0);
    const comm = round2(Math.max(0, Number(remCommission) || 0));
    if (val <= 0) { setErrors(["أدخل مبلغ الحوالة."]); return; }
    const rate = remCur === company.baseCurrency ? 1 : rates[remCur] || 1;
    const partyObj = activeParties.find((p) => p.id === remPartyId);
    const summary = `حوالة ${remDir === "in" ? "واردة" : "صادرة"}${remNo ? ` #${remNo}` : ""}${remCompany ? ` عبر ${remCompany}` : ""}${partyObj ? ` — ${partyObj.name}` : ""}${remSender ? ` من ${remSender}` : ""}${remReceiver ? ` إلى ${remReceiver}` : ""}`;
    const descFinal = remDesc.trim() || summary;

    const lines =
      remDir === "in"
        ? [
            { acc: remCash, dr: round2(val - comm), cr: 0, memo: descFinal },
            ...(comm > 0 ? [{ acc: "5208", dr: comm, cr: 0, memo: `عمولة حوالة ${remNo}` }] : []),
            { acc: remCounter, dr: 0, cr: val, party: remPartyId || undefined, memo: descFinal },
          ]
        : [
            { acc: remCounter, dr: val, cr: 0, party: remPartyId || undefined, memo: descFinal },
            ...(comm > 0 ? [{ acc: "5208", dr: comm, cr: 0, memo: `عمولة حوالة ${remNo}` }] : []),
            { acc: remCash, dr: 0, cr: round2(val + comm), memo: descFinal },
          ];

    const res = submitEntry(
      {
        date,
        type: remDir === "in" ? "receipt" : "payment",
        cur: remCur,
        rate,
        auto: false,
        refNo: remNo.trim() || undefined,
        attachment: remAttach || undefined,
        desc: descFinal,
        lines,
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]);
    setRemAmount("");
    setRemCommission("0");
    setRemNo("");
    setRemDesc("");
    setRemAttach("");
    setPasteText("");
    toast("success", "تم ترحيل الحوالة بنجاح", res.entry?.no);
  };

  const submitFx = () => {
    if (fxFromNum <= 0 || fxToAmount <= 0) { setErrors(["أدخل المبلغ وسعري الصرف بشكل صحيح."]); return; }
    if (fxFromCur === fxToCur) { setErrors(["اختر عملتين مختلفتين للمصارفة."]); return; }
    if (!fxFromAcc || !fxToAcc || fxFromAcc === fxToAcc) {
      setErrors(["اختر حساب المصدر وحساب الوجهة بشكل مختلف."]);
      return;
    }
    const label = `${fxMode === "buy" ? "شراء" : "بيع"} ${fxFromNum} ${fxFromCur} ← ${fxToAmount} ${fxToCur} (${fxDesc.trim() || "صرف عملات"})`;
    const outDr = fxSysToBase;
    const inCr = fxSysFromBase;
    const diff = round2(inCr - outDr);
    const res = submitEntry(
      {
        date,
        type: "fx",
        cur: company.baseCurrency,
        rate: 1,
        auto: false,
        attachment: fxAttach || undefined,
        desc: label,
        lines: [
          { acc: fxToAcc, dr: outDr, cr: 0, memo: `${fxToAmount} ${fxToCur} (سعر ${fxRateToNum})` },
          ...(diff > 0.009 ? [{ acc: "5209", dr: diff, cr: 0, memo: "خسارة فرق صرف" }] : []),
          { acc: fxFromAcc, dr: 0, cr: inCr, memo: `${fxFromNum} ${fxFromCur} (سعر ${fxRateFromNum})` },
          ...(diff < -0.009 ? [{ acc: "4201", dr: 0, cr: Math.abs(diff), memo: "ربح فرق صرف" }] : []),
        ],
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]);
    setFxAmount("");
    setFxDesc("");
    setFxAttach("");
    toast("success", "تم تسجيل عملية صرف العملات وفروقها", res.entry?.no);
  };

  const recentOps = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return entries
      .filter((e) => ["manual", "fx", "receipt", "payment", "transfer"].includes(e.type))
      .filter((e) => (regType === "all" ? true : e.type === regType))
      .filter((e) => (!regFrom || e.date >= regFrom) && (!regTo || e.date <= regTo))
      .filter((e) => !q || `${e.no} ${e.desc} ${e.refNo ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no))
      .slice(0, 50);
  }, [entries, regType, regFrom, regTo, regSearch]);

  const exportOpsCsv = () => {
    downloadCsv(
      `transfers-operations-${localISODate()}`,
      ["التاريخ", "رقم القيد", "النوع", "البيان", "المرجع", "العملة", "المبلغ", "الحالة"],
      recentOps.map((e) => [
        e.date,
        e.no,
        TYPE_LABEL[e.type],
        e.desc,
        e.refNo ?? "",
        e.cur,
        round2(e.lines.reduce((s, l) => s + l.dr, 0)),
        e.reversedBy ? "معكوس" : e.status === "draft" ? "مسودة" : "مرحّل",
      ]),
    );
  };

  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">القيد البسيط والحوالات وصرف العملات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">القيد البسيط والحوالات وصرف العملات</h1>
          <p className="text-xs text-muted">تنفيذ القيود الثنائية السريعة، واستخراج الحوالات وربطها بكشف الطرف، ومصارفة العملات مع فروق الصرف.</p>
        </div>
        <div className="w-44 shrink-0">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} aria-label="التاريخ" />
        </div>
      </header>

      <div role="tablist" className="flex flex-wrap gap-1.5 rounded-lg border border-line bg-white p-1">
        {([
          ["simple", "قيد بسيط (من / إلى)", <ArrowLeftRight key="a" size={15} />],
          ["remittance", "حوالة جديدة", <Send key="b" size={15} />],
          ["fx", "صرف عملات", <Coins key="c" size={15} />],
        ] as const).map(([k, l, ic]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setErrors([]); }}
            className={`flex min-w-36 flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold ${tab === k ? "bg-accent text-accent-ink" : "text-navy-800 hover:bg-surface-2"}`}>
            {ic}{l}
          </button>
        ))}
      </div>

      <ErrorList errors={errors} />

      {tab === "simple" && (
        <Panel title="قيد بسيط بين حسابين" icon={<ArrowLeftRight size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
            <div className="space-y-2 rounded-lg border border-line bg-slate-50 p-3">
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
            <div className="space-y-2 rounded-lg border border-line bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-navy-900">إلى حساب (مدين)</span>
                <Badge tone="amber">الرصيد: {fmtMoney(toBal, company.baseCurrency)}</Badge>
              </div>
              <select value={toAcc} onChange={(e) => setToAcc(e.target.value)} className={inputCls}>
                {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </div>
          </div>

          {curMismatch && (
            <div className="rounded-md bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
              تنبيه: عملة القيد ({cur}) تختلف عن عملة الحساب المصدر ({fromAccObj?.cur}). يُرجى التحقق من سعر الصرف.
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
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
            <Field label="رقم المرجع">
              <input value={refNo} onChange={(e) => setRefNo(e.target.value)} className={inputCls} dir="ltr" placeholder="اختياري" />
            </Field>
            {activeCostCenters.length > 0 && (
              <Field label="مركز التكلفة">
                <select value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className={inputCls}>
                  <option value="">بدون</option>
                  {activeCostCenters.map((c) => <option key={c.id} value={c.name}>{c.code} - {c.name}</option>)}
                </select>
              </Field>
            )}
          </div>

          {showCalc && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/30 bg-blue-soft p-2.5">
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

          <div className="flex flex-wrap items-end gap-2.5">
            <Field label="البيان / التفاصيل" className="min-w-52 flex-1">
              <input value={desc} onChange={(e) => setDesc(e.target.value)} className={inputCls} placeholder="وصف العملية المالية" />
            </Field>
            <ReceiptCameraButton imageName={simpleAttach} onPick={(n) => setSimpleAttach(n ?? "")} />
          </div>

          <div className="flex justify-end gap-2">
            <Btn onClick={() => submitSimple("draft")}>حفظ كمسودة</Btn>
            <Btn variant="primary" onClick={() => submitSimple("post")}>حفظ وترحيل القيد</Btn>
          </div>
        </Panel>
      )}

      {tab === "remittance" && (
        <Panel title="تسجيل حوالة مالية جديدة" icon={<Send size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="space-y-2 rounded-lg border border-accent/30 bg-blue-soft p-3">
            <div className="text-xs font-bold text-blue-mid">لصق رسالة حوالة وتعبئة الحقول تلقائياً</div>
            <textarea rows={2} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className={`${inputCls} h-auto bg-white py-2`} placeholder="الصق نص رسالة SMS أو واتساب الحوالة هنا…" />
            <Btn size="sm" onClick={applyPaste}><ClipboardPaste size={14} /> استخراج وتعبئة البيانات</Btn>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <Btn size="sm" variant={remDir === "in" ? "primary" : "ghost"} onClick={() => setRemDir("in")}>حوالة واردة (قبض)</Btn>
              <Btn size="sm" variant={remDir === "out" ? "primary" : "ghost"} onClick={() => setRemDir("out")}>حوالة صادرة (صرف)</Btn>
            </div>
            <Badge tone="amber">رصيد الصندوق ({remCashCur}): {fmtMoney(remCashOrigBal, remCashCur)}</Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="الصندوق / البنك">
              <select value={remCash} onChange={(e) => setRemCash(e.target.value)} className={inputCls}>
                {cashBanks.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name} ({a.cur ?? company.baseCurrency})</option>)}
              </select>
            </Field>
            <Field label="الحساب المقابل">
              <select value={remCounter} onChange={(e) => setRemCounter(e.target.value)} className={inputCls}>
                {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </Field>
            <Field label="ربط بعميل / مورد (لكشف الحساب)">
              <select value={remPartyId} onChange={(e) => setRemPartyId(e.target.value)} className={inputCls}>
                <option value="">بدون طرف محدد</option>
                {activeParties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.kind === "customer" ? "عميل" : "مورد"})</option>)}
              </select>
            </Field>
            <Field label="العملة">
              <select value={remCur} onChange={(e) => setRemCur(e.target.value as CurCode)} className={inputCls}>
                {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
              </select>
            </Field>
            <Field label="مبلغ الحوالة"><input type="number" step="any" min="0" value={remAmount} onChange={(e) => setRemAmount(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
            <Field label="العمولة"><input type="number" step="any" min="0" value={remCommission} onChange={(e) => setRemCommission(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="شركة التحويل"><input value={remCompany} onChange={(e) => setRemCompany(e.target.value)} className={inputCls} placeholder="النجم / الكريمي / …" /></Field>
            <Field label="رقم الحوالة"><input dir="ltr" value={remNo} onChange={(e) => setRemNo(e.target.value)} className={inputCls} /></Field>
            <Field label="اسم المرسل"><input value={remSender} onChange={(e) => setRemSender(e.target.value)} className={inputCls} /></Field>
            <Field label="اسم المستلم"><input value={remReceiver} onChange={(e) => setRemReceiver(e.target.value)} className={inputCls} /></Field>
            <Field label="البيان" className="sm:col-span-2"><input value={remDesc} onChange={(e) => setRemDesc(e.target.value)} className={inputCls} placeholder="ملاحظات الحوالة" /></Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900">
            <span>التفقيط: {tafqeet(Number(remAmount) || 0, remCur)}</span>
            <ReceiptCameraButton imageName={remAttach} onPick={(n) => setRemAttach(n ?? "")} />
          </div>

          <div className="flex justify-end">
            <Btn variant="primary" onClick={submitRemittance}>حفظ وترحيل الحوالة</Btn>
          </div>
        </Panel>
      )}

      {tab === "fx" && (
        <Panel title="عملية صرف ومصارفة عملات (مع فروق الصرف)" icon={<Coins size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Btn size="sm" variant={fxMode === "buy" ? "primary" : "ghost"} onClick={() => setFxMode("buy")}>شراء عملة</Btn>
            <Btn size="sm" variant={fxMode === "sell" ? "primary" : "ghost"} onClick={() => setFxMode("sell")}>بيع عملة</Btn>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="من حساب / صندوق (المُسلَّم - دائن)">
              <select value={fxFromAcc} onChange={(e) => setFxFromAcc(e.target.value)} className={inputCls}>
                {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}{a.cur ? ` (${a.cur})` : ""}</option>)}
              </select>
            </Field>
            <Field label="إلى حساب / صندوق (المُستلَم - مدين)">
              <select value={fxToAcc} onChange={(e) => setFxToAcc(e.target.value)} className={inputCls}>
                {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}{a.cur ? ` (${a.cur})` : ""}</option>)}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-2.5 rounded-lg border border-line bg-slate-50 p-3">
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

            <div className="space-y-2.5 rounded-lg border border-line bg-navy-50/60 p-3">
              <div className="text-xs font-bold text-navy-900">إلى عملة (المبلغ المقابل)</div>
              <div className="grid grid-cols-2 gap-2">
                <select value={fxToCur} onChange={(e) => { const c = e.target.value as CurCode; setFxToCur(c); setFxToRate(String(rates[c])); }} className={inputCls}>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
                </select>
                <input type="number" step="any" value={fxToRate} onChange={(e) => setFxToRate(e.target.value)} className={`${inputCls} num`} placeholder="سعر الصرف" />
              </div>
              <div className="num rounded-md border border-line bg-white px-3 py-2 text-base font-extrabold text-navy-900">{fmtMoney(fxToAmount, fxToCur)}</div>
              <div className="text-[11px] font-semibold text-muted">{tafqeet(fxToAmount, fxToCur)}</div>
            </div>
          </div>

          {Math.abs(fxDiff) > 0.01 && (
            <div className={`rounded-md px-3 py-2 text-xs font-bold ${fxDiff > 0 ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok"}`}>
              فرق سعر الصرف مقارنة بسعر النظام: <b className="num">{fmtMoney(Math.abs(fxDiff), company.baseCurrency)}</b> ({fxDiff > 0 ? "خسارة تُسجّل في 5209" : "ربح يُسجّل في 4201"})
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2.5">
            <Field label="البيان" className="min-w-52 flex-1">
              <input value={fxDesc} onChange={(e) => setFxDesc(e.target.value)} className={inputCls} placeholder="تفاصيل عملية المصارفة" />
            </Field>
            <ReceiptCameraButton imageName={fxAttach} onPick={(n) => setFxAttach(n ?? "")} />
            <Btn variant="primary" onClick={submitFx}>حفظ عملية صرف العملات</Btn>
          </div>
        </Panel>
      )}

      {/* سجل أحدث العمليات */}
      <Panel
        title={`سجل أحدث العمليات (${recentOps.length})`}
        actions={
          <div className="no-print flex flex-wrap gap-1.5">
            <Btn size="sm" onClick={exportOpsCsv} disabled={recentOps.length === 0}><Download size={14} /> تصدير CSV</Btn>
            <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
          </div>
        }
      >
        <div className="print-only border-b-2 border-accent p-3 text-center">
          <div className="text-base font-extrabold">{company.name} — سجل القيود البسيطة والحوالات وصرف العملات</div>
          <div className="text-[11px] text-muted">عدد العمليات: {recentOps.length}</div>
        </div>
        <div className="no-print grid grid-cols-1 gap-2 border-b border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={regSearch} onChange={(e) => setRegSearch(e.target.value)} placeholder="بحث برقم القيد أو البيان…" className="h-9 w-full rounded-md border border-line bg-paper pe-3 ps-8 text-xs" />
          </div>
          <select value={regType} onChange={(e) => setRegType(e.target.value as "all" | EntryType)} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
            <option value="all">كل الأنواع</option>
            <option value="manual">قيد بسيط/يدوي</option>
            <option value="receipt">قبض / حوالة واردة</option>
            <option value="payment">صرف / حوالة صادرة</option>
            <option value="transfer">تحويل</option>
            <option value="fx">صرف عملات</option>
          </select>
          <input type="date" value={regFrom} onChange={(e) => setRegFrom(e.target.value)} aria-label="من تاريخ" className="h-9 rounded-md border border-line bg-white px-2 text-xs" />
          <input type="date" value={regTo} onChange={(e) => setRegTo(e.target.value)} aria-label="إلى تاريخ" className="h-9 rounded-md border border-line bg-white px-2 text-xs" />
        </div>

        <div className="hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[680px] text-xs">
            <thead className="bg-navy-50 font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">التاريخ</th>
                <th className="px-3 py-2 text-start">القيد</th>
                <th className="px-3 py-2 text-start">النوع</th>
                <th className="px-3 py-2 text-start">البيان</th>
                <th className="px-3 py-2 text-end">المبلغ</th>
                <th className="px-3 py-2 text-center">عرض</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {recentOps.map((e) => {
                const totalDr = round2(e.lines.reduce((s, l) => s + l.dr, 0));
                return (
                  <tr key={e.id} className="hover:bg-blue-soft/30">
                    <td className="num px-3 py-2">{fmtDate(e.date)}</td>
                    <td className="num px-3 py-2 font-mono font-bold text-blue-mid" dir="ltr">{e.no}</td>
                    <td className="px-3 py-2"><Badge tone={e.status === "draft" ? "amber" : "navy"}>{e.status === "draft" ? "مسودة" : TYPE_LABEL[e.type]}</Badge></td>
                    <td className="max-w-xs truncate px-3 py-2">{e.desc}</td>
                    <td className="num px-3 py-2 text-end font-bold">{fmtMoney(totalDr, e.cur)}</td>
                    <td className="px-3 py-2 text-center">
                      <button type="button" onClick={() => openModal({ kind: "entry", id: e.id })} className="rounded p-1.5 text-blue-mid hover:bg-blue-soft"><Eye size={14} /></button>
                    </td>
                  </tr>
                );
              })}
              {recentOps.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted">لا توجد عمليات مطابقة.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-line md:hidden">
          {recentOps.map((e) => {
            const totalDr = round2(e.lines.reduce((s, l) => s + l.dr, 0));
            return (
              <button key={e.id} type="button" onClick={() => openModal({ kind: "entry", id: e.id })} className="block w-full space-y-1 p-3.5 text-start text-xs hover:bg-paper">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-blue-mid" dir="ltr">{e.no}</span>
                  <Badge tone={e.status === "draft" ? "amber" : "navy"}>{e.status === "draft" ? "مسودة" : TYPE_LABEL[e.type]}</Badge>
                </div>
                <div className="truncate font-semibold text-navy-900">{e.desc}</div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted">{fmtDate(e.date)}</span>
                  <span className="num font-bold">{fmtMoney(totalDr, e.cur)}</span>
                </div>
              </button>
            );
          })}
          {recentOps.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد عمليات مطابقة.</div>}
        </div>
      </Panel>
    </div>
  );
}
