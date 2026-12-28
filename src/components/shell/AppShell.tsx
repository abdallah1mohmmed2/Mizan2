"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import {
  ArrowLeftRight, BookOpen, Bot, ClipboardCheck, Coins, FileSpreadsheet, Landmark, LayoutDashboard,
  MoreHorizontal, PackageCheck, PackagePlus, Plus, Receipt, RotateCcw, Ruler, Search, Send,
  ShoppingCart, UserPlus, WalletCards, X,
} from "lucide-react";
import { AppProvider, useApp } from "../AppProvider";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { CommandPalette } from "./CommandPalette";
import { AssistantDrawer } from "./AssistantDrawer";
import { ModalHost } from "../modals/ModalHost";
import { Toasts } from "../ui/ui";
import { OfflineIndicator, ServiceWorkerRegistrar } from "./PwaControls";
import { CloudAuthProvider } from "../cloud/CloudAuthProvider";
import { applyThemeToDocument, loadThemeSettings } from "@/lib/app-prefs";
import { OnboardingWizard } from "../onboarding/OnboardingWizard";
import { GlobalVoiceAssistant } from "./GlobalVoiceAssistant";

import { isNavSlugVisible } from "@/lib/ui-visibility";

function BottomNav() {
  const path = usePathname();
  const { setMobileNav, setQuickSheet, setAssistant, businessProfile, uiMode } = useApp();
  const showJournal = isNavSlugVisible("journal", businessProfile, uiMode);
  const tab = (active: boolean) =>
    `flex flex-1 flex-col items-center gap-0.5 py-2 text-[10.5px] font-bold transition-colors ${active ? "text-accent" : "text-muted hover:text-ink"}`;
  return (
    <nav
      aria-label="التنقل السريع"
      className="no-print glass-surface fixed inset-x-0 bottom-0 z-40 flex items-end border-t pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_28px_-12px_rgba(15,23,42,0.14)] lg:hidden"
    >
      <Link href="/" className={tab(path === "/")}><LayoutDashboard size={20} />لوحة التحكم</Link>
      {showJournal ? (
        <Link href="/journal" className={tab(path === "/journal")}><BookOpen size={20} />القيود</Link>
      ) : (
        <Link href="/invoices" className={tab(path === "/invoices")}><Receipt size={20} />المبيعات</Link>
      )}
      <div className="flex flex-1 justify-center">
        <button
          onClick={() => setQuickSheet(true)}
          aria-label="عملية جديدة"
          className="btn-3d-primary -mt-5 grid h-14 w-14 place-items-center rounded-full ring-4 ring-paper"
        >
          <Plus size={25} strokeWidth={2.5} />
        </button>
      </div>
      <button onClick={() => setAssistant(true)} className={tab(false)}><Bot size={20} />المساعد</button>
      <button onClick={() => setMobileNav(true)} className={tab(false)}><MoreHorizontal size={20} />المزيد</button>
    </nav>
  );
}

function QuickSheet() {
  const { quickSheet, setQuickSheet, openModal } = useApp();
  if (!quickSheet) return null;
  const items = [
    { k: "invoice-pre", l: "فاتورة جديدة", i: <ShoppingCart size={20} /> },
    { k: "return-pre", l: "مردود جديد", i: <RotateCcw size={20} /> },
    { k: "quote-pre", l: "عرض سعر/طلبية", i: <FileSpreadsheet size={20} /> },
    { k: "stock-voucher-pre", l: "سند مخزني", i: <PackageCheck size={20} /> },
    { k: "simple-entry", l: "قيد بسيط", i: <ArrowLeftRight size={20} /> },
    { k: "journal", l: "قيد مركب", i: <BookOpen size={20} /> },
    { k: "remittance", l: "حوالة جديدة", i: <Send size={20} /> },
    { k: "fx-exchange", l: "صرف عملات", i: <Coins size={20} /> },
    { k: "cash-transfer", l: "تحويل صناديق", i: <Landmark size={20} /> },
    { k: "receipt", l: "سند قبض", i: <Receipt size={20} /> },
    { k: "payment", l: "سند صرف", i: <WalletCards size={20} /> },
    { k: "statement-lookup", l: "كشف سريع", i: <Search size={20} /> },
    { k: "quick-account", l: "حساب جديد", i: <UserPlus size={20} /> },
    { k: "quick-item", l: "صنف سريع", i: <PackagePlus size={20} /> },
    { k: "new-stocktake", l: "جلسة جرد", i: <ClipboardCheck size={20} /> },
    { k: "new-cashbox", l: "صندوق جديد", i: <Landmark size={20} /> },
    { k: "new-currency", l: "عملة جديدة", i: <Coins size={20} /> },
    { k: "new-metering", l: "مقاس جديد", i: <Ruler size={20} /> },
  ] as const;
  return (
    <div className="no-print fixed inset-0 z-[55] flex items-end bg-[var(--c-overlay)] backdrop-blur-md lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && setQuickSheet(false)}>
      <div className="anim-sheet glass-modal scroll-thin max-h-[82dvh] w-full overflow-y-auto rounded-t-[26px] p-4 pb-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-ink">الإدخال السريع</h2>
          <button onClick={() => setQuickSheet(false)} aria-label="إغلاق" className="rounded-xl p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><X size={18} /></button>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {items.map((it) => (
            <button
              key={it.k}
              onClick={() => openModal({ kind: it.k })}
              className="surface-card flex flex-col items-center gap-1.5 rounded-2xl px-1.5 py-3.5 text-center text-[11px] font-bold text-ink transition-all hover:border-accent/40 active:scale-[0.96]"
            >
              <span className="text-accent">{it.i}</span>
              <span className="leading-tight">{it.l}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { storageReady, storageError } = useApp();
  useEffect(() => {
    applyThemeToDocument(loadThemeSettings());
  }, []);
  if (!storageReady || storageError) {
    return (
      <main dir="rtl" className="app-backdrop grid min-h-dvh place-items-center p-6 text-center">
        <section className="glass-modal w-full max-w-lg rounded-[24px] p-7">
          <h1 className="text-xl font-extrabold text-ink">ميزان الذكي</h1>
          {!storageReady ? (
            <div className="mt-4 space-y-2.5">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden="true" />
              <p className="text-sm text-muted">جارٍ استعادة بياناتك من التخزين المحلي…</p>
            </div>
          ) : (
            <div role="alert" className="mt-4 rounded-2xl border border-bad-border bg-bad-soft p-4 text-sm leading-7 text-bad">
              <strong className="block">تعذر الوصول الآمن إلى البيانات المحلية</strong>
              <span>{storageError}</span>
              <p className="mt-2 text-ink/90">أوقفنا شاشة العمليات حتى لا تُدخل بيانات قد لا تُحفظ. لا تمسح بيانات المتصفح قبل أخذ نسخة احتياطية أو مراجعة المشكلة.</p>
            </div>
          )}
        </section>
      </main>
    );
  }
  return (
    <>
      <div id="app-root" className="app-backdrop flex min-h-dvh text-ink">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main key={path} className="anim-page-in flex-1 px-4 pb-28 pt-5 md:px-7 lg:pb-12 lg:pt-6">{children}</main>
        </div>
        <BottomNav />
      </div>
      <QuickSheet />
      <CommandPalette />
      <AssistantDrawer />
      <ModalHost />
      <OnboardingWizard />
      <GlobalVoiceAssistant />
      <Toasts />
      <OfflineIndicator />
      <ServiceWorkerRegistrar />
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AppProvider>
      <CloudAuthProvider>
        <Frame>{children}</Frame>
      </CloudAuthProvider>
    </AppProvider>
  );
}
