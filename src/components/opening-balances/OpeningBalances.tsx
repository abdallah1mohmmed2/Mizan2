"use client";

import { useMemo, useState } from "react";
import { Plus, Package, Scale, Trash2, CheckCircle2, AlertTriangle, LockKeyhole } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { Account } from "@/lib/demo-data";
import { entryTotals } from "@/lib/accounting";
import { CURRENCIES, CUR_CODES, fmtNum, type CurCode } from "@/lib/format";
import { Btn, Field, Panel } from "@/components/ui/ui";
import { ItemsOpeningBalances } from "./ItemsOpeningBalances";

interface OpeningLine {
  acc: string;
  party: string;
  dr: string;
  cr: string;
}
const blankLine = (): OpeningLine => ({ acc: "", party: "", dr: "", cr: "" });
const groups: { type: Account["type"]; label: string }[] = [
  { type: "asset", label: "الأصول" },
  { type: "liability", label: "الخصوم" },
  { type: "equity", label: "حقوق الملكية" },
  { type: "revenue", label: "الإيرادات" },
  { type: "expense", label: "المصروفات" },
];

const inputClass = "h-10 w-full min-w-0 rounded-md border border-line bg-white px-3 text-sm outline-none focus:border-blue-mid focus:ring-2 focus:ring-blue-mid/10 disabled:bg-slate-100";
const validISODate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
  new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;

