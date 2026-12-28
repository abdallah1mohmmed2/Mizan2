"use client";

import { useState } from "react";
import { Edit3, Plus, ScanBarcode, Sparkles, Tags, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls } from "@/components/ui/ui";
import { CURRENCIES, fmtMoney } from "@/lib/format";
import {
  generateBarcode,
  getAllowedCategoryOptions,
  getEffectiveAltUnits,
  loadAllItemMeta,
  loadCategoryCatalog,
  loadUnitCatalog,
  saveItemMeta,
  type AltUnit,
  type ItemExtendedMeta,
} from "@/lib/items-pos-store";
import type { Item } from "@/lib/demo-data";
import { BarcodeScannerModal } from "./BarcodeTools";
import { CategoryManagerModal } from "./CategoryManagerModal";
import { QuickUnitModal } from "./QuickUnitModal";
import { filterItemsByActivity, resolveItemActivityId } from "@/lib/activity-isolation";
import { getSectionUiConfig } from "@/lib/section-ui-config";

export interface EditItemModalProps {
  item: Item;
  meta: ItemExtendedMeta;
  onClose: () => void;
  onSaved?: (item: Item, meta: ItemExtendedMeta, allMeta: Record<string, ItemExtendedMeta>) => void;
  onCategoriesChange?: (next: string[]) => void;
}

