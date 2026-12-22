"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, PanelRightClose, PanelRightOpen, Scale, X } from "lucide-react";
import { NAV, hrefOf } from "@/lib/nav";
import { useApp } from "../AppProvider";

export function Logo({ compact = false, dark = true }: { compact?: boolean; dark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-blue-mid to-navy-600 text-white shadow ring-1 ring-white/20">
        <Scale size={20} strokeWidth={2.2} />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`text-[17px] font-extrabold ${dark ? "text-white" : "text-navy-900"}`}>ميزان الذكي</div>
          <div dir="ltr" className={`text-start text-[10px] font-semibold tracking-wide ${dark ? "text-navy-200" : "text-muted"}`}>Mizan Smart ERP</div>
        </div>
      )}
    </div>
  );
}

function SidebarBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const activeSlug = path === "/" ? "" : path.split("/")[1];
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(NAV.map((g, i) => [g.title, i < 3 || g.items.some((x) => x.slug === activeSlug)])),
  );

  return (
    <nav aria-label="القائمة الرئيسية" className="scroll-thin flex-1 overflow-y-auto px-2.5 py-3">
      {NAV.map((g) => {
        const isOpen = collapsed || open[g.title];
        return (
          <div key={g.title} className="mb-1.5">
            {!collapsed ? (
              <button onClick={() => setOpen((s) => ({ ...s, [g.title]: !s[g.title] }))}
                className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-[11px] font-bold tracking-wide text-navy-200/80 hover:text-white" aria-expanded={isOpen}>
                {g.title}
                <ChevronDown size={13} className={`transition-transform ${isOpen ? "" : "-rotate-90"}`} />
              </button>
            ) : (
              <div className="mx-3 my-2 border-t border-white/10" />
            )}
            {isOpen && (
              <ul className="space-y-0.5">
                {g.items.map((it) => {
                  const active = it.slug === activeSlug;
                  const Icon = it.icon;
                  return (
                    <li key={it.slug || "home"}>
                      <Link href={hrefOf(it)} onClick={onNavigate} title={collapsed ? it.title : undefined} aria-current={active ? "page" : undefined}
                        className={`group relative flex items-center gap-3 rounded-md px-2.5 py-2 text-[13.5px] font-semibold transition-colors ${collapsed ? "justify-center" : ""} ${active ? "bg-white text-navy-900 shadow-sm" : "text-navy-100 hover:bg-white/10 hover:text-white"}`}>
                        <Icon size={18} className={active ? "text-blue-mid" : "opacity-90"} />
                        {!collapsed && <span className="truncate">{it.title}</span>}
                        {!collapsed && !it.ready && <span className="ms-auto rounded bg-white/10 px-1.5 text-[9px] font-bold text-navy-200">قريباً</span>}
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
  const { sidebarCollapsed, toggleSidebar, mobileNav, setMobileNav } = useApp();
  return (
    <>
      <aside className={`no-print sticky top-0 hidden h-dvh shrink-0 flex-col bg-navy-900 transition-[width] duration-200 lg:flex ${sidebarCollapsed ? "w-[68px]" : "w-64"}`}>
        <div className={`flex h-14 items-center border-b border-white/10 ${sidebarCollapsed ? "justify-center" : "px-4"}`}>
          <Logo compact={sidebarCollapsed} />
        </div>
        <SidebarBody collapsed={sidebarCollapsed} />
        <div className="border-t border-white/10 p-2.5">
          <button onClick={toggleSidebar} title="طي/توسيع القائمة (Alt+B)"
            className="flex w-full items-center justify-center gap-2 rounded-md px-2 py-2 text-xs font-semibold text-navy-200 hover:bg-white/10 hover:text-white">
            {sidebarCollapsed ? <PanelRightOpen size={18} /> : <><PanelRightClose size={18} /> طي القائمة</>}
          </button>
          {!sidebarCollapsed && <div className="mt-1 text-center text-[10px] text-navy-200/60">الإصدار التجريبي 0.1 – بيانات عرض</div>}
        </div>
      </aside>

      {mobileNav && (
        <div className="no-print fixed inset-0 z-[60] lg:hidden">
          <div className="anim-fade absolute inset-0 bg-navy-950/60" onClick={() => setMobileNav(false)} />
          <aside className="anim-drawer absolute inset-y-0 start-0 flex w-[82%] max-w-xs flex-col bg-navy-900 shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
              <Logo />
              <button onClick={() => setMobileNav(false)} aria-label="إغلاق القائمة" className="rounded p-1.5 text-navy-100 hover:bg-white/10"><X size={20} /></button>
            </div>
            <SidebarBody collapsed={false} onNavigate={() => setMobileNav(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
