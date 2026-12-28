"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Gem, Layers, Scissors, Shirt, Sparkles, UserCheck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import {
  SectorStockAndDocsBar,
  type SectorDocTemplateOption,
} from "@/components/shared/SectorStockAndDocsBar";
import { localISODate, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import type { Party } from "@/lib/demo-data";
import { isNavSlugVisible } from "@/lib/ui-visibility";
import { loadPrintSettings } from "@/lib/app-prefs";
import {
  loadFashionState,
  saveFashionState,
  type FashionOpsState,
} from "@/lib/fashion-ops";
import { ClothingTab } from "./ClothingTab";
import { FabricsTab, TailoringTab } from "./FabricsTailoringTabs";
import { PerfumesTab } from "./PerfumesTab";
import { GoldTab, SalonTab } from "./GoldSalonTabs";

export type FashionTabId = "clothing" | "fabrics" | "tailoring" | "perfumes" | "gold" | "salon";

export interface FashionTabProps {
  state: FashionOpsState;
  persist: (next: FashionOpsState) => void;
  today: string;
  cur: CurCode;
  rate: number;
  customers: Party[];
  whatsappCountryCode: string;
  companyName: string;
  money: (n: number) => string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const ALL_TABS: Record<FashionTabId, { id: FashionTabId; label: string; icon: typeof Shirt }> = {
  clothing: { id: "clothing", label: "الملابس والأحذية والمتغيرات", icon: Shirt },
  fabrics: { id: "fabrics", label: "الأقمشة والطاقات والفضلات", icon: Layers },
  tailoring: { id: "tailoring", label: "الخياطة والقياسات والأجور", icon: UserCheck },
  perfumes: { id: "perfumes", label: "العطور والتركيب والتستر", icon: Sparkles },
  gold: { id: "gold", label: "الذهب والتسعير والكسر", icon: Gem },
  salon: { id: "salon", label: "الصالون والخدمات والنسب", icon: Scissors },
};

const TAB_HEADERS: Record<FashionTabId, { title: string; subtitle: string }> = {
  clothing: {
    title: "إدارة الملابس والأحذية والمتغيرات",
    subtitle: "مصفوفة المقاسات والألوان بباركود EAN-13، طباعة ملصقات Hang Tags، التصفيات الموسمية والاستبدال المباشر",
  },
  fabrics: {
    title: "إدارة الأقمشة والطاقات والفضلات",
    subtitle: "تتبع اللفات وأرقام اللوت، القص بالمتر والياردة، تسوية الفضلات محاسبياً وسجل المبيعات",
  },
  tailoring: {
    title: "إدارة الخياطة والتفصيل والورشة",
    subtitle: "ملفات القياسات الدائمة، تذاكر التفصيل والتعديل، سندات العربون والتسليم، وأجور الخياطين",
  },
  perfumes: {
    title: "إدارة العطور ومستحضرات التجميل",
    subtitle: "التركيب بالمل والتولة، توليفات العملاء المحفوظة، تنبيهات الصلاحية FEFO وسندات التستر",
  },
  gold: {
    title: "إدارة الذهب والمجوهرات والكسر",
    subtitle: "تسعير العيارات 24/22/21/18/14 لحظياً، البيع المباشر واستبدال الكسر، ذمم الصاغة بالجرام والصيانة",
  },
  salon: {
    title: "إدارة الصالون والكادر والمواعيد",
    subtitle: "كاشير الخدمات والباقات والإكراميات، تسوية عمولات الكادر محاسبياً، وحجوزات العربون ومنع التعارض",
  },
};

const DOC_TEMPLATES_BY_TAB: Record<FashionTabId, SectorDocTemplateOption[]> = {
  clothing: [
    {
      title: "إشعار استبدال أو مرتجع متغير",
      subtitle: "مقاس × لون / باركود",
      fieldLabels: ["المتغير المستبدل", "المتغير البديل", "فارق السعر / رقم الفاتورة"],
      signatureRight: "توقيع العميل: ______________",
    },
    {
      title: "محضر جرد وتصفية موسمية",
      subtitle: "الأزياء والأحذية والشنط",
      fieldLabels: ["الموسم / الموديل", "عدد القطع", "نسبة الخصم المعتمدة"],
      signatureRight: "توقيع مدير المعرض: ______________",
    },
  ],
  fabrics: [
    {
      title: "سند قص وبيع قماش بالطاقة",
      subtitle: "محلات الأقمشة والمنسوجات",
      fieldLabels: ["اسم القماش ورقم اللوت", "الطول المقصوص (متر/ياردة)", "العرض والمنشأ"],
      signatureRight: "توقيع العميل: ______________",
    },
    {
      title: "محضر تحويل قصاصة إلى فضلة",
      subtitle: "تسوية مخزون الأقمشة",
      fieldLabels: ["القماش / رقم اللوت", "الطول المتبقي", "السعر بعد الخصم"],
      signatureRight: "توقيع المسؤول: ______________",
    },
  ],
  tailoring: [
    {
      title: "كرت قياسات وأمر خياطة",
      subtitle: "مشاغل الخياطة والتفصيل",
      fieldLabels: ["نوع التفصيل والقماش", "القياسات الأساسية", "موعد البروفة / التسليم"],
      signatureRight: "توقيع العميل: ______________",
    },
    {
      title: "سند استلام عربون تفصيل",
      subtitle: "دفعة مقدمة على طلب تفصيل",
      fieldLabels: ["رقم التذكرة", "نوع القطعة", "المتبقي عند التسليم"],
      signatureRight: "توقيع العميل: ______________",
    },
  ],
  perfumes: [
    {
      title: "بطاقة توليفة عطر خاصة للعميل",
      subtitle: "العطور والتركيب بالمل والتولة",
      fieldLabels: ["اسم التوليفة والزيت", "الحجم ونسبة التركيز", "ملاحظات التكرار"],
      signatureRight: "توقيع المختص: ______________",
    },
    {
      title: "سند صرف عينة تجربة (تستر)",
      subtitle: "مصروف تسويقي",
      fieldLabels: ["المنتج والدرجة", "رقم الدفعة / الصلاحية", "سبب السحب"],
      signatureRight: "توقيع المسؤول: ______________",
    },
  ],
  gold: [
    {
      title: "إيصال بيع / شراء ذهب رسمي",
      subtitle: "توثيق العيار والوزن والمصنعية",
      fieldLabels: ["الوصف والعيار", "الوزن الصافي (جم)", "سعر الجرام + المصنعية"],
      signatureRight: "توقيع العميل: ______________",
    },
    {
      title: "سند استلام ذهب كسر / صيانة",
      subtitle: "خزنة التذويب والورشة",
      fieldLabels: ["العيار والوزن القائم", "خصم الفصوص / الصافي", "نوع المعاملة"],
      signatureRight: "توقيع العميل: ______________",
    },
  ],
  salon: [
    {
      title: "سند حجز مناسبة وعربون صالون",
      subtitle: "صالونات الحلاقة والتجميل",
      fieldLabels: ["الخدمة / الباقة", "الموعد والكرسي / الموظف", "المتبقي عند التنفيذ"],
      signatureRight: "توقيع العميل: ______________",
    },
    {
      title: "إيصال تسوية عمولات موظف",
      subtitle: "مستحقات الكادر",
      fieldLabels: ["اسم الموظف", "عدد الخدمات والفترة", "طريقة الصرف"],
      signatureRight: "توقيع الموظف بالاستلام: ______________",
    },
  ],
};

export function FashionOpsManager() {
  const { activeCompanyId, businessProfile, company, rates, parties, uiMode, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);
  const printSettings = useMemo(() => loadPrintSettings(), []);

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
    const ids: FashionTabId[] = [];
    if (f.fashionVariantsExchange || businessProfile.id === "clothing_shoes") ids.push("clothing");
    if (f.fabricRollsRemnants || businessProfile.id === "fabrics") ids.push("fabrics");
    if (f.tailoringMeasurementsJobs || businessProfile.id === "tailoring") ids.push("tailoring");
    if (f.perfumeCompoundingTesters || businessProfile.id === "perfumes_cosmetics") ids.push("perfumes");
    if (f.goldLivePricingScrap || businessProfile.id === "gold_jewelry") ids.push("gold");
    if (f.salonServicesCommissions || businessProfile.id === "salon") ids.push("salon");
    if (ids.length === 0) ids.push("clothing", "fabrics", "tailoring", "perfumes", "gold", "salon");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<FashionTabId>(() => visibleTabs[0]?.id ?? "clothing");
  const currentTab: FashionTabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "clothing");

  const cur: CurCode = company?.baseCurrency ?? "YER";
  const rate = rates?.[cur] && rates[cur] > 0 ? rates[cur] : 1;
  const customers = useMemo(
    () => parties.filter((p) => p.kind === "customer" && p.active !== false),
    [parties],
  );
  const showPos = isNavSlugVisible("pos", businessProfile, uiMode);
  const showJournal = isNavSlugVisible("journal", businessProfile, uiMode);
  const headerInfo = visibleTabs.length === 1
    ? TAB_HEADERS[currentTab]
    : {
        title: "عمليات قطاع الأزياء والمستلزمات الشخصية",
        subtitle: `${businessProfile.name} — أدوات متخصصة متصلة مباشرة بالقيود المحاسبية اليومية`,
      };

  const tabProps: FashionTabProps = {
    state,
    persist,
    today,
    cur,
    rate,
    customers,
    whatsappCountryCode: printSettings.whatsappCountryCode || "967",
    companyName: company?.name || businessProfile.name,
    money,
    submitEntry,
    toast,
  };

  const docsTemplates =
    visibleTabs.length === 1 ? DOC_TEMPLATES_BY_TAB[currentTab] : undefined;

  return (
    <div className="space-y-5 pb-10">
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-navy-900 sm:text-2xl">
            {headerInfo.title}
          </h1>
          <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
            {headerInfo.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showPos && (
            <Link
              href="/pos"
              className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-navy-900 transition hover:border-blue-400"
            >
              نقطة البيع
            </Link>
          )}
          {showJournal && (
            <Link
              href="/journal"
              className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-navy-900 transition hover:border-blue-400"
            >
              القيود اليومية
            </Link>
          )}
        </div>
      </header>

      {visibleTabs.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label="أقسام قطاع الأزياء والمستلزمات الشخصية">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                  active
                    ? "bg-blue-600 text-white shadow-sm"
                    : "border border-line bg-surface text-navy-900 hover:border-blue-300"
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </nav>
      )}

      {currentTab === "clothing" && <ClothingTab {...tabProps} />}
      {currentTab === "fabrics" && <FabricsTab {...tabProps} />}
      {currentTab === "tailoring" && <TailoringTab {...tabProps} />}
      {currentTab === "perfumes" && <PerfumesTab {...tabProps} />}
      {currentTab === "gold" && <GoldTab {...tabProps} />}
      {currentTab === "salon" && <SalonTab {...tabProps} />}

      <SectorStockAndDocsBar
        sector="fashion"
        title={`أرشيف مستندات ${businessProfile.name}`}
        templatesOverride={docsTemplates}
      />
    </div>
  );
}
