"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Beef,
  Blocks,
  BookOpen,
  Briefcase,
  Building2,
  Camera,
  Car,
  Check,
  ChevronDown,
  Coffee,
  Cog,
  Croissant,
  Droplets,
  Flame,
  FlaskConical,
  Fuel,
  Gem,
  Glasses,
  GraduationCap,
  HardHat,
  HeartPulse,
  Hotel,
  Laptop,
  Layers,
  Leaf,
  PartyPopper,
  Pill,
  Ruler,
  Scissors,
  Search,
  Shirt,
  ShoppingBasket,
  SlidersHorizontal,
  Smartphone,
  Sofa,
  Sparkles,
  Sprout,
  Stethoscope,
  Store,
  Sun,
  Truck,
  Tv,
  Utensils,
  UtensilsCrossed,
  Wheat,
  Wifi,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "../AppProvider";
import {
  ALL_BUSINESS_PROFILE_LIST,
  BUSINESS_PROFILES,
  BUSINESS_SECTORS,
  BUSINESS_SECTOR_LIST,
  CORE_ENGINES,
  CORE_ENGINE_LIST,
  FEATURE_META,
  getProfilesBySector,
  isEngineEnabled,
  searchBusinessProfiles,
  toggleCoreEngine,
  type BusinessProfileId,
  type BusinessProfileTemplate,
  type BusinessSectorId,
  type FeatureFlags,
  type ProfileIconKey,
} from "@/lib/business-profiles";
import { CustomActivityWizard } from "./CustomActivityWizard";

export function ProfileIcon({
  icon,
  size = 24,
  className = "",
}: {
  icon: ProfileIconKey;
  size?: number;
  className?: string;
}) {
  const props = { size, className, strokeWidth: 2.05 };
  switch (icon) {
    case "shopping-basket":
      return <ShoppingBasket {...props} />;
    case "store":
      return <Store {...props} />;
    case "leaf":
      return <Leaf {...props} />;
    case "beef":
      return <Beef {...props} />;
    case "croissant":
      return <Croissant {...props} />;
    case "sparkles":
      return <Sparkles {...props} />;
    case "sprout":
      return <Sprout {...props} />;
    case "pill":
      return <Pill {...props} />;
    case "stethoscope":
      return <Stethoscope {...props} />;
    case "flask":
      return <FlaskConical {...props} />;
    case "glasses":
      return <Glasses {...props} />;
    case "heart-pulse":
      return <HeartPulse {...props} />;
    case "utensils":
      return <Utensils {...props} />;
    case "coffee":
      return <Coffee {...props} />;
    case "hotel":
      return <Hotel {...props} />;
    case "party-popper":
      return <PartyPopper {...props} />;
    case "droplets":
      return <Droplets {...props} />;
    case "zap":
      return <Zap {...props} />;
    case "fuel":
      return <Fuel {...props} />;
    case "flame":
      return <Flame {...props} />;
    case "sun":
      return <Sun {...props} />;
    case "blocks":
      return <Blocks {...props} />;
    case "wrench":
      return <Wrench {...props} />;
    case "ruler":
      return <Ruler {...props} />;
    case "layers":
      return <Layers {...props} />;
    case "hard-hat":
      return <HardHat {...props} />;
    case "cog":
      return <Cog {...props} />;
    case "car":
      return <Car {...props} />;
    case "truck":
      return <Truck {...props} />;
    case "shirt":
      return <Shirt {...props} />;
    case "scissors":
      return <Scissors {...props} />;
    case "gem":
      return <Gem {...props} />;
    case "smartphone":
      return <Smartphone {...props} />;
    case "laptop":
      return <Laptop {...props} />;
    case "wifi":
      return <Wifi {...props} />;
    case "book-open":
      return <BookOpen {...props} />;
    case "camera":
      return <Camera {...props} />;
    case "sofa":
      return <Sofa {...props} />;
    case "tv":
      return <Tv {...props} />;
    case "utensils-crossed":
      return <UtensilsCrossed {...props} />;
    case "wheat":
      return <Wheat {...props} />;
    case "briefcase":
      return <Briefcase {...props} />;
    case "building":
      return <Building2 {...props} />;
    case "graduation-cap":
      return <GraduationCap {...props} />;
    case "sliders":
      return <SlidersHorizontal {...props} />;
  }
}

