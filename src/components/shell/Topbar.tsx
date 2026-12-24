"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowLeftRight, Bell, BookOpen, Bot, Building2, ChevronDown, ClipboardCheck, Cloud, Coins,
  FileSpreadsheet, GitBranch, Info, Keyboard, Landmark, Menu, PackageCheck, PackagePlus, Plus, Receipt,
  RotateCcw, Ruler, Search, Send, Settings, ShieldCheck, ShoppingCart, UserPlus, WalletCards, XCircle,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { CURRENCIES, CUR_CODES } from "@/lib/format";
import { Logo } from "./Sidebar";
import { Badge } from "../ui/ui";
import { PWAInstallButton } from "./PwaControls";
import { useCloudAuth } from "../cloud/CloudAuthProvider";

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
  const groups = [
    {
      title: "تهيئة الفواتير والمستندات",
      items: [
        { k: "invoice-pre", l: "فاتورة جديدة (تهيئة)", s: "", i: <ShoppingCart size={15} /> },
        { k: "return-pre", l: "مردود جديد", s: "", i: <RotateCcw size={15} /> },
        { k: "quote-pre", l: "عرض سعر / طلبية", s: "", i: <FileSpreadsheet size={15} /> },
        { k: "stock-voucher-pre", l: "سند مخزني / تحويل", s: "", i: <PackageCheck size={15} /> },
      ],
    },
    {
      title: "الإدخال المالي السريع",
      items: [
        { k: "simple-entry", l: "قيد بسيط", s: "", i: <ArrowLeftRight size={15} /> },
        { k: "journal", l: "قيد مركب", s: "Alt+N", i: <BookOpen size={15} /> },
        { k: "remittance", l: "حوالة جديدة", s: "", i: <Send size={15} /> },
        { k: "fx-exchange", l: "صرف عملات", s: "", i: <Coins size={15} /> },
        { k: "cash-transfer", l: "تحويل صناديق / بنوك", s: "", i: <Landmark size={15} /> },
        { k: "receipt", l: "سند قبض", s: "Alt+R", i: <Receipt size={15} /> },
        { k: "payment", l: "سند صرف", s: "Alt+V", i: <WalletCards size={15} /> },
      ],
    },
    {
      title: "بحث وتهيئة وإضافة سريعة",
      items: [
        { k: "statement-lookup", l: "كشف حساب سريع", s: "", i: <Search size={15} /> },
        { k: "quick-account", l: "إضافة حساب (عميل/مورد…)", s: "", i: <UserPlus size={15} /> },
        { k: "quick-item", l: "إضافة صنف سريع", s: "", i: <PackagePlus size={15} /> },
        { k: "new-stocktake", l: "جلسة جرد جديدة", s: "", i: <ClipboardCheck size={15} /> },
        { k: "new-cashbox", l: "صندوق / بنك جديد", s: "", i: <Landmark size={15} /> },
        { k: "new-currency", l: "عملة جديدة", s: "", i: <Coins size={15} /> },
        { k: "new-metering", l: "مقاس جديد (تمتير)", s: "", i: <Ruler size={15} /> },
      ],
    },
  ] as const;

  return (
    <div ref={ref} className="relative hidden md:block">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-navy-800 px-3 text-sm font-bold text-white hover:bg-navy-700">
        <Plus size={16} /> جديد <ChevronDown size={14} />
      </button>
      {open && (
        <div role="menu" className="scroll-thin anim-pop absolute end-0 top-full z-50 mt-1.5 max-h-[80dvh] w-72 overflow-y-auto rounded-lg border border-line bg-white p-1.5 shadow-xl">
          {groups.map((g, gi) => (
            <div key={g.title} className={gi > 0 ? "mt-1.5 border-t border-line pt-1.5" : ""}>
              <div className="px-2.5 py-1 text-[10.5px] font-extrabold text-muted">{g.title}</div>
              {g.items.map((it) => (
                <button key={it.k} role="menuitem" onClick={() => { setOpen(false); openModal({ kind: it.k }); }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-bold text-navy-900 hover:bg-navy-50">
                  <span className="text-blue-mid">{it.i}</span>
                  <span>{it.l}</span>
                  {it.s && <kbd dir="ltr" className="ms-auto rounded border border-line bg-slate-50 px-1.5 text-[10px] text-muted">{it.s}</kbd>}
                </button>
              ))}
            </div>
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
          <div className="mb-1 text-xs font-bold text-navy-900">أسعار الصرف (مقابل العملة الأساسية: {CURRENCIES[company.baseCurrency].name})</div>
          {CUR_CODES.map((c) => (
            <div key={c} className="mb-1.5 flex items-center gap-2 text-xs">
              <span className="w-24 text-muted">1 {CURRENCIES[c].name}</span>
              <span>=</span>
              <input type="number" min={0.0000001} step="any" value={c === company.baseCurrency ? 1 : rates[c]} disabled={c === company.baseCurrency} onChange={(e) => setRate(c, Number(e.target.value) || 0)}
                className="h-8 w-24 rounded-md border border-line px-2 text-sm num disabled:bg-slate-100" aria-label={`سعر ${CURRENCIES[c].name}`} />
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
  const { openModal, company } = useApp();
  const initials = (company.user || "م").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(" ");
  return (
    <div ref={ref} className="md:relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-9 items-center gap-2 rounded-md ps-1 pe-1 hover:bg-navy-50 md:pe-2">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-navy-800 text-xs font-bold text-white">{initials}</span>
        <span className="hidden text-start leading-tight xl:block">
          <span className="block text-xs font-bold text-navy-900">{company.user}</span>
          <span className="block text-[10px] text-muted">{company.role}</span>
        </span>
        <ChevronDown size={13} className="hidden text-muted md:block" />
      </button>
      {open && (
        <div className={`${panelCls} md:w-64`}>
          <div className="border-b border-line bg-navy-50 px-4 py-3">
            <div className="text-sm font-bold text-navy-900">{company.user}</div>
            <div className="text-xs text-muted">{company.role} • {company.branch}</div>
          </div>
          <div className="p-1">
            <Link href="/users" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-50">
              <span className="text-blue-mid"><ShieldCheck size={15} /></span>المستخدمون والأدوار
            </Link>
            <Link href="/company" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-50">
              <span className="text-blue-mid"><Settings size={15} /></span>إعدادات الشركة
            </Link>
            <Link href="/cloud" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-50">
              <span className="text-blue-mid"><Cloud size={15} /></span>المزامنة السحابية والحساب
            </Link>
            <Link href="/branches" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-50">
              <span className="text-blue-mid"><GitBranch size={15} /></span>الشركات والفروع
            </Link>
            <button onClick={() => { setOpen(false); openModal({ kind: "shortcuts" }); }} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-50">
              <span className="text-blue-mid"><Keyboard size={15} /></span>اختصارات لوحة المفاتيح
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CompanyChip() {
  const { open, setOpen, ref } = usePopover();
  const { company, companies, activeCompanyId, switchCompanyWorkspace, toast } = useApp();
  return (
    <div ref={ref} className="relative hidden xl:block">
      <button onClick={() => setOpen(!open)} className="flex h-9 items-center gap-2 rounded-md border border-line bg-white px-2.5 text-start hover:bg-navy-50">
        <Building2 size={16} className="text-blue-mid" />
        <span className="leading-tight">
          <span className="block max-w-44 truncate text-xs font-bold text-navy-900">{company.name}</span>
          <span className="block max-w-44 truncate text-[10px] text-muted">{company.branch}</span>
        </span>
        <ChevronDown size={13} className="text-muted" />
      </button>
      {open && (
        <div className="anim-pop absolute start-0 top-full z-50 mt-1.5 w-80 rounded-lg border border-line bg-white p-1.5 shadow-xl">
          <div className="px-2.5 py-1 text-[11px] font-bold text-muted">الشركات المعزولة محلياً</div>
          <div className="space-y-1">
            {companies.map((c) => {
              const active = c.id === activeCompanyId;
              return (
                <button key={c.id} onClick={() => {
                  setOpen(false);
                  if (active) return;
                  void switchCompanyWorkspace(c.id).then((res) => {
                    if (!res.ok) toast("error", "تعذر التبديل", res.error);
                    else toast("success", "تم التبديل إلى الشركة", c.name);
                  });
                }} className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-start text-xs font-bold ${active ? "bg-navy-50 text-navy-900" : "text-ink hover:bg-slate-50"}`}>
                  <span className="truncate">{c.name}</span>
                  {active ? <Badge tone="green">نشطة</Badge> : <Badge tone="gray">{c.baseCurrency}</Badge>}
                </button>
              );
            })}
          </div>
          <div className="mt-1 border-t border-line pt-1">
            <Link href="/branches" onClick={() => setOpen(false)} className="flex w-full items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-bold text-blue-mid hover:bg-blue-soft">
              <GitBranch size={14} /> إدارة الشركات والفروع
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export function Topbar() {
  const { setMobileNav, setPalette, setAssistant } = useApp();
  const { user } = useCloudAuth();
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
        <PWAInstallButton />
        <NewMenu />
        <CurrencyMenu />
        <Link href="/cloud" aria-label="المزامنة السحابية" title={user ? `متصل سحابياً: ${user.email || user.displayName}` : "المزامنة السحابية (اختيارية)"}
          className="relative grid h-9 w-9 place-items-center rounded-md text-navy-800 hover:bg-navy-50">
          <Cloud size={19} className={user ? "text-ok" : "text-muted"} />
          {user && <span className="absolute bottom-1.5 end-1.5 h-2 w-2 rounded-full bg-ok ring-2 ring-white" />}
        </Link>
        <IconBtn label="المساعد المحاسبي الذكي (Alt+A)" onClick={() => setAssistant(true)}><Bot size={20} className="text-blue-mid" /></IconBtn>
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  );
}
