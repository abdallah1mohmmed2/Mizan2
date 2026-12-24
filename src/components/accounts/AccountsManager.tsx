"use client";

import { useMemo, useState } from "react";
import { BookOpenCheck, ChevronDown, ChevronLeft, Download, Eye, List, Network, Pencil, Plus, Power, Printer, Save, Search, Trash2, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Modal } from "@/components/ui/ui";
import { accountBalance, lineBase, posted } from "@/lib/accounting";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, CUR_CODES, fmtDate, localISODate, type CurCode } from "@/lib/format";
import type { AccRole, AccType, Account } from "@/lib/demo-data";

const TYPES: { value: AccType; label: string }[] = [
  { value: "asset", label: "أصول" },
  { value: "liability", label: "خصوم" },
  { value: "equity", label: "حقوق ملكية" },
  { value: "revenue", label: "إيرادات" },
  { value: "expense", label: "مصروفات" },
];

const ROLES: { value: AccRole | ""; label: string }[] = [
  { value: "", label: "بدون دور خاص" },
  { value: "cash", label: "صندوق نقدية" },
  { value: "bank", label: "بنك" },
  { value: "ar", label: "عملاء (ذمم مدينة)" },
  { value: "ap", label: "موردون (ذمم دائنة)" },
  { value: "inventory", label: "مخزون" },
  { value: "sales", label: "مبيعات" },
  { value: "salesReturn", label: "مردودات مبيعات" },
  { value: "cogs", label: "تكلفة مبيعات" },
  { value: "fxGain", label: "أرباح فروق عملة" },
  { value: "fxLoss", label: "خسائر فروق عملة" },
];

