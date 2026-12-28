"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp, Plus, Sparkles } from "lucide-react";
import { Btn, ErrorList, Field, Modal, inputCls } from "@/components/ui/ui";
import {
  UNIT_PRESETS,
  addUnitToCatalog,
  generateBarcode,
  validateAltUnit,
  type AltUnit,
} from "@/lib/items-pos-store";
import { round2 } from "@/lib/format";

export function QuickUnitModal({
  companyId,
  activityId,
  suggestedUnits,
  baseUnit,
  basePrice,
  baseCost,
  currencySymbol,
  unitCatalog,
  onCatalogChange,
  existingUnits,
  otherBarcodes,
  initialUnit,
  editingIndex,
  onSave,
  onClose,
}: {
  companyId: string;
  activityId?: string;
  suggestedUnits?: string[];
  baseUnit: string;
  basePrice: number;
  baseCost: number;
  currencySymbol: string;
  unitCatalog: string[];
  onCatalogChange?: (next: string[]) => void;
  existingUnits: AltUnit[];
  otherBarcodes: string[];
  initialUnit?: AltUnit;
  editingIndex?: number;
  onSave: (unit: AltUnit, editingIndex?: number) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialUnit?.name ?? "");
  const [factor, setFactor] = useState(initialUnit ? String(initialUnit.factor) : "12");
  const [price, setPrice] = useState(
    initialUnit ? String(initialUnit.price) : String(round2((basePrice || 0) * 12)),
  );
  const [barcode, setBarcode] = useState(initialUnit?.barcode ?? "");
  const [cost, setCost] = useState(initialUnit?.cost !== undefined ? String(initialUnit.cost) : "");
  const [wholesalePrice, setWholesalePrice] = useState(
    initialUnit?.wholesalePrice !== undefined ? String(initialUnit.wholesalePrice) : "",
  );
  const [minPrice, setMinPrice] = useState(
    initialUnit?.minPrice !== undefined ? String(initialUnit.minPrice) : "",
  );
  const [isDefaultSale, setIsDefaultSale] = useState(Boolean(initialUnit?.isDefaultSale));
  const [isDefaultPurchase, setIsDefaultPurchase] = useState(Boolean(initialUnit?.isDefaultPurchase));

  // Show/hide toggles for non-essential fields (hidden by default unless already populated)
  const [secBarcode, setSecBarcode] = useState(Boolean(initialUnit?.barcode));
  const [secPrices, setSecPrices] = useState(
    Boolean(initialUnit?.cost !== undefined || initialUnit?.wholesalePrice !== undefined || initialUnit?.minPrice !== undefined),
  );
  const [secDefaults, setSecDefaults] = useState(
    Boolean(initialUnit?.isDefaultSale || initialUnit?.isDefaultPurchase),
  );
  const [errors, setErrors] = useState<string[]>([]);

  const factorNum = Number(factor) || 0;
  const effectiveBaseUnit = baseUnit.trim() || "قطعة";

  const applyPreset = (presetName: string, presetFactor: number) => {
    setName(presetName);
    setFactor(String(presetFactor));
    if (basePrice > 0) setPrice(String(round2(basePrice * presetFactor)));
    if (baseCost > 0) setCost(String(round2(baseCost * presetFactor)));
    setErrors([]);
  };

  const handleSave = () => {
    const candidate: AltUnit = {
      name,
      factor: Number(factor),
      price: Number(price),
      barcode: barcode.trim() || undefined,
      cost: cost.trim() !== "" ? Number(cost) : undefined,
      wholesalePrice: wholesalePrice.trim() !== "" ? Number(wholesalePrice) : undefined,
      minPrice: minPrice.trim() !== "" ? Number(minPrice) : undefined,
      isDefaultSale,
      isDefaultPurchase,
    };
    const res = validateAltUnit(candidate, effectiveBaseUnit, existingUnits, otherBarcodes, editingIndex);
    if (!res.ok) {
      setErrors([res.error]);
      return;
    }
    const updatedCatalog = addUnitToCatalog(companyId, res.clean.name, activityId, suggestedUnits);
    onCatalogChange?.(updatedCatalog);
    onSave(res.clean, editingIndex);
    onClose();
  };

  const allBarcodes = [...otherBarcodes, ...existingUnits.map((u) => u.barcode || "")].filter(Boolean);

  return (
    <Modal
      title={editingIndex !== undefined ? "تعديل وحدة القياس" : "إضافة وحدة قياس (فورم سريع)"}
      subtitle={`التحويل بالنسبة للوحدة الأساسية: ${effectiveBaseUnit}`}
      size="md"
      onClose={onClose}
      footer={
        <div className="ms-auto flex gap-2">
          <Btn onClick={onClose}>إلغاء</Btn>
          <Btn variant="primary" onClick={handleSave}>
            <Plus size={15} /> {editingIndex !== undefined ? "حفظ التعديل" : "إضافة الوحدة"}
          </Btn>
        </div>
      }
    >
      <ErrorList errors={errors} />
      <div className="space-y-3">
        {/* اختصارات سريعة للوحدات الشائعة */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-bold text-muted">اختصار سريع:</span>
          {UNIT_PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => applyPreset(p.name, p.factor)}
              className="rounded-md border border-line bg-slate-50 px-2.5 py-1 font-bold text-navy-800 hover:border-blue-mid hover:bg-blue-soft hover:text-blue-mid"
            >
              {p.name} ({p.factor})
            </button>
          ))}
        </div>

        {/* الحقول الأساسية السريعة */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="اسم الوحدة *">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              list="mizan-unit-catalog-modal"
              autoFocus
              placeholder="مثال: كرتون"
              className={inputCls}
            />
            <datalist id="mizan-unit-catalog-modal">
              {unitCatalog
                .filter((u) => u.toLowerCase() !== effectiveBaseUnit.toLowerCase())
                .map((u) => <option key={u} value={u} />)}
            </datalist>
          </Field>
          <Field label="المعامل (كم وحدة أساسية؟) *">
            <input
              type="number"
              min="0.001"
              step="any"
              value={factor}
              onChange={(e) => setFactor(e.target.value)}
              className={`${inputCls} num`}
            />
          </Field>
          <Field label={`سعر البيع (${currencySymbol}) *`}>
            <div className="flex gap-1">
              <input
                type="number"
                min="0"
                step="any"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className={`${inputCls} num font-bold`}
              />
              {basePrice > 0 && factorNum > 0 && (
                <button
                  type="button"
                  title="حساب تلقائي: سعر الأساسية × المعامل"
                  aria-label="حساب تلقائي لسعر البيع"
                  onClick={() => setPrice(String(round2(basePrice * factorNum)))}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-blue-mid hover:bg-blue-soft"
                >
                  <Sparkles size={14} />
                </button>
              )}
            </div>
          </Field>
        </div>

        {/* معاينة التحويل اللحظية */}
        <div className="rounded-lg border border-blue-200 bg-blue-soft/60 px-3 py-2 text-xs font-bold text-navy-900">
          {name.trim() && factorNum > 0
            ? `1 ${name.trim()} = ${factorNum} ${effectiveBaseUnit}`
            : `أدخل اسم الوحدة ومعامل التحويل بالنسبة لـ ${effectiveBaseUnit}`}
          {factorNum > 0 && Number(price) > 0 && (
            <span className="ms-2 font-normal text-blue-mid">
              · تكافئ {round2(Number(price) / factorNum)} {currencySymbol} / {effectiveBaseUnit}
            </span>
          )}
        </div>

        {/* أزرار إظهار وإخفاء الحقول الإضافية */}
        <div className="flex flex-wrap gap-1.5 border-t border-line pt-2.5 text-xs">
          {([
            [secBarcode, () => setSecBarcode((v) => !v), "باركود خاص بالوحدة", Boolean(barcode.trim())],
            [secPrices, () => setSecPrices((v) => !v), "تكلفة وجملة وأدنى سعر", Boolean(cost || wholesalePrice || minPrice)],
            [secDefaults, () => setSecDefaults((v) => !v), "الوحدة الافتراضية", Boolean(isDefaultSale || isDefaultPurchase)],
          ] as [boolean, () => void, string, boolean][]).map(([open, toggle, label, hasData]) => (
            <button
              key={label}
              type="button"
              onClick={toggle}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-bold transition ${
                open
                  ? "border-navy-800 bg-navy-800 text-white"
                  : hasData
                    ? "border-blue-mid bg-blue-soft text-blue-mid"
                    : "border-line bg-slate-50 text-navy-800 hover:bg-navy-50"
              }`}
            >
              {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              {label}
            </button>
          ))}
        </div>

        {secBarcode && (
          <div className="rounded-lg border border-line bg-slate-50/70 p-3">
            <Field label="باركود الوحدة (عند مسحه بالكاشير تُضاف هذه الوحدة تلقائياً)">
              <div className="flex gap-1.5">
                <input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  dir="ltr"
                  placeholder="مثال: 2000000000123"
                  className={`${inputCls} num`}
                />
                <button
                  type="button"
                  title="توليد باركود EAN-13"
                  aria-label="توليد باركود للوحدة"
                  onClick={() => setBarcode(generateBarcode(allBarcodes))}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-blue-mid hover:bg-blue-soft"
                >
                  <Sparkles size={15} />
                </button>
              </div>
            </Field>
          </div>
        )}

        {secPrices && (
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-slate-50/70 p-3 sm:grid-cols-3">
            <Field label={`سعر الشراء / التكلفة (${currencySymbol})`}>
              <input type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="اختياري" className={`${inputCls} num`} />
            </Field>
            <Field label={`سعر الجملة (${currencySymbol})`}>
              <input type="number" min="0" step="any" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} placeholder="اختياري" className={`${inputCls} num`} />
            </Field>
            <Field label={`الحد الأدنى للبيع (${currencySymbol})`}>
              <input type="number" min="0" step="any" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="اختياري" className={`${inputCls} num`} />
            </Field>
          </div>
        )}

        {secDefaults && (
          <div className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-slate-50/70 p-3 text-xs font-bold sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-white px-3 py-2">
              <input
                type="checkbox"
                checked={isDefaultSale}
                onChange={(e) => setIsDefaultSale(e.target.checked)}
                className="accent-navy-900"
              />
              {isDefaultSale && <Check size={13} className="text-ok" />}
              <span>وحدة افتراضية للبيع</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-white px-3 py-2">
              <input
                type="checkbox"
                checked={isDefaultPurchase}
                onChange={(e) => setIsDefaultPurchase(e.target.checked)}
                className="accent-navy-900"
              />
              {isDefaultPurchase && <Check size={13} className="text-ok" />}
              <span>وحدة افتراضية للشراء</span>
            </label>
          </div>
        )}
      </div>
    </Modal>
  );
}
