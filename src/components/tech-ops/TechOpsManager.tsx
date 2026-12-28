"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Camera, Laptop, Printer, Smartphone, Wifi } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar, type SectorDocTemplateOption } from "@/components/shared/SectorStockAndDocsBar";
import { loadPrintSettings } from "@/lib/app-prefs";
import { type EntryInput } from "@/lib/accounting";
import type { Party } from "@/lib/demo-data";
import { localISODate, type CurCode } from "@/lib/format";
import { isNavSlugVisible } from "@/lib/ui-visibility";
import { loadTechState, saveTechState, type TechOpsState } from "@/lib/tech-ops";
import { MobileTab } from "./MobileTab";
import { PcTab } from "./PcTab";
import { WifiTab } from "./WifiTab";
import { StationeryTab } from "./StationeryTab";
import { AdStudioTab } from "./AdStudioTab";

type TabId = "mobile" | "pc" | "wifi" | "stationery" | "ad";

export interface TechTabProps {
  state: TechOpsState;
  persist: (next: TechOpsState) => void;
  today: string;
  cur: CurCode;
  rate: number;
  customers: Party[];
  companyName: string;
  whatsappCountryCode: string;
  money: (n: number) => string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Smartphone }> = {
  mobile: { id: "mobile", label: "الجوالات وIMEI والصيانة", icon: Smartphone },
  pc: { id: "pc", label: "الكمبيوتر والتجميعات والعروض", icon: Laptop },
  wifi: { id: "wifi", label: "شبكات Wi-Fi والكروت", icon: Wifi },
  stationery: { id: "stationery", label: "القرطاسية وعداد التصوير والمطابع", icon: Printer },
  ad: { id: "ad", label: "الدعاية والتمتير والاستوديو", icon: Camera },
};

const ACTIVITY_HEADERS: Record<TabId, { title: string; subtitle: string; archiveTitle: string; templates: SectorDocTemplateOption[] }> = {
  mobile: {
    title: "إدارة الجوالات وIMEI والصيانة والشحن",
    subtitle: "تتبع الأجهزة الجديدة والمباعة بالسيريال، الاستبدال القانوني، تذاكر الصيانة، وأرصدة شرائح الشحن",
    archiveTitle: "أرشيف كروت الصيانة وشهادات الضمان",
    templates: [
      { title: "كرت استلام وصيانة جهاز", subtitle: "محلات الجوالات والإلكترونيات", fieldLabels: ["الموديل / IMEI", "العطل والملحقات", "العربون والموعد المتوقع"], signatureRight: "توقيع العميل: ______________" },
      { title: "شهادة ضمان جهاز بالسيريال", subtitle: "بيع جهاز جديد أو مستعمل", fieldLabels: ["الجهاز والموديل", "رقم IMEI", "مدة الضمان وتاريخ الانتهاء"], signatureRight: "توقيع المستلم: ______________" },
      { title: "محضر شراء / استبدال جهاز مستعمل", subtitle: "توثيق هوية البائع قانونياً", fieldLabels: ["الجهاز وIMEI", "اسم البائع ورقم الهوية", "قيمة التقييم / الفرق"], signatureRight: "توقيع البائع: ______________" },
    ],
  },
  pc: {
    title: "إدارة الكمبيوتر والتجميعات وعروض الشركات",
    subtitle: "تجميعات PC بضمان وسيريال لكل قطعة، عروض أسعار رسمية للشركات، وعقود الصيانة الدورية (SLA)",
    archiveTitle: "أرشيف عروض الأسعار وشهادات ضمان التجميعات",
    templates: [
      { title: "عرض سعر رسمي للشركات", subtitle: "أجهزة وتجميعات وشبكات", fieldLabels: ["الجهة / الشركة", "المواصفات الفنية والكمية", "الصلاحية وشروط التوريد"], signatureRight: "ختم وتوقيع المنشأة: ______________" },
      { title: "شهادة ضمان تجميعة كمبيوتر (PC)", subtitle: "ضمان مستقل لكل قطعة بالسيريال", fieldLabels: ["اسم التجميعة والعميل", "ملخص القطع والسيريالات", "مدد الضمان المعتمدة"], signatureRight: "توقيع المستلم: ______________" },
      { title: "عقد صيانة دورية (SLA)", subtitle: "دعم فني وزيارات دورية", fieldLabels: ["الشركة / العميل", "عدد الأجهزة المشمولة", "الرسوم الشهرية وفترة العقد"], signatureRight: "توقيع الطرف الثاني: ______________" },
    ],
  },
  wifi: {
    title: "إدارة شبكات Wi-Fi والكروت والمشتركين",
    subtitle: "دفعات الكروت ومنع تداخل السيريال، تصفية الموزعين بسجل تاريخي، المشتركون ومصاريف الأبراج",
    archiveTitle: "أرشيف تسويات الموزعين وعقود الاشتراكات",
    templates: [
      { title: "سند تصفية نقطة بيع كروت Wi-Fi", subtitle: "تسوية الكروت المسلّمة والمرتجعة", fieldLabels: ["نقطة البيع / البقالة", "الفئة والمباع / المرتجع", "العمولة وصافي المطلوب"], signatureRight: "توقيع صاحب البقالة: ______________" },
      { title: "عقد اشتراك إنترنت شهري", subtitle: "خط خاص / نانو", fieldLabels: ["اسم المشترك والجوال", "الباقة والسرعة", "الرسوم وتاريخ الانتهاء"], signatureRight: "توقيع المشترك: ______________" },
    ],
  },
  stationery: {
    title: "إدارة المكتبة وعداد التصوير والمطابع",
    subtitle: "الباقات المدرسية، تدقيق عداد التصوير بترحيل العجز والزيادة، وأوامر المطابع بالعربون والتسليم",
    archiveTitle: "أرشيف أوامر الطباعة وسندات المطابع",
    templates: [
      { title: "أمر عمل مطبعة وتصميم", subtitle: "أوفست / ديجيتال / تجليد", fieldLabels: ["العميل والمهمة", "نوع الورق والكمية", "العربون وموعد التسليم"], signatureRight: "توقيع العميل: ______________" },
      { title: "محضر جرد عداد آلة تصوير", subtitle: "مطابقة العداد بالصندوق", fieldLabels: ["اسم الآلة والنوع", "القراءة السابقة ← الحالية", "المتوقع / الفعلي / الفارق"], signatureRight: "توقيع الموظف المسؤول: ______________" },
    ],
  },
  ad: {
    title: "إدارة الدعاية واللوحات واستوديو التصوير",
    subtitle: "تمتير البنرات واللوحات بجميع الإضافات، متابعة التسليم، وإدارة المصورين وحجوزات الاستوديو",
    archiveTitle: "أرشيف أوامر اللوحات وعقود التصوير",
    templates: [
      { title: "أمر تصنيع وتركيب لوحة إعلانية", subtitle: "بنر / فلكس / إستيكر / LED", fieldLabels: ["الخامة والأبعاد والمساحة", "التصميم والهيكل والإضاءة والتركيب", "العربون وموعد التسليم"], signatureRight: "توقيع العميل: ______________" },
      { title: "عقد حجز جلسة تصوير ومونتاج", subtitle: "استوديو التصوير", fieldLabels: ["الباقة والمصور", "التاريخ والوقت", "العربون وتاريخ التسليم"], signatureRight: "توقيع العميل: ______________" },
    ],
  },
};

