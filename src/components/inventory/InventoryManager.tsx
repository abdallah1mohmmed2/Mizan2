"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, Camera, ChevronDown, ChevronUp, Download, Edit3, Eye, EyeOff, History, Plus, Printer, RotateCcw, ScanBarcode, Sparkles, Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls } from "@/components/ui/ui";
import { buildStockOpeningEntry, itemTotalBalance, itemWarehouseBalance, lowStockItems } from "@/lib/inventory";
import { CURRENCIES, fmtDate, fmtMoney, localISODate } from "@/lib/format";
import {
  exportItemsCsv, formatStockInAltUnits, generateBarcode, getEffectiveAltUnits, getItemMovements,
  loadAllItemMeta, loadUnitCatalog, saveItemMeta,
  type AltUnit, type ItemExtendedMeta,
} from "@/lib/items-pos-store";
import { consumePendingPreAction } from "@/lib/quick-forms-store";
import type { Item } from "@/lib/demo-data";
import { BarcodeLabelsModal, BarcodeScannerModal } from "./BarcodeTools";
import { QuickUnitModal } from "./QuickUnitModal";

type Mode = "items" | "inventory";
type ItemFilter = "all" | "low" | "out" | "loss" | "inactive";

function readImageAsDataUrl(file: File, onLoad: (url: string) => void) {
  const reader = new FileReader();
  reader.onload = () => { if (typeof reader.result === "string") onLoad(reader.result); };
  reader.readAsDataURL(file);
}

