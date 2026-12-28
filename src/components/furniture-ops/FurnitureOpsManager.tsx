"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Boxes, Sofa, Tv } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar } from "@/components/shared/SectorStockAndDocsBar";
import { localISODate } from "@/lib/format";
import {
  loadFurnitureState,
  saveFurnitureState,
  type FurnitureOpsState,
} from "@/lib/furniture-ops";
import { AppliancesTab } from "./AppliancesTab";
import { CustomOrdersTab } from "./CustomOrdersTab";
import { HousewareSplitsTab } from "./HousewareSplitsTab";

type TabId = "custom_orders" | "appliances" | "housewares";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Sofa }> = {
  custom_orders: { id: "custom_orders", label: "طلبيات التفصيل والأبعاد", icon: Sofa },
  appliances: { id: "appliances", label: "السيريال والضمان والتوصيل", icon: Tv },
  housewares: { id: "housewares", label: "تفكيك الأطقم والقطع", icon: Boxes },
};

export function FurnitureOpsManager() {
  const { activeCompanyId, businessProfile, company, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<FurnitureOpsState>(() => loadFurnitureState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadFurnitureState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: FurnitureOpsState) => {
    setState(next);
    saveFurnitureState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.furnitureCustomOrders || businessProfile.id === "furniture_carpets") ids.push("custom_orders");
    if (f.applianceSerialDelivery || businessProfile.id === "home_appliances") ids.push("appliances");
    if (f.housewareSetSplitting || businessProfile.id === "housewares") ids.push("housewares");
    if (ids.length === 0) ids.push("custom_orders", "appliances", "housewares");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "custom_orders");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "custom_orders");

  const cur = company?.baseCurrency ?? "YER";
  const rate = 1;
  const fullProps = { state, persist, today, cur, rate, money, submitEntry, toast };

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line/90 bg-white/90 px-6 py-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
        <div>
          <h1 className="text-xl font-extrabold text-ink sm:text-2xl">
            عمليات قطاع الأثاث والأجهزة والأدوات المنزلية
          </h1>
          <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
            {businessProfile.name} — أدوات متخصصة متصلة مباشرة بالقيود المحاسبية وSQLite
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/items"
            className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:border-blue-300"
          >
            الأصناف والباركود
          </Link>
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

      <nav className="flex flex-wrap gap-2" aria-label="أقسام قطاع الأثاث والأجهزة المنزلية">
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

      {currentTab === "custom_orders" && <CustomOrdersTab {...fullProps} />}
      {currentTab === "appliances" && <AppliancesTab {...fullProps} />}
      {currentTab === "housewares" && <HousewareSplitsTab {...fullProps} />}

      <SectorStockAndDocsBar sector="furniture" title="أرشيف عقود التفصيل وشهادات الضمان والتوصيل وتفكيك الأطقم" />
    </div>
  );
}
