"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, BatteryCharging, CheckCircle2, CloudRain, Droplets,
  Flame, Fuel, Gauge, Plus, Search, ShieldCheck, Sun, Trash2, Truck, Users,
  Wrench, Zap,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SectorStockAndDocsBar } from "@/components/shared/SectorStockAndDocsBar";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { PendingOpsReconcileBar } from "@/components/ui/PendingOpsReconcileBar";
import {
  cancelPendingOp,
  executeTwoPhaseOp,
  loadPendingOps,
  makeOpKey,
  reconcilePendingOp,
  type PendingOpRecord,
} from "@/lib/op-tx";
import { localISODate, round2 } from "@/lib/format";
import { buildStationStockAdjustmentEntry } from "@/lib/sector-deep-links";
import {
  FuelProSuitePanel,
  GasProSuitePanel,
  PowerProSuitePanel,
  SolarProSuitePanel,
  WaterProSuitePanel,
  openHtmlPrintPreview,
} from "./StationsProPanels";
import {
  applyGasStockForCustodyOut,
  applyGasStockForCustodyReturn,
  applyGasStockForTruckSettlement,
  buildGasManifestHtml,
  buildGasTruckSettlementEntry,
  computeDaysHeld,
  computeTankFillStatus,
  loadStationsProState,
  resolveEffectivePumpRate,
} from "@/lib/stations-pro-suite";
import {
  FUEL_TYPE_LABELS,
  GAS_SIZE_LABELS,
  SOLAR_CATEGORY_LABELS,
  WATER_ENERGY_LABELS,
  WATER_EXPENSE_LABELS,
  WORKER_WAGE_LABELS,
  buildFuelShiftEntryInput,
  buildWaterBillingEntryInput,
  computeCostPerKwh,
  computeGasCustodyBalance,
  computeGasTruckSettlement,
  computePartnerDistribution,
  computePowerLoss,
  computePumpSessionBilling,
  computePumpShiftReconciliation,
  computeSolarBundleTotal,
  computeSubscriberBill,
  computeTankDipstickVariance,
  computeWaterMeterTieredBill,
  computeWorkerWage,
  loadStationsState,
  lookupWarrantyBySerial,
  saveStationsState,
  validatePowerMeterReading,
  type FuelType,
  type GasCylinderSize,
  type PowerMeterType,
  type SolarBundleLine,
  type SolarDeviceCategory,
  type StationsOpsState,
  type WaterEnergyMode,
  type WaterExpenseRecord,
  type WorkerWageMode,
} from "@/lib/stations-ops";

type TabId = "water_pump" | "power_loss" | "fuel_shifts" | "gas_custody" | "solar_bundles";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof Zap }> = {
  water_pump: { id: "water_pump", label: "الضخ والآبار والشركاء", icon: Droplets },
  power_loss: { id: "power_loss", label: "الخطوط والفاقد والفوترة", icon: Zap },
  fuel_shifts: { id: "fuel_shifts", label: "المضخات والخزانات والبونات", icon: Fuel },
  gas_custody: { id: "gas_custody", label: "الأسطوانات والعهد والسيارات", icon: Flame },
  solar_bundles: { id: "solar_bundles", label: "السيريال والباقات والسكراب", icon: Sun },
};

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

const DEFAULT_BUNDLE_LINES: SolarBundleLine[] = [
  { name: "ألواح شمسية 550W Mono (×8)", qty: 8, unitPrice: 52000 },
  { name: "بطاريات جل 200Ah (×4)", qty: 4, unitPrice: 135000 },
  { name: "إنفرتر هجين 5kW", qty: 1, unitPrice: 285000 },
  { name: "قواعد تثبيت وكوابل وقواطع", qty: 1, unitPrice: 95000 },
];