/** Shared full item edit modal reused by InventoryManager and PosManager (including long-press edit). */
export function EditItemModal({
  item: initialItem,
  meta: initialMeta,
  onClose,
  onSaved,
  onCategoriesChange,
}: EditItemModalProps) {
  const { activeCompanyId, items, company, updateItem, toast, businessProfile } = useApp();
  const sectionCfg = getSectionUiConfig(businessProfile);

  const [item, setItem] = useState<Item>(() => ({ ...initialItem }));
  const [meta, setMeta] = useState<ItemExtendedMeta>(() => ({
    ...initialMeta,
    altUnits: [...getEffectiveAltUnits(initialItem, initialMeta)],
  }));
  const ownerActivityId = resolveItemActivityId(initialItem, initialMeta) || sectionCfg.activityId;
  const [unitCatalog, setUnitCatalog] = useState<string[]>(() =>
    loadUnitCatalog(activeCompanyId, ownerActivityId, sectionCfg.items.suggestedUnits),
  );
  const [categoryCatalog, setCategoryCatalog] = useState<string[]>(() =>
    loadCategoryCatalog(activeCompanyId, ownerActivityId, sectionCfg.items.suggestedCategories),
  );
  const [showScanner, setShowScanner] = useState(false);
  const [showCatManager, setShowCatManager] = useState(false);
  const [unitModal, setUnitModal] = useState<{ initialUnit?: AltUnit; editingIndex?: number } | null>(null);

  const handleSave = () => {
    const cleanAltUnits = (meta.altUnits ?? []).filter((u) => u.name.trim() && u.factor > 0);
    const updatedItem: Item = {
      ...item,
      activityId: ownerActivityId,
      code: item.code,
      barcode: item.barcode,
      name: item.name,
      unit: item.unit,
      cost: Number(item.cost) || 0,
      price: Number(item.price) || 0,
      stock: item.stock,
      reorder: Number(item.reorder) || 0,
      active: item.active,
      altUnits: cleanAltUnits,
    };
    const res = updateItem(item.code, updatedItem);
    if (!res.ok) {
      toast("error", "تعذر تعديل الصنف", res.error);
      return;
    }
    const updatedMeta: ItemExtendedMeta = {
      ...meta,
      activityId: ownerActivityId,
      altUnits: cleanAltUnits,
    };
    const allMeta = saveItemMeta(activeCompanyId, item.code, updatedMeta);
    toast("success", "تم تحديث بيانات الصنف", item.name);
    onSaved?.(updatedItem, updatedMeta, allMeta);
    onClose();
  };

  const allMetaSnapshot = loadAllItemMeta(activeCompanyId);
  const curAltUnits = meta.altUnits ?? [];
  const otherBarcodes = items.flatMap((i) => [
    i.barcode,
    ...(i.code === item.code ? [] : getEffectiveAltUnits(i, allMetaSnapshot[i.code]).map((u) => u.barcode || "")),
  ]).filter(Boolean);

  return (
    <>
      <Modal
        title={`تعديل الصنف: ${item.code}`}
        subtitle="التعديلات تنعكس فوراً في الأصناف والكاشير"
        size="md"
        onClose={onClose}
        footer={
          <div className="ms-auto flex gap-2">
            <Btn onClick={onClose}>إلغاء</Btn>
            <Btn variant="primary" onClick={handleSave}>حفظ التعديلات</Btn>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={sectionCfg.items.nameLabel}>
            <input
              value={item.name}
              onChange={(e) => setItem({ ...item, name: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label={sectionCfg.items.barcodeLabel}>
            <div className="flex gap-1">
              <input
                value={item.barcode}
                dir="ltr"
                onChange={(e) => setItem({ ...item, barcode: e.target.value })}
                className={`${inputCls} num`}
              />
              <button
                type="button"
                title="توليد باركود تلقائي"
                aria-label="توليد باركود تلقائي"
                onClick={() => setItem({ ...item, barcode: generateBarcode(items.map((i) => i.barcode)) })}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line hover:bg-blue-soft"
              >
                <Sparkles size={14} />
              </button>
              <button
                type="button"
                title="مسح بالكاميرا"
                aria-label="مسح بالكاميرا"
                onClick={() => setShowScanner(true)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line hover:bg-surface-2"
              >
                <ScanBarcode size={14} />
              </button>
            </div>
          </Field>
          <Field label="الفئة">
            <div className="flex gap-1">
              <select
                value={meta.category ?? categoryCatalog[0] ?? "عام"}
                onChange={(e) => setMeta({ ...meta, category: e.target.value })}
                aria-label="فئة الصنف"
                className={inputCls}
              >
                {getAllowedCategoryOptions(categoryCatalog, meta.category).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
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
          <Field label={sectionCfg.items.unitLabel}>
            <input
              value={item.unit}
              list="mizan-edit-unit-catalog"
              onChange={(e) => setItem({ ...item, unit: e.target.value })}
              className={inputCls}
            />
            <datalist id="mizan-edit-unit-catalog">
              {Array.from(new Set([...sectionCfg.items.suggestedUnits, ...unitCatalog])).map((u) => <option key={u} value={u} />)}
            </datalist>
          </Field>
          <Field label={sectionCfg.items.costLabel}>
            <input
              type="number"
              step="any"
              value={item.cost}
              onChange={(e) => setItem({ ...item, cost: Number(e.target.value) || 0 })}
              className={`${inputCls} num`}
            />
          </Field>
          <Field label={sectionCfg.items.priceLabel}>
            <input
              type="number"
              step="any"
              value={item.price}
              onChange={(e) => setItem({ ...item, price: Number(e.target.value) || 0 })}
              className={`${inputCls} num`}
            />
          </Field>
          <Field label={sectionCfg.items.wholesaleLabel}>
            <input
              type="number"
              step="any"
              value={meta.wholesalePrice ?? ""}
              onChange={(e) => setMeta({ ...meta, wholesalePrice: e.target.value ? Number(e.target.value) : undefined })}
              className={`${inputCls} num`}
            />
          </Field>
          <Field label="حد إعادة الطلب">
            <input
              type="number"
              value={item.reorder}
              onChange={(e) => setItem({ ...item, reorder: Number(e.target.value) || 0 })}
              className={`${inputCls} num`}
            />
          </Field>
          <Field label={sectionCfg.items.shelfLabel}>
            <input
              value={meta.shelfLocation ?? ""}
              placeholder={sectionCfg.items.shelfPlaceholder}
              onChange={(e) => setMeta({ ...meta, shelfLocation: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label={sectionCfg.items.expiryLabel}>
            <input
              type="date"
              value={meta.expiryDate ?? ""}
              onChange={(e) => setMeta({ ...meta, expiryDate: e.target.value })}
              className={inputCls}
            />
          </Field>
        </div>

        {sectionCfg.items.customFields.length > 0 && (
          <div className="mt-4 rounded-lg border border-blue-mid/25 bg-blue-soft/30 p-3">
            <div className="mb-2 text-xs font-extrabold text-navy-900">
              مواصفات القسم النشط ({sectionCfg.activityName})
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {sectionCfg.items.customFields.map((cf) => (
                <Field key={cf.key} label={cf.label}>
                  {cf.type === "select" && cf.options ? (
                    <select
                      value={meta.specs?.[cf.key] ?? ""}
                      onChange={(e) =>
                        setMeta((prev) => ({
                          ...prev,
                          specs: { ...(prev.specs ?? {}), [cf.key]: e.target.value },
                        }))
                      }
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
                      value={meta.specs?.[cf.key] ?? ""}
                      onChange={(e) =>
                        setMeta((prev) => ({
                          ...prev,
                          specs: { ...(prev.specs ?? {}), [cf.key]: e.target.value },
                        }))
                      }
                      placeholder={cf.placeholder}
                      className={`${inputCls}${cf.dir === "ltr" || cf.type === "number" ? " num" : ""}`}
                    />
                  )}
                </Field>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 rounded-lg border border-line bg-slate-50/70 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-navy-900">وحدات القياس الإضافية ({curAltUnits.length})</span>
            <Btn size="sm" variant="primary" onClick={() => setUnitModal({})}>
              <Plus size={13} /> إضافة وحدة
            </Btn>
          </div>
          {curAltUnits.length > 0 ? (
            <div className="space-y-1.5">
              {curAltUnits.map((u, idx) => (
                <div
                  key={`${u.name}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-navy-900">{u.name}</span>
                    <Badge tone="blue">× {u.factor} {item.unit}</Badge>
                    <span className="num font-bold text-ok">{fmtMoney(u.price, company.baseCurrency)}</span>
                    {u.barcode && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-muted" dir="ltr">
                        {u.barcode}
                      </span>
                    )}
                    {u.isDefaultSale && <Badge tone="green">بيع</Badge>}
                    {u.isDefaultPurchase && <Badge tone="amber">شراء</Badge>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={`تعديل وحدة ${u.name}`}
                      aria-label={`تعديل وحدة ${u.name}`}
                      onClick={() => setUnitModal({ initialUnit: u, editingIndex: idx })}
                      className="grid h-7 w-7 place-items-center rounded border border-line text-navy-800 hover:bg-surface-2"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      title={`حذف وحدة ${u.name}`}
                      aria-label={`حذف وحدة ${u.name}`}
                      onClick={() => setMeta({ ...meta, altUnits: curAltUnits.filter((_, i) => i !== idx) })}
                      className="grid h-7 w-7 place-items-center rounded border border-line text-bad hover:bg-bad-soft"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted">اضغط «إضافة وحدة» لإضافة كرتون أو درزن عبر الفورم السريع.</p>
          )}
        </div>
      </Modal>

      {showScanner && (
        <BarcodeScannerModal
          onClose={() => setShowScanner(false)}
          onDetected={(raw) => {
            setItem((prev) => ({ ...prev, barcode: raw }));
            setShowScanner(false);
            toast("success", "تم التقاط الباركود", raw);
          }}
        />
      )}

      {unitModal && (
        <QuickUnitModal
          companyId={activeCompanyId}
          activityId={ownerActivityId}
          suggestedUnits={sectionCfg.items.suggestedUnits}
          baseUnit={item.unit}
          basePrice={Number(item.price) || 0}
          baseCost={Number(item.cost) || 0}
          currencySymbol={CURRENCIES[company.baseCurrency].symbol}
          unitCatalog={unitCatalog}
          onCatalogChange={setUnitCatalog}
          existingUnits={curAltUnits}
          otherBarcodes={otherBarcodes}
          initialUnit={unitModal.initialUnit}
          editingIndex={unitModal.editingIndex}
          onSave={(saved, idx) => {
            const cleared = curAltUnits.map((u, i) => ({
              ...u,
              ...(saved.isDefaultSale && i !== idx ? { isDefaultSale: undefined } : {}),
              ...(saved.isDefaultPurchase && i !== idx ? { isDefaultPurchase: undefined } : {}),
            }));
            const nextUnits = idx !== undefined ? cleared.map((u, i) => (i === idx ? saved : u)) : [...cleared, saved];
            setMeta((prev) => ({ ...prev, altUnits: nextUnits }));
            toast("success", idx !== undefined ? "تم تحديث الوحدة" : "تمت إضافة الوحدة", `1 ${saved.name} = ${saved.factor} ${item.unit}`);
          }}
          onClose={() => setUnitModal(null)}
        />
      )}

      {showCatManager && (
        <CategoryManagerModal
          companyId={activeCompanyId}
          activityId={ownerActivityId}
          fallbackCategories={sectionCfg.items.suggestedCategories}
          categories={categoryCatalog}
          items={filterItemsByActivity(items, allMetaSnapshot, ownerActivityId)}
          itemMeta={allMetaSnapshot}
          onChange={(next) => {
            setCategoryCatalog(next);
            onCategoriesChange?.(next);
          }}
          onClose={() => setShowCatManager(false)}
        />
      )}
    </>
  );
}