export function AccountsManager() {
  const { accounts, entries, company, money, addAccount, updateAccount, deleteAccount, openModal, toast } = useApp();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | AccType>("all");
  const [levelFilter, setLevelFilter] = useState<"all" | "group" | "leaf">("all");
  const [usedFilter, setUsedFilter] = useState<"all" | "used" | "unused">("all");
  const [viewMode, setViewMode] = useState<"tree" | "flat">("tree");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(["1", "11", "111", "12", "2", "21", "3", "4", "41", "42", "5", "51", "52"]));

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<AccType>("asset");
  const [isLeaf, setIsLeaf] = useState(true);
  const [parent, setParent] = useState("");
  const [cur, setCur] = useState<CurCode | "">("");
  const [role, setRole] = useState<AccRole | "">("");
  const [nature, setNature] = useState<"dr" | "cr" | "">("");
  const [ledgerAcc, setLedgerAcc] = useState<Account | null>(null);

  const used = useMemo(() => new Set(entries.flatMap((e) => e.lines.map((l) => l.acc))), [entries]);
  const hasChildren = useMemo(() => new Set(accounts.map((a) => a.parent).filter(Boolean) as string[]), [accounts]);
  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of accounts) {
      if (a.leaf) map.set(a.code, accountBalance(entries, a.code));
    }
    const rollup = (accCode: string, visited = new Set<string>()): number => {
      if (visited.has(accCode)) return 0;
      visited.add(accCode);
      if (map.has(accCode)) return map.get(accCode)!;
      const kids = accounts.filter((c) => c.parent === accCode);
      const sum = kids.reduce((s, k) => s + rollup(k.code, visited), 0);
      map.set(accCode, sum);
      return sum;
    };
    for (const a of accounts) if (!a.leaf) rollup(a.code);
    return map;
  }, [accounts, entries]);

  const groups = accounts.filter((a) => !a.leaf).sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return accounts
      .filter((a) => (typeFilter === "all" ? true : a.type === typeFilter))
      .filter((a) => (levelFilter === "all" ? true : levelFilter === "leaf" ? a.leaf : !a.leaf))
      .filter((a) => (usedFilter === "all" ? true : usedFilter === "used" ? used.has(a.code) : !used.has(a.code)))
      .filter((a) => !q || a.code.includes(q) || a.name.toLowerCase().includes(q))
      .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  }, [accounts, query, typeFilter, levelFilter, usedFilter, used]);

  const treeRows = useMemo(() => {
    const qActive = Boolean(query.trim()) || typeFilter !== "all" || levelFilter !== "all" || usedFilter !== "all";
    if (viewMode === "flat" || qActive) return filtered.map((a) => ({ account: a, depth: 0 }));
    const out: { account: Account; depth: number }[] = [];
    const byParent = new Map<string | undefined, Account[]>();
    for (const a of accounts) {
      const list = byParent.get(a.parent) ?? [];
      list.push(a);
      byParent.set(a.parent, list);
    }
    for (const list of byParent.values()) list.sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
    const walk = (parentCode: string | undefined, depth: number) => {
      for (const node of byParent.get(parentCode) ?? []) {
        out.push({ account: node, depth });
        if (!node.leaf && expanded.has(node.code)) walk(node.code, depth + 1);
      }
    };
    walk(undefined, 0);
    return out;
  }, [accounts, filtered, viewMode, expanded, query, typeFilter, levelFilter, usedFilter]);

  const ledgerLines = useMemo(() => {
    if (!ledgerAcc) return [];
    const out: { id: string; no: string; date: string; desc: string; dr: number; cr: number; bal: number }[] = [];
    let running = 0;
    const isCr = ledgerAcc.nature === "cr" || (!ledgerAcc.nature && (ledgerAcc.type === "liability" || ledgerAcc.type === "equity" || ledgerAcc.type === "revenue"));
    for (const e of posted(entries).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id))) {
      for (const l of e.lines) {
        if (l.acc !== ledgerAcc.code) continue;
        const b = lineBase(e, l);
        running += isCr ? b.cr - b.dr : b.dr - b.cr;
        out.push({ id: e.id, no: e.no, date: e.date, desc: l.memo || e.desc, dr: b.dr, cr: b.cr, bal: running });
      }
    }
    return out;
  }, [ledgerAcc, entries]);

  const beginAdd = () => {
    setEditing(null); setCode(""); setName(""); setType("asset"); setIsLeaf(true);
    setParent(groups[0]?.code ?? ""); setCur(""); setRole(""); setNature(""); setShowForm(true);
  };
  const beginEdit = (a: Account) => {
    setEditing(a); setCode(a.code); setName(a.name); setType(a.type); setIsLeaf(a.leaf);
    setParent(a.parent ?? ""); setCur(a.cur ?? ""); setRole(a.role ?? ""); setNature(a.nature ?? ""); setShowForm(true);
  };

  const save = () => {
    const result = editing
      ? updateAccount(editing.code, {
          name, type,
          cur: cur || undefined,
          role: role || undefined,
          nature: nature || undefined,
        })
      : addAccount({
          code: code.trim(), name, type,
          parent: parent || undefined,
          leaf: isLeaf,
          ...(cur ? { cur } : {}),
          ...(role ? { role } : {}),
          ...(nature ? { nature } : {}),
        });
    if (!result.ok) { toast("error", "تعذر حفظ الحساب", result.error); return; }
    toast("success", editing ? "تم تحديث الحساب" : "تمت إضافة الحساب", name.trim());
    setShowForm(false);
  };

  const toggleExpand = (c: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  };

  const typeName = (v: AccType) => TYPES.find((t) => t.value === v)?.label ?? v;
  const exportCsv = () => {
    downloadCsv(
      `chart-of-accounts-${localISODate()}`,
      ["رمز الحساب", "اسم الحساب", "التصنيف", "المستوى", "العملة", "الرصيد", "الحالة", "مرتبط بحركات"],
      filtered.map((a) => [a.code, a.name, typeName(a.type), a.leaf ? "فرعي" : "رئيسي", a.cur ?? company.baseCurrency, balances.get(a.code) ?? 0, a.active === false ? "موقوف" : "نشط", used.has(a.code) ? "نعم" : "لا"]),
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — دليل الحسابات</div>
        <div className="text-xs">عدد الحسابات: {filtered.length}</div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="no-print mb-1 text-xs text-muted">المحاسبة العامة / دليل الحسابات</div>
          <h1 className="text-2xl font-extrabold text-navy-900">دليل الحسابات</h1>
          <p className="mt-1 text-sm text-muted">عرض شجري بالأرصدة الحالية، إضافة حسابات رئيسية وفرعية، تخصيص العملة والدور المحاسبي، وفتح كشف الحساب مباشرة.</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <button type="button" onClick={() => setViewMode(viewMode === "tree" ? "flat" : "tree")} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-bold text-navy-800 hover:bg-surface-2">
            {viewMode === "tree" ? <><List size={15} /> جدول</> : <><Network size={15} /> شجري</>}
          </button>
          <button type="button" onClick={exportCsv} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-bold text-navy-800 hover:bg-surface-2"><Download size={15} /> تصدير</button>
          <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-bold text-navy-800 hover:bg-surface-2"><Printer size={15} /> طباعة</button>
          <button type="button" onClick={beginAdd} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-accent-ink hover:bg-accent-hover"><Plus size={17} /> إضافة حساب</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">إجمالي الحسابات</div><div className="num mt-1 text-2xl font-extrabold text-navy-900">{accounts.length}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">حسابات رئيسية</div><div className="num mt-1 text-2xl font-extrabold text-navy-900">{accounts.filter((a) => !a.leaf).length}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">حسابات فرعية</div><div className="num mt-1 text-2xl font-extrabold text-navy-900">{accounts.filter((a) => a.leaf).length}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">عليها حركات</div><div className="num mt-1 text-2xl font-extrabold text-blue-mid">{used.size}</div></div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="no-print grid grid-cols-1 gap-2 border-b border-line p-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex items-center gap-2 rounded-md border border-line bg-paper px-2.5 lg:col-span-2">
            <Search size={16} className="text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث برمز الحساب أو اسمه…" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as "all" | AccType)} className="h-9 rounded-md border border-line bg-white px-3 text-xs font-semibold">
            <option value="all">كل التصنيفات</option>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value as "all" | "group" | "leaf")} className="h-9 rounded-md border border-line bg-white px-3 text-xs font-semibold">
            <option value="all">كل المستويات</option>
            <option value="group">رئيسية فقط</option>
            <option value="leaf">فرعية فقط</option>
          </select>
          <select value={usedFilter} onChange={(e) => setUsedFilter(e.target.value as "all" | "used" | "unused")} className="h-9 rounded-md border border-line bg-white px-3 text-xs font-semibold">
            <option value="all">كل الحسابات</option>
            <option value="used">مرتبطة بحركات</option>
            <option value="unused">بدون حركات</option>
          </select>
        </div>

        <div className="divide-y divide-line md:hidden">
          {treeRows.map(({ account: a, depth }) => (
            <div key={a.code} className={`space-y-1.5 p-3.5 text-xs ${!a.leaf ? "bg-slate-50/70" : ""}`} style={{ paddingInlineStart: `${14 + depth * 14}px` }}>
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => !a.leaf && toggleExpand(a.code)} className="flex items-center gap-1 font-mono font-bold text-navy-800">
                  {!a.leaf && (expanded.has(a.code) ? <ChevronDown size={14} /> : <ChevronLeft size={14} />)}
                  {a.code}
                </button>
                <div className="flex items-center gap-1">
                  {a.active === false && <Badge tone="red">موقوف</Badge>}
                  <Badge tone="navy">{typeName(a.type)}</Badge>
                </div>
              </div>
              <div className={`${!a.leaf ? "font-extrabold" : "font-bold"} text-navy-900`}>{a.name}</div>
              <div className="flex items-center justify-between pt-1">
                <span className="num font-bold text-navy-900">{money(balances.get(a.code) ?? 0)}</span>
                <div className="flex gap-1">
                  {a.leaf && <Btn size="sm" variant="ghost" onClick={() => setLedgerAcc(a)} title="كشف الحساب"><Eye size={13} /></Btn>}
                  <Btn size="sm" variant="ghost" onClick={() => beginEdit(a)} title="تعديل"><Pencil size={13} /></Btn>
                  {!used.has(a.code) && !hasChildren.has(a.code) && (
                    <Btn size="sm" variant="ghost" onClick={() => {
                      const r = deleteAccount(a.code);
                      toast(r.ok ? "info" : "error", r.ok ? "تم حذف الحساب" : r.error ?? "تعذر الحذف");
                    }} title="حذف"><Trash2 size={13} className="text-bad" /></Btn>
                  )}
                </div>
              </div>
            </div>
          ))}
          {treeRows.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد حسابات مطابقة.</div>}
        </div>

        <div className="hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[760px] text-right text-sm">
            <thead className="bg-navy-50 text-xs text-navy-800">
              <tr>
                <th className="px-4 py-3">رمز الحساب</th>
                <th className="px-4 py-3">اسم الحساب</th>
                <th className="px-4 py-3">التصنيف</th>
                <th className="px-4 py-3">العملة</th>
                <th className="px-4 py-3 text-end">الرصيد ({CURRENCIES[company.baseCurrency].symbol})</th>
                <th className="px-4 py-3 text-center">الحالة</th>
                <th className="no-print px-4 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {treeRows.map(({ account: a, depth }) => (
                <tr key={a.code} className={`border-t border-line hover:bg-surface-2 ${!a.leaf ? "bg-slate-50/70 font-bold" : ""}`}>
                  <td className="px-4 py-2.5 font-mono font-bold text-navy-800">
                    <button type="button" onClick={() => !a.leaf && toggleExpand(a.code)} className="inline-flex items-center gap-1" style={{ paddingInlineStart: `${depth * 18}px` }}>
                      {!a.leaf ? (expanded.has(a.code) ? <ChevronDown size={14} className="no-print" /> : <ChevronLeft size={14} className="no-print" />) : <span className="inline-block w-3.5" />}
                      {a.code}
                    </button>
                  </td>
                  <td className="px-4 py-2.5">{a.name}</td>
                  <td className="px-4 py-2.5 text-xs">{typeName(a.type)}</td>
                  <td className="px-4 py-2.5 text-xs num">{a.cur ?? company.baseCurrency}</td>
                  <td className="num px-4 py-2.5 text-end font-bold text-navy-900">{money(balances.get(a.code) ?? 0)}</td>
                  <td className="px-4 py-2.5 text-center">
                    {a.active === false ? <Badge tone="red">موقوف</Badge> : used.has(a.code) ? <Badge tone="blue">نشط · حركات</Badge> : <Badge tone="green">نشط</Badge>}
                  </td>
                  <td className="no-print px-4 py-2.5">
                    <div className="flex items-center justify-center gap-1">
                      {a.leaf && <Btn size="sm" variant="ghost" onClick={() => setLedgerAcc(a)} title="كشف الحساب"><Eye size={13} /></Btn>}
                      <Btn size="sm" variant="ghost" onClick={() => beginEdit(a)} title="تعديل"><Pencil size={13} /></Btn>
                      <Btn size="sm" variant="ghost" onClick={() => {
                        const r = updateAccount(a.code, { name: a.name, type: a.type, active: a.active === false });
                        toast(r.ok ? "success" : "error", r.ok ? (a.active === false ? "تم تفعيل الحساب" : "تم إيقاف الحساب") : r.error ?? "تعذر التحديث");
                      }} title={a.active === false ? "تفعيل" : "إيقاف"}><Power size={13} className={a.active === false ? "text-ok" : "text-warn"} /></Btn>
                      {!used.has(a.code) && !hasChildren.has(a.code) && (
                        <Btn size="sm" variant="ghost" onClick={() => {
                          const r = deleteAccount(a.code);
                          toast(r.ok ? "info" : "error", r.ok ? "تم حذف الحساب" : r.error ?? "تعذر الحذف");
                        }} title="حذف"><Trash2 size={13} className="text-bad" /></Btn>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {treeRows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد حسابات مطابقة.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-line bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-navy-900">{editing ? `تعديل الحساب: ${editing.code}` : "إضافة حساب جديد"}</h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="إغلاق" className="rounded p-1 hover:bg-surface-2"><X size={20} /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">رمز الحساب<input disabled={!!editing} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" className="mt-1 h-10 w-full rounded-md border border-line px-3 font-mono disabled:bg-slate-100" placeholder="مثال: 1103" /></label>
              {!editing && (
                <label className="block text-sm font-semibold">المستوى
                  <select value={isLeaf ? "leaf" : "group"} onChange={(e) => setIsLeaf(e.target.value === "leaf")} className="mt-1 h-10 w-full rounded-md border border-line px-3">
                    <option value="leaf">حساب فرعي (يقبل قيود)</option>
                    <option value="group">حساب رئيسي (مجموعة)</option>
                  </select>
                </label>
              )}
              {!editing && (
                <label className="block text-sm font-semibold sm:col-span-2">الحساب الأب
                  <select value={parent} onChange={(e) => {
                    const p = e.target.value;
                    setParent(p);
                    const g = groups.find((x) => x.code === p);
                    if (g) setType(g.type);
                  }} className="mt-1 h-10 w-full rounded-md border border-line px-3">
                    {!isLeaf && <option value="">— حساب جذري بدون أب —</option>}
                    {groups.map((g) => <option key={g.code} value={g.code}>{g.code} — {g.name}</option>)}
                  </select>
                </label>
              )}
              <label className="block text-sm font-semibold sm:col-span-2">اسم الحساب<input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" placeholder="اسم الحساب" /></label>
              <label className="block text-sm font-semibold">التصنيف<select value={type} onChange={(e) => setType(e.target.value as AccType)} className="mt-1 h-10 w-full rounded-md border border-line px-3">{TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <label className="block text-sm font-semibold">العملة الافتراضية
                <select value={cur} onChange={(e) => setCur(e.target.value as CurCode | "")} className="mt-1 h-10 w-full rounded-md border border-line px-3">
                  <option value="">عملة الشركة ({company.baseCurrency})</option>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold">الدور المحاسبي
                <select value={role} onChange={(e) => setRole(e.target.value as AccRole | "")} className="mt-1 h-10 w-full rounded-md border border-line px-3">
                  {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold">الطبيعة المحاسبية
                <select value={nature} onChange={(e) => setNature(e.target.value as "dr" | "cr" | "")} className="mt-1 h-10 w-full rounded-md border border-line px-3">
                  <option value="">الافتراضية للتصنيف</option>
                  <option value="dr">مدين</option>
                  <option value="cr">دائن</option>
                </select>
              </label>
            </div>
            {editing && used.has(editing.code) && <p className="mt-3 rounded-md bg-warn-soft p-3 text-xs text-warn">هذا الحساب مستخدم في قيود؛ تغيير تصنيفه محظور لحماية التقارير.</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="h-10 rounded-md border border-line px-4 text-sm">إلغاء</button>
              <button type="button" onClick={save} className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-bold text-accent-ink"><Save size={15} /> حفظ</button>
            </div>
          </div>
        </div>
      )}

      {ledgerAcc && (
        <Modal
          title={`كشف حركة الحساب: ${ledgerAcc.code} – ${ledgerAcc.name}`}
          subtitle={`الرصيد الحالي: ${money(balances.get(ledgerAcc.code) ?? 0)}`}
          onClose={() => setLedgerAcc(null)}
          size="lg"
          headerExtra={<Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>}
        >
          <div className="scroll-thin max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[600px] text-xs">
              <thead className="sticky top-0 bg-navy-50 font-bold">
                <tr>
                  <th className="p-2 text-start">التاريخ</th>
                  <th className="p-2 text-start">القيد</th>
                  <th className="p-2 text-start">البيان</th>
                  <th className="p-2 text-end">مدين</th>
                  <th className="p-2 text-end">دائن</th>
                  <th className="p-2 text-end">الرصيد</th>
                </tr>
              </thead>
              <tbody>
                {ledgerLines.map((row, idx) => (
                  <tr key={`${row.id}-${idx}`} className="cursor-pointer border-t border-line hover:bg-blue-soft/30" onClick={() => openModal({ kind: "entry", id: row.id })}>
                    <td className="num p-2">{fmtDate(row.date)}</td>
                    <td className="num p-2 font-bold text-blue-mid" dir="ltr">{row.no}</td>
                    <td className="p-2">{row.desc}</td>
                    <td className="num p-2 text-end">{row.dr > 0 ? money(row.dr) : "—"}</td>
                    <td className="num p-2 text-end">{row.cr > 0 ? money(row.cr) : "—"}</td>
                    <td className="num p-2 text-end font-bold">{money(row.bal)}</td>
                  </tr>
                ))}
                {ledgerLines.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">لا توجد حركات مرحّلة على هذا الحساب.</td></tr>}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      <div className="no-print flex items-start gap-2 rounded-lg bg-blue-soft p-3 text-xs leading-relaxed text-blue-mid"><BookOpenCheck size={16} className="mt-0.5 shrink-0" /> يمكن حذف الحسابات غير المرتبطة بحركات محاسبية أو حسابات فرعية فقط، أما الحسابات المستخدمة فتُحمى ويمكن إيقافها أو تعديل اسمها ودورها.</div>
    </div>
  );
}
