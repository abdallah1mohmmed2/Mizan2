"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, Camera, ChevronDown, ChevronUp, Download, Edit3, Eye, EyeOff, History, Plus, Printer, RotateCcw, ScanBarcode, Sparkles, Tags, Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls } from "@/components/ui/ui";
import { buildStockOpeningEntry, buildTotalBalanceMap, buildWarehouseBalanceMap, itemWarehouseBalance, lowStockItems } from "@/lib/inventory";
import { CURRENCIES, fmtDate, fmtMoney, localISODate } from "@/lib/format";
import {
  exportItemsCsv, formatStockInAltUnits, generateBarcode, getEffectiveAltUnits, getItemMovements,
  loadAllItemMeta, loadCategoryCatalog, loadUnitCatalog, saveItemMeta,
  type AltUnit, type ItemExtendedMeta,
} from "@/lib/items-pos-store";
import type { Item } from "@/lib/demo-data";
import { nextSequentialCode } from "@/lib/quick-forms-store";
import { BarcodeLabelsModal, BarcodeScannerModal } from "./BarcodeTools";
import { CategoryManagerModal } from "./CategoryManagerModal";
import { EditItemModal } from "./EditItemModal";
import { LongPressCard, LongPressTableRow } from "./LongPressItemEntries";
import { QuickUnitModal } from "./QuickUnitModal";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
} from "@/lib/activity-isolation";
import { SectionProfileBanner } from "./SectionProfileBanner";
import { StockVouchersSection } from "./StockVouchersSection";
import {
  formatItemSpecsSummary,
  getSectionUiConfig,
  type ItemsExtraColumnKey,
  type ItemsOptionalSectionFlags,
} from "@/lib/section-ui-config";

import { classifyPosExpiryDays } from "@/lib/medical-pro-suite";

type Mode = "items" | "inventory";
type ItemFilter = "all" | "low" | "out" | "expiring" | "loss" | "inactive";

function readImageAsDataUrl(file: File, onLoad: (url: string) => void) {
  const reader = new FileReader();
  reader.onload = () => { if (typeof reader.result === "string") onLoad(reader.result); };
  reader.readAsDataURL(file);
}