export function TechOpsManager() {
  const { activeCompanyId, businessProfile, company, parties, rates, uiMode, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);
  const cur = company?.baseCurrency ?? "YER";
  const rate = cur === "YER" ? 1 : rates[cur] || 1;
  const companyName = company?.name ?? "";
  const customers = useMemo(
    () => parties.filter((p) => p.active !== false && p.kind === "customer"),
    [parties],
  );
  const whatsappCountryCode = useMemo(() => {
    try {
      return loadPrintSettings().whatsappCountryCode || "967";
    } catch {
      return "967";
    }
  }, []);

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

  const headerMeta = ACTIVITY_HEADERS[currentTab];
  const showJournal = isNavSlugVisible("journal", businessProfile, uiMode);
  const fullProps: TechTabProps = {
    state,
    persist,
    today,
    cur,
    rate,
    customers,
    companyName,
    whatsappCountryCode,
    money,
    submitEntry,
    toast,
  };

  return (
    <div className="space-y-6 pb-10">
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <h1 className="text-xl font-extrabold text-ink sm:text-2xl">
            {visibleTabs.length === 1 ? headerMeta.title : "عمليات قطاع التقنية والاتصالات والقرطاسية"}
          </h1>
          <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
            {visibleTabs.length === 1 ? headerMeta.subtitle : `${businessProfile.name} — أدوات متخصصة متصلة بالقيود اليومية`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/pos"
            className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink shadow-sm transition hover:border-blue-300"
          >
            نقطة البيع
          </Link>
          {showJournal && (
            <Link
              href="/journal"
              className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink shadow-sm transition hover:border-blue-300"
            >
              القيود اليومية
            </Link>
          )}
        </div>
      </header>

      {visibleTabs.length > 1 && (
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
      )}

      {currentTab === "mobile" && <MobileTab {...fullProps} />}
      {currentTab === "pc" && <PcTab {...fullProps} />}
      {currentTab === "wifi" && <WifiTab {...fullProps} />}
      {currentTab === "stationery" && <StationeryTab {...fullProps} />}
      {currentTab === "ad" && <AdStudioTab {...fullProps} />}

      <SectorStockAndDocsBar
        sector="tech"
        title={headerMeta.archiveTitle}
        templatesOverride={headerMeta.templates}
      />
    </div>
  );
}
