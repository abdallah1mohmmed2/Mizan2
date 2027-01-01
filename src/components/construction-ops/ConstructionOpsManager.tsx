"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Blocks, CheckCircle2, ChevronLeft, ChevronRight, FileSpreadsheet,
  Hammer, HardHat, Layers, Package, Paintbrush, Plus, Printer, RotateCcw, Ruler,
  Search, ShoppingCart, Trash2, Truck, Undo2, Users, Wallet, Wrench,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { PendingOpsReconcileBar } from "@/components/ui/PendingOpsReconcileBar";
import {
  cancelPendingOp,
  executeTwoPhaseOp,
  loadPendingOps,
  makeOpKey,
  reconcilePendingOp,
  type PendingOpRecord,
} from "@/lib/op-tx";
import { localISODate, round2, type CurCode } from "@/lib/format";
import { buildProgressMaterialDeductionEntry } from "@/lib/sector-deep-links";
import { appendPrintArchiveEntry } from "@/lib/print-archive";
import { applySectorStockMoves } from "@/lib/sector-inventory-bridge";
import { PrintArchiveSection } from "@/components/shared/PrintArchiveSection";
import { CertificateMaterialsModal } from "./CertificateMaterialsModal";
import {
  BuildingMaterialsProPanel,
  CeramicProPanel,
  ContractingProPanel,
  PlumbingPaintProPanel,
  WorkshopProPanel,
  openHtmlPrintPreview,
} from "./ConstructionProPanels";
import {
  DRIVER_PAY_LABELS,
  VEHICLE_EXPENSE_LABELS,
  WORKSHOP_STAGE_LABELS,
  buildBreakageEntryInput,
  buildSurplusReturnEntryInput,
  buildTripRevenueEntryInput,
  buildVehicleExpenseEntryInput,
  checkShadeMismatch,
  computeCeramicCartonOrder,
  computeDriverWage,
  computeEngineerCustodyBalance,
  computePaintTintTotal,
  computePartialDeliveryBalance,
  computeProgressCertificate,
  computeProjectVariance,
  computeTechInvoiceSummary,
  computeVehicleProfitSummary,
  computeWorkshopDimensionJob,
  loadConstructionState,
  saveConstructionState,
  type ConstructionOpsState,
  type DimensionCalcMode,
  type DriverPayMode,
  type MaterialUnit,
  type VehicleExpenseRecord,
  type WorkshopCraftType,
  type WorkshopStage,
} from "@/lib/construction-ops";
import {
  buildCustodyExpenseEntry,
  buildCustodyStatementHtml,
  buildDispatchSlipHtml,
  buildIpcCertificateHtml,
  buildPaintLabelHtml,
  buildPrepaidAdvanceEntry,
  buildProgressCertificateEntry,
  buildWorkshopDepositEntry,
  buildWorkshopJobSheetHtml,
  buildWorkshopQuoteReceiptHtml,
  deductCartonsFromLot,
  loadConstructionProState,
  summarizeBuildingMaterialsOps,
} from "@/lib/construction-pro-suite";

type TabId = "materials" | "plumbing_paint" | "workshop" | "ceramic" | "contracting";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof HardHat; desc: string }> = {
  materials: {
    id: "materials",
    label: "القلابات والتسليم الجزئي",
    icon: Truck,
    desc: "توزيع القلابات، أجور السائقين والميزان، التسليم بالدفعات، وحسابات الكسارات والموردين.",
  },
  plumbing_paint: {
    id: "plumbing_paint",
    label: "الألوان والفنيون والمرتجعات",
    icon: Paintbrush,
    desc: "خلط الدهانات وحفظ الأكواد، ملصقات العلب، فواتير وعمولات الفنيين، ومحوّل الوحدات.",
  },
  workshop: {
    id: "workshop",
    label: "التمتير وأوامر الورشة",
    icon: Ruler,
    desc: "معاينة المقاسات 2D، لوحة مراحل الورشة (Kanban)، محسّن قص الأعواد 1D، وسجل الفضلات.",
  },
  ceramic: {
    id: "ceramic",
    label: "الكراتين والطبعة والكسر",
    icon: Layers,
    desc: "إدارة الطبعات والعيار، حاسبة غرف متعددة، سندات الكسر، العينات المعارة، وأوامر القص.",
  },
  contracting: {
    id: "contracting",
    label: "المشاريع والمستخلصات والعهد",
    icon: HardHat,
    desc: "المشاريع، جدول الكميات BOQ، المستخلصات وضمان الأعمال، أوامر التغيير، مقاولو الباطن، ويومية الموقع.",
  },
};

