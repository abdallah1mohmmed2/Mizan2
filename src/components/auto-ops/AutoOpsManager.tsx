"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Car, Cog, FileSpreadsheet, Store, Truck, Undo2, Users, Wrench } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar, type SectorDocTemplateOption } from "@/components/shared/SectorStockAndDocsBar";
import { localISODate } from "@/lib/format";
import { isNavSlugVisible, loadUiMode } from "@/lib/ui-visibility";
import { loadAutoState, saveAutoState, type AutoOpsState } from "@/lib/auto-ops";
import { AutoPartsTab } from "./AutoPartsTab";
import { AutoWorkshopTab } from "./AutoWorkshopTab";
import { CarShowroomTab } from "./CarShowroomTab";
import { TransportShippingTab } from "./TransportShippingTab";

type TabId = "parts" | "workshop" | "showroom" | "transport";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Car }> = {
  parts: { id: "parts", label: "قطع الغيار والتوافق والبدائل", icon: Cog },
  workshop: { id: "workshop", label: "كروت الصيانة ونسب الفنيين", icon: Wrench },
  showroom: { id: "showroom", label: "المعارض والأقساط والتأجير", icon: Car },
  transport: { id: "transport", label: "بوالص الشحن وتصفية الرحلات", icon: Truck },
};

