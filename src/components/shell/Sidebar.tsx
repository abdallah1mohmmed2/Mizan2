"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, LogOut, PanelRightClose, PanelRightOpen, Scale, SlidersHorizontal, X } from "lucide-react";
import { NAV, hrefOf } from "@/lib/nav";
import { getNavLabel } from "@/lib/business-profiles";
import { isNavSlugVisible } from "@/lib/ui-visibility";
import { useApp } from "../AppProvider";

export function Logo({ compact = false }: { compact?: boolean; dark?: boolean }) {
  const { businessProfile } = useApp();
  return (
    <div className="flex items-center gap-2.5">
      <div
        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white"
        style={{
          background: "linear-gradient(135deg, #2563eb 0%, #6366f1 55%, #7c3aed 100%)",
          boxShadow: "0 3px 0 #3730a3, 0 8px 18px -6px rgba(79,70,229,0.52), inset 0 1px 0 rgba(255,255,255,0.35)",
        }}
      >
        <Scale size={18} strokeWidth={2.2} />
      </div>
      {!compact && (
        <div className="leading-tight min-w-0">
          <div className="font-display text-[15.5px] font-extrabold text-ink truncate">ميزان الذكي</div>
          <div className="text-[10.5px] font-semibold text-accent truncate">{businessProfile.name}</div>
        </div>
      )}
    </div>
  );
}

function SidebarBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const { businessProfile, uiMode } = useApp();
  const activeSlug = path === "/" ? "" : path.split("/")[1];
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(NAV.map((g, i) => [g.title, i < 4 || g.items.some((x) => x.slug === activeSlug)])),
  );

  const visibleGroups = NAV.map((g) => ({
    ...g,
    items: g.items.filter((it) => isNavSlugVisible(it.slug, businessProfile, uiMode)),
  })).filter((g) => g.items.length > 0);

  return (
    <nav aria-label="القائمة الرئيسية" className="scroll-thin flex-1 overflow-y-auto px-3 py-4">
      {visibleGroups.map((g, gi) => {
        const isOpen = collapsed || open[g.title];
        return (
          <div key={g.title} className={gi > 0 ? "mt-4" : ""}>
            {!collapsed ? (
              <button
                onClick={() => setOpen((s) => ({ ...s, [g.title]: !s[g.title] }))}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-[11px] font-bold text-muted transition-colors hover:text-ink"
                aria-expanded={isOpen}
              >
                <span className="truncate">{g.title}</span>
                <ChevronDown size={13} className={`shrink-0 opacity-70 transition-transform duration-200 ${isOpen ? "" : "-rotate-90"}`} />
              </button>
            ) : (
              gi > 0 && <div className="mx-2.5 my-2.5 border-t border-line" />
            )}
            {isOpen && (
              <ul className="mt-1 space-y-1">
                {g.items.map((it) => {
                  const active = it.slug === activeSlug;
                  const Icon = it.icon;
                  const label = getNavLabel(it.slug, it.title, businessProfile);
                  return (
                    <li key={it.slug || "home"}>
                      <Link
                        href={hrefOf(it)}
                        onClick={onNavigate}
                        title={collapsed ? label : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`group flex items-center gap-2.5 rounded-full px-3 py-2 text-[13px] font-semibold transition-all ${collapsed ? "justify-center px-0" : ""} ${
                          active
                            ? "nav-pill-active"
                            : "text-sub hover:bg-surface-2/85 hover:text-ink"
                        }`}
                      >
                        <Icon
                          size={16}
                          strokeWidth={active ? 2.15 : 1.8}
                          className={`shrink-0 transition-transform group-hover:scale-105 ${active ? "text-white" : "text-muted group-hover:text-accent"}`}
                        />
                        {!collapsed && <span className="truncate">{label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function Sidebar() {
  const router = useRouter();
  const { sidebarCollapsed, toggleSidebar, mobileNav, setMobileNav, openOnboardingWizard, uiMode, toggleUiMode } = useApp();

  const handleBackToSectors = () => {
    setMobileNav(false);
    router.push("/");
    openOnboardingWizard();
  };

  return (
    <>
      <aside
        className={`no-print glass-surface sticky top-0 hidden h-dvh shrink-0 flex-col border-e transition-[width] duration-200 lg:flex ${
          sidebarCollapsed ? "w-[74px]" : "w-[254px]"
        }`}
        style={{ background: "var(--c-sidebar)", borderColor: "var(--c-sidebar-border)" }}
      >
        <div className={`flex h-16 items-center border-b border-line ${sidebarCollapsed ? "justify-center" : "px-4"}`}>
          <Logo compact={sidebarCollapsed} />
        </div>
        <SidebarBody collapsed={sidebarCollapsed} />
        <div className="space-y-1.5 border-t border-line p-2.5">
          <button
            type="button"
            onClick={toggleUiMode}
            title={uiMode === "simple" ? "إظهار شاشات المحاسبة المتقدمة (القيود، مراكز التكلفة، الأصول، الفروع، SQLite)" : "العودة للوضع المبسّط وإخفاء الشاشات المتقدمة"}
            aria-label={uiMode === "simple" ? "تفعيل وضع المحاسب المتقدم" : "العودة للوضع المبسّط"}
            className={`flex w-full items-center justify-center gap-2 rounded-full border px-3 py-2 text-xs font-bold transition-all ${
              uiMode === "advanced"
                ? "border-accent/35 bg-blue-soft/80 text-accent hover:bg-blue-soft"
                : "border-line bg-surface-2/80 text-sub hover:border-accent/30 hover:text-ink"
            }`}
          >
            <SlidersHorizontal size={14} className="shrink-0" />
            {!sidebarCollapsed && <span>{uiMode === "simple" ? "وضع المحاسب المتقدم" : "تفعيل الوضع المبسّط"}</span>}
          </button>
          <button
            type="button"
            onClick={handleBackToSectors}
            title="تسجيل الخروج والرجوع إلى قائمة اختيار الأقسام والأنشطة"
            aria-label="تسجيل الخروج والرجوع إلى قائمة الاختيار"
            className="flex w-full items-center justify-center gap-2 rounded-full border border-bad-border/70 bg-bad-soft/75 px-3 py-2 text-xs font-bold text-bad transition-all hover:bg-bad-soft hover:shadow-xs"
          >
            <LogOut size={15} className="shrink-0" />
            {!sidebarCollapsed && <span>تسجيل الخروج (الأقسام)</span>}
          </button>
          <button
            onClick={toggleSidebar}
            title="طي/توسيع القائمة (Alt+B)"
            className="flex w-full items-center justify-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            {sidebarCollapsed ? <PanelRightOpen size={17} /> : <><PanelRightClose size={16} /> طي القائمة</>}
          </button>
        </div>
      </aside>

      {mobileNav && (
        <div className="no-print fixed inset-0 z-[60] lg:hidden">
          <div className="anim-fade absolute inset-0 bg-[var(--c-overlay)] backdrop-blur-md" onClick={() => setMobileNav(false)} />
          <aside className="anim-drawer glass-modal absolute inset-y-0 start-0 flex w-[82%] max-w-xs flex-col rounded-e-[24px]">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <Logo />
              <button onClick={() => setMobileNav(false)} aria-label="إغلاق القائمة" className="rounded-xl p-1.5 text-muted hover:bg-surface-2 hover:text-ink">
                <X size={20} />
              </button>
            </div>
            <SidebarBody collapsed={false} onNavigate={() => setMobileNav(false)} />
            <div className="space-y-1.5 border-t border-line p-3">
              <button
                type="button"
                onClick={toggleUiMode}
                className={`flex w-full items-center justify-center gap-2 rounded-full border px-3 py-2 text-xs font-bold transition-all ${
                  uiMode === "advanced"
                    ? "border-accent/35 bg-blue-soft/80 text-accent"
                    : "border-line bg-surface-2/80 text-sub"
                }`}
              >
                <SlidersHorizontal size={14} className="shrink-0" />
                <span>{uiMode === "simple" ? "إظهار أدوات المحاسب المتقدم" : "العودة للوضع المبسّط"}</span>
              </button>
              <button
                type="button"
                onClick={handleBackToSectors}
                aria-label="تسجيل الخروج والرجوع إلى قائمة الاختيار"
                className="flex w-full items-center justify-center gap-2 rounded-full border border-bad-border/70 bg-bad-soft px-3 py-2.5 text-xs font-bold text-bad transition-all hover:brightness-95"
              >
                <LogOut size={15} className="shrink-0" />
                <span>تسجيل الخروج والرجوع للأقسام</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
