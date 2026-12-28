"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, Database, Layers, Search, Sparkles } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Modal, inputCls } from "@/components/ui/ui";
import {
  ALL_BUSINESS_PROFILE_LIST,
  BUSINESS_SECTOR_LIST,
  type BusinessProfileId,
} from "@/lib/business-profiles";
import type { SectionUiConfig } from "@/lib/section-ui-config";
import {
  addUnitToCatalog,
  loadCategoryCatalog,
  saveCategoryCatalog,
} from "@/lib/items-pos-store";

interface SectionProfileBannerProps {
  screen: "items" | "pos";
  config: SectionUiConfig;
  hiddenOtherCount?: number;
  onCatalogApplied?: (categories: string[]) => void;
}

export function SectionProfileBanner({
  screen,
  config,
  hiddenOtherCount = 0,
  onCatalogApplied,
}: SectionProfileBannerProps) {
  const { activeCompanyId, selectBusinessProfile, toast } = useApp();
  const [openPicker, setOpenPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [sectorFilter, setSectorFilter] = useState<string>("all");

  const filteredActivities = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_BUSINESS_PROFILE_LIST.filter((p) => {
      if (sectorFilter !== "all" && p.sectorId !== sectorFilter) return false;
      if (!q) return true;
      return [p.name, p.sectorName, p.tagline, p.description, p.id, ...p.highlights]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [query, sectorFilter]);

  const applyRecommendedCatalog = () => {
    const existingCats = loadCategoryCatalog(
      activeCompanyId,
      config.activityId,
      config.items.suggestedCategories,
    );
    const mergedCats = Array.from(new Set([...config.items.suggestedCategories, ...existingCats]));
    const saved = saveCategoryCatalog(
      activeCompanyId,
      mergedCats,
      config.activityId,
      config.items.suggestedCategories,
    );
    for (const u of config.items.suggestedUnits) {
      addUnitToCatalog(activeCompanyId, u, config.activityId, config.items.suggestedUnits);
    }
    onCatalogApplied?.(saved);
    toast(
      "success",
      `تمت تهيئة فئات ووحدات «${config.activityName}»`,
      `أُضيفت ${config.items.suggestedCategories.length} فئات و${config.items.suggestedUnits.length} وحدات قياس خاصة بهذا النشاط فقط.`,
    );
  };

  const handleSelectProfile = (id: BusinessProfileId) => {
    selectBusinessProfile(id);
    setOpenPicker(false);
    setQuery("");
  };

  const chipItems = screen === "pos" ? config.pos.modeChips : config.items.suggestedUnits.slice(0, 4);

  return (
    <>
      <div className="no-print flex min-w-0 flex-col gap-2 rounded-2xl border border-line/80 bg-white/85 px-3.5 py-2.5 shadow-xs backdrop-blur-md sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-1">
          <span
            className="inline-flex h-8 max-w-full shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold text-white shadow-xs"
            style={{ background: config.gradient }}
          >
            <Layers size={14} className="shrink-0" />
            <span className="max-w-[190px] truncate">{config.activityName}</span>
          </span>
          <span className="hidden text-xs font-bold text-muted sm:inline">
            {config.sectorName}
          </span>
          <Link
            href="/database"
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-slate-50 px-2 py-0.5 font-mono text-[10.5px] font-bold text-navy-800 hover:bg-blue-soft hover:text-blue-mid"
            title="جدول SQLite المرتبط بهذا القسم"
            dir="ltr"
          >
            <Database size={11} />
            {config.opsTable}
          </Link>
          <div className="hidden flex-wrap items-center gap-1 lg:flex">
            {chipItems.slice(0, 3).map((chip) => (
              <Badge key={chip} tone={screen === "pos" ? "blue" : "gray"}>
                {chip}
              </Badge>
            ))}
            {screen === "pos" && config.pos.allowZeroStockSale && (
              <Badge tone="green">خدمة / بدون مخزون</Badge>
            )}
            {screen === "items" && config.items.allowNonStock && (
              <Badge tone="green">بنود خدمية</Badge>
            )}
          </div>
          {hiddenOtherCount > 0 && (
            <Badge tone="amber">معزول · {hiddenOtherCount} مخفي</Badge>
          )}
        </div>

        <div className="flex w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto sm:shrink-0">
          {screen === "items" && (
            <Btn size="sm" variant="outline" onClick={applyRecommendedCatalog}>
              <Sparkles size={13} />
              <span className="hidden sm:inline">تهيئة الفئات والوحدات</span>
              <span className="sm:hidden">تهيئة</span>
            </Btn>
          )}
          <Link
            href={config.opsRoute}
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-white px-2.5 text-xs font-bold text-navy-800 transition hover:bg-surface-2"
          >
            <span>{screen === "pos" ? config.pos.opsShortcutLabel : config.items.opsShortcutLabel}</span>
            <ArrowLeft size={13} />
          </Link>
          <Btn
            size="sm"
            variant="primary"
            onClick={() => setOpenPicker(true)}
            aria-label="تبديل القسم النشط وتهيئة الشاشة"
          >
            <Layers size={13} />
            <span>تبديل القسم ({ALL_BUSINESS_PROFILE_LIST.length})</span>
          </Btn>
        </div>
      </div>

      {openPicker && (
        <Modal
          title="تبديل القسم وتهيئة شاشة الأصناف والكاشير"
          subtitle={`اختر أي نشاط من الأنشطة الـ ${ALL_BUSINESS_PROFILE_LIST.length} ضمن ${BUSINESS_SECTOR_LIST.length} قطاعاً — تُعاد تهيئة الحقول والأعمدة والوحدات والكاشير فوراً`}
          size="lg"
          onClose={() => setOpenPicker(false)}
        >
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث باسم النشاط (صيدلية، قطع غيار، مطعم، ذهب، جوالات، عقارات…)"
                  className={`${inputCls} ps-9`}
                  autoFocus
                />
              </div>
              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                aria-label="فلترة بالقطاع"
                className={`${inputCls} sm:w-56`}
              >
                <option value="all">كل القطاعات ({BUSINESS_SECTOR_LIST.length})</option>
                {BUSINESS_SECTOR_LIST.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.order}. {s.shortName}
                  </option>
                ))}
              </select>
            </div>

            <div className="scroll-thin grid max-h-[58vh] grid-cols-1 gap-2 overflow-y-auto pe-1 sm:grid-cols-2 lg:grid-cols-3">
              {filteredActivities.map((p) => {
                const isActive = p.id === config.activityId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProfile(p.id)}
                    className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-start transition ${
                      isActive
                        ? "border-accent bg-blue-soft/60 ring-2 ring-accent/25"
                        : "border-line bg-white hover:border-accent/60 hover:bg-slate-50"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-extrabold text-navy-900">{p.name}</span>
                        {isActive && (
                          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-white">
                            <Check size={12} />
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-blue-mid">{p.sectorName}</div>
                      <div className="line-clamp-2 text-[11px] text-muted">{p.tagline}</div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {p.highlights.slice(0, 3).map((h) => (
                        <span
                          key={h}
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-navy-800"
                        >
                          {h}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
              {filteredActivities.length === 0 && (
                <div className="col-span-full rounded-xl border border-dashed border-line p-8 text-center text-xs text-muted">
                  لا توجد أقسام مطابقة للبحث.
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