export function AutoOpsManager() {
  const { activeCompanyId, businessProfile, company, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);
  const uiMode = useMemo(
    () => loadUiMode(activeCompanyId, businessProfile.id),
    [activeCompanyId, businessProfile.id],
  );

  const [state, setState] = useState<AutoOpsState>(() => loadAutoState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadAutoState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: AutoOpsState) => {
    setState(next);
    saveAutoState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.autoPartsFitment || businessProfile.id === "auto_parts") ids.push("parts");
    if (f.autoJobCards || businessProfile.id === "auto_workshop") ids.push("workshop");
    if (f.carFleetRental || businessProfile.id === "car_showroom") ids.push("showroom");
    if (f.transportWaybills || businessProfile.id === "transport_shipping") ids.push("transport");
    if (ids.length === 0) ids.push("parts", "workshop", "showroom", "transport");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "parts");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "parts");

  const headerMeta = useMemo(() => {
    switch (businessProfile.id) {
      case "auto_parts":
        return {
          title: "محل قطع الغيار — التوافقية والبدائل والمرتجعات",
          subtitle: "البحث برقم OEM والبدائل، تسعير التجزئة والورش والجملة، موقع الرف، المرتجعات المحاسبية، وطلبات الضمان.",
          icon: Cog,
          archiveTitle: "أرشيف ملصقات القطع وطلبات الضمان",
        };
      case "auto_workshop":
        return {
          title: "ورشة الصيانة — كروت العمل ونسب الفنيين",
          subtitle: "فحص استلام DVI، بنود القطع والمصنعية المتعددة، ترحيل الفاتورة عند التسليم فقط، وتصفية عمولات الفنيين.",
          icon: Wrench,
          archiveTitle: "أرشيف كروت فحص واستلام المركبات",
        };
      case "car_showroom":
        return {
          title: "معرض السيارات والتأجير — الشاصي والأقساط والعقود",
          subtitle: "تكلفة الوصول بالشاصي (VIN)، عقود البيع والوساطة والأقساط، وعقود التأجير مع الاستلام والتصفية.",
          icon: Car,
          archiveTitle: "أرشيف عقود البيع والتأجير الرسمية",
        };
      case "transport_shipping":
        return {
          title: "النقل والشحن والباصات — البوالص والرحلات والمقاصة",
          subtitle: "بوالص الطرود وقيدها، صافي مقاصة الفروع، كشف الركاب وبيان الحمولة، وتصفية الرحلات والأسطول.",
          icon: Truck,
          archiveTitle: "أرشيف بوالص الشحن وكشوف تصفية الرحلات",
        };
      default:
        return {
          title: `قطاع السيارات والنقل — ${businessProfile.name}`,
          subtitle: "قطع الغيار، كروت الصيانة، المعارض والأقساط والتأجير، وبوالص الشحن وتصفية الرحلات.",
          icon: Car,
          archiveTitle: "أرشيف كروت الصيانة وعقود السيارات وبوالص الشحن",
        };
    }
  }, [businessProfile.id, businessProfile.name]);

  const HeaderIcon = headerMeta.icon;
  const showQuotes = isNavSlugVisible("quotes", businessProfile, uiMode);
  const showReturns = isNavSlugVisible("returns", businessProfile, uiMode);
  const showPos = isNavSlugVisible("pos", businessProfile, uiMode);

  const commonProps = {
    today,
    baseCurrency: company.baseCurrency,
    companyName: company.name,
    state,
    persist,
    submitEntry,
    money,
    toast,
  };

  const docsOverride = useMemo<SectorDocTemplateOption[] | undefined>(() => {
    switch (businessProfile.id) {
      case "auto_parts":
        return [
          { title: "إيصال استبدال / ضمان قطعة غيار", subtitle: "محلات قطع الغيار والبدائل", fieldLabels: ["اسم القطعة / OEM", "السيارة المتوافقة", "مدة الضمان / الحالة"], signatureRight: "توقيع البائع / العميل: ______________" },
          { title: "إيصال طلب خاص وعربون قطعة", subtitle: "طلبيات القطع الناقصة", fieldLabels: ["القطعة ورقم OEM", "الموديل وسنة الصنع", "العربون وموعد الوصول"], signatureRight: "توقيع العميل: ______________" },
        ];
      case "auto_workshop":
        return [
          { title: "كرت صيانة واستلام مركبة", subtitle: "ورش الصيانة والكهرباء والبناشر", fieldLabels: ["المركبة / اللوحة", "الأعمال المطلوبة والقطع", "الفني المسؤول"], signatureRight: "توقيع صاحب المركبة: ______________" },
        ];
      case "car_showroom":
        return [
          { title: "عقد بيع / تأجير سيارة", subtitle: "معرض السيارات والأقساط", fieldLabels: ["الموديل / رقم الشاصي", "الدفعة الأولى / التأمين", "الأقساط / المدة"], signatureRight: "توقيع المشتري / المستأجر: ______________" },
        ];
      case "transport_shipping":
        return [
          { title: "بوليصة شحن ونقل بضائع", subtitle: "مكاتب النقل والشحن والباصات", fieldLabels: ["خط السير (من ← إلى)", "المرسل إليه", "الأجرة / الحمولة"], signatureRight: "توقيع السائق / المستلم: ______________" },
        ];
      default:
        return undefined;
    }
  }, [businessProfile.id]);

  return (
    <div className="space-y-5">
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-600 via-rose-500 to-amber-500 text-white shadow-lg shadow-rose-500/20">
            <HeaderIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-navy-900">{headerMeta.title}</h1>
            <p className="text-xs text-muted">{headerMeta.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showPos && (
            <Link
              href="/pos"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2"
            >
              <Store className="h-3.5 w-3.5" /> {businessProfile.labels.pos}
            </Link>
          )}
          {showQuotes && (
            <Link
              href="/quotes"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> عروض الأسعار
            </Link>
          )}
          <Link
            href="/parties"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2"
          >
            <Users className="h-3.5 w-3.5" /> {businessProfile.labels.customers}
          </Link>
          {showReturns && (
            <Link
              href="/returns"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2"
            >
              <Undo2 className="h-3.5 w-3.5" /> المرتجعات
            </Link>
          )}
        </div>
      </div>

      {visibleTabs.length > 1 && (
        <div className="pill-tabs flex flex-wrap gap-2">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {currentTab === "parts" && <AutoPartsTab {...commonProps} />}
      {currentTab === "workshop" && <AutoWorkshopTab {...commonProps} />}
      {currentTab === "showroom" && <CarShowroomTab {...commonProps} />}
      {currentTab === "transport" && <TransportShippingTab {...commonProps} />}

      <SectorStockAndDocsBar sector="auto" title={headerMeta.archiveTitle} templatesOverride={docsOverride} />
    </div>
  );
}