export function OpeningBalances() {
  const { accounts, parties, entries, rates, submitEntry, toast, storageReady, storageError, company } = useApp();
  const [date, setDate] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [rate, setRate] = useState("1");
  const [description, setDescription] = useState("قيد الأرصدة الافتتاحية");
  const [lines, setLines] = useState<OpeningLine[]>([blankLine(), blankLine()]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"accounts" | "items">("accounts");

  const availableAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (!a.cur || a.cur === cur)),
    [accounts, cur],
  );
  const parsed = useMemo(() => lines.map((line) => ({
    acc: line.acc,
    party: line.party || undefined,
    dr: line.dr.trim() ? Number(line.dr) : 0,
    cr: line.cr.trim() ? Number(line.cr) : 0,
  })), [lines]);
  const totals = entryTotals(parsed.filter((line) => line.acc || line.dr || line.cr));
  const balanced = Number.isFinite(totals.dr) && Number.isFinite(totals.cr) &&
    totals.dr > 0 && Math.abs(totals.diff) < 0.005;
  const openingKey = `opening:${date}:${cur}`;
  const duplicate = entries.some((entry) => entry.type === "opening" && entry.openingKey === openingKey);
  const updateLine = (index: number, patch: Partial<OpeningLine>) =>
    setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));

  const submit = () => {
    if (saving) return;
    setErrors([]);
    if (!validISODate(date)) { setErrors(["تاريخ الافتتاح غير صالح."]); return; }
    if (duplicate) { setErrors(["يوجد قيد افتتاحي مسجل بالفعل لهذا التاريخ وهذه العملة."]); return; }
    if (!balanced) { setErrors(["لا يمكن الترحيل قبل تساوي إجمالي المدين والدائن."]); return; }
    setSaving(true);
    const result = submitEntry({
      date,
      desc: description.trim(),
      type: "opening",
      cur,
      rate: Number(rate),
      lines: parsed,
      auto: false,
      openingKey,
    }, "post");
    setSaving(false);
    if (!result.ok) { setErrors(result.errors); return; }
    toast("success", "تم ترحيل الأرصدة الافتتاحية", `رقم القيد ${result.entry?.no} — ${CURRENCIES[cur].name}`);
    setLines([blankLine(), blankLine()]);
    setDescription("قيد الأرصدة الافتتاحية");
  };

  const roleFor = (code: string) => accounts.find((account) => account.code === code)?.role;
  const currencyName = CURRENCIES[cur].name;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <nav className="mb-1 text-xs text-muted">المحاسبة العامة / <span className="font-bold text-navy-800">الأرصدة الافتتاحية</span></nav>
        <h1 className="text-2xl font-extrabold text-navy-900">الأرصدة الافتتاحية</h1>
        <p className="mt-1 text-sm text-muted">أدخل أرصدة الحسابات كما كانت في تاريخ بداية التعامل، ثم رحّلها كقيد مزدوج فعلي.</p>
      </header>

      {storageError && <div className="rounded-lg border border-bad/30 bg-bad-soft p-3 text-sm text-bad">{storageError}</div>}
      {!storageReady && <div className="rounded-lg border border-line bg-white p-4 text-sm text-muted">جارٍ تحميل بيانات هذا الجهاز والتحقق منها…</div>}

      <div
        role="tablist"
        aria-label="أقسام الأرصدة الافتتاحية"
        className="no-print grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface p-1.5 sm:inline-grid sm:w-auto sm:min-w-[360px]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "accounts"}
          aria-controls="opening-panel-accounts"
          id="opening-tab-accounts"
          onClick={() => setTab("accounts")}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors sm:text-[13px] ${
            tab === "accounts"
              ? "bg-accent text-accent-ink shadow-sm"
              : "text-muted hover:bg-surface-2 hover:text-ink"
          }`}
        >
          <Scale size={16} />
          <span>أرصدة الحسابات</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "items"}
          aria-controls="opening-panel-items"
          id="opening-tab-items"
          onClick={() => setTab("items")}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors sm:text-[13px] ${
            tab === "items"
              ? "bg-accent text-accent-ink shadow-sm"
              : "text-muted hover:bg-surface-2 hover:text-ink"
          }`}
        >
          <Package size={16} />
          <span>أرصدة الأصناف</span>
        </button>
      </div>

      {tab === "items" ? (
        <div role="tabpanel" id="opening-panel-items" aria-labelledby="opening-tab-items">
          <ItemsOpeningBalances />
        </div>
      ) : (
        <div role="tabpanel" id="opening-panel-accounts" aria-labelledby="opening-tab-accounts" className="space-y-5">
      <Panel>
        <div className="mb-4 flex items-center gap-2 border-b border-line pb-3">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-navy-50 text-navy-800"><Scale size={20} /></span>
          <div><h2 className="font-extrabold text-navy-900">بيانات القيد الافتتاحي</h2><p className="text-xs text-muted">يُسمح بقيد افتتاحي واحد لكل تاريخ وعملة.</p></div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="تاريخ الأرصدة">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} disabled={!storageReady || saving} />
          </Field>
          <Field label="عملة هذا القيد">
            <select value={cur} onChange={(e) => { const next = e.target.value as CurCode; setCur(next); setRate(String(next === company.baseCurrency ? 1 : rates[next])); }} className={inputClass} disabled={!storageReady || saving}>
              {CUR_CODES.map((code) => <option key={code} value={code}>{CURRENCIES[code].name}</option>)}
            </select>
          </Field>
          <Field label="سعر الصرف المحفوظ" hint={cur === company.baseCurrency ? "عملة الأساس المحاسبية الحالية" : "يُحفظ داخل القيد ولا يتغير بتعديل الأسعار لاحقاً"}>
            <input type="number" min="0.000001" step="any" value={rate} onChange={(e) => setRate(e.target.value)} className={inputClass} disabled={!storageReady || saving || cur === company.baseCurrency} />
          </Field>
          <Field label="بيان القيد" className="md:col-span-3">
            <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} disabled={!storageReady || saving} />
          </Field>
        </div>
        {duplicate && <div className="mt-3 flex items-start gap-2 rounded-md border border-warn-border bg-warn-soft p-3 text-xs font-semibold text-warn"><AlertTriangle size={16} className="shrink-0" /> يوجد قيد افتتاحي بالفعل بتاريخ {date} بعملة {currencyName}. لن يسمح النظام بتكراره.</div>}
      </Panel>

      <Panel>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-extrabold text-navy-900">تفاصيل الأرصدة</h2><p className="mt-1 text-xs text-muted">اختر الحساب الفرعي، وحدد الطرف عند استخدام حساب العملاء أو الموردين.</p></div>
          <Btn size="sm" onClick={() => setLines((current) => [...current, blankLine()])} disabled={!storageReady || saving}><Plus size={15} /> إضافة سطر</Btn>
        </div>

        <div className="space-y-3">
          {lines.map((line, index) => {
            const role = roleFor(line.acc);
            const partyKind = role === "ar" ? "customer" : role === "ap" ? "supplier" : null;
            const partyOptions = partyKind ? parties.filter((party) => party.kind === partyKind && party.active !== false) : [];
            return (
              <div key={index} className="grid grid-cols-1 items-end gap-2 rounded-lg border border-line p-3 md:grid-cols-[1.5fr_1.2fr_1fr_1fr_40px]">
                <Field label={`الحساب — ${index + 1}`}>
                  <select value={line.acc} onChange={(e) => updateLine(index, { acc: e.target.value, party: "" })} className={inputClass} disabled={!storageReady || saving}>
                    <option value="">اختر الحساب الفرعي…</option>
                    {groups.map((group) => {
                      const options = availableAccounts.filter((account) => account.type === group.type);
                      return options.length ? <optgroup key={group.type} label={group.label}>{options.map((account) => <option key={account.code} value={account.code}>{account.code} — {account.name}</option>)}</optgroup> : null;
                    })}
                  </select>
                </Field>
                <Field label={partyKind === "customer" ? "العميل" : partyKind === "supplier" ? "المورد" : "الطرف"}>
                  {partyKind ? (
                    <select value={line.party} onChange={(e) => updateLine(index, { party: e.target.value })} className={inputClass} disabled={!storageReady || saving}>
                      <option value="">اختر {partyKind === "customer" ? "العميل" : "المورد"}…</option>
                      {partyOptions.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}
                    </select>
                  ) : <div className={`${inputClass} flex items-center text-muted`}>—</div>}
                </Field>
                <Field label={`مدين (${CURRENCIES[cur].symbol})`}>
                  <input type="number" min="0" step="any" inputMode="decimal" value={line.dr} onChange={(e) => updateLine(index, { dr: e.target.value, cr: e.target.value ? "" : line.cr })} className={`${inputClass} text-left tabular-nums`} disabled={!storageReady || saving} />
                </Field>
                <Field label={`دائن (${CURRENCIES[cur].symbol})`}>
                  <input type="number" min="0" step="any" inputMode="decimal" value={line.cr} onChange={(e) => updateLine(index, { cr: e.target.value, dr: e.target.value ? "" : line.dr })} className={`${inputClass} text-left tabular-nums`} disabled={!storageReady || saving} />
                </Field>
                <button type="button" onClick={() => setLines((current) => current.length > 2 ? current.filter((_, i) => i !== index) : current)} disabled={lines.length <= 2 || saving} aria-label="حذف السطر" className="grid h-10 place-items-center rounded-md text-bad hover:bg-bad-soft disabled:opacity-30"><Trash2 size={16} /></button>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <span className="font-bold text-navy-900">إجمالي المدين: <b className="num">{fmtNum(totals.dr, 2)}</b></span>
            <span className="font-bold text-navy-900">إجمالي الدائن: <b className="num">{fmtNum(totals.cr, 2)}</b></span>
            <span className={`font-bold ${balanced ? "text-ok" : "text-bad"}`}>{balanced ? <><CheckCircle2 size={15} className="inline" /> متوازن</> : `الفرق: ${fmtNum(Math.abs(totals.diff), 2)}`}</span>
          </div>
          <Btn variant="primary" onClick={submit} disabled={!storageReady || !!storageError || saving || duplicate || !balanced || !validISODate(date) || !description.trim()}>
            <LockKeyhole size={15} /> {saving ? "جارٍ الترحيل…" : "ترحيل القيد الافتتاحي"}
          </Btn>
        </div>
        {errors.length > 0 && <div role="alert" className="mt-3 rounded-md border border-bad/30 bg-bad-soft p-3 text-sm text-bad"><ul className="list-disc space-y-1 pr-5">{errors.map((error, i) => <li key={i}>{error}</li>)}</ul></div>}
      </Panel>

      <div className="rounded-lg border border-accent/30 bg-blue-soft p-3 text-xs leading-relaxed text-blue-mid">
        <b>تنبيه محاسبي:</b> لن ينشئ النظام حساباً مقابلاً أو يضيف فرقاً تلقائياً. أدخل جميع الأرصدة الفعلية، بما فيها رأس المال أو حقوق الملكية عند انطباقها، حتى يتساوى المدين والدائن. لإدخال عملة أخرى، أنشئ قيداً مستقلاً بنفس التاريخ وبالعملة المطلوبة. يحوّل المحرك حالياً التقارير إلى {CURRENCIES[company.baseCurrency].name} كأساس محاسبي. تُستخدم قائمة العملاء والموردين المسجلة حالياً في النظام.
      </div>
        </div>
      )}
    </div>
  );
}
