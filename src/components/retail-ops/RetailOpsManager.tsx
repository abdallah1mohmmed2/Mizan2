"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Barcode, CakeSlice, CheckCircle2, Coins, Layers,
  Package, Percent, Pin, Plus, Scale, Scissors, Search, Sparkles, Store,
  Trash2, Truck,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar } from "@/components/shared/SectorStockAndDocsBar";
import { archiveSectorDoc } from "@/lib/print-archive";
import { applySectorStockMoves } from "@/lib/sector-inventory-bridge";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
} from "@/lib/activity-isolation";
import { localISODate, round2 } from "@/lib/format";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import {
  buildQatCycleEntryInput,
  buildWasteEntryInput,
  computeBlendSummary,
  computeDisassemblyPlan,
  computeLoyaltyPoints,
  computePromoDiscount,
  computeQatCycleSettlement,
  computeRepSettlement,
  generateInternalBarcode,
  loadRetailState,
  parseScaleBarcode,
  saveRetailState,
  type BakeryOrderRecord,
  type BlendIngredient,
  type DisassemblyCutInput,
  type QatExpenseBearer,
  type QatSettlementMode,
  type QualityMetaRecord,
  type RetailOpsState,
} from "@/lib/retail-food-ops";

type TabId = "qat" | "disassembly" | "waste" | "prices" | "barcode" | "offers" | "bakery" | "blends";

interface TabDef {
  id: TabId;
  label: string;
  icon: typeof Store;
}

const ALL_TABS: Record<TabId, TabDef> = {
  qat: { id: "qat", label: "دورة السوق والتصفية", icon: Coins },
  disassembly: { id: "disassembly", label: "التفكيك والتقطيع", icon: Scissors },
  waste: { id: "waste", label: "التالف والهالك", icon: AlertTriangle },
  prices: { id: "prices", label: "تحديث الأسعار", icon: Scale },
  barcode: { id: "barcode", label: "الباركود والأصناف السريعة", icon: Barcode },
  offers: { id: "offers", label: "العروض والولاء", icon: Percent },
  bakery: { id: "bakery", label: "المناديب والحجوزات", icon: CakeSlice },
  blends: { id: "blends", label: "الخلطات والجودة", icon: Sparkles },
};

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

const nextBarcodeFor = (code: string) =>
  generateInternalBarcode(`${code}${String(Date.now()).slice(-4)}`);

