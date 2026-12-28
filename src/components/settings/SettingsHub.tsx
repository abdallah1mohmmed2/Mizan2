"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Building, Check, Cloud, Coins, DatabaseBackup, FileSignature, GitBranch, Grid3X3, MessageSquare,
  Palette, Printer, RotateCcw, ScrollText, Send, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Wand2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Panel, inputCls } from "@/components/ui/ui";
import {
  ALL_BUSINESS_PROFILE_LIST,
  BUSINESS_SECTOR_LIST,
  CORE_ENGINE_LIST,
  FEATURE_META,
  LABEL_FIELDS,
  isEngineEnabled,
  searchBusinessProfiles,
  toggleCoreEngine,
  type BusinessProfileId,
  type BusinessSectorId,
} from "@/lib/business-profiles";
import { Search } from "lucide-react";
import { FeatureToggleRow, ProfileIcon } from "@/components/onboarding/OnboardingWizard";
import { CustomActivityWizard } from "@/components/onboarding/CustomActivityWizard";
import { ContractsStudio } from "@/components/shared/ContractsStudio";
import {
  applyThemeToDocument,
  buildWhatsAppUrl,
  DEFAULT_MESSAGE_TEMPLATES,
  DEFAULT_QUICK_ACTION_IDS,
  DEFAULT_THEME_SETTINGS,
  loadMessageTemplates,
  loadPrintSettings,
  loadQuickActionIds,
  loadThemeSettings,
  QUICK_ACTION_CATALOG,
  renderMessageTemplate,
  saveMessageTemplates,
  savePrintSettings,
  saveQuickActionIds,
  saveThemeSettings,
  type MessageTemplate,
  type PrintAndBehaviorSettings,
  type ThemeSettings,
} from "@/lib/app-prefs";
import { localISODate } from "@/lib/format";

type Tab = "hub" | "business" | "contracts" | "quick9" | "messages" | "print" | "theme";

const VARS = ["{name}", "{amount}", "{no}", "{date}", "{balance}", "{company}"];
const ACCENTS = [
  { name: "أزرق ميزان (افتراضي)", hex: "#60a5fa" },
  { name: "أخضر ربحي", hex: "#55d6a0" },
  { name: "كحلي كلاسيكي", hex: "#1e56a8" },
  { name: "عنبر ذهبي", hex: "#f5be62" },
  { name: "أحمر مرجاني", hex: "#ff8585" },
];