export function InventoryManager({ mode }: { mode: Mode }) {
  const {
    activeCompanyId, items, warehouses, entries, company,
    addItem, updateItem, addWarehouse, openModal, toast, storageReady, storageError, businessProfile,
  } = useApp();

  const sectionCfg = useMemo(() => getSectionUiConfig(businessProfile), [businessProfile]);
  const [itemMeta, setItemMeta] = useState<Record<string, ItemExtendedMeta>>(() => loadAllItemMeta(activeCompanyId));
  const [unitCatalog, setUnitCatalog] = useState<string[]>(() =>
    loadUnitCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedUnits),
  );
  const [categoryCatalog, setCategoryCatalog] = useState<string[]>(() =>
    loadCategoryCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories),
  );
  useEffect(() => {
    const sync = () => {
      setItemMeta(loadAllItemMeta(activeCompanyId));
      setUnitCatalog(loadUnitCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedUnits));
      setCategoryCatalog(loadCategoryCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories));
    };
    const t = window.setTimeout(sync, 0);
    window.addEventListener("mizan-categories-updated", sync);
    window.addEventListener("mizan-item-meta-updated", sync);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mizan-categories-updated", sync);
      window.removeEventListener("mizan-item-meta-updated", sync);
    };
  }, [activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories, sectionCfg.items.suggestedUnits]);

  // Strict per-activity isolation: items from other activities are NEVER shown here.
  const scopedItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, sectionCfg.activityId),
    [items, itemMeta, sectionCfg.activityId],
  );
  const hiddenOtherCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, sectionCfg.activityId),
    [items, itemMeta, sectionCfg.activityId],
  );

  const activeWh = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);

  // Add item state
  const [code, setCode] = useState("");
  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [categoryState, setCategoryState] = useState<{ activityId: string; value: string }>(() => ({
    activityId: sectionCfg.activityId,
    value: loadCategoryCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories)[0] ?? "عام",
  }));
  const category = categoryState.activityId === sectionCfg.activityId
    ? categoryState.value
    : (categoryCatalog[0] ?? "عام");
  const setCategory = (value: string) => setCategoryState({ activityId: sectionCfg.activityId, value });
  const [unitState, setUnitState] = useState<{ activityId: string; value: string }>(() => ({
    activityId: sectionCfg.activityId,
    value: sectionCfg.items.defaultUnit,
  }));
  const unit = unitState.activityId === sectionCfg.activityId ? unitState.value : sectionCfg.items.defaultUnit;
  const setUnit = (value: string) => setUnitState({ activityId: sectionCfg.activityId, value });
  const [cost, setCost] = useState("0");
  const [price, setPrice] = useState("0");
  const [wholesalePrice, setWholesalePrice] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [shelfLocation, setShelfLocation] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [specsState, setSpecsState] = useState<{ activityId: string; values: Record<string, string> }>({
    activityId: sectionCfg.activityId,
    values: {},
  });
  const specs = useMemo(
    () => (specsState.activityId === sectionCfg.activityId ? specsState.values : {}),
    [specsState, sectionCfg.activityId],
  );
  const setSpecField = (key: string, val: string) =>
    setSpecsState((prev) => ({
      activityId: sectionCfg.activityId,
      values: { ...(prev.activityId === sectionCfg.activityId ? prev.values : {}), [key]: val },
    }));
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [opening, setOpening] = useState("0");
  const [openingWhId, setOpeningWhId] = useState(activeWh[0]?.id ?? "");
  const [reorder, setReorder] = useState("0");
  const [altUnits, setAltUnits] = useState<AltUnit[]>([]);
  const imgRef = useRef<HTMLInputElement>(null);

  // Inventory tab state
  const [warehouseName, setWarehouseName] = useState("");
  const [warehouseLocation, setWarehouseLocation] = useState("");

  // Filters & Modals
  const [search, setSearch] = useState("");
  const [itemFilter, setItemFilter] = useState<ItemFilter>("all");
  const [catFilter, setCatFilter] = useState("");
  const [showScanner, setShowScanner] = useState<"add" | "search" | null>(null);
  const [showLabels, setShowLabels] = useState(false);
  const [movementItem, setMovementItem] = useState<Item | null>(null);
  const [movementWh, setMovementWh] = useState("");
  const [editing, setEditing] = useState<{ item: Item; meta: ItemExtendedMeta } | null>(null);
  const [unitModal, setUnitModal] = useState<{ initialUnit?: AltUnit; editingIndex?: number } | null>(null);
  const [showCatManager, setShowCatManager] = useState(false);

  // Show/Hide toggles for the Quick Add-Item Form (defaults adapt automatically per section)
  const [showAddForm, setShowAddForm] = useState(mode === "items");
  const [secOverrides, setSecOverrides] = useState<{ activityId: string; flags: Partial<ItemsOptionalSectionFlags> }>({
    activityId: sectionCfg.activityId,
    flags: {},
  });
  const effSections: ItemsOptionalSectionFlags =
    secOverrides.activityId === sectionCfg.activityId
      ? { ...sectionCfg.items.defaultOpenSections, ...secOverrides.flags }
      : sectionCfg.items.defaultOpenSections;
  const secIdentity = effSections.identity;
  const secPrices = effSections.prices;
  const secOpening = effSections.opening;
  const secShelf = effSections.shelf;
  const secUnits = effSections.units;
  const secSpecs = effSections.specs;
  const toggleSection = (key: keyof ItemsOptionalSectionFlags) => {
    setSecOverrides((prev) => {
      const base = prev.activityId === sectionCfg.activityId ? prev.flags : {};
      const currentVal = base[key] ?? sectionCfg.items.defaultOpenSections[key];
      return { activityId: sectionCfg.activityId, flags: { ...base, [key]: !currentVal } };
    });
  };
  const allOptionalOpen =
    secIdentity &&
    secPrices &&
    secOpening &&
    secShelf &&
    secUnits &&
    (sectionCfg.items.customFields.length === 0 || secSpecs);
  const toggleAllOptional = () => {
    const next = !allOptionalOpen;
    setSecOverrides({
      activityId: sectionCfg.activityId,
      flags: { identity: next, prices: next, opening: next, shelf: next, units: next, specs: next },
    });
  };
  const mergedUnitOptions = useMemo(
    () => Array.from(new Set([...sectionCfg.items.suggestedUnits, ...unitCatalog])),
    [sectionCfg.items.suggestedUnits, unitCatalog],
  );

  const categories = useMemo(
    () => Array.from(new Set([...categoryCatalog, ...scopedItems.map((i) => itemMeta[i.code]?.category).filter(Boolean)])) as string[],
    [categoryCatalog, scopedItems, itemMeta],
  );
  const effCatFilter = catFilter && categories.includes(catFilter) ? catFilter : "";

  const balancesMap = useMemo(() => {
    const totals = buildTotalBalanceMap(entries, scopedItems, warehouses);
    const map: Record<string, number> = {};
    for (const [code, bal] of totals) map[code] = bal;
    return map;
  }, [entries, scopedItems, warehouses]);

  const whBalancesMaps = useMemo(() => {
    const maps: Record<string, Map<string, number>> = {};
    if (mode === "inventory") {
      for (const w of activeWh) maps[w.id] = buildWarehouseBalanceMap(entries, scopedItems, warehouses, w.id);
    }
    return maps;
  }, [activeWh, entries, scopedItems, mode, warehouses]);

  const [visibleState, setVisibleState] = useState<{ key: string; limit: number }>({ key: "", limit: 60 });
  const invFilterKey = `${sectionCfg.activityId}|${search}|${itemFilter}|${effCatFilter}`;
  const visibleLimit = visibleState.key === invFilterKey ? visibleState.limit : 60;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedItems.filter((item) => {
      const bal = balancesMap[item.code] ?? 0;
      const meta = itemMeta[item.code];
      if (itemFilter === "inactive") { if (item.active !== false) return false; }
      else { if (item.active === false) return false; }
      if (itemFilter === "low" && !(bal > 0 && bal <= item.reorder)) return false;
      if (itemFilter === "out" && bal > 0) return false;
      if (itemFilter === "expiring") {
        if (!meta?.expiryDate) return false;
        const level = classifyPosExpiryDays(meta.expiryDate, localISODate());
        if (level !== "expired" && level !== "soon") return false;
      }
      if (itemFilter === "loss" && !(item.price < item.cost)) return false;
      if (effCatFilter && (meta?.category ?? "") !== effCatFilter) return false;
      if (!q) return true;
      const unitBarcodes = getEffectiveAltUnits(item, meta).map((u) => u.barcode ?? "");
      const specVals = meta?.specs ? Object.values(meta.specs) : [];
      return [item.code, item.name, item.barcode, meta?.category ?? "", meta?.shelfLocation ?? "", meta?.batchNo ?? "", ...unitBarcodes, ...specVals].some((v) => v.toLowerCase().includes(q));
    });
  }, [scopedItems, search, itemFilter, effCatFilter, balancesMap, itemMeta]);

  const visibleFiltered = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);
  const remainingCount = Math.max(0, filtered.length - visibleFiltered.length);

  const lowStock = useMemo(() => lowStockItems(entries, scopedItems, warehouses), [entries, scopedItems, warehouses]);

  const saveItem = () => {
    const openingQuantity = Number(opening);
    const unitCost = Number(cost);
    const targetWh = activeWh.find((w) => w.id === openingWhId) ?? activeWh[0];
    if (!Number.isFinite(openingQuantity) || openingQuantity < 0 || !Number.isFinite(unitCost) || unitCost < 0) {
      toast("error", "بيانات الرصيد الافتتاحي غير صالحة", "أدخل كمية وتكلفة صحيحتين غير سالبتين.");
      return;
    }
    if (openingQuantity > 0 && (!targetWh || unitCost <= 0)) {
      toast("error", "تعذر تسجيل الرصيد الافتتاحي", "يلزم وجود مستودع نشط وتكلفة وحدة أكبر من صفر.");
      return;
    }
    const cleanCode = code.trim().toUpperCase() || nextSequentialCode(items.map((i) => i.code), "IT-", 4);
    const openingEntry = openingQuantity > 0 && targetWh
      ? buildStockOpeningEntry({ code: cleanCode, name, unit, quantity: openingQuantity, unitCost, warehouseId: targetWh.id, date: localISODate(), currency: company.baseCurrency })
      : undefined;
    const cleanAltUnits = altUnits.filter((u) => u.name.trim() && u.factor > 0);
    const result = addItem({
      activityId: sectionCfg.activityId,
      code: cleanCode, barcode, name, unit, cost: unitCost, price: Number(price),
      stock: 0, reorder: Number(reorder),
      ...(cleanAltUnits.length ? { altUnits: cleanAltUnits } : {}),
    }, openingEntry);
    if (!result.ok) { toast("error", "تعذر حفظ الصنف", result.error); return; }

    const chosenCategory = category.trim() || categoryCatalog[0] || "عام";
    const cleanSpecs: Record<string, string> = {};
    for (const [k, v] of Object.entries(specs)) {
      if (v && v.trim()) cleanSpecs[k] = v.trim();
    }
    const nextMeta = saveItemMeta(activeCompanyId, cleanCode, {
      activityId: sectionCfg.activityId,
      category: chosenCategory,
      wholesalePrice: wholesalePrice ? Number(wholesalePrice) : undefined,
      minPrice: minPrice ? Number(minPrice) : undefined,
      shelfLocation: shelfLocation.trim() || undefined,
      batchNo: batchNo.trim() || undefined,
      expiryDate: expiryDate || undefined,
      imageDataUrl: imageDataUrl || undefined,
      altUnits: cleanAltUnits,
      ...(Object.keys(cleanSpecs).length > 0 ? { specs: cleanSpecs } : {}),
    });
    setItemMeta(nextMeta);
    toast("success", `تمت إضافة ${businessProfile.labels.item}`, openingQuantity > 0 ? `${name} — رُحّل رصيده الافتتاحي في ${targetWh?.name}` : name);
    setCode(""); setBarcode(""); setName(""); setCost("0"); setPrice("0"); setWholesalePrice(""); setMinPrice("");
    setShelfLocation(""); setBatchNo(""); setExpiryDate(""); setImageDataUrl(""); setOpening("0"); setReorder("0"); setAltUnits([]);
    setSpecsState({ activityId: sectionCfg.activityId, values: {} });
  };

  const toggleActive = (it: Item) => {
    const nextActive = it.active === false;
    const res = updateItem(it.code, {
      code: it.code, barcode: it.barcode, name: it.name, unit: it.unit,
      cost: it.cost, price: it.price, stock: it.stock, reorder: it.reorder, active: nextActive,
    });
    if (!res.ok) { toast("error", "تعذر تحديث الحالة", res.error); return; }
    toast("info", nextActive ? "تم إعادة تفعيل الصنف" : "تم تعطيل / أرشفة الصنف", it.name);
  };

  const handleExportCsv = () => {
    const csv = exportItemsCsv(filtered, itemMeta, balancesMap);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mizan-items-${localISODate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveWarehouse = () => {
    const result = addWarehouse({ name: warehouseName, location: warehouseLocation });
    if (!result.ok) { toast("error", "تعذر إضافة المستودع", result.error); return; }
    toast("success", "تمت إضافة المستودع", warehouseName);
    setWarehouseName(""); setWarehouseLocation("");
  };

  const movements = useMemo(
    () => (movementItem ? getItemMovements(entries, movementItem, warehouses, movementWh) : []),
    [entries, movementItem, warehouses, movementWh],
  );

  if (!storageReady) return <div className="p-6 text-sm text-muted">جارٍ تحميل البيانات المحلية…</div>;
  if (storageError) return <div className="rounded-xl border border-bad/30 bg-bad-soft p-5 text-sm text-bad">{storageError}</div>;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <SectionProfileBanner
        screen="items"
        config={sectionCfg}
        hiddenOtherCount={hiddenOtherCount}
        onCatalogApplied={(nextCats) => {
          setCategoryCatalog(nextCats);
          setUnitCatalog(loadUnitCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedUnits));
          if (nextCats[0]) setCategory(nextCats[0]);
        }}
      />

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">{mode === "items" ? sectionCfg.items.pageTitle : businessProfile.labels.warehouses}</h1>
          <p className="mt-1 text-sm text-muted">
            {sectionCfg.items.subtitle} · الوحدات المقترحة: ({sectionCfg.items.suggestedUnits.slice(0, 4).join("، ")})
            {sectionCfg.items.allowNonStock ? " · بنود خدمية غير مخزنية" : ""}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          {sectionCfg.items.showLabelsButton && (
            <Btn size="sm" onClick={() => setShowLabels(true)} disabled={filtered.length === 0}><Printer size={14} /> {sectionCfg.items.labelsButtonText}</Btn>
          )}
          <Btn size="sm" onClick={handleExportCsv} disabled={filtered.length === 0}><Download size={14} /> تصدير CSV</Btn>
        </div>
      </header>

      {mode === "inventory" && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">عدد {businessProfile.labels.items} النشطة</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{scopedItems.filter((i) => i.active !== false).length}</div></div>
            <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">عدد {businessProfile.labels.warehouses}</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{activeWh.length}</div></div>
            <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">{businessProfile.labels.items} عند حد إعادة الطلب</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{lowStock.length}</div></div>
          </div>
          <StockVouchersSection itemMeta={itemMeta} />
          <section className="rounded-xl border border-line bg-white p-4 space-y-3">
            <h2 className="font-bold text-navy-900">إدارة {businessProfile.labels.warehouses} ({warehouses.length})</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <input value={warehouseName} onChange={(e) => setWarehouseName(e.target.value)} placeholder="اسم المستودع" className={inputCls} />
              <input value={warehouseLocation} onChange={(e) => setWarehouseLocation(e.target.value)} placeholder="الموقع (اختياري)" className={inputCls} />
              <Btn variant="primary" onClick={saveWarehouse}>إضافة المستودع</Btn>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {warehouses.map((w) => (
                <div key={w.id} className="flex items-center justify-between rounded-lg border border-line bg-paper/50 px-3 py-2 text-xs">
                  <div>
                    <div className="font-bold text-navy-900">{w.name}</div>
                    <div className="text-[11px] text-muted">{w.location || w.id}</div>
                  </div>
                  <Badge tone={w.active ? "green" : "red"}>{w.active ? "نشط" : "معطّل"}</Badge>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* نموذج إضافة صنف سريع ومنظّم بأزرار إظهار وإخفاء */}
      <section className="rounded-xl border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setShowAddForm((v) => !v)} className="flex items-center gap-2 text-start">
            <h2 className="font-bold text-navy-900">{sectionCfg.items.addFormTitle}</h2>
            <span className="inline-flex h-6 items-center gap-1 rounded border border-line bg-navy-50 px-2 text-[11px] font-bold text-navy-800">
              {showAddForm ? <><ChevronUp size={13} /> إخفاء</> : <><ChevronDown size={13} /> إظهار</>}
            </span>
          </button>
          {showAddForm && (
            <button type="button" onClick={toggleAllOptional}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-surface-2">
              {allOptionalOpen ? <><EyeOff size={14} /> إخفاء الحقول الإضافية</> : <><Eye size={14} /> إظهار كل الحقول</>}
            </button>
          )}
        </div>

        {showAddForm && (
          <div className="mt-3 space-y-3">
            {/* الحقول الأساسية السريعة (مهيأة تلقائياً حسب القسم النشط) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1.2fr_.8fr_.8fr_.8fr]">
              <Field label={`${sectionCfg.items.nameLabel} *`}>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={sectionCfg.items.namePlaceholder} className={inputCls} />
              </Field>
              <Field label="الفئة *">
                <div className="flex gap-1">
                  <select
                    value={categoryCatalog.includes(category) ? category : (categoryCatalog[0] ?? "عام")}
                    onChange={(e) => setCategory(e.target.value)}
                    aria-label="فئة الصنف"
                    className={inputCls}
                  >
                    {categoryCatalog.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <button
                    type="button"
                    title="إدارة الفئات"
                    aria-label="إدارة الفئات"
                    onClick={() => setShowCatManager(true)}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-surface-2"
                  >
                    <Tags size={15} />
                  </button>
                </div>
              </Field>
              <Field label={sectionCfg.items.barcodeLabel}>
                <div className="flex gap-1">
                  <input value={barcode} onChange={(e) => setBarcode(e.target.value)} dir="ltr" placeholder="تلقائي أو مسح" className={`${inputCls} num`} />
                  <button type="button" title="توليد باركود EAN-13" onClick={() => setBarcode(generateBarcode(items.map((i) => i.barcode)))}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-blue-mid hover:bg-blue-soft"><Sparkles size={15} /></button>
                  <button type="button" title="مسح بالكاميرا" onClick={() => setShowScanner("add")}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-surface-2"><ScanBarcode size={15} /></button>
                </div>
              </Field>
              <Field label={sectionCfg.items.unitLabel}>
                <input value={unit} onChange={(e) => setUnit(e.target.value)} list="mizan-unit-catalog" placeholder={sectionCfg.items.defaultUnit} className={inputCls} />
                <datalist id="mizan-unit-catalog">{mergedUnitOptions.map((u) => <option key={u} value={u} />)}</datalist>
              </Field>
              <Field label={`${sectionCfg.items.costLabel} (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label={`${sectionCfg.items.priceLabel} (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
            </div>

            {/* أزرار إظهار وإخفاء الأقسام المخصصة حسب النشاط */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5 text-xs">
              {([
                ...(sectionCfg.items.customFields.length > 0
                  ? ([[secSpecs, () => toggleSection("specs"), `مواصفات ${sectionCfg.activityName}`, Object.values(specs).some((v) => v.trim())]] as [boolean, () => void, string, boolean][])
                  : []),
                [secIdentity, () => toggleSection("identity"), `${sectionCfg.items.codeLabel} والصورة`, Boolean(code || imageDataUrl)],
                [secPrices, () => toggleSection("prices"), `أسعار إضافية (${sectionCfg.items.wholesaleLabel}/أدنى)`, Boolean(wholesalePrice || minPrice)],
                [secOpening, () => toggleSection("opening"), "رصيد افتتاحي وحد الطلب", Boolean(Number(opening) > 0 || Number(reorder) > 0)],
                [secShelf, () => toggleSection("shelf"), `${sectionCfg.items.shelfLabel} / الصلاحية`, Boolean(shelfLocation || batchNo || expiryDate)],
                [secUnits, () => toggleSection("units"), `وحدات إضافية${altUnits.length ? ` (${altUnits.length})` : ""}`, altUnits.length > 0],
              ] as [boolean, () => void, string, boolean][]).map(([open, toggle, label, hasData]) => (
                <button key={label} type="button" onClick={toggle}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-bold transition ${
                    open
                      ? "border-accent bg-accent text-accent-ink"
                      : hasData
                        ? "border-blue-mid bg-blue-soft text-blue-mid"
                        : "border-line bg-slate-50 text-navy-800 hover:bg-surface-2"
                  }`}>
                  {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {label}
                </button>
              ))}
            </div>

            {/* حقول المواصفات المتخصصة الخاصة بالقسم النشط */}
            {secSpecs && sectionCfg.items.customFields.length > 0 && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-blue-mid/25 bg-blue-soft/30 p-3 sm:grid-cols-2 lg:grid-cols-3">
                {sectionCfg.items.customFields.map((cf) => (
                  <Field key={cf.key} label={cf.label}>
                    {cf.type === "select" && cf.options ? (
                      <select
                        value={specs[cf.key] ?? ""}
                        onChange={(e) => setSpecField(cf.key, e.target.value)}
                        aria-label={cf.label}
                        className={inputCls}
                      >
                        <option value="">اختر…</option>
                        {cf.options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    ) : (
                      <input
                        type={cf.type === "number" ? "number" : cf.type === "date" ? "date" : "text"}
                        step={cf.type === "number" ? "any" : undefined}
                        dir={cf.dir}
                        value={specs[cf.key] ?? ""}
                        onChange={(e) => setSpecField(cf.key, e.target.value)}
                        placeholder={cf.placeholder}
                        className={`${inputCls}${cf.dir === "ltr" || cf.type === "number" ? " num" : ""}`}
                      />
                    )}
                  </Field>
                ))}
              </div>
            )}

            {/* الأقسام الاختيارية القابلة للإخفاء */}
            {secIdentity && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-slate-50/70 p-3 sm:grid-cols-2">
                <Field label={sectionCfg.items.codeLabel}><input value={code} onChange={(e) => setCode(e.target.value)} placeholder={sectionCfg.items.codePlaceholder} className={inputCls} /></Field>
                <Field label="صورة الصنف">
                  <div className="flex items-center gap-2">
                    <input ref={imgRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && readImageAsDataUrl(e.target.files[0], setImageDataUrl)} />
                    <Btn size="sm" onClick={() => imgRef.current?.click()}><Camera size={14} /> {imageDataUrl ? "تغيير الصورة" : "اختيار صورة"}</Btn>
                    {imageDataUrl && (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imageDataUrl} alt="معاينة" className="h-9 w-9 rounded border border-line object-cover" />
                        <Btn size="sm" variant="ghost" onClick={() => setImageDataUrl("")}><Trash2 size={14} className="text-bad" /></Btn>
                      </>
                    )}
                  </div>
                </Field>
              </div>
            )}

            {secPrices && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-slate-50/70 p-3 sm:grid-cols-2">
                <Field label={`${sectionCfg.items.wholesaleLabel} (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label={`${sectionCfg.items.minPriceLabel} (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className={`${inputCls} num`} /></Field>
              </div>
            )}

            {secOpening && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-slate-50/70 p-3 sm:grid-cols-3">
                <Field label="الرصيد الافتتاحي"><input type="number" min="0" step="any" value={opening} onChange={(e) => setOpening(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="مستودع الرصيد الافتتاحي">
                  <select value={openingWhId} onChange={(e) => setOpeningWhId(e.target.value)} className={inputCls}>
                    {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </Field>
                <Field label="حد إعادة الطلب"><input type="number" min="0" value={reorder} onChange={(e) => setReorder(e.target.value)} className={`${inputCls} num`} /></Field>
              </div>
            )}

            {secShelf && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-slate-50/70 p-3 sm:grid-cols-3">
                <Field label={sectionCfg.items.shelfLabel}><input value={shelfLocation} onChange={(e) => setShelfLocation(e.target.value)} placeholder={sectionCfg.items.shelfPlaceholder} className={inputCls} /></Field>
                <Field label={sectionCfg.items.batchLabel}><input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} className={inputCls} /></Field>
                <Field label={sectionCfg.items.expiryLabel}><input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={inputCls} /></Field>
              </div>
            )}

            {secUnits && (
              <div className="rounded-lg border border-line bg-slate-50/70 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-navy-900">وحدات قياس إضافية (مثال: درزن = 12، كرتون = 24)</span>
                  <Btn size="sm" variant="primary" onClick={() => setUnitModal({})}><Plus size={13} /> إضافة وحدة</Btn>
                </div>
                {altUnits.length > 0 ? (
                  <div className="space-y-1.5">
                    {altUnits.map((u, idx) => (
                      <div key={`${u.name}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-navy-900">{u.name}</span>
                          <Badge tone="blue">× {u.factor} {unit || "قطعة"}</Badge>
                          <span className="num font-bold text-ok">{fmtMoney(u.price, company.baseCurrency)}</span>
                          {u.barcode && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-muted" dir="ltr">{u.barcode}</span>}
                          {u.isDefaultSale && <Badge tone="green">افتراضي بيع</Badge>}
                          {u.isDefaultPurchase && <Badge tone="amber">افتراضي شراء</Badge>}
                        </div>
                        <div className="flex items-center gap-1">
                          <button type="button" title={`تعديل وحدة ${u.name}`} aria-label={`تعديل وحدة ${u.name}`}
                            onClick={() => setUnitModal({ initialUnit: u, editingIndex: idx })}
                            className="grid h-7 w-7 place-items-center rounded border border-line text-navy-800 hover:bg-surface-2"><Edit3 size={13} /></button>
                          <button type="button" title={`حذف وحدة ${u.name}`} aria-label={`حذف وحدة ${u.name}`}
                            onClick={() => setAltUnits((p) => p.filter((_, i) => i !== idx))}
                            className="grid h-7 w-7 place-items-center rounded border border-line text-bad hover:bg-bad-soft"><Trash2 size={13} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-muted">اضغط «إضافة وحدة» لفتح الفورم السريع وإضافة كرتون أو درزن بمعامل تحويل وباركود وسعر خاص.</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-muted">الرمز والباركود والأقسام تُولّد أو تُترك اختيارية لحفظ أسرع.</span>
              <Btn variant="primary" onClick={saveItem}><Plus size={15} /> حفظ الصنف</Btn>
            </div>
          </div>
        )}
      </section>

      {/* جدول الأصناف والفلاتر */}
      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="space-y-2.5 border-b border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-navy-900">{mode === "items" ? sectionCfg.items.tableTitle : "أرصدة المخزون حسب المستودع"} ({filtered.length})</h2>
              <span className="text-[11px] text-muted">· اضغط مطولاً على أي صنف لتعديله</span>
            </div>
            <div className="flex w-full gap-1.5 sm:w-auto">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={sectionCfg.items.searchPlaceholder} className={`${inputCls} sm:w-72`} />
              <button type="button" title="مسح بالكاميرا للبحث" onClick={() => setShowScanner("search")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white hover:bg-surface-2"><ScanBarcode size={16} /></button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {([
              ["all", "الكل"],
              ["low", "قريب من النفاد"],
              ["out", "نفد الرصيد"],
              ...(businessProfile.features.expiryDates ? ([["expiring", "قريب/منتهي الصلاحية"]] as const) : []),
              ["loss", "بيع بأقل من التكلفة"],
              ["inactive", "مؤرشف / غير نشط"],
            ] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setItemFilter(k)}
                className={`rounded-md border px-2.5 py-1 font-bold ${itemFilter === k ? "border-accent bg-accent text-accent-ink" : "border-line bg-white text-navy-800 hover:bg-surface-2"}`}>
                {label}
              </button>
            ))}
            {categories.length > 0 && (
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="فلترة بالفئة" className="h-7 rounded-md border border-line bg-white px-2 text-xs font-bold text-navy-800">
                <option value="">كل الفئات</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            <button type="button" onClick={() => setShowCatManager(true)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-surface-2">
              <Tags size={13} /> إدارة الفئات
            </button>
          </div>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[900px] text-right text-sm">
            <thead className="bg-navy-50 text-xs text-navy-800">
              <tr>
                <th className="px-3 py-3">{sectionCfg.items.nameLabel}</th>
                <th className="px-3 py-3">{sectionCfg.items.codeLabel} / الباركود</th>
                <th className="px-3 py-3">الفئة / {sectionCfg.items.shelfLabel}</th>
                <th className="px-3 py-3">{sectionCfg.items.costLabel}</th>
                <th className="px-3 py-3">{sectionCfg.items.priceLabel}</th>
                {mode === "items"
                  ? sectionCfg.items.extraColumns.map((col) => <th key={col.key} className="px-3 py-3">{col.label}</th>)
                  : activeWh.map((w) => <th key={w.id} className="px-3 py-3">{w.name}</th>)}
                <th className="px-3 py-3">{sectionCfg.items.allowNonStock ? "النوع / الرصيد" : "الرصيد"}</th>
                <th className="no-print px-3 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {visibleFiltered.map((item) => {
                const meta = itemMeta[item.code] ?? {};
                const total = balancesMap[item.code] ?? 0;
                const loss = item.price < item.cost;
                const spec1Key = sectionCfg.items.customFields[0]?.key;
                const spec2Key = sectionCfg.items.customFields[1]?.key;
                const renderExtraCell = (key: ItemsExtraColumnKey) => {
                  if (key === "expiry") {
                    if (!meta.expiryDate) return "—";
                    const lvl = classifyPosExpiryDays(meta.expiryDate, localISODate());
                    if (lvl === "expired") return <Badge tone="red">منتهي {fmtDate(meta.expiryDate)}</Badge>;
                    if (lvl === "soon") return <Badge tone="amber">قريب {fmtDate(meta.expiryDate)}</Badge>;
                    return fmtDate(meta.expiryDate);
                  }
                  if (key === "batch") return meta.batchNo || "—";
                  if (key === "shelf") return meta.shelfLocation || "—";
                  if (key === "wholesale") return meta.wholesalePrice ? fmtMoney(meta.wholesalePrice, company.baseCurrency) : "—";
                  if (key === "spec1") return (spec1Key && meta.specs?.[spec1Key]) || "—";
                  if (key === "spec2") return (spec2Key && meta.specs?.[spec2Key]) || "—";
                  return "—";
                };
                return (
                  <LongPressTableRow
                    key={item.code}
                    title="اضغط مطولاً لتعديل الصنف"
                    onLongPress={() => setEditing({ item: { ...item }, meta: { ...meta } })}
                    className="border-t border-line hover:bg-surface-2/70"
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        {meta.imageDataUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={meta.imageDataUrl} alt={item.name} draggable={false} className="h-9 w-9 shrink-0 rounded border border-line object-cover" />
                        )}
                        <div>
                          <div className="font-bold text-navy-900">{item.name}</div>
                          {(() => {
                            const effUnits = getEffectiveAltUnits(item, meta);
                            return <div className="text-[11px] text-muted">{item.unit}{effUnits.length ? ` · +${effUnits.length} وحدة` : ""}</div>;
                          })()}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs" dir="ltr">
                      <div className="font-bold text-blue-mid">{item.code}</div>
                      <div className="text-muted">{item.barcode || "—"}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{meta.category || "—"}</div>
                      <div className="text-muted">{meta.shelfLocation || ""}</div>
                    </td>
                    <td className="num px-3 py-2.5 text-xs">{fmtMoney(item.cost, company.baseCurrency)}</td>
                    <td className="num px-3 py-2.5 text-xs">
                      <div className={loss ? "font-extrabold text-bad" : "font-bold text-navy-900"}>{fmtMoney(item.price, company.baseCurrency)}</div>
                      {meta.wholesalePrice ? <div className="text-[10.5px] text-muted">{sectionCfg.items.wholesaleLabel}: {fmtMoney(meta.wholesalePrice, company.baseCurrency)}</div> : null}
                    </td>
                    {mode === "items" ? (
                      sectionCfg.items.extraColumns.map((col) => (
                        <td key={col.key} className="px-3 py-2.5 text-xs text-navy-800">{renderExtraCell(col.key)}</td>
                      ))
                    ) : (
                      activeWh.map((w) => <td key={w.id} className="num px-3 py-2.5 text-xs">{whBalancesMaps[w.id]?.get(item.code) ?? 0} {item.unit}</td>)
                    )}
                    <td className="num px-3 py-2.5">
                      {sectionCfg.items.allowNonStock && total <= 0 ? (
                        <Badge tone="blue">خدمة / متاح</Badge>
                      ) : (
                        <Badge tone={total <= 0 ? "red" : total <= item.reorder ? "amber" : "green"}>{total} {item.unit}</Badge>
                      )}
                    </td>
                    <td className="no-print px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" title="كارت حركة الصنف" onClick={() => { setMovementItem(item); setMovementWh(""); }}
                          className="grid h-8 w-8 place-items-center rounded border border-line text-blue-mid hover:bg-blue-soft"><History size={14} /></button>
                        <button type="button" title="تعديل الصنف" onClick={() => setEditing({ item: { ...item }, meta: { ...meta } })}
                          className="grid h-8 w-8 place-items-center rounded border border-line text-navy-800 hover:bg-surface-2"><Edit3 size={14} /></button>
                        <button type="button" title={item.active === false ? "إعادة تفعيل" : "تعطيل / أرشفة"} onClick={() => toggleActive(item)}
                          className="grid h-8 w-8 place-items-center rounded border border-line text-muted hover:bg-bad-soft hover:text-bad">
                          {item.active === false ? <RotateCcw size={14} /> : <Archive size={14} />}
                        </button>
                      </div>
                    </td>
                  </LongPressTableRow>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8 + activeWh.length} className="p-8 text-center text-muted">
                    {scopedItems.length === 0 ? (
                      <div className="space-y-2">
                        <div className="font-bold text-navy-900">لا توجد أصناف مسجلة لنشاط «{sectionCfg.activityName}» بعد</div>
                        <div className="text-xs">أصناف الأنشطة الأخرى معزولة تماماً ولا تظهر هنا{hiddenOtherCount > 0 ? ` (${hiddenOtherCount} صنف مخفي من أنشطة أخرى)` : ""}.</div>
                      </div>
                    ) : "لا توجد أصناف مطابقة للفلتر المحدد."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="divide-y divide-line md:hidden">
          {visibleFiltered.map((item) => {
            const meta = itemMeta[item.code] ?? {};
            const total = balancesMap[item.code] ?? 0;
            const loss = item.price < item.cost;
            return (
              <LongPressCard
                key={item.code}
                title="اضغط مطولاً لتعديل الصنف"
                onLongPress={() => setEditing({ item: { ...item }, meta: { ...meta } })}
                className="space-y-2 p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-navy-900">{item.name}</div>
                    <div className="font-mono text-[11px] text-blue-mid" dir="ltr">{item.code}{item.barcode ? ` · ${item.barcode}` : ""}</div>
                  </div>
                  {sectionCfg.items.allowNonStock && total <= 0 ? (
                    <Badge tone="blue">خدمة</Badge>
                  ) : (
                    <Badge tone={total <= 0 ? "red" : total <= item.reorder ? "amber" : "green"}>{total} {item.unit}</Badge>
                  )}
                </div>
                {formatItemSpecsSummary(meta, sectionCfg) && (
                  <div className="rounded-md bg-blue-soft/45 px-2 py-1 text-[10.5px] font-bold text-blue-mid">
                    {formatItemSpecsSummary(meta, sectionCfg)}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-paper px-2.5 py-2 text-[11px]">
                  <div><span className="text-muted">{sectionCfg.items.costLabel}:</span> <b className="num">{fmtMoney(item.cost, company.baseCurrency)}</b></div>
                  <div><span className="text-muted">{sectionCfg.items.priceLabel}:</span> <b className={`num ${loss ? "text-bad" : "text-navy-900"}`}>{fmtMoney(item.price, company.baseCurrency)}</b></div>
                </div>
                {meta.expiryDate && businessProfile.features.expiryDates && (() => {
                  const lvl = classifyPosExpiryDays(meta.expiryDate, localISODate());
                  if (lvl === "ok") return null;
                  return (
                    <Badge tone={lvl === "expired" ? "red" : "amber"}>
                      {lvl === "expired" ? `منتهي الصلاحية: ${fmtDate(meta.expiryDate)}` : `قريب الانتهاء: ${fmtDate(meta.expiryDate)}`}
                    </Badge>
                  );
                })()}
                {mode === "inventory" && activeWh.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[10.5px] text-muted">
                    {activeWh.map((w) => (
                      <span key={w.id} className="rounded bg-slate-100 px-2 py-0.5">{w.name}: <b className="num text-navy-900">{whBalancesMaps[w.id]?.get(item.code) ?? 0}</b></span>
                    ))}
                  </div>
                )}
                <div className="no-print flex items-center justify-end gap-1">
                  <button type="button" title="كارت حركة" onClick={() => { setMovementItem(item); setMovementWh(""); }} className="rounded border border-line p-1.5 text-blue-mid"><History size={14} /></button>
                  <button type="button" title="تعديل" onClick={() => setEditing({ item: { ...item }, meta: { ...meta } })} className="rounded border border-line p-1.5 text-navy-800"><Edit3 size={14} /></button>
                  <button type="button" title="تفعيل/أرشفة" onClick={() => toggleActive(item)} className="rounded border border-line p-1.5 text-muted">{item.active === false ? <RotateCcw size={14} /> : <Archive size={14} />}</button>
                </div>
              </LongPressCard>
            );
          })}
          {filtered.length === 0 && (
            <div className="space-y-1 p-8 text-center text-xs text-muted">
              {scopedItems.length === 0 ? (
                <>
                  <div className="font-bold text-navy-900">لا توجد أصناف لنشاط «{sectionCfg.activityName}» بعد</div>
                  <div>أصناف الأنشطة الأخرى معزولة تماماً ولا تظهر هنا{hiddenOtherCount > 0 ? ` (${hiddenOtherCount} مخفي)` : ""}.</div>
                </>
              ) : "لا توجد أصناف مطابقة للفلتر المحدد."}
            </div>
          )}
        </div>

        {remainingCount > 0 && (
          <div className="no-print flex items-center justify-center border-t border-line p-3">
            <Btn
              variant="outline"
              size="sm"
              onClick={() => setVisibleState({ key: invFilterKey, limit: visibleLimit + 100 })}
            >
              عرض المزيد ({remainingCount} متبقٍ)
            </Btn>
          </div>
        )}
      </section>

      {/* نافذة تعديل الصنف (مشتركة مع الكاشير) */}
      {editing && (
        <EditItemModal
          item={editing.item}
          meta={editing.meta}
          onClose={() => setEditing(null)}
          onSaved={(_updated, _meta, allMeta) => setItemMeta(allMeta)}
          onCategoriesChange={(next) => {
            setCategoryCatalog(next);
            if (!next.includes(category)) setCategory(next[0] ?? "عام");
            if (catFilter && !next.includes(catFilter) && !items.some((it) => itemMeta[it.code]?.category === catFilter)) {
              setCatFilter("");
            }
          }}
        />
      )}

      {/* نافذة كارت حركة الصنف */}
      {movementItem && (
        <Modal
          title={`كارت حركة الصنف: ${movementItem.name}`}
          subtitle={`${movementItem.code} · الوحدة: ${movementItem.unit}${(() => {
            const alts = getEffectiveAltUnits(movementItem, itemMeta[movementItem.code]);
            if (!alts.length) return "";
            const bal = movementWh ? itemWarehouseBalance(entries, items, warehouses, movementItem.code, movementWh) : (balancesMap[movementItem.code] ?? 0);
            return ` · يعادل: ${formatStockInAltUnits(bal, movementItem.unit, alts)}`;
          })()}`}
          size="lg"
          onClose={() => setMovementItem(null)}
          headerExtra={
            <select value={movementWh} onChange={(e) => setMovementWh(e.target.value)} className="h-8 rounded-md border border-line bg-white px-2 text-xs font-bold">
              <option value="">كل المستودعات</option>
              {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          }>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-right text-xs">
              <thead className="bg-navy-50 text-navy-900">
                <tr><th className="px-3 py-2">التاريخ</th><th className="px-3 py-2">السند</th><th className="px-3 py-2">البيان</th><th className="px-3 py-2">المستودع</th><th className="px-3 py-2 text-end">وارد</th><th className="px-3 py-2 text-end">صادر</th><th className="px-3 py-2 text-end">الرصيد</th></tr>
              </thead>
              <tbody>
                {movements.map((m, i) => (
                  <tr key={`${m.entryNo}-${i}`} className="border-t border-line hover:bg-surface-2">
                    <td className="num px-3 py-2">{m.date === "0000-00-00" ? "افتتاحي" : fmtDate(m.date)}</td>
                    <td className="num px-3 py-2">
                      {m.entryId ? <button onClick={() => openModal({ kind: "entry", id: m.entryId })} className="font-bold text-blue-mid hover:underline" dir="ltr">{m.entryNo}</button> : m.entryNo}
                    </td>
                    <td className="px-3 py-2">{m.label}</td>
                    <td className="px-3 py-2 text-muted">{m.warehouseName}</td>
                    <td className="num px-3 py-2 text-end font-bold text-ok">{m.qtyIn || "—"}</td>
                    <td className="num px-3 py-2 text-end font-bold text-bad">{m.qtyOut || "—"}</td>
                    <td className="num px-3 py-2 text-end font-extrabold text-navy-900">{m.runningBalance}</td>
                  </tr>
                ))}
                {movements.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">لا توجد حركات مسجلة لهذا الصنف حتى الآن.</td></tr>}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {showScanner && (
        <BarcodeScannerModal
          onClose={() => setShowScanner(null)}
          onDetected={(raw) => {
            if (showScanner === "add") setBarcode(raw);
            else setSearch(raw);
            setShowScanner(null);
            toast("success", "تم التقاط الباركود", raw);
          }}
        />
      )}

      {showLabels && (
        <BarcodeLabelsModal items={filtered} companyName={company.name} baseCur={company.baseCurrency} onClose={() => setShowLabels(false)} />
      )}

      {unitModal && (() => {
        const otherBarcodes = items.flatMap((i) => [
          i.barcode,
          ...getEffectiveAltUnits(i, itemMeta[i.code]).map((u) => u.barcode || ""),
        ]).filter(Boolean);
        if (barcode.trim()) otherBarcodes.push(barcode.trim());

        const applyUnitSave = (saved: AltUnit, idx?: number) => {
          const updateList = (list: AltUnit[]) => {
            const cleared = list.map((u, i) => ({
              ...u,
              ...(saved.isDefaultSale && i !== idx ? { isDefaultSale: undefined } : {}),
              ...(saved.isDefaultPurchase && i !== idx ? { isDefaultPurchase: undefined } : {}),
            }));
            return idx !== undefined ? cleared.map((u, i) => (i === idx ? saved : u)) : [...cleared, saved];
          };
          setAltUnits((prev) => updateList(prev));
          toast("success", idx !== undefined ? "تم تحديث الوحدة" : "تمت إضافة الوحدة", `1 ${saved.name} = ${saved.factor} ${unit}`);
        };

        return (
          <QuickUnitModal
            companyId={activeCompanyId}
            activityId={sectionCfg.activityId}
            suggestedUnits={sectionCfg.items.suggestedUnits}
            baseUnit={unit}
            basePrice={Number(price) || 0}
            baseCost={Number(cost) || 0}
            currencySymbol={CURRENCIES[company.baseCurrency].symbol}
            unitCatalog={unitCatalog}
            onCatalogChange={setUnitCatalog}
            existingUnits={altUnits}
            otherBarcodes={otherBarcodes}
            initialUnit={unitModal.initialUnit}
            editingIndex={unitModal.editingIndex}
            onSave={applyUnitSave}
            onClose={() => setUnitModal(null)}
          />
        );
      })()}

      {showCatManager && (
        <CategoryManagerModal
          companyId={activeCompanyId}
          activityId={sectionCfg.activityId}
          fallbackCategories={sectionCfg.items.suggestedCategories}
          categories={categoryCatalog}
          items={scopedItems}
          itemMeta={itemMeta}
          onChange={(next) => {
            setCategoryCatalog(next);
            if (!next.includes(category)) setCategory(next[0] ?? "عام");
            if (effCatFilter && !next.includes(effCatFilter) && !scopedItems.some((it) => itemMeta[it.code]?.category === effCatFilter)) {
              setCatFilter("");
            }
          }}
          onClose={() => setShowCatManager(false)}
        />
      )}
    </div>
  );
}
