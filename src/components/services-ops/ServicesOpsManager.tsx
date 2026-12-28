"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Building2, Droplets, GraduationCap, SlidersHorizontal, Truck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar } from "@/components/shared/SectorStockAndDocsBar";
import { localISODate } from "@/lib/format";
import { loadServicesState, saveServicesState, type ServicesOpsState } from "@/lib/services-ops";
import { CustomProfileWizardTab } from "./CustomProfileWizardTab";
import { LaundryCarWashTab } from "./LaundryCarWashTab";
import { RealEstateTab } from "./RealEstateTab";
import { SchoolTab } from "./SchoolTab";
import { VanSalesTab } from "./VanSalesTab";

type TabId = "van" | "laundry" | "realestate" | "school" | "wizard";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Truck }> = {
  van: { id: "van", label: "التجارة العامة والمناديب", icon: Truck },
  laundry: { id: "laundry", label: "مغاسل الملابس والسيارات", icon: Droplets },
  realestate: { id: "realestate", label: "العقارات وإدارة الأملاك", icon: Building2 },
  school: { id: "school", label: "المدارس والمعاهد الخاصة", icon: GraduationCap },
  wizard: { id: "wizard", label: "معالج النشاط المخصص", icon: SlidersHorizontal },
};

export function ServicesOpsManager() {
  const { activeCompanyId, businessProfile, company, items, parties, warehouses, addWarehouse, submitEntry, toast } = useApp();
  const today = useMemo(() => localISODate(), []);
  const defaultCustomerId = useMemo(
    () => parties.find((p) => p.kind === "customer" && p.active !== false)?.id,
    [parties],
  );
  const defaultSupplierId = useMemo(
    () => parties.find((p) => p.kind === "supplier" && p.active !== false)?.id,
    [parties],
  );

  const [state, setState] = useState<ServicesOpsState>(() => loadServicesState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadServicesState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: ServicesOpsState) => {
    setState(next);
    saveServicesState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.vanSalesPriceTiers || businessProfile.id === "general_trade") ids.push("van");
    if (f.laundryCarWashTickets || businessProfile.id === "laundry_carwash") ids.push("laundry");
    if (f.realEstateOwnerBroker || businessProfile.id === "real_estate") ids.push("realestate");
    if (f.schoolGuardianCourses || businessProfile.id === "schools_institutes") ids.push("school");
    if (f.customProfileWizard || businessProfile.id === "custom") ids.push("wizard");
    if (ids.length === 0) ids.push("van", "laundry", "realestate", "school", "wizard");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "van");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "van");

  const commonProps = { state, persist, today, submitEntry, toast };

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line/90 bg-white/90 px-6 py-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
        <div>
          <h1 className="text-xl font-extrabold text-ink sm:text-2xl">
            عمليات التجارة العامة والخدمات
          </h1>
          <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
            {businessProfile.name} — أدوات تشغيلية متكاملة مرتبطة بالقيود المحاسبية اليومية
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {businessProfile.features.pos && (
            <Link
              href="/pos"
              className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:border-blue-300"
            >
              نقطة البيع
            </Link>
          )}
          <Link
            href="/journal"
            className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:border-blue-300"
          >
            القيود اليومية
          </Link>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="أقسام قطاع التجارة العامة والخدمات">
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

      {currentTab === "van" && (
        <VanSalesTab
          {...commonProps}
          defaultCustomerId={defaultCustomerId}
          items={items}
          warehouses={warehouses}
          addWarehouse={addWarehouse}
          baseCurrency={company.baseCurrency}
        />
      )}
      {currentTab === "laundry" && <LaundryCarWashTab {...commonProps} />}
      {currentTab === "realestate" && <RealEstateTab {...commonProps} defaultSupplierId={defaultSupplierId} />}
      {currentTab === "school" && <SchoolTab {...commonProps} />}
      {currentTab === "wizard" && (
        <CustomProfileWizardTab
          companyId={activeCompanyId}
          state={state}
          persist={persist}
          toast={toast}
        />
      )}

      <SectorStockAndDocsBar sector="services" title="أرشيف عقود الإيجار وسندات الرسوم وتذاكر المغاسل وتصفية المناديب" />
    </div>
  );
}