export function RetailOpsManager() {
  const {
    activeCompanyId, businessProfile, company, items, parties,
    submitEntry, updateItem, money, toast,
  } = useApp();

  const [state, setState] = useState<RetailOpsState>(() => loadRetailState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadRetailState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: RetailOpsState) => {
    setState(next);
    saveRetailState(activeCompanyId, next);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mizan-retail-ops-updated"));
    }
  };

  const visibleTabs = useMemo<TabDef[]>(() => {
    const f = businessProfile.features;
    const list: TabId[] = [];
    if (f.dailyMarketCycle) list.push("qat");
    if (f.disassembly) list.push("disassembly");
    if (f.wasteTracking) list.push("waste");
    if (f.quickPriceBoard) list.push("prices");
    if (f.barcode || businessProfile.id === "grocery" || f.scaleBarcode) list.push("barcode");
    if (f.loyaltyOffers) list.push("offers");
    if (f.repSettlement || businessProfile.id === "bakery") list.push("bakery");
    if (businessProfile.id === "spices_honey" || (f.manufacturing && f.sellByAmount && businessProfile.id !== "butchery")) {
      list.push("blends");
    }
    if (list.length === 0) {
      list.push("prices", "waste", "barcode", "offers");
    }
    return list.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "barcode");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "barcode");

  const [metaRev, setMetaRev] = useState(0);
  useEffect(() => {
    const sync = () => setMetaRev((v) => v + 1);
    window.addEventListener("mizan-item-meta-updated", sync);
    return () => window.removeEventListener("mizan-item-meta-updated", sync);
  }, []);
  const itemMeta = useMemo(() => {
    void metaRev;
    return loadAllItemMeta(activeCompanyId);
  }, [activeCompanyId, metaRev]);
  const scopedItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const hiddenOtherCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const activeItems = useMemo(() => scopedItems.filter((i) => i.active !== false), [scopedItems]);
  const suppliers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "supplier"), [parties]);

  // ---------- 1. QAT DAILY MARKET CYCLE ----------
  const [qatDate, setQatDate] = useState(localISODate);
  const [qatSupplier, setQatSupplier] = useState("");
  const [qatMode, setQatMode] = useState<QatSettlementMode>("commission");
  const [qatCommType, setQatCommType] = useState<"percent" | "fixed">("percent");
  const [qatCommVal, setQatCommVal] = useState("10");
  const [qatDirectCost, setQatDirectCost] = useState("0");
  const [qatCash, setQatCash] = useState("0");
  const [qatCredit, setQatCredit] = useState("0");
  const [qatExpenses, setQatExpenses] = useState("0");
  const [qatBearer, setQatBearer] = useState<QatExpenseBearer>("supplier");

  const qatInput = useMemo(() => ({
    date: qatDate,
    supplierName: qatSupplier.trim() || "مورد السوق",
    mode: qatMode,
    directPurchaseCost: Number(qatDirectCost) || 0,
    commissionType: qatCommType,
    commissionValue: Number(qatCommVal) || 0,
    cashSales: Number(qatCash) || 0,
    creditSales: Number(qatCredit) || 0,
    expenses: Number(qatExpenses) || 0,
    expenseBearer: qatBearer,
  }), [qatDate, qatSupplier, qatMode, qatDirectCost, qatCommType, qatCommVal, qatCash, qatCredit, qatExpenses, qatBearer]);

  const qatResult = useMemo(() => computeQatCycleSettlement(qatInput), [qatInput]);

  const handlePostQatCycle = () => {
    const entryInp = buildQatCycleEntryInput(qatInput, company.baseCurrency);
    if (!entryInp) {
      toast("warn", "أدخل مبيعات نقدية أو آجلة أكبر من صفر.");
      return;
    }
    const res = submitEntry(entryInp, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل قيد الدورة", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      qatCycles: [
        {
          id: makeId("QAT"),
          date: qatInput.date,
          supplierName: qatInput.supplierName,
          mode: qatInput.mode,
          grossSales: qatResult.grossSales,
          cashSales: qatInput.cashSales,
          creditSales: qatInput.creditSales,
          expenses: qatInput.expenses,
          commissionAmount: qatResult.commissionAmount,
          supplierDue: qatResult.supplierDue,
          traderNetProfit: qatResult.traderNetProfit,
          entryNo: res.entry?.no,
        },
        ...state.qatCycles,
      ],
    });
    setQatCash("0");
    setQatCredit("0");
    setQatExpenses("0");
    setQatDirectCost("0");
    toast("success", "تم ترحيل تصفية الدورة اليومية", `القيد رقم ${res.entry?.no ?? ""}`);
  };

  // ---------- 2. DISASSEMBLY (BUTCHERY) ----------
  const [disDate, setDisDate] = useState(localISODate);
  const [disSource, setDisSource] = useState("ذبيحة غنم بلدي");
  const [disWeight, setDisWeight] = useState("20");
  const [disUnitCost, setDisUnitCost] = useState("4500");
  const [disCuts, setDisCuts] = useState<DisassemblyCutInput[]>([
    { id: "c1", name: "لحم هبر صافي", weightKg: 10, valueWeight: 7000 },
    { id: "c2", name: "مفروم / أوصال", weightKg: 4, valueWeight: 6000 },
    { id: "c3", name: "عظم / شوربة", weightKg: 3.5, valueWeight: 2000 },
    { id: "c4", name: "كبدة وأحشاء", weightKg: 1.5, valueWeight: 5500 },
  ]);

  const disPlan = useMemo(
    () => computeDisassemblyPlan({
      inputWeightKg: Number(disWeight) || 0,
      inputUnitCost: Number(disUnitCost) || 0,
      cuts: disCuts,
    }),
    [disWeight, disUnitCost, disCuts],
  );

  const handleSaveDisassembly = () => {
    if (!disPlan.ok) {
      toast("warn", disPlan.error ?? "تحقق من أوزان التقطيع.");
      return;
    }
    const cutsSummary = disPlan.cuts.map((c) => `${c.name}: ${c.weightKg} كجم (${money(c.unitCostPerKg)}/كجم)`).join(" • ");
    persist({
      ...state,
      disassemblyLogs: [
        {
          id: makeId("DIS"),
          date: disDate,
          sourceName: disSource.trim() || "صنف رئيسي",
          inputWeightKg: disPlan.inputWeightKg,
          netOutputKg: disPlan.netOutputKg,
          wasteKg: disPlan.wasteKg,
          wastePct: disPlan.wastePct,
          totalCost: disPlan.inputTotalCost,
          cutsSummary,
        },
        ...state.disassemblyLogs,
      ],
    });
    toast("success", "تم حفظ عملية التفكيك وتوزيع التكلفة");
  };

  // ---------- 3. WASTE / SPOILAGE / STALE ----------
  const [wasteDate, setWasteDate] = useState(localISODate);
  const [wasteItemCode, setWasteItemCode] = useState("");
  const [wasteItemName, setWasteItemName] = useState("");
  const [wasteQty, setWasteQty] = useState("1");
  const [wasteUnit, setWasteUnit] = useState("كجم");
  const [wasteCost, setWasteCost] = useState("0");
  const [wasteReason, setWasteReason] = useState("تلف يومي");

  const wasteTotalLoss = round2(Math.max(0, Number(wasteQty) || 0) * Math.max(0, Number(wasteCost) || 0));
  const cumulativeWaste = useMemo(() => round2(state.wasteLogs.reduce((s, r) => s + r.totalCost, 0)), [state.wasteLogs]);

  const handlePickWasteItem = (code: string) => {
    setWasteItemCode(code);
    const it = activeItems.find((i) => i.code === code);
    if (it) {
      setWasteItemName(it.name);
      setWasteUnit(it.unit);
      setWasteCost(String(it.cost));
    }
  };

  const handlePostWaste = () => {
    const name = wasteItemName.trim();
    const qty = Number(wasteQty) || 0;
    const cost = Number(wasteCost) || 0;
    if (!name || qty <= 0 || cost <= 0) {
      toast("warn", "أدخل الصنف والكمية وتكلفة الوحدة.");
      return;
    }
    const entryInp = buildWasteEntryInput({
      date: wasteDate,
      itemName: name,
      quantity: qty,
      unit: wasteUnit.trim() || "حبة",
      unitCost: cost,
      reason: wasteReason,
      baseCurrency: company.baseCurrency,
    });
    if (!entryInp) return;
    const res = submitEntry(entryInp, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل سند التالف", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      wasteLogs: [
        {
          id: makeId("WST"),
          date: wasteDate,
          itemName: name,
          quantity: qty,
          unit: wasteUnit.trim() || "حبة",
          unitCost: cost,
          totalCost: round2(qty * cost),
          reason: wasteReason,
          entryNo: res.entry?.no,
        },
        ...state.wasteLogs,
      ],
    });
    // خصم الكمية التالفة تلقائياً من المخزون الفعلي وأرشفة محضر التالف
    const stockRes = applySectorStockMoves(items, updateItem, [
      { code: wasteItemCode || undefined, name, delta: -qty, label: `تالف: ${wasteReason}` },
    ]);
    const archived = archiveSectorDoc(activeCompanyId, {
      companyName: company.name,
      date: wasteDate,
      subjectName: name,
      refNo: res.entry?.no,
      data: {
        sector: "retail",
        docTitle: "محضر تالف وهالك مخزني",
        subtitle: "تسوية صلاحية وجودة",
        fields: [
          { label: "الصنف", value: name },
          { label: "الكمية التالفة", value: `${qty} ${wasteUnit.trim() || "حبة"}` },
          { label: "سبب التلف", value: wasteReason },
          { label: "القيد المحاسبي", value: res.entry?.no ?? "—" },
        ],
        totalLabel: "إجمالي خسارة التالف",
        totalValue: money(round2(qty * cost)),
        signatureRight: "توقيع أمين المخزن: ______________",
      },
    });
    setWasteQty("1");
    toast(
      "success",
      `تم ترحيل سند التالف (${res.entry?.no ?? ""}) وأرشفته (${archived.refNo})`,
      stockRes.updatedCount > 0 ? `تحديث المخزون: ${stockRes.summaryAr}` : undefined,
    );
  };

  // ---------- 4. QUICK MORNING PRICE BOARD ----------
  const [priceSearch, setPriceSearch] = useState("");
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const filteredPriceItems = useMemo(() => {
    const q = priceSearch.trim().toLowerCase();
    return activeItems.filter((it) => !q || it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q));
  }, [activeItems, priceSearch]);

  const changedPricesCount = useMemo(
    () => activeItems.filter((it) => {
      const d = priceDrafts[it.code];
      if (d === undefined || d === "") return false;
      const v = Number(d);
      return Number.isFinite(v) && v >= 0 && round2(v) !== round2(it.price);
    }).length,
    [activeItems, priceDrafts],
  );

  const handleSaveBatchPrices = () => {
    let updated = 0;
    for (const it of activeItems) {
      const d = priceDrafts[it.code];
      if (d === undefined || d === "") continue;
      const nextPrice = round2(Number(d));
      if (!Number.isFinite(nextPrice) || nextPrice < 0 || nextPrice === round2(it.price)) continue;
      const { sold: _s, prevSold: _ps, ...rest } = it;
      void _s; void _ps;
      const res = updateItem(it.code, { ...rest, price: nextPrice });
      if (res.ok) updated++;
    }
    if (updated > 0) {
      setPriceDrafts({});
      toast("success", `تم تحديث ${updated} صنف`, "الأسعار الجديدة مفعلة الآن في الكاشير والفواتير.");
    } else {
      toast("info", "لا توجد تغييرات لحفظها.");
    }
  };

  // ---------- 5. BARCODE & QUICK-TAP STRIP ----------
  const [scaleTest, setScaleTest] = useState("2000101015005");
  const parsedScale = useMemo(() => parseScaleBarcode(scaleTest), [scaleTest]);
  const [barcodeSearch, setBarcodeSearch] = useState("");
  const barcodeFilteredItems = useMemo(() => {
    const q = barcodeSearch.trim().toLowerCase();
    return activeItems.filter((it) => !q || it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q) || (it.barcode || "").toLowerCase().includes(q));
  }, [activeItems, barcodeSearch]);

  const handleAssignBarcode = (code: string) => {
    const it = activeItems.find((i) => i.code === code);
    if (!it) return;
    const generated = nextBarcodeFor(it.code);
    const { sold: _s, prevSold: _ps, ...rest } = it;
    void _s; void _ps;
    const res = updateItem(it.code, { ...rest, barcode: generated });
    if (res.ok) {
      toast("success", "تم توليد وتعيين باركود داخلي", `${it.name}: ${generated}`);
    }
  };

  const toggleQuickPin = (code: string) => {
    const exists = state.quickPinnedCodes.includes(code);
    if (!exists && state.quickPinnedCodes.length >= 8) {
      toast("warn", "الحد الأقصى 8 أصناف سريعة في شريط الكاشير.");
      return;
    }
    const next = exists
      ? state.quickPinnedCodes.filter((c) => c !== code)
      : [...state.quickPinnedCodes, code];
    persist({ ...state, quickPinnedCodes: next });
  };

  // ---------- 6. OFFERS & LOYALTY ----------
  const [promoType, setPromoType] = useState<"percent" | "buy_x_get_y">("buy_x_get_y");
  const [promoQty, setPromoQty] = useState("6");
  const [promoPrice, setPromoPrice] = useState("500");
  const [promoPercent, setPromoPercent] = useState("15");
  const [promoBuyX, setPromoBuyX] = useState("2");
  const [promoGetY, setPromoGetY] = useState("1");
  const [loyaltySpendUnit, setLoyaltySpendUnit] = useState("100");
  const promoResult = useMemo(
    () => computePromoDiscount({
      quantity: Number(promoQty) || 0,
      unitPrice: Number(promoPrice) || 0,
      promoType,
      percent: Number(promoPercent) || 0,
      buyX: Number(promoBuyX) || 2,
      getY: Number(promoGetY) || 1,
    }),
    [promoQty, promoPrice, promoType, promoPercent, promoBuyX, promoGetY],
  );
  const earnedPoints = useMemo(
    () => computeLoyaltyPoints(promoResult.net, Number(loyaltySpendUnit) || 100),
    [promoResult.net, loyaltySpendUnit],
  );

  // ---------- 7. BAKERY: REP SETTLEMENT & CAKE ORDERS ----------
  const [repName, setRepName] = useState("مندوب الخط الأول");
  const [repDispatch, setRepDispatch] = useState("100");
  const [repReturn, setRepReturn] = useState("8");
  const [repPrice, setRepPrice] = useState("100");
  const [repCommPct, setRepCommPct] = useState("10");
  const repResult = useMemo(
    () => computeRepSettlement({
      dispatchQty: Number(repDispatch) || 0,
      returnedQty: Number(repReturn) || 0,
      unitPrice: Number(repPrice) || 0,
      commissionPct: Number(repCommPct) || 0,
    }),
    [repDispatch, repReturn, repPrice, repCommPct],
  );

  const handleSaveRep = () => {
    if (!repName.trim() || (Number(repDispatch) || 0) <= 0) {
      toast("warn", "أدخل اسم المندوب والكمية المسلمة.");
      return;
    }
    persist({
      ...state,
      repLogs: [
        {
          id: makeId("REP"),
          date: localISODate(),
          repName: repName.trim(),
          dispatchQty: Number(repDispatch) || 0,
          returnedQty: Number(repReturn) || 0,
          soldQty: repResult.soldQty,
          netDue: repResult.netDueFromRep,
          returnPct: repResult.returnPct,
        },
        ...state.repLogs,
      ],
    });
    toast("success", "تم حفظ تصفية المندوب", `الصافي المستحق: ${money(repResult.netDueFromRep)}`);
  };

  const [orderCustomer, setOrderCustomer] = useState("");
  const [orderDesc, setOrderDesc] = useState("");
  const [orderDate, setOrderDate] = useState(localISODate);
  const [orderTime, setOrderTime] = useState("17:00");
  const [orderTotal, setOrderTotal] = useState("0");
  const [orderDeposit, setOrderDeposit] = useState("0");

  const handleSaveOrder = () => {
    if (!orderCustomer.trim() || !orderDesc.trim()) {
      toast("warn", "أدخل اسم العميل ووصف الطلب/الكيكة.");
      return;
    }
    const rec: BakeryOrderRecord = {
      id: makeId("ORD"),
      customerName: orderCustomer.trim(),
      itemDesc: orderDesc.trim(),
      deliveryDate: orderDate,
      deliveryTime: orderTime,
      totalAmount: Math.max(0, round2(Number(orderTotal) || 0)),
      deposit: Math.max(0, round2(Number(orderDeposit) || 0)),
      status: "pending",
    };
    persist({ ...state, bakeryOrders: [rec, ...state.bakeryOrders] });
    setOrderCustomer("");
    setOrderDesc("");
    setOrderTotal("0");
    setOrderDeposit("0");
    toast("success", "تم تسجيل حجز المناسبة بنجاح");
  };

  const cycleOrderStatus = (id: string) => {
    const nextOrder: Record<BakeryOrderRecord["status"], BakeryOrderRecord["status"]> = {
      pending: "ready",
      ready: "delivered",
      delivered: "pending",
    };
    persist({
      ...state,
      bakeryOrders: state.bakeryOrders.map((o) => o.id === id ? { ...o, status: nextOrder[o.status] } : o),
    });
  };

  // ---------- 8. SPICES & HONEY: BLENDS & QUALITY META ----------
  const [blendItems, setBlendItems] = useState<BlendIngredient[]>([
    { name: "هيل أخضر", grams: 250, costPerKg: 14000 },
    { name: "كمون بلدي", grams: 400, costPerKg: 4200 },
    { name: "فلفل أسود", grams: 350, costPerKg: 5800 },
  ]);
  const blendSummary = useMemo(() => computeBlendSummary(blendItems), [blendItems]);

  const [metaItemCode, setMetaItemCode] = useState("");
  const [metaGrade, setMetaGrade] = useState<QualityMetaRecord["grade"]>("ممتازة");
  const [metaSeason, setMetaSeason] = useState("موسم السدر 2026");
  const [metaOrigin, setMetaOrigin] = useState("وادي دوعن");

  const handleSaveQualityMeta = () => {
    const item = activeItems.find((i) => i.code === metaItemCode);
    const labelName = item?.name ?? (metaItemCode.trim() || "عسل / بهارات");
    const rec: QualityMetaRecord = {
      itemCode: item?.code ?? makeId("META"),
      itemName: labelName,
      grade: metaGrade,
      season: metaSeason.trim(),
      origin: metaOrigin.trim(),
    };
    const filtered = state.qualityMeta.filter((m) => m.itemCode !== rec.itemCode);
    persist({ ...state, qualityMeta: [rec, ...filtered] });
    toast("success", "تم حفظ بيانات الجودة والمنشأ");
  };

  const statusMeta: Record<BakeryOrderRecord["status"], { label: string; tone: "amber" | "blue" | "green" }> = {
    pending: { label: "قيد التجهيز", tone: "amber" },
    ready: { label: "جاهز", tone: "blue" },
    delivered: { label: "تم التسليم", tone: "green" },
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md">
              <Store size={20} />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-navy-900 sm:text-xl">
                {businessProfile.name} — أدوات التشغيل المتخصصة
              </h1>
              <p className="text-xs text-muted">
                عمليات تشغيلية يومية مرتبطة مباشرة بالقيود المحاسبية والأصناف في ميزان الذكي.
                {hiddenOtherCount > 0 && <Badge tone="blue" className="ms-2 text-[10px]">معزول · {hiddenOtherCount} مخفي</Badge>}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/pos" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
            <Store size={14} /> نقطة البيع (POS)
          </Link>
          {businessProfile.features.manufacturing && (
            <Link href="/manufacturing" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
              <Layers size={14} /> وصفات الإنتاج (BOM)
            </Link>
          )}
        </div>
      </div>

      {/* Pill Tabs */}
      <div className="overflow-x-auto pb-1">
        <div className="pill-tabs flex-nowrap">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all ${
                  active ? "pill-tab-active" : "text-sub hover:bg-surface-2 hover:text-navy-900"
                }`}
              >
                <Icon size={14} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: QAT DAILY MARKET CYCLE                                     */}
      {/* ================================================================= */}
      {currentTab === "qat" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Coins size={16} className="text-blue-mid" /> تصفية الدورة اليومية للمورد / المزارع
              </h2>
              <div className="flex gap-1 rounded-full border border-line bg-surface-2 p-0.5 text-[11px] font-bold">
                <button type="button" onClick={() => setQatMode("commission")}
                  className={`rounded-full px-2.5 py-1 ${qatMode === "commission" ? "bg-surface text-accent shadow-xs" : "text-muted"}`}>
                  عمولة / دلالة
                </button>
                <button type="button" onClick={() => setQatMode("direct")}
                  className={`rounded-full px-2.5 py-1 ${qatMode === "direct" ? "bg-surface text-accent shadow-xs" : "text-muted"}`}>
                  شراء مباشر
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="التاريخ">
                <input type="date" value={qatDate} onChange={(e) => setQatDate(e.target.value)} className={inputCls} />
              </Field>
              <Field label="المورد / المزارع (الرعوي)">
                <input
                  list="qat-suppliers-list"
                  value={qatSupplier}
                  onChange={(e) => setQatSupplier(e.target.value)}
                  placeholder="اختر أو اكتب اسم المورد"
                  className={inputCls}
                />
                <datalist id="qat-suppliers-list">
                  {suppliers.map((s) => <option key={s.id} value={s.name} />)}
                </datalist>
              </Field>

              <Field label="المبيعات النقدية">
                <input type="number" min="0" value={qatCash} onChange={(e) => setQatCash(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="المبيعات الآجلة (على الزبائن)">
                <input type="number" min="0" value={qatCredit} onChange={(e) => setQatCredit(e.target.value)} className={`${inputCls} num`} />
              </Field>

              {qatMode === "commission" ? (
                <>
                  <Field label="نوع العمولة">
                    <select value={qatCommType} onChange={(e) => setQatCommType(e.target.value as "percent" | "fixed")} className={inputCls}>
                      <option value="percent">نسبة مئوية (%)</option>
                      <option value="fixed">مبلغ ثابت</option>
                    </select>
                  </Field>
                  <Field label={qatCommType === "percent" ? "نسبة العمولة (%)" : "مبلغ العمولة"}>
                    <input type="number" min="0" value={qatCommVal} onChange={(e) => setQatCommVal(e.target.value)} className={`${inputCls} num`} />
                  </Field>
                  <Field label="المصاريف اليومية المشتركة (نقل/ضريبة/أكياس)">
                    <input type="number" min="0" value={qatExpenses} onChange={(e) => setQatExpenses(e.target.value)} className={`${inputCls} num`} />
                  </Field>
                  <Field label="تُحمّل المصاريف على">
                    <select value={qatBearer} onChange={(e) => setQatBearer(e.target.value as QatExpenseBearer)} className={inputCls}>
                      <option value="supplier">تُخصم من حق المورد</option>
                      <option value="trader">يتحملها التاجر</option>
                    </select>
                  </Field>
                </>
              ) : (
                <>
                  <Field label="تكلفة الشراء المباشر">
                    <input type="number" min="0" value={qatDirectCost} onChange={(e) => setQatDirectCost(e.target.value)} className={`${inputCls} num`} />
                  </Field>
                  <Field label="المصاريف اليومية (نقل/ضريبة/أكياس/عمال)">
                    <input type="number" min="0" value={qatExpenses} onChange={(e) => setQatExpenses(e.target.value)} className={`${inputCls} num`} />
                  </Field>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <SummaryTile label="إجمالي البيع" value={money(qatResult.grossSales)} tone="blue" />
              <SummaryTile label={qatMode === "commission" ? "العمولة (الدلالة)" : "مجمل الربح"} value={money(qatMode === "commission" ? qatResult.commissionAmount : qatResult.traderGrossProfit)} tone="indigo" />
              <SummaryTile label="صافي حق المورد" value={money(qatResult.supplierDue)} tone="amber" />
              <SummaryTile label="صافي ربح التاجر" value={money(qatResult.traderNetProfit)} tone={qatResult.traderNetProfit >= 0 ? "ok" : "bad"} />
            </div>

            <Btn variant="primary" onClick={handlePostQatCycle} className="btn-3d-primary w-full justify-center">
              <CheckCircle2 size={16} /> ترحيل القيد المحاسبي للدورة اليومية
            </Btn>
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">سجل الدورات اليومية ({state.qatCycles.length})</h3>
            {state.qatCycles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
                لم تُسجّل أي دورة سوق بعد. سيتم ترحيل كل تصفية تلقائياً إلى دفتر اليومية.
              </div>
            ) : (
              <div className="space-y-2">
                {state.qatCycles.map((c) => (
                  <div key={c.id} className="rounded-xl border border-line bg-surface-2/50 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-navy-900">{c.supplierName}</span>
                      <Badge tone={c.mode === "commission" ? "blue" : "gray"}>
                        {c.mode === "commission" ? "عمولة" : "مباشر"}
                      </Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                      <span className="num">{c.date}</span>
                      {c.entryNo && <span className="num font-bold text-accent">#{c.entryNo}</span>}
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-line pt-2 text-[11px]">
                      <div><span className="block text-muted">البيع</span><span className="num font-bold text-navy-900">{money(c.grossSales)}</span></div>
                      <div><span className="block text-muted">للمورد</span><span className="num font-bold text-warn">{money(c.supplierDue)}</span></div>
                      <div><span className="block text-muted">الربح</span><span className={`num font-bold ${c.traderNetProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(c.traderNetProfit)}</span></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: DISASSEMBLY (BUTCHERY / POULTRY / FISH)                    */}
      {/* ================================================================= */}
      {currentTab === "disassembly" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Scissors size={16} className="text-blue-mid" /> التفكيك وتقطيع الذبيحة (الإنتاج العكسي)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="التاريخ">
                <input type="date" value={disDate} onChange={(e) => setDisDate(e.target.value)} className={inputCls} />
              </Field>
              <Field label="الصنف الرئيسي / الذبيحة">
                <input value={disSource} onChange={(e) => setDisSource(e.target.value)} className={inputCls} />
              </Field>
              <Field label="الوزن الأصلي (كجم)">
                <input type="number" step="0.1" min="0.1" value={disWeight} onChange={(e) => setDisWeight(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="تكلفة الكيلو قبل التقطيع" className="sm:col-span-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input type="number" min="0" value={disUnitCost} onChange={(e) => setDisUnitCost(e.target.value)} className={`${inputCls} num max-w-[200px]`} />
                  <span className="text-xs font-bold text-sub">
                    إجمالي تكلفة الذبيحة: <span className="num text-navy-900">{money(disPlan.inputTotalCost)}</span>
                  </span>
                </div>
              </Field>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-navy-900">القطع الناتجة (توزيع التكلفة العادل حسب سعر البيع)</span>
                <button
                  type="button"
                  onClick={() => setDisCuts((prev) => [...prev, { id: makeId("c"), name: "", weightKg: 1, valueWeight: 4000 }])}
                  className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-bold text-accent hover:bg-surface-3"
                >
                  <Plus size={12} /> إضافة قطعة
                </button>
              </div>
              <div className="space-y-2">
                {disCuts.map((c, idx) => (
                  <div key={c.id} className="grid grid-cols-[1.4fr_0.7fr_0.8fr_auto] items-center gap-2 rounded-xl border border-line bg-surface-2/40 p-2">
                    <input
                      value={c.name}
                      placeholder="اسم القطعة (مثلاً: لحم هبر)"
                      onChange={(e) => setDisCuts((prev) => prev.map((r, i) => i === idx ? { ...r, name: e.target.value } : r))}
                      className={`${inputCls} h-8 text-xs`}
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={c.weightKg}
                      aria-label="الوزن بالكيلو"
                      onChange={(e) => setDisCuts((prev) => prev.map((r, i) => i === idx ? { ...r, weightKg: Number(e.target.value) || 0 } : r))}
                      className={`${inputCls} num h-8 text-xs`}
                    />
                    <input
                      type="number"
                      min="0"
                      value={c.valueWeight ?? ""}
                      placeholder="وزن سعري"
                      aria-label="الوزن السعري"
                      onChange={(e) => setDisCuts((prev) => prev.map((r, i) => i === idx ? { ...r, valueWeight: Number(e.target.value) || 0 } : r))}
                      className={`${inputCls} num h-8 text-xs`}
                    />
                    <button
                      type="button"
                      aria-label="حذف القطعة"
                      onClick={() => setDisCuts((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-lg p-1.5 text-bad hover:bg-bad-soft"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {!disPlan.ok ? (
              <div className="rounded-xl border border-bad-border bg-bad-soft p-3 text-xs font-bold text-bad">
                {disPlan.error}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <SummaryTile label="صافي القطع (كجم)" value={`${disPlan.netOutputKg} كجم`} tone="ok" />
                  <SummaryTile label="فاقد التنظيف" value={`${disPlan.wasteKg} كجم (${disPlan.wastePct}%)`} tone={disPlan.wastePct > 15 ? "bad" : "amber"} />
                  <SummaryTile label="إجمالي التكلفة" value={money(disPlan.inputTotalCost)} tone="blue" />
                </div>
                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-surface-2 text-[11px] font-bold text-muted">
                      <tr>
                        <th className="px-3 py-2">القطعة</th>
                        <th className="px-3 py-2">الوزن</th>
                        <th className="px-3 py-2">النسبة</th>
                        <th className="px-3 py-2">التكلفة/كجم</th>
                        <th className="px-3 py-2">إجمالي التكلفة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {disPlan.cuts.map((c) => (
                        <tr key={c.id}>
                          <td className="px-3 py-2 font-bold text-navy-900">{c.name}</td>
                          <td className="num px-3 py-2">{c.weightKg} كجم</td>
                          <td className="num px-3 py-2 text-muted">{c.yieldPct}%</td>
                          <td className="num px-3 py-2 font-bold text-accent">{money(c.unitCostPerKg)}</td>
                          <td className="num px-3 py-2 font-bold">{money(c.allocatedCostTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <Btn variant="primary" onClick={handleSaveDisassembly} disabled={!disPlan.ok} className="btn-3d-primary w-full justify-center">
              <CheckCircle2 size={16} /> حفظ نتيجة التفكيك في السجل
            </Btn>
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">سجل التفكيك السابق ({state.disassemblyLogs.length})</h3>
            {state.disassemblyLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
                لا توجد عمليات تقطيع مسجلة بعد.
              </div>
            ) : (
              <div className="space-y-2">
                {state.disassemblyLogs.map((d) => (
                  <div key={d.id} className="rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-navy-900">{d.sourceName}</span>
                      <span className="num text-[11px] text-muted">{d.date}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                      <Badge tone="green">صافي: {d.netOutputKg} كجم</Badge>
                      <Badge tone="amber">فاقد: {d.wasteKg} كجم ({d.wastePct}%)</Badge>
                    </div>
                    <p className="mt-1.5 text-[11px] text-sub leading-relaxed">{d.cutsSummary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: WASTE / SPOILAGE / STALE RETURNS                           */}
      {/* ================================================================= */}
      {currentTab === "waste" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1fr]">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <AlertTriangle size={16} className="text-warn" /> سند التالف والهالك / البايت
            </h2>
            <p className="text-xs text-muted">
              يُرحّل تلقائياً كقيد محاسبي متوازن: من حـ/ خسائر وتسويات المخزون (5210) إلى حـ/ المخزون السلعي (1131).
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="التاريخ">
                <input type="date" value={wasteDate} onChange={(e) => setWasteDate(e.target.value)} className={inputCls} />
              </Field>
              <Field label="اختيار صنف مسجل (اختياري)">
                <select value={wasteItemCode} onChange={(e) => handlePickWasteItem(e.target.value)} className={inputCls}>
                  <option value="">إدخال يدوي…</option>
                  {activeItems.map((i) => <option key={i.code} value={i.code}>{i.name} ({i.unit})</option>)}
                </select>
              </Field>
              <Field label="اسم الصنف التالف">
                <input value={wasteItemName} onChange={(e) => setWasteItemName(e.target.value)} placeholder="مثلاً: طماطم / خبز بايت" className={inputCls} />
              </Field>
              <Field label="السبب">
                <select value={wasteReason} onChange={(e) => setWasteReason(e.target.value)} className={inputCls}>
                  <option value="تلف يومي">تلف يومي</option>
                  <option value="منتهي الصلاحية">منتهي الصلاحية</option>
                  <option value="بايت / مرتجع">بايت / مرتجع</option>
                  <option value="هالك تقطيع">هالك تقطيع</option>
                </select>
              </Field>
              <Field label="الكمية">
                <input type="number" step="0.1" min="0.01" value={wasteQty} onChange={(e) => setWasteQty(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="الوحدة">
                <input value={wasteUnit} onChange={(e) => setWasteUnit(e.target.value)} className={inputCls} />
              </Field>
              <Field label="تكلفة الوحدة" className="sm:col-span-2">
                <div className="flex flex-wrap items-center gap-3">
                  <input type="number" min="0" value={wasteCost} onChange={(e) => setWasteCost(e.target.value)} className={`${inputCls} num max-w-[200px]`} />
                  <span className="text-xs font-bold text-bad">
                    إجمالي الخسارة: <span className="num">{money(wasteTotalLoss)}</span>
                  </span>
                </div>
              </Field>
            </div>
            <Btn variant="primary" onClick={handlePostWaste} className="btn-3d-danger w-full justify-center">
              <AlertTriangle size={16} /> تسجيل وترحيل سند التالف
            </Btn>
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-navy-900">سجل التوالف ({state.wasteLogs.length})</h3>
              <Badge tone="red">الإجمالي: {money(cumulativeWaste)}</Badge>
            </div>
            {state.wasteLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
                لا توجد سندات تالف مسجلة بعد.
              </div>
            ) : (
              <div className="space-y-2">
                {state.wasteLogs.map((w) => (
                  <div key={w.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-navy-900">{w.itemName}</div>
                      <div className="text-[11px] text-muted">
                        <span className="num">{w.quantity}</span> {w.unit} • {w.reason} • <span className="num">{w.date}</span>
                        {w.entryNo && <span className="ms-1.5 font-bold text-accent">#{w.entryNo}</span>}
                      </div>
                    </div>
                    <span className="num shrink-0 font-extrabold text-bad">{money(w.totalCost)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: QUICK MORNING PRICE BOARD                                  */}
      {/* ================================================================= */}
      {currentTab === "prices" && (
        <div className="surface-card space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Scale size={16} className="text-blue-mid" /> لوحة تحديث الأسعار اليومي السريع
              </h2>
              <p className="text-xs text-muted">عدّل أسعار البيع الصباحية دفعةً واحدة واحفظها مباشرة للكاشير.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
                <input
                  value={priceSearch}
                  onChange={(e) => setPriceSearch(e.target.value)}
                  placeholder="بحث سريع..."
                  className={`${inputCls} h-9 w-48 pr-8 text-xs`}
                />
              </div>
              <Btn variant="primary" disabled={changedPricesCount === 0} onClick={handleSaveBatchPrices} className="btn-3d-primary">
                <CheckCircle2 size={15} /> حفظ الأسعار ({changedPricesCount})
              </Btn>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-right text-xs">
              <thead className="bg-surface-2 text-[11px] font-bold text-muted">
                <tr>
                  <th className="px-3 py-2.5">الصنف</th>
                  <th className="px-3 py-2.5">الوحدة</th>
                  <th className="px-3 py-2.5">التكلفة</th>
                  <th className="px-3 py-2.5">السعر الحالي</th>
                  <th className="px-3 py-2.5">السعر الجديد</th>
                  <th className="px-3 py-2.5">الفرق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredPriceItems.map((it) => {
                  const draft = priceDrafts[it.code];
                  const nextVal = draft !== undefined && draft !== "" ? Number(draft) : it.price;
                  const delta = round2(nextVal - it.price);
                  return (
                    <tr key={it.code} className="hover:bg-surface-2/40">
                      <td className="px-3 py-2 font-bold text-navy-900">{it.name}</td>
                      <td className="px-3 py-2 text-muted">{it.unit}</td>
                      <td className="num px-3 py-2 text-muted">{money(it.cost)}</td>
                      <td className="num px-3 py-2 font-bold">{money(it.price)}</td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={draft ?? String(it.price)}
                          onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [it.code]: e.target.value }))}
                          className={`${inputCls} num h-8 w-28 text-xs font-bold`}
                        />
                      </td>
                      <td className="px-3 py-2">
                        {delta === 0 ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <Badge tone={delta > 0 ? "green" : "amber"}>
                            {delta > 0 ? `+${delta}` : delta}
                          </Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredPriceItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-muted">لا توجد أصناف مطابقة.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: BARCODE GENERATOR, SCALE TESTER & QUICK-TAP PINNING        */}
      {/* ================================================================= */}
      {currentTab === "barcode" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Scale size={16} className="text-blue-mid" /> فاحص باركود الميزان الإلكتروني
            </h2>
            <p className="text-xs text-muted">
              يدعم صيغ الميزان EAN-13 (البادئة <span className="num font-bold">20 / 22</span> للوزن بالجرام، و<span className="num font-bold">21</span> للسعر المباشر). يعمل تلقائياً داخل الكاشير.
            </p>
            <Field label="تجربة قراءة باركود ميزان">
              <input value={scaleTest} onChange={(e) => setScaleTest(e.target.value)} className={`${inputCls} num`} dir="ltr" />
            </Field>
            {parsedScale ? (
              <div className="grid grid-cols-3 gap-2">
                <SummaryTile label="كود PLU" value={parsedScale.pluCode} tone="blue" />
                <SummaryTile label="الوضع" value={parsedScale.mode === "weight" ? "وزن (كجم)" : "سعر"} tone="indigo" />
                <SummaryTile label="القيمة" value={parsedScale.mode === "weight" ? `${parsedScale.value} كجم` : money(parsedScale.value)} tone="ok" />
              </div>
            ) : (
              <div className="rounded-xl border border-warn-border bg-warn-soft p-3 text-xs text-warn">
                أدخل باركود EAN-13 مكوناً من 13 رقماً يبدأ بـ 20 أو 21 أو 22.
              </div>
            )}
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                  <Barcode size={16} className="text-blue-mid" /> توليد الباركود + شريط الأصناف السريعة
                </h2>
                <p className="text-[11px] text-muted">ثبّت حتى 8 أصناف لتظهر كأزرار لمس سريعة أعلى الكاشير ({state.quickPinnedCodes.length}/8).</p>
              </div>
              <input
                value={barcodeSearch}
                onChange={(e) => setBarcodeSearch(e.target.value)}
                placeholder="بحث صنف..."
                className={`${inputCls} h-8 w-40 text-xs`}
              />
            </div>

            <div className="max-h-96 space-y-1.5 overflow-y-auto scroll-thin pe-1">
              {barcodeFilteredItems.map((it) => {
                const pinned = state.quickPinnedCodes.includes(it.code);
                return (
                  <div key={it.code} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-navy-900">{it.name}</div>
                      <div className="num text-[11px] text-muted">{it.barcode ? `باركود: ${it.barcode}` : "بدون باركود"}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAssignBarcode(it.code)}
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-[11px] font-bold text-sub hover:border-accent hover:text-accent"
                      >
                        <Barcode size={12} /> {it.barcode ? "إعادة توليد" : "توليد باركود"}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleQuickPin(it.code)}
                        className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition ${
                          pinned
                            ? "bg-gradient-to-l from-blue-600 to-indigo-600 text-white shadow-xs"
                            : "border border-line bg-surface text-sub hover:text-navy-900"
                        }`}
                      >
                        <Pin size={12} /> {pinned ? "مثبّت" : "تثبيت سريع"}
                      </button>
                    </div>
                  </div>
                );
              })}
              {barcodeFilteredItems.length === 0 && (
                <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
                  أضف أصنافاً من قسم المخزون لتوليد الباركود وتثبيت الأصناف السريعة.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 6: PROMOTIONAL OFFERS & LOYALTY POINTS                        */}
      {/* ================================================================= */}
      {currentTab === "offers" && (
        <div className="surface-card space-y-4 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Percent size={16} className="text-blue-mid" /> حاسبة العروض الترويجية ونقاط الولاء
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="نوع العرض">
              <select value={promoType} onChange={(e) => setPromoType(e.target.value as "percent" | "buy_x_get_y")} className={inputCls}>
                <option value="buy_x_get_y">اشترِ X واحصل على Y مجاناً</option>
                <option value="percent">خصم نسبة مئوية (%)</option>
              </select>
            </Field>
            <Field label="الكمية">
              <input type="number" min="1" value={promoQty} onChange={(e) => setPromoQty(e.target.value)} className={`${inputCls} num`} />
            </Field>
            <Field label="سعر الوحدة">
              <input type="number" min="0" value={promoPrice} onChange={(e) => setPromoPrice(e.target.value)} className={`${inputCls} num`} />
            </Field>
            {promoType === "percent" ? (
              <Field label="نسبة الخصم (%)">
                <input type="number" min="0" max="100" value={promoPercent} onChange={(e) => setPromoPercent(e.target.value)} className={`${inputCls} num`} />
              </Field>
            ) : (
              <>
                <Field label="اشترِ (X)">
                  <input type="number" min="1" value={promoBuyX} onChange={(e) => setPromoBuyX(e.target.value)} className={`${inputCls} num`} />
                </Field>
                <Field label="مجاني (Y)">
                  <input type="number" min="1" value={promoGetY} onChange={(e) => setPromoGetY(e.target.value)} className={`${inputCls} num`} />
                </Field>
              </>
            )}
            <Field label="مبلغ كل نقطة ولاء">
              <input type="number" min="1" value={loyaltySpendUnit} onChange={(e) => setLoyaltySpendUnit(e.target.value)} className={`${inputCls} num`} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryTile label="الإجمالي قبل العرض" value={money(promoResult.gross)} tone="blue" />
            <SummaryTile label={promoType === "buy_x_get_y" ? `الخصم (${promoResult.freeQty} مجاناً)` : "قيمة الخصم"} value={money(promoResult.discount)} tone="amber" />
            <SummaryTile label="الصافي للدفع" value={money(promoResult.net)} tone="ok" />
            <SummaryTile label="نقاط الولاء المكتسبة" value={`${earnedPoints} نقطة`} tone="indigo" />
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 7: BAKERY REP SETTLEMENT & CAKE ORDERS                        */}
      {/* ================================================================= */}
      {currentTab === "bakery" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Truck size={16} className="text-blue-mid" /> حسابات الموزعين والمناديب
              </h2>
              <Link href="/manufacturing" className="inline-flex items-center gap-1 text-[11px] font-bold text-accent hover:underline">
                وصفات الإنتاج (BOM) <ArrowLeft size={12} />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="اسم المندوب" className="col-span-2">
                <input value={repName} onChange={(e) => setRepName(e.target.value)} className={inputCls} />
              </Field>
              <Field label="الكمية المسلمة صباحاً">
                <input type="number" min="0" value={repDispatch} onChange={(e) => setRepDispatch(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="البايت / المرتجع مساءً">
                <input type="number" min="0" value={repReturn} onChange={(e) => setRepReturn(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="سعر الوحدة">
                <input type="number" min="0" value={repPrice} onChange={(e) => setRepPrice(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="نسبة عمولة المندوب (%)">
                <input type="number" min="0" max="100" value={repCommPct} onChange={(e) => setRepCommPct(e.target.value)} className={`${inputCls} num`} />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <SummaryTile label="المباع الصافي" value={`${repResult.soldQty}`} tone="blue" />
              <SummaryTile label="العمولة" value={money(repResult.commissionAmount)} tone="amber" />
              <SummaryTile label="المستحق من المندوب" value={money(repResult.netDueFromRep)} tone="ok" />
            </div>
            <Btn variant="primary" onClick={handleSaveRep} className="btn-3d-primary w-full justify-center">
              <CheckCircle2 size={15} /> حفظ تصفية المندوب
            </Btn>
            {state.repLogs.length > 0 && (
              <div className="space-y-1.5 border-t border-line pt-3">
                {state.repLogs.slice(0, 5).map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-xl bg-surface-2/60 px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-navy-900">{r.repName}</span>
                      <span className="ms-2 text-[11px] text-muted">مباع: {r.soldQty} • بايت: {r.returnedQty} ({r.returnPct}%)</span>
                    </div>
                    <span className="num font-extrabold text-ok">{money(r.netDue)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <CakeSlice size={16} className="text-blue-mid" /> حجوزات الكيك والمناسبات
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="اسم العميل">
                <input value={orderCustomer} onChange={(e) => setOrderCustomer(e.target.value)} className={inputCls} />
              </Field>
              <Field label="وصف الطلب / المقاس">
                <input value={orderDesc} onChange={(e) => setOrderDesc(e.target.value)} placeholder="كيكة مناسبات 3 أدوار" className={inputCls} />
              </Field>
              <Field label="تاريخ التسليم">
                <input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className={inputCls} />
              </Field>
              <Field label="وقت التسليم">
                <input type="time" value={orderTime} onChange={(e) => setOrderTime(e.target.value)} className={inputCls} />
              </Field>
              <Field label="الإجمالي">
                <input type="number" min="0" value={orderTotal} onChange={(e) => setOrderTotal(e.target.value)} className={`${inputCls} num`} />
              </Field>
              <Field label="العربون المدفوع">
                <input type="number" min="0" value={orderDeposit} onChange={(e) => setOrderDeposit(e.target.value)} className={`${inputCls} num`} />
              </Field>
            </div>
            <Btn variant="primary" onClick={handleSaveOrder} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> إضافة حجز جديد
            </Btn>
            <div className="space-y-2 border-t border-line pt-3">
              {state.bakeryOrders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
                  لا توجد حجوزات قادمة حالياً.
                </div>
              ) : (
                state.bakeryOrders.map((o) => {
                  const st = statusMeta[o.status];
                  const remaining = round2(Math.max(0, o.totalAmount - o.deposit));
                  return (
                    <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-navy-900">{o.customerName} — {o.itemDesc}</div>
                        <div className="num text-[11px] text-muted">
                          {o.deliveryDate} ({o.deliveryTime}) • المتبقي: {money(remaining)}
                        </div>
                      </div>
                      <button type="button" onClick={() => cycleOrderStatus(o.id)} className="shrink-0">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 8: SPICES & HONEY BLENDS + QUALITY/ORIGIN META                */}
      {/* ================================================================= */}
      {currentTab === "blends" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Sparkles size={16} className="text-blue-mid" /> حاسبة الخلطات المركبة
              </h2>
              <button
                type="button"
                onClick={() => setBlendItems((prev) => [...prev, { name: "", grams: 100, costPerKg: 3000 }])}
                className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-bold text-accent"
              >
                <Plus size={12} /> مكوّن
              </button>
            </div>
            <div className="space-y-2">
              {blendItems.map((b, idx) => (
                <div key={idx} className="grid grid-cols-[1.4fr_0.8fr_0.9fr_auto] items-center gap-2 rounded-xl border border-line bg-surface-2/40 p-2">
                  <input value={b.name} placeholder="المكون" onChange={(e) => setBlendItems((p) => p.map((r, i) => i === idx ? { ...r, name: e.target.value } : r))} className={`${inputCls} h-8 text-xs`} />
                  <input type="number" min="0" value={b.grams} placeholder="جرام" onChange={(e) => setBlendItems((p) => p.map((r, i) => i === idx ? { ...r, grams: Number(e.target.value) || 0 } : r))} className={`${inputCls} num h-8 text-xs`} />
                  <input type="number" min="0" value={b.costPerKg} placeholder="تكلفة/كجم" onChange={(e) => setBlendItems((p) => p.map((r, i) => i === idx ? { ...r, costPerKg: Number(e.target.value) || 0 } : r))} className={`${inputCls} num h-8 text-xs`} />
                  <button type="button" onClick={() => setBlendItems((p) => p.filter((_, i) => i !== idx))} className="p-1 text-bad"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <SummaryTile label="الوزن الكلي" value={`${blendSummary.totalGrams} جم`} tone="blue" />
              <SummaryTile label="تكلفة الخلطة" value={money(blendSummary.totalCost)} tone="amber" />
              <SummaryTile label="تكلفة الكيلو" value={money(blendSummary.costPerKg)} tone="ok" />
              <SummaryTile label="تكلفة 100 جم" value={money(blendSummary.costPer100g)} tone="indigo" />
            </div>
          </div>

          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Package size={16} className="text-blue-mid" /> سجل الجودة والموسم والمنشأ
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الصنف">
                <select value={metaItemCode} onChange={(e) => setMetaItemCode(e.target.value)} className={inputCls}>
                  <option value="">عسل / بهارات جديدة</option>
                  {activeItems.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}
                </select>
              </Field>
              <Field label="الدرجة">
                <select value={metaGrade} onChange={(e) => setMetaGrade(e.target.value as QualityMetaRecord["grade"])} className={inputCls}>
                  <option value="ممتازة">ممتازة</option>
                  <option value="أولى">أولى</option>
                  <option value="ثانية">ثانية</option>
                </select>
              </Field>
              <Field label="الموسم">
                <input value={metaSeason} onChange={(e) => setMetaSeason(e.target.value)} className={inputCls} />
              </Field>
              <Field label="المنحل / بلد المنشأ">
                <input value={metaOrigin} onChange={(e) => setMetaOrigin(e.target.value)} className={inputCls} />
              </Field>
            </div>
            <Btn variant="primary" onClick={handleSaveQualityMeta} className="btn-3d-primary w-full justify-center">
              <CheckCircle2 size={15} /> حفظ بطاقة الجودة والمنشأ
            </Btn>
            {state.qualityMeta.length > 0 && (
              <div className="space-y-2 border-t border-line pt-3">
                {state.qualityMeta.map((m) => (
                  <div key={m.itemCode} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                    <div>
                      <div className="font-bold text-navy-900">{m.itemName}</div>
                      <div className="text-[11px] text-muted">{m.origin} • {m.season}</div>
                    </div>
                    <Badge tone={m.grade === "ممتازة" ? "green" : "blue"}>{m.grade}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <SectorStockAndDocsBar sector="retail" title="أرشيف محاضر التصفية والتالف وحجوزات المخابز" />
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "blue" | "indigo" | "ok" | "amber" | "bad";
}) {
  const colors = {
    blue: "from-blue-500/10 to-cyan-500/5 border-blue-500/20 text-blue-700",
    indigo: "from-indigo-500/10 to-purple-500/5 border-indigo-500/20 text-indigo-700",
    ok: "from-emerald-500/10 to-teal-500/5 border-emerald-500/20 text-emerald-700",
    amber: "from-amber-500/10 to-orange-500/5 border-amber-500/20 text-amber-700",
    bad: "from-rose-500/10 to-pink-500/5 border-rose-500/20 text-rose-700",
  };
  return (
    <div className={`rounded-2xl border bg-gradient-to-br p-3 ${colors[tone]}`}>
      <div className="text-[11px] font-bold opacity-80">{label}</div>
      <div className="num mt-1 truncate text-sm font-extrabold sm:text-base">{value}</div>
    </div>
  );
}
