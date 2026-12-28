"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Camera, Laptop, Printer, Smartphone, Wifi } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar } from "@/components/shared/SectorStockAndDocsBar";
import { localISODate } from "@/lib/format";
import { loadTechState, saveTechState, type TechOpsState } from "@/lib/tech-ops";
import { MobileTab, PcTab } from "./MobilePcTabs";
import { WifiTab } from "./WifiTab";
import { AdStudioTab, StationeryTab } from "./StationeryAdTabs";

type TabId = "mobile" | "pc" | "wifi" | "stationery" | "ad";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Smartphone }> = {
  mobile: { id: "mobile", label: "الجوالات وIMEI والصيانة", icon: Smartphone },
  pc: { id: "pc", label: "الكمبيوتر والتجميعات والعروض", icon: Laptop },
  wifi: { id: "wifi", label: "شبكات Wi-Fi والكروت", icon: Wifi },
  stationery: { id: "stationery", label: "القرطاسية وعداد التصوير والمطابع", icon: Printer },
  ad: { id: "ad", label: "الدعاية والتمتير والاستوديو", icon: Camera },
};

export function TechOpsManager() {
  const { activeCompanyId, businessProfile, company, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<TechOpsState>(() => loadTechState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadTechState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: TechOpsState) => {
    setState(next);
    saveTechState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.mobileImeiRepair || businessProfile.id === "mobile_electronics") ids.push("mobile");
    if (f.pcBuildsQuotes || businessProfile.id === "computer_networks") ids.push("pc");
    if (f.wifiVouchersPos || businessProfile.id === "wifi_network") ids.push("wifi");
    if (f.stationeryCopierPress || businessProfile.id === "stationery_printing") ids.push("stationery");
    if (f.adMeteringStudio || businessProfile.id === "advertising_photo") ids.push("ad");
    if (ids.length === 0) ids.push("mobile", "pc", "wifi", "stationery", "ad");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "mobile");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "mobile");

  const cur = company?.baseCurrency ?? "YER";
  const rate = 1;
  const fullProps = { state, persist, today, cur, rate, money, submitEntry, toast };

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line/90 bg-white/90 px-6 py-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
        <div>
          <h1 className="text-xl font-extrabold text-ink sm:text-2xl">
            عمليات قطاع التقنية والاتصالات والقرطاسية
          </h1>
          <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
            {businessProfile.name} — أدوات متخصصة متصلة مباشرة بالقيود المحاسبية اليومية
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/pos"
            className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:border-blue-300"
          >
            نقطة البيع
          </Link>
          <Link
            href="/journal"
            className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:border-blue-300"
          >
            القيود اليومية
          </Link>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="أقسام قطاع التقنية والاتصالات">
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          const active = currentTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? "bg-blue-600 text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.5)]"
                  : "border border-line bg-surface text-ink shadow-sm hover:border-blue-300"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </nav>

      {currentTab === "mobile" && <MobileTab {...fullProps} />}
      {currentTab === "pc" && <PcTab {...fullProps} />}
      {currentTab === "wifi" && <WifiTab {...fullProps} />}
      {currentTab === "stationery" && <StationeryTab {...fullProps} />}
      {currentTab === "ad" && <AdStudioTab {...fullProps} />}

      <SectorStockAndDocsBar sector="tech" title="أرشيف كروت الصيانة وشهادات الضمان وعروض التجميعات" />
    </div>
  );
}