const MATERIAL_UNITS: MaterialUnit[] = ["رد", "قلاب", "متر مكعب", "كيس", "طن", "ألف بلكة", "سيخ"];
const STAGES_ORDER: WorkshopStage[] = ["measure", "cutting", "assembly", "finishing", "ready", "delivered"];
const CRAFT_LABELS: Record<WorkshopCraftType, string> = {
  aluminum: "ألمنيوم وزجاج",
  welding: "حدادة وأعمال معدنية",
  carpentry: "نجارة وأخشاب",
};

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function ConstructionOpsManager() {
  const { activeCompanyId, businessProfile, company, entries, items, parties, updateItem, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);
  const customerParties = useMemo(
    () => parties.filter((p) => p.kind === "customer" && p.active !== false),
    [parties],
  );
  const supplierParties = useMemo(
    () => parties.filter((p) => p.kind === "supplier" && p.active !== false),
    [parties],
  );
  const [proRev, setProRev] = useState(0);

  const [state, setState] = useState<ConstructionOpsState>(() => loadConstructionState(activeCompanyId));
  const [pendingOps, setPendingOps] = useState<PendingOpRecord[]>(() =>
    loadPendingOps(activeCompanyId).filter((op) => op.module === "construction"),
  );
  const refreshPendingOps = () => {
    setPendingOps(loadPendingOps(activeCompanyId).filter((op) => op.module === "construction"));
  };
  useEffect(() => {
    const t = window.setTimeout(() => {
      setState(loadConstructionState(activeCompanyId));
      refreshPendingOps();
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompanyId]);

  const persist = (next: ConstructionOpsState): boolean => {
    const ok = saveConstructionState(activeCompanyId, next);
    if (ok) setState(next);
    else toast("error", "تعذر حفظ بيانات البناء محلياً (قد تكون مساحة التخزين ممتلئة).");
    return ok;
  };

  const applyPendingConstructionRecord = (op: PendingOpRecord): boolean => {
    const payload = op.payload as { kind?: string; record?: Record<string, unknown> } | undefined;
    if (!payload?.kind || !payload.record) return true;
    const recId = String(payload.record.id || "");
    if (payload.kind === "trip") {
      if (state.trips.some((r) => r.id === recId)) return true;
      return persist({ ...state, trips: [payload.record as unknown as ConstructionOpsState["trips"][number], ...state.trips] });
    }
    if (payload.kind === "vehicle_expense") {
      if (state.vehicleExpenses.some((r) => r.id === recId)) return true;
      return persist({ ...state, vehicleExpenses: [payload.record as unknown as ConstructionOpsState["vehicleExpenses"][number], ...state.vehicleExpenses] });
    }
    if (payload.kind === "prepaid_order") {
      if (state.prepaidOrders.some((r) => r.id === recId)) return true;
      return persist({ ...state, prepaidOrders: [payload.record as unknown as ConstructionOpsState["prepaidOrders"][number], ...state.prepaidOrders] });
    }
    return true;
  };

  const handleReconcilePending = (op: PendingOpRecord) => {
    const res = reconcilePendingOp({
      scopeId: activeCompanyId,
      op,
      entries,
      retrySubmitEntry: submitEntry,
      applyFinal: (_entry, pending) => applyPendingConstructionRecord(pending),
    });
    refreshPendingOps();
    if (!res.ok) {
      toast(res.phase === "cleanup_failed" ? "warn" : "error", res.error);
      return;
    }
    toast(
      "success",
      res.reposted
        ? `تم ترحيل القيد (#${res.matchedEntry.no}) واستكمال السجل بنجاح.`
        : `تمت المصالحة واستكمال السجل دون تكرار القيد (#${res.matchedEntry.no}).`,
    );
  };

  const handleCancelPending = (op: PendingOpRecord, reason: string) => {
    const res = cancelPendingOp({ scopeId: activeCompanyId, op, entries, reason });
    refreshPendingOps();
    if (!res.ok) {
      toast("error", res.error);
      return;
    }
    toast("info", "تم إلغاء العملية غير المرحّلة وتوثيق السبب في السجل.");
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.materialsTripsPartial || businessProfile.id === "building_materials") ids.push("materials");
    if (f.plumbingPaintTint || businessProfile.id === "plumbing_paint") ids.push("plumbing_paint");
    if (f.workshopDimensionsJobs || businessProfile.id === "aluminum_carpentry") ids.push("workshop");
    if (f.ceramicCartonsShade || businessProfile.id === "marble_ceramic_glass") ids.push("ceramic");
    if (f.contractingBoqCustody || businessProfile.id === "contracting") ids.push("contracting");
    if (ids.length === 0) ids.push("materials", "plumbing_paint", "workshop", "ceramic", "contracting");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "materials");
  const [printVoucherOrdId, setPrintVoucherOrdId] = useState<string | null>(null);
  const [deductCertId, setDeductCertId] = useState<string | null>(null);
  const [deductedCostByCert, setDeductedCostByCert] = useState<Record<string, number>>({});
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "materials");
  const activeTabMeta = ALL_TABS[currentTab];

  // Show contextual header buttons ONLY when appropriate for the activity
  const showHeaderMetering =
    businessProfile.id === "aluminum_carpentry" || businessProfile.id === "marble_ceramic_glass";
  const showHeaderCostCenters = businessProfile.id === "contracting";
  const showHeaderQuotes = Boolean(businessProfile.features.quotes);

  // ---------- 1. BUILDING MATERIALS ----------
  const [trPlate, setTrPlate] = useState("");
  const [trDriver, setTrDriver] = useState("");
  const [trMaterial, setTrMaterial] = useState("رمل ناعم (نيس)");
  const [trUnit, setTrUnit] = useState<MaterialUnit>("رد");
  const [trQty, setTrQty] = useState("1");
  const [trZone, setTrZone] = useState("");
  const [trRev, setTrRev] = useState("");
  const [trCur, setTrCur] = useState<CurCode>("YER");
  const [trPayMode, setTrPayMode] = useState<DriverPayMode>("per_trip");
  const [trDriverRate, setTrDriverRate] = useState("8000");
  const [trEntryPay, setTrEntryPay] = useState<"cash" | "credit">("cash");
  const [trPartyId, setTrPartyId] = useState("");

  const [vePlate, setVePlate] = useState("");
  const [veCat, setVeCat] = useState<VehicleExpenseRecord["category"]>("diesel");
  const [veDesc, setVeDesc] = useState("");
  const [veAmt, setVeAmt] = useState("");

  const [poCustomer, setPoCustomer] = useState("");
  const [poMaterial, setPoMaterial] = useState("إسمنت");
  const [poUnit, setPoUnit] = useState<MaterialUnit>("كيس");
  const [poQty, setPoQty] = useState("100");
  const [poCur, setPoCur] = useState<CurCode>("YER");
  const [poPaid, setPoPaid] = useState("");
  const [deliverQtyMap, setDeliverQtyMap] = useState<Record<string, string>>({});
  const [deliverPlateMap, setDeliverPlateMap] = useState<Record<string, string>>({});
  const [tripPlateFilter, setTripPlateFilter] = useState("");
  const [poStatusFilter, setPoStatusFilter] = useState<"all" | "open" | "done">("all");

  const fmtTripCur = (amount: number, cur?: CurCode) =>
    !cur || cur === company.baseCurrency
      ? money(amount)
      : `${round2(amount).toLocaleString("en-US")} ${cur}`;

  const uniquePlates = useMemo(() => {
    const s = new Set<string>();
    state.trips.forEach((t) => s.add(t.plateNo));
    state.vehicleExpenses.forEach((e) => s.add(e.plateNo));
    return Array.from(s);
  }, [state.trips, state.vehicleExpenses]);

  const filteredTrips = useMemo(() => {
    const q = tripPlateFilter.trim().toLowerCase();
    if (!q) return state.trips;
    return state.trips.filter(
      (t) =>
        t.plateNo.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.material.toLowerCase().includes(q) ||
        t.zoneOrDistance.toLowerCase().includes(q),
    );
  }, [state.trips, tripPlateFilter]);

  const filteredPrepaidOrders = useMemo(() => {
    if (poStatusFilter === "all") return state.prepaidOrders;
    return state.prepaidOrders.filter((ord) => {
      const done = computePartialDeliveryBalance(ord).completed;
      return poStatusFilter === "done" ? done : !done;
    });
  }, [state.prepaidOrders, poStatusFilter]);

  const materialsSummary = useMemo(() => {
    void proRev;
    return summarizeBuildingMaterialsOps(state, loadConstructionProState(activeCompanyId));
  }, [state, activeCompanyId, proRev]);

  const addTrip = (postEntry: boolean) => {
    const rev = Number(trRev) || 0;
    if (!trPlate.trim() || rev <= 0) { toast("warn", "أدخل رقم اللوحة وقيمة النقلة."); return; }
    if (postEntry && trEntryPay === "credit" && !trPartyId) {
      toast("warn", "اختر العميل/المقاول المسجل لترحيل النقلة بالآجل.");
      return;
    }
    const wage = computeDriverWage({ mode: trPayMode, rate: Number(trDriverRate) || 0, tripRevenue: rev, tripsCount: 1 });
    const rec = {
      id: makeId("TR"),
      date: today,
      plateNo: trPlate.trim(),
      driverName: trDriver.trim() || "سائق المطرح",
      material: trMaterial.trim() || "مواد بناء",
      unit: trUnit,
      qty: Math.max(0.1, Number(trQty) || 1),
      zoneOrDistance: trZone.trim() || "—",
      tripRevenue: rev,
      currency: trCur,
      driverPayMode: trPayMode,
      driverRate: Number(trDriverRate) || 0,
      driverWage: wage,
    };
    if (!postEntry) {
      if (!persist({ ...state, trips: [rec, ...state.trips] })) return;
      toast("success", "تم حفظ النقلة في سجل الآلية.");
      setTrDriver("");
      setTrRev("");
      return;
    }
    const entry = buildTripRevenueEntryInput({
      date: today,
      desc: `نقلة ${rec.material} (${rec.plateNo}) - ${rec.zoneOrDistance}`,
      amount: rev,
      paymentMode: trEntryPay,
      partyId: trEntryPay === "credit" ? trPartyId : undefined,
      cur: trCur,
    });
    const opRes = executeTwoPhaseOp({
      scopeId: activeCompanyId,
      opKey: makeOpKey("construction", "trip", rec.id),
      module: "construction",
      kind: "trip",
      label: `نقلة ${rec.material} — ${rec.plateNo}`,
      amount: rev,
      payload: { kind: "trip", record: rec },
      entryInput: entry,
      entries,
      submitEntry,
      persistFinal: () => persist({ ...state, trips: [rec, ...state.trips] }),
    });
    refreshPendingOps();
    if (!opRes.ok) {
      if (opRes.phase === "pending_save_failed") toast("error", "تم إيقاف النقلة قبل الترحيل", opRes.error);
      else if (opRes.phase === "journal_failed") toast("error", opRes.errors[0] || "تعذر ترحيل القيد");
      else toast("error", `تم ترحيل قيد النقلة #${opRes.entry.no} وبانتظار المصالحة`, opRes.error);
      return;
    }
    if (opRes.phase === "committed_cleanup_failed") toast("warn", `تم تسجيل النقلة والقيد #${opRes.entry.no}`, opRes.warning);
    else toast("success", `تم تسجيل النقلة وترحيل القيد #${opRes.entry.no}`);
    setTrDriver("");
    setTrRev("");
  };

  const addVehicleExpense = (postEntry: boolean) => {
    const amt = Number(veAmt) || 0;
    if (!vePlate.trim() || amt <= 0) { toast("warn", "أدخل رقم اللوحة والمبلغ."); return; }
    const desc = veDesc.trim() || VEHICLE_EXPENSE_LABELS[veCat];
    const rec = { id: makeId("VE"), date: today, plateNo: vePlate.trim(), category: veCat, desc, amount: amt };
    if (!postEntry) {
      if (!persist({ ...state, vehicleExpenses: [rec, ...state.vehicleExpenses] })) return;
      toast("success", "تم تسجيل مصروف الآلية في السجل فقط.");
      setVeDesc("");
      setVeAmt("");
      return;
    }
    const opRes = executeTwoPhaseOp({
      scopeId: activeCompanyId,
      opKey: makeOpKey("construction", "vehicle_expense", rec.id),
      module: "construction",
      kind: "vehicle_expense",
      label: `مصروف آلية — ${rec.plateNo}`,
      amount: amt,
      payload: { kind: "vehicle_expense", record: rec },
      entryInput: buildVehicleExpenseEntryInput({
        date: today,
        plateNo: rec.plateNo,
        category: veCat,
        desc: veDesc.trim() || undefined,
        amount: amt,
        cur: company.baseCurrency,
      }),
      entries,
      submitEntry,
      persistFinal: () => persist({ ...state, vehicleExpenses: [rec, ...state.vehicleExpenses] }),
    });
    refreshPendingOps();
    if (!opRes.ok) {
      if (opRes.phase === "pending_save_failed") toast("error", "تم إيقاف المصروف قبل الترحيل", opRes.error);
      else if (opRes.phase === "journal_failed") toast("error", opRes.errors[0] || "تعذر ترحيل قيد مصروف الآلية.");
      else toast("error", `تم ترحيل قيد المصروف #${opRes.entry.no} وبانتظار المصالحة`, opRes.error);
      return;
    }
    if (opRes.phase === "committed_cleanup_failed") toast("warn", `تم تسجيل المصروف والقيد #${opRes.entry.no}`, opRes.warning);
    else toast("success", `تم تسجيل مصروف الآلية وترحيل القيد #${opRes.entry.no}`);
    setVeDesc("");
    setVeAmt("");
  };

  const addPrepaidOrder = (postAdvance: boolean) => {
    const qty = Number(poQty) || 0;
    const paid = Number(poPaid) || 0;
    if (!poCustomer.trim() || qty <= 0) { toast("warn", "أدخل اسم العميل والكمية المدفوعة."); return; }
    const rec = {
      id: makeId("PO"),
      date: today,
      customerName: poCustomer.trim(),
      material: poMaterial.trim() || "إسمنت",
      unit: poUnit,
      totalQtyPaid: qty,
      deliveredQty: 0,
      currency: poCur,
      totalAmountPaid: paid,
      deliveries: [],
    };
    if (!(postAdvance && paid > 0)) {
      if (!persist({ ...state, prepaidOrders: [rec, ...state.prepaidOrders] })) return;
      toast("success", "تم تسجيل رصيد تسليم جزئي جديد للعميل.");
      setPoCustomer("");
      setPoPaid("");
      return;
    }
    const opRes = executeTwoPhaseOp({
      scopeId: activeCompanyId,
      opKey: makeOpKey("construction", "prepaid_order", rec.id),
      module: "construction",
      kind: "prepaid_order",
      label: `دفعة مقدمة — ${rec.customerName}`,
      amount: paid,
      payload: { kind: "prepaid_order", record: rec },
      entryInput: buildPrepaidAdvanceEntry({
        date: today,
        customerName: rec.customerName,
        material: poMaterial.trim() || "مواد بناء",
        amount: paid,
        cur: poCur,
      }),
      entries,
      submitEntry,
      persistFinal: () => persist({ ...state, prepaidOrders: [rec, ...state.prepaidOrders] }),
    });
    refreshPendingOps();
    if (!opRes.ok) {
      if (opRes.phase === "pending_save_failed") toast("error", "تم إيقاف الدفعة المقدمة قبل الترحيل", opRes.error);
      else if (opRes.phase === "journal_failed") toast("error", opRes.errors[0] || "تعذر ترحيل قيد الدفعة المقدمة.");
      else toast("error", `تم ترحيل قيد الدفعة المقدمة #${opRes.entry.no} وبانتظار المصالحة`, opRes.error);
      return;
    }
    if (opRes.phase === "committed_cleanup_failed") toast("warn", `تم تسجيل الرصيد والقيد #${opRes.entry.no}`, opRes.warning);
    else toast("success", `تم تسجيل الرصيد وترحيل قيد الدفعة المقدمة #${opRes.entry.no}`);
    setPoCustomer("");
    setPoPaid("");
  };

  const withdrawPartialDelivery = (orderId: string) => {
    const qty = Number(deliverQtyMap[orderId]) || 0;
    const ord = state.prepaidOrders.find((o) => o.id === orderId);
    if (!ord || qty <= 0) { toast("warn", "أدخل كمية السحب."); return; }
    const bal = computePartialDeliveryBalance(ord);
    if (qty > bal.remainingQty) { toast("warn", `الكمية المطلوبة أكبر من المتبقي (${bal.remainingQty}).`); return; }
    const newDelivered = round2(ord.deliveredQty + qty);
    const plateNo = (deliverPlateMap[orderId] || "").trim() || "استلام مباشر";
    const nextBal = computePartialDeliveryBalance({ totalQtyPaid: ord.totalQtyPaid, deliveredQty: newDelivered });
    const saved = persist({
      ...state,
      prepaidOrders: state.prepaidOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              deliveredQty: newDelivered,
              deliveries: [{ id: makeId("DL"), date: today, qty, plateNo }, ...o.deliveries],
            }
          : o,
      ),
    });
    if (!saved) return;
    appendPrintArchiveEntry(activeCompanyId, {
      kind: "partial_delivery",
      subjectName: ord.customerName,
      date: today,
      companyName: company.name,
      payload: {
        kind: "partial_delivery",
        data: {
          orderId: ord.id,
          customerName: ord.customerName,
          material: ord.material,
          unit: ord.unit,
          totalQtyPaid: ord.totalQtyPaid,
          deliveredQty: newDelivered,
          remainingQty: nextBal.remainingQty,
          completionPct: nextBal.completionPct,
          batchQty: qty,
          plateNo,
        },
      },
    });
    const stockRes = applySectorStockMoves(items, updateItem, [
      { name: ord.material, delta: -qty, label: `تسليم جزئي للعميل ${ord.customerName}` },
    ]);
    setDeliverQtyMap((prev) => ({ ...prev, [orderId]: "" }));
    setDeliverPlateMap((prev) => ({ ...prev, [orderId]: "" }));
    toast(
      "success",
      `تم خصم ${qty} ${ord.unit} من رصيد ${ord.customerName} وحفظ سند التسليم بالأرشيف.`,
      stockRes.updatedCount > 0 ? `تحديث المخزون: ${stockRes.summaryAr}` : undefined,
    );
  };

  // ---------- 2. PLUMBING & PAINT ----------
  const [tiOwner, setTiOwner] = useState("");
  const [tiTech, setTiTech] = useState("");
  const [tiItems, setTiItems] = useState("");
  const [tiGross, setTiGross] = useState("");
  const [tiComm, setTiComm] = useState("5");
  const [returnInputMap, setReturnInputMap] = useState<Record<string, string>>({});
  const [returnPartyId, setReturnPartyId] = useState("");

  const [ptCustomer, setPtCustomer] = useState("");
  const [ptCode, setPtCode] = useState("");
  const [ptColorName, setPtColorName] = useState("");
  const [ptBase, setPtBase] = useState("جالون أساس A مطفي");
  const [ptQty, setPtQty] = useState("1");
  const [ptBasePrice, setPtBasePrice] = useState("");
  const [ptTinters, setPtTinters] = useState("");
  const [ptTinterCost, setPtTinterCost] = useState("0");
  const ptPreview = useMemo(
    () => computePaintTintTotal({ baseQty: Number(ptQty) || 0, baseUnitPrice: Number(ptBasePrice) || 0, tinterCost: Number(ptTinterCost) || 0 }),
    [ptQty, ptBasePrice, ptTinterCost],
  );
  const [colorSearch, setColorSearch] = useState("");

  const addTechInvoice = () => {
    if (!tiOwner.trim() || !tiTech.trim()) { toast("warn", "أدخل اسم المشروع/المالك واسم الفني."); return; }
    persist({
      ...state,
      techInvoices: [
        {
          id: makeId("TI"),
          date: today,
          projectOwner: tiOwner.trim(),
          technicianName: tiTech.trim(),
          itemsSummary: tiItems.trim() || "مستلزمات سباكة وكهرباء",
          grossAmount: Number(tiGross) || 0,
          returnedAmount: 0,
          commissionPct: Number(tiComm) || 0,
        },
        ...state.techInvoices,
      ],
    });
    setTiOwner("");
    setTiTech("");
    setTiItems("");
    setTiGross("");
    toast("success", "تم إصدار فاتورة المشروع وربطها بالفني.");
  };

  const applySurplusReturn = (invId: string) => {
    const amt = Number(returnInputMap[invId]) || 0;
    const inv = state.techInvoices.find((x) => x.id === invId);
    if (!inv || amt <= 0) { toast("warn", "أدخل مبلغ المرتجع."); return; }
    const maxRet = Math.max(0, round2(inv.grossAmount - inv.returnedAmount));
    if (amt > maxRet) { toast("warn", `أقصى مرتجع متاح ${money(maxRet)}.`); return; }
    const refundMode = returnPartyId ? "credit" : "cash";
    const entry = buildSurplusReturnEntryInput({
      date: today,
      desc: `مرتجع زائد من مشروع ${inv.projectOwner} (${inv.technicianName})`,
      amount: amt,
      refundMode,
      partyId: returnPartyId || undefined,
      cur: company.baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل قيد المرتجع.");
      return;
    }
    persist({
      ...state,
      techInvoices: state.techInvoices.map((x) => (x.id === invId ? { ...x, returnedAmount: round2(x.returnedAmount + amt) } : x)),
    });
    setReturnInputMap((prev) => ({ ...prev, [invId]: "" }));
    toast("success", `تم ترحيل مرتجع الزائد (${refundMode === "credit" ? "آجل عميل" : "نقدي"}) بقيد #${res.entry?.no ?? ""}`);
  };

  const addPaintRecipe = () => {
    if (!ptCode.trim()) { toast("warn", "أدخل كود اللون."); return; }
    const baseQty = Number(ptQty) || 1;
    persist({
      ...state,
      paintRecipes: [
        {
          id: makeId("PR"),
          date: today,
          customerName: ptCustomer.trim() || "عميل نقدي",
          colorCode: ptCode.trim().toUpperCase(),
          colorName: ptColorName.trim() || "لون مخصص",
          baseItem: ptBase.trim() || "أساس",
          baseQty,
          basePrice: ptPreview.baseTotal,
          tinters: ptTinters.trim() || "—",
          tinterCost: ptPreview.tinterTotal,
          totalPrice: ptPreview.totalPrice,
        },
        ...state.paintRecipes,
      ],
    });
    const stockRes = applySectorStockMoves(items, updateItem, [
      { name: ptBase.trim(), delta: -baseQty, label: `تلوين دهان ${ptCode.trim().toUpperCase()}` },
    ]);
    setPtCustomer("");
    toast(
      "success",
      "تم حفظ تركيبة وكود اللون بملف الزبون.",
      stockRes.updatedCount > 0 ? `تم خصم الأساس من المخزون: ${stockRes.summaryAr}` : undefined,
    );
  };

  // ---------- 3. ALUMINUM / WELDING / CARPENTRY ----------
  const [wjCraft, setWjCraft] = useState<WorkshopCraftType>("aluminum");
  const [wjCust, setWjCust] = useState("");
  const [wjProfile, setWjProfile] = useState("ألمنيوم دبل سحاب");
  const [wjGlass, setWjGlass] = useState("6مم عاكس");
  const [wjMode, setWjMode] = useState<DimensionCalcMode>("area_m2");
  const [wjLen, setWjLen] = useState("1.8");
  const [wjWid, setWjWid] = useState("1.4");
  const [wjQty, setWjQty] = useState("1");
  const [wjRate, setWjRate] = useState("");
  const [wjDeposit, setWjDeposit] = useState("0");
  const [wjMatCost, setWjMatCost] = useState("0");
  const [wjLabor, setWjLabor] = useState("0");
  const [wjDelivery, setWjDelivery] = useState(today);
  const [wjSketch, setWjSketch] = useState("");

  const wjPreview = useMemo(
    () =>
      computeWorkshopDimensionJob({
        calcMode: wjMode,
        lengthM: Number(wjLen) || 0,
        widthM: Number(wjWid) || 0,
        qty: Number(wjQty) || 1,
        unitPrice: Number(wjRate) || 0,
        depositPaid: Number(wjDeposit) || 0,
        materialCost: Number(wjMatCost) || 0,
        laborInstallCost: Number(wjLabor) || 0,
      }),
    [wjMode, wjLen, wjWid, wjQty, wjRate, wjDeposit, wjMatCost, wjLabor],
  );

  const addWorkshopJob = (postDeposit: boolean) => {
    if (!wjCust.trim()) { toast("warn", "أدخل اسم العميل."); return; }
    const dep = Number(wjDeposit) || 0;
    if (postDeposit && dep > 0) {
      const res = submitEntry(
        buildWorkshopDepositEntry({
          date: today,
          customerName: wjCust.trim(),
          profileSpec: wjProfile.trim() || CRAFT_LABELS[wjCraft],
          amount: dep,
          cur: company.baseCurrency,
        }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل قيد العربون.");
        return;
      }
      toast("success", `تم فتح أمر الورشة وترحيل قيد العربون #${res.entry?.no ?? ""}`);
    } else {
      toast("success", "تم إنشاء أمر تشغيل الورشة بنجاح.");
    }
    persist({
      ...state,
      workshopJobs: [
        {
          id: makeId("WJ"),
          date: today,
          expectedDelivery: wjDelivery,
          customerName: wjCust.trim(),
          craftType: wjCraft,
          profileSpec: wjProfile.trim() || "قطاع قياسي",
          glassThickness: wjCraft === "aluminum" ? (wjGlass.trim() || undefined) : undefined,
          calcMode: wjMode,
          lengthM: Number(wjLen) || 0,
          widthM: Number(wjWid) || 0,
          qty: Number(wjQty) || 1,
          unitPrice: Number(wjRate) || 0,
          measuredUnits: wjPreview.measuredUnits,
          totalPrice: wjPreview.totalPrice,
          depositPaid: dep,
          materialCost: Number(wjMatCost) || 0,
          laborInstallCost: Number(wjLabor) || 0,
          stage: "measure",
          sketchNote: wjSketch.trim() || undefined,
        },
        ...state.workshopJobs,
      ],
    });
    setWjCust("");
    setWjSketch("");
  };

  // ---------- 4. MARBLE / CERAMIC / GLASS ----------
  const [lotSku, setLotSku] = useState("");
  const [lotShade, setLotShade] = useState("");
  const [lotCaliber, setLotCaliber] = useState("");
  const [lotM2PerCtn, setLotM2PerCtn] = useState("1.44");
  const [lotCtns, setLotCtns] = useState("0");
  const [lotPrice, setLotPrice] = useState("");

  const uniqueCeramicSkus = useMemo(
    () => Array.from(new Set(state.ceramicLots.map((l) => l.skuName))),
    [state.ceramicLots],
  );
  const [cerSku, setCerSku] = useState("");
  const selectedCerSku = uniqueCeramicSkus.includes(cerSku) ? cerSku : (uniqueCeramicSkus[0] ?? "");
  const activeCerLot = state.ceramicLots.find((l) => l.skuName === selectedCerSku) ?? state.ceramicLots[0];
  const [cerArea, setCerArea] = useState("25");
  const [cerWaste, setCerWaste] = useState("5");
  const [cerCutM, setCerCutM] = useState("0");
  const [cerCutRate, setCerCutRate] = useState("0");

  const cerPreview = useMemo(
    () =>
      computeCeramicCartonOrder({
        requiredAreaM2: Number(cerArea) || 0,
        m2PerCarton: activeCerLot?.m2PerCarton ?? 1.44,
        wastePct: Number(cerWaste) || 0,
        pricePerM2: activeCerLot?.pricePerM2 ?? 0,
        cuttingLinearM: Number(cerCutM) || 0,
        cuttingRatePerM: Number(cerCutRate) || 0,
      }),
    [cerArea, activeCerLot, cerWaste, cerCutM, cerCutRate],
  );

  const shadeCheck = useMemo(
    () => checkShadeMismatch(state.ceramicLots, selectedCerSku, cerPreview.cartonsRequired),
    [state.ceramicLots, selectedCerSku, cerPreview.cartonsRequired],
  );

  const [brkSku, setBrkSku] = useState("");
  const [brkShade, setBrkShade] = useState("");
  const [brkQty, setBrkQty] = useState("1");
  const [brkReason, setBrkReason] = useState("كسر أثناء التنزيل");
  const [brkLoss, setBrkLoss] = useState("");

  const addCeramicLot = () => {
    if (!lotSku.trim() || !lotShade.trim()) {
      toast("warn", "أدخل اسم الصنف ورقم الطبعة/التون.");
      return;
    }
    const nextLot = {
      id: makeId("CL"),
      skuName: lotSku.trim(),
      shadeCode: lotShade.trim().toUpperCase(),
      caliber: lotCaliber.trim() || undefined,
      m2PerCarton: Math.max(0.01, Number(lotM2PerCtn) || 1.44),
      availableCartons: Math.max(0, Number(lotCtns) || 0),
      pricePerM2: Math.max(0, Number(lotPrice) || 0),
    };
    persist({ ...state, ceramicLots: [nextLot, ...state.ceramicLots] });
    setCerSku(nextLot.skuName);
    setLotShade("");
    setLotCaliber("");
    setLotCtns("0");
    toast("success", `تمت إضافة طبعة ${nextLot.shadeCode} للصنف ${nextLot.skuName}.`);
  };

  const addBreakage = () => {
    const loss = Number(brkLoss) || 0;
    const qty = Math.max(1, Number(brkQty) || 1);
    if (loss <= 0) { toast("warn", "أدخل قيمة الخسارة التقديرية."); return; }
    const sku = brkSku.trim() || selectedCerSku || "سيراميك";
    const shade = brkShade.trim().toUpperCase() || activeCerLot?.shadeCode || "—";
    const entry = buildBreakageEntryInput({
      date: today,
      desc: `سند كسر وهالك: ${sku} (${shade})`,
      lossAmount: loss,
      cur: company.baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل سند الكسر.");
      return;
    }
    persist({
      ...state,
      ceramicLots: deductCartonsFromLot(state.ceramicLots, sku, shade === "—" ? "" : shade, qty),
      breakages: [
        { id: makeId("BR"), date: today, skuName: sku, shadeCode: shade, brokenQty: qty, reason: brkReason.trim() || "تلف", estimatedLoss: loss },
        ...state.breakages,
      ],
    });
    setBrkLoss("");
    toast("success", `تم ترحيل سند الكسر بقيد #${res.entry?.no ?? ""} وخصم ${qty} كرتون من الطبعة.`);
  };

  // ---------- 5. CONTRACTING & ENGINEERING ----------
  const [newProjName, setNewProjName] = useState("");
  const [newProjClient, setNewProjClient] = useState("");
  const [newProjBudget, setNewProjBudget] = useState("");

  const [certProjId, setCertProjId] = useState(() => state.projects[0]?.id ?? "");
  const selectedProj = state.projects.find((p) => p.id === certProjId) ?? state.projects[0];
  const [certKind, setCertKind] = useState<"interim" | "final">("interim");
  const [certNo, setCertNo] = useState("مستخلص جاري #1");
  const [certPct, setCertPct] = useState("25");
  const [certRetPct, setCertRetPct] = useState("5");
  const [certAdvPct, setCertAdvPct] = useState("10");
  const [certPartyId, setCertPartyId] = useState("");

  const certPreview = useMemo(
    () =>
      computeProgressCertificate({
        boqValue: selectedProj?.estimatedBudget ?? 0,
        completionPct: Number(certPct) || 0,
        previousBilled: selectedProj?.billedAmount ?? 0,
        retentionPct: Number(certRetPct) || 0,
        advanceDeductionPct: Number(certAdvPct) || 0,
      }),
    [selectedProj, certPct, certRetPct, certAdvPct],
  );

  const [ecExpDescMap, setEcExpDescMap] = useState<Record<string, string>>({});
  const [ecExpAmtMap, setEcExpAmtMap] = useState<Record<string, string>>({});
  const [newCustEng, setNewCustEng] = useState("");
  const [newCustProj, setNewCustProj] = useState("");
  const [newCustAmt, setNewCustAmt] = useState("");

  const addProject = () => {
    const budget = Number(newProjBudget) || 0;
    if (!newProjName.trim() || budget <= 0) {
      toast("warn", "أدخل اسم المشروع وقيمة العقد/الميزانية.");
      return;
    }
    const proj = {
      id: makeId("PRJ"),
      name: newProjName.trim(),
      clientName: newProjClient.trim() || "مالك المشروع",
      estimatedBudget: budget,
      actualCost: 0,
      billedAmount: 0,
      completionPct: 0,
    };
    persist({ ...state, projects: [proj, ...state.projects] });
    setCertProjId(proj.id);
    setNewProjName("");
    setNewProjClient("");
    setNewProjBudget("");
    toast("success", `تمت إضافة المشروع «${proj.name}».`);
  };

  const issueCertificate = () => {
    if (!selectedProj) { toast("warn", "أضف مشروعاً أولاً قبل إصدار المستخلص."); return; }
    if (certPreview.netPayable <= 0) { toast("warn", "لا يوجد مبلغ مستحق جديد في هذا المستخلص."); return; }
    const entryRes = submitEntry(
      buildProgressCertificateEntry({
        date: today,
        certNo: certNo.trim() || "مستخلص جاري",
        projectName: selectedProj.name,
        netPayable: certPreview.netPayable,
        partyId: certPartyId || undefined,
        cur: company.baseCurrency,
      }),
      "post",
    );
    if (!entryRes.ok) {
      toast("error", entryRes.errors[0] || "تعذر ترحيل قيد المستخلص.");
      return;
    }
    persist({
      ...state,
      certificates: [
        {
          id: makeId("CT"),
          date: today,
          projectId: selectedProj.id,
          projectName: selectedProj.name,
          certNo: certNo.trim() || "مستخلص جاري",
          kind: certKind,
          boqValue: selectedProj.estimatedBudget,
          completionPct: Number(certPct) || 0,
          previousBilled: selectedProj.billedAmount,
          retentionPct: Number(certRetPct) || 0,
          advanceDeductionPct: Number(certAdvPct) || 0,
          netPayable: certPreview.netPayable,
        },
        ...state.certificates,
      ],
      projects: state.projects.map((p) =>
        p.id === selectedProj.id
          ? { ...p, completionPct: Number(certPct) || p.completionPct, billedAmount: round2(p.billedAmount + certPreview.currentGross) }
          : p,
      ),
    });
    toast("success", `تم إصدار ${certNo} بصافي مستحق ${money(certPreview.netPayable)} وترحيل القيد #${entryRes.entry?.no ?? ""}.`);
  };

  const addCustodyExpense = (custId: string) => {
    const desc = (ecExpDescMap[custId] || "").trim();
    const amt = Number(ecExpAmtMap[custId]) || 0;
    const cust = state.custodies.find((c) => c.id === custId);
    if (!cust || !desc || amt <= 0) { toast("warn", "أدخل بيان ومبلغ المصروف."); return; }
    const res = submitEntry(
      buildCustodyExpenseEntry({
        date: today,
        engineerName: cust.engineerName,
        projectName: cust.projectName,
        desc,
        amount: amt,
        cur: company.baseCurrency,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل مصروف العُهدة.");
      return;
    }
    persist({
      ...state,
      custodies: state.custodies.map((c) =>
        c.id === custId ? { ...c, expenses: [{ id: makeId("EX"), date: today, desc, amount: amt }, ...c.expenses] } : c,
      ),
    });
    setEcExpDescMap((p) => ({ ...p, [custId]: "" }));
    setEcExpAmtMap((p) => ({ ...p, [custId]: "" }));
    toast("success", `تم خصم المصروف من عُهدة ${cust.engineerName} وترحيل القيد #${res.entry?.no ?? ""}.`);
  };

  const filteredRecipes = useMemo(() => {
    const q = colorSearch.trim().toLowerCase();
    if (!q) return state.paintRecipes;
    return state.paintRecipes.filter(
      (r) =>
        r.colorCode.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.colorName.toLowerCase().includes(q),
    );
  }, [state.paintRecipes, colorSearch]);

  // 2D SVG Window/Door preview geometry
  const previewLen = Math.max(0.2, Number(wjLen) || 1);
  const previewWid = wjMode === "area_m2" ? Math.max(0.2, Number(wjWid) || 1) : 0.45;
  const maxSide = Math.max(previewLen, previewWid);
  const svgW = Math.round((previewLen / maxSide) * 140);
  const svgH = Math.round((previewWid / maxSide) * 90);

  return (
    <div className="space-y-5">
      <PendingOpsReconcileBar
        pendingOps={pendingOps}
        entries={entries}
        onReconcile={handleReconcilePending}
        onCancel={handleCancelPending}
      />
      {/* Activity-Specific Header */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-700 via-amber-600 to-orange-500 text-white shadow-lg shadow-amber-600/20">
            <HardHat className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-navy-900">{businessProfile.name}</h1>
            <p className="text-xs text-muted">{activeTabMeta.desc}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {businessProfile.id === "building_materials" && (
            <>
              <Link href="/pos" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
                <ShoppingCart className="h-3.5 w-3.5" /> شاشة البيع
              </Link>
              <Link href="/items" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
                <Package className="h-3.5 w-3.5" /> مواد البناء والردود
              </Link>
              <Link href="/purchases" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
                <Truck className="h-3.5 w-3.5" /> مشتريات وتوريد
              </Link>
              <Link href="/parties" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
                <Users className="h-3.5 w-3.5" /> المقاولون والكسارات
              </Link>
            </>
          )}
          {showHeaderMetering && (
            <Link href="/metering" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
              <Ruler className="h-3.5 w-3.5" /> التمتير
            </Link>
          )}
          {showHeaderCostCenters && (
            <Link href="/cost-centers" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
              <Blocks className="h-3.5 w-3.5" /> مراكز التكلفة
            </Link>
          )}
          {showHeaderQuotes && (
            <Link href="/quotes" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
              <FileSpreadsheet className="h-3.5 w-3.5" /> عروض الأسعار
            </Link>
          )}
        </div>
      </div>

      {/* Pill Tabs */}
      {visibleTabs.length > 1 && (
        <div className="pill-tabs flex flex-wrap gap-2">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== TAB 1: BUILDING MATERIALS ==================== */}
      {currentTab === "materials" && (
        <div className="space-y-5">
          {/* 4 Live KPI Summary Tiles */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="surface-card space-y-1 p-4">
              <div className="text-[11px] font-semibold text-muted">إجمالي إيراد النقلات ({materialsSummary.totalTrips})</div>
              <div className="num text-lg font-black text-accent">{money(materialsSummary.totalRevenue)}</div>
            </div>
            <div className="surface-card space-y-1 p-4">
              <div className="text-[11px] font-semibold text-muted">صافي ربح القلابات</div>
              <div className={`num text-lg font-black ${materialsSummary.netFleetProfit >= 0 ? "text-ok" : "text-bad"}`}>
                {money(materialsSummary.netFleetProfit)}
              </div>
            </div>
            <div className="surface-card space-y-1 p-4">
              <div className="text-[11px] font-semibold text-muted">مستحقات السائقين غير المصروفة</div>
              <div className={`num text-lg font-black ${materialsSummary.unpaidDriverBalance > 0 ? "text-warn" : "text-ok"}`}>
                {money(materialsSummary.unpaidDriverBalance)}
              </div>
            </div>
            <div className="surface-card space-y-1 p-4">
              <div className="text-[11px] font-semibold text-muted">
                طلبات جزئية مفتوحة: <strong className="num text-navy-900">{materialsSummary.openPrepaidOrders}</strong>
              </div>
              <div className="text-[11px] text-sub">
                ذمم الكسارات: <strong className={`num ${materialsSummary.totalCrusherDue > 0 ? "text-warn" : "text-ok"}`}>{money(materialsSummary.totalCrusherDue)}</strong>
              </div>
            </div>
          </div>

          {uniquePlates.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {uniquePlates.map((plate) => {
                const s = computeVehicleProfitSummary(plate, state.trips, state.vehicleExpenses);
                return (
                  <div key={plate} className="surface-card space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-extrabold text-navy-900">
                        <Truck className="h-4 w-4 text-warn" /> قلاب {plate}
                      </span>
                      <Badge tone={s.netProfit >= 0 ? "green" : "red"}>{s.tripsCount} نقلات</Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div><span className="block text-[10px] text-muted">الإيراد</span><strong className="num text-accent">{money(s.revenue)}</strong></div>
                      <div><span className="block text-[10px] text-muted">سائق + ديزل</span><strong className="num text-warn">{money(s.driverWages + s.vehicleExpenses)}</strong></div>
                      <div><span className="block text-[10px] text-muted">صافي الربح</span><strong className={`num ${s.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(s.netProfit)}</strong></div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="surface-card border border-dashed border-line py-4 text-center text-xs text-muted">
              لا توجد قلابات أو نقلات مسجلة بعد — سجّل أول نقلة أدناه لتظهر ربحية كل آلية وحساب كل سائق تلقائياً.
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Trip Registration */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Truck className="h-4 w-4 text-accent" /> تسجيل نقلة / رد وحساب عمولة السائق
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="رقم اللوحة"><input className={inputCls} value={trPlate} onChange={(e) => setTrPlate(e.target.value)} placeholder="مثال: أ 7412" /></Field>
                <Field label="اسم السائق"><input className={inputCls} value={trDriver} onChange={(e) => setTrDriver(e.target.value)} placeholder="سائق..." /></Field>
                <Field label="المادة"><input className={inputCls} value={trMaterial} onChange={(e) => setTrMaterial(e.target.value)} /></Field>
                <Field label="الوحدة">
                  <select className={inputCls} value={trUnit} onChange={(e) => setTrUnit(e.target.value as MaterialUnit)}>
                    {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </Field>
                <Field label="الكمية"><input type="number" className={inputCls} value={trQty} onChange={(e) => setTrQty(e.target.value)} /></Field>
                <Field label="المنطقة / المسافة"><input className={inputCls} value={trZone} onChange={(e) => setTrZone(e.target.value)} placeholder="مثال: حدة 12 كم" /></Field>
                <Field label="قيمة النقلة"><input type="number" className={inputCls} value={trRev} onChange={(e) => setTrRev(e.target.value)} placeholder="0" /></Field>
                <Field label="العملة">
                  <select className={inputCls} value={trCur} onChange={(e) => setTrCur(e.target.value as CurCode)}>
                    <option value="YER">YER</option>
                    <option value="SAR">SAR</option>
                    <option value="USD">USD</option>
                  </select>
                </Field>
                <Field label="الدفع">
                  <select className={inputCls} value={trEntryPay} onChange={(e) => setTrEntryPay(e.target.value as "cash" | "credit")}>
                    <option value="cash">نقدي</option>
                    <option value="credit">آجل (عميل مسجل)</option>
                  </select>
                </Field>
                {trEntryPay === "credit" && (
                  <Field label="العميل / المقاول">
                    <select className={inputCls} value={trPartyId} onChange={(e) => setTrPartyId(e.target.value)}>
                      <option value="">اختر عميلاً...</option>
                      {customerParties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                )}
                <Field label="نظام أجر السائق">
                  <select className={inputCls} value={trPayMode} onChange={(e) => setTrPayMode(e.target.value as DriverPayMode)}>
                    {Object.entries(DRIVER_PAY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                </Field>
                <Field label="أجرة / نسبة السائق"><input type="number" className={inputCls} value={trDriverRate} onChange={(e) => setTrDriverRate(e.target.value)} /></Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => addTrip(true)}><Plus className="h-4 w-4" /> تسجيل وترحيل قيد</Btn>
                <Btn variant="secondary" onClick={() => addTrip(false)}>حفظ بالسجل فقط</Btn>
              </div>
              {state.trips.length > 0 && (
                <div className="space-y-2 border-t border-line pt-2.5 text-xs">
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
                    <input
                      className={`${inputCls} pr-8 text-xs`}
                      value={tripPlateFilter}
                      onChange={(e) => setTripPlateFilter(e.target.value)}
                      placeholder="تصفية برقم اللوحة أو السائق أو المادة..."
                    />
                  </div>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto">
                    {filteredTrips.length === 0 ? (
                      <div className="py-3 text-center text-muted">لا توجد نقلات مطابقة للبحث.</div>
                    ) : (
                      filteredTrips.map((t) => (
                        <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
                          <div>
                            <strong className="text-navy-900">{t.plateNo}</strong> • {t.driverName} — {t.material} ({t.qty} {t.unit})
                            <div className="text-[10px] text-muted">{t.date} • {t.zoneOrDistance} • أجرة السائق: {fmtTripCur(t.driverWage, t.currency)}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <strong className="num text-accent">{fmtTripCur(t.tripRevenue, t.currency)}</strong>
                            <Btn
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                openHtmlPrintPreview(
                                  buildDispatchSlipHtml({
                                    companyName: company.name,
                                    slipNo: t.id,
                                    date: t.date,
                                    plateNo: t.plateNo,
                                    driverName: t.driverName,
                                    material: t.material,
                                    qtyText: `${t.qty} ${t.unit}`,
                                    destination: t.zoneOrDistance,
                                  }),
                                )
                              }
                            >
                              <Printer className="h-3 w-3" /> بوليصة
                            </Btn>
                            <button type="button" aria-label="حذف" onClick={() => persist({ ...state, trips: state.trips.filter((x) => x.id !== t.id) })} className="rounded p-1 text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={13} /></button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
              <div className="space-y-2 border-t border-line pt-3">
                <h3 className="text-xs font-extrabold text-navy-900">مصروف ديزل / زيت / صيانة للآلية</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <input className={inputCls} value={vePlate} onChange={(e) => setVePlate(e.target.value)} placeholder="رقم اللوحة" />
                  <select className={inputCls} value={veCat} onChange={(e) => setVeCat(e.target.value as VehicleExpenseRecord["category"])}>
                    {Object.entries(VEHICLE_EXPENSE_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                  <input className={inputCls} value={veDesc} onChange={(e) => setVeDesc(e.target.value)} placeholder="البيان (مثال: ديزل 80 لتر)" />
                  <input type="number" className={inputCls} value={veAmt} onChange={(e) => setVeAmt(e.target.value)} placeholder="المبلغ" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn variant="primary" size="sm" onClick={() => addVehicleExpense(true)}><Plus className="h-3.5 w-3.5" /> تسجيل وترحيل</Btn>
                  <Btn variant="secondary" size="sm" onClick={() => addVehicleExpense(false)}>سجل فقط</Btn>
                </div>
              </div>
            </div>

            {/* Partial Delivery / Prepaid Orders */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Blocks className="h-4 w-4 text-ok" /> التسليم بالدفعات (أرصدة مدفوعة مقدماً)
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Field label="العميل / المشروع"><input className={inputCls} value={poCustomer} onChange={(e) => setPoCustomer(e.target.value)} /></Field>
                <Field label="المادة"><input className={inputCls} value={poMaterial} onChange={(e) => setPoMaterial(e.target.value)} /></Field>
                <Field label="الوحدة">
                  <select className={inputCls} value={poUnit} onChange={(e) => setPoUnit(e.target.value as MaterialUnit)}>
                    {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </Field>
                <Field label="الكمية المدفوعة"><input type="number" className={inputCls} value={poQty} onChange={(e) => setPoQty(e.target.value)} /></Field>
                <Field label="العملة">
                  <select className={inputCls} value={poCur} onChange={(e) => setPoCur(e.target.value as CurCode)}>
                    <option value="YER">YER</option>
                    <option value="SAR">SAR</option>
                    <option value="USD">USD</option>
                  </select>
                </Field>
                <Field label="المبلغ المدفوع"><input type="number" className={inputCls} value={poPaid} onChange={(e) => setPoPaid(e.target.value)} placeholder="0" /></Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => addPrepaidOrder(true)}><Plus className="h-4 w-4" /> تسجيل وترحيل الدفعة</Btn>
                <Btn variant="secondary" onClick={() => addPrepaidOrder(false)}>حفظ بالسجل فقط</Btn>
              </div>

              {state.prepaidOrders.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                  {([
                    ["all", "الكل"],
                    ["open", "مفتوح"],
                    ["done", "مكتمل"],
                  ] as const).map(([key, lbl]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPoStatusFilter(key)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        poStatusFilter === key
                          ? "bg-accent text-white"
                          : "border border-line bg-surface-2 text-sub hover:text-navy-900"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-2.5 border-t border-line pt-3">
                {filteredPrepaidOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-line bg-surface-2 py-4 text-center text-xs text-muted">
                    {state.prepaidOrders.length === 0 ? "لا توجد عقود تسليم جزئي مسجلة بعد." : "لا توجد عقود تطابق حالة التصفية الحالية."}
                  </div>
                ) : (
                  filteredPrepaidOrders.map((ord) => {
                    const bal = computePartialDeliveryBalance(ord);
                    return (
                      <div key={ord.id} className="space-y-2 rounded-xl border border-line bg-surface-2 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-navy-900">{ord.customerName} — {ord.material}</strong>
                          <div className="flex items-center gap-1.5">
                            <Badge tone={bal.completed ? "green" : "amber"}>
                              {bal.completed ? "مكتمل التسليم" : `متبقي ${bal.remainingQty} ${ord.unit}`}
                            </Badge>
                            <button type="button" aria-label="حذف" onClick={() => persist({ ...state, prepaidOrders: state.prepaidOrders.filter((x) => x.id !== ord.id) })} className="rounded p-1 text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={13} /></button>
                          </div>
                        </div>
                        <div className="text-[11px] text-sub">
                          المدفوع: {ord.totalQtyPaid} {ord.unit} ({fmtTripCur(ord.totalAmountPaid, ord.currency)}) • المسلّم: {ord.deliveredQty} ({bal.completionPct}%)
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {!bal.completed && (
                            <>
                              <input
                                type="number"
                                className="w-24 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                                placeholder="كمية السحب"
                                value={deliverQtyMap[ord.id] || ""}
                                onChange={(e) => setDeliverQtyMap((p) => ({ ...p, [ord.id]: e.target.value }))}
                              />
                              <input
                                type="text"
                                className="w-28 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                                placeholder="رقم القلاب/السائق"
                                value={deliverPlateMap[ord.id] || ""}
                                onChange={(e) => setDeliverPlateMap((p) => ({ ...p, [ord.id]: e.target.value }))}
                              />
                              <Btn variant="secondary" size="sm" onClick={() => withdrawPartialDelivery(ord.id)}>تسليم دفعة</Btn>
                            </>
                          )}
                          <Btn size="sm" onClick={() => setPrintVoucherOrdId(ord.id)}>
                            <Printer className="h-3.5 w-3.5" /> طباعة سند تسليم
                          </Btn>
                        </div>
                        {ord.deliveries.length > 0 && (
                          <div className="space-y-1 border-t border-line pt-2 text-[10px] text-muted">
                            <div className="font-bold text-sub">سجل الدفعات المسلّمة ({ord.deliveries.length}):</div>
                            {ord.deliveries.slice(0, 4).map((d) => (
                              <div key={d.id} className="flex items-center justify-between gap-2">
                                <span>{d.date} • {d.plateNo}</span>
                                <strong className="num text-navy-900">{d.qty} {ord.unit}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
              {(() => {
                const ord = state.prepaidOrders.find((o) => o.id === printVoucherOrdId);
                if (!ord) return null;
                const bal = computePartialDeliveryBalance(ord);
                return (
                  <Modal
                    onClose={() => setPrintVoucherOrdId(null)}
                    title="سند تسليم دفعة مواد (قابل للطباعة)"
                    footer={
                      <>
                        <Btn onClick={() => setPrintVoucherOrdId(null)}>إغلاق</Btn>
                        <Btn
                          variant="primary"
                          onClick={() => {
                            appendPrintArchiveEntry(activeCompanyId, {
                              kind: "partial_delivery",
                              dedupeKey: `STATE-${ord.id}-${ord.deliveredQty}`,
                              subjectName: ord.customerName,
                              date: today,
                              companyName: company.name,
                              reprintCount: 1,
                              payload: {
                                kind: "partial_delivery",
                                data: {
                                  orderId: ord.id,
                                  customerName: ord.customerName,
                                  material: ord.material,
                                  unit: ord.unit,
                                  totalQtyPaid: ord.totalQtyPaid,
                                  deliveredQty: ord.deliveredQty,
                                  remainingQty: bal.remainingQty,
                                  completionPct: bal.completionPct,
                                },
                              },
                            });
                            printModal();
                          }}
                        >
                          <Printer className="h-4 w-4" /> طباعة السند
                        </Btn>
                      </>
                    }
                  >
                    <div className="space-y-4 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
                      <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
                        <div>
                          <div className="text-base font-black">{company.name}</div>
                          <div className="text-[11px] text-slate-600">سند تسليم دفعة جزئية — إسمنت / كري / مواد بناء</div>
                        </div>
                        <div className="text-left text-[11px]">
                          <div>رقم السند: <span className="num font-black">{ord.id}</span></div>
                          <div>التاريخ: <span className="num font-bold">{today}</span></div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
                        <div>العميل: <strong>{ord.customerName}</strong></div>
                        <div>المادة: <strong>{ord.material}</strong></div>
                        <div>إجمالي الكمية المدفوعة: <strong className="num">{ord.totalQtyPaid} {ord.unit}</strong></div>
                        <div>إجمالي المسلّم حتى الآن: <strong className="num">{ord.deliveredQty} {ord.unit}</strong></div>
                        <div>الرصيد المتبقي للعميل: <strong className="num text-amber-700">{bal.remainingQty} {ord.unit}</strong></div>
                        <div>نسبة الإنجاز: <strong className="num">{bal.completionPct}%</strong></div>
                      </div>
                      <div className="flex items-end justify-between pt-8 text-[11px] text-slate-600">
                        <span>توقيع المستلم/السائق: ________________</span>
                        <span>توقيع أمين المخزن: ________________</span>
                      </div>
                    </div>
                  </Modal>
                );
              })()}
            </div>
          </div>

          <BuildingMaterialsProPanel
            companyId={activeCompanyId}
            companyName={company.name}
            today={today}
            state={state}
            money={money}
            toast={toast}
            submitEntry={submitEntry}
            baseCurrency={company.baseCurrency}
            supplierParties={supplierParties}
            onProUpdated={() => setProRev((n) => n + 1)}
            onDeleteExpense={(expenseId) =>
              persist({ ...state, vehicleExpenses: state.vehicleExpenses.filter((x) => x.id !== expenseId) })
            }
          />

          <PrintArchiveSection
            companyId={activeCompanyId}
            allowedKinds={["partial_delivery"]}
            title="أرشيف سندات التسليم الجزئي (إسمنت / كري / مواد بناء)"
            emptyHint="كل دفعة تسليم جزئي أو سند مطبوع يُحفظ هنا تلقائياً لتتمكن من إعادة طباعته وتوثيق استلامه."
          />
        </div>
      )}

      {/* ==================== TAB 2: PLUMBING, ELECTRICAL & PAINT ==================== */}
      {currentTab === "plumbing_paint" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Technician Invoices & One-Click Surplus Return */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Wrench className="h-4 w-4 text-sky-600" /> فواتير المشاريع وعمولات الفنيين ومرتجع الزائد
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="المشروع / المالك"><input className={inputCls} value={tiOwner} onChange={(e) => setTiOwner(e.target.value)} /></Field>
                <Field label="اسم الفني (سباك/كهربائي)"><input className={inputCls} value={tiTech} onChange={(e) => setTiTech(e.target.value)} /></Field>
                <Field label="الإجمالي"><input type="number" className={inputCls} value={tiGross} onChange={(e) => setTiGross(e.target.value)} placeholder="0" /></Field>
                <Field label="الأصناف والمقاسات"><input className={inputCls} value={tiItems} onChange={(e) => setTiItems(e.target.value)} placeholder="مواسير 1/2 و3/4..." /></Field>
                <Field label="عمولة الفني (%)"><input type="number" className={inputCls} value={tiComm} onChange={(e) => setTiComm(e.target.value)} /></Field>
                <div className="flex items-end"><Btn variant="primary" className="w-full justify-center" onClick={addTechInvoice}><Plus className="h-4 w-4" /> إصدار</Btn></div>
              </div>
              {customerParties.length > 0 && (
                <Field label="حساب العميل عند المرتجع الآجل (اختياري — اتركه فارغاً للاسترداد النقدي)">
                  <select className={inputCls} value={returnPartyId} onChange={(e) => setReturnPartyId(e.target.value)}>
                    <option value="">رد نقدي من الصندوق (1101)</option>
                    {customerParties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
              )}

              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                {state.techInvoices.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-400">لا توجد فواتير مشاريع مرتبطة بفنيين بعد.</div>
                ) : (
                  state.techInvoices.map((inv) => {
                    const s = computeTechInvoiceSummary(inv);
                    return (
                      <div key={inv.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <strong className="text-slate-900">{inv.projectOwner}</strong>
                            <span className="mr-2 text-slate-500">الفني: {inv.technicianName}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge tone="blue">{s.loyaltyPoints} نقطة • عمولة {money(s.commissionAmount)}</Badge>
                            <button type="button" aria-label="حذف" onClick={() => persist({ ...state, techInvoices: state.techInvoices.filter((x) => x.id !== inv.id) })} className="text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button>
                          </div>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          {inv.itemsSummary} — الصافي: <strong>{money(s.netAmount)}</strong> (مرتجع: {money(inv.returnedAmount)})
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <input
                            type="number"
                            className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                            placeholder="مبلغ المرتجع الزائد"
                            value={returnInputMap[inv.id] || ""}
                            onChange={(e) => setReturnInputMap((p) => ({ ...p, [inv.id]: e.target.value }))}
                          />
                          <Btn variant="secondary" size="sm" onClick={() => applySurplusReturn(inv.id)}>
                            <Undo2 className="h-3.5 w-3.5" /> إرجاع الزائد
                          </Btn>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Paint Tinting Mixer */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Paintbrush className="h-4 w-4 text-violet-600" /> تلوين الدهانات بالكمبيوتر وحفظ كود اللون
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="العميل"><input className={inputCls} value={ptCustomer} onChange={(e) => setPtCustomer(e.target.value)} /></Field>
                <Field label="كود اللون"><input className={inputCls} value={ptCode} onChange={(e) => setPtCode(e.target.value)} placeholder="RAL-9010" /></Field>
                <Field label="اسم الدرجة"><input className={inputCls} value={ptColorName} onChange={(e) => setPtColorName(e.target.value)} placeholder="أبيض لؤلؤي" /></Field>
                <Field label="الأساس (Base)"><input className={inputCls} value={ptBase} onChange={(e) => setPtBase(e.target.value)} /></Field>
                <Field label="الكمية"><input type="number" className={inputCls} value={ptQty} onChange={(e) => setPtQty(e.target.value)} /></Field>
                <Field label="سعر الجالون/الأساس"><input type="number" className={inputCls} value={ptBasePrice} onChange={(e) => setPtBasePrice(e.target.value)} placeholder="0" /></Field>
                <Field label="الصبغات (Tinters)"><input className={inputCls} value={ptTinters} onChange={(e) => setPtTinters(e.target.value)} placeholder="أصفر 4ml + بني 1ml" /></Field>
                <Field label="تكلفة الصبغات"><input type="number" className={inputCls} value={ptTinterCost} onChange={(e) => setPtTinterCost(e.target.value)} /></Field>
                <div className="flex items-end"><Btn variant="primary" className="w-full justify-center" onClick={addPaintRecipe}>حفظ التركيبة</Btn></div>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-violet-100 bg-violet-50/60 p-3 text-center text-xs">
                <div><span className="block text-[10px] text-slate-500">قيمة الأساس</span><strong>{money(ptPreview.baseTotal)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">الصبغات</span><strong>{money(ptPreview.tinterTotal)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">الإجمالي</span><strong className="text-emerald-700">{money(ptPreview.totalPrice)}</strong></div>
              </div>
              <input className={inputCls} value={colorSearch} onChange={(e) => setColorSearch(e.target.value)} placeholder="ابحث بكود اللون أو اسم العميل لإعادة الخلط..." />
              <div className="max-h-52 space-y-2 overflow-y-auto">
                {filteredRecipes.length === 0 ? (
                  <div className="py-3 text-center text-xs text-slate-400">لا توجد تركيبات ألوان محفوظة بعد.</div>
                ) : (
                  filteredRecipes.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
                      <div>
                        <Badge tone="navy">{r.colorCode}</Badge> <strong className="mr-1 text-slate-900">{r.colorName}</strong>
                        <div className="text-[10px] text-slate-500">{r.customerName} • {r.baseItem} + {r.tinters}</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-emerald-700">{money(r.totalPrice)}</strong>
                        <Btn
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setPtCustomer(r.customerName);
                            setPtCode(r.colorCode);
                            setPtColorName(r.colorName);
                            setPtBase(r.baseItem);
                            setPtQty(String(r.baseQty));
                            setPtTinters(r.tinters);
                            setPtTinterCost(String(r.tinterCost));
                            toast("info", `تم تحميل تركيبة ${r.colorCode} لإعادة الخلط.`);
                          }}
                        >
                          <RotateCcw size={12} /> إعادة خلط
                        </Btn>
                        <Btn
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            openHtmlPrintPreview(
                              buildPaintLabelHtml({
                                companyName: company.name,
                                date: r.date,
                                customerName: r.customerName,
                                colorCode: r.colorCode,
                                colorName: r.colorName,
                                baseItem: r.baseItem,
                                baseQty: r.baseQty,
                                tinters: r.tinters,
                              }),
                            )
                          }
                        >
                          <Printer size={12} /> ملصق
                        </Btn>
                        <button type="button" aria-label="حذف" onClick={() => persist({ ...state, paintRecipes: state.paintRecipes.filter((x) => x.id !== r.id) })} className="text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <PlumbingPaintProPanel
            companyId={activeCompanyId}
            today={today}
            state={state}
            money={money}
            toast={toast}
            submitEntry={submitEntry}
          />
        </div>
      )}

      {/* ==================== TAB 3: ALUMINUM / WELDING / CARPENTRY ==================== */}
      {currentTab === "workshop" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_240px]">
            <div className="surface-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Ruler className="h-4 w-4 text-sky-600" /> محرك التمتير الذكي وأمر تشغيل الورشة
                </h2>
                <select
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold"
                  value={wjCraft}
                  onChange={(e) => setWjCraft(e.target.value as WorkshopCraftType)}
                >
                  {Object.entries(CRAFT_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                <Field label="العميل"><input className={inputCls} value={wjCust} onChange={(e) => setWjCust(e.target.value)} /></Field>
                <Field label="القطاع / الخامة"><input className={inputCls} value={wjProfile} onChange={(e) => setWjProfile(e.target.value)} /></Field>
                {wjCraft === "aluminum" && (
                  <Field label="سماكة الزجاج"><input className={inputCls} value={wjGlass} onChange={(e) => setWjGlass(e.target.value)} /></Field>
                )}
                <Field label="طريقة الحساب">
                  <select className={inputCls} value={wjMode} onChange={(e) => setWjMode(e.target.value as DimensionCalcMode)}>
                    <option value="area_m2">متر مربع (طول × عرض × عدد)</option>
                    <option value="linear_m">متر طولي (طول × عدد)</option>
                  </select>
                </Field>
                <Field label="الطول / العرض 1 (م)"><input type="number" step="0.1" className={inputCls} value={wjLen} onChange={(e) => setWjLen(e.target.value)} /></Field>
                <Field label="الارتفاع / العرض 2 (م)"><input type="number" step="0.1" className={inputCls} value={wjWid} onChange={(e) => setWjWid(e.target.value)} disabled={wjMode === "linear_m"} /></Field>
                <Field label="العدد"><input type="number" className={inputCls} value={wjQty} onChange={(e) => setWjQty(e.target.value)} /></Field>
                <Field label="سعر المتر"><input type="number" className={inputCls} value={wjRate} onChange={(e) => setWjRate(e.target.value)} placeholder="0" /></Field>
                <Field label="العربون المدفوع"><input type="number" className={inputCls} value={wjDeposit} onChange={(e) => setWjDeposit(e.target.value)} /></Field>
                <Field label="تكلفة المواد الخام"><input type="number" className={inputCls} value={wjMatCost} onChange={(e) => setWjMatCost(e.target.value)} /></Field>
                <Field label="أجور التركيب"><input type="number" className={inputCls} value={wjLabor} onChange={(e) => setWjLabor(e.target.value)} /></Field>
                <Field label="التسليم المتوقع"><input type="date" className={inputCls} value={wjDelivery} onChange={(e) => setWjDelivery(e.target.value)} /></Field>
              </div>
              <Field label="وصف الرسمة / الموديل وملاحظات القص">
                <input className={inputCls} value={wjSketch} onChange={(e) => setWjSketch(e.target.value)} placeholder="مثال: ضلفتان سحاب + منخل، اتجاه الفتح يمين..." />
              </Field>
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-sky-100 bg-sky-50/70 p-3 text-center text-xs sm:grid-cols-4">
                <div><span className="block text-[10px] text-slate-500">المساحة / الطول</span><strong>{wjPreview.measuredUnits} {wjMode === "area_m2" ? "م²" : "م.ط"}</strong></div>
                <div><span className="block text-[10px] text-slate-500">إجمالي السعر</span><strong className="text-sky-700">{money(wjPreview.totalPrice)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">المتبقي بعد العربون</span><strong className="text-amber-700">{money(wjPreview.remainingBalance)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">صافي ربح الشغلانة</span><strong className={wjPreview.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(wjPreview.netProfit)}</strong></div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => addWorkshopJob(true)}><Hammer className="h-4 w-4" /> فتح الأمر وترحيل العربون</Btn>
                <Btn variant="secondary" onClick={() => addWorkshopJob(false)}>حفظ الأمر بدون قيد</Btn>
              </div>
            </div>

            {/* Live 2D SVG Dimension Preview */}
            <div className="surface-card flex flex-col items-center justify-center gap-3 p-4 text-center">
              <div className="text-xs font-extrabold text-slate-700">معاينة تخطيطية 2D</div>
              <svg width="210" height="145" viewBox="0 0 210 145" className="rounded-xl bg-slate-50">
                <rect x={(210 - svgW) / 2 + 12} y={(125 - svgH) / 2} width={svgW} height={svgH} fill="#e0f2fe" stroke="#0284c7" strokeWidth="3" rx="3" />
                {wjMode === "area_m2" && (
                  <line x1={105 + 12} y1={(125 - svgH) / 2} x2={105 + 12} y2={(125 + svgH) / 2} stroke="#0284c7" strokeWidth="2" strokeDasharray="4 2" />
                )}
                <text x={105 + 12} y={(125 + svgH) / 2 + 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a" direction="ltr">
                  {wjLen || 0}m × {wjQty || 1}
                </text>
                {wjMode === "area_m2" && (
                  <text x={(210 - svgW) / 2 + 4} y="63" textAnchor="end" dominantBaseline="middle" fontSize="11" fontWeight="700" fill="#334155" direction="ltr">
                    {wjWid || 0}m
                  </text>
                )}
              </svg>
              <div className="text-[11px] font-bold text-slate-600">{CRAFT_LABELS[wjCraft]}</div>
            </div>
          </div>

          {/* Visual Kanban Workshop Board */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {STAGES_ORDER.map((stage) => {
              const jobs = state.workshopJobs.filter((j) => j.stage === stage);
              const idx = STAGES_ORDER.indexOf(stage);
              return (
                <div key={stage} className="surface-card flex flex-col gap-2.5 p-3.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-extrabold text-slate-900">{WORKSHOP_STAGE_LABELS[stage]}</span>
                    <Badge tone={stage === "delivered" ? "green" : stage === "ready" ? "blue" : "amber"}>{jobs.length}</Badge>
                  </div>
                  {jobs.length === 0 ? (
                    <div className="py-4 text-center text-[11px] text-slate-400">فارغ</div>
                  ) : (
                    jobs.map((job) => {
                      const profit = round2(job.totalPrice - job.materialCost - job.laborInstallCost);
                      return (
                        <div key={job.id} className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-[11px]">
                          <div className="flex items-start justify-between gap-2">
                            <strong className="text-xs text-slate-900">{job.customerName} — {job.profileSpec}</strong>
                            <button type="button" aria-label="حذف" onClick={() => persist({ ...state, workshopJobs: state.workshopJobs.filter((x) => x.id !== job.id) })} className="text-slate-400 hover:text-rose-600"><Trash2 size={12} /></button>
                          </div>
                          <div className="text-slate-600">
                            {job.measuredUnits} {job.calcMode === "area_m2" ? "م²" : "م.ط"} • التسليم: {job.expectedDelivery}
                          </div>
                          {job.sketchNote && <div className="rounded bg-white px-2 py-1 text-[10px] text-slate-600">{job.sketchNote}</div>}
                          <div className="flex justify-between text-[10px] font-bold">
                            <span>متبقي: <span className="text-amber-700">{money(Math.max(0, job.totalPrice - job.depositPaid))}</span></span>
                            <span>ربح: <span className={profit >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(profit)}</span></span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-200/60 pt-1.5">
                            <div className="flex items-center gap-1">
                              {idx > 0 && (
                                <button
                                  type="button"
                                  aria-label="المرحلة السابقة"
                                  onClick={() => persist({ ...state, workshopJobs: state.workshopJobs.map((x) => (x.id === job.id ? { ...x, stage: STAGES_ORDER[idx - 1] } : x)) })}
                                  className="rounded border border-slate-200 bg-white p-1 hover:bg-slate-100"
                                >
                                  <ChevronRight size={12} />
                                </button>
                              )}
                              {idx < STAGES_ORDER.length - 1 && (
                                <button
                                  type="button"
                                  aria-label="المرحلة التالية"
                                  onClick={() => persist({ ...state, workshopJobs: state.workshopJobs.map((x) => (x.id === job.id ? { ...x, stage: STAGES_ORDER[idx + 1] } : x)) })}
                                  className="rounded border border-slate-200 bg-white p-1 hover:bg-slate-100"
                                >
                                  <ChevronLeft size={12} />
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button type="button" onClick={() => openHtmlPrintPreview(buildWorkshopJobSheetHtml(company.name, job))} className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100">ورقة قص</button>
                              <button type="button" onClick={() => openHtmlPrintPreview(buildWorkshopQuoteReceiptHtml(company.name, job))} className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100">إيصال عميل</button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>

          <WorkshopProPanel companyId={activeCompanyId} today={today} toast={toast} />
        </div>
      )}

      {/* ==================== TAB 4: MARBLE, CERAMIC & GLASS ==================== */}
      {currentTab === "ceramic" && (
        <div className="space-y-5">
          {/* Add Ceramic / Marble / Glass Lot CRUD */}
          <div className="surface-card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Plus className="h-4 w-4 text-emerald-600" /> إضافة صنف / طبعة (Shade) وعيار جديد
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
              <input className={inputCls} value={lotSku} onChange={(e) => setLotSku(e.target.value)} placeholder="اسم الصنف (بورسلان 60×60)" />
              <input className={inputCls} value={lotShade} onChange={(e) => setLotShade(e.target.value)} placeholder="رقم الطبعة SH-01" />
              <input className={inputCls} value={lotCaliber} onChange={(e) => setLotCaliber(e.target.value)} placeholder="العيار (اختياري)" />
              <input type="number" step="0.01" className={inputCls} value={lotM2PerCtn} onChange={(e) => setLotM2PerCtn(e.target.value)} placeholder="م²/كرتون" />
              <input type="number" className={inputCls} value={lotCtns} onChange={(e) => setLotCtns(e.target.value)} placeholder="الكراتين" />
              <input type="number" className={inputCls} value={lotPrice} onChange={(e) => setLotPrice(e.target.value)} placeholder="السعر/م²" />
              <Btn variant="primary" onClick={addCeramicLot}><Plus size={14} /> إضافة طبعة</Btn>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Layers className="h-4 w-4 text-sky-600" /> التحويل الآلي (م² ↔ كرتون) وفحص الطبعة/التون
              </h2>
              {uniqueCeramicSkus.length === 0 ? (
                <div className="rounded-xl bg-slate-50 py-6 text-center text-xs text-slate-400">
                  لا توجد طبعات سيراميك أو رخام مضافة بعد — أضف أول طبعة بالأعلى.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <Field label="الصنف">
                      <select className={inputCls} value={selectedCerSku} onChange={(e) => setCerSku(e.target.value)}>
                        {uniqueCeramicSkus.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </Field>
                    <Field label="مساحة الغرفة (م²)"><input type="number" className={inputCls} value={cerArea} onChange={(e) => setCerArea(e.target.value)} /></Field>
                    <Field label="نسبة الهالك (%)"><input type="number" className={inputCls} value={cerWaste} onChange={(e) => setCerWaste(e.target.value)} /></Field>
                    <Field label="متر طولي قص/تلميع"><input type="number" className={inputCls} value={cerCutM} onChange={(e) => setCerCutM(e.target.value)} /></Field>
                    <Field label="سعر متر القص"><input type="number" className={inputCls} value={cerCutRate} onChange={(e) => setCerCutRate(e.target.value)} /></Field>
                    <div className="flex items-end pb-2 text-[11px] font-bold text-slate-600">
                      الكرتون = {activeCerLot?.m2PerCarton ?? 1.44} م²
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-2xl border border-sky-100 bg-sky-50/70 p-3 text-center text-xs sm:grid-cols-4">
                    <div><span className="block text-[10px] text-slate-500">الكراتين المطلوبة</span><strong className="text-sky-700">{cerPreview.cartonsRequired} كرتون</strong></div>
                    <div><span className="block text-[10px] text-slate-500">المساحة الفعلية</span><strong>{cerPreview.actualAreaBilledM2} م²</strong></div>
                    <div><span className="block text-[10px] text-slate-500">أجور القص</span><strong>{money(cerPreview.cuttingAmount)}</strong></div>
                    <div><span className="block text-[10px] text-slate-500">الإجمالي</span><strong className="text-emerald-700">{money(cerPreview.totalAmount)}</strong></div>
                  </div>
                  {shadeCheck.warning ? (
                    <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                      <AlertTriangle className="h-4 w-4 shrink-0" /> {shadeCheck.warning}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0" /> متوفر بالكامل من طبعة/تون واحد متطابق.
                    </div>
                  )}
                </>
              )}
              <div className="overflow-x-auto border-t border-slate-100 pt-2">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="py-1.5">الصنف</th>
                      <th className="py-1.5">الطبعة / العيار</th>
                      <th className="py-1.5">المتاح</th>
                      <th className="py-1.5">السعر/م²</th>
                      <th className="py-1.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {state.ceramicLots.map((l) => (
                      <tr key={l.id} className="border-b border-slate-50">
                        <td className="py-2 font-bold text-slate-800">{l.skuName}</td>
                        <td className="py-2">
                          <Badge tone="navy">{l.shadeCode}</Badge>
                          {l.caliber && <span className="mr-1 text-[10px] text-slate-500">{l.caliber}</span>}
                        </td>
                        <td className="py-2 font-bold">{l.availableCartons} كرتون</td>
                        <td className="py-2">{money(l.pricePerM2)}</td>
                        <td className="py-2">
                          <button type="button" aria-label="حذف" onClick={() => persist({ ...state, ceramicLots: state.ceramicLots.filter((x) => x.id !== l.id) })} className="text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-rose-600" /> سند الكسر والتالف والهالك (قيد 5210 / 1131 + خصم الطبعة)
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <Field label="الصنف"><input className={inputCls} value={brkSku} onChange={(e) => setBrkSku(e.target.value)} placeholder={selectedCerSku || "اسم الصنف"} /></Field>
                <Field label="رقم الطبعة"><input className={inputCls} value={brkShade} onChange={(e) => setBrkShade(e.target.value)} placeholder={activeCerLot?.shadeCode || "SH-01"} /></Field>
                <Field label="العدد المكسور (كرتون)"><input type="number" className={inputCls} value={brkQty} onChange={(e) => setBrkQty(e.target.value)} /></Field>
                <Field label="قيمة الخسارة التقديرية"><input type="number" className={inputCls} value={brkLoss} onChange={(e) => setBrkLoss(e.target.value)} placeholder="0" /></Field>
              </div>
              <Field label="سبب الكسر"><input className={inputCls} value={brkReason} onChange={(e) => setBrkReason(e.target.value)} /></Field>
              <Btn variant="danger" onClick={addBreakage}>تسجيل وترحيل سند الكسر</Btn>
              {state.breakages.length > 0 && (
                <div className="max-h-52 space-y-1.5 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {state.breakages.map((b) => (
                    <div key={b.id} className="flex items-center justify-between border-b border-slate-50 py-1.5">
                      <span><strong>{b.skuName}</strong> ({b.shadeCode}) × {b.brokenQty}</span>
                      <span className="font-bold text-rose-700">{money(b.estimatedLoss)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <CeramicProPanel
            companyId={activeCompanyId}
            companyName={company.name}
            today={today}
            activeLot={activeCerLot}
            money={money}
            toast={toast}
          />
        </div>
      )}

      {/* ==================== TAB 5: CONTRACTING & ENGINEERING ==================== */}
      {currentTab === "contracting" && (
        <div className="space-y-5">
          {/* Add New Project CRUD */}
          <div className="surface-card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <HardHat className="h-4 w-4 text-sky-600" /> إضافة مشروع مقاولة / مركز تكلفة جديد
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1.2fr_1fr_180px_auto] sm:items-center">
              <input className={inputCls} value={newProjName} onChange={(e) => setNewProjName(e.target.value)} placeholder="اسم المشروع (مثال: بناء فيلا حدة)" />
              <input className={inputCls} value={newProjClient} onChange={(e) => setNewProjClient(e.target.value)} placeholder="المالك / الجهة" />
              <input type="number" className={inputCls} value={newProjBudget} onChange={(e) => setNewProjBudget(e.target.value)} placeholder="قيمة العقد / الميزانية" />
              <Btn variant="primary" onClick={addProject}><Plus size={14} /> إضافة مشروع</Btn>
            </div>
          </div>

          {/* Projects as Cost Centers */}
          {state.projects.length === 0 ? (
            <div className="surface-card py-5 text-center text-xs text-slate-400">
              لا توجد مشاريع مضافة بعد — أضف أول مشروع بالأعلى لفتح المستخلصات وجدول الكميات (BOQ).
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {state.projects.map((p) => {
                const v = computeProjectVariance(p);
                return (
                  <div key={p.id} className="surface-card space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">{p.name}</h3>
                        <div className="text-[11px] text-slate-500">{p.clientName} • إنجاز {p.completionPct}%</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={v.budgetVariance >= 0 ? "green" : "red"}>
                          {v.budgetVariance >= 0 ? `وفر ${money(v.budgetVariance)}` : `تجاوز ${money(Math.abs(v.budgetVariance))}`}
                        </Badge>
                        <button type="button" aria-label="حذف" onClick={() => persist({ ...state, projects: state.projects.filter((x) => x.id !== p.id) })} className="text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div><span className="block text-[10px] text-slate-500">الميزانية</span><strong>{money(p.estimatedBudget)}</strong></div>
                      <div><span className="block text-[10px] text-slate-500">التكلفة الفعلية</span><strong className="text-amber-700">{money(p.actualCost)}</strong></div>
                      <div><span className="block text-[10px] text-slate-500">الربح المرحلي</span><strong className={v.profitSoFar >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(v.profitSoFar)}</strong></div>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-gradient-to-l from-sky-500 to-indigo-500" style={{ width: `${Math.min(100, v.budgetUsedPct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Progress Certificates (المستخلصات) */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-sky-600" /> إصدار المستخلصات وضمان الأعمال (5% / 10%)
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="المشروع">
                  <select className={inputCls} value={selectedProj?.id ?? ""} onChange={(e) => setCertProjId(e.target.value)}>
                    <option value="">اختر مشروعاً...</option>
                    {state.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </Field>
                <Field label="رقم المستخلص"><input className={inputCls} value={certNo} onChange={(e) => setCertNo(e.target.value)} /></Field>
                <Field label="النوع">
                  <select className={inputCls} value={certKind} onChange={(e) => setCertKind(e.target.value as "interim" | "final")}>
                    <option value="interim">جاري</option>
                    <option value="final">ختامي</option>
                  </select>
                </Field>
                <Field label="نسبة الإنجاز (%)"><input type="number" className={inputCls} value={certPct} onChange={(e) => setCertPct(e.target.value)} /></Field>
                <Field label="ضمان الأعمال (%)"><input type="number" className={inputCls} value={certRetPct} onChange={(e) => setCertRetPct(e.target.value)} /></Field>
                <Field label="خصم الدفعة المقدمة (%)"><input type="number" className={inputCls} value={certAdvPct} onChange={(e) => setCertAdvPct(e.target.value)} /></Field>
              </div>
              {customerParties.length > 0 && (
                <Field label="حساب المالك / الجهة لترحيل الذمة (اختياري)">
                  <select className={inputCls} value={certPartyId} onChange={(e) => setCertPartyId(e.target.value)}>
                    <option value="">تحصيل مباشر على الصندوق (1101)</option>
                    {customerParties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
              )}
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-sky-100 bg-sky-50/70 p-3 text-center text-xs sm:grid-cols-4">
                <div><span className="block text-[10px] text-slate-500">الأعمال الحالية</span><strong>{money(certPreview.currentGross)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">ضمان الأعمال</span><strong className="text-amber-700">{money(certPreview.retentionAmount)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">خصم المقدمة</span><strong className="text-amber-700">{money(certPreview.advanceDeductionAmount)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">صافي المستخلص</span><strong className="text-emerald-700">{money(certPreview.netPayable)}</strong></div>
              </div>
              <Btn variant="primary" onClick={issueCertificate}><Plus className="h-4 w-4" /> اعتماد المستخلص وترحيل القيد</Btn>
              {state.certificates.length > 0 && (
                <div className="max-h-48 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {state.certificates.map((c) => {
                    const p = state.projects.find((x) => x.id === c.projectId);
                    const calc = computeProgressCertificate({
                      boqValue: c.boqValue,
                      completionPct: c.completionPct,
                      previousBilled: c.previousBilled,
                      retentionPct: c.retentionPct,
                      advanceDeductionPct: c.advanceDeductionPct,
                    });
                    return (
                      <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-50 py-1.5">
                        <span><strong>{c.certNo}</strong> — {c.projectName} ({c.completionPct}%)</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-emerald-700">{money(c.netPayable)}</strong>
                          <Btn
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              openHtmlPrintPreview(
                                buildIpcCertificateHtml({
                                  companyName: company.name,
                                  certNo: c.certNo,
                                  kindLabel: c.kind === "final" ? "ختامي" : "جاري",
                                  date: c.date,
                                  projectName: c.projectName,
                                  clientName: p?.clientName || "—",
                                  boqValue: c.boqValue,
                                  completionPct: c.completionPct,
                                  previousBilled: c.previousBilled,
                                  currentGross: calc.currentGross,
                                  retentionPct: c.retentionPct,
                                  retentionAmount: calc.retentionAmount,
                                  advanceDeductionPct: c.advanceDeductionPct,
                                  advanceDeductionAmount: calc.advanceDeductionAmount,
                                  netPayable: c.netPayable,
                                }),
                              )
                            }
                          >
                            <Printer size={12} /> IPC
                          </Btn>
                          {deductedCostByCert[c.id] ? (
                            <Badge tone="green">خُصم {money(deductedCostByCert[c.id])}</Badge>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeductCertId(c.id)}
                              className="rounded-md border border-blue-300 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-800 hover:bg-blue-100"
                            >
                              خصم خامات
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {(() => {
                const cert = state.certificates.find((x) => x.id === deductCertId);
                if (!cert) return null;
                return (
                  <CertificateMaterialsModal
                    certNo={cert.certNo}
                    projectName={cert.projectName}
                    items={items}
                    money={money}
                    onClose={() => setDeductCertId(null)}
                    onConfirm={(materials, totalCost) => {
                      const { entry } = buildProgressMaterialDeductionEntry({
                        date: today,
                        refNo: cert.certNo,
                        projectLabel: cert.projectName,
                        materials,
                        cur: company.baseCurrency,
                        rate: 1,
                      });
                      if (!entry) return;
                      const res = submitEntry(entry, "post");
                      if (!res.ok) {
                        toast("error", res.errors[0] || "تعذر خصم خامات المستخلص.");
                        return;
                      }
                      setDeductedCostByCert((p) => ({ ...p, [cert.id]: totalCost }));
                      setDeductCertId(null);
                      toast("success", `تم خصم خامات فعلية بقيمة ${money(totalCost)} (${res.entry?.no ?? cert.certNo}).`);
                    }}
                  />
                );
              })()}
            </div>

            {/* Engineer Custody (العُهد) */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Wallet className="h-4 w-4 text-emerald-600" /> عُهد المهندسين والمشرفين الميدانيين
              </h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_110px_auto] sm:items-center">
                <input className={inputCls} value={newCustEng} onChange={(e) => setNewCustEng(e.target.value)} placeholder="اسم المهندس" />
                <input className={inputCls} value={newCustProj} onChange={(e) => setNewCustProj(e.target.value)} placeholder="المشروع" />
                <input type="number" className={inputCls} value={newCustAmt} onChange={(e) => setNewCustAmt(e.target.value)} placeholder="مبلغ العُهدة" />
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (!newCustEng.trim()) return;
                    persist({
                      ...state,
                      custodies: [
                        { id: makeId("EC"), engineerName: newCustEng.trim(), projectName: newCustProj.trim() || "مشروع عام", disbursedAmount: Number(newCustAmt) || 0, expenses: [] },
                        ...state.custodies,
                      ],
                    });
                    setNewCustEng("");
                    setNewCustAmt("");
                    toast("success", "تم صرف عُهدة جديدة للمهندس.");
                  }}
                >
                  صرف عُهدة
                </Btn>
              </div>
              <div className="space-y-3">
                {state.custodies.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-400">لا توجد عُهد مهندسين مسجلة بعد.</div>
                ) : (
                  state.custodies.map((c) => {
                    const bal = computeEngineerCustodyBalance(c);
                    return (
                      <div key={c.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="flex items-center gap-1.5 text-slate-900"><Users className="h-3.5 w-3.5 text-slate-500" /> {c.engineerName}</strong>
                          <div className="flex items-center gap-1.5">
                            <Badge tone={bal.netBalance > 0 ? "amber" : bal.netBalance < 0 ? "red" : "green"}>
                              {bal.netBalance > 0 ? `بذمته ${money(bal.netBalance)}` : bal.netBalance < 0 ? `مستحق له ${money(Math.abs(bal.netBalance))}` : "مصفاة"}
                            </Badge>
                            <Btn
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                openHtmlPrintPreview(
                                  buildCustodyStatementHtml({
                                    companyName: company.name,
                                    date: today,
                                    engineerName: c.engineerName,
                                    projectName: c.projectName,
                                    disbursedAmount: c.disbursedAmount,
                                    expenses: c.expenses,
                                  }),
                                )
                              }
                            >
                              <Printer size={12} /> كشف
                            </Btn>
                            <button type="button" aria-label="حذف" onClick={() => persist({ ...state, custodies: state.custodies.filter((x) => x.id !== c.id) })} className="text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button>
                          </div>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {c.projectName} • المنصرف: {money(c.disbursedAmount)} • الفواتير: {money(bal.totalSpent)}
                        </div>
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_100px_auto] sm:items-center">
                          <input
                            className={inputCls}
                            placeholder="بيان المصروف الميداني"
                            value={ecExpDescMap[c.id] || ""}
                            onChange={(e) => setEcExpDescMap((p) => ({ ...p, [c.id]: e.target.value }))}
                          />
                          <input
                            type="number"
                            className={inputCls}
                            placeholder="المبلغ"
                            value={ecExpAmtMap[c.id] || ""}
                            onChange={(e) => setEcExpAmtMap((p) => ({ ...p, [c.id]: e.target.value }))}
                          />
                          <Btn variant="secondary" size="sm" onClick={() => addCustodyExpense(c.id)}>تصفية وترحيل</Btn>
                        </div>
                        {c.expenses.length > 0 && (
                          <div className="mt-2 border-t border-slate-200/70 pt-1.5 text-[11px]">
                            {c.expenses.map((ex) => (
                              <div key={ex.id} className="flex items-center justify-between py-0.5 text-slate-600">
                                <span>{ex.desc}</span>
                                <div className="flex items-center gap-2">
                                  <strong>{money(ex.amount)}</strong>
                                  <button
                                    type="button"
                                    aria-label="حذف"
                                    onClick={() =>
                                      persist({
                                        ...state,
                                        custodies: state.custodies.map((x) =>
                                          x.id === c.id ? { ...x, expenses: x.expenses.filter((e) => e.id !== ex.id) } : x,
                                        ),
                                      })
                                    }
                                    className="text-slate-400 hover:text-rose-600"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <ContractingProPanel
            companyId={activeCompanyId}
            today={today}
            projects={state.projects}
            money={money}
            toast={toast}
            onApproveChangeOrder={(projectId, deltaAmount) =>
              persist({
                ...state,
                projects: state.projects.map((p) =>
                  p.id === projectId ? { ...p, estimatedBudget: round2(Math.max(0, p.estimatedBudget + deltaAmount)) } : p,
                ),
              })
            }
          />
        </div>
      )}
    </div>
  );
}
