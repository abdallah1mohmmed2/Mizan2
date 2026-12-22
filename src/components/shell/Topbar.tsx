"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, Bell, BookOpen, Bot, Building2, ChevronDown, Coins, Info, Keyboard, LogOut, Menu,
  Plus, Receipt, Search, Settings, ShoppingBag, ShoppingCart, User, WalletCards, XCircle,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { COMPANY } from "@/lib/demo-data";
import { CURRENCIES, CUR_CODES, type CurCode } from "@/lib/format";
import { Logo } from "./Sidebar";
import { Badge } from "../ui/ui";

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);
  return { open, setOpen, ref };
}

const panelCls = "anim-pop fixed inset-x-2 top-14 z-50 overflow-hidden rounded-lg border border-line bg-white shadow-xl md:absolute md:inset-x-auto md:top-full md:mt-1.5 md:end-0";

function IconBtn({ children, label, onClick, badge, className = "" }: { children: ReactNode; label: string; onClick?: () => void; badge?: number; className?: string }) {
  return (
    <button onClick={onClick} aria-label={label} title={label}
      className={`relative grid h-9 w-9 place-items-center rounded-md text-navy-800 hover:bg-navy-50 ${className}`}>
      {children}
      {!!badge && <span className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">{badge}</span>}
    </button>
  );
}

function NewMenu() {
  const { open, setOpen, ref } = usePopover();
  const { openModal } = useApp();
  const items = [
    { k: "journal", l: "قيد يومية يدوي", s: "Alt+N", i: <BookOpen size={16} /> },
    { k: "sale", l: "فاتورة بيع", s: "Alt+S", i: <ShoppingCart size={16} /> },
    { k: "purchase", l: "فاتورة شراء", s: "Alt+P", i: <ShoppingBag size={16} /> },
    { k: "receipt", l: "سند قبض", s: "Alt+R", i: <Receipt size={16} /> },
    { k: "payment", l: "سند صرف", s: "Alt+V", i: <WalletCards size={16} /> },
  ] as const;
  return (
    <div ref={ref} className="relative hidden md:block">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-navy-800 px-3 text-sm font-bold text-white hover:bg-navy-700">
        <Plus size={16} /> جديد <ChevronDown size={14} />
      </button>
      {open && (
        <div role="menu" className="anim-pop absolute end-0 top-full z-50 mt-1.5 w-60 rounded-lg border border-line bg-white p-1 shadow-xl">
          {items.map((it) => (
            <button key={it.k} role="menuitem" onClick={() => { setOpen(false); openModal({ kind: it.k }); }}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-50">
              <span className="text-blue-mid">{it.i}</span>{it.l}
              <kbd dir="ltr" className="ms-auto rounded border border-line bg-slate-50 px-1.5 text-[10px] text-muted">{it.s}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CurrencyMenu() {
  const { open, setOpen, ref } = usePopover();
  const { displayCur, setDisplayCur, rates, setRate, toast, company } = useApp();
  return (
    <div ref={ref} className="relative hidden sm:block">
      <button onClick={() => setOpen(!open)} aria-expanded={open} title="عملة العرض وأسعار الصرف"
        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-navy-50">
        <Coins size={15} className="text-blue-mid" /> <span dir="ltr">{displayCur}</span> <ChevronDown size={13} />
      </button>
      {open && (
        <div className="anim-pop absolute end-0 top-full z-50 mt-1.5 w-80 rounded-lg border border-line bg-white p-3 shadow-xl">
          <div className="mb-2 text-xs font-bold text-navy-900">عملة عرض لوحة التحكم</div>
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {CUR_CODES.map((c) => (
              <button key={c} onClick={() => setDisplayCur(c)}
                className={`rounded-md border px-2 py-1.5 text-xs font-bold ${displayCur === c ? "border-navy-800 bg-navy-800 text-white" : "border-line text-navy-800 hover:bg-navy-50"}`}>
                {CURRENCIES[c].name}
              </button>
            ))}
          </div>
          <div className="mb-1 text-xs font-bold text-navy-900">أسعار الصرف (مقابل العملة الأساسية: ريال يمني)</div>
          {(["SAR", "USD"] as CurCode[]).map((c) => (
            <div key={c} className="mb-1.5 flex items-center gap-2 text-xs">
              <span className="w-24 text-muted">1 {CURRENCIES[c].name}</span>
              <span>=</span>
              <input type="number" min={0.0000001} step="any" value={rates[c]} disabled={c === company.baseCurrency} onChange={(e) => setRate(c, Number(e.target.value) || 0)}
                className="h-8 w-24 rounded-md border border-line px-2 text-sm num" aria-label={`سعر ${CURRENCIES[c].name}`} />
              <span className="text-muted">{CURRENCIES[company.baseCurrency].symbol}</span>
            </div>
          ))}
          <p className="mt-2 rounded bg-blue-soft p-2 text-[11px] leading-relaxed text-blue-mid">
            تغيير السعر يؤثر على المعاملات الجديدة وعلى عرض الأرقام فقط. القيود التاريخية تحتفظ بسعر الصرف المحفوظ وقت تسجيلها ولا تتغير.
          </p>
          <button onClick={() => { setOpen(false); toast("success", "تم تحديث أسعار الصرف", "ستُستخدم الأسعار الجديدة في المعاملات القادمة."); }}
            className="mt-2 h-8 w-full rounded-md bg-navy-800 text-xs font-bold text-white hover:bg-navy-700">تطبيق</button>
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const { open, setOpen, ref } = usePopover();
  const { alerts, readAlerts, markAlertsRead, openModal } = useApp();
  const unread = alerts.filter((a) => !readAlerts.has(a.id) && a.level !== "info").length;
  const ico = { danger: <XCircle size={16} className="text-bad" />, warn: <AlertTriangle size={16} className="text-warn" />, info: <Info size={16} className="text-blue-mid" /> };
  return (
    <div ref={ref} className="md:relative">
      <IconBtn label="الإشعارات" badge={unread} onClick={() => setOpen(!open)}><Bell size={19} /></IconBtn>
      {open && (
        <div className={`${panelCls} md:w-[26rem]`}>
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="text-sm font-bold text-navy-900">الإشعارات والتنبيهات المالية</span>
            <button onClick={markAlertsRead} className="text-xs font-semibold text-blue-mid hover:underline">تحديد الكل كمقروء</button>
          </div>
          <ul className="scroll-thin max-h-[60dvh] divide-y divide-line overflow-y-auto">
            {alerts.map((a) => (
              <li key={a.id}>
                <button onClick={() => { setOpen(false); if (a.target?.kind === "entry") openModal({ kind: "entry", id: a.target.id }); else if (a.target?.kind === "kpi") openModal({ kind: "kpi", key: a.target.key, period: "month" }); }}
                  className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-start hover:bg-slate-50 ${readAlerts.has(a.id) ? "opacity-60" : ""}`}>
                  <span className="mt-0.5">{ico[a.level]}</span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold text-navy-900">{a.title}</span>
                    <span className="block text-xs leading-relaxed text-muted">{a.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { open, setOpen, ref } = usePopover();
  const { openModal, toast } = useApp();
  return (
    <div ref={ref} className="md:relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-9 items-center gap-2 rounded-md ps-1 pe-1 hover:bg-navy-50 md:pe-2">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-navy-800 text-xs font-bold text-white">أ ح</span>
        <span className="hidden text-start leading-tight xl:block">
          <span className="block text-xs font-bold text-navy-900">{COMPANY.user}</span>
          <span className="block text-[10px] text-muted">{COMPANY.role}</span>
        </span>
        <ChevronDown size={13} className="hidden text-muted md:block" />
      </button>
      {open && (
        <div className={`${panelCls} md:w-64`}>
          <div className="border-b border-line bg-navy-50 px-4 py-3">
            <div className="text-sm font-bold text-navy-900">{COMPANY.user}</div>
            <div className="text-xs text-muted">{COMPANY.role} • مدير النظام</div>
          </div>
          <div className="p-1">
            {[
              { l: "الملف الشخصي", i: <User size={15} />, f: () => toast("info", "الملف الشخصي", "هذه الشاشة نموذجية في المرحلة الحالية.") },
              { l: "إعدادات الشركة", i: <Settings size={15} />, f: () => toast("info", "إعدادات الشركة", "ستتوفر في مرحلة الإدارة والنظام.") },
              { l: "اختصارات لوحة المفاتيح", i: <Keyboard size={15} />, f: () => openModal({ kind: "shortcuts" }) },
              { l: "تسجيل الخروج", i: <LogOut size={15} />, f: () => toast("info", "تسجيل الخروج", "لا توجد مصادقة في النموذج الأولي.") },
            ].map((x) => (
              <button key={x.l} onClick={() => { setOpen(false); x.f(); }} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-50">
                <span className="text-blue-mid">{x.i}</span>{x.l}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CompanyChip() {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative hidden xl:block">
      <button onClick={() => setOpen(!open)} className="flex h-9 items-center gap-2 rounded-md border border-line bg-white px-2.5 text-start hover:bg-navy-50">
        <Building2 size={16} className="text-blue-mid" />
        <span className="leading-tight">
          <span className="block text-xs font-bold text-navy-900">{COMPANY.name}</span>
          <span className="block text-[10px] text-muted">{COMPANY.branch}</span>
        </span>
        <ChevronDown size={13} className="text-muted" />
      </button>
      {open && (
        <div className="anim-pop absolute start-0 top-full z-50 mt-1.5 w-72 rounded-lg border border-line bg-white p-1 shadow-xl">
          <div className="px-3 py-1.5 text-[11px] font-bold text-muted">الشركة والفرع الحالي</div>
          <div className="flex items-center justify-between rounded-md bg-navy-50 px-3 py-2 text-sm font-bold text-navy-900">
            {COMPANY.branch} <Badge tone="green">نشط</Badge>
          </div>
          <div className="px-3 py-2 text-xs leading-relaxed text-muted">تعدد الشركات والفروع مع عزل البيانات مخطط له في مرحلة «الفروع والمؤسسات».</div>
        </div>
      )}
    </div>
  );
}

export function Topbar() {
  const { setMobileNav, setPalette, setAssistant } = useApp();
  return (
    <header className="no-print sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-white/95 px-3 backdrop-blur md:px-5">
      <IconBtn label="فتح القائمة" onClick={() => setMobileNav(true)} className="lg:hidden"><Menu size={21} /></IconBtn>
      <div className="lg:hidden"><Logo compact dark={false} /></div>
      <CompanyChip />
      <button onClick={() => setPalette(true)} aria-label="بحث شامل" className="mx-1 flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-paper px-3 text-start text-sm text-muted hover:border-navy-200 md:max-w-md">
        <Search size={16} className="shrink-0" />
        <span className="truncate">بحث شامل: قيد، عميل، حساب، صنف…</span>
        <kbd dir="ltr" className="ms-auto hidden rounded border border-line bg-white px-1.5 text-[10px] md:block">Ctrl K</kbd>
      </button>
      <div className="ms-auto flex items-center gap-1">
        <NewMenu />
        <CurrencyMenu />
        <IconBtn label="المساعد المحاسبي الذكي (Alt+A)" onClick={() => setAssistant(true)}><Bot size={20} className="text-blue-mid" /></IconBtn>
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  );
}
