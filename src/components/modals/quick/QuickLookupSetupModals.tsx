"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck, Coins, Landmark, Plus, Ruler, Search } from "lucide-react";
import { useApp } from "../../AppProvider";
import { Btn, ErrorList, Field, Modal, inputCls } from "../../ui/ui";
import { CURRENCIES, CUR_CODES, localISODate, type CurCode } from "@/lib/format";
import { loadMeteringAccounts, loadStocktakes, saveStocktakes, type StocktakeSession } from "@/lib/extra-modules-store";
import { itemWarehouseBalance } from "@/lib/inventory";
import {
  CURRENCY_PRESETS,
  isSupportedBaseCur,
  loadCustomCurrencies,
  saveCustomCurrencies,
  saveDefaultCashAccount,
  savePendingPreAction,
} from "@/lib/quick-forms-store";
import { HelpToggle } from "./QuickWidgets";

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

/** نافذة كشف حساب سريع */
export function StatementLookupModal() {
  const router = useRouter();
  const { parties, accounts, closeModal, openModal, toast } = useApp();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const partyOpts = parties
      .filter((p) => p.active !== false)
      .map((p) => ({ id: `party:${p.id}`, label: `[${p.kind === "customer" ? "عميل" : "مورد"}] ${p.name}`, search: `${p.name} ${p.phone} ${p.city}`.toLowerCase() }));
    const accOpts = accounts
      .filter((a) => a.leaf)
      .map((a) => ({ id: `acc:${a.code}`, label: `[حساب ${a.code}] ${a.name}`, search: `${a.code} ${a.name}`.toLowerCase() }));
    const all = [...partyOpts, ...accOpts];
    return q ? all.filter((o) => o.search.includes(q)) : all;
  }, [parties, accounts, query]);

  const confirm = () => {
    const pick = selected || options[0]?.id;
    if (!pick) { toast("warn", "اختر حساباً أو عميلاً لعرض الكشف"); return; }
    if (pick.startsWith("party:")) {
      savePendingPreAction("statement-party", pick.slice(6));
      closeModal();
      router.push("/parties");
    } else {
      savePendingPreAction("statement-acc", pick.slice(4));
      closeModal();
      router.push("/reports");
    }
  };

  return (
    <Modal title="كشف حساب سريع" subtitle="ابحث عن أي عميل أو مورد أو حساب لعرض كشفه فوراً" size="sm" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={confirm}><Search size={14} /> موافق</Btn></div>}>
      <div className="space-y-3">
        <Field label="بحث نصي فوري">
          <input value={query} onChange={(e) => setQuery(e.target.value)} autoFocus placeholder="اكتب اسم العميل أو رمز الحساب…" className={inputCls} />
        </Field>
        <Field label="اختر الحساب">
          <div className="flex gap-1.5">
            <select value={selected || options[0]?.id || ""} onChange={(e) => setSelected(e.target.value)} className={inputCls}>
              {options.length === 0 ? <option value="">لا توجد نتائج مطابقة</option> : options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <button type="button" title="إضافة حساب جديد" aria-label="إضافة حساب جديد"
              onClick={() => openModal({ kind: "quick-account", defaultKind: "customer" })}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-navy-800 text-white hover:bg-navy-700">
              <Plus size={17} />
            </button>
          </div>
        </Field>
      </div>
    </Modal>
  );
}

/** نافذة جلسة جرد جديدة */
export function NewStocktakeModal() {
  const router = useRouter();
  const { activeCompanyId, warehouses, items, entries, closeModal, toast } = useApp();
  const activeWh = warehouses.filter((w) => w.active);
  const [warehouseId, setWarehouseId] = useState(activeWh[0]?.id ?? "");
  const [mode, setMode] = useState<"summary" | "expiry">("summary");
  const [blind, setBlind] = useState(true);
  const [name, setName] = useState(`جلسة جرد ${localISODate()}`);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const start = () => {
    if (!warehouseId) { setErrors(["اختر المخزن المراد جرده."]); return; }
    if (!name.trim()) { setErrors(["أدخل اسم جلسة الجرد."]); return; }
    const existing = loadStocktakes(activeCompanyId);
    const rows = items.filter((i) => i.active !== false).map((i) => {
      const bookQty = itemWarehouseBalance(entries, items, warehouses, i.code, warehouseId);
      return { itemCode: i.code, itemName: i.name, unit: i.unit, bookQty, countedQty: 0, cost: i.cost };
    });
    const session: StocktakeSession = {
      id: makeId("ST"),
      name: name.trim(),
      warehouseId,
      date: localISODate(),
      mode,
      blind,
      note: note.trim(),
      status: "open",
      rows,
    };
    saveStocktakes(activeCompanyId, [session, ...existing]);
    toast("success", "تم بدء جلسة الجرد", session.name);
    closeModal();
    router.push("/audit-tools");
  };

  return (
    <Modal title="جلسة جرد جديدة" subtitle="أنشئ جلسة جرد إجمالية أو حسب تواريخ الانتهاء مع خيار الجرد الأعمى" size="md" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={start}><ClipboardCheck size={15} /> بدء الجرد</Btn></div>}>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <Field label="المخزن">
          <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
            {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </Field>
        <Field label="نمط الجرد">
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <button type="button" onClick={() => setMode("summary")}
              className={`h-9 rounded-md border text-xs font-bold ${mode === "summary" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white"}`}>جرد إجمالي بدون تواريخ</button>
            <button type="button" onClick={() => setMode("expiry")}
              className={`h-9 rounded-md border text-xs font-bold ${mode === "expiry" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white"}`}>جرد مفصل بحسب تواريخ الانتهاء</button>
          </div>
        </Field>
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
          <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} />
          جرد أعمى (إخفاء الرصيد الدفتري أثناء العد حتى الاعتماد)
        </label>
        <Field label="اسم الجلسة"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
        <Field label="ملاحظات"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-md border border-line p-2 text-sm" /></Field>
      </div>
    </Modal>
  );
}

