"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowLeftRight, Bell, BookOpen, Bot, Building2, ChevronDown, ClipboardCheck, Cloud, Coins,
  FileSpreadsheet, GitBranch, Info, Keyboard, Landmark, LogOut, Menu, Mic, Moon, PackageCheck, PackagePlus, Plus, Receipt,
  RotateCcw, Ruler, Search, Send, Settings, ShieldCheck, ShoppingCart, Sun, UserPlus, WalletCards, XCircle,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { CURRENCIES, CUR_CODES } from "@/lib/format";
import { applyThemeToDocument, loadThemeSettings, saveThemeSettings } from "@/lib/app-prefs";
import { Logo } from "./Sidebar";
import { Badge } from "../ui/ui";
import { PWAInstallButton } from "./PwaControls";
import { useCloudAuth } from "../cloud/CloudAuthProvider";
import { isNavSlugVisible } from "@/lib/ui-visibility";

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

const panelCls = "anim-pop fixed inset-x-2 top-14 z-50 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl md:absolute md:inset-x-auto md:top-full md:mt-2 md:end-0";

function IconBtn({ children, label, onClick, badge, className = "" }: { children: ReactNode; label: string; onClick?: () => void; badge?: number; className?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`relative grid h-9 w-9 place-items-center rounded-lg text-sub transition-colors hover:bg-surface-2 hover:text-ink ${className}`}
    >
      {children}
      {!!badge && (
        <span className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-bad-btn px-1 text-[10px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  );
}

function ThemeToggle() {
  const [mode, setMode] = useState<"dark" | "light">(() => loadThemeSettings().mode);

  useEffect(() => {
    const sync = () => setMode(loadThemeSettings().mode);
    window.addEventListener("mizan-theme-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("mizan-theme-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggle = () => {
    const current = loadThemeSettings();
    const nextMode = mode === "dark" ? "light" : "dark";
    const next = { ...current, mode: nextMode as "dark" | "light" };
    saveThemeSettings(next);
    applyThemeToDocument(next);
    setMode(nextMode);
    window.dispatchEvent(new Event("mizan-theme-changed"));
  };

  return (
    <IconBtn
      label={mode === "dark" ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن"}
      onClick={toggle}
    >
      {mode === "dark" ? <Sun size={18} className="text-warn" /> : <Moon size={18} className="text-accent" />}
    </IconBtn>
  );
}

function NewMenu() {
  const { open, setOpen, ref } = usePopover();
  const { openModal, businessProfile, uiMode } = useApp();
  const rawGroups = [
    {
      title: "تهيئة الفواتير والمستندات",
      items: [
        { k: "invoice-pre", slug: "sales", l: "فاتورة جديدة (تهيئة)", s: "", i: <ShoppingCart size={15} /> },
        { k: "return-pre", slug: "returns", l: "مردود جديد", s: "", i: <RotateCcw size={15} /> },
        { k: "quote-pre", slug: "quotes", l: "عرض سعر / طلبية", s: "", i: <FileSpreadsheet size={15} /> },
        { k: "stock-voucher-pre", slug: "inventory", l: "سند مخزني / تحويل", s: "", i: <PackageCheck size={15} /> },
      ],
    },
    {
      title: "الإدخال المالي السريع",
      items: [
        { k: "simple-entry", slug: "journal", l: "قيد بسيط", s: "", i: <ArrowLeftRight size={15} /> },
        { k: "journal", slug: "journal", l: "قيد مركب", s: "Alt+N", i: <BookOpen size={15} /> },
        { k: "remittance", slug: "vouchers", l: "حوالة جديدة", s: "", i: <Send size={15} /> },
        { k: "fx-exchange", slug: "cash-banks", l: "صرف عملات", s: "", i: <Coins size={15} /> },
        { k: "cash-transfer", slug: "cash-banks", l: "تحويل صناديق / بنوك", s: "", i: <Landmark size={15} /> },
        { k: "receipt", slug: "vouchers", l: "سند قبض", s: "Alt+R", i: <Receipt size={15} /> },
        { k: "payment", slug: "vouchers", l: "سند صرف", s: "Alt+V", i: <WalletCards size={15} /> },
      ],
    },
    {
      title: "بحث وتهيئة وإضافة سريعة",
      items: [
        { k: "statement-lookup", slug: "parties", l: "كشف حساب سريع", s: "", i: <Search size={15} /> },
        { k: "quick-account", slug: "parties", l: "إضافة حساب (عميل/مورد…)", s: "", i: <UserPlus size={15} /> },
        { k: "quick-item", slug: "inventory", l: "إضافة صنف سريع", s: "", i: <PackagePlus size={15} /> },
        { k: "new-stocktake", slug: "audit-tools", l: "جلسة جرد جديدة", s: "", i: <ClipboardCheck size={15} /> },
        { k: "new-cashbox", slug: "cash-banks", l: "صندوق / بنك جديد", s: "", i: <Landmark size={15} /> },
        { k: "new-currency", slug: "settings", l: "عملة جديدة", s: "", i: <Coins size={15} /> },
        { k: "new-metering", slug: "metering", l: "مقاس جديد (تمتير)", s: "", i: <Ruler size={15} /> },
      ],
    },
  ] as const;

  const groups = rawGroups
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => isNavSlugVisible(it.slug, businessProfile, uiMode)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div ref={ref} className="relative hidden md:block">
      <button
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn-3d-primary inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-bold"
      >
        <Plus size={16} strokeWidth={2.5} /> جديد <ChevronDown size={14} />
      </button>
      {open && (
        <div role="menu" className="scroll-thin anim-pop absolute end-0 top-full z-50 mt-2 max-h-[80dvh] w-72 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-2xl">
          {groups.map((g, gi) => (
            <div key={g.title} className={gi > 0 ? "mt-1.5 border-t border-line pt-1.5" : ""}>
              <div className="px-2.5 py-1 text-[10.5px] font-bold text-muted">{g.title}</div>
              {g.items.map((it) => (
                <button
                  key={it.k}
                  role="menuitem"
                  onClick={() => { setOpen(false); openModal({ kind: it.k }); }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
                >
                  <span className="text-accent">{it.i}</span>
                  <span>{it.l}</span>
                  {it.s && <kbd dir="ltr" className="ms-auto rounded border border-line bg-surface-2 px-1.5 text-[10px] text-muted">{it.s}</kbd>}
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
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        title="عملة العرض وأسعار الصرف"
        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-bold text-ink transition-colors hover:border-line-strong hover:bg-surface-3"
      >
        <Coins size={15} className="text-accent" /> <span dir="ltr">{displayCur}</span> <ChevronDown size={13} className="text-muted" />
      </button>
      {open && (
        <div className="anim-pop absolute end-0 top-full z-50 mt-2 w-80 rounded-xl border border-line bg-surface p-3.5 shadow-2xl">
          <div className="mb-2 text-xs font-bold text-ink">عملة عرض لوحة التحكم</div>
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {CUR_CODES.map((c) => (
              <button
                key={c}
                onClick={() => setDisplayCur(c)}
                className={`rounded-lg border px-2 py-1.5 text-xs font-bold transition-colors ${
                  displayCur === c
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-line bg-surface-2 text-ink hover:bg-surface-3"
                }`}
              >
                {CURRENCIES[c].name}
              </button>
            ))}
          </div>
          <div className="mb-1.5 text-xs font-bold text-ink">أسعار الصرف (مقابل {CURRENCIES[company.baseCurrency].name})</div>
          {CUR_CODES.map((c) => (
            <div key={c} className="mb-1.5 flex items-center gap-2 text-xs">
              <span className="w-24 text-muted">1 {CURRENCIES[c].name}</span>
              <span className="text-muted">=</span>
              <input
                type="number"
                min={0.0000001}
                step="any"
                value={c === company.baseCurrency ? 1 : rates[c]}
                disabled={c === company.baseCurrency}
                onChange={(e) => setRate(c, Number(e.target.value) || 0)}
                className="num h-8 w-24 rounded-md border border-line bg-surface-2 px-2 text-sm text-ink disabled:opacity-60"
                aria-label={`سعر ${CURRENCIES[c].name}`}
              />
              <span className="text-muted">{CURRENCIES[company.baseCurrency].symbol}</span>
            </div>
          ))}
          <p className="mt-2 rounded-lg border border-accent/20 bg-blue-soft p-2 text-[11px] leading-relaxed text-accent">
            تغيير السعر يؤثر على المعاملات الجديدة وعلى العرض فقط؛ القيود التاريخية تحتفظ بسعرها وقت التسجيل.
          </p>
          <button
            onClick={() => { setOpen(false); toast("success", "تم تحديث أسعار الصرف", "ستُستخدم الأسعار الجديدة في المعاملات القادمة."); }}
            className="mt-2.5 h-8 w-full rounded-lg bg-accent text-xs font-bold text-accent-ink hover:bg-accent-hover"
          >
            تطبيق
          </button>
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const { open, setOpen, ref } = usePopover();
  const { alerts, readAlerts, markAlertsRead, openModal } = useApp();
  const unread = alerts.filter((a) => !readAlerts.has(a.id) && a.level !== "info").length;
  const ico = { danger: <XCircle size={16} className="text-bad" />, warn: <AlertTriangle size={16} className="text-warn" />, info: <Info size={16} className="text-accent" /> };
  return (
    <div ref={ref} className="md:relative">
      <IconBtn label="الإشعارات" badge={unread} onClick={() => setOpen(!open)}><Bell size={18} /></IconBtn>
      {open && (
        <div className={`${panelCls} md:w-[26rem]`}>
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="text-sm font-bold text-ink">الإشعارات والتنبيهات المالية</span>
            <button onClick={markAlertsRead} className="text-xs font-semibold text-accent hover:underline">تحديد الكل كمقروء</button>
          </div>
          <ul className="scroll-thin max-h-[60dvh] divide-y divide-line overflow-y-auto">
            {alerts.length === 0 && (
              <li className="px-4 py-8 text-center text-xs text-muted">لا توجد تنبيهات نشطة حالياً.</li>
            )}
            {alerts.map((a) => (
              <li key={a.id}>
                <button
                  onClick={() => {
                    setOpen(false);
                    if (a.target?.kind === "entry") openModal({ kind: "entry", id: a.target.id });
                    else if (a.target?.kind === "kpi") openModal({ kind: "kpi", key: a.target.key, period: "month" });
                  }}
                  className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-start transition-colors hover:bg-surface-2 ${readAlerts.has(a.id) ? "opacity-60" : ""}`}
                >
                  <span className="mt-0.5 shrink-0">{ico[a.level]}</span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold text-ink">{a.title}</span>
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
  const router = useRouter();
  const { open, setOpen, ref } = usePopover();
  const { openModal, company, openOnboardingWizard } = useApp();
  const initials = (company.user || "م").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(" ");
  return (
    <div ref={ref} className="md:relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-9 items-center gap-2 rounded-lg ps-1 pe-1 transition-colors hover:bg-surface-2 md:pe-2">
        <span className="grid h-8 w-8 place-items-center rounded-full border border-accent/30 bg-blue-soft text-xs font-extrabold text-accent">{initials}</span>
        <span className="hidden text-start leading-tight xl:block">
          <span className="block text-xs font-bold text-ink">{company.user}</span>
          <span className="block text-[10px] text-muted">{company.role}</span>
        </span>
        <ChevronDown size={13} className="hidden text-muted md:block" />
      </button>
      {open && (
        <div className={`${panelCls} md:w-64`}>
          <div className="border-b border-line bg-surface-2 px-4 py-3">
            <div className="text-sm font-bold text-ink">{company.user}</div>
            <div className="text-xs text-muted">{company.role} · {company.branch}</div>
          </div>
          <div className="p-1.5">
            <Link href="/users" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              <span className="text-accent"><ShieldCheck size={15} /></span>المستخدمون والأدوار
            </Link>
            <Link href="/company" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              <span className="text-accent"><Settings size={15} /></span>إعدادات الشركة
            </Link>
            <Link href="/settings" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              <span className="text-accent"><Sun size={15} /></span>المظهر والتفضيلات
            </Link>
            <Link href="/cloud" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              <span className="text-accent"><Cloud size={15} /></span>المزامنة السحابية والحساب
            </Link>
            <Link href="/branches" onClick={() => setOpen(false)} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              <span className="text-accent"><GitBranch size={15} /></span>الشركات والفروع
            </Link>
            <button onClick={() => { setOpen(false); openModal({ kind: "shortcuts" }); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              <span className="text-accent"><Keyboard size={15} /></span>اختصارات لوحة المفاتيح
            </button>
            <div className="my-1 border-t border-line" />
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/");
                openOnboardingWizard();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-bold text-bad transition-colors hover:bg-bad-soft"
            >
              <LogOut size={15} />
              <span>تسجيل الخروج (اختيار قسم)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CompanyChip() {
  const { open, setOpen, ref } = usePopover();
  const { company, companies, workspaceCompanyId: activeCompanyId, switchCompanyWorkspace, toast } = useApp();
  return (
    <div ref={ref} className="relative hidden xl:block">
      <button onClick={() => setOpen(!open)} className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 text-start transition-colors hover:border-line-strong hover:bg-surface-3">
        <Building2 size={15} className="text-accent" />
        <span className="leading-tight">
          <span className="block max-w-44 truncate text-xs font-bold text-ink">{company.name}</span>
          <span className="block max-w-44 truncate text-[10px] text-muted">{company.branch}</span>
        </span>
        <ChevronDown size={13} className="text-muted" />
      </button>
      {open && (
        <div className="anim-pop absolute start-0 top-full z-50 mt-2 w-80 rounded-xl border border-line bg-surface p-1.5 shadow-2xl">
          <div className="px-2.5 py-1 text-[11px] font-bold text-muted">الشركات المعزولة محلياً</div>
          <div className="space-y-1">
            {companies.map((c) => {
              const active = c.id === activeCompanyId;
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    setOpen(false);
                    if (active) return;
                    void switchCompanyWorkspace(c.id).then((res) => {
                      if (!res.ok) toast("error", "تعذر التبديل", res.error);
                      else toast("success", "تم التبديل إلى الشركة", c.name);
                    });
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-bold transition-colors ${
                    active ? "bg-blue-soft text-accent" : "text-ink hover:bg-surface-2"
                  }`}
                >
                  <span className="truncate">{c.name}</span>
                  {active ? <Badge tone="green">نشطة</Badge> : <Badge tone="gray">{c.baseCurrency}</Badge>}
                </button>
              );
            })}
          </div>
          <div className="mt-1 border-t border-line pt-1">
            <Link href="/branches" onClick={() => setOpen(false)} className="flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold text-accent hover:bg-blue-soft">
              <GitBranch size={14} /> إدارة الشركات والفروع
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export function Topbar() {
  const router = useRouter();
  const { setMobileNav, setPalette, setAssistant, openOnboardingWizard } = useApp();
  const { user } = useCloudAuth();
  return (
    <header className="no-print glass-surface sticky top-0 z-40 flex h-16 shrink-0 items-center gap-1.5 border-b px-2.5 sm:gap-3 sm:px-4 md:px-6">
      <IconBtn label="فتح القائمة" onClick={() => setMobileNav(true)} className="lg:hidden"><Menu size={20} /></IconBtn>
      <div className="lg:hidden"><Logo compact /></div>
      <CompanyChip />
      <div className="flex h-9 min-w-0 shrink-0 items-center gap-1 rounded-full border border-line bg-surface/80 px-1.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] transition-all hover:border-accent/40 hover:bg-surface sm:h-10 sm:flex-1 sm:shrink sm:ps-3.5 sm:pe-1.5 md:max-w-sm">
        <button
          type="button"
          onClick={() => setPalette(true)}
          aria-label="بحث شامل"
          className="flex h-full min-w-0 items-center justify-center gap-2 px-1 text-start text-[13px] text-muted sm:flex-1 sm:justify-start sm:px-0"
        >
          <Search size={15} className="shrink-0 text-accent/80" />
          <span className="hidden truncate sm:inline">ابحث عن قيد أو عميل أو صنف…</span>
          <kbd dir="ltr" className="ms-auto hidden rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-muted md:block">Ctrl K</kbd>
        </button>
        <span className="h-4 w-px shrink-0 bg-line sm:hidden" aria-hidden="true" />
        <button
          type="button"
          data-voice-btn="true"
          onClick={() => {
            setPalette(true);
            window.setTimeout(() => {
              window.dispatchEvent(new CustomEvent("mizan-voice-search"));
            }, 90);
          }}
          title="بحث صوتي شامل (Alt+M)"
          aria-label="بحث صوتي شامل"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-accent transition-colors hover:bg-blue-soft"
        >
          <Mic size={15} />
        </button>
      </div>
      <div className="ms-auto flex items-center gap-1 sm:gap-1.5">
        <PWAInstallButton />
        <NewMenu />
        <CurrencyMenu />
        <div className="mx-0.5 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
        <ThemeToggle />
        <Link
          href="/cloud"
          aria-label="المزامنة السحابية"
          title={user ? `متصل سحابياً: ${user.email || user.displayName}` : "المزامنة السحابية (اختيارية)"}
          className="relative hidden h-9 w-9 place-items-center rounded-xl text-sub transition-colors hover:bg-surface-2 hover:text-ink sm:grid"
        >
          <Cloud size={17} className={user ? "text-ok" : "text-muted"} />
          {user && <span className="absolute bottom-1.5 end-1.5 h-2 w-2 rounded-full bg-ok ring-2 ring-surface" />}
        </Link>
        <IconBtn label="المساعد المحاسبي (Alt+A)" onClick={() => setAssistant(true)} className="hidden sm:grid"><Bot size={18} className="text-muted hover:text-ink" /></IconBtn>
        <Notifications />
        <button
          type="button"
          onClick={() => {
            router.push("/");
            openOnboardingWizard();
          }}
          title="تسجيل الخروج والرجوع إلى قائمة اختيار الأقسام"
          aria-label="تسجيل الخروج"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-bad-border/70 bg-bad-soft/80 px-2.5 text-xs font-bold text-bad transition-all hover:bg-bad-soft hover:shadow-xs sm:px-3"
        >
          <LogOut size={15} className="shrink-0" />
          <span className="hidden sm:inline">تسجيل الخروج</span>
        </button>
        <ProfileMenu />
      </div>
    </header>
  );
}
