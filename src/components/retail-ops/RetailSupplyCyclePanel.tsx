"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, BarChart3, CheckCircle2, ClipboardCheck, Layers, PackagePlus,
  Percent, Plus, RotateCcw, Trash2, Users,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { buildWarehouseBalanceMap } from "@/lib/inventory";
import { localISODate, round2 } from "@/lib/format";
import { getEffectiveAltUnits, type ItemExtendedMeta } from "@/lib/items-pos-store";
import type { Item } from "@/lib/demo-data";
import {
  buildCustomerSummaryReport,
  buildItemMovementReport,
  buildItemProfitabilityReport,
  buildPurchaseReturnEntry,
  buildSalesReturnEntry,
  buildSpoilageWriteOffEntry,
  buildStocktakeVarianceEntries,
  buildSupplierPurchasePlan,
  buildSupplierSummaryReport,
  classifyBatchAlerts,
  deductSpecificBatch,
  loadRetailCycleState,
  restoreBatchQty,
  saveRetailCycleState,
  type ItemBatch,
  type PromoRule,
  type RetailCycleState,
} from "@/lib/retail-supply-engine";

export type RetailSupplyTab = "purchases" | "stocktake_returns" | "promos_loyalty" | "reports";

interface Props {
  activeTab: RetailSupplyTab;
  activeItems: Item[];
  itemMeta: Record<string, ItemExtendedMeta>;
}

const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

interface PurchaseDraftLine {
  id: string;
  itemCode: string;
  unit: string;
  unitFactor: number;
  quantity: string;
  unitCost: string;
  batchNo: string;
  expiryDate: string;
}

