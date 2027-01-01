"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BedDouble,
  Coffee,
  Layers,
  PartyPopper,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { localISODate } from "@/lib/format";
import {
  loadHospitalityState,
  saveHospitalityState,
  type HospitalityOpsState,
} from "@/lib/hospitality-ops";
import { RestaurantTab } from "./RestaurantTab";
import { CafeTab } from "./CafeTab";
import { HotelTab } from "./HotelTab";
import { EventHallTab } from "./EventHallTab";

type TabId = "tables_kds" | "cafe" | "hotel" | "events";

const TAB_META: Record<TabId, { id: TabId; label: string; subtitle: string; icon: typeof UtensilsCrossed; accent: string }> = {
  tables_kds: {
    id: "tables_kds",
    label: "الطاولات وشاشة المطبخ",
    subtitle: "إدارة الصالة والطاولات، شاشة المطبخ KDS بالمؤقتات، الحجوزات، وتقسيم الفواتير والهالك.",
    icon: UtensilsCrossed,
    accent: "from-orange-500 to-amber-500",
  },
  cafe: {
    id: "cafe",
    label: "الأحجام والباريستا والولاء",
    subtitle: "تخصيص الأحجام والحليب والإضافات، طابور الباريستا، الكومبو، بطاقات الولاء، وتالف اليوم.",
    icon: Coffee,
    accent: "from-amber-700 to-amber-500",
  },
  hotel: {
    id: "hotel",
    label: "الغرف والنزلاء والفوليو",
    subtitle: "خريطة الغرف، تسجيل الدخول والتأمين المسترد، الفوليو، التدقيق الليلي، والنظافة والصيانة.",
    icon: BedDouble,
    accent: "from-blue-600 to-indigo-600",
  },
  events: {
    id: "events",
    label: "عقود وحجوزات القاعات",
    subtitle: "إدارة القاعات المتعددة، أوامر تجهيز المناسبات (BEO)، الدفعات والمصاريف، والتقويم الشهري.",
    icon: PartyPopper,
    accent: "from-purple-600 to-fuchsia-600",
  },
};

export function HospitalityOpsManager() {
  const { activeCompanyId, businessProfile } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<HospitalityOpsState>(() => loadHospitalityState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadHospitalityState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: HospitalityOpsState): boolean => {
    const ok = saveHospitalityState(activeCompanyId, next);
    if (ok) setState(next);
    return ok;
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.diningTablesKds || businessProfile.id === "restaurant") ids.push("tables_kds");
    if (f.cafeModifiers || businessProfile.id === "cafe") ids.push("cafe");
    if (f.hotelRoomsFolio || businessProfile.id === "hotel") ids.push("hotel");
    if (f.eventHallContracts || businessProfile.id === "event_hall") ids.push("events");
    if (ids.length === 0) ids.push("tables_kds", "cafe", "hotel", "events");
    return ids.map((id) => TAB_META[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "tables_kds");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "tables_kds");
  const currentMeta = TAB_META[currentTab];
  const HeaderIcon = currentMeta.icon;

  return (
    <div className="space-y-4">
      {/* Activity-specific header */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${currentMeta.accent} text-white shadow-sm`}>
            <HeaderIcon size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-extrabold text-navy-900 sm:text-xl">
              {businessProfile.name}
            </h1>
            <p className="text-xs text-muted">{currentMeta.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {businessProfile.features.pos && (
            <Link
              href="/pos"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2"
            >
              <Store size={14} /> {businessProfile.labels.pos}
            </Link>
          )}
          {businessProfile.features.manufacturing && (
            <Link
              href="/manufacturing"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2"
            >
              <Layers size={14} /> الوصفات (Food Cost)
            </Link>
          )}
        </div>
      </div>

      {/* Show tabs only when the company has more than one enabled hospitality module */}
      {visibleTabs.length > 1 && (
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex flex-nowrap gap-1 rounded-xl border border-line bg-surface-2/60 p-1">
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const active = currentTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                    active ? "bg-surface text-navy-900 shadow-xs" : "text-sub hover:text-navy-900"
                  }`}
                >
                  <Icon size={14} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {currentTab === "tables_kds" && <RestaurantTab state={state} persist={persist} today={today} />}
      {currentTab === "cafe" && <CafeTab state={state} persist={persist} today={today} />}
      {currentTab === "hotel" && <HotelTab state={state} persist={persist} today={today} />}
      {currentTab === "events" && <EventHallTab state={state} persist={persist} today={today} />}
    </div>
  );
}