export function StationsOpsManager() {
  const { activeCompanyId, businessProfile, company, entries, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);
  const [tankCostMap, setTankCostMap] = useState<Record<string, string>>({});
  const [gasExQtyMap, setGasExQtyMap] = useState<Record<string, string>>({});

  const [state, setState] = useState<StationsOpsState>(() => loadStationsState(activeCompanyId));
  const [pendingOps, setPendingOps] = useState<PendingOpRecord[]>(() =>
    loadPendingOps(activeCompanyId).filter((op) => op.module === "stations"),
  );
  const refreshPendingOps = () => {
    setPendingOps(loadPendingOps(activeCompanyId).filter((op) => op.module === "stations"));
  };
  useEffect(() => {
    const t = window.setTimeout(() => {
      setState(loadStationsState(activeCompanyId));
      refreshPendingOps();
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompanyId]);

  const persist = (next: StationsOpsState): boolean => {
    const ok = saveStationsState(activeCompanyId, next);
    if (ok) setState(next);
    else toast("error", "تعذر حفظ بيانات المحطة محلياً (قد تكون مساحة التخزين ممتلئة).");
    return ok;
  };

  const applyPendingStationRecord = (op: PendingOpRecord): boolean => {
    const payload = op.payload as {
      kind?: string;
      record?: Record<string, unknown>;
    } | undefined;
    if (!payload?.kind || !payload.record) return true;
    const recId = String(payload.record.id || "");
    if (payload.kind === "pump_session") {
      if (state.pumpSessions.some((r) => r.id === recId)) return true;
      return persist({ ...state, pumpSessions: [payload.record as unknown as StationsOpsState["pumpSessions"][number], ...state.pumpSessions] });
    }
    if (payload.kind === "fuel_shift") {
      if (state.fuelShifts.some((r) => r.id === recId)) return true;
      return persist({ ...state, fuelShifts: [payload.record as unknown as StationsOpsState["fuelShifts"][number], ...state.fuelShifts] });
    }
    if (payload.kind === "gas_truck") {
      if (state.gasTrucks.some((r) => r.id === recId)) return true;
      const gt = payload.record as unknown as StationsOpsState["gasTrucks"][number];
      return persist({
        ...state,
        gasStock: applyGasStockForTruckSettlement(state.gasStock, {
          size: gt.size,
          soldCash: gt.soldCash,
          soldCredit: gt.soldCredit,
          returnedEmpty: gt.returnedEmpty,
        }),
        gasTrucks: [gt, ...state.gasTrucks],
      });
    }
    return true;
  };

  const handleReconcilePending = (op: PendingOpRecord) => {
    const res = reconcilePendingOp({
      scopeId: activeCompanyId,
      op,
      entries,
      retrySubmitEntry: submitEntry,
      applyFinal: (_entry, pending) => applyPendingStationRecord(pending),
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
    if (f.waterPumpPartners || businessProfile.id === "water_station") ids.push("water_pump");
    if (f.powerLossBilling || businessProfile.id === "power_station") ids.push("power_loss");
    if (f.fuelPumpsTanks || businessProfile.id === "fuel_station") ids.push("fuel_shifts");
    if (f.gasCylindersCustody || businessProfile.id === "gas_station") ids.push("gas_custody");
    if (f.solarBundlesScrap || businessProfile.id === "solar_energy") ids.push("solar_bundles");
    if (ids.length === 0) ids.push("water_pump", "power_loss", "fuel_shifts", "gas_custody", "solar_bundles");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "water_pump");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "water_pump");

  // ---------- 1. WATER STATION ----------
  const [pumpCustomer, setPumpCustomer] = useState("");
  const [pumpShareholder, setPumpShareholder] = useState(false);
  const [pumpMode, setPumpMode] = useState<WaterEnergyMode>("solar");
  const [pumpRawMin, setPumpRawMin] = useState("180");
  const [pumpCloudMin, setPumpCloudMin] = useState("15");
  const [pumpCloudPct, setPumpCloudPct] = useState("10");
  const [pumpHourlyRate, setPumpHourlyRate] = useState("4500");
  const [pumpPayMode, setPumpPayMode] = useState<"cash" | "credit">("cash");
  const [pumpShareholderRate, setPumpShareholderRate] = useState<number>(() => loadStationsProState(activeCompanyId).waterShareholderRate);

  const effectivePumpRate = resolveEffectivePumpRate(
    Number(pumpHourlyRate) || 0,
    pumpShareholderRate,
    pumpShareholder,
  );

  const pumpPreview = useMemo(
    () =>
      computePumpSessionBilling({
        energyMode: pumpMode,
        rawMinutes: Number(pumpRawMin) || 0,
        cloudDeductionMinutes: Number(pumpCloudMin) || 0,
        cloudDeductionPct: Number(pumpCloudPct) || 0,
        hourlyRate: effectivePumpRate,
      }),
    [pumpMode, pumpRawMin, pumpCloudMin, pumpCloudPct, effectivePumpRate],
  );

  // Drinking water tiered calculator
  const [wmPrev, setWmPrev] = useState("120");
  const [wmCurr, setWmCurr] = useState("148");
  const [wmFixed, setWmFixed] = useState("1000");
  const [wmLimit, setWmLimit] = useState("15");
  const [wmR1, setWmR1] = useState("300");
  const [wmR2, setWmR2] = useState("550");
  const wmPreview = useMemo(
    () =>
      computeWaterMeterTieredBill({
        previousReading: Number(wmPrev) || 0,
        currentReading: Number(wmCurr) || 0,
        fixedFee: Number(wmFixed) || 0,
        tier1LimitM3: Number(wmLimit) || 0,
        tier1Rate: Number(wmR1) || 0,
        tier2Rate: Number(wmR2) || 0,
      }),
    [wmPrev, wmCurr, wmFixed, wmLimit, wmR1, wmR2],
  );

  // Expenses & Partners & Workers
  const [wExpCat, setWExpCat] = useState<WaterExpenseRecord["category"]>("diesel");
  const [wExpDesc, setWExpDesc] = useState("");
  const [wExpAmt, setWExpAmt] = useState("");
  const [wpName, setWpName] = useState("");
  const [wpPct, setWpPct] = useState("25");
  const [wwName, setWwName] = useState("");
  const [wwMode, setWwMode] = useState<WorkerWageMode>("hourly");
  const [wwVal, setWwVal] = useState("1200");
  const [wwHrs, setWwHrs] = useState("40");

  const waterRevenueTotal = useMemo(
    () => round2(state.pumpSessions.reduce((s, r) => s + r.totalAmount, 0)),
    [state.pumpSessions],
  );
  const waterExpenseTotal = useMemo(
    () => round2(state.waterExpenses.reduce((s, r) => s + r.amount, 0)),
    [state.waterExpenses],
  );
  const partnerDist = useMemo(
    () =>
      computePartnerDistribution({
        totalRevenue: waterRevenueTotal,
        totalExpenses: waterExpenseTotal,
        partners: state.waterPartners,
      }),
    [waterRevenueTotal, waterExpenseTotal, state.waterPartners],
  );

  const addPumpSession = (postEntry: boolean) => {
    const cust = pumpCustomer.trim() || "مزارع نقدي";
    if (pumpPreview.totalAmount <= 0) {
      toast("warn", "أدخل زمن الضخ وسعر الساعة لحساب الفاتورة.");
      return;
    }
    const rec = {
      id: makeId("PSN"),
      date: today,
      customerName: cust,
      isShareholder: pumpShareholder,
      energyMode: pumpMode,
      rawMinutes: pumpPreview.rawMinutes,
      cloudDeductionMinutes: Number(pumpCloudMin) || 0,
      cloudDeductionPct: Number(pumpCloudPct) || 0,
      effectiveMinutes: pumpPreview.effectiveMinutes,
      hourlyRate: effectivePumpRate,
      totalAmount: pumpPreview.totalAmount,
      settled: pumpPayMode === "cash",
    };
    if (!postEntry) {
      if (!persist({ ...state, pumpSessions: [rec, ...state.pumpSessions] })) return;
      toast("success", "تم تسجيل جلسة الضخ في سجل المحطة.");
      setPumpCustomer("");
      return;
    }
    const entry = buildWaterBillingEntryInput({
      date: today,
      desc: `جلسة ضخ (${WATER_ENERGY_LABELS[pumpMode]}) - ${cust}`,
      amount: pumpPreview.totalAmount,
      paymentMode: pumpPayMode,
      cur: company.baseCurrency,
    });
    const opRes = executeTwoPhaseOp({
      scopeId: activeCompanyId,
      opKey: makeOpKey("stations", "pump_session", rec.id),
      module: "stations",
      kind: "pump_session",
      label: `جلسة ضخ مياه — ${cust}`,
      amount: rec.totalAmount,
      payload: { kind: "pump_session", record: rec },
      entryInput: entry,
      entries,
      submitEntry,
      persistFinal: () => persist({ ...state, pumpSessions: [rec, ...state.pumpSessions] }),
    });
    refreshPendingOps();
    if (!opRes.ok) {
      if (opRes.phase === "pending_save_failed") toast("error", "تم إيقاف الجلسة قبل الترحيل", opRes.error);
      else if (opRes.phase === "journal_failed") toast("error", opRes.errors[0] || "تعذر ترحيل القيد");
      else toast("error", `تم ترحيل القيد #${opRes.entry.no} وبانتظار المصالحة`, opRes.error);
      return;
    }
    if (opRes.phase === "committed_cleanup_failed") toast("warn", `تم تسجيل الجلسة والقيد #${opRes.entry.no}`, opRes.warning);
    else toast("success", `تم تسجيل الجلسة وترحيل القيد #${opRes.entry.no}`);
    setPumpCustomer("");
  };

  const addWaterExpense = () => {
    const amt = Number(wExpAmt) || 0;
    if (amt <= 0) { toast("warn", "أدخل مبلغ المصروف."); return; }
    persist({
      ...state,
      waterExpenses: [
        { id: makeId("WX"), date: today, category: wExpCat, desc: wExpDesc.trim() || WATER_EXPENSE_LABELS[wExpCat], amount: amt },
        ...state.waterExpenses,
      ],
    });
    setWExpDesc("");
    setWExpAmt("");
    toast("success", "تم تسجيل مصروف التشغيل.");
  };

  // ---------- 2. POWER STATION ----------
  const [psName, setPsName] = useState("");
  const [psFeeder, setPsFeeder] = useState("خط أ - الحي الشمالي");
  const [psMeterNo, setPsMeterNo] = useState("");
  const [psType, setPsType] = useState<PowerMeterType>("residential");
  const [psAmps, setPsAmps] = useState("10");
  const [psDeposit, setPsDeposit] = useState("25000");
  const [psPrev, setPsPrev] = useState("0");
  const [psCurr, setPsCurr] = useState("120");
  const [psRate, setPsRate] = useState("280");
  const [psFee, setPsFee] = useState("1000");
  const [psPrepaid, setPsPrepaid] = useState(false);

  const psValidation = useMemo(() => validatePowerMeterReading(Number(psPrev) || 0, Number(psCurr) || 0), [psPrev, psCurr]);
  const totalBilledKwh = useMemo(
    () =>
      round2(
        state.powerSubscribers.reduce((s, sub) => s + Math.max(0, sub.currentReading - sub.previousReading), 0),
      ),
    [state.powerSubscribers],
  );
  const powerLoss = useMemo(
    () => computePowerLoss(state.powerGeneratedKwh, totalBilledKwh),
    [state.powerGeneratedKwh, totalBilledKwh],
  );
  const costPerKwh = useMemo(
    () => computeCostPerKwh(state.powerFuelOilCost, state.powerGeneratedKwh),
    [state.powerFuelOilCost, state.powerGeneratedKwh],
  );

  const addPowerSubscriber = () => {
    if (!psName.trim() || !psMeterNo.trim()) { toast("warn", "أدخل اسم المشترك ورقم العداد."); return; }
    if (!psValidation.valid) { toast("warn", psValidation.warning || "القراءة غير صحيحة."); return; }
    persist({
      ...state,
      powerSubscribers: [
        {
          id: makeId("PS"),
          name: psName.trim(),
          feederLine: psFeeder.trim() || "خط عام",
          meterNo: psMeterNo.trim(),
          meterType: psType,
          breakerAmps: Number(psAmps) || 10,
          depositAmount: Number(psDeposit) || 0,
          previousReading: Number(psPrev) || 0,
          currentReading: Number(psCurr) || 0,
          ratePerKwh: Number(psRate) || 280,
          monthlyFee: Number(psFee) || 0,
          arrears: 0,
          prepaidCredit: psPrepaid,
          disconnected: false,
          reconnectFee: psType === "commercial" ? 5000 : 3000,
        },
        ...state.powerSubscribers,
      ],
    });
    setPsName("");
    setPsMeterNo("");
    toast("success", "تم إضافة المشترك والعداد بنجاح.");
  };

  // ---------- 3. FUEL STATION ----------
  const [fsPump, setFsPump] = useState("مضخة 1 - بترول");
  const [fsFuelType, setFsFuelType] = useState<FuelType>("petrol");
  const [fsOpen, setFsOpen] = useState("104500");
  const [fsClose, setFsClose] = useState("105320");
  const [fsPrice, setFsPrice] = useState("950");
  const [fsCash, setFsCash] = useState("650000");
  const [fsCoupons, setFsCoupons] = useState("100000");
  const [fsCard, setFsCard] = useState("25000");
  const [fsNote, setFsNote] = useState("");

  const fsRec = useMemo(
    () =>
      computePumpShiftReconciliation({
        openingMeter: Number(fsOpen) || 0,
        closingMeter: Number(fsClose) || 0,
        unitPrice: Number(fsPrice) || 0,
        cash: Number(fsCash) || 0,
        creditCoupons: Number(fsCoupons) || 0,
        card: Number(fsCard) || 0,
      }),
    [fsOpen, fsClose, fsPrice, fsCash, fsCoupons, fsCard],
  );

  // Coupon book entry
  const [cpBook, setCpBook] = useState("BK-2026-01");
  const [cpCompany, setCpCompany] = useState("");
  const [cpPlate, setCpPlate] = useState("");
  const [cpDriver, setCpDriver] = useState("");
  const [cpLiters, setCpLiters] = useState("60");
  const [cpType, setCpType] = useState<FuelType>("diesel");

  const saveFuelShift = (postEntry: boolean) => {
    if (!fsRec.valid) { toast("warn", "قراءة الإغلاق أقل من قراءة الافتتاح."); return; }
    const rec = {
      id: makeId("SH"),
      date: today,
      pumpLabel: fsPump.trim() || "مضخة 1",
      fuelType: fsFuelType,
      openingMeter: Number(fsOpen) || 0,
      closingMeter: Number(fsClose) || 0,
      unitPrice: Number(fsPrice) || 0,
      cashCollected: Number(fsCash) || 0,
      creditCoupons: Number(fsCoupons) || 0,
      cardCollected: Number(fsCard) || 0,
      litersSold: fsRec.litersSold,
      expectedAmount: fsRec.expectedAmount,
      collectedAmount: fsRec.collectedAmount,
      variance: fsRec.variance,
      priceChangeNote: fsNote.trim() || undefined,
    };
    if (!(postEntry && fsRec.expectedAmount > 0)) {
      if (!persist({ ...state, fuelShifts: [rec, ...state.fuelShifts] })) return;
      toast("success", "تم حفظ تسوية الوردية.");
      return;
    }
    const entry = buildFuelShiftEntryInput({
      date: today,
      desc: `تسوية وردية ${rec.pumpLabel} (${rec.litersSold} لتر)`,
      cash: rec.cashCollected,
      creditCoupons: rec.creditCoupons,
      card: rec.cardCollected,
      expectedAmount: rec.expectedAmount,
      cur: company.baseCurrency,
    });
    const opRes = executeTwoPhaseOp({
      scopeId: activeCompanyId,
      opKey: makeOpKey("stations", "fuel_shift", rec.id),
      module: "stations",
      kind: "fuel_shift",
      label: `وردية وقود — ${rec.pumpLabel}`,
      amount: rec.expectedAmount,
      payload: { kind: "fuel_shift", record: rec },
      entryInput: entry,
      entries,
      submitEntry,
      persistFinal: () => persist({ ...state, fuelShifts: [rec, ...state.fuelShifts] }),
    });
    refreshPendingOps();
    if (!opRes.ok) {
      if (opRes.phase === "pending_save_failed") toast("error", "تم إيقاف الوردية قبل الترحيل", opRes.error);
      else if (opRes.phase === "journal_failed") toast("error", opRes.errors[0] || "تعذر ترحيل القيد");
      else toast("error", `تم ترحيل قيد الوردية #${opRes.entry.no} وبانتظار المصالحة`, opRes.error);
      return;
    }
    if (opRes.phase === "committed_cleanup_failed") toast("warn", `تم ترحيل قيد الوردية #${opRes.entry.no}`, opRes.warning);
    else toast("success", `تم ترحيل قيد الوردية #${opRes.entry.no}`);
  };

  const addFuelCoupon = () => {
    const lit = Number(cpLiters) || 0;
    const liveTankPrice = state.fuelTanks.find((t) => t.fuelType === cpType)?.unitPrice;
    const price = liveTankPrice && liveTankPrice > 0 ? liveTankPrice : (Number(fsPrice) || 0);
    if (!cpCompany.trim() || lit <= 0) { toast("warn", "أدخل اسم الشركة وعدد اللترات."); return; }
    if (price <= 0) { toast("warn", "حدد سعر اللتر في الخزان أو الوردية أولاً."); return; }
    persist({
      ...state,
      fuelCoupons: [
        {
          id: makeId("CP"),
          date: today,
          couponBookNo: cpBook.trim() || "BK-1",
          companyName: cpCompany.trim(),
          plateNumber: cpPlate.trim() || "—",
          driverName: cpDriver.trim() || "—",
          fuelType: cpType,
          liters: lit,
          amount: round2(lit * price),
        },
        ...state.fuelCoupons,
      ],
    });
    setCpCompany("");
    setCpPlate("");
    setCpDriver("");
    toast("success", "تم تسجيل البون الآجل.");
  };

  // ---------- 4. GAS STATION ----------
  const gasBalance = useMemo(() => computeGasCustodyBalance(state.gasStock), [state.gasStock]);
  const centralTankVariance = useMemo(
    () =>
      computeTankDipstickVariance({
        openingLiters: state.centralTankKgBook,
        deliveriesLiters: 0,
        pumpSalesLiters: 0,
        measuredLiters: state.centralTankKgMeasured,
      }),
    [state.centralTankKgBook, state.centralTankKgMeasured],
  );

  const [gcParty, setGcParty] = useState("");
  const [gcSize, setGcSize] = useState<GasCylinderSize>("domestic");
  const [gcQty, setGcQty] = useState("5");
  const [gcDeposit, setGcDeposit] = useState("90000");

  const [gtDriver, setGtDriver] = useState("");
  const [gtSize, setGtSize] = useState<GasCylinderSize>("domestic");
  const [gtDispatched, setGtDispatched] = useState("60");
  const [gtSoldCash, setGtSoldCash] = useState("42");
  const [gtSoldCredit, setGtSoldCredit] = useState("8");
  const [gtRetEmpty, setGtRetEmpty] = useState("48");
  const [gtRemFull, setGtRemFull] = useState("10");

  const gtUnitPrice = useMemo(
    () => state.gasStock.find((s) => s.size === gtSize)?.unitPrice ?? 7500,
    [state.gasStock, gtSize],
  );
  const gtPreview = useMemo(
    () =>
      computeGasTruckSettlement({
        dispatchedFull: Number(gtDispatched) || 0,
        soldCash: Number(gtSoldCash) || 0,
        soldCredit: Number(gtSoldCredit) || 0,
        returnedEmpty: Number(gtRetEmpty) || 0,
        remainingFull: Number(gtRemFull) || 0,
        unitPrice: gtUnitPrice,
      }),
    [gtDispatched, gtSoldCash, gtSoldCredit, gtRetEmpty, gtRemFull, gtUnitPrice],
  );

  const addGasCustody = () => {
    if (!gcParty.trim()) { toast("warn", "أدخل اسم العميل أو الموزع."); return; }
    const qty = Math.max(1, Number(gcQty) || 1);
    persist({
      ...state,
      gasStock: applyGasStockForCustodyOut(state.gasStock, gcSize, qty),
      gasCustody: [
        {
          id: makeId("GC"),
          partyName: gcParty.trim(),
          size: gcSize,
          cylindersHeld: qty,
          depositPaid: Math.max(0, Number(gcDeposit) || 0),
          date: today,
        },
        ...state.gasCustody,
      ],
    });
    setGcParty("");
    toast("success", "تم تسجيل عهدة الأسطوانات وخصم الممتلئ من المخزون تلقائياً.");
  };

  const returnGasCustody = (id: string) => {
    const rec = state.gasCustody.find((c) => c.id === id);
    if (!rec) return;
    persist({
      ...state,
      gasStock: applyGasStockForCustodyReturn(state.gasStock, rec.size, rec.cylindersHeld),
      gasCustody: state.gasCustody.filter((c) => c.id !== id),
    });
    toast("success", `تم إرجاع ${rec.cylindersHeld} أسطوانة فارغة واسترداد عهدة ${rec.partyName}.`);
  };

  const addGasTruck = (postEntry = false) => {
    if (!gtDriver.trim()) { toast("warn", "أدخل اسم السائق / الموزع."); return; }
    const rec = {
      id: makeId("GT"),
      date: today,
      driverName: gtDriver.trim(),
      size: gtSize,
      dispatchedFull: Number(gtDispatched) || 0,
      soldCash: Number(gtSoldCash) || 0,
      soldCredit: Number(gtSoldCredit) || 0,
      returnedEmpty: Number(gtRetEmpty) || 0,
      remainingFull: Number(gtRemFull) || 0,
      unitPrice: gtUnitPrice,
    };
    const persistTruck = () =>
      persist({
        ...state,
        gasStock: applyGasStockForTruckSettlement(state.gasStock, {
          size: rec.size,
          soldCash: rec.soldCash,
          soldCredit: rec.soldCredit,
          returnedEmpty: rec.returnedEmpty,
        }),
        gasTrucks: [rec, ...state.gasTrucks],
      });
    if (!(postEntry && (gtPreview.cashDue > 0 || gtPreview.creditDue > 0))) {
      if (!persistTruck()) return;
      toast("success", `تم حفظ تسوية سيارة ${rec.driverName} وتحديث مخزون الأسطوانات.`);
      return;
    }
    const opRes = executeTwoPhaseOp({
      scopeId: activeCompanyId,
      opKey: makeOpKey("stations", "gas_truck", rec.id),
      module: "stations",
      kind: "gas_truck",
      label: `تسوية سيارة غاز — ${rec.driverName}`,
      amount: gtPreview.cashDue + gtPreview.creditDue,
      payload: { kind: "gas_truck", record: rec },
      entryInput: buildGasTruckSettlementEntry({
        date: today,
        driverName: rec.driverName,
        cashDue: gtPreview.cashDue,
        creditDue: gtPreview.creditDue,
      }),
      entries,
      submitEntry,
      persistFinal: persistTruck,
    });
    refreshPendingOps();
    if (!opRes.ok) {
      if (opRes.phase === "pending_save_failed") toast("error", "تم إيقاف التسوية قبل الترحيل", opRes.error);
      else if (opRes.phase === "journal_failed") toast("error", opRes.errors[0] || "تعذر ترحيل القيد");
      else toast("error", `تم ترحيل قيد سيارة ${rec.driverName} (#${opRes.entry.no}) وبانتظار المصالحة`, opRes.error);
      return;
    }
    if (opRes.phase === "committed_cleanup_failed") toast("warn", `تم ترحيل قيد سيارة ${rec.driverName} (#${opRes.entry.no})`, opRes.warning);
    else toast("success", `تم ترحيل قيد سيارة ${rec.driverName} (#${opRes.entry.no}) وتحديث مخزون الأسطوانات.`);
    setGtDriver("");
  };

  // ---------- 5. SOLAR ENERGY ----------
  const [serialQuery, setSerialQuery] = useState("");
  const [sdSerial, setSdSerial] = useState("");
  const [sdCategory, setSdCategory] = useState<SolarDeviceCategory>("battery");
  const [sdModel, setSdModel] = useState("");
  const [sdCustomer, setSdCustomer] = useState("");
  const [sdMonths, setSdMonths] = useState("12");

  const warrantyResults = useMemo(
    () => lookupWarrantyBySerial(state.solarDevices, serialQuery, today),
    [state.solarDevices, serialQuery, today],
  );

  const [bundleLines, setBundleLines] = useState<SolarBundleLine[]>(DEFAULT_BUNDLE_LINES);
  const [installFee, setInstallFee] = useState("85000");
  const [scrapValue, setScrapValue] = useState("45000");
  const [scrapCountAdd, setScrapCountAdd] = useState("2");

  const bundleSummary = useMemo(
    () => computeSolarBundleTotal(bundleLines, Number(installFee) || 0, Number(scrapValue) || 0),
    [bundleLines, installFee, scrapValue],
  );

  const [tvCustomer, setTvCustomer] = useState("");
  const [tvTech, setTvTech] = useState("");
  const [tvKw, setTvKw] = useState("5kW هجين");
  const [tvDate, setTvDate] = useState(today);
  const [tvTaskType, setTvTaskType] = useState<"install" | "maintenance" | "warranty">("install");

  const addSolarDevice = () => {
    if (!sdSerial.trim() || !sdModel.trim()) { toast("warn", "أدخل الرقم التسلسلي والموديل."); return; }
    persist({
      ...state,
      solarDevices: [
        {
          id: makeId("SD"),
          serialNo: sdSerial.trim(),
          category: sdCategory,
          model: sdModel.trim(),
          customerName: sdCustomer.trim() || "عميل نقدي",
          soldDate: today,
          warrantyMonths: Math.max(1, Number(sdMonths) || 12),
        },
        ...state.solarDevices,
      ],
    });
    setSdSerial("");
    setSdModel("");
    setSdCustomer("");
    toast("success", "تم تسجيل السيريال وتفعيل الضمان.");
  };

  return (
    <div className="space-y-5">
      <PendingOpsReconcileBar
        pendingOps={pendingOps}
        entries={entries}
        onReconcile={handleReconcilePending}
        onCancel={handleCancelPending}
      />
      {/* Header */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 via-orange-500 to-sky-600 text-white shadow-lg shadow-amber-500/20">
            <Zap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">
              {businessProfile.name}
            </h1>
            <p className="text-xs text-slate-500">
              {businessProfile.description}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {businessProfile.id === "solar_energy" && (
            <Link href="/quotes" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
              <ShieldCheck className="h-3.5 w-3.5" /> عروض الأسعار
            </Link>
          )}
          <Link href="/parties" className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] transition hover:bg-surface-2">
            <Users className="h-3.5 w-3.5" /> {businessProfile.labels.customers}
          </Link>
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

      {/* ==================== TAB 1: WATER STATIONS ==================== */}
      {currentTab === "water_pump" && (
        <div className="space-y-5">
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">إيرادات جلسات الضخ</div>
              <div className="mt-1 text-lg font-extrabold text-sky-700">{money(waterRevenueTotal)}</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">مصروفات الديزل والصيانة</div>
              <div className="mt-1 text-lg font-extrabold text-amber-700">{money(waterExpenseTotal)}</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">صافي الربح للتوزيع</div>
              <div className={`mt-1 text-lg font-extrabold ${partnerDist.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                {money(partnerDist.netProfit)}
              </div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">عدد الجلسات المسجلة</div>
              <div className="mt-1 text-lg font-extrabold text-slate-900">{state.pumpSessions.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Pump Session Form */}
            <div className="surface-card space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <CloudRain className="h-4 w-4 text-sky-600" /> تسجيل جلسة ضخ وخصم الغيوم
                </h2>
                <Badge tone="blue">{WATER_ENERGY_LABELS[pumpMode]}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="المزارع / المستفيد">
                  <input className={inputCls} value={pumpCustomer} onChange={(e) => setPumpCustomer(e.target.value)} placeholder="مثال: مزرعة الوادي" />
                </Field>
                <Field label="مصدر الطاقة">
                  <select className={inputCls} value={pumpMode} onChange={(e) => setPumpMode(e.target.value as WaterEnergyMode)}>
                    <option value="solar">طاقة شمسية</option>
                    <option value="diesel">ديزل</option>
                    <option value="hybrid">هجين (ديزل + شمسية)</option>
                  </select>
                </Field>
                <Field label="إجمالي الزمن (بالدقائق)">
                  <input type="number" className={inputCls} value={pumpRawMin} onChange={(e) => setPumpRawMin(e.target.value)} />
                </Field>
                <Field label="سعر الساعة">
                  <input type="number" className={inputCls} value={pumpHourlyRate} onChange={(e) => setPumpHourlyRate(e.target.value)} />
                </Field>
                <Field label="خصم الغيوم (دقائق)">
                  <input type="number" className={inputCls} value={pumpCloudMin} onChange={(e) => setPumpCloudMin(e.target.value)} disabled={pumpMode === "diesel"} />
                </Field>
                <Field label="خصم ضعف الشمس (%)">
                  <input type="number" className={inputCls} value={pumpCloudPct} onChange={(e) => setPumpCloudPct(e.target.value)} disabled={pumpMode === "diesel"} />
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                  <input type="checkbox" checked={pumpShareholder} onChange={(e) => setPumpShareholder(e.target.checked)} />
                  تسعيرة مساهم / شريك
                </label>
                <select className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold" value={pumpPayMode} onChange={(e) => setPumpPayMode(e.target.value as "cash" | "credit")}>
                  <option value="cash">تحصيل نقدي (1101)</option>
                  <option value="credit">آجل على حساب العميل (1121)</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-sky-100 bg-sky-50/70 p-3 text-center">
                <div>
                  <div className="text-[10px] text-slate-500">المخصوم</div>
                  <div className="text-sm font-extrabold text-amber-700">{pumpPreview.deductedMinutes} د</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">الزمن الفعلي</div>
                  <div className="text-sm font-extrabold text-sky-700">{pumpPreview.effectiveMinutes} د ({pumpPreview.effectiveHours} س)</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">المستحق</div>
                  <div className="text-sm font-extrabold text-emerald-700">{money(pumpPreview.totalAmount)}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => addPumpSession(true)}>
                  <Plus className="h-4 w-4" /> تسجيل وترحيل قيد
                </Btn>
                <Btn variant="ghost" onClick={() => addPumpSession(false)}>حفظ بالسجل فقط</Btn>
              </div>
            </div>

            {/* Tiered drinking water meter calculator */}
            <div className="surface-card space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Droplets className="h-4 w-4 text-cyan-600" /> حاسبة شرائح مياه الشرب (م³)
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="قراءة سابقة"><input type="number" className={inputCls} value={wmPrev} onChange={(e) => setWmPrev(e.target.value)} /></Field>
                <Field label="قراءة حالية"><input type="number" className={inputCls} value={wmCurr} onChange={(e) => setWmCurr(e.target.value)} /></Field>
                <Field label="رسوم ثابتة"><input type="number" className={inputCls} value={wmFixed} onChange={(e) => setWmFixed(e.target.value)} /></Field>
                <Field label="حد الشريحة الأولى م³"><input type="number" className={inputCls} value={wmLimit} onChange={(e) => setWmLimit(e.target.value)} /></Field>
                <Field label="سعر الشريحة 1"><input type="number" className={inputCls} value={wmR1} onChange={(e) => setWmR1(e.target.value)} /></Field>
                <Field label="سعر الشريحة 2"><input type="number" className={inputCls} value={wmR2} onChange={(e) => setWmR2(e.target.value)} /></Field>
              </div>
              {wmPreview.valid ? (
                <div className="grid grid-cols-2 gap-2 rounded-2xl border border-cyan-100 bg-cyan-50/60 p-3 text-xs sm:grid-cols-4">
                  <div><span className="block text-[10px] text-slate-500">الاستهلاك</span><strong className="text-slate-900">{wmPreview.consumedM3} م³</strong></div>
                  <div><span className="block text-[10px] text-slate-500">شريحة 1</span><strong className="text-slate-900">{wmPreview.tier1M3} م³</strong></div>
                  <div><span className="block text-[10px] text-slate-500">شريحة 2</span><strong className="text-amber-700">{wmPreview.tier2M3} م³</strong></div>
                  <div><span className="block text-[10px] text-slate-500">إجمالي الفاتورة</span><strong className="text-emerald-700">{money(wmPreview.totalDue)}</strong></div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  <AlertTriangle className="h-4 w-4" /> القراءة الحالية أقل من القراءة السابقة.
                </div>
              )}

              {/* Diesel & Maintenance Expense Log */}
              <div className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-xs font-extrabold text-slate-800">تسجيل ديزل / زيت / صيانة</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <select className={inputCls} value={wExpCat} onChange={(e) => setWExpCat(e.target.value as WaterExpenseRecord["category"])}>
                    {Object.entries(WATER_EXPENSE_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                  <input className={inputCls} value={wExpDesc} onChange={(e) => setWExpDesc(e.target.value)} placeholder="البيان" />
                  <input type="number" className={inputCls} value={wExpAmt} onChange={(e) => setWExpAmt(e.target.value)} placeholder="المبلغ" />
                  <Btn variant="primary" onClick={addWaterExpense}>إضافة</Btn>
                </div>
                {state.waterExpenses.length > 0 && (
                  <div className="mt-3 max-h-36 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                    {state.waterExpenses.map((ex) => (
                      <div key={ex.id} className="flex items-center justify-between gap-2 border-b border-slate-50 py-1.5">
                        <span className="truncate"><strong>{WATER_EXPENSE_LABELS[ex.category]}</strong> — {ex.desc}</span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-bold text-amber-700">{money(ex.amount)}</span>
                          <button
                            type="button"
                            aria-label="حذف المصروف"
                            onClick={() => persist({ ...state, waterExpenses: state.waterExpenses.filter((x) => x.id !== ex.id) })}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Partners & Workers */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="surface-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">توزيع الأرباح والمصاريف على الشركاء</h2>
                <Badge tone={Math.abs(partnerDist.totalSharePct - 100) < 0.01 ? "green" : "amber"}>
                  إجمالي النسب: {partnerDist.totalSharePct}%
                </Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="py-2">الشريك</th>
                      <th className="py-2">النسبة</th>
                      <th className="py-2">الحصة من الصافي</th>
                      <th className="py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.waterPartners.map((p) => {
                      const share = partnerDist.shares.find((s) => s.name === p.name)?.amount ?? 0;
                      return (
                        <tr key={p.id} className="border-b border-slate-50">
                          <td className="py-2 font-bold text-slate-800">{p.name}</td>
                          <td className="py-2">{p.sharePct}%</td>
                          <td className={`py-2 font-extrabold ${share >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{money(share)}</td>
                          <td className="py-2 text-left">
                            <button
                              type="button"
                              onClick={() => persist({ ...state, waterPartners: state.waterPartners.filter((x) => x.id !== p.id) })}
                              className="text-slate-400 hover:text-rose-600"
                              aria-label="حذف الشريك"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_96px_auto] sm:items-center">
                <input className={inputCls} value={wpName} onChange={(e) => setWpName(e.target.value)} placeholder="اسم شريك جديد" />
                <input type="number" className={inputCls} value={wpPct} onChange={(e) => setWpPct(e.target.value)} placeholder="النسبة %" />
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (!wpName.trim()) return;
                    persist({ ...state, waterPartners: [...state.waterPartners, { id: makeId("WP"), name: wpName.trim(), sharePct: Number(wpPct) || 0 }] });
                    setWpName("");
                  }}
                >
                  إضافة شريك
                </Btn>
              </div>
            </div>

            <div className="surface-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">أجور المشغلين والعمال</h2>
                <Link href="/payroll" className="text-[11px] font-bold text-sky-600 hover:underline">الرواتب ←</Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="py-2">العامل</th>
                      <th className="py-2">النظام</th>
                      <th className="py-2">المستحق</th>
                      <th className="py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.waterWorkers.map((w) => {
                      const wage = computeWorkerWage({ mode: w.mode, value: w.value, hoursWorked: w.hoursWorked, revenue: waterRevenueTotal });
                      return (
                        <tr key={w.id} className="border-b border-slate-50">
                          <td className="py-2 font-bold text-slate-800">{w.name}</td>
                          <td className="py-2 text-slate-600">{WORKER_WAGE_LABELS[w.mode]}</td>
                          <td className="py-2 font-extrabold text-sky-700">{money(wage)}</td>
                          <td className="py-2 text-left">
                            <button
                              type="button"
                              onClick={() => persist({ ...state, waterWorkers: state.waterWorkers.filter((x) => x.id !== w.id) })}
                              className="text-slate-400 hover:text-rose-600"
                              aria-label="حذف العامل"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input className={inputCls} value={wwName} onChange={(e) => setWwName(e.target.value)} placeholder="الاسم" />
                <select className={inputCls} value={wwMode} onChange={(e) => setWwMode(e.target.value as WorkerWageMode)}>
                  <option value="fixed">ثابت</option>
                  <option value="hourly">بالساعة</option>
                  <option value="percent">نسبة %</option>
                </select>
                <input type="number" className={inputCls} value={wwVal} onChange={(e) => setWwVal(e.target.value)} placeholder="القيمة / %" />
                <input type="number" className={inputCls} value={wwHrs} onChange={(e) => setWwHrs(e.target.value)} placeholder="الساعات" disabled={wwMode !== "hourly"} />
              </div>
              <Btn
                variant="ghost"
                onClick={() => {
                  if (!wwName.trim()) return;
                  persist({
                    ...state,
                    waterWorkers: [
                      ...state.waterWorkers,
                      { id: makeId("WW"), name: wwName.trim(), mode: wwMode, value: Number(wwVal) || 0, hoursWorked: Number(wwHrs) || 0 },
                    ],
                  });
                  setWwName("");
                }}
              >
                <Plus className="h-3.5 w-3.5" /> إضافة عامل
              </Btn>
            </div>
          </div>

          {state.pumpSessions.length > 0 && (
            <div className="surface-card p-5">
              <h3 className="mb-3 text-sm font-extrabold text-slate-900">سجل جلسات الضخ الأخيرة</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="py-2">التاريخ</th>
                      <th className="py-2">المستفيد</th>
                      <th className="py-2">الطاقة</th>
                      <th className="py-2">الفعلي</th>
                      <th className="py-2">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.pumpSessions.map((r) => (
                      <tr key={r.id} className="border-b border-slate-50">
                        <td className="py-2 text-slate-500">{r.date}</td>
                        <td className="py-2 font-bold text-slate-800">{r.customerName} {r.isShareholder && <Badge tone="blue">مساهم</Badge>}</td>
                        <td className="py-2">{WATER_ENERGY_LABELS[r.energyMode]}</td>
                        <td className="py-2">{r.effectiveMinutes} د</td>
                        <td className="py-2 font-extrabold text-emerald-700">{money(r.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <WaterProSuitePanel
            companyId={activeCompanyId}
            companyName={company.name}
            today={today}
            state={state}
            money={money}
            toast={toast}
            submitEntry={submitEntry}
            onUseTimerMinutes={(m) => setPumpRawMin(String(m))}
            onShareholderRateChange={(r) => setPumpShareholderRate(r)}
            onBillingEntry={(desc, amount) => {
              const res = submitEntry(
                buildWaterBillingEntryInput({ date: today, desc, amount, paymentMode: "credit", cur: company.baseCurrency }),
                "post",
              );
              if (res.ok) toast("success", `تم ترحيل فاتورة العداد (${res.entry?.no ?? ""}).`);
              else toast("error", res.errors[0] || "تعذر الترحيل");
            }}
          />
        </div>
      )}

      {/* ==================== TAB 2: POWER STATIONS ==================== */}
      {currentTab === "power_loss" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">الطاقة المولّدة (ك.و.س)</div>
              <input
                type="number"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-base font-extrabold text-slate-900"
                value={state.powerGeneratedKwh}
                onChange={(e) => persist({ ...state, powerGeneratedKwh: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">نسبة الفاقد الكهربائي</div>
              <div className={`mt-1 text-lg font-extrabold ${powerLoss.lossPct > 15 ? "text-rose-700" : "text-amber-700"}`}>
                {powerLoss.lossPct}% <span className="text-xs font-semibold text-slate-500">({powerLoss.lossKwh} ك.و.س)</span>
              </div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">تكلفة الديزل والزيت</div>
              <input
                type="number"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-base font-extrabold text-slate-900"
                value={state.powerFuelOilCost}
                onChange={(e) => persist({ ...state, powerFuelOilCost: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">تكلفة الكيلووات الواحد</div>
              <div className="mt-1 text-lg font-extrabold text-sky-700">{money(costPerKwh)}</div>
            </div>
          </div>

          <div className="surface-card space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Activity className="h-4 w-4 text-amber-600" /> تسجيل مشترك وقراءة عداد مع كشف القفزات الشاذة
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="اسم المشترك"><input className={inputCls} value={psName} onChange={(e) => setPsName(e.target.value)} /></Field>
              <Field label="الخط / المغذي"><input className={inputCls} value={psFeeder} onChange={(e) => setPsFeeder(e.target.value)} /></Field>
              <Field label="رقم العداد"><input className={inputCls} value={psMeterNo} onChange={(e) => setPsMeterNo(e.target.value)} placeholder="EL-3012" /></Field>
              <Field label="نوع العداد">
                <select className={inputCls} value={psType} onChange={(e) => setPsType(e.target.value as PowerMeterType)}>
                  <option value="residential">منزلي</option>
                  <option value="commercial">تجاري</option>
                </select>
              </Field>
              <Field label="الأمبير"><input type="number" className={inputCls} value={psAmps} onChange={(e) => setPsAmps(e.target.value)} /></Field>
              <Field label="التأمين المسترد"><input type="number" className={inputCls} value={psDeposit} onChange={(e) => setPsDeposit(e.target.value)} /></Field>
              <Field label="قراءة سابقة"><input type="number" className={inputCls} value={psPrev} onChange={(e) => setPsPrev(e.target.value)} /></Field>
              <Field label="قراءة حالية"><input type="number" className={inputCls} value={psCurr} onChange={(e) => setPsCurr(e.target.value)} /></Field>
              <Field label="سعر الكيلووات"><input type="number" className={inputCls} value={psRate} onChange={(e) => setPsRate(e.target.value)} /></Field>
              <Field label="الاشتراك الشهري"><input type="number" className={inputCls} value={psFee} onChange={(e) => setPsFee(e.target.value)} /></Field>
              <div className="flex items-end">
                <label className="inline-flex items-center gap-2 pb-2 text-xs font-bold text-slate-700">
                  <input type="checkbox" checked={psPrepaid} onChange={(e) => setPsPrepaid(e.target.checked)} /> عداد مسبق الدفع (كرت)
                </label>
              </div>
              <div className="flex items-end">
                <Btn variant="primary" onClick={addPowerSubscriber} className="w-full justify-center">
                  <Plus className="h-4 w-4" /> حفظ المشترك
                </Btn>
              </div>
            </div>
            {psValidation.warning && (
              <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold ${psValidation.valid ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-700"}`}>
                <AlertTriangle className="h-4 w-4" /> {psValidation.warning}
              </div>
            )}
          </div>

          <div className="surface-card p-5">
            <h3 className="mb-3 text-sm font-extrabold text-slate-900">كشف المشتركين والمتأخرات ورسوم إعادة التوصيل</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="py-2">المشترك / العداد</th>
                    <th className="py-2">الخط</th>
                    <th className="py-2">النوع / أمبير</th>
                    <th className="py-2">الاستهلاك</th>
                    <th className="py-2">المستحق</th>
                    <th className="py-2">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {state.powerSubscribers.map((sub) => {
                    const consumed = Math.max(0, sub.currentReading - sub.previousReading);
                    const bill = computeSubscriberBill({
                      consumed,
                      rate: sub.ratePerKwh,
                      monthlyFee: sub.monthlyFee,
                      arrears: sub.arrears,
                      reconnectFee: sub.disconnected ? sub.reconnectFee : 0,
                    });
                    return (
                      <tr key={sub.id} className="border-b border-slate-50">
                        <td className="py-2.5 font-bold text-slate-900">
                          {sub.name}
                          <div className="text-[10px] font-normal text-slate-500">{sub.meterNo} • تأمين {money(sub.depositAmount)}</div>
                        </td>
                        <td className="py-2.5 text-slate-600">{sub.feederLine}</td>
                        <td className="py-2.5">
                          <Badge tone={sub.meterType === "commercial" ? "navy" : "blue"}>
                            {sub.meterType === "commercial" ? "تجاري" : "منزلي"} {sub.breakerAmps}A
                          </Badge>
                        </td>
                        <td className="py-2.5 font-bold">{consumed} ك.و.س</td>
                        <td className="py-2.5 font-extrabold text-emerald-700">{money(bill.totalDue)}</td>
                        <td className="py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                persist({
                                  ...state,
                                  powerSubscribers: state.powerSubscribers.map((x) =>
                                    x.id === sub.id ? { ...x, disconnected: !x.disconnected } : x,
                                  ),
                                })
                              }
                            >
                              <Badge tone={sub.disconnected ? "red" : "green"}>
                                {sub.disconnected ? `مفصول (+${money(sub.reconnectFee)})` : sub.prepaidCredit ? "كرت نشط" : "متصل"}
                              </Badge>
                            </button>
                            <button
                              type="button"
                              aria-label="حذف المشترك"
                              onClick={() => persist({ ...state, powerSubscribers: state.powerSubscribers.filter((x) => x.id !== sub.id) })}
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {state.powerSubscribers.length === 0 && (
                    <tr><td colSpan={6} className="p-4 text-center text-xs text-slate-400">لا يوجد مشتركون مسجلون بعد.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <PowerProSuitePanel
            companyId={activeCompanyId}
            today={today}
            subscribers={state.powerSubscribers}
            money={money}
            toast={toast}
            onArrearsChange={(id, newArrears) =>
              persist({
                ...state,
                powerSubscribers: state.powerSubscribers.map((x) =>
                  x.id === id ? { ...x, arrears: newArrears } : x,
                ),
              })
            }
          />
        </div>
      )}

      {/* ==================== TAB 3: FUEL STATIONS ==================== */}
      {currentTab === "fuel_shifts" && (
        <div className="space-y-5">
          {/* Dipstick Underground Tanks */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {state.fuelTanks.length === 0 && (
              <div className="surface-card md:col-span-2 p-5 text-center text-xs text-slate-500">
                لا توجد خزانات مضافة بعد — أضف أول خزان وقود أدناه لتفعيل مؤشرات الامتلاء وكشف التبخر والمياه.
              </div>
            )}
            {state.fuelTanks.map((tank) => {
              const v = computeTankDipstickVariance({
                openingLiters: tank.openingLiters,
                deliveriesLiters: tank.deliveriesLiters,
                pumpSalesLiters: tank.pumpSalesLiters,
                measuredLiters: tank.measuredDipstickLiters,
              });
              const proFuel = loadStationsProState(activeCompanyId);
              const cap = proFuel.tankCapacities[tank.id] ?? Math.max(30000, v.bookBalance);
              const waterMm = proFuel.tankWaterLevelsMm[tank.id] ?? 0;
              const gauge = computeTankFillStatus({ bookBalance: v.bookBalance, capacityLiters: cap, varianceLiters: v.varianceLiters, waterLevelMm: waterMm });
              return (
                <div key={tank.id} className="surface-card space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">{tank.label} — {FUEL_TYPE_LABELS[tank.fuelType]}</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {gauge.waterAlert && <Badge tone="red">ماء مرتفع {waterMm} مم!</Badge>}
                      <Badge tone={gauge.evaporationStatus === "leak_alert" ? "red" : gauge.evaporationStatus === "warn" ? "amber" : "green"}>
                        {v.varianceLiters < 0 ? `تبخر/عجز ${Math.abs(v.varianceLiters)} لتر (${gauge.evaporationPct}%)` : `متطابق (+${v.varianceLiters} لتر)`}
                      </Badge>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-slate-600">
                      <span>الامتلاء: {gauge.fillPct}% ({v.bookBalance} لتر)</span>
                      <span>الفراغ المتاح (Ullage): {gauge.ullageLiters} لتر</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all ${gauge.fillPct < 20 ? "bg-rose-500" : gauge.fillPct < 45 ? "bg-amber-500" : "bg-emerald-500"}`}
                        style={{ width: `${gauge.fillPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div><span className="block text-[10px] text-slate-500">افتتاحي</span><strong>{tank.openingLiters} ل</strong></div>
                    <div><span className="block text-[10px] text-slate-500">توريدات</span><strong><span dir="ltr" className="inline-block">+{tank.deliveriesLiters}</span> ل</strong></div>
                    <div><span className="block text-[10px] text-slate-500">رصيد دفتري</span><strong>{v.bookBalance} ل</strong></div>
                    <div>
                      <span className="block text-[10px] text-slate-500">قياس العصا</span>
                      <input
                        type="number"
                        className="mt-0.5 w-full rounded border border-slate-200 px-1.5 py-0.5 font-bold"
                        value={tank.measuredDipstickLiters}
                        onChange={(e) =>
                          persist({
                            ...state,
                            fuelTanks: state.fuelTanks.map((x) =>
                              x.id === tank.id ? { ...x, measuredDipstickLiters: Number(e.target.value) || 0 } : x,
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                  {v.varianceLiters !== 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                      <span className="text-[11px] font-bold text-slate-600">
                        {v.varianceLiters < 0 ? "ترحيل عجز/تبخر للمخزون (5210 / 1131)" : "ترحيل فائض للمخزون (1131 / 5210)"}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          placeholder="تكلفة اللتر"
                          value={tankCostMap[tank.id] ?? "280"}
                          onChange={(e) => setTankCostMap((p) => ({ ...p, [tank.id]: e.target.value }))}
                          className="h-8 w-24 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold"
                        />
                        <Btn
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const unitCost = Math.max(0, Number(tankCostMap[tank.id] ?? "280") || 0);
                            if (unitCost <= 0) {
                              toast("warn", "أدخل تكلفة اللتر الفعلية أولاً.");
                              return;
                            }
                            const isShortage = v.varianceLiters < 0;
                            const entry = buildStationStockAdjustmentEntry({
                              kind: isShortage ? "fuel_shortage" : "fuel_surplus",
                              date: today,
                              refNo: `TANK-${tank.id}`,
                              label: `${tank.label} (${FUEL_TYPE_LABELS[tank.fuelType]})`,
                              qty: Math.abs(v.varianceLiters),
                              unitCost,
                              cur: company.baseCurrency,
                              rate: 1,
                            });
                            if (!entry) return;
                            const res = submitEntry(entry, "post");
                            if (!res.ok) {
                              toast("error", res.errors[0] || "تعذر ترحيل تسوية الخزان.");
                              return;
                            }
                            toast("success", `تم ترحيل ${isShortage ? "عجز" : "فائض"} الخزان (${Math.abs(v.varianceLiters)} لتر) — ${res.entry?.no ?? tank.id}.`);
                          }}
                        >
                          ترحيل تسوية
                        </Btn>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Shift Meter Reconciliation */}
            <div className="surface-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Fuel className="h-4 w-4 text-amber-600" /> إغلاق وردية المضخة وكشف العجز/الفائض
                </h2>
                <Badge tone={fsRec.variance < 0 ? "red" : fsRec.variance > 0 ? "amber" : "green"}>
                  {fsRec.variance === 0 ? "مطابقة تامة" : fsRec.variance < 0 ? `عجز ${money(Math.abs(fsRec.variance))}` : `فائض ${money(fsRec.variance)}`}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="المضخة / الذراع"><input className={inputCls} value={fsPump} onChange={(e) => setFsPump(e.target.value)} /></Field>
                <Field label="نوع الوقود">
                  <select className={inputCls} value={fsFuelType} onChange={(e) => setFsFuelType(e.target.value as FuelType)}>
                    <option value="petrol">بترول</option>
                    <option value="diesel">ديزل</option>
                    <option value="kerosene">كيروسين</option>
                  </select>
                </Field>
                <Field label="سعر اللتر"><input type="number" className={inputCls} value={fsPrice} onChange={(e) => setFsPrice(e.target.value)} /></Field>
                <Field label="قراءة افتتاحية"><input type="number" className={inputCls} value={fsOpen} onChange={(e) => setFsOpen(e.target.value)} /></Field>
                <Field label="قراءة إغلاق"><input type="number" className={inputCls} value={fsClose} onChange={(e) => setFsClose(e.target.value)} /></Field>
                <Field label="ملاحظة تعديل سعر"><input className={inputCls} value={fsNote} onChange={(e) => setFsNote(e.target.value)} placeholder="اختياري" /></Field>
                <Field label="النقد المحصّل"><input type="number" className={inputCls} value={fsCash} onChange={(e) => setFsCash(e.target.value)} /></Field>
                <Field label="بونات / آجل شركات"><input type="number" className={inputCls} value={fsCoupons} onChange={(e) => setFsCoupons(e.target.value)} /></Field>
                <Field label="شبكة / بطاقة"><input type="number" className={inputCls} value={fsCard} onChange={(e) => setFsCard(e.target.value)} /></Field>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-amber-100 bg-amber-50/60 p-3 text-center text-xs">
                <div><span className="block text-[10px] text-slate-500">المباع</span><strong className="text-slate-900">{fsRec.litersSold} لتر</strong></div>
                <div><span className="block text-[10px] text-slate-500">المطلوب</span><strong className="text-sky-700">{money(fsRec.expectedAmount)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">المحصّل</span><strong className="text-emerald-700">{money(fsRec.collectedAmount)}</strong></div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => saveFuelShift(true)}>
                  <CheckCircle2 className="h-4 w-4" /> تسوية وترحيل قيد
                </Btn>
                <Btn variant="ghost" onClick={() => saveFuelShift(false)}>حفظ بدون ترحيل</Btn>
              </div>
              {state.fuelShifts.length > 0 && (
                <div className="max-h-40 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {state.fuelShifts.map((sh) => (
                    <div key={sh.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-50 py-1.5">
                      <span><strong>{sh.pumpLabel}</strong> — {sh.litersSold} ل</span>
                      <Badge tone={sh.variance < 0 ? "red" : sh.variance > 0 ? "amber" : "green"}>
                        {sh.variance === 0 ? "مطابق" : sh.variance < 0 ? `عجز ${money(Math.abs(sh.variance))}` : `فائض ${money(sh.variance)}`}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Coupon Books */}
            <div className="surface-card space-y-4 p-5">
              <h2 className="text-sm font-extrabold text-slate-900">دفاتر بونات الوقود الآجلة للشركات</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="رقم الدفتر"><input className={inputCls} value={cpBook} onChange={(e) => setCpBook(e.target.value)} /></Field>
                <Field label="الشركة"><input className={inputCls} value={cpCompany} onChange={(e) => setCpCompany(e.target.value)} placeholder="شركة نقل..." /></Field>
                <Field label="الوقود">
                  <select className={inputCls} value={cpType} onChange={(e) => setCpType(e.target.value as FuelType)}>
                    <option value="diesel">ديزل</option>
                    <option value="petrol">بترول</option>
                  </select>
                </Field>
                <Field label="رقم اللوحة"><input className={inputCls} value={cpPlate} onChange={(e) => setCpPlate(e.target.value)} placeholder="أ 45120" /></Field>
                <Field label="اسم السائق"><input className={inputCls} value={cpDriver} onChange={(e) => setCpDriver(e.target.value)} /></Field>
                <Field label="اللترات"><input type="number" className={inputCls} value={cpLiters} onChange={(e) => setCpLiters(e.target.value)} /></Field>
              </div>
              <Btn variant="primary" onClick={addFuelCoupon}><Plus className="h-4 w-4" /> إضافة بون</Btn>
              {state.fuelCoupons.length > 0 && (
                <div className="max-h-48 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {state.fuelCoupons.map((c) => (
                    <div key={c.id} className="flex items-center justify-between border-b border-slate-50 py-1.5">
                      <span><strong>{c.companyName}</strong> ({c.plateNumber}) — {c.liters} ل</span>
                      <span className="font-extrabold text-sky-700">{money(c.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <FuelProSuitePanel
            companyId={activeCompanyId}
            today={today}
            tanks={state.fuelTanks}
            latestShiftId={state.fuelShifts[0]?.id}
            toast={toast}
            onAddTank={(tank) => persist({ ...state, fuelTanks: [...state.fuelTanks, tank] })}
            onRecordDelivery={(tankId, liters) =>
              persist({
                ...state,
                fuelTanks: state.fuelTanks.map((t) =>
                  t.id === tankId
                    ? { ...t, deliveriesLiters: round2(t.deliveriesLiters + liters), measuredDipstickLiters: round2(t.measuredDipstickLiters + liters) }
                    : t,
                ),
              })
            }
            onUpdateFuelPrice={(fuelType, newPrice) => {
              persist({
                ...state,
                fuelTanks: state.fuelTanks.map((t) => (t.fuelType === fuelType ? { ...t, unitPrice: newPrice } : t)),
              });
              if (fsFuelType === fuelType) setFsPrice(String(newPrice));
            }}
            onApplyDenomCash={(total) => setFsCash(String(total))}
          />
        </div>
      )}

      {/* ==================== TAB 4: GAS STATIONS ==================== */}
      {currentTab === "gas_custody" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">إجمالي الأسطوانات الممتلئة</div>
              <div className="mt-1 text-lg font-extrabold text-emerald-700">{gasBalance.totalFull}</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">إجمالي الأسطوانات الفارغة</div>
              <div className="mt-1 text-lg font-extrabold text-sky-700">{gasBalance.totalEmpty}</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">الأسطوانات التالفة / للصيانة</div>
              <div className="mt-1 text-lg font-extrabold text-rose-700">{gasBalance.totalDamaged}</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] font-semibold text-slate-500">فارق خزان التعبئة المركزي</div>
              <div className={`mt-1 text-lg font-extrabold ${centralTankVariance.varianceLiters < 0 ? "text-amber-700" : "text-emerald-700"}`}>
                <span dir="ltr" className="inline-block">{centralTankVariance.varianceLiters}</span> كجم
              </div>
            </div>
          </div>

          <div className="surface-card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Flame className="h-4 w-4 text-orange-600" /> المخزون المزدوج للأسطوانات حسب الحجم
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="py-2">الحجم</th>
                    <th className="py-2">ممتلئ</th>
                    <th className="py-2">فارغ</th>
                    <th className="py-2">تالف</th>
                    <th className="py-2">سعر التعبئة</th>
                    <th className="py-2">تأمين الأسطوانة</th>
                    <th className="py-2">استبدال (قيد مخزون)</th>
                  </tr>
                </thead>
                <tbody>
                  {state.gasStock.map((s) => (
                    <tr key={s.size} className="border-b border-slate-50">
                      <td className="py-2.5 font-bold text-slate-900">{GAS_SIZE_LABELS[s.size]}</td>
                      <td className="py-2.5 font-extrabold text-emerald-700">{s.full}</td>
                      <td className="py-2.5 font-bold text-sky-700">{s.empty}</td>
                      <td className="py-2.5 font-bold text-rose-700">{s.damaged}</td>
                      <td className="py-2.5">{money(s.unitPrice)}</td>
                      <td className="py-2.5 text-slate-600">{money(s.depositValue)}</td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="1"
                            className="h-7 w-14 rounded border border-slate-200 px-1.5 text-center text-[11px] font-bold"
                            value={gasExQtyMap[s.size] ?? "5"}
                            onChange={(e) => setGasExQtyMap((p) => ({ ...p, [s.size]: e.target.value }))}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const qty = Math.max(1, Number(gasExQtyMap[s.size] ?? "5") || 1);
                              const entry = buildStationStockAdjustmentEntry({
                                kind: "gas_exchange",
                                date: today,
                                refNo: `GAS-${s.size.toUpperCase()}`,
                                label: `استبدال ${GAS_SIZE_LABELS[s.size]}`,
                                qty,
                                unitCost: Math.max(1, round2(s.unitPrice)),
                                cur: company.baseCurrency,
                                rate: 1,
                              });
                              if (!entry) return;
                              const res = submitEntry(entry, "post");
                              if (!res.ok) {
                                toast("error", res.errors[0] || "تعذر ترحيل حركة استبدال الغاز.");
                                return;
                              }
                              toast("success", `تم ترحيل استبدال ${qty} أسطوانة (${GAS_SIZE_LABELS[s.size]}) — ${res.entry?.no ?? ""}.`);
                            }}
                            className="rounded-md border border-blue-300 bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                          >
                            ترحيل
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
              <Field label="خزان التعبئة المركزي (دفتري كجم)">
                <input
                  type="number"
                  className={inputCls}
                  value={state.centralTankKgBook}
                  onChange={(e) => persist({ ...state, centralTankKgBook: Number(e.target.value) || 0 })}
                />
              </Field>
              <Field label="القياس الفعلي للخزان (كجم)">
                <input
                  type="number"
                  className={inputCls}
                  value={state.centralTankKgMeasured}
                  onChange={(e) => persist({ ...state, centralTankKgMeasured: Number(e.target.value) || 0 })}
                />
              </Field>
              <div className="flex items-end">
                <div className="w-full rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs">
                  <span className="block text-[10px] text-slate-500">حالة المطابقة</span>
                  <strong className={centralTankVariance.varianceLiters < 0 ? "text-amber-700" : "text-emerald-700"}>
                    {centralTankVariance.varianceLiters < 0 ? `فارق/تبخر ${Math.abs(centralTankVariance.varianceLiters)} كجم` : "مطابق تماماً"}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Customer custody */}
            <div className="surface-card space-y-3 p-5">
              <h3 className="text-sm font-extrabold text-slate-900">عهد الأسطوانات وتأمينات العملاء</h3>
              <div className="grid grid-cols-2 gap-3">
                <Field label="العميل / الموزع"><input className={inputCls} value={gcParty} onChange={(e) => setGcParty(e.target.value)} /></Field>
                <Field label="الحجم">
                  <select className={inputCls} value={gcSize} onChange={(e) => setGcSize(e.target.value as GasCylinderSize)}>
                    {Object.entries(GAS_SIZE_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                </Field>
                <Field label="عدد الأسطوانات"><input type="number" className={inputCls} value={gcQty} onChange={(e) => setGcQty(e.target.value)} /></Field>
                <Field label="مبلغ التأمين"><input type="number" className={inputCls} value={gcDeposit} onChange={(e) => setGcDeposit(e.target.value)} /></Field>
              </div>
              <Btn variant="primary" onClick={addGasCustody}><Plus className="h-4 w-4" /> تسجيل عهدة</Btn>
              {state.gasCustody.length > 0 && (
                <div className="max-h-44 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {state.gasCustody.map((c) => {
                    const days = computeDaysHeld(c.date, today);
                    return (
                      <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-50 py-1.5">
                        <span>
                          <strong>{c.partyName}</strong> — {c.cylindersHeld} × {GAS_SIZE_LABELS[c.size]}{" "}
                          <Badge tone={days > 14 ? "red" : "blue"}>{days} يوم</Badge>
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sky-700">{money(c.depositPaid)}</span>
                          <button type="button" onClick={() => returnGasCustody(c.id)} className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100">
                            إرجاع واسترداد
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Truck dispatch & evening settlement */}
            <div className="surface-card space-y-3 p-5">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Truck className="h-4 w-4 text-sky-600" /> تسوية سيارات توزيع الغاز المسائية
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="السائق"><input className={inputCls} value={gtDriver} onChange={(e) => setGtDriver(e.target.value)} /></Field>
                <Field label="الحجم">
                  <select className={inputCls} value={gtSize} onChange={(e) => setGtSize(e.target.value as GasCylinderSize)}>
                    {Object.entries(GAS_SIZE_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                </Field>
                <Field label="المحمّل صباحاً"><input type="number" className={inputCls} value={gtDispatched} onChange={(e) => setGtDispatched(e.target.value)} /></Field>
                <Field label="مباع نقدي"><input type="number" className={inputCls} value={gtSoldCash} onChange={(e) => setGtSoldCash(e.target.value)} /></Field>
                <Field label="مباع آجل"><input type="number" className={inputCls} value={gtSoldCredit} onChange={(e) => setGtSoldCredit(e.target.value)} /></Field>
                <Field label="الفارغ المرتجع"><input type="number" className={inputCls} value={gtRetEmpty} onChange={(e) => setGtRetEmpty(e.target.value)} /></Field>
                <Field label="المتبقي ممتلئ"><input type="number" className={inputCls} value={gtRemFull} onChange={(e) => setGtRemFull(e.target.value)} /></Field>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-center text-xs">
                <div><span className="block text-[10px] text-slate-500">المطلوب نقداً</span><strong className="text-emerald-700">{money(gtPreview.cashDue)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">نقص فارغ</span><strong className={gtPreview.missingEmpty > 0 ? "text-amber-700" : "text-slate-900"}>{gtPreview.missingEmpty}</strong></div>
                <div><span className="block text-[10px] text-slate-500">فارق عدد</span><strong className={gtPreview.missingCylinders !== 0 ? "text-rose-700" : "text-emerald-700"}>{gtPreview.missingCylinders}</strong></div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => addGasTruck(true)}>تسوية وترحيل قيد</Btn>
                <Btn variant="ghost" onClick={() => addGasTruck(false)}>حفظ فقط</Btn>
                <Btn
                  variant="secondary"
                  onClick={() =>
                    openHtmlPrintPreview(
                      buildGasManifestHtml({
                        companyName: company.name,
                        date: today,
                        driverName: gtDriver.trim() || "السائق",
                        sizeLabel: GAS_SIZE_LABELS[gtSize],
                        dispatchedFull: Number(gtDispatched) || 0,
                        soldCash: Number(gtSoldCash) || 0,
                        soldCredit: Number(gtSoldCredit) || 0,
                        returnedEmpty: Number(gtRetEmpty) || 0,
                        remainingFull: Number(gtRemFull) || 0,
                        cashDueLabel: money(gtPreview.cashDue),
                      }),
                    )
                  }
                >
                  طباعة كشف السيارة
                </Btn>
              </div>
              {state.gasTrucks.length > 0 && (
                <div className="max-h-40 overflow-y-auto border-t border-slate-100 pt-2 text-xs">
                  {state.gasTrucks.map((t) => {
                    const res = computeGasTruckSettlement({
                      dispatchedFull: t.dispatchedFull,
                      soldCash: t.soldCash,
                      soldCredit: t.soldCredit,
                      returnedEmpty: t.returnedEmpty,
                      remainingFull: t.remainingFull,
                      unitPrice: t.unitPrice,
                    });
                    return (
                      <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-50 py-1.5">
                        <span><strong>{t.driverName}</strong> — مباع {res.totalSold}</span>
                        <span className="font-bold text-emerald-700">{money(res.cashDue)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <GasProSuitePanel
            companyId={activeCompanyId}
            companyName={company.name}
            today={today}
            gasStock={state.gasStock}
            toast={toast}
            onUpdateGasStock={(next) => persist({ ...state, gasStock: next })}
          />
        </div>
      )}

      {/* ==================== TAB 5: SOLAR ENERGY ==================== */}
      {currentTab === "solar_bundles" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Serial & Warranty Lookup */}
            <div className="surface-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> البحث بالرقم التسلسلي وحالة الضمان
                </h2>
                <Badge tone="blue">بطاريات سكراب: {state.solarScrapCount}</Badge>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  className={`${inputCls} pr-9`}
                  value={serialQuery}
                  onChange={(e) => setSerialQuery(e.target.value)}
                  placeholder="ابحث برقم السيريال أو الموديل أو اسم العميل..."
                />
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="py-1.5">السيريال</th>
                      <th className="py-1.5">القطعة</th>
                      <th className="py-1.5">انتهاء الضمان</th>
                      <th className="py-1.5">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {warrantyResults.map((w) => (
                      <tr key={w.id} className="border-b border-slate-50">
                        <td className="py-2 font-mono text-[11px] font-bold text-slate-800">{w.serialNo}</td>
                        <td className="py-2">
                          {SOLAR_CATEGORY_LABELS[w.category]} — {w.model}
                          <div className="text-[10px] text-slate-500">{w.customerName}</div>
                        </td>
                        <td className="py-2 text-slate-600">{w.expiryDate}</td>
                        <td className="py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={w.status === "expired" ? "red" : w.status === "expiring_soon" ? "amber" : "green"}>
                              {w.status === "expired" ? "منتهي" : w.status === "expiring_soon" ? `${w.daysRemaining} يوم` : "ساري"}
                            </Badge>
                            {w.status !== "expired" && (
                              <button
                                type="button"
                                onClick={() => {
                                  const unitCost = Math.max(1000, round2((Number(scrapValue) || 45000) / Math.max(1, Number(scrapCountAdd) || 1)));
                                  const entry = buildStationStockAdjustmentEntry({
                                    kind: "warranty_replace",
                                    date: today,
                                    refNo: w.serialNo,
                                    label: `${SOLAR_CATEGORY_LABELS[w.category]} ${w.model}`,
                                    qty: 1,
                                    unitCost,
                                    cur: company.baseCurrency,
                                    rate: 1,
                                  });
                                  if (!entry) return;
                                  const res = submitEntry(entry, "post");
                                  if (!res.ok) {
                                    toast("error", res.errors[0] || "تعذر ترحيل صرف بديل الضمان.");
                                    return;
                                  }
                                  toast("success", `تم صرف بديل ضمان من المخزون (${res.entry?.no ?? w.serialNo}).`);
                                }}
                                className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[10px] font-bold text-navy-900 hover:border-blue-400"
                              >
                                صرف بديل
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <h3 className="mb-2 text-xs font-extrabold text-slate-800">تسجيل قطعة جديدة بضمان</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <input className={inputCls} value={sdSerial} onChange={(e) => setSdSerial(e.target.value)} placeholder="السيريال" />
                  <select className={inputCls} value={sdCategory} onChange={(e) => setSdCategory(e.target.value as SolarDeviceCategory)}>
                    {Object.entries(SOLAR_CATEGORY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                  </select>
                  <input className={inputCls} value={sdModel} onChange={(e) => setSdModel(e.target.value)} placeholder="الموديل" />
                  <input className={inputCls} value={sdCustomer} onChange={(e) => setSdCustomer(e.target.value)} placeholder="العميل" />
                  <input type="number" className={inputCls} value={sdMonths} onChange={(e) => setSdMonths(e.target.value)} placeholder="الضمان (شهر)" />
                  <Btn variant="primary" onClick={addSolarDevice}>تسجيل</Btn>
                </div>
              </div>
            </div>

            {/* Bundle Quote & Scrap Trade-In */}
            <div className="surface-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <BatteryCharging className="h-4 w-4 text-amber-600" /> باقة منظومة 5kW واستبدال السكراب (الرجيع)
                </h2>
                <Link href="/quotes" className="text-[11px] font-bold text-sky-600 hover:underline">إنشاء عرض سعر رسمي ←</Link>
              </div>
              <div className="space-y-2 text-xs">
                {bundleLines.map((line, i) => (
                  <div key={i} className="grid grid-cols-12 items-center gap-2">
                    <input
                      className={`${inputCls} col-span-6`}
                      value={line.name}
                      onChange={(e) => setBundleLines(bundleLines.map((x, idx) => idx === i ? { ...x, name: e.target.value } : x))}
                    />
                    <input
                      type="number"
                      className={`${inputCls} col-span-2`}
                      value={line.qty}
                      onChange={(e) => setBundleLines(bundleLines.map((x, idx) => idx === i ? { ...x, qty: Number(e.target.value) || 0 } : x))}
                    />
                    <input
                      type="number"
                      className={`${inputCls} col-span-4`}
                      value={line.unitPrice}
                      onChange={(e) => setBundleLines(bundleLines.map((x, idx) => idx === i ? { ...x, unitPrice: Number(e.target.value) || 0 } : x))}
                    />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="أجور التركيب"><input type="number" className={inputCls} value={installFee} onChange={(e) => setInstallFee(e.target.value)} /></Field>
                <Field label="خصم بطاريات سكراب (رجيع)"><input type="number" className={inputCls} value={scrapValue} onChange={(e) => setScrapValue(e.target.value)} /></Field>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field label="عدد البطاريات السكراب المستلمة">
                    <input type="number" className={inputCls} value={scrapCountAdd} onChange={(e) => setScrapCountAdd(e.target.value)} />
                  </Field>
                </div>
                <Btn
                  variant="secondary"
                  className="shrink-0"
                  onClick={() => {
                    const add = Math.max(1, Number(scrapCountAdd) || 1);
                    const totalScrapVal = Math.max(0, Number(scrapValue) || 0);
                    if (totalScrapVal > 0) {
                      const entry = buildStationStockAdjustmentEntry({
                        kind: "solar_scrap",
                        date: today,
                        refNo: `SCRAP-${state.solarScrapCount + add}`,
                        label: "بطاريات سكراب (رجيع)",
                        qty: add,
                        unitCost: round2(totalScrapVal / add),
                        cur: company.baseCurrency,
                        rate: 1,
                      });
                      if (entry) {
                        const res = submitEntry(entry, "post");
                        if (!res.ok) {
                          toast("error", res.errors[0] || "تعذر ترحيل قيد إدخال السكراب للمخزون.");
                          return;
                        }
                      }
                    }
                    persist({ ...state, solarScrapCount: state.solarScrapCount + add });
                    toast("success", `تم إضافة ${add} بطارية سكراب إلى المخزون وترحيل القيد.`);
                  }}
                >
                  إدخال للمخزون + قيد
                </Btn>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3 text-center text-xs">
                <div><span className="block text-[10px] text-slate-500">إجمالي المنظومة</span><strong>{money(bundleSummary.grossTotal)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">خصم السكراب</span><strong className="text-amber-700">ناقص {money(bundleSummary.scrapTradeInValue)}</strong></div>
                <div><span className="block text-[10px] text-slate-500">الصافي بعد الرجيع</span><strong className="text-emerald-700">{money(bundleSummary.netAfterScrap)}</strong></div>
              </div>
            </div>
          </div>

          {/* Technician Schedule */}
          <div className="surface-card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Wrench className="h-4 w-4 text-sky-600" /> جدول الفنيين للتركيب والصيانة
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
              <input className={inputCls} value={tvCustomer} onChange={(e) => setTvCustomer(e.target.value)} placeholder="العميل / الموقع" />
              <input className={inputCls} value={tvTech} onChange={(e) => setTvTech(e.target.value)} placeholder="اسم الفني" />
              <input className={inputCls} value={tvKw} onChange={(e) => setTvKw(e.target.value)} placeholder="حجم المنظومة" />
              <input type="date" className={inputCls} value={tvDate} onChange={(e) => setTvDate(e.target.value)} />
              <select className={inputCls} value={tvTaskType} onChange={(e) => setTvTaskType(e.target.value as "install" | "maintenance" | "warranty")}>
                <option value="install">تركيب</option>
                <option value="maintenance">صيانة</option>
                <option value="warranty">ضمان</option>
              </select>
              <Btn
                variant="primary"
                onClick={() => {
                  if (!tvCustomer.trim() || !tvTech.trim()) { toast("warn", "أدخل العميل واسم الفني."); return; }
                  persist({
                    ...state,
                    solarTechVisits: [
                      { id: makeId("TV"), date: tvDate || today, customerName: tvCustomer.trim(), technicianName: tvTech.trim(), systemKw: tvKw.trim() || "5kW", taskType: tvTaskType, status: "scheduled" },
                      ...state.solarTechVisits,
                    ],
                  });
                  setTvCustomer("");
                  setTvTech("");
                  toast("success", "تم جدولة زيارة الفني.");
                }}
              >
                <Plus className="h-4 w-4" /> جدولة
              </Btn>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="py-2">التاريخ</th>
                    <th className="py-2">العميل</th>
                    <th className="py-2">الفني</th>
                    <th className="py-2">المنظومة / المهمة</th>
                    <th className="py-2">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {state.solarTechVisits.map((v) => (
                    <tr key={v.id} className="border-b border-slate-50">
                      <td className="py-2 text-slate-500">{v.date}</td>
                      <td className="py-2 font-bold text-slate-900">{v.customerName}</td>
                      <td className="py-2">{v.technicianName}</td>
                      <td className="py-2">{v.systemKw} — {v.taskType === "maintenance" ? "صيانة" : v.taskType === "warranty" ? "ضمان" : "تركيب"}</td>
                      <td className="py-2">
                        <button
                          type="button"
                          onClick={() =>
                            persist({
                              ...state,
                              solarTechVisits: state.solarTechVisits.map((x) =>
                                x.id === v.id ? { ...x, status: x.status === "done" ? "scheduled" : "done" } : x,
                              ),
                            })
                          }
                        >
                          <Badge tone={v.status === "done" ? "green" : "amber"}>
                            {v.status === "done" ? "مكتملة" : "مجدولة"}
                          </Badge>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <SolarProSuitePanel
            companyId={activeCompanyId}
            companyName={company.name}
            today={today}
            devices={state.solarDevices}
            money={money}
            toast={toast}
            onApplyPresetBundle={(lines, fee) => {
              setBundleLines(lines);
              setInstallFee(String(fee));
            }}
          />
        </div>
      )}

      <SectorStockAndDocsBar sector="stations" title={`أرشيف مستندات وسندات ${businessProfile.name}`} />
    </div>
  );
}
