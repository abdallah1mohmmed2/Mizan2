"use client";

import { useMemo, useState } from "react";
import { Plus, Pencil, Search, X, Save, BookOpenCheck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { Account, AccType } from "@/lib/demo-data";

const types: { value: AccType; label: string }[] = [
  { value: "asset", label: "أصول" },
  { value: "liability", label: "خصوم" },
  { value: "equity", label: "حقوق ملكية" },
  { value: "revenue", label: "إيرادات" },
  { value: "expense", label: "مصروفات" },
];

export function AccountsManager() {
  const { accounts, entries, addAccount, updateAccount, toast } = useApp();
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<AccType>("asset");
  const [parent, setParent] = useState("");
  const used = useMemo(() => new Set(entries.flatMap((e) => e.lines.map((l) => l.acc))), [entries]);
  const groups = accounts.filter((a) => !a.leaf).sort((a,b) => a.code.localeCompare(b.code, "en", {numeric:true}));
  const filtered = accounts.filter((a) => !query || a.code.includes(query.trim()) || a.name.includes(query.trim()))
    .sort((a,b) => a.code.localeCompare(b.code, "en", {numeric:true}));
  const beginAdd = () => {
    const firstGroup = groups[0];
    setEditing(null);
    setCode("");
    setName("");
    setParent(firstGroup?.code ?? "");
    setType(firstGroup?.type ?? "asset");
    setShowForm(true);
  };
  const beginEdit = (a: Account) => { setEditing(a); setCode(a.code); setName(a.name); setType(a.type); setParent(a.parent ?? ""); setShowForm(true); };
  const save = () => {
    const result = editing
      ? updateAccount(editing.code, { name, type })
      : addAccount({ code: code.trim(), name, type, parent, leaf: true });
    if (!result.ok) { toast("error", "تعذر حفظ الحساب", result.error); return; }
    toast("success", editing ? "تم تحديث الحساب" : "تمت إضافة الحساب", name.trim());
    setShowForm(false);
  };
  const typeName = (v: AccType) => types.find((t) => t.value === v)?.label ?? v;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><div className="mb-1 text-xs text-muted">المحاسبة العامة / دليل الحسابات</div><h1 className="text-2xl font-extrabold text-navy-900">دليل الحسابات</h1><p className="mt-1 text-sm text-muted">إدارة الحسابات الرئيسية والفرعية وحفظها على هذا الجهاز.</p></div>
        <button onClick={beginAdd} className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-800 px-4 text-sm font-bold text-white hover:bg-navy-700"><Plus size={17}/> إضافة حساب</button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">إجمالي الحسابات</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{accounts.length}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">حسابات فرعية</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{accounts.filter(a=>a.leaf).length}</div></div>
        <div className="col-span-2 rounded-xl border border-line bg-white p-4 md:col-span-1"><div className="text-xs text-muted">حسابات عليها حركات</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{used.size}</div></div>
      </div>
      <div className="rounded-xl border border-line bg-white">
        <div className="flex items-center gap-2 border-b border-line p-3"><Search size={17} className="text-muted"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث برمز الحساب أو اسمه..." className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"/></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-navy-50 text-xs text-navy-800"><tr><th className="px-4 py-3">رمز الحساب</th><th className="px-4 py-3">اسم الحساب</th><th className="px-4 py-3">التصنيف</th><th className="px-4 py-3">المستوى</th><th className="px-4 py-3">الحركات</th><th className="px-4 py-3">إجراء</th></tr></thead><tbody>
          {filtered.map(a=><tr key={a.code} className="border-t border-line hover:bg-slate-50"><td className="px-4 py-3 font-mono font-bold text-navy-800">{a.code}</td><td className="px-4 py-3 font-semibold">{a.name}</td><td className="px-4 py-3">{typeName(a.type)}</td><td className="px-4 py-3">{a.leaf ? "فرعي" : "رئيسي"}</td><td className="px-4 py-3">{used.has(a.code) ? <span className="rounded bg-blue-soft px-2 py-1 text-xs text-blue-mid">مرتبط بحركات</span> : "—"}</td><td className="px-4 py-3"><button onClick={()=>beginEdit(a)} className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs font-bold hover:bg-navy-50"><Pencil size={13}/> تعديل</button></td></tr>)}
          {filtered.length===0 && <tr><td colSpan={6} className="p-8 text-center text-muted">لا توجد حسابات مطابقة.</td></tr>}
        </tbody></table></div>
        <div className="border-t border-line px-4 py-3 text-xs text-muted">لا يتوفر حذف الحسابات في هذه المرحلة لحماية ترابط القيود السابقة. لا يمكن تغيير طبيعة حساب مستخدم في حركة محاسبية.</div>
      </div>
      {showForm && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><div className="w-full max-w-lg rounded-xl border border-line bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-extrabold text-navy-900">{editing ? "تعديل الحساب" : "إضافة حساب فرعي"}</h2><button onClick={()=>setShowForm(false)} aria-label="إغلاق" className="rounded p-1 hover:bg-slate-100"><X size={20}/></button></div>
        <div className="space-y-3">
          <label className="block text-sm font-semibold">رمز الحساب<input disabled={!!editing} value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" className="mt-1 h-10 w-full rounded-md border border-line px-3 font-mono disabled:bg-slate-100" placeholder="مثال: 1103"/></label>
          {!editing && <label className="block text-sm font-semibold">الحساب الرئيسي<select value={parent} onChange={e=>{const p=groups.find(g=>g.code===e.target.value); setParent(e.target.value); if(p) setType(p.type);}} className="mt-1 h-10 w-full rounded-md border border-line px-3">{groups.map(g=><option key={g.code} value={g.code}>{g.code} — {g.name}</option>)}</select></label>}
          <label className="block text-sm font-semibold">اسم الحساب<input value={name} onChange={e=>setName(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" placeholder="اسم الحساب"/></label>
          <label className="block text-sm font-semibold">طبيعة الحساب<select disabled={!editing && !!parent} value={type} onChange={e=>setType(e.target.value as AccType)} className="mt-1 h-10 w-full rounded-md border border-line px-3 disabled:bg-slate-100">{types.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
          {editing && used.has(editing.code) && <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">هذا الحساب مستخدم في قيود؛ تغيير طبيعته محظور لحماية التقارير.</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2"><button onClick={()=>setShowForm(false)} className="h-10 rounded-md border border-line px-4 text-sm">إلغاء</button><button onClick={save} className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-800 px-4 text-sm font-bold text-white"><Save size={15}/> حفظ</button></div>
      </div></div>}
      <div className="flex items-start gap-2 rounded-lg bg-blue-soft p-3 text-xs leading-relaxed text-blue-mid"><BookOpenCheck size={16} className="mt-0.5 shrink-0"/> البيانات محفوظة محلياً في المتصفح ولا تحتاج اتصالاً بالإنترنت أو حساباً سحابياً. تتم إضافة الحسابات الجديدة إلى مصدر التحقق المحاسبي مباشرة.</div>
    </div>
  );
}