export function FeatureToggleRow({
  title,
  description,
  checked,
  onChange,
  accentColor,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  accentColor?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`group flex w-full items-center justify-between gap-3 rounded-[16px] border p-3.5 text-start transition-all ${
        checked
          ? "border-accent/40 bg-blue-soft/60 shadow-[0_6px_18px_-10px_rgba(37,99,235,0.28)]"
          : "border-line bg-surface hover:border-line-strong hover:bg-surface-2/60"
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {accentColor && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
          )}
          <span className={`text-[13px] font-bold ${checked ? "text-accent" : "text-ink"}`}>
            {title}
          </span>
        </div>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{description}</p>
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
          checked ? "bg-accent" : "bg-surface-3"
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-[#ffffff] shadow-sm transition-transform duration-200 ${
            checked ? "-translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

function ActivityCard({
  profile,
  isActive,
  showSectorBadge,
  onSelect,
}: {
  profile: BusinessProfileTemplate;
  isActive: boolean;
  showSectorBadge?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`اختيار نشاط ${profile.name}`}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-[22px] border p-4 text-start transition-all duration-200 hover:-translate-y-1 active:translate-y-0 ${
        isActive
          ? "border-accent bg-surface ring-2 ring-accent/25"
          : "border-line bg-surface/95 hover:border-accent/40"
      }`}
      style={{
        boxShadow: isActive
          ? `0 16px 34px -14px ${profile.glowColor}`
          : "0 10px 24px -14px rgba(15,23,42,0.14)",
      }}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <span
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-[#ffffff] transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3"
          style={{
            background: profile.gradient,
            boxShadow: `0 4px 0 ${profile.edgeColor}, 0 10px 20px -8px ${profile.glowColor}, inset 0 1px 0 rgba(255,255,255,0.38)`,
          }}
        >
          <ProfileIcon icon={profile.icon} size={21} />
        </span>

        <div className="flex flex-col items-end gap-1">
          {isActive && (
            <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-[#ffffff] shadow-sm">
              <Check size={14} strokeWidth={2.5} />
            </span>
          )}
          {showSectorBadge && (
            <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[9.5px] font-bold text-sub">
              {profile.sectorName}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3.5">
        <div className="text-[14px] font-extrabold leading-snug text-ink sm:text-[15px]">
          {profile.name}
        </div>
        <div className="mt-0.5 text-[11px] font-semibold text-muted">
          {profile.tagline}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1">
          {profile.highlights.slice(0, 3).map((h) => (
            <span
              key={h}
              className="rounded-full border border-line/80 bg-surface-2/80 px-2 py-0.5 text-[10px] font-semibold text-sub"
            >
              {h}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-line/70 pt-2.5">
        <div className="flex flex-wrap gap-1">
          {profile.coreEngines.slice(0, 2).map((engineId) => {
            const eng = CORE_ENGINES[engineId];
            return (
              <span
                key={engineId}
                className="rounded-full px-2 py-0.5 text-[9.5px] font-bold text-[#ffffff]"
                style={{ backgroundColor: eng.badgeColor }}
              >
                {eng.shortLabel}
              </span>
            );
          })}
        </div>
        <span className="text-[10.5px] font-bold text-accent opacity-0 transition-opacity group-hover:opacity-100">
          {profile.id === "custom" ? "تخصيص ←" : "تطبيق ←"}
        </span>
      </div>
    </button>
  );
}

export function OnboardingWizard() {
  const {
    company,
    businessProfile,
    onboardingOpen,
    selectBusinessProfile,
    closeOnboardingWizard,
  } = useApp();

  const [step, setStep] = useState<"sectors" | "activities" | "custom">("sectors");
  const [selectedSector, setSelectedSector] = useState<BusinessSectorId | null>(null);
  const [search, setSearch] = useState("");
  const [showFineFlags, setShowFineFlags] = useState(false);
  const [customMode, setCustomMode] = useState<"wizard" | "manual">("wizard");
  const [customFlags, setCustomFlags] = useState<FeatureFlags>(() => ({
    ...BUSINESS_PROFILES.custom.features,
  }));

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    return searchBusinessProfiles(search);
  }, [search]);

  const sectorActivities = useMemo(() => {
    if (!selectedSector) return [];
    return getProfilesBySector(selectedSector);
  }, [selectedSector]);

  if (!onboardingOpen) return null;

  const isReopen = businessProfile.configured;
  const activeSectorMeta = selectedSector ? BUSINESS_SECTORS[selectedSector] : null;
  const activeEngineCount = CORE_ENGINE_LIST.filter((e) => isEngineEnabled(customFlags, e.id)).length;
  const enabledFeatureCount = Object.values(customFlags).filter(Boolean).length;

  const handleSelectActivity = (id: BusinessProfileId) => {
    if (id === "custom") {
      if (businessProfile.id === "custom") {
        setCustomFlags({ ...businessProfile.features });
      }
      setSearch("");
      setStep("custom");
      return;
    }
    selectBusinessProfile(id);
    setStep("sectors");
    setSelectedSector(null);
    setSearch("");
  };

  const handleOpenSector = (sectorId: BusinessSectorId) => {
    setSelectedSector(sectorId);
    setSearch("");
    setStep("activities");
  };

  const handleApplyCustom = () => {
    selectBusinessProfile("custom", customFlags);
    setStep("sectors");
    setSelectedSector(null);
    setSearch("");
  };

  const handleClose = () => {
    setStep("sectors");
    setSelectedSector(null);
    setSearch("");
    closeOnboardingWizard();
  };

  const heading =
    search.trim().length > 0
      ? `نتائج البحث (${searchResults.length})`
      : step === "sectors"
        ? "اختر قطاع منشأتك"
        : step === "activities" && activeSectorMeta
          ? activeSectorMeta.name
          : "خصّص الأنماط التشغيلية لنشاطك";

  const subtext =
    search.trim().length > 0
      ? "اضغط على أي نشاط لتطبيق المسميات والميزات والأزرار السريعة المناسبة له فوراً."
      : step === "sectors"
        ? `مرحباً بك في ${company.name}. اختر قطاعك من بين 11 قطاعاً رئيسياً (${ALL_BUSINESS_PROFILE_LIST.length} نشاطاً) تُشغَّل عبر 8 أنماط ذكية ضمن نواة محاسبية واحدة.`
        : step === "activities"
          ? "اختر نشاطك الدقيق ليضبط النظام المسميات والميزات والوحدات تلقائياً."
          : "اختر من الأنماط التشغيلية الثمانية ما يناسب عملك، أو اضبط الميزات الدقيقة بالأسفل.";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-[var(--c-overlay)] p-3 backdrop-blur-lg sm:p-5"
    >
      <div className="anim-page-in glass-modal scroll-thin relative my-auto max-h-[92dvh] w-full max-w-[1120px] overflow-y-auto rounded-[28px] p-5 sm:p-7">
        {/* Ambient decorative glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 start-1/2 h-56 w-[60%] -translate-x-1/2 rounded-full opacity-40 blur-3xl"
          style={{
            background: "radial-gradient(circle, rgba(59,130,246,0.35), rgba(139,92,246,0.18), transparent 70%)",
          }}
        />

        {/* Header */}
        <div className="relative flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="glass-badge inline-flex items-center gap-1.5 border border-accent/25 bg-blue-soft/90 px-3 py-1 text-[11px] font-bold text-accent">
                <Sparkles size={13} />
                <span>{isReopen ? "تغيير النشاط التجاري" : "تهيئة النظام لأول مرة"}</span>
              </span>
              <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10.5px] font-bold text-sub">
                11 قطاعاً · {ALL_BUSINESS_PROFILE_LIST.length} نشاطاً · 8 أنماط تشغيلية
              </span>
            </div>
            <h2
              id="onboarding-title"
              className="text-[20px] font-extrabold tracking-tight text-ink sm:text-[25px]"
            >
              {heading}
            </h2>
            <p className="max-w-[700px] text-xs leading-relaxed text-muted sm:text-[13px]">
              {subtext}
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label={isReopen ? "إغلاق" : "تخطي والمتابعة كـ تجارة عامة"}
            className="self-end rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-bold text-sub transition-colors hover:bg-surface-2 hover:text-ink sm:self-start"
          >
            {isReopen ? (
              <span className="inline-flex items-center gap-1">
                <X size={14} /> إغلاق
              </span>
            ) : (
              "تخطي (تجارة عامة)"
            )}
          </button>
        </div>

        {/* Instant Search Bar (shown on sectors & activities steps) */}
        {step !== "custom" && (
          <div className="relative mt-4 flex flex-wrap items-center gap-2.5">
            {step === "activities" && !search.trim() && (
              <button
                type="button"
                onClick={() => {
                  setStep("sectors");
                  setSelectedSector(null);
                }}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-bold text-sub transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <ArrowRight size={15} />
                القطاعات الرئيسية
              </button>
            )}

            <div className="relative min-w-0 flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث مباشرة عن نشاطك (صيدلية، بقالة، قات، مطعم، ذهب، جوالات، مقاولات، Wi-Fi…)"
                aria-label="بحث في الأنشطة التجارية"
                className="h-10 w-full rounded-full border border-line bg-surface pe-9 ps-10 text-xs font-medium text-ink shadow-xs transition-colors placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-[13px]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="مسح البحث"
                  className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted hover:bg-surface-2 hover:text-ink"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Instant Search Results View */}
        {step !== "custom" && search.trim().length > 0 && (
          <div className="relative mt-5">
            {searchResults.length === 0 ? (
              <div className="rounded-[20px] border border-dashed border-line-strong bg-surface/60 px-6 py-10 text-center">
                <p className="text-sm font-bold text-ink">لم نجد نشاطاً مطابقاً لعبارة «{search}»</p>
                <p className="mt-1 text-xs text-muted">يمكنك اختيار «نشاط مخصص» وضبط الأنماط التشغيلية بنفسك.</p>
                <button
                  type="button"
                  onClick={() => handleSelectActivity("custom")}
                  className="btn-3d-primary mt-4 inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-extrabold"
                >
                  <SlidersHorizontal size={15} />
                  إنشاء نشاط مخصص
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {searchResults.map((profile) => (
                  <ActivityCard
                    key={profile.id}
                    profile={profile}
                    isActive={isReopen && businessProfile.id === profile.id}
                    showSectorBadge
                    onSelect={() => handleSelectActivity(profile.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step 1: 11 Main Sectors + Custom Card (Balanced 4×3 desktop / 2×6 mobile grid) */}
        {step === "sectors" && !search.trim() && (
          <div className="relative mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:gap-3.5 md:grid-cols-3 lg:grid-cols-4">
              {BUSINESS_SECTOR_LIST.map((sector) => {
                const count = getProfilesBySector(sector.id).length;
                const hasCurrent = isReopen && businessProfile.sectorId === sector.id;
                return (
                  <button
                    key={sector.id}
                    type="button"
                    onClick={() => handleOpenSector(sector.id)}
                    aria-label={`استعراض ${sector.name}`}
                    className={`group relative flex flex-col justify-between overflow-hidden rounded-[22px] border p-3.5 text-start transition-all duration-200 hover:-translate-y-1 active:translate-y-0 sm:p-4 ${
                      hasCurrent
                        ? "border-accent bg-surface ring-2 ring-accent/25"
                        : "border-line bg-surface/95 hover:border-accent/40"
                    }`}
                    style={{
                      boxShadow: hasCurrent
                        ? `0 14px 30px -14px ${sector.glowColor}`
                        : "0 10px 24px -14px rgba(15,23,42,0.13)",
                    }}
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <span
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-[#ffffff] transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3 sm:h-12 sm:w-12"
                        style={{
                          background: sector.gradient,
                          boxShadow: `0 4px 0 ${sector.edgeColor}, 0 10px 20px -8px ${sector.glowColor}, inset 0 1px 0 rgba(255,255,255,0.38)`,
                        }}
                      >
                        <ProfileIcon icon={sector.icon} size={22} />
                      </span>
                      <span className="glass-badge rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-sub">
                        {count} أنشطة
                      </span>
                    </div>

                    <div className="mt-3.5">
                      <div className="text-[13.5px] font-extrabold leading-snug text-ink sm:text-[14.5px]">
                        {sector.shortName}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-muted sm:text-[11.5px]">
                        {sector.description}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-line/70 pt-2">
                      <span className="text-[10.5px] font-bold text-muted">
                        {hasCurrent ? "القطاع الحالي" : `قطاع ${sector.order}`}
                      </span>
                      <span className="text-[10.5px] font-bold text-accent">
                        عرض ←
                      </span>
                    </div>
                  </button>
                );
              })}

              {/* 12th Card: Direct Custom Configuration */}
              <button
                type="button"
                onClick={() => handleSelectActivity("custom")}
                aria-label="اختيار نشاط مخصص"
                className={`group relative flex flex-col justify-between overflow-hidden rounded-[22px] border border-dashed p-3.5 text-start transition-all duration-200 hover:-translate-y-1 active:translate-y-0 sm:p-4 ${
                  isReopen && businessProfile.id === "custom"
                    ? "border-accent bg-blue-soft/60 ring-2 ring-accent/25"
                    : "border-accent/45 bg-blue-soft/35 hover:border-accent hover:bg-blue-soft/60"
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <span
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-[#ffffff] transition-transform duration-200 group-hover:scale-105 sm:h-12 sm:w-12"
                    style={{
                      background: "linear-gradient(145deg, #8b5cf6 0%, #6366f1 100%)",
                      boxShadow: "0 4px 0 #4f46e5, 0 10px 20px -8px rgba(99,102,241,0.34), inset 0 1px 0 rgba(255,255,255,0.38)",
                    }}
                  >
                    <SlidersHorizontal size={22} strokeWidth={2.1} />
                  </span>
                  <span className="glass-badge rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-[#ffffff]">
                    8 أنماط
                  </span>
                </div>

                <div className="mt-3.5">
                  <div className="text-[13.5px] font-extrabold leading-snug text-ink sm:text-[14.5px]">
                    نشاط مخصص (Custom)
                  </div>
                  <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-sub sm:text-[11.5px]">
                    ركّب الأنماط التشغيلية الثمانية والميزات التي تناسب مشروعك بنفسك.
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-accent/20 pt-2">
                  <span className="text-[10.5px] font-bold text-accent">تخصيص حر</span>
                  <span className="text-[10.5px] font-bold text-accent">ابدأ ←</span>
                </div>
              </button>
            </div>

            <p className="text-center text-[11.5px] text-muted">
              جميع الأنشطة تعمل على نواة محاسبية موحّدة ويمكن تبديلها أو تخصيصها لاحقاً من{" "}
              <strong className="text-ink">الإعدادات ← تخصيص النشاط والميزات</strong> دون فقدان أي بيانات.
            </p>
          </div>
        )}

        {/* Step 2: Sub-activities inside selected sector */}
        {step === "activities" && !search.trim() && activeSectorMeta && (
          <div className="relative mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {sectorActivities.map((profile) => (
                <ActivityCard
                  key={profile.id}
                  profile={profile}
                  isActive={isReopen && businessProfile.id === profile.id}
                  onSelect={() => handleSelectActivity(profile.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Step 3: Custom Industry — Guided 6-Question Wizard OR Manual 8 Core Engines */}
        {step === "custom" && (
          <div className="relative mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 p-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCustomMode("wizard")}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    customMode === "wizard" ? "bg-accent text-white" : "text-sub hover:bg-surface hover:text-ink"
                  }`}
                >
                  المعالج الذكي (6 أسئلة)
                </button>
                <button
                  type="button"
                  onClick={() => setCustomMode("manual")}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    customMode === "manual" ? "bg-accent text-white" : "text-sub hover:bg-surface hover:text-ink"
                  }`}
                >
                  ضبط الأنماط يدوياً (8)
                </button>
              </div>
              {customMode === "manual" && (
                <div className="flex items-center gap-3 px-2 text-xs font-bold text-ink">
                  <span className="tabular-nums">
                    الأنماط: <span className="num text-accent">{activeEngineCount}/8</span>
                  </span>
                  <span className="tabular-nums">
                    الميزات: <span className="num">{enabledFeatureCount}/{FEATURE_META.length}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomFlags({ ...BUSINESS_PROFILES.custom.features })}
                    className="text-xs font-semibold text-muted hover:text-ink"
                  >
                    متوازن
                  </button>
                </div>
              )}
            </div>

            {customMode === "wizard" ? (
              <CustomActivityWizard
                onApplied={() => {
                  setStep("sectors");
                  setSelectedSector(null);
                  setSearch("");
                }}
                onCancel={() => setStep("sectors")}
              />
            ) : (
            <>

            <div className="space-y-2.5">
              <div className="text-xs font-extrabold text-ink">الأنماط التشغيلية الثمانية (Core Engines)</div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {CORE_ENGINE_LIST.map((engine) => (
                  <FeatureToggleRow
                    key={engine.id}
                    title={engine.title}
                    description={engine.description}
                    accentColor={engine.badgeColor}
                    checked={isEngineEnabled(customFlags, engine.id)}
                    onChange={(val) =>
                      setCustomFlags((cur) => toggleCoreEngine(cur, engine.id, val))
                    }
                  />
                ))}
              </div>
            </div>

            <div className="rounded-[20px] border border-line bg-surface-2/40">
              <button
                type="button"
                onClick={() => setShowFineFlags((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-xs font-extrabold text-ink"
                aria-expanded={showFineFlags}
              >
                <span>ضبط الميزات التفصيلية ({enabledFeatureCount}/{FEATURE_META.length})</span>
                <ChevronDown
                  size={16}
                  className={`text-muted transition-transform duration-200 ${showFineFlags ? "rotate-180" : ""}`}
                />
              </button>
              {showFineFlags && (
                <div className="grid grid-cols-1 gap-2.5 border-t border-line p-4 sm:grid-cols-2 lg:grid-cols-3">
                  {FEATURE_META.map((feat) => (
                    <FeatureToggleRow
                      key={feat.key}
                      title={feat.title}
                      description={feat.description}
                      checked={customFlags[feat.key]}
                      onChange={(val) =>
                        setCustomFlags((cur) => ({ ...cur, [feat.key]: val }))
                      }
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setStep("sectors")}
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-5 text-xs font-bold text-sub transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <ArrowRight size={15} />
                العودة للقطاعات
              </button>

              <button
                type="button"
                onClick={handleApplyCustom}
                className="btn-3d-primary inline-flex h-11 items-center gap-2 rounded-full px-7 text-sm font-extrabold"
              >
                <Check size={17} strokeWidth={2.5} />
                <span>تطبيق وبدء العمل</span>
              </button>
            </div>
            </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
