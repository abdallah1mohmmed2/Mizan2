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
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#82b4ff]/25 bg-[#172b47] text-[#82b4ff]">
        <Scale size={19} strokeWidth={2.2} />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`text-[16px] font-extrabold ${dark ? "text-[#e6edf7]" : "text-ink"}`}>ميزان الذكي</div>
          <div dir="ltr" className={`text-start text-[10px] font-semibold tracking-wide ${dark ? "text-[#9aaac0]" : "text-muted"}`}>Mizan Smart ERP</div>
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
          <div key={g.title} className="mb-2">
            {!collapsed ? (
              <button
                onClick={() => setOpen((s) => ({ ...s, [g.title]: !s[g.title] }))}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[11px] font-bold tracking-wide text-[#9aaac0] transition-colors hover:text-[#e6edf7]"
                aria-expanded={isOpen}
              >
                <span className="truncate">{g.title}</span>
                <ChevronDown size={13} className={`shrink-0 transition-transform duration-150 ${isOpen ? "" : "-rotate-90"}`} />
              </button>
            ) : (
              <div className="mx-3 my-2 border-t border-[#ffffff]/10" />
            )}
            {isOpen && (
              <ul className="mt-0.5 space-y-0.5">
                {g.items.map((it) => {
                  const active = it.slug === activeSlug;
                  const Icon = it.icon;
                  return (
                    <li key={it.slug || "home"}>
                      <Link
                        href={hrefOf(it)}
                        onClick={onNavigate}
                        title={collapsed ? it.title : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors ${collapsed ? "justify-center" : ""} ${
                          active
                            ? "border border-[#82b4ff]/30 bg-[#172b47] text-[#82b4ff]"
                            : "border border-transparent text-[#c6d3e6] hover:bg-[#ffffff]/[0.06] hover:text-[#e6edf7]"
                        }`}
                      >
                        <Icon size={17} className={`shrink-0 ${active ? "text-[#82b4ff]" : "text-[#9aaac0] group-hover:text-[#e6edf7]"}`} />
                        {!collapsed && <span className="truncate">{it.title}</span>}
                        {!collapsed && !it.ready && (
                          <span className="ms-auto rounded bg-[#ffffff]/10 px-1.5 text-[9px] font-bold text-[#9aaac0]">قريباً</span>
                        )}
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
      <aside
        className={`no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-sidebar-border bg-sidebar transition-[width] duration-200 lg:flex ${
          sidebarCollapsed ? "w-[68px]" : "w-64"
        }`}
      >
        <div className={`flex h-14 items-center border-b border-sidebar-border ${sidebarCollapsed ? "justify-center" : "px-4"}`}>
          <Logo compact={sidebarCollapsed} dark />
        </div>
        <SidebarBody collapsed={sidebarCollapsed} />
        <div className="border-t border-sidebar-border p-2.5">
          <button
            onClick={toggleSidebar}
            title="طي/توسيع القائمة (Alt+B)"
            className="flex w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-[#9aaac0] transition-colors hover:bg-[#ffffff]/[0.06] hover:text-[#e6edf7]"
          >
            {sidebarCollapsed ? <PanelRightOpen size={18} /> : <><PanelRightClose size={17} /> طي القائمة</>}
          </button>
        </div>
      </aside>

      {mobileNav && (
        <div className="no-print fixed inset-0 z-[60] lg:hidden">
          <div className="anim-fade absolute inset-0 bg-black/65 backdrop-blur-[2px]" onClick={() => setMobileNav(false)} />
          <aside className="anim-drawer absolute inset-y-0 start-0 flex w-[82%] max-w-xs flex-col border-e border-sidebar-border bg-sidebar shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
              <Logo dark />
              <button onClick={() => setMobileNav(false)} aria-label="إغلاق القائمة" className="rounded-md p-1.5 text-[#9aaac0] hover:bg-[#ffffff]/10 hover:text-[#e6edf7]">
                <X size={20} />
              </button>
            </div>
            <SidebarBody collapsed={false} onNavigate={() => setMobileNav(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
