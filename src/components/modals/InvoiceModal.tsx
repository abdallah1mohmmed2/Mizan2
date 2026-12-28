"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Plus, ScanBarcode, Trash2 } from "lucide-react";
import { useApp } from "../AppProvider";
import { BarcodeScannerModal } from "../inventory/BarcodeTools";
import { Badge, Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import type { SourceDocumentLine } from "@/lib/demo-data";
import { itemWarehouseBalance } from "@/lib/inventory";
import { partyBalances } from "@/lib/accounting";
import { loadPrintSettings } from "@/lib/app-prefs";
import {
  CUR_CODES,
  CURRENCIES,
  fmtMoney,
  localISODate,
  round2,
  type CurCode,
} from "@/lib/format";
import {
  buildInvoiceJournalLines,
  computeInvoiceTotals,
  type InvoiceMode,
} from "@/lib/invoice-utils";
import type { InvoicePreset } from "@/lib/quick-forms-store";
import {
  findItemByBarcodeOrUnit,
  getEffectiveAltUnits,
  loadAllItemMeta,
} from "@/lib/items-pos-store";
import { tafqeet } from "@/lib/tafqeet";
import {
  getEffectiveInvoiceMode,
  shouldShowInvoiceBarcode,
  shouldShowInvoiceModeToggle,
} from "@/lib/ui-visibility";

interface L {
  item: string;
  freeName: string;
  unit: string;
  unitFactor: number;
  qty: string;
  price: string;
  discount: string;
}

const blankLine = (): L => ({
  item: "",
  freeName: "",
  unit: "",
  unitFactor: 1,
  qty: "1",
  price: "",
  discount: "",
});

export function InvoiceModal({
  kind,
  preset,
}: {
  kind: "sale" | "purchase";
  preset?: InvoicePreset;
}) {
  const {
    activeCompanyId,
    entries,
    submitEntry,
    closeModal,
    openModal,
    toast,
    money,
    items,
    warehouses,
    parties,
    accounts,
    rates,
    company,
    businessProfile,
  } = useApp();

  const sale = kind === "sale";
  const itemMeta = useMemo(() => loadAllItemMeta(activeCompanyId), [activeCompanyId]);
  const printSettings = useMemo(() => loadPrintSettings(), []);

  const [rawMode, setMode] = useState<InvoiceMode>(preset?.invoiceMode ?? "items");
  const showModeToggle = shouldShowInvoiceModeToggle(businessProfile);
  const showBarcodeBtn = shouldShowInvoiceBarcode(businessProfile);
  const mode: InvoiceMode = getEffectiveInvoiceMode(rawMode, businessProfile);
  const [date, setDate] = useState(preset?.date || localISODate());
  const [dueDate, setDueDate] = useState("");
  const [cur, setCur] = useState<CurCode>(preset?.cur ?? company.baseCurrency);
  const [rate, setRate] = useState(() => {
    const c = preset?.cur ?? company.baseCurrency;
    if (c === company.baseCurrency) return "1";
    return String(preset?.rate && preset.rate > 0 ? preset.rate : rates[c] || 1);
  });
  const [party, setParty] = useState(preset?.partyId ?? "");
  const [payMode, setPayMode] = useState<"cash" | "credit" | "partial">(
    preset?.payMode ?? "credit",
  );
  const [paidInput, setPaidInput] = useState("0");
  const [cash, setCash] = useState(
    () =>
      accounts.find(
        (account) =>
          account.leaf &&
          (account.role === "cash" || account.role === "bank") &&
          (account.cur ?? company.baseCurrency) === (preset?.cur ?? company.baseCurrency),
      )?.code ?? "",
  );
  const [warehouseId, setWarehouseId] = useState(
    preset?.warehouseId || warehouses.find((w) => w.active)?.id || "",
  );
  const [note, setNote] = useState(preset?.note ?? "");
  const [invDiscVal, setInvDiscVal] = useState("");
  const [invDiscType, setInvDiscType] = useState<"amount" | "percent">("amount");
  const [taxRate, setTaxRate] = useState("0");
  const [extraCharges, setExtraCharges] = useState("");
  const [lines, setLines] = useState<L[]>([blankLine()]);
  const [override, setOverride] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const availableParties = parties.filter(
    (p) => p.kind === (sale ? "customer" : "supplier") && p.active !== false,
  );
  const availableItems = items.filter((item) => item.active !== false);
  const availableWarehouses = warehouses.filter((warehouse) => warehouse.active);
  const cashAccounts = accounts.filter(
    (account) =>
      account.leaf &&
      (account.role === "cash" || account.role === "bank") &&
      (account.cur ?? company.baseCurrency) === cur,
  );
  const rateNum = Number(rate) > 0 ? Number(rate) : 1;

  const bal = useMemo(
    () => partyBalances(entries, sale ? "customer" : "supplier"),
    [entries, sale],
  );

  const calc = useMemo(() => {
    const rawInputs = lines.map((l) => {
      const it = availableItems.find((x) => x.code === l.item);
      return {
        itemCode: l.item,
        itemName: mode === "free" ? l.freeName : it?.name ?? "",
        unit: mode === "free" ? l.unit || "خدمة" : l.unit || it?.unit || "حبة",
        quantity: Number(l.qty) || 0,
        unitFactor: mode === "free" ? 1 : l.unitFactor || 1,
        unitPrice: Number(l.price) || 0,
        discount: Number(l.discount) || 0,
        isFree: mode === "free",
        unitCostBase: it?.cost,
      };
    });

    const preview = computeInvoiceTotals({
      kind,
      lines: rawInputs,
      invoiceDiscountValue: Number(invDiscVal) || 0,
      invoiceDiscountType: invDiscType,
      taxRate: Number(taxRate) || 0,
      extraCharges: Number(extraCharges) || 0,
      paidAmount: 0,
      rate: rateNum,
    });

    const resolvedPaid =
      payMode === "cash"
        ? preview.grandTotal
        : payMode === "partial"
          ? Math.max(0, Number(paidInput) || 0)
          : 0;

    return computeInvoiceTotals({
      kind,
      lines: rawInputs,
      invoiceDiscountValue: Number(invDiscVal) || 0,
      invoiceDiscountType: invDiscType,
      taxRate: Number(taxRate) || 0,
      extraCharges: Number(extraCharges) || 0,
      paidAmount: resolvedPaid,
      rate: rateNum,
    });
  }, [
    lines,
    availableItems,
    mode,
    kind,
    invDiscVal,
    invDiscType,
    taxRate,
    extraCharges,
    payMode,
    paidInput,
    rateNum,
  ]);

  const p = availableParties.find((x) => x.id === party);
  const newBalBase = (bal.get(party) ?? 0) + calc.dueAmount * rateNum;
  const overLimit = sale && calc.dueAmount > 0 && !!p?.limit && newBalBase > p.limit;
  const hasBelowCost = sale && mode === "items" && calc.belowCostLines.length > 0;

  const upd = (i: number, v: Partial<L>) =>
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...v } : l)));

  const changeCurrency = (next: CurCode) => {
    setCur(next);
    setRate(String(next === company.baseCurrency ? 1 : rates[next] || 1));
    setCash("");
  };

  const pickItem = (i: number, code: string) => {
    const it = availableItems.find((x) => x.code === code);
    if (!it) {
      upd(i, { item: "", unit: "", unitFactor: 1, price: "" });
      return;
    }
    const alts = getEffectiveAltUnits(it, itemMeta[it.code]);
    const def = alts.find((u) => (sale ? u.isDefaultSale : u.isDefaultPurchase));
    const unit = def ? def.name : it.unit;
    const unitFactor = def ? def.factor : 1;
    const basePrice = def
      ? sale
        ? def.price
        : def.cost ?? round2(it.cost * def.factor)
      : sale
        ? it.price
        : it.cost;
    upd(i, { item: code, unit, unitFactor, price: String(round2(basePrice / rateNum)) });
  };

  const pickUnit = (i: number, unitName: string) => {
    const line = lines[i];
    const it = availableItems.find((x) => x.code === line.item);
    if (!it) return;
    if (unitName === it.unit) {
      upd(i, {
        unit: it.unit,
        unitFactor: 1,
        price: String(round2((sale ? it.price : it.cost) / rateNum)),
      });
      return;
    }
    const alt = getEffectiveAltUnits(it, itemMeta[it.code]).find((u) => u.name === unitName);
    if (alt) {
      const pVal = sale ? alt.price : alt.cost ?? round2(it.cost * alt.factor);
      upd(i, { unit: alt.name, unitFactor: alt.factor, price: String(round2(pVal / rateNum)) });
    }
  };

  const handleBarcode = (code: string) => {
    setScannerOpen(false);
    const match = findItemByBarcodeOrUnit(availableItems, itemMeta, code);
    if (!match) {
      toast("warn", "لم يُعثر على الصنف", `الباركود: ${code}`);
      return;
    }
    const unitName = match.altUnit ? match.altUnit.name : match.item.unit;
    const unitFactor = match.altUnit ? match.altUnit.factor : 1;
    const basePrice = match.altUnit
      ? sale
        ? match.altUnit.price
        : match.altUnit.cost ?? round2(match.item.cost * match.altUnit.factor)
      : sale
        ? match.item.price
        : match.item.cost;
    setLines((ls) => {
      const emptyIdx = ls.findIndex((l) => !l.item && !l.freeName);
      const nextRow: L = {
        item: match.item.code,
        freeName: "",
        unit: unitName,
        unitFactor,
        qty: "1",
        price: String(round2(basePrice / rateNum)),
        discount: "",
      };
      if (emptyIdx >= 0) return ls.map((l, idx) => (idx === emptyIdx ? nextRow : l));
      return [...ls, nextRow];
    });
    toast("success", `تمت إضافة ${match.item.name}`, `الوحدة: ${unitName}`);
  };

  const submit = (saveMode: "post" | "draft") => {
    const errs: string[] = [];
    const activeLines = lines
      .map((l, idx) => ({ l, idx }))
      .filter(({ l }) => (mode === "free" ? Boolean(l.freeName.trim()) : Boolean(l.item)));
    if (!activeLines.length) {
      errs.push(mode === "free" ? "أضف بنداً واحداً على الأقل." : "أضف صنفاً واحداً على الأقل.");
    }
    if (mode === "items") {
      const reqByItem = new Map<string, number>();
      activeLines.forEach(({ l, idx }) => {
        const it = availableItems.find((x) => x.code === l.item);
        if (!it) {
          errs.push(`السطر ${idx + 1}: الصنف غير موجود أو غير نشط.`);
          return;
        }
        const qty = Number(l.qty);
        const price = Number(l.price);
        if (!(qty > 0)) errs.push(`السطر ${idx + 1}: الكمية يجب أن تكون أكبر من صفر.`);
        if (!(price > 0)) errs.push(`السطر ${idx + 1}: السعر يجب أن يكون أكبر من صفر.`);
        const factor = l.unitFactor > 0 ? l.unitFactor : 1;
        if (qty > 0) reqByItem.set(it.code, (reqByItem.get(it.code) ?? 0) + round2(qty * factor));
      });
      if (sale && saveMode === "post") {
        for (const [code, qty] of reqByItem) {
          const it = availableItems.find((x) => x.code === code);
          if (it && qty > itemWarehouseBalance(entries, items, warehouses, code, warehouseId) + 0.0001) {
            errs.push(`الكمية المطلوبة من «${it.name}» تتجاوز المتاح في المستودع.`);
          }
        }
      }
      if (!availableWarehouses.some((w) => w.id === warehouseId)) {
        errs.push("اختر مستودعاً نشطاً.");
      }
    }
    if (calc.dueAmount > 0 && !p) {
      errs.push(`يرجى اختيار ${sale ? "عميل" : "مورد"} عند وجود مبلغ متبقٍ آجل.`);
    }
    if (calc.paidAmount > 0 && !cashAccounts.some((a) => a.code === cash)) {
      errs.push("اختر صندوقاً أو بنكاً مطابقاً لعملة الفاتورة.");
    }
    if (!(Number(rate) > 0)) errs.push("سعر الصرف يجب أن يكون أكبر من صفر.");
    if (calc.grandTotal <= 0) errs.push("إجمالي الفاتورة يجب أن يكون أكبر من صفر.");
    if (hasBelowCost && printSettings.belowCostRule === "block" && saveMode === "post") {
      errs.push("البيع بأقل من التكلفة محظور حسب إعدادات النظام.");
    }
    if (overLimit && !override && saveMode === "post") {
      errs.push("الفاتورة تتجاوز حد الائتمان للعميل؛ أكّد التجاوز للمتابعة.");
    }
    if (errs.length) {
      setErrors(errs);
      return;
    }

    const partyId = calc.dueAmount > 0 ? party : p?.id ?? "";
    const partyName = p?.name ?? (sale ? "عميل نقدي" : "مورد نقدي");
    const docLines: SourceDocumentLine[] = activeLines.map(({ l, idx }) => {
      const it = availableItems.find((x) => x.code === l.item);
      const factor = mode === "free" ? 1 : l.unitFactor > 0 ? l.unitFactor : 1;
      const displayQty = Number(l.qty);
      const displayPrice = Number(l.price);
      const baseQty = round2(displayQty * factor);
      const lineDisc = round2(Number(l.discount) || 0);
      const net = calc.lineTotals[idx] ?? round2(displayQty * displayPrice - lineDisc);
      return {
        itemCode: mode === "free" ? "FREE" : it!.code,
        itemName: mode === "free" ? l.freeName.trim() : it!.name,
        unit: mode === "free" ? l.unit || "خدمة" : it!.unit,
        quantity: baseQty,
        unitPrice: factor === 1 ? displayPrice : round2(displayPrice / factor),
        lineTotal: net,
        ...(lineDisc > 0 ? { discount: lineDisc } : {}),
        ...(mode === "free" ? { isFree: true } : {}),
        ...(sale && mode === "items" && it ? { costTotal: round2((baseQty * it.cost) / rateNum) } : {}),
        ...(factor !== 1 ? { displayUnit: l.unit || it!.unit, unitFactor: factor, displayQty } : {}),
      };
    });

    const jLines = buildInvoiceJournalLines({
      kind,
      calc,
      partyId: partyId || undefined,
      settlementAccount: calc.paidAmount > 0 ? cash : undefined,
      includeCogs: sale && mode === "items",
    });

    const r = submitEntry(
      {
        date,
        desc: `${sale ? "فاتورة بيع" : "فاتورة شراء"} (${payMode === "cash" ? "نقدي" : payMode === "partial" ? "جزئي" : "آجل"}) – ${partyName}${note.trim() ? ` (${note.trim()})` : ""}`,
        type: sale ? "sales" : "purchase",
        cur,
        rate: rateNum,
        lines: jLines,
        auto: true,
        document: {
          kind,
          partyId,
          partyName,
          paidAmount: calc.paidAmount,
          dueAmount: calc.dueAmount,
          settlementAccount: calc.paidAmount > 0 ? cash : undefined,
          warehouseId: mode === "items" ? warehouseId : undefined,
          dueDate: dueDate || undefined,
          subtotal: calc.grossSubtotal,
          discountTotal: calc.totalDiscount,
          taxRate: Number(taxRate) || 0,
          taxAmount: calc.taxAmount,
          extraCharges: calc.extraCharges,
          note: note.trim() || undefined,
          invoiceMode: mode,
          lines: docLines,
        },
      },
      saveMode,
    );

    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    toast(
      "success",
      saveMode === "post"
        ? `تم إصدار ${sale ? "فاتورة البيع" : "فاتورة الشراء"} وترحيلها`
        : "تم حفظ الفاتورة كمسودة",
      `رقم الفاتورة ${r.entry!.no}`,
    );
    closeModal();
  };

  return (
    <>
      <Modal
        title={sale ? "فاتورة بيع جديدة" : "فاتورة شراء جديدة"}
        size="xl"
        onClose={closeModal}
        subtitle={
          showModeToggle
            ? "تدعم تعدد العملات، الدفع الجزئي، الخصومات، الضريبة، الوحدات البديلة، الفواتير الحرة، والمسودات"
            : "فواتير خدمات ورسوم متعددة العملات مع الخصومات والضريبة والدفع الجزئي والمسودات"
        }
        headerExtra={
          showModeToggle ? (
            <div className="flex items-center gap-1 rounded-lg bg-paper p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode("items")}
                className={`rounded-md px-2.5 py-1 ${mode === "items" ? "bg-accent text-accent-ink" : "text-navy-800"}`}
              >
                أصناف
              </button>
              <button
                type="button"
                onClick={() => setMode("free")}
                className={`rounded-md px-2.5 py-1 ${mode === "free" ? "bg-accent text-accent-ink" : "text-navy-800"}`}
              >
                حرة / خدمات
              </button>
            </div>
          ) : (
            <Badge tone="blue">خدمات ورسوم</Badge>
          )
        }
        footer={
          <>
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-navy-900">
                الإجمالي:{" "}
                <b className="num text-base">{fmtMoney(calc.grandTotal, cur)}</b>
              </span>
              {calc.dueAmount > 0 && (
                <span className="ms-3 font-bold text-bad">
                  المتبقي: {fmtMoney(calc.dueAmount, cur)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn onClick={closeModal}>إلغاء</Btn>
              <Btn onClick={() => submit("draft")}>حفظ كمسودة</Btn>
              <Btn variant="primary" onClick={() => submit("post")}>
                إصدار وترحيل
              </Btn>
            </div>
          </>
        }
      >
        <ErrorList errors={errors} />

        <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-6">
          <Field label="التاريخ">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </Field>
          <Field label="تاريخ الاستحقاق">
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
          </Field>
          <Field label="العملة">
            <select value={cur} onChange={(e) => changeCurrency(e.target.value as CurCode)} className={inputCls}>
              {CUR_CODES.map((c) => (
                <option key={c} value={c}>{CURRENCIES[c].name}</option>
              ))}
            </select>
          </Field>
          <Field label="سعر الصرف">
            <input
              type="number"
              min="0.0001"
              step="any"
              disabled={cur === company.baseCurrency}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              className={`${inputCls} num disabled:bg-slate-100`}
            />
          </Field>
          <Field label="طريقة الدفع" className="col-span-2 md:col-span-2">
            <select
              value={payMode}
              onChange={(e) => setPayMode(e.target.value as "cash" | "credit" | "partial")}
              className={inputCls}
            >
              <option value="credit">آجل (على الحساب)</option>
              <option value="cash">نقدي بالكامل</option>
              <option value="partial">دفع جزئي</option>
            </select>
          </Field>
        </div>

        <div className="mb-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Field label={sale ? "العميل" : "المورد"}>
            <div className="flex gap-1.5">
              <select value={party} onChange={(e) => setParty(e.target.value)} className={inputCls}>
                <option value="">{payMode === "cash" ? "نقدي مباشر" : "اختر…"}</option>
                {availableParties.map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </select>
              <button
                type="button"
                title="إضافة حساب جديد"
                onClick={() => openModal({ kind: "quick-account", defaultKind: sale ? "customer" : "supplier", onCreated: (id) => setParty(id) })}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white hover:bg-surface-2"
              >
                <Plus size={15} />
              </button>
            </div>
          </Field>
          {mode === "items" && (
            <Field label="المستودع">
              <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
                <option value="">اختر مستودعاً</option>
                {availableWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="البيان / ملاحظة">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري…" className={inputCls} />
          </Field>
        </div>

        {/* Lines Table */}
        <div className="rounded-lg border border-line">
          <div className="hidden grid-cols-[1.6fr_.8fr_.6fr_.8fr_.7fr_.8fr_36px] gap-2 rounded-t-lg bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900 md:grid">
            <span>{mode === "free" ? "وصف البند / الخدمة" : "الصنف"}</span>
            <span>الوحدة</span>
            <span>الكمية</span>
            <span>السعر</span>
            <span>خصم</span>
            <span>الصافي</span>
            <span />
          </div>
          <div className="divide-y divide-line">
            {lines.map((l, i) => {
              const it = availableItems.find((x) => x.code === l.item);
              const alts = it ? getEffectiveAltUnits(it, itemMeta[it.code]) : [];
              const isBelow = calc.belowCostLines.includes(i);
              return (
                <div
                  key={i}
                  className={`grid grid-cols-2 items-center gap-2 p-2.5 md:grid-cols-[1.6fr_.8fr_.6fr_.8fr_.7fr_.8fr_36px] ${
                    isBelow ? "bg-warn-soft/50" : ""
                  }`}
                >
                  {mode === "free" ? (
                    <input
                      value={l.freeName}
                      onChange={(e) => upd(i, { freeName: e.target.value })}
                      placeholder="مثال: خدمة نقل / صيانة"
                      className={`${inputCls} col-span-2 md:col-span-1`}
                    />
                  ) : (
                    <select
                      value={l.item}
                      onChange={(e) => pickItem(i, e.target.value)}
                      aria-label="الصنف"
                      className={`${inputCls} col-span-2 md:col-span-1`}
                    >
                      <option value="">اختر الصنف…</option>
                      {availableItems.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.name} {sale ? `(${itemWarehouseBalance(entries, items, warehouses, opt.code, warehouseId)} ${opt.unit})` : ""}
                        </option>
                      ))}
                    </select>
                  )}

                  {mode === "free" ? (
                    <input
                      value={l.unit}
                      onChange={(e) => upd(i, { unit: e.target.value })}
                      placeholder="خدمة"
                      className={inputCls}
                    />
                  ) : it && alts.length > 0 ? (
                    <select value={l.unit || it.unit} onChange={(e) => pickUnit(i, e.target.value)} className={inputCls}>
                      <option value={it.unit}>{it.unit}</option>
                      {alts.map((u) => (
                        <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-center text-xs font-semibold text-muted">{it ? it.unit : "—"}</span>
                  )}

                  <input type="number" min={0} step="any" value={l.qty} onChange={(e) => upd(i, { qty: e.target.value })} placeholder="كمية" className={`${inputCls} num`} />
                  <input type="number" min={0} step="any" value={l.price} onChange={(e) => upd(i, { price: e.target.value })} placeholder="سعر" className={`${inputCls} num`} />
                  <input type="number" min={0} step="any" value={l.discount} onChange={(e) => upd(i, { discount: e.target.value })} placeholder="خصم" className={`${inputCls} num`} />
                  <div className="num text-xs font-bold text-navy-900">
                    {fmtMoney(calc.lineTotals[i] ?? 0, cur)}
                    {isBelow && <Badge tone="amber" className="ms-1">أقل من التكلفة</Badge>}
                  </div>
                  <button
                    type="button"
                    onClick={() => lines.length > 1 && setLines((ls) => ls.filter((_, k) => k !== i))}
                    disabled={lines.length <= 1}
                    className="grid h-8 place-items-center rounded text-bad hover:bg-bad-soft disabled:opacity-30"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-line bg-slate-50 px-3 py-2 md:rounded-b-lg">
            <Btn size="sm" onClick={() => setLines((ls) => [...ls, blankLine()])}>
              <Plus size={14} /> إضافة سطر
            </Btn>
            {mode === "items" && (
              <>
                {showBarcodeBtn && (
                  <Btn size="sm" variant="outline" onClick={() => setScannerOpen(true)}>
                    <ScanBarcode size={14} /> مسح باركود
                  </Btn>
                )}
                <Btn
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    openModal({
                      kind: "quick-item",
                      onCreated: (code, meta) =>
                        setLines((ls) => {
                          const idx = ls.findIndex((x) => !x.item);
                          const unitPrice = meta ? round2((sale ? meta.price : meta.cost) / rateNum) : 0;
                          const row = {
                            ...blankLine(),
                            item: code,
                            ...(meta ? { unit: meta.unit, price: unitPrice > 0 ? String(unitPrice) : "" } : {}),
                          };
                          return idx >= 0 ? ls.map((x, k) => (k === idx ? row : x)) : [...ls, row];
                        }),
                    })
                  }
                >
                  <Plus size={14} /> صنف سريع
                </Btn>
              </>
            )}
          </div>
        </div>

        {/* Totals, Discount, Tax, Paid */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-5">
          <Field label="خصم إضافي">
            <div className="flex gap-1">
              <input type="number" min={0} step="any" value={invDiscVal} onChange={(e) => setInvDiscVal(e.target.value)} className={`${inputCls} num`} />
              <select value={invDiscType} onChange={(e) => setInvDiscType(e.target.value as "amount" | "percent")} className="h-9 rounded-md border border-line bg-white px-1.5 text-xs font-bold">
                <option value="amount">مبلغ</option>
                <option value="percent">%</option>
              </select>
            </div>
          </Field>
          <Field label="الضريبة (%)">
            <input type="number" min={0} max={100} step="any" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className={`${inputCls} num`} />
          </Field>
          <Field label={sale ? "رسوم توصيل/إضافية" : "شحن/مصاريف مضافة"}>
            <input type="number" min={0} step="any" value={extraCharges} onChange={(e) => setExtraCharges(e.target.value)} className={`${inputCls} num`} />
          </Field>
          {payMode === "partial" && (
            <Field label="المبلغ المدفوع الآن">
              <input type="number" min={0} step="any" value={paidInput} onChange={(e) => setPaidInput(e.target.value)} className={`${inputCls} num`} />
            </Field>
          )}
          {(payMode === "cash" || (payMode === "partial" && Number(paidInput) > 0)) && (
            <Field label={sale ? "الإيداع في" : "الدفع من"}>
              <select value={cash} onChange={(e) => setCash(e.target.value)} className={inputCls}>
                <option value="">اختر الحساب…</option>
                {cashAccounts.map((a) => (
                  <option key={a.code} value={a.code}>{a.name}</option>
                ))}
              </select>
            </Field>
          )}
        </div>

        {/* Live Tafqeet & Alerts */}
        <div className="mt-3 rounded-lg border border-line bg-paper/60 px-3 py-2 text-xs">
          <span className="font-bold text-muted">الإجمالي كتابةً: </span>
          <span className="font-bold text-navy-900">{tafqeet(calc.grandTotal, cur)}</span>
        </div>

        {hasBelowCost && (
          <div className="mt-2 flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
            <AlertTriangle size={15} />
            <span>
              {printSettings.belowCostRule === "block"
                ? "تنبيه: توجد أصناف مسعّرة بأقل من التكلفة والترحيل محظور."
                : "تحذير: توجد أصناف مسعّرة بأقل من التكلفة."}
            </span>
          </div>
        )}

        {sale && calc.dueAmount > 0 && party && (
          <div className={`mt-2 rounded-md p-2.5 text-xs font-semibold ${overLimit ? "bg-bad-soft text-bad" : "bg-blue-soft text-blue-mid"}`}>
            <div className="flex items-start gap-1.5">
              {overLimit && <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
              <span>
                الرصيد الحالي {money(bal.get(party) ?? 0)} · بعد الفاتورة {money(newBalBase)} · حد الائتمان {money(p?.limit ?? 0)}
              </span>
            </div>
            {overLimit && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-ink">
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />
                أؤكد تجاوز حد الائتمان بصلاحية المدير
              </label>
            )}
          </div>
        )}
      </Modal>
      {scannerOpen && <BarcodeScannerModal onDetected={handleBarcode} onClose={() => setScannerOpen(false)} />}
    </>
  );
}
