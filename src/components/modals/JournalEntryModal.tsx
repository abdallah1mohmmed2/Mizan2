"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Plus, Scale, Trash2, XCircle } from "lucide-react";
import { useApp } from "../AppProvider";
import { Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import type { Account } from "@/lib/demo-data";
import { accMap, entryTotals } from "@/lib/accounting";
import { CURRENCIES, CUR_CODES, fmtNum, localISODate, type CurCode } from "@/lib/format";

interface L { acc: string; dr: string; cr: string; party: string }
const blank = (): L => ({ acc: "", dr: "", cr: "", party: "" });
const TYPE_GROUPS = [
  ["asset", "الأصول"], ["liability", "الخصوم"], ["equity", "حقوق الملكية"], ["revenue", "الإيرادات"], ["expense", "المصروفات"],
] as const;

export function AccountSelect({ accounts, value, onChange, className = "" }: { accounts: Account[]; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="الحساب" className={`${inputCls} ${className}`}>
      <option value="">اختر الحساب…</option>
      {TYPE_GROUPS.map(([t, label]) => (
        <optgroup key={t} label={label}>
          {accounts.filter((a) => a.leaf && a.type === t).map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

export function JournalEntryModal() {
  const { submitEntry, closeModal, toast, rates, accounts, parties, company } = useApp();
  const [date, setDate] = useState(localISODate);
  const [desc, setDesc] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [rate, setRate] = useState("1");
  const [lines, setLines] = useState<L[]>([blank(), blank()]);
  const [errors, setErrors] = useState<string[]>([]);

  const parsed = useMemo(() => lines.map((l) => ({ acc: l.acc, dr: Number(l.dr) || 0, cr: Number(l.cr) || 0, party: l.party || undefined })), [lines]);
  const tot = entryTotals(parsed.filter((l) => l.acc || l.dr || l.cr));
  const balanced = Math.abs(tot.diff) < 0.005 && tot.dr > 0;
  const upd = (i: number, p: Partial<L>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  const balance = () => {
    if (Math.abs(tot.diff) < 0.005) return;
    const side = tot.diff > 0 ? "cr" : "dr";
    const amt = String(Math.abs(tot.diff));
    const idx = lines.findIndex((l) => !l.dr && !l.cr);
    if (idx >= 0) upd(idx, { [side]: amt } as Partial<L>);
    else setLines((ls) => [...ls, { ...blank(), [side]: amt }]);
  };

  const submit = (mode: "post" | "draft") => {
    const r = submitEntry({ date, desc, type: "manual", cur, rate: Number(rate), lines: parsed, auto: false }, mode);
    if (!r.ok) { setErrors(r.errors); return; }
    toast("success", mode === "post" ? "تم ترحيل القيد بنجاح" : "تم حفظ القيد كمسودة", `رقم القيد ${r.entry!.no} – سيظهر في لوحة التحكم فوراً.`);
    closeModal();
  };

  return (
    <Modal title="قيد يومية جديد" subtitle="قيد مزدوج: يجب أن يتساوى مجموع المدين مع مجموع الدائن قبل الترحيل" size="xl" onClose={closeModal}
      footer={
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-bold text-navy-900">مدين: <b className="num">{fmtNum(tot.dr, 2)}</b></span>
            <span className="font-bold text-navy-900">دائن: <b className="num">{fmtNum(tot.cr, 2)}</b></span>
            {balanced ? (
              <span className="inline-flex items-center gap-1 rounded bg-ok-soft px-2 py-1 text-xs font-bold text-ok"><CheckCircle2 size={14} /> القيد متوازن</span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-bad-soft px-2 py-1 text-xs font-bold text-bad"><XCircle size={14} /> غير متوازن – الفرق <b className="num">{fmtNum(Math.abs(tot.diff), 2)}</b></span>
            )}
          </div>
          <div className="flex gap-2">
            <Btn onClick={closeModal}>إلغاء</Btn>
            <Btn onClick={() => submit("draft")}>حفظ كمسودة</Btn>
            <Btn variant="primary" disabled={!balanced} onClick={() => submit("post")} title={balanced ? "ترحيل القيد" : "لا يمكن ترحيل قيد غير متوازن"}>ترحيل القيد</Btn>
          </div>
        </>
      }>
      <ErrorList errors={errors} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="تاريخ القيد"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
        <Field label="العملة">
          <select value={cur} onChange={(e) => { const c = e.target.value as CurCode; setCur(c); setRate(String(c === company.baseCurrency ? 1 : rates[c])); }} className={inputCls}>
            {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
          </select>
        </Field>
        <Field label="سعر الصرف المحفوظ" hint={cur === company.baseCurrency ? "العملة الأساسية" : "يُحفظ مع القيد ولا يتغير لاحقاً"}>
          <input type="number" min={0} step="any" value={rate} disabled={cur === "YER"} onChange={(e) => setRate(e.target.value)} className={`${inputCls} num disabled:bg-slate-100`} />
        </Field>
        <Field label="نوع القيد"><input value="قيد يدوي" disabled className={`${inputCls} bg-slate-100`} /></Field>
        <Field label="البيان" className="col-span-2 md:col-span-4">
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="مثال: تسوية مصروفات الضيافة لشهر مايو" className={inputCls} />
        </Field>
      </div>

      <div className="rounded-lg border border-line">
        <div className="hidden grid-cols-[1.7fr_1.3fr_1fr_1fr_40px] gap-2 rounded-t-lg bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900 md:grid">
          <span>الحساب</span><span>العميل / المورد</span><span>مدين</span><span>دائن</span><span />
        </div>
        <div className="divide-y divide-line">
          {lines.map((l, i) => {
            const role = accMap.get(l.acc)?.role;
            const needParty = role === "ar" || role === "ap";
            return (
              <div key={i} className="grid grid-cols-2 items-end gap-2 p-3 md:grid-cols-[1.7fr_1.3fr_1fr_1fr_40px] md:items-center">
                <div className="col-span-2 md:col-span-1"><AccountSelect accounts={accounts} value={l.acc} onChange={(v) => upd(i, { acc: v, party: "" })} /></div>
                <div className="col-span-2 md:col-span-1">
                  {needParty ? (
                    <select value={l.party} onChange={(e) => upd(i, { party: e.target.value })} aria-label="الطرف" className={`${inputCls} ${l.party ? "" : "border-amber-400"}`}>
                      <option value="">{role === "ar" ? "اختر العميل (مطلوب)…" : "اختر المورد (مطلوب)…"}</option>
                      {parties.filter((p) => p.active !== false && p.kind === (role === "ar" ? "customer" : "supplier")).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  ) : <span className="hidden text-xs text-muted md:inline">—</span>}
                </div>
                <input type="number" min={0} step="any" inputMode="decimal" placeholder="مدين" aria-label="مدين" value={l.dr}
                  onChange={(e) => upd(i, { dr: e.target.value, cr: e.target.value ? "" : l.cr })} className={`${inputCls} num`} />
                <input type="number" min={0} step="any" inputMode="decimal" placeholder="دائن" aria-label="دائن" value={l.cr}
                  onChange={(e) => upd(i, { cr: e.target.value, dr: e.target.value ? "" : l.dr })} className={`${inputCls} num`} />
                <button onClick={() => lines.length > 2 && setLines((ls) => ls.filter((_, k) => k !== i))} disabled={lines.length <= 2} aria-label="حذف السطر"
                  className="col-span-2 grid h-9 place-items-center rounded-md text-bad hover:bg-bad-soft disabled:opacity-30 md:col-span-1"><Trash2 size={16} /></button>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line bg-slate-50 px-3 py-2 md:rounded-b-lg">
          <Btn size="sm" onClick={() => setLines((ls) => [...ls, blank()])}><Plus size={14} /> إضافة سطر</Btn>
          <Btn size="sm" onClick={balance} disabled={balanced}><Scale size={14} /> ترصيد الفرق تلقائياً</Btn>
        </div>
      </div>
      {cur !== "YER" && (
        <p className="mt-3 text-xs text-muted">المكافئ بالعملة الأساسية: مدين <b className="num">{fmtNum(tot.dr * Number(rate || 0))}</b> ر.ي</p>
      )}
    </Modal>
  );
}
