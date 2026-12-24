"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Boxes, CornerDownLeft, FileText, ListTree, Plus, Search, Users } from "lucide-react";
import { useApp, type ModalState } from "../AppProvider";
import { ALL_ITEMS, hrefOf } from "@/lib/nav";
import { ACCOUNTS, ITEMS, PARTIES } from "@/lib/demo-data";
import { fmtDate } from "@/lib/format";

interface Result { id: string; group: string; label: string; sub?: string; icon: ReactNode; run: () => void }

export function CommandPalette() {
  const { palette } = useApp();
  return palette ? <PaletteInner /> : null;
}

function PaletteInner() {
  const { setPalette, entries, openModal } = useApp();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);

  const results = useMemo<Result[]>(() => {
    const n = q.trim().toLowerCase();
    const go = (href: string) => () => { setPalette(false); router.push(href); };
    const act = (m: ModalState) => () => openModal(m);
    const actions: Result[] = [
      { id: "a1", group: "إجراءات سريعة", label: "قيد يومية جديد", sub: "Alt+N", icon: <Plus size={16} />, run: act({ kind: "journal" }) },
      { id: "a2", group: "إجراءات سريعة", label: "فاتورة بيع جديدة", sub: "Alt+S", icon: <Plus size={16} />, run: act({ kind: "sale" }) },
      { id: "a3", group: "إجراءات سريعة", label: "فاتورة شراء جديدة", sub: "Alt+P", icon: <Plus size={16} />, run: act({ kind: "purchase" }) },
      { id: "a4", group: "إجراءات سريعة", label: "سند قبض جديد", sub: "Alt+R", icon: <Plus size={16} />, run: act({ kind: "receipt" }) },
      { id: "a5", group: "إجراءات سريعة", label: "سند صرف جديد", sub: "Alt+V", icon: <Plus size={16} />, run: act({ kind: "payment" }) },
    ];
    const pages: Result[] = ALL_ITEMS.map((it) => ({ id: `p-${it.slug}`, group: "الصفحات", label: it.title, icon: <it.icon size={16} />, run: go(hrefOf(it)) }));
    if (!n) return [...actions, ...pages.slice(0, 5)];
    const m = (s: string) => s.toLowerCase().includes(n);
    const out: Result[] = [
      ...actions.filter((a) => m(a.label)),
      ...pages.filter((p) => m(p.label)),
      ...entries.filter((e) => m(e.no) || m(e.desc)).slice(-40).reverse().slice(0, 6).map((e) => ({
        id: `e-${e.id}`, group: "القيود", label: `${e.no} – ${e.desc}`, sub: fmtDate(e.date), icon: <BookOpen size={16} />, run: act({ kind: "entry", id: e.id }),
      })),
      ...PARTIES.filter((p) => m(p.name) || m(p.id)).slice(0, 5).map((p) => ({
        id: `c-${p.id}`, group: p.kind === "customer" ? "العملاء" : "الموردون", label: p.name, sub: p.city, icon: <Users size={16} />,
        run: act({ kind: "kpi", key: p.kind === "customer" ? "ar" : "ap", period: "month" }),
      })),
      ...ACCOUNTS.filter((a) => a.leaf && (m(a.name) || m(a.code))).slice(0, 5).map((a) => ({
        id: `ac-${a.code}`, group: "الحسابات", label: `${a.code} – ${a.name}`, icon: <ListTree size={16} />, run: go("/accounts"),
      })),
      ...ITEMS.filter((i) => m(i.name) || m(i.barcode) || m(i.code)).slice(0, 5).map((i) => ({
        id: `i-${i.code}`, group: "الأصناف", label: i.name, sub: i.barcode, icon: <Boxes size={16} />, run: act({ kind: "kpi", key: "inventory", period: "month" }),
      })),
    ];
    return out;
  }, [q, entries, openModal, router, setPalette]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); results[idx]?.run(); }
  };

  let lastGroup = "";
  return (
    <div className="no-print anim-fade fixed inset-0 z-[65] flex items-start justify-center bg-black/65 p-3 pt-[8dvh] backdrop-blur-[2px] md:pt-[12dvh]" onMouseDown={(e) => e.target === e.currentTarget && setPalette(false)}>
      <div role="dialog" aria-label="البحث الشامل" className="anim-pop flex max-h-[75dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={18} className="text-muted" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }} onKeyDown={onKey}
            placeholder="ابحث عن قيد، عميل، مورد، حساب، صنف أو صفحة…" aria-label="بحث شامل"
            className="h-12 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted" />
          <kbd className="rounded border border-line bg-surface-2 px-1.5 text-[10px] text-muted">Esc</kbd>
        </div>
        <ul className="scroll-thin overflow-y-auto p-1.5">
          {results.map((r, i) => {
            const head = r.group !== lastGroup ? (lastGroup = r.group) : null;
            return (
              <li key={r.id}>
                {head && <div className="px-3 pb-1 pt-2 text-[11px] font-bold text-muted">{head}</div>}
                <button onMouseEnter={() => setIdx(i)} onClick={r.run}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors ${i === idx ? "bg-blue-soft text-accent" : "text-ink hover:bg-surface-2"}`}>
                  <span className="text-accent">{r.icon}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span>
                  {r.sub && <span dir="ltr" className="shrink-0 text-xs text-muted">{r.sub}</span>}
                  {i === idx && <CornerDownLeft size={13} className="text-accent" />}
                </button>
              </li>
            );
          })}
          {!results.length && (
            <li className="flex flex-col items-center gap-1 px-3 py-8 text-sm text-muted"><FileText size={22} /> لا توجد نتائج لـ «{q}»</li>
          )}
        </ul>
      </div>
    </div>
  );
}