export function InventoryManager({ mode }: { mode: Mode }) {
  const {
    activeCompanyId, items, warehouses, entries, company,
    addItem, updateItem, addWarehouse, submitEntry, openModal, toast, storageReady, storageError,
  } = useApp();

  const [itemMeta, setItemMeta] = useState<Record<string, ItemExtendedMeta>>(() => loadAllItemMeta(activeCompanyId));
  const [unitCatalog, setUnitCatalog] = useState<string[]>(() => loadUnitCatalog(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => {
      setItemMeta(loadAllItemMeta(activeCompanyId));
      setUnitCatalog(loadUnitCatalog(activeCompanyId));
    }, 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const activeWh = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);

  // Add item state
  const [code, setCode] = useState("");
  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("قطعة");
  const [cost, setCost] = useState("0");
  const [price, setPrice] = useState("0");
  const [wholesalePrice, setWholesalePrice] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [shelfLocation, setShelfLocation] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [opening, setOpening] = useState("0");
  const [openingWhId, setOpeningWhId] = useState(activeWh[0]?.id ?? "");
  const [reorder, setReorder] = useState("0");
  const [altUnits, setAltUnits] = useState<AltUnit[]>([]);
  const imgRef = useRef<HTMLInputElement>(null);

  // Inventory tab state
  const [warehouseName, setWarehouseName] = useState("");
  const [warehouseLocation, setWarehouseLocation] = useState("");
  const [stockItemCode, setStockItemCode] = useState("");
  const [stockUnit, setStockUnit] = useState("");
  const [stockQty, setStockQty] = useState("1");
  const [stockAction, setStockAction] = useState<"stockIn" | "stockOut">("stockIn");
  const [stockWarehouseId, setStockWarehouseId] = useState(activeWh[0]?.id ?? "");
  const [transferFrom, setTransferFrom] = useState(activeWh[0]?.id ?? "");
  const [transferTo, setTransferTo] = useState(activeWh[1]?.id ?? activeWh[0]?.id ?? "");
  const [transferQty, setTransferQty] = useState("1");

  // Consume pre-action stock voucher if navigated from Quick Forms
  useEffect(() => {
    const pre = consumePendingPreAction<{ kind?: "stockIn" | "stockOut" | "transfer"; warehouseId?: string; toWarehouseId?: string }>("stock-voucher");
    if (!pre) return;
    window.setTimeout(() => {
      if (pre.kind === "stockIn" || pre.kind === "stockOut") setStockAction(pre.kind);
      if (pre.warehouseId) { setStockWarehouseId(pre.warehouseId); setTransferFrom(pre.warehouseId); }
      if (pre.toWarehouseId) setTransferTo(pre.toWarehouseId);
    }, 0);
  }, []);

  // Filters & Modals
  const [search, setSearch] = useState("");
  const [itemFilter, setItemFilter] = useState<ItemFilter>("all");
  const [catFilter, setCatFilter] = useState("");
  const [showScanner, setShowScanner] = useState<"add" | "edit" | "search" | null>(null);
  const [showLabels, setShowLabels] = useState(false);
  const [movementItem, setMovementItem] = useState<Item | null>(null);
  const [movementWh, setMovementWh] = useState("");
  const [editing, setEditing] = useState<{ item: Item; meta: ItemExtendedMeta } | null>(null);
  const [unitModal, setUnitModal] = useState<{ target: "add" | "edit"; initialUnit?: AltUnit; editingIndex?: number } | null>(null);

  // Show/Hide toggles for the Quick Add-Item Form (non-essential sections hidden by default)
  const [showAddForm, setShowAddForm] = useState(mode === "items");
  const [secIdentity, setSecIdentity] = useState(false); // الرمز + القسم + الصورة
  const [secPrices, setSecPrices] = useState(false);     // سعر الجملة + الحد الأدنى
  const [secOpening, setSecOpening] = useState(false);   // الرصيد الافتتاحي + المستودع + حد الطلب
  const [secShelf, setSecShelf] = useState(false);       // الرف + الدفعة + الصلاحية
  const [secUnits, setSecUnits] = useState(false);       // وحدات إضافية
  const allOptionalOpen = secIdentity && secPrices && secOpening && secShelf && secUnits;
  const toggleAllOptional = () => {
    const next = !allOptionalOpen;
    setSecIdentity(next); setSecPrices(next); setSecOpening(next); setSecShelf(next); setSecUnits(next);
  };

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => itemMeta[i.code]?.category).filter(Boolean))) as string[],
    [items, itemMeta],
  );

  const balancesMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const it of items) map[it.code] = itemTotalBalance(entries, items, warehouses, it.code);
    return map;
  }, [entries, items, warehouses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const bal = balancesMap[item.code] ?? 0;
      const meta = itemMeta[item.code];
      if (itemFilter === "inactive") { if (item.active !== false) return false; }
      else { if (item.active === false) return false; }
      if (itemFilter === "low" && !(bal > 0 && bal <= item.reorder)) return false;
      if (itemFilter === "out" && bal > 0) return false;
      if (itemFilter === "loss" && !(item.price < item.cost)) return false;
      if (catFilter && (meta?.category ?? "") !== catFilter) return false;
      if (!q) return true;
      const unitBarcodes = getEffectiveAltUnits(item, meta).map((u) => u.barcode ?? "");
      return [item.code, item.name, item.barcode, meta?.category ?? "", meta?.shelfLocation ?? "", ...unitBarcodes].some((v) => v.toLowerCase().includes(q));
    });
  }, [items, search, itemFilter, catFilter, balancesMap, itemMeta]);

  const lowStock = lowStockItems(entries, items, warehouses);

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
    const cleanCode = code.trim().toUpperCase() || `IT-${String(items.length + 1).padStart(4, "0")}`;
    const openingEntry = openingQuantity > 0 && targetWh
      ? buildStockOpeningEntry({ code: cleanCode, name, unit, quantity: openingQuantity, unitCost, warehouseId: targetWh.id, date: localISODate(), currency: company.baseCurrency })
      : undefined;
    const cleanAltUnits = altUnits.filter((u) => u.name.trim() && u.factor > 0);
    const result = addItem({
      code: cleanCode, barcode, name, unit, cost: unitCost, price: Number(price),
      stock: 0, reorder: Number(reorder),
      ...(cleanAltUnits.length ? { altUnits: cleanAltUnits } : {}),
    }, openingEntry);
    if (!result.ok) { toast("error", "تعذر حفظ الصنف", result.error); return; }

    const nextMeta = saveItemMeta(activeCompanyId, cleanCode, {
      category: category.trim() || undefined,
      wholesalePrice: wholesalePrice ? Number(wholesalePrice) : undefined,
      minPrice: minPrice ? Number(minPrice) : undefined,
      shelfLocation: shelfLocation.trim() || undefined,
      batchNo: batchNo.trim() || undefined,
      expiryDate: expiryDate || undefined,
      imageDataUrl: imageDataUrl || undefined,
      altUnits: cleanAltUnits,
    });
    setItemMeta(nextMeta);
    toast("success", "تمت إضافة الصنف", openingQuantity > 0 ? `${name} — رُحّل رصيده الافتتاحي في ${targetWh?.name}` : name);
    setCode(""); setBarcode(""); setName(""); setCost("0"); setPrice("0"); setWholesalePrice(""); setMinPrice("");
    setShelfLocation(""); setBatchNo(""); setExpiryDate(""); setImageDataUrl(""); setOpening("0"); setReorder("0"); setAltUnits([]);
  };

  const saveEdit = () => {
    if (!editing) return;
    const cleanAltUnits = (editing.meta.altUnits ?? []).filter((u) => u.name.trim() && u.factor > 0);
    const res = updateItem(editing.item.code, {
      code: editing.item.code,
      barcode: editing.item.barcode,
      name: editing.item.name,
      unit: editing.item.unit,
      cost: Number(editing.item.cost) || 0,
      price: Number(editing.item.price) || 0,
      stock: editing.item.stock,
      reorder: Number(editing.item.reorder) || 0,
      active: editing.item.active,
      altUnits: cleanAltUnits,
    });
    if (!res.ok) { toast("error", "تعذر تعديل الصنف", res.error); return; }
    const nextMeta = saveItemMeta(activeCompanyId, editing.item.code, {
      ...editing.meta,
      altUnits: cleanAltUnits,
    });
    setItemMeta(nextMeta);
    toast("success", "تم تحديث بيانات الصنف", editing.item.name);
    setEditing(null);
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

  const selectedStockItem = items.find((candidate) => candidate.code === stockItemCode);
  const selectedStockAltUnits = getEffectiveAltUnits(selectedStockItem, selectedStockItem ? itemMeta[selectedStockItem.code] : undefined);
  const selectedStockAlt = selectedStockAltUnits.find((u) => u.name === stockUnit);
  const stockUnitFactor = selectedStockAlt ? selectedStockAlt.factor : 1;

  const saveStockAdjustment = () => {
    const item = selectedStockItem;
    const displayQuantity = Number(stockQty);
    const quantity = Math.round(displayQuantity * stockUnitFactor * 1000) / 1000;
    if (!item || !Number.isFinite(displayQuantity) || displayQuantity <= 0 || item.cost <= 0 || !activeWh.some((w) => w.id === stockWarehouseId)) {
      toast("error", "بيانات التسوية غير مكتملة", "اختر الصنف والمستودع وأدخل كمية موجبة وتأكد من وجود تكلفة للوحدة."); return;
    }
    const available = itemWarehouseBalance(entries, items, warehouses, item.code, stockWarehouseId);
    if (stockAction === "stockOut" && quantity > available) {
      toast("error", "لا يمكن صرف الكمية", "كمية التسوية أكبر من الرصيد المتاح في المستودع."); return;
    }
    const value = Math.round(quantity * item.cost * 100) / 100;
    const lines = stockAction === "stockIn"
      ? [{ acc: "1131", dr: value, cr: 0 }, { acc: "4202", dr: 0, cr: value }]
      : [{ acc: "5210", dr: value, cr: 0 }, { acc: "1131", dr: 0, cr: value }];
    const result = submitEntry({
      date: localISODate(),
      desc: (stockAction === "stockIn" ? "زيادة مخزون" : "نقص مخزون") + " – " + item.name + (selectedStockAlt ? ` (${displayQuantity} ${selectedStockAlt.name})` : ""),
      type: "adjustment", cur: company.baseCurrency, rate: 1, lines, auto: true,
      document: {
        kind: stockAction, partyId: "", partyName: "تسوية مخزون", paidAmount: 0, dueAmount: 0,
        warehouseId: stockWarehouseId,
        lines: [{
          itemCode: item.code, itemName: item.name, unit: item.unit, quantity, unitPrice: item.cost, lineTotal: value, costTotal: value,
          ...(selectedStockAlt ? { displayUnit: selectedStockAlt.name, unitFactor: stockUnitFactor, displayQty: displayQuantity } : {}),
        }],
      },
    }, "post");
    if (!result.ok) { toast("error", "تعذر ترحيل التسوية", result.errors[0]); return; }
    toast("success", "تم ترحيل تسوية المخزون", result.entry?.no);
    setStockQty("1");
  };

  const saveTransfer = () => {
    const item = selectedStockItem;
    const displayQuantity = Number(transferQty);
    const quantity = Math.round(displayQuantity * stockUnitFactor * 1000) / 1000;
    const sourceWarehouse = activeWh.find((w) => w.id === transferFrom);
    const destinationWarehouse = activeWh.find((w) => w.id === transferTo);
    if (!item || !Number.isFinite(displayQuantity) || displayQuantity <= 0 || item.cost <= 0 || !sourceWarehouse || !destinationWarehouse || transferFrom === transferTo) {
      toast("error", "بيانات التحويل غير مكتملة", "اختر صنفاً بتكلفة ومستودعين نشطين ومختلفين وكمية موجبة."); return;
    }
    const available = itemWarehouseBalance(entries, items, warehouses, item.code, sourceWarehouse.id);
    if (quantity > available) { toast("error", "الرصيد غير كافٍ", "كمية التحويل أكبر من رصيد المستودع المصدر."); return; }
    const value = Math.round(quantity * item.cost * 100) / 100;
    const result = submitEntry({
      date: localISODate(),
      desc: "تحويل مخزون – " + item.name + (selectedStockAlt ? ` (${displayQuantity} ${selectedStockAlt.name})` : ""),
      type: "transfer", cur: company.baseCurrency, rate: 1,
      lines: [{ acc: "1131", dr: value, cr: 0, memo: "إلى مستودع آخر" }, { acc: "1131", dr: 0, cr: value, memo: "من المستودع المصدر" }],
      auto: true,
      document: {
        kind: "transfer", partyId: "", partyName: "تحويل داخلي", paidAmount: 0, dueAmount: 0,
        fromWarehouseId: transferFrom, toWarehouseId: transferTo,
        lines: [{
          itemCode: item.code, itemName: item.name, unit: item.unit, quantity, unitPrice: item.cost, lineTotal: value, costTotal: value,
          ...(selectedStockAlt ? { displayUnit: selectedStockAlt.name, unitFactor: stockUnitFactor, displayQty: displayQuantity } : {}),
        }],
      },
    }, "post");
    if (!result.ok) { toast("error", "تعذر ترحيل التحويل", result.errors[0]); return; }
    toast("success", "تم تحويل المخزون", result.entry?.no);
    setTransferQty("1");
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
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">{mode === "items" ? "الأصناف والباركود" : "المخزون والمستودعات"}</h1>
          <p className="mt-1 text-sm text-muted">بطاقات أصناف كاملة (تعديل، أرشفة، أقسام، وحدات متعددة، أسعار جملة، صلاحية، ملصقات باركود، وكارت حركة الصنف).</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Btn size="sm" onClick={() => setShowLabels(true)} disabled={filtered.length === 0}><Printer size={14} /> طباعة ملصقات باركود</Btn>
          <Btn size="sm" onClick={handleExportCsv} disabled={filtered.length === 0}><Download size={14} /> تصدير CSV</Btn>
        </div>
      </header>

      {mode === "inventory" && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">عدد الأصناف النشطة</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{items.filter((i) => i.active !== false).length}</div></div>
            <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">عدد المستودعات</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{activeWh.length}</div></div>
            <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">أصناف عند حد إعادة الطلب أو أقل</div><div className="mt-1 text-2xl font-extrabold text-navy-900">{lowStock.length}</div></div>
          </div>
          <section className="rounded-xl border border-line bg-white p-4">
            <h2 className="mb-3 font-bold text-navy-900">تسوية الجرد وزيادة / نقص المخزون</h2>
            <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${selectedStockAltUnits.length > 0 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
              <select value={stockItemCode} onChange={(e) => { setStockItemCode(e.target.value); setStockUnit(""); }} className={inputCls}><option value="">اختر الصنف</option>{items.filter((i) => i.active !== false).map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select>
              <select value={stockWarehouseId} onChange={(e) => setStockWarehouseId(e.target.value)} className={inputCls}><option value="">اختر المستودع</option>{activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
              <select value={stockAction} onChange={(e) => setStockAction(e.target.value as "stockIn" | "stockOut")} className={inputCls}><option value="stockIn">زيادة مخزون / جرد زائد</option><option value="stockOut">نقص مخزون / تالف</option></select>
              {selectedStockAltUnits.length > 0 && selectedStockItem && (
                <select value={stockUnit} onChange={(e) => setStockUnit(e.target.value)} className={inputCls} aria-label="وحدة القياس للتسوية">
                  <option value="">{selectedStockItem.unit} (أساسية)</option>
                  {selectedStockAltUnits.map((u) => <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>)}
                </select>
              )}
              <input type="number" min="0.001" step="any" value={stockQty} onChange={(e) => setStockQty(e.target.value)} className={inputCls} placeholder="الكمية" />
            </div>
            <Btn variant="primary" className="mt-3" onClick={saveStockAdjustment}>ترحيل التسوية بقيد محاسبي</Btn>
          </section>
          <section className="rounded-xl border border-line bg-white p-4">
            <h2 className="mb-3 font-bold text-navy-900">تحويل بين المستودعات</h2>
            <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${selectedStockAltUnits.length > 0 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
              <select value={stockItemCode} onChange={(e) => { setStockItemCode(e.target.value); setStockUnit(""); }} className={inputCls}><option value="">اختر الصنف</option>{items.filter((i) => i.active !== false).map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select>
              <select value={transferFrom} onChange={(e) => setTransferFrom(e.target.value)} className={inputCls}><option value="">من مستودع</option>{activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
              <select value={transferTo} onChange={(e) => setTransferTo(e.target.value)} className={inputCls}><option value="">إلى مستودع</option>{activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
              {selectedStockAltUnits.length > 0 && selectedStockItem && (
                <select value={stockUnit} onChange={(e) => setStockUnit(e.target.value)} className={inputCls} aria-label="وحدة القياس للتحويل">
                  <option value="">{selectedStockItem.unit} (أساسية)</option>
                  {selectedStockAltUnits.map((u) => <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>)}
                </select>
              )}
              <input type="number" min="0.001" step="any" value={transferQty} onChange={(e) => setTransferQty(e.target.value)} className={inputCls} placeholder="الكمية" />
            </div>
            <Btn variant="primary" className="mt-3" onClick={saveTransfer}>ترحيل التحويل</Btn>
          </section>
          <section className="rounded-xl border border-line bg-white p-4">
            <h2 className="mb-3 font-bold text-navy-900">إضافة مستودع</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <input value={warehouseName} onChange={(e) => setWarehouseName(e.target.value)} placeholder="اسم المستودع" className={inputCls} />
              <input value={warehouseLocation} onChange={(e) => setWarehouseLocation(e.target.value)} placeholder="الموقع (اختياري)" className={inputCls} />
              <Btn variant="primary" onClick={saveWarehouse}>إضافة المستودع</Btn>
            </div>
          </section>
        </>
      )}

      {/* نموذج إضافة صنف سريع ومنظّم بأزرار إظهار وإخفاء */}
      <section className="rounded-xl border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setShowAddForm((v) => !v)} className="flex items-center gap-2 text-start">
            <h2 className="font-bold text-navy-900">إضافة صنف جديد (فورم سريع)</h2>
            <span className="inline-flex h-6 items-center gap-1 rounded border border-line bg-navy-50 px-2 text-[11px] font-bold text-navy-800">
              {showAddForm ? <><ChevronUp size={13} /> إخفاء</> : <><ChevronDown size={13} /> إظهار</>}
            </span>
          </button>
          {showAddForm && (
            <button type="button" onClick={toggleAllOptional}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-navy-50">
              {allOptionalOpen ? <><EyeOff size={14} /> إخفاء الحقول الإضافية</> : <><Eye size={14} /> إظهار كل الحقول</>}
            </button>
          )}
        </div>

        {showAddForm && (
          <div className="mt-3 space-y-3">
            {/* الحقول الأساسية السريعة (دائمة الظهور) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1.3fr_.8fr_.9fr_.9fr]">
              <Field label="اسم الصنف *">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: سكر الأسرة 5 كجم" className={inputCls} />
              </Field>
              <Field label="الباركود (اختياري)">
                <div className="flex gap-1">
                  <input value={barcode} onChange={(e) => setBarcode(e.target.value)} dir="ltr" placeholder="تلقائي أو مسح" className={`${inputCls} num`} />
                  <button type="button" title="توليد باركود EAN-13" onClick={() => setBarcode(generateBarcode(items.map((i) => i.barcode)))}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-blue-mid hover:bg-blue-soft"><Sparkles size={15} /></button>
                  <button type="button" title="مسح بالكاميرا" onClick={() => setShowScanner("add")}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-navy-50"><ScanBarcode size={15} /></button>
                </div>
              </Field>
              <Field label="الوحدة الأساسية">
                <input value={unit} onChange={(e) => setUnit(e.target.value)} list="mizan-unit-catalog" placeholder="قطعة" className={inputCls} />
                <datalist id="mizan-unit-catalog">{unitCatalog.map((u) => <option key={u} value={u} />)}</datalist>
              </Field>
              <Field label={`التكلفة (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label={`سعر البيع (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
            </div>

            {/* أزرار إظهار وإخفاء الأقسام غير الضرورية */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5 text-xs">
              {([
                [secIdentity, () => setSecIdentity((v) => !v), "الرمز والقسم والصورة", Boolean(code || category || imageDataUrl)],
                [secPrices, () => setSecPrices((v) => !v), "أسعار إضافية (جملة/أدنى)", Boolean(wholesalePrice || minPrice)],
                [secOpening, () => setSecOpening((v) => !v), "رصيد افتتاحي وحد الطلب", Boolean(Number(opening) > 0 || Number(reorder) > 0)],
                [secShelf, () => setSecShelf((v) => !v), "الرف والدفعة والصلاحية", Boolean(shelfLocation || batchNo || expiryDate)],
                [secUnits, () => setSecUnits((v) => !v), `وحدات إضافية${altUnits.length ? ` (${altUnits.length})` : ""}`, altUnits.length > 0],
              ] as [boolean, () => void, string, boolean][]).map(([open, toggle, label, hasData]) => (
                <button key={label} type="button" onClick={toggle}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-bold transition ${
                    open
                      ? "border-navy-800 bg-navy-800 text-white"
                      : hasData
                        ? "border-blue-mid bg-blue-soft text-blue-mid"
                        : "border-line bg-slate-50 text-navy-800 hover:bg-navy-50"
                  }`}>
                  {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {label}
                </button>
              ))}
            </div>

            {/* الأقسام الاختيارية القابلة للإخفاء */}
            {secIdentity && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-slate-50/70 p-3 sm:grid-cols-3">
                <Field label="رمز الصنف (تلقائي إذا ترك فارغاً)"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="مثال: P013" className={inputCls} /></Field>
                <Field label="القسم / الفئة">
                  <input value={category} onChange={(e) => setCategory(e.target.value)} list="mizan-item-cats" placeholder="مثال: مواد غذائية" className={inputCls} />
                  <datalist id="mizan-item-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
                </Field>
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
                <Field label={`سعر الجملة (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label={`الحد الأدنى للبيع (${CURRENCIES[company.baseCurrency].symbol})`}><input type="number" min="0" step="any" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className={`${inputCls} num`} /></Field>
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
                <Field label="موقع الرف / التخزين"><input value={shelfLocation} onChange={(e) => setShelfLocation(e.target.value)} placeholder="مثال: رف A-3" className={inputCls} /></Field>
                <Field label="رقم الدفعة (Batch)"><input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} className={inputCls} /></Field>
                <Field label="تاريخ الصلاحية"><input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={inputCls} /></Field>
              </div>
            )}

            {secUnits && (
              <div className="rounded-lg border border-line bg-slate-50/70 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-navy-900">وحدات قياس إضافية (مثال: درزن = 12، كرتون = 24)</span>
                  <Btn size="sm" variant="primary" onClick={() => setUnitModal({ target: "add" })}><Plus size={13} /> إضافة وحدة</Btn>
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
                            onClick={() => setUnitModal({ target: "add", initialUnit: u, editingIndex: idx })}
                            className="grid h-7 w-7 place-items-center rounded border border-line text-navy-800 hover:bg-navy-50"><Edit3 size={13} /></button>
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
            <h2 className="font-bold text-navy-900">{mode === "items" ? "بطاقات الأصناف" : "أرصدة المخزون حسب المستودع"} ({filtered.length})</h2>
            <div className="flex w-full gap-1.5 sm:w-auto">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث بالاسم أو الرمز أو الباركود أو الرف…" className={`${inputCls} sm:w-72`} />
              <button type="button" title="مسح بالكاميرا للبحث" onClick={() => setShowScanner("search")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white hover:bg-navy-50"><ScanBarcode size={16} /></button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {([
              ["all", "الكل"],
              ["low", "قريب من النفاد"],
              ["out", "نفد الرصيد"],
              ["loss", "بيع بأقل من التكلفة"],
              ["inactive", "مؤرشف / غير نشط"],
            ] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setItemFilter(k)}
                className={`rounded-md border px-2.5 py-1 font-bold ${itemFilter === k ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800 hover:bg-navy-50"}`}>
                {label}
              </button>
            ))}
            {categories.length > 0 && (
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="h-7 rounded-md border border-line bg-white px-2 text-xs font-bold text-navy-800">
                <option value="">كل الأقسام</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-right text-sm">
            <thead className="bg-navy-50 text-xs text-navy-800">
              <tr>
                <th className="px-3 py-3">الصنف</th>
                <th className="px-3 py-3">الرمز / الباركود</th>
                <th className="px-3 py-3">القسم / الرف</th>
                <th className="px-3 py-3">التكلفة</th>
                <th className="px-3 py-3">البيع / الجملة</th>
                {mode === "items" ? <th className="px-3 py-3">الصلاحية</th> : activeWh.map((w) => <th key={w.id} className="px-3 py-3">{w.name}</th>)}
                <th className="px-3 py-3">الرصيد</th>
                <th className="no-print px-3 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const meta = itemMeta[item.code] ?? {};
                const total = balancesMap[item.code] ?? 0;
                const loss = item.price < item.cost;
                return (
                  <tr key={item.code} className="border-t border-line hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        {meta.imageDataUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={meta.imageDataUrl} alt={item.name} className="h-9 w-9 shrink-0 rounded border border-line object-cover" />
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
                      {meta.wholesalePrice ? <div className="text-[10.5px] text-muted">جملة: {fmtMoney(meta.wholesalePrice, company.baseCurrency)}</div> : null}
                    </td>
                    {mode === "items" ? (
                      <td className="px-3 py-2.5 text-xs">{meta.expiryDate ? fmtDate(meta.expiryDate) : "—"}</td>
                    ) : (
                      activeWh.map((w) => <td key={w.id} className="num px-3 py-2.5 text-xs">{itemWarehouseBalance(entries, items, warehouses, item.code, w.id)} {item.unit}</td>)
                    )}
                    <td className="num px-3 py-2.5">
                      <Badge tone={total <= 0 ? "red" : total <= item.reorder ? "amber" : "green"}>{total} {item.unit}</Badge>
                    </td>
                    <td className="no-print px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" title="كارت حركة الصنف" onClick={() => { setMovementItem(item); setMovementWh(""); }}
                          className="grid h-8 w-8 place-items-center rounded border border-line text-blue-mid hover:bg-blue-soft"><History size={14} /></button>
                        <button type="button" title="تعديل الصنف" onClick={() => setEditing({ item: { ...item }, meta: { ...meta, altUnits: [...getEffectiveAltUnits(item, meta)] } })}
                          className="grid h-8 w-8 place-items-center rounded border border-line text-navy-800 hover:bg-navy-50"><Edit3 size={14} /></button>
                        <button type="button" title={item.active === false ? "إعادة تفعيل" : "تعطيل / أرشفة"} onClick={() => toggleActive(item)}
                          className="grid h-8 w-8 place-items-center rounded border border-line text-muted hover:bg-bad-soft hover:text-bad">
                          {item.active === false ? <RotateCcw size={14} /> : <Archive size={14} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && <tr><td colSpan={8 + activeWh.length} className="p-8 text-center text-muted">لا توجد أصناف مطابقة للفلتر المحدد.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* نافذة تعديل الصنف */}
      {editing && (
        <Modal title={`تعديل الصنف: ${editing.item.code}`} size="md" onClose={() => setEditing(null)}
          footer={<div className="ms-auto flex gap-2"><Btn onClick={() => setEditing(null)}>إلغاء</Btn><Btn variant="primary" onClick={saveEdit}>حفظ التعديلات</Btn></div>}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم الصنف"><input value={editing.item.name} onChange={(e) => setEditing({ ...editing, item: { ...editing.item, name: e.target.value } })} className={inputCls} /></Field>
            <Field label="الباركود">
              <div className="flex gap-1">
                <input value={editing.item.barcode} dir="ltr" onChange={(e) => setEditing({ ...editing, item: { ...editing.item, barcode: e.target.value } })} className={`${inputCls} num`} />
                <button type="button" onClick={() => setEditing({ ...editing, item: { ...editing.item, barcode: generateBarcode(items.map((i) => i.barcode)) } })}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line hover:bg-blue-soft"><Sparkles size={14} /></button>
              </div>
            </Field>
            <Field label="القسم"><input value={editing.meta.category ?? ""} onChange={(e) => setEditing({ ...editing, meta: { ...editing.meta, category: e.target.value } })} className={inputCls} /></Field>
            <Field label="الوحدة الأساسية">
              <input value={editing.item.unit} list="mizan-unit-catalog" onChange={(e) => setEditing({ ...editing, item: { ...editing.item, unit: e.target.value } })} className={inputCls} />
            </Field>
            <Field label="سعر التكلفة"><input type="number" step="any" value={editing.item.cost} onChange={(e) => setEditing({ ...editing, item: { ...editing.item, cost: Number(e.target.value) || 0 } })} className={`${inputCls} num`} /></Field>
            <Field label="سعر البيع"><input type="number" step="any" value={editing.item.price} onChange={(e) => setEditing({ ...editing, item: { ...editing.item, price: Number(e.target.value) || 0 } })} className={`${inputCls} num`} /></Field>
            <Field label="سعر الجملة"><input type="number" step="any" value={editing.meta.wholesalePrice ?? ""} onChange={(e) => setEditing({ ...editing, meta: { ...editing.meta, wholesalePrice: e.target.value ? Number(e.target.value) : undefined } })} className={`${inputCls} num`} /></Field>
            <Field label="حد إعادة الطلب"><input type="number" value={editing.item.reorder} onChange={(e) => setEditing({ ...editing, item: { ...editing.item, reorder: Number(e.target.value) || 0 } })} className={`${inputCls} num`} /></Field>
            <Field label="موقع الرف"><input value={editing.meta.shelfLocation ?? ""} onChange={(e) => setEditing({ ...editing, meta: { ...editing.meta, shelfLocation: e.target.value } })} className={inputCls} /></Field>
            <Field label="تاريخ الصلاحية"><input type="date" value={editing.meta.expiryDate ?? ""} onChange={(e) => setEditing({ ...editing, meta: { ...editing.meta, expiryDate: e.target.value } })} className={inputCls} /></Field>
          </div>
          <div className="mt-4 rounded-lg border border-line bg-slate-50/70 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-navy-900">وحدات القياس الإضافية ({editing.meta.altUnits?.length ?? 0})</span>
              <Btn size="sm" variant="primary" onClick={() => setUnitModal({ target: "edit" })}><Plus size={13} /> إضافة وحدة</Btn>
            </div>
            {(editing.meta.altUnits ?? []).length > 0 ? (
              <div className="space-y-1.5">
                {(editing.meta.altUnits ?? []).map((u, idx) => (
                  <div key={`${u.name}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-navy-900">{u.name}</span>
                      <Badge tone="blue">× {u.factor} {editing.item.unit}</Badge>
                      <span className="num font-bold text-ok">{fmtMoney(u.price, company.baseCurrency)}</span>
                      {u.barcode && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-muted" dir="ltr">{u.barcode}</span>}
                      {u.isDefaultSale && <Badge tone="green">بيع</Badge>}
                      {u.isDefaultPurchase && <Badge tone="amber">شراء</Badge>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" title={`تعديل وحدة ${u.name}`} aria-label={`تعديل وحدة ${u.name}`}
                        onClick={() => setUnitModal({ target: "edit", initialUnit: u, editingIndex: idx })}
                        className="grid h-7 w-7 place-items-center rounded border border-line text-navy-800 hover:bg-navy-50"><Edit3 size={13} /></button>
                      <button type="button" title={`حذف وحدة ${u.name}`} aria-label={`حذف وحدة ${u.name}`}
                        onClick={() => setEditing({ ...editing, meta: { ...editing.meta, altUnits: (editing.meta.altUnits ?? []).filter((_, i) => i !== idx) } })}
                        className="grid h-7 w-7 place-items-center rounded border border-line text-bad hover:bg-bad-soft"><Trash2 size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted">اضغط «إضافة وحدة» لإضافة كرتون أو درزن عبر الفورم السريع.</p>
            )}
          </div>
        </Modal>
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
                  <tr key={`${m.entryNo}-${i}`} className="border-t border-line hover:bg-slate-50">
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
            else if (showScanner === "edit" && editing) setEditing({ ...editing, item: { ...editing.item, barcode: raw } });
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
        const isEdit = unitModal.target === "edit" && editing;
        const currentUnits = isEdit ? (editing.meta.altUnits ?? []) : altUnits;
        const curBaseUnit = isEdit ? editing.item.unit : unit;
        const curBasePrice = isEdit ? Number(editing.item.price) || 0 : Number(price) || 0;
        const curBaseCost = isEdit ? Number(editing.item.cost) || 0 : Number(cost) || 0;
        const otherBarcodes = items.flatMap((i) => [
          i.barcode,
          ...(isEdit && i.code === editing.item.code ? [] : getEffectiveAltUnits(i, itemMeta[i.code]).map((u) => u.barcode || "")),
        ]).filter(Boolean);
        if (!isEdit && barcode.trim()) otherBarcodes.push(barcode.trim());

        const applyUnitSave = (saved: AltUnit, idx?: number) => {
          const updateList = (list: AltUnit[]) => {
            const cleared = list.map((u, i) => ({
              ...u,
              ...(saved.isDefaultSale && i !== idx ? { isDefaultSale: undefined } : {}),
              ...(saved.isDefaultPurchase && i !== idx ? { isDefaultPurchase: undefined } : {}),
            }));
            return idx !== undefined ? cleared.map((u, i) => (i === idx ? saved : u)) : [...cleared, saved];
          };
          if (isEdit && editing) {
            setEditing({ ...editing, meta: { ...editing.meta, altUnits: updateList(editing.meta.altUnits ?? []) } });
          } else {
            setAltUnits((prev) => updateList(prev));
          }
          toast("success", idx !== undefined ? "تم تحديث الوحدة" : "تمت إضافة الوحدة", `1 ${saved.name} = ${saved.factor} ${curBaseUnit}`);
        };

        return (
          <QuickUnitModal
            companyId={activeCompanyId}
            baseUnit={curBaseUnit}
            basePrice={curBasePrice}
            baseCost={curBaseCost}
            currencySymbol={CURRENCIES[company.baseCurrency].symbol}
            unitCatalog={unitCatalog}
            onCatalogChange={setUnitCatalog}
            existingUnits={currentUnits}
            otherBarcodes={otherBarcodes}
            initialUnit={unitModal.initialUnit}
            editingIndex={unitModal.editingIndex}
            onSave={applyUnitSave}
            onClose={() => setUnitModal(null)}
          />
        );
      })()}
    </div>
  );
}
