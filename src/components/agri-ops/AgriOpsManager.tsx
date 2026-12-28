"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Gavel, Sprout, Wheat } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar, type SectorDocTemplateOption } from "@/components/shared/SectorStockAndDocsBar";
import { localISODate } from "@/lib/format";
import { loadAgriState, saveAgriState, type AgriOpsState } from "@/lib/agri-ops";
import { AgriSuppliesTab } from "./AgriSuppliesTab";
import { PoultryTab } from "./PoultryTab";
import { LivestockTab } from "./LivestockTab";

type TabId = "supplies" | "poultry" | "livestock";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Sprout }> = {
  supplies: { id: "supplies", label: "المبيدات والبدائل وديون الموسم", icon: Wheat },
  poultry: { id: "poultry", label: "دورات الدواجن والأعلاف والتحصينات", icon: Sprout },
  livestock: { id: "livestock", label: "المواشي والوسوم والحراج والصناديق", icon: Gavel },
};

const ACTIVITY_META: Record<string, { title: string; subtitle: string; archiveTitle: string; templates: SectorDocTemplateOption[] }> = {
  agri_supplies: {
    title: "إدارة المبيدات والأسمدة وديون المواسم",
    subtitle: "البحث بالمادة الفعالة، ترتيب الأقرب انتهاءً، حاسبة الرش وفترة الأمان، وتحصيل ديون الحصاد",
    archiveTitle: "أرشيف إرشادات الرش وفواتير المواسم الزراعية",
    templates: [
      { title: "بطاقة إرشاد رش وفترة أمان (PHI)", subtitle: "محل مبيدات وأسمدة وبذور", fieldLabels: ["الصنف والمادة الفعالة", "المساحة وعدد الرشاشات", "فترة الأمان وتاريخ الحصاد الآمن"], signatureRight: "توقيع المزارع / المستلم: ______________" },
      { title: "سند جدولة دين موسمي", subtitle: "مستلزمات وبذور ومبيدات", fieldLabels: ["اسم الموسم والمحصول", "تاريخ الاستحقاق المتوقع", "الرصيد المتبقي"], signatureRight: "توقيع المزارع: ______________" },
      { title: "محضر إتلاف مبيدات منتهية الصلاحية", subtitle: "تسوية مخزنية للمنتجات التالفة", fieldLabels: ["اسم الصنف ورقم التشغيلة", "الكمية المتلفة", "سبب الإتلاف والطريقة الآمنة"], signatureRight: "توقيع المسؤول: ______________" },
    ],
  },
  poultry_farm: {
    title: "إدارة مزارع الدواجن والدورات والأعلاف",
    subtitle: "سجلات يومية مؤرخة، مؤشرات التحويل الغذائي والكفاءة الإنتاجية، جدول التحصينات، وتصفية الدورات",
    archiveTitle: "أرشيف تقارير الدورات والنافق ومبيعات الدواجن والبيض",
    templates: [
      { title: "تقرير تصفية دورة دواجن لاحم", subtitle: "مزارع الدواجن والأعلاف", fieldLabels: ["اسم الدورة والعنبر", "الوزن الصافي ومعامل التحويل", "نسبة النفوق وصافي الربح"], signatureRight: "توقيع مدير المزرعة: ______________" },
      { title: "تقرير إنتاج بيض عنبر بياض", subtitle: "سجل الإنتاج اليومي", fieldLabels: ["اسم العنبر وعدد الطيور", "الأطباق السليمة والتالفة", "تكلفة العلف اليومية"], signatureRight: "توقيع المشرف: ______________" },
      { title: "سجل تحصين وسحب دوائي", subtitle: "رقابة صحية وبيطرية", fieldLabels: ["اسم اللقاح أو المضاد", "عمر الطيور وطريقة الإعطاء", "نهاية فترة السحب"], signatureRight: "توقيع الطبيب البيطري: ______________" },
    ],
  },
  livestock_trade: {
    title: "تجارة المواشي وأسواق الحراج والدلالة",
    subtitle: "إدارة دفعات المواشي ووسوم الأذن ومعدل النمو، تصفية المزارعين بالعمولة والمقاصة، وعهدة الصناديق",
    archiveTitle: "أرشيف كشوف الدلالة والمقاصة وعهدة الصناديق",
    templates: [
      { title: "كشف دلالة وتصفية حراج زراعي", subtitle: "سوق الحراج والدلالة", fieldLabels: ["نوع المحصول / المواشي", "إجمالي البيع والعمولة", "النقل والمقاصة والصافي"], signatureRight: "توقيع المزارع / المالك: ______________" },
      { title: "سند عهدة صناديق وعبوات", subtitle: "تسليم واسترجاع", fieldLabels: ["نوع الصندوق / العبوة", "العدد المسلّم / المسترجع", "التأمين والرصيد المتبقي"], signatureRight: "توقيع المستلم: ______________" },
      { title: "عقد بيع مواشي / قطيع", subtitle: "تجارة المواشي والتسمين", fieldLabels: ["النوع والعدد / الوسوم", "متوسط الوزن وسعر الرأس", "شروط التسليم والسداد"], signatureRight: "توقيع المشتري: ______________" },
    ],
  },
};

export function AgriOpsManager() {
  const { activeCompanyId, businessProfile, company, parties, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<AgriOpsState>(() => loadAgriState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadAgriState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: AgriOpsState) => {
    setState(next);
    saveAgriState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.agriSuppliesSeasonal || businessProfile.id === "agri_supplies") ids.push("supplies");
    if (f.poultryFlockFcr || businessProfile.id === "poultry_farm") ids.push("poultry");
    if (f.livestockAuctionCrates || businessProfile.id === "livestock_trade") ids.push("livestock");
    if (ids.length === 0) ids.push("supplies", "poultry", "livestock");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "supplies");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "supplies");

  const meta = ACTIVITY_META[businessProfile.id] ?? {
    title: "عمليات قطاع الزراعة والمواشي والدواجن",
    subtitle: `${businessProfile.name} — أدوات متخصصة متصلة مباشرة بالقيود المحاسبية اليومية`,
    archiveTitle: "أرشيف مستندات الزراعة والمواشي",
    templates: undefined,
  };

  const cur = company?.baseCurrency ?? "YER";
  const rate = 1;
  const fullProps = { state, persist, today, cur, rate, money, submitEntry, toast };

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line/90 bg-white/95 px-6 py-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
        <div>
          <h1 className="text-xl font-extrabold text-ink sm:text-2xl">{meta.title}</h1>
          <p className="mt-1 text-xs font-medium text-muted sm:text-sm">{meta.subtitle}</p>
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

      {visibleTabs.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label="أقسام قطاع الزراعة والمواشي">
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
      )}

      {currentTab === "supplies" && (
        <AgriSuppliesTab
          {...fullProps}
          companyName={company?.name || businessProfile.name}
          parties={parties}
        />
      )}
      {currentTab === "poultry" && <PoultryTab {...fullProps} parties={parties} />}
      {currentTab === "livestock" && (
        <LivestockTab
          {...fullProps}
          companyName={company?.name || businessProfile.name}
          parties={parties}
        />
      )}

      <SectorStockAndDocsBar sector="agri" title={meta.archiveTitle} templatesOverride={meta.templates} />
    </div>
  );
}