export function SettingsHub() {
  const {
    company,
    toast,
    businessProfile,
    selectBusinessProfile,
    updateBusinessFeatures,
    updateBusinessLabels,
    resetBusinessProfileDefaults,
    openOnboardingWizard,
    uiMode,
    setUiMode,
  } = useApp();
  const [tab, setTab] = useState<Tab>("hub");
  const [bizSector, setBizSector] = useState<BusinessSectorId | "all">("all");
  const [bizSearch, setBizSearch] = useState("");
  const [showCustomWizard, setShowCustomWizard] = useState(false);

  // 9 Quick Buttons
  const [quickIds, setQuickIds] = useState<string[]>(() => loadQuickActionIds());
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");

  // Message Template Studio
  const [templates, setTemplates] = useState<MessageTemplate[]>(() => loadMessageTemplates());
  const [selectedDocType, setSelectedDocType] = useState("sale");
  const [channel, setChannel] = useState<"whatsapp" | "sms">("whatsapp");

  // Print & Behavior Settings
  const [printCfg, setPrintCfg] = useState<PrintAndBehaviorSettings>(() => loadPrintSettings());

  // Theme Settings
  const [theme, setTheme] = useState<ThemeSettings>(() => loadThemeSettings());

  const activeTpl = templates.find((t) => t.docType === selectedDocType) ?? templates[0];
  const activeText = channel === "whatsapp" ? activeTpl.whatsapp : activeTpl.sms;
  const previewText = renderMessageTemplate(activeText, {
    name: "مؤسسة الأمل",
    amount: "125,000.00",
    no: "INV-0042",
    date: localISODate(),
    balance: "45,000.00",
    company: company.name,
  });

  const updateTemplateText = (val: string) => {
    const next = templates.map((t) =>
      t.docType === activeTpl.docType
        ? { ...t, [channel]: val }
        : t,
    );
    setTemplates(next);
  };

  const assignQuickSlot = (slotIdx: number, actionId: string) => {
    const next = [...quickIds];
    next[slotIdx] = actionId;
    setQuickIds(next);
    saveQuickActionIds(next);
    setEditingSlot(null);
    toast("success", `تم تحديث الزر رقم ${slotIdx + 1} في الشاشة الرئيسية`);
  };

  const applyAndSaveTheme = (next: ThemeSettings) => {
    setTheme(next);
    saveThemeSettings(next);
    applyThemeToDocument(next);
  };

  const navCards = [
    { href: "/company", title: "ملف الشركة والبيانات الشخصية", desc: "الاسم، العنوان، العملة الأساسية، الرقم الضريبي، كلمة مرور المدير", icon: <Building size={18} /> },
    { href: "/currencies", title: "العملات وأسعار الصرف", desc: "إدارة العملات والتعديل الحي وإعادة تقييم فروق العملة", icon: <Coins size={18} /> },
    { href: "/branches", title: "الشركات المعزولة والفروع", desc: "إدارة الفروع والتقرير المالي الموحّد المجمّع", icon: <GitBranch size={18} /> },
    { href: "/users", title: "المستخدمون والأدوار المحلية", desc: "دليل مشغلي الجهاز ومصفوفة الصلاحيات", icon: <ShieldCheck size={18} /> },
    { href: "/cloud", title: "المزامنة السحابية (Firebase)", desc: "حساب Google، أدوار RBAC السحابية، وحل التعارضات", icon: <Cloud size={18} /> },
    { href: "/backup", title: "النسخ الاحتياطي والاستعادة", desc: "تصدير واستيراد JSON ببصمة SHA-256 ولقطات الأمان", icon: <DatabaseBackup size={18} /> },
    { href: "/audit", title: "سجل العمليات والتدقيق", desc: "سجل القيود وترحيلات العملة غير القابل للتعديل", icon: <ScrollText size={18} /> },
    { href: "/trash", title: "سلة المحذوفات", desc: "استعادة أو حذف نهائي للمستندات المحذوفة", icon: <Trash2 size={18} /> },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header>
        <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">مركز الإعدادات الشاملة</span></nav>
        <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الإعدادات واستوديو النماذج والمظهر</h1>
        <p className="text-xs text-muted">تخصيص أزرار الشاشة الرئيسية الـ 9، قوالب رسائل واتساب/SMS، إعدادات الطباعة والفواتير، والمظهر والخطوط.</p>
      </header>

      <div role="tablist" className="flex flex-wrap gap-1.5 rounded-[22px] border border-line bg-surface/80 p-1.5 shadow-[0_6px_22px_-10px_rgba(15,23,42,0.08)] backdrop-blur-md">
        {([
          ["hub", "لوحة الإعدادات", <SlidersHorizontal key="a" size={14} />],
          ["business", "تخصيص النشاط والميزات", <Sparkles key="biz" size={14} />],
          ["contracts", "العقود والقوالب الرسمية", <FileSignature key="cnt" size={14} />],
          ["quick9", "الأزرار الـ 9 (3×3)", <Grid3X3 key="b" size={14} />],
          ["messages", "استوديو الرسائل والواتساب", <MessageSquare key="c" size={14} />],
          ["print", "الطباعة والفواتير والسندات", <Printer key="d" size={14} />],
          ["theme", "المظهر والخطوط", <Palette key="e" size={14} />],
        ] as const).map(([k, l, ic]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`whitespace-nowrap shrink-0 flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all ${tab === k ? "pill-tab-active" : "text-sub hover:bg-surface-2 hover:text-ink"}`}>
            {ic}{l}
          </button>
        ))}
      </div>

      {tab === "hub" && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <button onClick={() => setTab("business")} className="surface-card surface-card-interactive p-4 text-start ring-1 ring-accent/20">
            <div className="mb-2.5 inline-grid h-10 w-10 place-items-center rounded-2xl text-[#ffffff]" style={{ background: businessProfile.gradient, boxShadow: `0 6px 16px -6px ${businessProfile.glowColor}` }}>
              <ProfileIcon icon={businessProfile.icon} size={18} />
            </div>
            <div className="text-sm font-bold text-ink">تخصيص النشاط والميزات</div>
            <div className="mt-1 text-xs text-muted">النشاط الحالي: <strong className="text-accent">{businessProfile.name}</strong> · تعديل الميزات والمسميات بأي وقت</div>
          </button>
          {navCards.map((c) => (
            <Link key={c.href} href={c.href} className="surface-card surface-card-interactive p-4">
              <div className="mb-2.5 inline-grid h-10 w-10 place-items-center rounded-2xl border border-accent/20 bg-blue-soft/80 text-accent">{c.icon}</div>
              <div className="text-sm font-bold text-ink">{c.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-muted">{c.desc}</div>
            </Link>
          ))}
          <button onClick={() => setTab("quick9")} className="surface-card surface-card-interactive p-4 text-start">
            <div className="mb-2.5 inline-grid h-10 w-10 place-items-center rounded-2xl border border-accent/20 bg-blue-soft/80 text-accent"><Grid3X3 size={18} /></div>
            <div className="text-sm font-bold text-ink">تخصيص أزرار الرئيسية الـ 9</div>
            <div className="mt-1 text-xs text-muted">اختر وظيفة كل زر في شبكة 3×3</div>
          </button>
          <button onClick={() => setTab("messages")} className="surface-card surface-card-interactive p-4 text-start">
            <div className="mb-2.5 inline-grid h-10 w-10 place-items-center rounded-2xl border border-ok-border bg-ok-soft/80 text-ok"><MessageSquare size={18} /></div>
            <div className="text-sm font-bold text-ink">استوديو رسائل واتساب وSMS</div>
            <div className="mt-1 text-xs text-muted">12 نوع مستند مع متغيرات تلقائية ومعاينة حية</div>
          </button>
          <button onClick={() => setTab("print")} className="surface-card surface-card-interactive p-4 text-start">
            <div className="mb-2.5 inline-grid h-10 w-10 place-items-center rounded-2xl border border-warn-border bg-warn-soft/80 text-warn"><Printer size={18} /></div>
            <div className="text-sm font-bold text-ink">الطباعة وسلوك الفواتير</div>
            <div className="mt-1 text-xs text-muted">A4 / 80mm / 58mm، التوقيعات، وقاعدة البيع بالتكلفة</div>
          </button>
          <button onClick={() => setTab("contracts")} className="surface-card surface-card-interactive p-4 text-start">
            <div className="mb-2.5 inline-grid h-10 w-10 place-items-center rounded-2xl border border-accent/20 bg-blue-soft/80 text-accent"><FileSignature size={18} /></div>
            <div className="text-sm font-bold text-ink">العقود والقوالب الرسمية</div>
            <div className="mt-1 text-xs text-muted">عقود وشهادات ضمان جاهزة للطباعة A4 وبناء قوالب مخصصة</div>
          </button>
          <button onClick={() => setTab("theme")} className="surface-card surface-card-interactive p-4 text-start">
            <div className="mb-2.5 inline-grid h-10 w-10 place-items-center rounded-2xl border border-line bg-surface-2 text-ink"><Palette size={18} /></div>
            <div className="text-sm font-bold text-ink">المظهر والخطوط والألوان</div>
            <div className="mt-1 text-xs text-muted">فاتح/داكن، الخط، لون الهوية، وكثافة العرض</div>
          </button>
        </div>
      )}

      {tab === "contracts" && (
        <div className="surface-card p-4 sm:p-5">
          <ContractsStudio />
        </div>
      )}

      {tab === "business" && (
        <div className="space-y-4">
          <Panel
            title="قالب النشاط التجاري"
            icon={<Sparkles size={16} className="text-accent" />}
            actions={
              <div className="flex flex-wrap gap-2">
                <Btn size="sm" variant={showCustomWizard ? "primary" : "ghost"} onClick={() => setShowCustomWizard((v) => !v)}>
                  <Wand2 size={13} /> {showCustomWizard ? "إخفاء المعالج الذكي" : "نشاط مخصص (6 أسئلة)"}
                </Btn>
                <Btn size="sm" variant="ghost" onClick={openOnboardingWizard}>
                  <Sparkles size={13} /> فتح معالج التهيئة
                </Btn>
                <Btn size="sm" variant="ghost" onClick={() => {
                  resetBusinessProfileDefaults();
                  setQuickIds(loadQuickActionIds());
                }}>
                  <RotateCcw size={13} /> افتراضي النشاط
                </Btn>
              </div>
            }
            bodyClass="p-4 space-y-4"
          >
            {showCustomWizard && (
              <div className="rounded-xl border border-accent/25 bg-surface-2/40 p-4">
                <CustomActivityWizard
                  onApplied={() => {
                    setShowCustomWizard(false);
                    setQuickIds(loadQuickActionIds());
                  }}
                  onCancel={() => setShowCustomWizard(false)}
                />
              </div>
            )}
            <div className="rounded-[14px] border border-accent/20 bg-blue-soft/60 px-3.5 py-2.5 text-xs leading-relaxed text-ink">
              القطاع الحالي: <strong>{businessProfile.sectorName}</strong> · النشاط الحالي:{" "}
              <strong className="text-accent">{businessProfile.name}</strong> — تبديل النشاط أو تعديل الأنماط والمسميات لا يحذف أي قيود أو فواتير أو عملاء؛ بل يضبط الواجهة والأزرار فقط.
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-surface-2/40 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold text-ink">
                  وضع عرض القائمة والشاشات المحاسبية
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                  في <strong>الوضع المبسّط</strong> تُخفى الشاشات المتقدمة (القيود اليومية، الأرصدة الافتتاحية، مراكز التكلفة، الأصول الثابتة، الفروع، قاعدة SQLite، والمزامنة السحابية) لتبقى الواجهة خفيفة للمحلات والأنشطة الصغيرة.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1 rounded-xl border border-line bg-surface p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setUiMode("simple")}
                  className={`rounded-lg px-3 py-1.5 transition ${uiMode === "simple" ? "bg-accent text-white shadow-xs" : "text-sub hover:text-ink"}`}
                >
                  الوضع المبسّط
                </button>
                <button
                  type="button"
                  onClick={() => setUiMode("advanced")}
                  className={`rounded-lg px-3 py-1.5 transition ${uiMode === "advanced" ? "bg-accent text-white shadow-xs" : "text-sub hover:text-ink"}`}
                >
                  المحاسب المتقدم
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    value={bizSearch}
                    onChange={(e) => setBizSearch(e.target.value)}
                    placeholder={`ابحث بين ${ALL_BUSINESS_PROFILE_LIST.length} نشاطاً…`}
                    className={`${inputCls} ps-9`}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBizSector("all")}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors ${
                      bizSector === "all" ? "bg-accent text-[#ffffff]" : "border border-line bg-surface text-sub hover:bg-surface-2"
                    }`}
                  >
                    الكل ({ALL_BUSINESS_PROFILE_LIST.length})
                  </button>
                  {BUSINESS_SECTOR_LIST.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setBizSector(s.id)}
                      className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors ${
                        bizSector === s.id ? "bg-accent text-[#ffffff]" : "border border-line bg-surface text-sub hover:bg-surface-2"
                      }`}
                    >
                      {s.shortName}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                {searchBusinessProfiles(bizSearch, bizSector).map((p) => {
                  const active = businessProfile.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        selectBusinessProfile(p.id as BusinessProfileId, p.id === "custom" ? businessProfile.features : undefined);
                        setQuickIds(loadQuickActionIds());
                      }}
                      className={`group flex items-center gap-2.5 rounded-[16px] border p-3 text-start transition-all ${
                        active
                          ? "border-accent bg-blue-soft/55 ring-1 ring-accent/30"
                          : "border-line bg-surface hover:border-line-strong hover:bg-surface-2/60"
                      }`}
                    >
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[#ffffff]"
                        style={{
                          background: p.gradient,
                          boxShadow: `0 4px 12px -4px ${p.glowColor}`,
                        }}
                      >
                        <ProfileIcon icon={p.icon} size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-extrabold text-ink">{p.name}</div>
                        <div className="truncate text-[10px] text-muted">{p.badgeText}</div>
                      </div>
                      {active && <Check size={15} className="shrink-0 text-accent" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </Panel>

          <Panel
            title="الأنماط التشغيلية الثمانية"
            icon={<Sparkles size={16} className="text-accent" />}
            bodyClass="p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CORE_ENGINE_LIST.map((engine) => (
                <FeatureToggleRow
                  key={engine.id}
                  title={engine.title}
                  description={engine.description}
                  accentColor={engine.badgeColor}
                  checked={isEngineEnabled(businessProfile.features, engine.id)}
                  onChange={(val) => {
                    const next = toggleCoreEngine(businessProfile.features, engine.id, val);
                    updateBusinessFeatures(next);
                    if (businessProfile.id === "custom") {
                      setTimeout(() => setQuickIds(loadQuickActionIds()), 0);
                    }
                    toast("success", `${val ? "تم تفعيل" : "تم تعطيل"}: ${engine.title}`);
                  }}
                />
              ))}
            </div>
          </Panel>

          <Panel
            title="الميزات التفصيلية"
            icon={<SlidersHorizontal size={16} className="text-accent" />}
            bodyClass="p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURE_META.map((feat) => (
                <FeatureToggleRow
                  key={feat.key}
                  title={feat.title}
                  description={feat.description}
                  checked={businessProfile.features[feat.key]}
                  onChange={(val) => {
                    updateBusinessFeatures({ [feat.key]: val });
                    if (businessProfile.id === "custom") {
                      setTimeout(() => setQuickIds(loadQuickActionIds()), 0);
                    }
                    toast("success", `${val ? "تم تفعيل" : "تم إخفاء"}: ${feat.shortLabel}`);
                  }}
                />
              ))}
            </div>
          </Panel>

          <Panel
            title="قاموس المسميات الديناميكي"
            icon={<MessageSquare size={16} className="text-accent" />}
            bodyClass="p-4 space-y-4"
          >
            <p className="text-xs text-muted">عدّل المسميات لتناسب مصطلحات عملك (تُطبق فوراً على القائمة الجانبية، لوحة التحكم، والشاشات).</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {LABEL_FIELDS.map((lf) => (
                <Field key={lf.key} label={`${lf.label} (${lf.group})`}>
                  <input
                    value={businessProfile.labels[lf.key]}
                    onChange={(e) => updateBusinessLabels({ [lf.key]: e.target.value })}
                    className={inputCls}
                  />
                </Field>
              ))}
            </div>
          </Panel>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Panel title="الوحدات الافتراضية المقترحة للنشاط" bodyClass="p-4">
              <div className="flex flex-wrap gap-2">
                {businessProfile.defaultUnits.map((u) => (
                  <span key={u} className="glass-badge border border-line bg-surface-2 px-3 py-1 text-xs font-bold text-ink">
                    {u}
                  </span>
                ))}
              </div>
            </Panel>
            <Panel title="تصنيفات المصروفات المقترحة للنشاط" bodyClass="p-4">
              <div className="flex flex-wrap gap-2">
                {businessProfile.expenseCategories.map((c) => (
                  <span key={c} className="glass-badge border border-accent/20 bg-blue-soft/75 px-3 py-1 text-xs font-bold text-accent">
                    {c}
                  </span>
                ))}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === "quick9" && (
        <Panel
          title="تخصيص أزرار الشاشة الرئيسية الـ 9 (3×3)"
          icon={<Grid3X3 size={16} className="text-blue-mid" />}
          actions={
            <Btn size="sm" variant="ghost" onClick={() => {
              setQuickIds(DEFAULT_QUICK_ACTION_IDS);
              saveQuickActionIds(DEFAULT_QUICK_ACTION_IDS);
              toast("info", "تمت إعادة ضبط الأزرار للافتراضي");
            }}><RotateCcw size={13} /> افتراضي</Btn>
          }
          bodyClass="p-4 space-y-4"
        >
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
            {quickIds.map((id, idx) => {
              const def = QUICK_ACTION_CATALOG.find((a) => a.id === id) ?? QUICK_ACTION_CATALOG[0];
              return (
                <button
                  key={idx}
                  onClick={() => { setEditingSlot(idx); setPickerSearch(""); }}
                  className={`flex flex-col items-start justify-between gap-1.5 rounded-lg border p-2.5 text-start sm:flex-row sm:items-center sm:p-3 ${editingSlot === idx ? "border-accent bg-navy-50" : "border-line bg-white hover:bg-surface-2"}`}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-muted sm:text-[11px]">الخانة #{idx + 1}</div>
                    <div className="text-xs font-bold leading-snug text-navy-900 sm:text-sm">{def.label}</div>
                  </div>
                  <Badge tone="blue">{def.category}</Badge>
                </button>
              );
            })}
          </div>

          {editingSlot !== null && (
            <div className="rounded-lg border border-accent/30 bg-blue-soft p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-blue-mid">اختر وظيفة الخانة #{editingSlot + 1}:</span>
                <input value={pickerSearch} onChange={(e) => setPickerSearch(e.target.value)} className={`${inputCls} max-w-xs bg-white`} placeholder="بحث في الوظائف…" />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {QUICK_ACTION_CATALOG.filter((a) => !pickerSearch.trim() || a.label.includes(pickerSearch.trim())).map((a) => (
                  <button
                    key={a.id}
                    onClick={() => assignQuickSlot(editingSlot, a.id)}
                    className="rounded-md border border-line bg-white px-3 py-2 text-start text-xs font-bold text-navy-900 hover:border-accent"
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Panel>
      )}

      {tab === "messages" && (
        <Panel title="استوديو نماذج الرسائل والواتساب (12 نوع مستند)" icon={<MessageSquare size={16} className="text-ok" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="نوع المستند">
              <select value={selectedDocType} onChange={(e) => setSelectedDocType(e.target.value)} className={inputCls}>
                {templates.map((t) => <option key={t.docType} value={t.docType}>{t.title}</option>)}
              </select>
            </Field>
            <Field label="قناة الرسالة">
              <div className="flex gap-1.5">
                <Btn size="sm" variant={channel === "whatsapp" ? "primary" : "ghost"} onClick={() => setChannel("whatsapp")}>واتساب</Btn>
                <Btn size="sm" variant={channel === "sms" ? "primary" : "ghost"} onClick={() => setChannel("sms")}>SMS</Btn>
              </div>
            </Field>
            <Field label="رمز الدولة للواتساب">
              <input dir="ltr" value={printCfg.whatsappCountryCode} onChange={(e) => {
                const next = { ...printCfg, whatsappCountryCode: e.target.value.replace(/[^\d]/g, "") };
                setPrintCfg(next);
                savePrintSettings(next);
              }} className={inputCls} />
            </Field>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {VARS.map((v) => (
              <button key={v} onClick={() => updateTemplateText(`${activeText} ${v}`)} className="rounded border border-line bg-slate-50 px-2 py-1 text-xs font-bold text-blue-mid hover:bg-blue-soft" dir="ltr">
                + {v}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Field label="محرر صيغة الرسالة">
              <textarea rows={6} value={activeText} onChange={(e) => updateTemplateText(e.target.value)} className={`${inputCls} h-auto py-2 leading-relaxed`} />
            </Field>
            <div className="rounded-lg border border-ok-border bg-ok-soft p-3">
              <div className="mb-1.5 text-xs font-bold text-ok">المعاينة المباشرة</div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink">{previewText}</pre>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Btn variant="primary" onClick={() => { saveMessageTemplates(templates); toast("success", "تم حفظ قوالب الرسائل"); }}>حفظ النماذج</Btn>
            <Btn onClick={() => window.open(buildWhatsAppUrl("", previewText, printCfg.whatsappCountryCode), "_blank", "noopener,noreferrer")}>
              <Send size={14} className="text-ok" /> تجربة عبر واتساب
            </Btn>
            <Btn variant="ghost" onClick={() => { setTemplates(DEFAULT_MESSAGE_TEMPLATES); saveMessageTemplates(DEFAULT_MESSAGE_TEMPLATES); toast("info", "تمت استعادة النماذج الافتراضية"); }}>استعادة الافتراضي</Btn>
          </div>
        </Panel>
      )}

      {tab === "print" && (
        <Panel title="إعدادات الطباعة والفواتير والسندات" icon={<Printer size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="مقاس الورق الافتراضي">
              <select value={printCfg.paperSize} onChange={(e) => setPrintCfg({ ...printCfg, paperSize: e.target.value as PrintAndBehaviorSettings["paperSize"] })} className={inputCls}>
                <option value="A4">A4 قياسي</option>
                <option value="80mm">حراري 80mm</option>
                <option value="58mm">حراري 58mm</option>
              </select>
            </Field>
            <Field label="قاعدة البيع بأقل من التكلفة">
              <select value={printCfg.belowCostRule} onChange={(e) => setPrintCfg({ ...printCfg, belowCostRule: e.target.value as PrintAndBehaviorSettings["belowCostRule"] })} className={inputCls}>
                <option value="block">منع تام</option>
                <option value="warn">تنبيه فقط</option>
                <option value="none">لا شيء</option>
              </select>
            </Field>
            <Field label="الخانات العشرية">
              <select value={String(printCfg.decimals)} onChange={(e) => setPrintCfg({ ...printCfg, decimals: Number(e.target.value) as 0 | 2 | 3 })} className={inputCls}>
                <option value="0">0 (بدون كسور)</option>
                <option value="2">2 (0.00)</option>
                <option value="3">3 (0.000)</option>
              </select>
            </Field>
            <Field label="لون الترويسة">
              <input type="color" value={printCfg.headerColor} onChange={(e) => setPrintCfg({ ...printCfg, headerColor: e.target.value })} className="h-10 w-full cursor-pointer rounded border border-line bg-white px-1" />
            </Field>
            <Field label="توقيع اليمين"><input value={printCfg.voucherSignRight} onChange={(e) => setPrintCfg({ ...printCfg, voucherSignRight: e.target.value })} className={inputCls} /></Field>
            <Field label="توقيع اليسار"><input value={printCfg.voucherSignLeft} onChange={(e) => setPrintCfg({ ...printCfg, voucherSignLeft: e.target.value })} className={inputCls} /></Field>
            <Field label="ملاحظة أسفل الفاتورة" className="sm:col-span-2"><input value={printCfg.invoiceFooter} onChange={(e) => setPrintCfg({ ...printCfg, invoiceFooter: e.target.value })} className={inputCls} /></Field>
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-bold">
            <label className="flex items-center gap-2"><input type="checkbox" checked={printCfg.showLogo} onChange={(e) => setPrintCfg({ ...printCfg, showLogo: e.target.checked })} /> إظهار الشعار</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={printCfg.showStamp} onChange={(e) => setPrintCfg({ ...printCfg, showStamp: e.target.checked })} /> إظهار الختم</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={printCfg.showSignature} onChange={(e) => setPrintCfg({ ...printCfg, showSignature: e.target.checked })} /> إظهار التوقيع</label>
          </div>
          <Btn variant="primary" onClick={() => { savePrintSettings(printCfg); toast("success", "تم حفظ إعدادات الطباعة والسندات"); }}>حفظ الإعدادات</Btn>
        </Panel>
      )}

      {tab === "theme" && (
        <Panel title="مظهر التطبيق والخطوط والألوان" icon={<Palette size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="نمط الإضاءة">
              <div className="flex gap-2">
                <Btn size="sm" variant={theme.mode === "light" ? "primary" : "ghost"} onClick={() => { applyAndSaveTheme({ ...theme, mode: "light" }); window.dispatchEvent(new Event("mizan-theme-changed")); }}>فاتح (افتراضي)</Btn>
                <Btn size="sm" variant={theme.mode === "dark" ? "primary" : "ghost"} onClick={() => { applyAndSaveTheme({ ...theme, mode: "dark" }); window.dispatchEvent(new Event("mizan-theme-changed")); }}>داكن</Btn>
              </div>
            </Field>
            <Field label="نوع الخط">
              <select value={theme.font} onChange={(e) => applyAndSaveTheme({ ...theme, font: e.target.value as ThemeSettings["font"] })} className={inputCls}>
                <option value="IBM Plex Sans Arabic">IBM Plex Sans Arabic (الافتراضي)</option>
                <option value="Cairo">Cairo</option>
                <option value="Tajawal">Tajawal</option>
                <option value="Segoe UI">Segoe UI</option>
                <option value="system-ui">خط النظام</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 self-end rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-ink">
              <input type="checkbox" checked={theme.compact} onChange={(e) => applyAndSaveTheme({ ...theme, compact: e.target.checked })} />
              تثبيت حجم واجهة مدمج (Compact)
            </label>
          </div>

          <div>
            <div className="mb-2 text-xs font-bold text-ink">لون الهوية الأساسي</div>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => (
                <button key={a.hex} onClick={() => applyAndSaveTheme({ ...theme, accent: a.hex })}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${theme.accent === a.hex ? "border-accent bg-blue-soft text-accent" : "border-line bg-surface-2 text-ink hover:bg-surface-3"}`}>
                  <span className="h-4 w-4 rounded-full border border-[#ffffff]/25" style={{ backgroundColor: a.hex }} />
                  {a.name}
                </button>
              ))}
            </div>
          </div>

          <Btn variant="ghost" size="sm" onClick={() => { applyAndSaveTheme(DEFAULT_THEME_SETTINGS); window.dispatchEvent(new Event("mizan-theme-changed")); toast("info", "تمت استعادة المظهر الافتراضي"); }}>
            <RotateCcw size={13} /> استعادة المظهر الافتراضي
          </Btn>
        </Panel>
      )}
    </div>
  );
}
