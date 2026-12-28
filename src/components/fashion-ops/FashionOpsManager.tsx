"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Gem, Layers, Scissors, Shirt, Sparkles, UserCheck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar } from "@/components/shared/SectorStockAndDocsBar";
import { localISODate } from "@/lib/format";
import {
  loadFashionState,
  saveFashionState,
  type FashionOpsState,
} from "@/lib/fashion-ops";
import { ClothingTab } from "./ClothingTab";
import { FabricsTab, TailoringTab } from "./FabricsTailoringTabs";
import { PerfumesTab } from "./PerfumesTab";
import { GoldTab, SalonTab } from "./GoldSalonTabs";

type TabId = "clothing" | "fabrics" | "tailoring" | "perfumes" | "gold" | "salon";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Shirt }> = {
  clothing: { id: "clothing", label: "الملابس والأحذية والمتغيرات", icon: Shirt },
  fabrics: { id: "fabrics", label: "الأقمشة والطاقات والفضلات", icon: Layers },
  tailoring: { id: "tailoring", label: "الخياطة والقياسات والأجور", icon: UserCheck },
  perfumes: { id: "perfumes", label: "العطور والتركيب والتستر", icon: Sparkles },
  gold: { id: "gold", label: "الذهب والتسعير والكسر", icon: Gem },
  salon: { id: "salon", label: "الصالون والخدمات والنسب", icon: Scissors },
};

export function FashionOpsManager() {
  const { activeCompanyId, businessProfile, company, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<FashionOpsState>(() => loadFashionState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadFashionState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: FashionOpsState) => {
    setState(next);
    saveFashionState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.fashionVariantsExchange || businessProfile.id === "clothing_shoes") ids.push("clothing");
    if (f.fabricRollsRemnants || businessProfile.id === "fabrics") ids.push("fabrics");
    if (f.tailoringMeasurementsJobs || businessProfile.id === "tailoring") ids.push("tailoring");
    if (f.perfumeCompoundingTesters || businessProfile.id === "perfumes_cosmetics") ids.push("perfumes");
    if (f.goldLivePricingScrap || businessProfile.id === "gold_jewelry") ids.push("gold");
    if (f.salonServicesCommissions || businessProfile.id === "salon") ids.push("salon");
    if (ids.length === 0) ids.push("clothing", "fabrics", "tailoring", "perfumes", "gold", "salon");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "clothing");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "clothing");

  const cur = company?.baseCurrency ?? "YER";
  const rate = 1;
  const tabProps = { state, persist, today, cur, rate, money, submitEntry, toast };

  return (
    <div className="space-y-6 pb-10">
      <header className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md flex flex-wrap items-center justify-between gap-4 rounded-3xl px-6 py-5">
        <div>
          <h1 className="text-xl font-extrabold text-ink sm:text-2xl">
            عمليات قطاع الأزياء والمستلزمات الشخصية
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

      <nav className="flex flex-wrap gap-2" aria-label="أقسام قطاع الأزياء والمستلزمات الشخصية">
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

      {currentTab === "clothing" && <ClothingTab {...tabProps} />}
      {currentTab === "fabrics" && <FabricsTab {...tabProps} />}
      {currentTab === "tailoring" && <TailoringTab {...tabProps} />}
      {currentTab === "perfumes" && <PerfumesTab {...tabProps} />}
      {currentTab === "gold" && <GoldTab {...tabProps} />}
      {currentTab === "salon" && <SalonTab {...tabProps} />}

      <SectorStockAndDocsBar sector="fashion" title="أرشيف كروت الخياطة وإيصالات الذهب وإشعارات الاستبدال" />
    </div>
  );
}