/** نافذة صندوق جديد / بنك جديد */
export function NewCashBoxModal() {
  const { activeCompanyId, accounts, company, addAccount, closeModal, toast } = useApp();
  const [name, setName] = useState("");
  const [details, setDetails] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [role, setRole] = useState<"cash" | "bank">("cash");
  const [makeDefault, setMakeDefault] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const save = () => {
    if (!name.trim()) { setErrors(["اسم الصندوق أو البنك مطلوب."]); return; }
    const prefix = role === "cash" ? "110" : "111";
    let seq = 1;
    let code = `${prefix}${seq}`;
    while (accounts.some((a) => a.code === code)) {
      seq += 1;
      code = `${prefix}${seq}`;
    }
    const res = addAccount({
      code,
      name: details.trim() ? `${name.trim()} (${details.trim()})` : name.trim(),
      type: "asset",
      parent: role === "cash" ? "11" : "111",
      leaf: true,
      role,
      cur,
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر إنشاء الحساب."]); return; }
    if (makeDefault) saveDefaultCashAccount(activeCompanyId, code);
    toast("success", role === "cash" ? "تم إنشاء الصندوق الجديد" : "تم إنشاء حساب البنك", `${code} – ${name.trim()}`);
    closeModal();
  };

  return (
    <Modal title="صندوق / بنك جديد" subtitle="يُضاف مباشرة إلى دليل الحسابات ويظهر في جميع السندات والفواتير" size="md" onClose={closeModal}
      footer={
        <>
          <HelpToggle text="الصناديق النقدية تُنشأ تحت مجموعة (110x) والبنوك والمصارف تحت (111x). عند تفعيل خيار الافتراضي يُختار تلقائياً في العمليات الجديدة." />
          <div className="flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}><Landmark size={15} /> حفظ</Btn></div>
        </>
      }>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <Field label="النوع">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setRole("cash")} className={`h-9 rounded-md border text-xs font-extrabold ${role === "cash" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white"}`}>صندوق نقدي</button>
            <button type="button" onClick={() => setRole("bank")} className={`h-9 rounded-md border text-xs font-extrabold ${role === "bank" ? "border-blue-mid bg-blue-mid text-white" : "border-line bg-white"}`}>بنك ومصرف</button>
          </div>
        </Field>
        <Field label="الاسم"><input value={name} onChange={(e) => setName(e.target.value)} placeholder={role === "cash" ? "مثلاً: صندوق المحل" : "مثلاً: بنك الكريمي"} className={inputCls} /></Field>
        <Field label="التفاصيل (اختياري)"><input value={details} onChange={(e) => setDetails(e.target.value)} placeholder="الفرع أو رقم الحساب…" className={inputCls} /></Field>
        <Field label="العملة الافتراضية">
          <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
            {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
          </select>
        </Field>
        <label className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-slate-50 px-3 py-2 text-xs font-bold text-navy-900">
          <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
          اعتماد كصندوق افتراضي للعمليات السريعة
        </label>
      </div>
    </Modal>
  );
}

/** نافذة عملة جديدة */
export function NewCurrencyModal() {
  const { activeCompanyId, rates, setRate, setDisplayCur, closeModal, toast } = useApp();
  const [presetCode, setPresetCode] = useState("SAR");
  const [name, setName] = useState("ريال سعودي");
  const [symbol, setSymbol] = useState("ر.س");
  const [subunit, setSubunit] = useState("هللة");
  const [sellRate, setSellRate] = useState(String(rates.SAR || 425));
  const [buyRate, setBuyRate] = useState(String(rates.SAR || 425));
  const [isDefault, setIsDefault] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const applyPreset = (code: string) => {
    setPresetCode(code);
    const p = CURRENCY_PRESETS.find((x) => x.code === code);
    if (p) {
      setName(p.name);
      setSymbol(p.symbol);
      setSubunit(p.subunit);
      if (isSupportedBaseCur(code)) {
        setSellRate(String(rates[code] || 1));
        setBuyRate(String(rates[code] || 1));
      }
    }
  };

  const save = () => {
    const s = Number(sellRate);
    const b = Number(buyRate);
    if (!name.trim() || !symbol.trim()) { setErrors(["الاسم والرمز مطلوبان."]); return; }
    if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(b) || b <= 0) { setErrors(["سعرا البيع والشراء يجب أن يكونا أكبر من صفر."]); return; }

    const list = loadCustomCurrencies(activeCompanyId).filter((c) => c.code !== presetCode);
    const next = [{ code: presetCode.toUpperCase(), name: name.trim(), symbol: symbol.trim(), subunit: subunit.trim() || "فلس", buyRate: b, sellRate: s, isDefault }, ...list];
    saveCustomCurrencies(activeCompanyId, next);

    if (isSupportedBaseCur(presetCode)) {
      setRate(presetCode, s);
      if (isDefault) setDisplayCur(presetCode);
    }
    toast("success", "تم حفظ بيانات العملة", `${name.trim()} (${symbol.trim()})`);
    closeModal();
  };

  return (
    <Modal title="عملة جديدة / تحديث عملة" subtitle="اختر من العملات الجاهزة أو أدخل بيانات التجزئة وسعري البيع والشراء" size="md" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}><Coins size={15} /> حفظ العملة</Btn></div>}>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <Field label="اختيار من قائمة العملات الجاهزة">
          <select value={presetCode} onChange={(e) => applyPreset(e.target.value)} className={inputCls}>
            {CURRENCY_PRESETS.map((p) => <option key={p.code} value={p.code}>{p.name} — {p.code} ({p.symbol})</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="الاسم"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
          <Field label="الرمز"><input value={symbol} onChange={(e) => setSymbol(e.target.value)} className={inputCls} /></Field>
          <Field label="التجزئة (الوحدة الصغرى)"><input value={subunit} onChange={(e) => setSubunit(e.target.value)} className={inputCls} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="سعر البيع"><input type="number" step="any" min={0} value={sellRate} onChange={(e) => setSellRate(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="سعر الشراء"><input type="number" step="any" min={0} value={buyRate} onChange={(e) => setBuyRate(e.target.value)} className={`${inputCls} num`} /></Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-slate-50 px-3 py-2 text-xs font-bold text-navy-900">
          <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
          التعيين كعملة عرض افتراضية (عند دعمها كعملة نظام)
        </label>
      </div>
    </Modal>
  );
}

/** نافذة مقاس جديد (في وحدة التمتير) */
export function NewMeteringModal() {
  const router = useRouter();
  const { activeCompanyId, company, parties, closeModal, openModal, toast } = useApp();
  const mAccs = useMemo(() => loadMeteringAccounts(activeCompanyId), [activeCompanyId]);
  const [accountId, setAccountId] = useState(mAccs[0]?.id ?? "MA-1");
  const [partyId, setPartyId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [jobName, setJobName] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [unit, setUnit] = useState<"m" | "cm">("m");

  const go = () => {
    const resolved = customerName.trim() || parties.find((p) => p.id === partyId)?.name || "عميل نقدي";
    savePendingPreAction("metering", { accountId, partyId, customerName: resolved, jobName: jobName.trim(), cur, unit });
    toast("info", "تم تجهيز ترويسة فاتورة المقاسات", resolved);
    closeModal();
    router.push("/metering");
  };

  return (
    <Modal title="مقاس جديد (وحدة التمتير)" subtitle="جهّز بيانات العمل والوحدة ثم انتقل لإدخال الأبعاد" size="md" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={go}><Ruler size={15} /> عمل فاتورة</Btn></div>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="مجموعة الحسابات" className="sm:col-span-2">
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputCls}>
            {mAccs.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.dim1Label} × {a.dim2Label})</option>)}
          </select>
        </Field>
        <Field label="اختيار عميل مسجل (اختياري)">
          <div className="flex gap-1.5">
            <select value={partyId} onChange={(e) => {
              setPartyId(e.target.value);
              const found = parties.find((p) => p.id === e.target.value);
              if (found) setCustomerName(found.name);
            }} className={inputCls}>
              <option value="">عميل جديد…</option>
              {parties.filter((p) => p.active !== false).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button
              type="button"
              title="إضافة عميل جديد"
              aria-label="إضافة عميل جديد"
              onClick={() => openModal({ kind: "quick-account", defaultKind: "customer", onCreated: (id) => { setPartyId(id); } })}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-surface-2"
            >
              <Plus size={15} />
            </button>
          </div>
        </Field>
        <Field label="اسم الزبون">
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="أدخل اسم العميل" className={inputCls} />
        </Field>
        <Field label="اسم العمل / المشروع" className="sm:col-span-2">
          <input value={jobName} onChange={(e) => setJobName(e.target.value)} placeholder="مثال: أبواب شقة الدور الثاني" className={inputCls} />
        </Field>
        <Field label="العملة">
          <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
            {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
          </select>
        </Field>
        <Field label="وحدة القياس">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setUnit("m")} className={`h-9 rounded-md border text-xs font-extrabold ${unit === "m" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white"}`}>متر (م)</button>
            <button type="button" onClick={() => setUnit("cm")} className={`h-9 rounded-md border text-xs font-extrabold ${unit === "cm" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white"}`}>سنتيمتر (سم)</button>
          </div>
        </Field>
      </div>
    </Modal>
  );
}
