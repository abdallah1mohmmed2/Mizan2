"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, Pencil, UserRound, Truck, Power, X, Save, FileText } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { Party } from "@/lib/demo-data";
import { partyBalances } from "@/lib/accounting";
import { CURRENCIES, CUR_CODES, type CurCode } from "@/lib/format";

type Kind = Party["kind"];
type Draft = { name: string; kind: Kind; city: string; phone: string; limit: string; cur: CurCode };
const blank = (kind: Kind = "customer", base: CurCode = "YER"): Draft => ({ name: "", kind, city: "", phone: "", limit: "", cur: base });

export function PartiesManager() {
  const { parties, entries, addParty, updateParty, setPartyActive, money, toast, storageReady, storageError, company } = useApp();
  const [kind, setKind] = useState<Kind | "all">("all");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft>(blank());
  const [editing, setEditing] = useState<Party | null>(null);
  const [showForm, setShowForm] = useState(false);

  const balances = useMemo(() => ({
    customer: partyBalances(entries, "customer"),
    supplier: partyBalances(entries, "supplier"),
  }), [entries]);
  const filtered = parties.filter((p) => (kind === "all" || p.kind === kind) &&
    (!query.trim() || p.name.includes(query.trim()) || p.phone.includes(query.trim()) || p.id.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));

  const beginAdd = (nextKind: Kind = "customer") => {
    setEditing(null); setDraft(blank(nextKind, company.baseCurrency)); setShowForm(true);
  };
  const beginEdit = (party: Party) => {
    setEditing(party);
    setDraft({ name: party.name, kind: party.kind, city: party.city, phone: party.phone, limit: party.limit === undefined ? "" : String(party.limit), cur: party.cur ?? company.baseCurrency });
    setShowForm(true);
  };
  const save = () => {
    const payload = { name: draft.name, city: draft.city, phone: draft.phone, limit: draft.limit.trim() ? Number(draft.limit) : undefined, cur: draft.cur };
    const result = editing
      ? updateParty(editing.id, payload)
      : addParty({ ...payload, kind: draft.kind });
    if (!result.ok) { toast("error", "تعذر حفظ الطرف", result.error); return; }
    toast("success", editing ? "تم تحديث بيانات الطرف" : "تمت إضافة الطرف", draft.name.trim());
    setShowForm(false);
  };
  const toggleActive = (party: Party) => {
    const nextActive = party.active === false;
    const result = setPartyActive(party.id, nextActive);
    if (!result.ok) toast("error", "تعذر تحديث الحالة", result.error);
    else toast("success", nextActive ? "تم إعادة تفعيل الطرف" : "تم إيقاف الطرف", party.name);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav className="mb-1 text-xs text-muted">المبيعات والمشتريات / <span className="font-bold text-navy-800">العملاء والموردون</span></nav>
          <h1 className="text-2xl font-extrabold text-navy-900">العملاء والموردون</h1>
          <p className="mt-1 text-sm text-muted">سجل محلي فعلي للأطراف، مرتبط بقيود الذمم والأرصدة الافتتاحية.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => beginAdd("customer")} className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-800 px-3 text-sm font-bold text-white"><Plus size={16}/> عميل جديد</button>
          <button onClick={() => beginAdd("supplier")} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm font-bold text-navy-800"><Plus size={16}/> مورد جديد</button>
        </div>
      </header>

      {storageError && <div className="rounded-lg border border-bad/30 bg-bad-soft p-3 text-sm text-bad">{storageError}</div>}
      {!storageReady && <div className="rounded-lg border border-line bg-white p-4 text-sm text-muted">جارٍ تحميل البيانات المحلية والتحقق منها…</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">إجمالي الأطراف</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{parties.length}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">العملاء النشطون</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{parties.filter(p => p.kind === "customer" && p.active !== false).length}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">الموردون النشطون</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{parties.filter(p => p.kind === "supplier" && p.active !== false).length}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">الموقوفون</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{parties.filter(p => p.active === false).length}</div></div>
      </div>

      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex min-w-0 flex-1 items-center gap-2"><Search size={17} className="text-muted"/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث بالاسم أو الهاتف أو الرمز…" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"/></div>
          <select value={kind} onChange={e => setKind(e.target.value as Kind | "all")} className="h-9 rounded-md border border-line bg-white px-2 text-sm">
            <option value="all">كل الأطراف</option><option value="customer">العملاء</option><option value="supplier">الموردون</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-right text-sm">
            <thead className="bg-navy-50 text-xs text-navy-800"><tr><th className="px-4 py-3">الطرف</th><th className="px-4 py-3">النوع</th><th className="px-4 py-3">المدينة / الهاتف</th><th className="px-4 py-3">الرصيد</th><th className="px-4 py-3">حد الائتمان</th><th className="px-4 py-3">الحالة</th><th className="px-4 py-3">إجراءات</th></tr></thead>
            <tbody>
              {filtered.map(p => {
                const balance = balances[p.kind].get(p.id) ?? 0;
                return <tr key={p.id} className="border-t border-line hover:bg-slate-50">
                  <td className="px-4 py-3"><div className="font-bold text-navy-900">{p.name}</div><div className="font-mono text-[11px] text-muted">{p.id}</div></td>
                  <td className="px-4 py-3"><span className="inline-flex items-center gap-1">{p.kind === "customer" ? <UserRound size={14}/> : <Truck size={14}/>} {p.kind === "customer" ? "عميل" : "مورد"}</span></td>
                  <td className="px-4 py-3">{p.city}<div className="text-xs text-muted" dir="ltr">{p.phone || "—"}</div></td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{money(balance)}</td>
                  <td className="px-4 py-3 tabular-nums">{p.limit === undefined ? "—" : money(p.limit)}</td>
                  <td className="px-4 py-3">{p.active === false ? <span className="text-bad">موقوف</span> : <span className="text-ok">نشط</span>}</td>
                  <td className="px-4 py-3"><div className="flex gap-1"><Link href={`/parties/statement?id=${encodeURIComponent(p.id)}`} className="inline-flex items-center gap-1 rounded-md border border-blue-mid/30 bg-blue-soft px-2 py-1.5 text-xs font-bold text-navy-800"><FileText size={13}/> كشف</Link><button onClick={() => beginEdit(p)} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-xs font-bold"><Pencil size={13}/> تعديل</button><button onClick={() => toggleActive(p)} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1.5 text-xs font-bold"><Power size={13}/>{p.active === false ? "تفعيل" : "إيقاف"}</button></div></td>
                </tr>;
              })}
              {filtered.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد أطراف مطابقة. أضف عميلاً أو مورداً جديداً.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="border-t border-line px-4 py-3 text-xs leading-relaxed text-muted">لا يوجد حذف نهائي للأطراف؛ يمكن إيقاف الطرف لحماية القيود وكشوف الحساب السابقة. الأرصدة تُحسب من القيود المرحّلة المرتبطة برمز الطرف.</div>
      </section>

      {showForm && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
        <div className="w-full max-w-lg rounded-xl border border-line bg-white p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-extrabold text-navy-900">{editing ? "تعديل بيانات الطرف" : draft.kind === "customer" ? "إضافة عميل" : "إضافة مورد"}</h2><button onClick={() => setShowForm(false)} aria-label="إغلاق" className="rounded p-1 hover:bg-slate-100"><X size={20}/></button></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!editing && <label className="text-sm font-semibold">نوع الطرف<select value={draft.kind} onChange={e => setDraft(d => ({...d, kind:e.target.value as Kind}))} className="mt-1 h-10 w-full rounded-md border border-line px-3"><option value="customer">عميل</option><option value="supplier">مورد</option></select></label>}
            <label className="text-sm font-semibold sm:col-span-2">الاسم<input value={draft.name} onChange={e => setDraft(d => ({...d,name:e.target.value}))} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
            <label className="text-sm font-semibold">المدينة<input value={draft.city} onChange={e => setDraft(d => ({...d,city:e.target.value}))} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
            <label className="text-sm font-semibold">الهاتف<input value={draft.phone} onChange={e => setDraft(d => ({...d,phone:e.target.value}))} dir="ltr" className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
            <label className="text-sm font-semibold">حد الائتمان (اختياري)<input type="number" min="0" value={draft.limit} onChange={e => setDraft(d => ({...d,limit:e.target.value}))} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
            <label className="text-sm font-semibold">عملة التعامل<select value={draft.cur} onChange={e => setDraft(d => ({...d,cur:e.target.value as CurCode}))} className="mt-1 h-10 w-full rounded-md border border-line px-3">{CUR_CODES.map(c => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}</select></label>
          </div>
          <div className="mt-5 flex justify-end gap-2"><button onClick={() => setShowForm(false)} className="h-10 rounded-md border border-line px-4 text-sm">إلغاء</button><button onClick={save} disabled={!storageReady || !!storageError} className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-800 px-4 text-sm font-bold text-white disabled:opacity-50"><Save size={15}/> حفظ</button></div>
        </div>
      </div>}
    </div>
  );
}