export function RetailSupplyCyclePanel({ activeTab, activeItems, itemMeta }: Props) {
  const {
    activeCompanyId, company, items, parties, entries, warehouses,
    submitEntry, money, toast,
  } = useApp();

  const [cycle, setCycle] = useState<RetailCycleState>(() => loadRetailCycleState(activeCompanyId));
  useEffect(() => {
    const sync = () => setCycle(loadRetailCycleState(activeCompanyId));
    const t = window.setTimeout(sync, 0);
    window.addEventListener("mizan-retail-cycle-updated", sync);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mizan-retail-cycle-updated", sync);
    };
  }, [activeCompanyId]);

  const persistCycle = (next: RetailCycleState): boolean => {
    setCycle(next);
    const ok = saveRetailCycleState(activeCompanyId, next);
    if (!ok) {
      toast("warn", "تعذر حفظ بيانات الدفعات/العروض محلياً", "قد تكون مساحة التخزين ممتلئة.");
    }
    return ok;
  };

  const todayIso = localISODate();
  const activeWarehouses = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const suppliers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "supplier"), [parties]);
  const customers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);
  const itemCategories = useMemo(
    () => Array.from(new Set(activeItems.map((i) => itemMeta[i.code]?.category).filter((c): c is string => Boolean(c && c.trim())))).sort(),
    [activeItems, itemMeta],
  );
  const defaultWhId = activeWarehouses[0]?.id ?? "";

  // TAB 1: SUPPLIER PURCHASES & FEFO BATCHES
  const [purDate, setPurDate] = useState(localISODate);
  const [purSupplierId, setPurSupplierId] = useState("");
  const [purWhId, setPurWhId] = useState(() => defaultWhId);
  const [purTaxRate, setPurTaxRate] = useState("0");
  const [purDiscount, setPurDiscount] = useState("0");
  const [purPaid, setPurPaid] = useState("0");
  const [purNote, setPurNote] = useState("");
  const [purLines, setPurLines] = useState<PurchaseDraftLine[]>([
    { id: "l1", itemCode: "", unit: "حبة", unitFactor: 1, quantity: "1", unitCost: "0", batchNo: "", expiryDate: "" },
  ]);
  const [batchFilter, setBatchFilter] = useState<"all" | "expired" | "critical" | "soon">("all");
  const effPurWhId = activeWarehouses.some((w) => w.id === purWhId) ? purWhId : defaultWhId;

  const updatePurLine = (id: string, patch: Partial<PurchaseDraftLine>) =>
    setPurLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const handlePickPurItem = (id: string, code: string) => {
    const it = activeItems.find((i) => i.code === code);
    if (!it) { updatePurLine(id, { itemCode: code }); return; }
    const alts = getEffectiveAltUnits(it, itemMeta[it.code]);
    const defPur = alts.find((u) => u.isDefaultPurchase);
    updatePurLine(id, {
      itemCode: it.code,
      unit: defPur ? defPur.name : it.unit,
      unitFactor: defPur ? defPur.factor : 1,
      unitCost: String(defPur ? (defPur.cost ?? round2(it.cost * defPur.factor)) : it.cost),
    });
  };

  const purPreview = useMemo(() => {
    const sup = suppliers.find((s) => s.id === purSupplierId);
    return buildSupplierPurchasePlan({
      date: purDate, supplierId: purSupplierId, supplierName: sup?.name ?? "", warehouseId: effPurWhId,
      baseCurrency: company.baseCurrency, taxRate: Number(purTaxRate) || 0, discountTotal: Number(purDiscount) || 0,
      paidAmount: Number(purPaid) || 0, note: purNote,
      lines: purLines.map((l) => {
        const it = activeItems.find((i) => i.code === l.itemCode);
        return {
          itemCode: l.itemCode, itemName: it?.name ?? l.itemCode, unit: l.unit, unitFactor: l.unitFactor,
          quantity: Number(l.quantity) || 0, unitCost: Number(l.unitCost) || 0, batchNo: l.batchNo, expiryDate: l.expiryDate,
        };
      }),
    });
  }, [activeItems, company.baseCurrency, effPurWhId, purDate, purDiscount, purLines, purNote, purPaid, purSupplierId, purTaxRate, suppliers]);

  const handlePostPurchase = () => {
    if (!purPreview.ok || !purPreview.entryInput || !purPreview.logRecord) {
      toast("warn", purPreview.error ?? "تحقق من بيانات فاتورة الشراء.");
      return;
    }
    const res = submitEntry(purPreview.entryInput, "post");
    if (!res.ok || !res.entry) {
      toast("error", "تعذر ترحيل فاتورة الشراء", res.errors.join(" — "));
      return;
    }
    const entryNo = res.entry.no;
    const stampedBatches: ItemBatch[] = purPreview.batchesToAdd.map((b) => ({ ...b, entryNo }));
    persistCycle({
      ...cycle,
      batches: [...stampedBatches, ...cycle.batches],
      purchases: [{ ...purPreview.logRecord, entryNo }, ...cycle.purchases].slice(0, 100),
    });
    setPurLines([{ id: makeId("PL"), itemCode: "", unit: "حبة", unitFactor: 1, quantity: "1", unitCost: "0", batchNo: "", expiryDate: "" }]);
    setPurPaid("0"); setPurDiscount("0"); setPurNote("");
    toast("success", `تم توريد البضاعة وترحيل فاتورة الشراء (${entryNo})`, `إجمالي: ${money(purPreview.total)} • دفعات مسجلة: ${stampedBatches.length}`);
  };

  const batchAlerts = useMemo(() => classifyBatchAlerts(cycle.batches, todayIso), [cycle.batches, todayIso]);
  const visibleBatches = useMemo(() => {
    if (batchFilter === "expired") return batchAlerts.expired;
    if (batchFilter === "critical") return batchAlerts.critical;
    if (batchFilter === "soon") return batchAlerts.soon;
    return [...batchAlerts.expired, ...batchAlerts.critical, ...batchAlerts.soon, ...batchAlerts.ok];
  }, [batchAlerts, batchFilter]);

  // TAB 2: STOCKTAKE, SPOILAGE & RETURNS
  const [stkDate, setStkDate] = useState(localISODate);
  const [stkWhId, setStkWhId] = useState(() => defaultWhId);
  const [stkNote, setStkNote] = useState("");
  const [stkCounts, setStkCounts] = useState<Record<string, string>>({});
  const effStkWhId = activeWarehouses.some((w) => w.id === stkWhId) ? stkWhId : defaultWhId;

  const stkWhBal = useMemo(
    () => (effStkWhId ? buildWarehouseBalanceMap(entries, items, warehouses, effStkWhId) : new Map<string, number>()),
    [effStkWhId, entries, items, warehouses],
  );

  const stkVarianceRows = useMemo(
    () =>
      activeItems
        .filter((it) => stkCounts[it.code] !== undefined && stkCounts[it.code] !== "")
        .map((it) => ({
          itemCode: it.code, itemName: it.name, unit: it.unit,
          systemQty: stkWhBal.get(it.code) ?? 0, countedQty: Number(stkCounts[it.code]), unitCost: it.cost,
        }))
        .filter((r) => Number.isFinite(r.countedQty) && r.countedQty >= 0),
    [activeItems, stkCounts, stkWhBal],
  );

  const handlePostStocktake = () => {
    const built = buildStocktakeVarianceEntries({ date: stkDate, warehouseId: effStkWhId, baseCurrency: company.baseCurrency, note: stkNote, lines: stkVarianceRows });
    if (!built.shortageEntry && !built.surplusEntry) { toast("info", "لا توجد فروقات جرد لترحيلها."); return; }
    const postedNos: string[] = [];
    let nextBatches = cycle.batches;
    if (built.shortageEntry) {
      const r = submitEntry(built.shortageEntry, "post");
      if (!r.ok) { toast("error", "تعذر ترحيل قيد عجز الجرد", r.errors.join(" — ")); return; }
      if (r.entry) postedNos.push(r.entry.no);
    }
    if (built.surplusEntry) {
      const r = submitEntry(built.surplusEntry, "post");
      if (!r.ok) { toast("error", "تعذر ترحيل قيد فائض الجرد", r.errors.join(" — ")); return; }
      if (r.entry) postedNos.push(r.entry.no);
      for (const s of built.surplusLines) {
        const it = activeItems.find((i) => i.code === s.itemCode);
        nextBatches = restoreBatchQty(nextBatches, { itemCode: s.itemCode, warehouseId: effStkWhId, qty: s.diffQty, unitCost: it?.cost ?? 0, date: stkDate, batchNo: `STK-${stkDate.replace(/-/g, "")}` });
      }
    }
    if (nextBatches !== cycle.batches) persistCycle({ ...cycle, batches: nextBatches });
    setStkCounts({}); setStkNote("");
    toast("success", "تم ترحيل تسوية فروقات الجرد", postedNos.join(" • "));
  };

  const [splBatchId, setSplBatchId] = useState("");
  const [splQty, setSplQty] = useState("1");
  const [splReason, setSplReason] = useState("منتهي الصلاحية");
  const activeBatchesWithQty = useMemo(() => cycle.batches.filter((b) => b.qtyRemaining > 0.0001), [cycle.batches]);
  const pickedSplBatch = activeBatchesWithQty.find((b) => b.id === splBatchId);

  const handlePostBatchSpoilage = () => {
    if (!pickedSplBatch) { toast("warn", "اختر الدفعة المراد إتلافها."); return; }
    const qty = round2(Number(splQty) || 0);
    if (qty <= 0 || qty > pickedSplBatch.qtyRemaining + 0.0001) { toast("warn", "أدخل كمية صحيحة لا تتجاوز رصيد الدفعة المتاح."); return; }
    const it = items.find((i) => i.code === pickedSplBatch.itemCode);
    const entryInp = buildSpoilageWriteOffEntry({
      date: todayIso, warehouseId: pickedSplBatch.warehouseId, itemCode: pickedSplBatch.itemCode,
      itemName: it?.name ?? pickedSplBatch.itemCode, unit: it?.unit ?? "حبة",
      quantity: qty, unitCost: pickedSplBatch.unitCost, reason: splReason, batchNo: pickedSplBatch.batchNo, baseCurrency: company.baseCurrency,
    });
    if (!entryInp) return;
    const res = submitEntry(entryInp, "post");
    if (!res.ok) { toast("error", "تعذر ترحيل شطب الدفعة التالفة", res.errors.join(" — ")); return; }
    persistCycle({ ...cycle, batches: deductSpecificBatch(cycle.batches, pickedSplBatch.id, qty) });
    setSplBatchId(""); setSplQty("1");
    toast("success", `تم شطب التالف من الدفعة ${pickedSplBatch.batchNo}`, res.entry?.no);
  };

  const [retKind, setRetKind] = useState<"sales" | "purchase">("sales");
  const [retDate, setRetDate] = useState(localISODate);
  const [retPartyId, setRetPartyId] = useState("");
  const [retItemCode, setRetItemCode] = useState("");
  const [retQty, setRetQty] = useState("1");
  const [retPrice, setRetPrice] = useState("0");
  const [retTax, setRetTax] = useState("0");
  const [retMode, setRetMode] = useState<"cash" | "credit">("cash");
  const [retReason, setRetReason] = useState("");

  const handlePickRetItem = (code: string) => {
    setRetItemCode(code);
    const it = activeItems.find((i) => i.code === code);
    if (it) setRetPrice(String(retKind === "sales" ? it.price : it.cost));
  };

  const handlePostReturn = () => {
    const it = activeItems.find((i) => i.code === retItemCode);
    if (!it) { toast("warn", "اختر الصنف أولاً."); return; }
    const qty = round2(Number(retQty) || 0);
    const price = round2(Number(retPrice) || 0);
    if (qty <= 0 || price <= 0) { toast("warn", "أدخل كمية وسعراً أكبر من صفر."); return; }
    const party = (retKind === "sales" ? customers : suppliers).find((p) => p.id === retPartyId);
    if (retMode === "credit" && !party) { toast("warn", retKind === "sales" ? "اختر العميل لرد الآجل." : "اختر المورد لتخفيض ذمته."); return; }

    const entryInp =
      retKind === "sales"
        ? buildSalesReturnEntry({ date: retDate, warehouseId: defaultWhId, partyId: party?.id, partyName: party?.name, itemCode: it.code, itemName: it.name, unit: it.unit, quantity: qty, unitPrice: price, unitCost: it.cost, taxRate: Number(retTax) || 0, refundMode: retMode, reason: retReason, baseCurrency: company.baseCurrency })
        : buildPurchaseReturnEntry({ date: retDate, warehouseId: defaultWhId, supplierId: party?.id, supplierName: party?.name, itemCode: it.code, itemName: it.name, unit: it.unit, quantity: qty, unitCost: price, taxRate: Number(retTax) || 0, refundMode: retMode, reason: retReason, baseCurrency: company.baseCurrency });
    if (!entryInp) return;
    const res = submitEntry(entryInp, "post");
    if (!res.ok) { toast("error", "تعذر ترحيل سند المرتجع", res.errors.join(" — ")); return; }
    const nextBatches =
      retKind === "sales"
        ? restoreBatchQty(cycle.batches, { itemCode: it.code, warehouseId: defaultWhId, qty, unitCost: it.cost, date: retDate })
        : (() => {
            const target = cycle.batches.find((b) => b.itemCode === it.code && b.warehouseId === defaultWhId && b.qtyRemaining > 0);
            return target ? deductSpecificBatch(cycle.batches, target.id, qty) : cycle.batches;
          })();
    persistCycle({ ...cycle, batches: nextBatches });
    setRetQty("1"); setRetReason("");
    toast("success", retKind === "sales" ? "تم ترحيل مرتجع المبيعات وإرجاع المخزون" : "تم ترحيل مرتجع المشتريات وتخفيض المخزون", res.entry?.no);
  };

  // TAB 3: PROMOTIONS & LOYALTY
  const [promoName, setPromoName] = useState("");
  const [promoType, setPromoType] = useState<"percent" | "buy_x_get_y">("percent");
  const [promoScope, setPromoScope] = useState<"all" | "category" | "item">("all");
  const [promoTarget, setPromoTarget] = useState("");
  const [promoPct, setPromoPct] = useState("10");
  const [promoBuyX, setPromoBuyX] = useState("2");
  const [promoGetY, setPromoGetY] = useState("1");
  const [promoStart, setPromoStart] = useState("");
  const [promoEnd, setPromoEnd] = useState("");

  const handleAddPromo = () => {
    if (!promoName.trim()) { toast("warn", "أدخل اسم العرض."); return; }
    if (promoScope !== "all" && !promoTarget.trim()) { toast("warn", promoScope === "item" ? "اختر الصنف المستهدف." : "اختر الفئة المستهدفة."); return; }
    const rule: PromoRule = {
      id: makeId("PRM"), name: promoName.trim(), active: true, promoType, scope: promoScope,
      targetCode: promoScope === "all" ? undefined : promoTarget.trim(),
      percent: promoType === "percent" ? Math.max(0, Math.min(100, Number(promoPct) || 0)) : undefined,
      buyX: promoType === "buy_x_get_y" ? Math.max(1, Math.floor(Number(promoBuyX) || 2)) : undefined,
      getY: promoType === "buy_x_get_y" ? Math.max(1, Math.floor(Number(promoGetY) || 1)) : undefined,
      startDate: promoStart || undefined, endDate: promoEnd || undefined,
    };
    persistCycle({ ...cycle, promos: [rule, ...cycle.promos] });
    setPromoName("");
    toast("success", "تم تفعيل العرض وربطه مباشرة بنقطة البيع", rule.name);
  };

  // TAB 4: REPORTS
  const [repTab, setRepTab] = useState<"profit" | "movement" | "suppliers" | "customers">("profit");
  const [movItemCode, setMovItemCode] = useState(() => activeItems[0]?.code ?? "");
  const effMovItemCode = activeItems.some((i) => i.code === movItemCode) ? movItemCode : (activeItems[0]?.code ?? "");
  const profitRep = useMemo(() => buildItemProfitabilityReport(entries, items), [entries, items]);
  const movRows = useMemo(() => (effMovItemCode ? buildItemMovementReport(entries, items, warehouses, effMovItemCode) : []), [effMovItemCode, entries, items, warehouses]);
  const supRep = useMemo(() => buildSupplierSummaryReport(entries, parties), [entries, parties]);
  const custRep = useMemo(() => buildCustomerSummaryReport(entries, parties, cycle.loyaltyAccounts), [cycle.loyaltyAccounts, entries, parties]);

  if (activeTab === "purchases") {
    return (
      <div className="space-y-4">
        <div className="surface-card space-y-4 p-4 sm:p-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <PackagePlus size={16} className="text-blue-mid" /> استلام بضاعة من مورد وتسجيل الدفعات (FEFO) والمديونية
            </h2>
            <p className="text-xs text-muted">ترحيل ذري يدخل المخزون (1131)، ينشئ دفعات برقم تشغيلة وصلاحية، ويثبت المسدد نقداً (1101) والآجل على المورد (2101).</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Field label="التاريخ"><input type="date" value={purDate} onChange={(e) => setPurDate(e.target.value)} className={inputCls} /></Field>
            <Field label="المورد">
              <select value={purSupplierId} onChange={(e) => setPurSupplierId(e.target.value)} className={inputCls}>
                <option value="">مورد نقدي</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="مستودع الاستلام">
              <select value={effPurWhId} onChange={(e) => setPurWhId(e.target.value)} className={inputCls}>
                {activeWarehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
            <Field label="الضريبة %"><input type="number" min="0" max="100" value={purTaxRate} onChange={(e) => setPurTaxRate(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="خصم الفاتورة"><input type="number" min="0" value={purDiscount} onChange={(e) => setPurDiscount(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="المدفوع نقداً"><input type="number" min="0" value={purPaid} onChange={(e) => setPurPaid(e.target.value)} className={`${inputCls} num`} /></Field>
          </div>
          <div className="space-y-2">
            {purLines.map((line) => {
              const it = activeItems.find((i) => i.code === line.itemCode);
              const alts = it ? getEffectiveAltUnits(it, itemMeta[it.code]) : [];
              return (
                <div key={line.id} className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 sm:grid-cols-4 lg:grid-cols-7">
                  <select value={line.itemCode} onChange={(e) => handlePickPurItem(line.id, e.target.value)} className={`${inputCls} col-span-2 h-8 text-xs`}>
                    <option value="">اختر الصنف…</option>
                    {activeItems.map((i) => <option key={i.code} value={i.code}>{i.name} ({i.code})</option>)}
                  </select>
                  {it && alts.length > 0 ? (
                    <select value={line.unit} onChange={(e) => {
                      if (e.target.value === it.unit) updatePurLine(line.id, { unit: it.unit, unitFactor: 1, unitCost: String(it.cost) });
                      else {
                        const u = alts.find((a) => a.name === e.target.value);
                        if (u) updatePurLine(line.id, { unit: u.name, unitFactor: u.factor, unitCost: String(u.cost ?? round2(it.cost * u.factor)) });
                      }
                    }} className={`${inputCls} h-8 text-xs`}>
                      <option value={it.unit}>{it.unit}</option>
                      {alts.map((u) => <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>)}
                    </select>
                  ) : <input value={line.unit} readOnly className={`${inputCls} h-8 bg-surface-2 text-xs`} />}
                  <input type="number" min="0.01" step="any" value={line.quantity} onChange={(e) => updatePurLine(line.id, { quantity: e.target.value })} placeholder="الكمية" className={`${inputCls} num h-8 text-xs`} />
                  <input type="number" min="0" step="any" value={line.unitCost} onChange={(e) => updatePurLine(line.id, { unitCost: e.target.value })} placeholder="تكلفة الوحدة" className={`${inputCls} num h-8 text-xs`} />
                  <input value={line.batchNo} onChange={(e) => updatePurLine(line.id, { batchNo: e.target.value })} placeholder="رقم التشغيلة" className={`${inputCls} h-8 text-xs`} />
                  <div className="flex gap-1">
                    <input type="date" value={line.expiryDate} onChange={(e) => updatePurLine(line.id, { expiryDate: e.target.value })} title="تاريخ الانتهاء" className={`${inputCls} h-8 flex-1 text-xs`} />
                    {purLines.length > 1 && (
                      <button type="button" onClick={() => setPurLines((p) => p.filter((x) => x.id !== line.id))} className="grid h-8 w-8 shrink-0 place-items-center rounded border border-line text-bad hover:bg-bad-soft" aria-label="حذف السطر"><Trash2 size={13} /></button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Btn size="sm" variant="outline" onClick={() => setPurLines((p) => [...p, { id: makeId("PL"), itemCode: "", unit: "حبة", unitFactor: 1, quantity: "1", unitCost: "0", batchNo: "", expiryDate: "" }])}><Plus size={14} /> إضافة صنف</Btn>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span>الإجمالي: <b className="num text-navy-900">{money(purPreview.total)}</b></span>
              <span>المسدد: <b className="num text-ok">{money(purPreview.paidAmount)}</b></span>
              <span>الآجل (2101): <b className="num text-bad">{money(purPreview.dueAmount)}</b></span>
              <Btn variant="primary" onClick={handlePostPurchase}><CheckCircle2 size={15} /> اعتماد التوريد وترحيل القيد</Btn>
            </div>
          </div>
          <Field label="ملاحظة / مرجع فاتورة المورد"><input value={purNote} onChange={(e) => setPurNote(e.target.value)} placeholder="مثال: فاتورة مورد رقم 450" className={inputCls} /></Field>
        </div>

        <div className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900"><Layers size={15} className="text-blue-mid" /> سجل الدفعات والصلاحية (FEFO) — ({visibleBatches.length})</h3>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {([
                ["all", `الكل (${batchAlerts.expired.length + batchAlerts.critical.length + batchAlerts.soon.length + batchAlerts.ok.length})`],
                ["expired", `منتهية (${batchAlerts.expired.length})`],
                ["critical", `حرجة ≤ 7 أيام (${batchAlerts.critical.length})`],
                ["soon", `قريبة ≤ 30 يوماً (${batchAlerts.soon.length})`],
              ] as const).map(([k, lbl]) => (
                <button key={k} type="button" onClick={() => setBatchFilter(k)} className={`rounded-full border px-2.5 py-1 font-bold ${batchFilter === k ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-sub"}`}>{lbl}</button>
              ))}
            </div>
          </div>
          {visibleBatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">لا توجد دفعات مسجلة ضمن هذه الفئة بعد. سجّل أول فاتورة شراء بالأعلى لإنشاء دفعات متتبعة تلقائياً.</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[640px] text-right text-xs">
                <thead className="bg-surface-2 text-[11px] font-bold text-muted"><tr><th className="px-3 py-2">الصنف</th><th className="px-3 py-2">التشغيلة</th><th className="px-3 py-2">المورد</th><th className="px-3 py-2">الانتهاء</th><th className="px-3 py-2">المتبقي / المستلم</th><th className="px-3 py-2">تكلفة الوحدة</th><th className="px-3 py-2">الحالة</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {visibleBatches.map((b) => {
                    const it = items.find((i) => i.code === b.itemCode);
                    const tone = b.daysLeft === null ? "blue" : b.daysLeft < 0 ? "red" : b.daysLeft <= 7 ? "amber" : "green";
                    const lbl = b.daysLeft === null ? "بلا صلاحية" : b.daysLeft < 0 ? `منتهية (${Math.abs(b.daysLeft)} ي)` : `متبقي ${b.daysLeft} ي`;
                    return (<tr key={b.id}><td className="px-3 py-2 font-bold text-navy-900">{it?.name ?? b.itemCode}</td><td className="num px-3 py-2 font-mono">{b.batchNo}</td><td className="px-3 py-2 text-muted">{b.supplierName || "نقدي"}</td><td className="num px-3 py-2">{b.expiryDate || "—"}</td><td className="num px-3 py-2 font-bold">{b.qtyRemaining} / {b.qtyReceived}</td><td className="num px-3 py-2">{money(b.unitCost)}</td><td className="px-3 py-2"><Badge tone={tone}>{lbl}</Badge></td></tr>);
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "stocktake_returns") {
    return (
      <div className="space-y-4">
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900"><ClipboardCheck size={16} className="text-blue-mid" /> الجرد الفعلي وتسوية الفروقات</h2>
              <p className="text-xs text-muted">العجز يُرحّل (5210 ← 1131)، والفائض يُرحّل (1131 ← 4202) مع تحديث أرصدة المستودعات مباشرة.</p>
            </div>
            <Btn variant="primary" size="sm" onClick={handlePostStocktake}><CheckCircle2 size={14} /> ترحيل تسوية الفروقات</Btn>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Field label="التاريخ"><input type="date" value={stkDate} onChange={(e) => setStkDate(e.target.value)} className={inputCls} /></Field>
            <Field label="المستودع"><select value={effStkWhId} onChange={(e) => setStkWhId(e.target.value)} className={inputCls}>{activeWarehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>
            <Field label="ملاحظة الجرد"><input value={stkNote} onChange={(e) => setStkNote(e.target.value)} placeholder="جرد أسبوعي / نهاية شهر" className={inputCls} /></Field>
          </div>
          {activeItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">لا توجد أصناف نشطة للجرد.</div>
          ) : (
            <div className="max-h-72 overflow-auto rounded-xl border border-line">
              <table className="w-full min-w-[540px] text-right text-xs">
                <thead className="sticky top-0 bg-surface-2 text-[11px] font-bold text-muted"><tr><th className="px-3 py-2">الصنف</th><th className="px-3 py-2">الرصيد الدفتري</th><th className="px-3 py-2">الكمية الفعلية</th><th className="px-3 py-2">الفرق</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {activeItems.slice(0, 80).map((it) => {
                    const sys = stkWhBal.get(it.code) ?? 0;
                    const raw = stkCounts[it.code];
                    const diff = raw !== undefined && raw !== "" ? round2(Number(raw) - sys) : null;
                    return (<tr key={it.code}><td className="px-3 py-1.5 font-bold text-navy-900">{it.name} <span className="text-[10px] text-muted">({it.unit})</span></td><td className="num px-3 py-1.5">{sys}</td><td className="px-3 py-1.5"><input type="number" min="0" step="any" value={raw ?? ""} onChange={(e) => setStkCounts((p) => ({ ...p, [it.code]: e.target.value }))} placeholder={String(sys)} className={`${inputCls} num h-7 w-24 text-xs`} /></td><td className={`num px-3 py-1.5 font-bold ${diff === null || diff === 0 ? "text-muted" : diff < 0 ? "text-bad" : "text-ok"}`}>{diff === null ? "—" : diff > 0 ? `+${diff}` : diff}</td></tr>);
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-3 p-4">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900"><AlertTriangle size={15} className="text-bad" /> شطب تالف ومنتهي الصلاحية من دفعة محددة</h3>
            <Field label="اختر الدفعة">
              <select value={splBatchId} onChange={(e) => { setSplBatchId(e.target.value); const b = activeBatchesWithQty.find((x) => x.id === e.target.value); if (b) setSplQty(String(b.qtyRemaining)); }} className={inputCls}>
                <option value="">اختر دفعة نشطة…</option>
                {activeBatchesWithQty.map((b) => { const it = items.find((i) => i.code === b.itemCode); return <option key={b.id} value={b.id}>{it?.name ?? b.itemCode} — {b.batchNo} (متاح {b.qtyRemaining}) {b.expiryDate ? `[${b.expiryDate}]` : ""}</option>; })}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="الكمية التالفة"><input type="number" min="0.01" step="any" value={splQty} onChange={(e) => setSplQty(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="السبب"><input value={splReason} onChange={(e) => setSplReason(e.target.value)} className={inputCls} /></Field>
            </div>
            <Btn variant="danger" onClick={handlePostBatchSpoilage} className="w-full justify-center"><AlertTriangle size={14} /> ترحيل إتلاف الدفعة (5210 / 1131)</Btn>
          </div>
          <div className="surface-card space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900"><RotateCcw size={15} className="text-blue-mid" /> المرتجعات (مبيعات / مشتريات)</h3>
              <div className="flex gap-1 text-[11px]">
                <button type="button" onClick={() => { setRetKind("sales"); setRetPartyId(""); }} className={`rounded-full border px-2.5 py-0.5 font-bold ${retKind === "sales" ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>مرتجع مبيعات</button>
                <button type="button" onClick={() => { setRetKind("purchase"); setRetPartyId(""); }} className={`rounded-full border px-2.5 py-0.5 font-bold ${retKind === "purchase" ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>مرتجع مشتريات</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="التاريخ"><input type="date" value={retDate} onChange={(e) => setRetDate(e.target.value)} className={inputCls} /></Field>
              <Field label="طريقة التسوية"><select value={retMode} onChange={(e) => setRetMode(e.target.value as "cash" | "credit")} className={inputCls}><option value="cash">نقدي</option><option value="credit">{retKind === "sales" ? "خصم من ذمة عميل (1121)" : "خصم من ذمة مورد (2101)"}</option></select></Field>
              <Field label={retKind === "sales" ? "العميل" : "المورد"}><select value={retPartyId} onChange={(e) => setRetPartyId(e.target.value)} className={inputCls}><option value="">{retKind === "sales" ? "عميل نقدي" : "مورد نقدي"}</option>{(retKind === "sales" ? customers : suppliers).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <Field label="الصنف"><select value={retItemCode} onChange={(e) => handlePickRetItem(e.target.value)} className={inputCls}><option value="">اختر الصنف…</option>{activeItems.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select></Field>
              <Field label="الكمية"><input type="number" min="0.01" step="any" value={retQty} onChange={(e) => setRetQty(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label={retKind === "sales" ? "سعر البيع" : "سعر الشراء"}><input type="number" min="0" step="any" value={retPrice} onChange={(e) => setRetPrice(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="الضريبة %"><input type="number" min="0" max="100" value={retTax} onChange={(e) => setRetTax(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="سبب المرتجع"><input value={retReason} onChange={(e) => setRetReason(e.target.value)} className={inputCls} /></Field>
            </div>
            <Btn variant="primary" onClick={handlePostReturn} className="w-full justify-center"><CheckCircle2 size={14} /> ترحيل سند المرتجع</Btn>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === "promos_loyalty") {
    const lylList = Object.values(cycle.loyaltyAccounts);
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="surface-card space-y-3 p-4">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900"><Percent size={16} className="text-blue-mid" /> قواعد العروض المربوطة مباشرة بالكاشير</h2>
          <div className="grid grid-cols-2 gap-2">
            <Field label="اسم العرض" className="col-span-2"><input value={promoName} onChange={(e) => setPromoName(e.target.value)} placeholder="مثال: خصم نهاية الأسبوع أو اشتري 2 واحصل على 1" className={inputCls} /></Field>
            <Field label="نوع العرض"><select value={promoType} onChange={(e) => setPromoType(e.target.value as "percent" | "buy_x_get_y")} className={inputCls}><option value="percent">نسبة خصم %</option><option value="buy_x_get_y">اشتري X واحصل على Y</option></select></Field>
            <Field label="نطاق التطبيق"><select value={promoScope} onChange={(e) => { setPromoScope(e.target.value as "all" | "category" | "item"); setPromoTarget(""); }} className={inputCls}><option value="all">كل الأصناف</option><option value="category">فئة محددة</option><option value="item">صنف محدد</option></select></Field>
            {promoScope === "category" && <Field label="الفئة" className="col-span-2"><select value={promoTarget} onChange={(e) => setPromoTarget(e.target.value)} className={inputCls}><option value="">اختر الفئة…</option>{itemCategories.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>}
            {promoScope === "item" && <Field label="الصنف" className="col-span-2"><select value={promoTarget} onChange={(e) => setPromoTarget(e.target.value)} className={inputCls}><option value="">اختر الصنف…</option>{activeItems.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select></Field>}
            {promoType === "percent" ? (
              <Field label="نسبة الخصم %" className="col-span-2"><input type="number" min="1" max="100" value={promoPct} onChange={(e) => setPromoPct(e.target.value)} className={`${inputCls} num`} /></Field>
            ) : (
              <>
                <Field label="اشتري (X)"><input type="number" min="1" value={promoBuyX} onChange={(e) => setPromoBuyX(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="مجاناً (Y)"><input type="number" min="1" value={promoGetY} onChange={(e) => setPromoGetY(e.target.value)} className={`${inputCls} num`} /></Field>
              </>
            )}
            <Field label="من تاريخ (اختياري)"><input type="date" value={promoStart} onChange={(e) => setPromoStart(e.target.value)} className={inputCls} /></Field>
            <Field label="إلى تاريخ (اختياري)"><input type="date" value={promoEnd} onChange={(e) => setPromoEnd(e.target.value)} className={inputCls} /></Field>
          </div>
          <Btn variant="primary" onClick={handleAddPromo} className="w-full justify-center"><Plus size={14} /> حفظ وتفعيل العرض في نقطة البيع</Btn>
          <div className="space-y-2 border-t border-line pt-2">
            {cycle.promos.length === 0 ? <div className="py-3 text-center text-xs text-muted">لا توجد عروض نشطة حالياً.</div> : cycle.promos.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-navy-900">{p.name}</div>
                  <div className="text-[11px] text-muted">{p.promoType === "percent" ? `خصم ${p.percent}%` : `اشتري ${p.buyX} + ${p.getY} مجاناً`}{p.scope === "all" ? " • كل الأصناف" : p.scope === "category" ? ` • فئة: ${p.targetCode}` : ` • صنف: ${p.targetCode}`}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => persistCycle({ ...cycle, promos: cycle.promos.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)) })} className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${p.active ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-line bg-surface text-muted"}`}>{p.active ? "مفعّل" : "متوقف"}</button>
                  <button type="button" onClick={() => persistCycle({ ...cycle, promos: cycle.promos.filter((x) => x.id !== p.id) })} className="rounded p-1 text-bad hover:bg-bad-soft" aria-label="حذف العرض"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="surface-card space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900"><Users size={16} className="text-blue-mid" /> إعدادات وأرصدة نقاط الولاء</h2>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold"><input type="checkbox" checked={cycle.loyaltyConfig.enabled} onChange={(e) => persistCycle({ ...cycle, loyaltyConfig: { ...cycle.loyaltyConfig, enabled: e.target.checked } })} />مفعّل</label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="إنفاق لكل نقطة"><input type="number" min="1" value={cycle.loyaltyConfig.spendPerPoint} onChange={(e) => persistCycle({ ...cycle, loyaltyConfig: { ...cycle.loyaltyConfig, spendPerPoint: Math.max(1, Number(e.target.value) || 1) } })} className={`${inputCls} num`} /></Field>
            <Field label="قيمة النقطة"><input type="number" min="0.01" step="any" value={cycle.loyaltyConfig.pointValue} onChange={(e) => persistCycle({ ...cycle, loyaltyConfig: { ...cycle.loyaltyConfig, pointValue: Math.max(0.01, Number(e.target.value) || 1) } })} className={`${inputCls} num`} /></Field>
            <Field label="أدنى للاستبدال"><input type="number" min="1" value={cycle.loyaltyConfig.minRedeemPoints} onChange={(e) => persistCycle({ ...cycle, loyaltyConfig: { ...cycle.loyaltyConfig, minRedeemPoints: Math.max(1, Number(e.target.value) || 1) } })} className={`${inputCls} num`} /></Field>
          </div>
          {lylList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">لا توجد أرصدة نقاط ولاء بعد. اختر العميل أثناء البيع في نقطة البيع لبدء كسب واستبدال النقاط تلقائياً.</div>
          ) : (
            <div className="space-y-2 border-t border-line pt-2">{lylList.map((a) => (<div key={a.partyId} className="flex items-center justify-between rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs"><div><div className="font-bold text-navy-900">{a.partyName}</div><div className="text-[11px] text-muted">مكتسب: {a.pointsEarned} • مستبدل: {a.pointsRedeemed}</div></div><Badge tone="green">{a.pointsBalance} نقطة</Badge></div>))}</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="surface-card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900"><BarChart3 size={16} className="text-blue-mid" /> التقارير المطابقة لدفتر الأستاذ</h2>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {([["profit", "ربحية الأصناف"], ["movement", "حركة صنف"], ["suppliers", "الموردون (2101)"], ["customers", "العملاء والولاء (1121)"]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setRepTab(id)} className={`rounded-full border px-3 py-1 font-bold ${repTab === id ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-sub"}`}>{label}</button>
          ))}
        </div>
      </div>
      {repTab === "profit" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">صافي المبيعات</div><div className="num text-sm font-extrabold">{money(profitRep.totalNetRevenue)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">تكلفة المباع</div><div className="num text-sm font-extrabold">{money(profitRep.totalCogs)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">مجمل الربح</div><div className="num text-sm font-extrabold text-ok">{money(profitRep.totalGrossProfit)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">متوسط الهامش</div><div className="num text-sm font-extrabold">{profitRep.avgMarginPct}%</div></div>
          </div>
          {profitRep.rows.length === 0 ? <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">لا توجد مبيعات مرحلة بعد.</div> : (
            <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[600px] text-right text-xs"><thead className="bg-surface-2 text-[11px] font-bold text-muted"><tr><th className="px-3 py-2">الصنف</th><th className="px-3 py-2">صافي الكمية</th><th className="px-3 py-2">صافي الإيراد</th><th className="px-3 py-2">التكلفة</th><th className="px-3 py-2">الربح</th><th className="px-3 py-2">الهامش</th></tr></thead><tbody className="divide-y divide-line">{profitRep.rows.map((r) => (<tr key={r.itemCode}><td className="px-3 py-2 font-bold">{r.itemName}</td><td className="num px-3 py-2">{r.netQty} {r.unit}</td><td className="num px-3 py-2">{money(r.netRevenue)}</td><td className="num px-3 py-2">{money(r.cogs)}</td><td className={`num px-3 py-2 font-bold ${r.grossProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(r.grossProfit)}</td><td className="num px-3 py-2">{r.marginPct}%</td></tr>))}</tbody></table></div>
          )}
        </div>
      )}
      {repTab === "movement" && (
        <div className="space-y-3">
          <Field label="اختر الصنف لعرض بطاقة الحركة"><select value={effMovItemCode} onChange={(e) => setMovItemCode(e.target.value)} className={inputCls}>{activeItems.map((i) => <option key={i.code} value={i.code}>{i.name} ({i.code})</option>)}</select></Field>
          {movRows.length === 0 ? <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">لا توجد حركات مسجلة لهذا الصنف.</div> : (
            <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[600px] text-right text-xs"><thead className="bg-surface-2 text-[11px] font-bold text-muted"><tr><th className="px-3 py-2">التاريخ</th><th className="px-3 py-2">القيد</th><th className="px-3 py-2">الحركة</th><th className="px-3 py-2">الطرف</th><th className="px-3 py-2">وارد</th><th className="px-3 py-2">صادر</th><th className="px-3 py-2">الرصيد</th></tr></thead><tbody className="divide-y divide-line">{movRows.map((m, i) => (<tr key={`${m.entryNo}-${i}`}><td className="num px-3 py-2">{m.date}</td><td className="num px-3 py-2 font-mono">{m.entryNo}</td><td className="px-3 py-2 font-bold">{m.label}</td><td className="px-3 py-2 text-muted">{m.partyName}</td><td className="num px-3 py-2 text-ok">{m.qtyIn || "—"}</td><td className="num px-3 py-2 text-bad">{m.qtyOut || "—"}</td><td className="num px-3 py-2 font-extrabold">{m.runningBalance}</td></tr>))}</tbody></table></div>
          )}
        </div>
      )}
      {repTab === "suppliers" && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">إجمالي المشتريات</div><div className="num text-sm font-extrabold">{money(supRep.totalPurchased)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">مرتجعات المشتريات</div><div className="num text-sm font-extrabold">{money(supRep.totalReturns)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">صافي المستحق (2101)</div><div className="num text-sm font-extrabold text-bad">{money(supRep.totalPayable)}</div></div>
          </div>
          {supRep.rows.length === 0 ? <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">لا توجد حركات موردين بعد.</div> : (
            <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[560px] text-right text-xs"><thead className="bg-surface-2 text-[11px] font-bold text-muted"><tr><th className="px-3 py-2">المورد</th><th className="px-3 py-2">الفواتير</th><th className="px-3 py-2">المشتريات</th><th className="px-3 py-2">المرتجعات</th><th className="px-3 py-2">المدفوع</th><th className="px-3 py-2">الرصيد (2101)</th></tr></thead><tbody className="divide-y divide-line">{supRep.rows.map((r) => (<tr key={r.supplierId}><td className="px-3 py-2 font-bold">{r.supplierName}</td><td className="num px-3 py-2">{r.invoiceCount}</td><td className="num px-3 py-2">{money(r.totalPurchased)}</td><td className="num px-3 py-2">{money(r.totalReturns)}</td><td className="num px-3 py-2 text-ok">{money(r.totalPaid)}</td><td className="num px-3 py-2 font-bold text-bad">{money(r.netPayable)}</td></tr>))}</tbody></table></div>
          )}
        </div>
      )}
      {repTab === "customers" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">إجمالي المبيعات</div><div className="num text-sm font-extrabold">{money(custRep.totalSales)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">المرتجعات</div><div className="num text-sm font-extrabold">{money(custRep.totalReturns)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">ذمم العملاء (1121)</div><div className="num text-sm font-extrabold text-bad">{money(custRep.totalReceivable)}</div></div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5"><div className="text-[11px] text-muted">نقاط الولاء النشطة</div><div className="num text-sm font-extrabold text-ok">{custRep.totalLoyaltyBalance}</div></div>
          </div>
          {custRep.rows.length === 0 ? <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">لا توجد حركات عملاء أو نقاط ولاء بعد.</div> : (
            <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[600px] text-right text-xs"><thead className="bg-surface-2 text-[11px] font-bold text-muted"><tr><th className="px-3 py-2">العميل</th><th className="px-3 py-2">الفواتير</th><th className="px-3 py-2">المبيعات</th><th className="px-3 py-2">المدفوع</th><th className="px-3 py-2">الرصيد (1121)</th><th className="px-3 py-2">رصيد النقاط</th></tr></thead><tbody className="divide-y divide-line">{custRep.rows.map((r) => (<tr key={r.customerId}><td className="px-3 py-2 font-bold">{r.customerName}</td><td className="num px-3 py-2">{r.invoiceCount}</td><td className="num px-3 py-2">{money(r.totalSales)}</td><td className="num px-3 py-2 text-ok">{money(r.totalPaid)}</td><td className="num px-3 py-2 font-bold">{money(r.netReceivable)}</td><td className="num px-3 py-2 font-bold text-ok">{r.pointsBalance}</td></tr>))}</tbody></table></div>
          )}
        </div>
      )}
    </div>
  );
}
