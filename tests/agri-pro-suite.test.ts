import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysToIso,
  buildAgriWasteEntryInput,
  buildFlockAlerts,
  buildSprayGuidanceText,
  classifySeasonalDebtAging,
  computeAnimalAdg,
  computeBroilerEpef,
  computeLayerMetrics,
  computeNetPoultryWeight,
  computeSprayPlan,
  diffDaysIso,
  generateStandardBroilerVaccines,
  getExpiryStatus,
  isWithdrawalActive,
  sortProductsByFefo,
} from "../src/lib/agri-pro-suite";
import type { AgriProductRecord, FarmerSeasonalDebt, PoultryFlockRecord } from "../src/lib/agri-ops";

test("date helpers addDaysToIso and diffDaysIso handle month/year rollovers", () => {
  assert.equal(addDaysToIso("2026-12-28", 5), "2027-01-02");
  assert.equal(diffDaysIso("2026-12-28", "2027-01-02"), 5);
  assert.equal(diffDaysIso("2027-01-02", "2026-12-28"), -5);
});

test("agri supplies spray plan, FEFO sorting, expiry status, guidance text, aging, and waste entry", () => {
  const plan = computeSprayPlan({
    area: 100,
    areaUnit: "لبنة",
    waterPerHectareLiters: 400,
    tankSizeLiters: 20,
    dosePerTank: 25,
    productUnitPrice: 8000,
    pricePerQtyUnit: 1000,
  });
  assert.ok(plan.areaSqm > 4400 && plan.areaSqm < 4500);
  assert.ok(plan.tanksCount > 0);
  assert.equal(plan.totalProductQty, plan.tanksCount * 25);
  assert.ok(plan.estimatedCost > 0);

  const products: AgriProductRecord[] = [
    {
      id: "P1",
      name: "منتج لاحق",
      activeIngredient: "أ",
      cropType: "قمح",
      pestType: "فطري",
      phiDays: 10,
      batchNo: "B1",
      expiryDate: "2028-01-01",
      unitLabel: "لتر",
      qty: 5,
      unitPrice: 5000,
      currency: "YER",
    },
    {
      id: "P2",
      name: "منتج أقرب",
      activeIngredient: "أ",
      cropType: "قمح",
      pestType: "فطري",
      phiDays: 14,
      batchNo: "B2",
      expiryDate: "2026-12-10",
      unitLabel: "لتر",
      qty: 3,
      unitPrice: 5000,
      currency: "YER",
      restricted: true,
    },
    {
      id: "P3",
      name: "بدون تاريخ",
      activeIngredient: "ب",
      cropType: "عنب",
      pestType: "حشري",
      phiDays: 0,
      batchNo: "B3",
      expiryDate: "",
      unitLabel: "كجم",
      qty: 2,
      unitPrice: 3000,
      currency: "YER",
    },
  ];
  const fefo = sortProductsByFefo(products);
  assert.deepEqual(fefo.map((p) => p.id), ["P2", "P1", "P3"]);

  assert.equal(getExpiryStatus("2026-12-10", "2026-12-28"), "expired");
  assert.equal(getExpiryStatus("2027-01-15", "2026-12-28"), "expiring");
  assert.equal(getExpiryStatus("2027-06-01", "2026-12-28"), "ok");
  assert.equal(getExpiryStatus("", "2026-12-28"), "none");

  const guidance = buildSprayGuidanceText({
    companyName: "مؤسسة الريف",
    product: products[1],
    today: "2026-12-28",
    areaLabel: "10 لبنة",
    tanksCount: 4,
    dosePerTank: 20,
    doseUnit: "مل",
  });
  assert.ok(guidance.includes("2027-01-11"));
  assert.ok(guidance.includes("مبيد مقيد"));

  const baseDebt: FarmerSeasonalDebt = {
    id: "D1",
    farmerName: "علي",
    seasonName: "صيف",
    harvestDueDate: "2026-12-20",
    currency: "YER",
    totalPurchases: 100000,
    paidAmount: 40000,
    notes: "",
  };
  assert.equal(classifySeasonalDebtAging(baseDebt, "2026-12-28"), "overdue");
  assert.equal(classifySeasonalDebtAging({ ...baseDebt, harvestDueDate: "2027-01-10" }, "2026-12-28"), "dueSoon");
  assert.equal(classifySeasonalDebtAging({ ...baseDebt, harvestDueDate: "2027-04-01" }, "2026-12-28"), "upcoming");
  assert.equal(classifySeasonalDebtAging({ ...baseDebt, paidAmount: 100000 }, "2026-12-28"), "paid");

  const waste = buildAgriWasteEntryInput({
    date: "2026-12-28",
    productName: "منتج منتهي",
    qty: 3,
    unitCost: 4000,
    reason: "انتهاء صلاحية",
  });
  assert.ok(waste);
  assert.equal(waste.lines[0].acc, "5210");
  assert.equal(waste.lines[0].dr, 12000);
  assert.equal(waste.lines[1].acc, "1131");
  assert.equal(waste.lines[1].cr, 12000);
  assert.equal(buildAgriWasteEntryInput({ date: "2026-12-28", productName: "صفر", qty: 0, unitCost: 4000, reason: "" }), null);
});

test("poultry pro helpers compute EPEF, layer metrics, net tare weight, vaccines, and alerts", () => {
  const epef = computeBroilerEpef({ livabilityPct: 96, avgWeightKg: 2.1, ageDays: 35, fcr: 1.65 });
  assert.ok(epef > 340 && epef < 360);
  assert.equal(computeBroilerEpef({ livabilityPct: 96, avgWeightKg: 2.1, ageDays: 0, fcr: 1.65 }), 0);

  const layer = computeLayerMetrics({
    liveBirds: 1800,
    goodTraysToday: 45,
    damagedTraysToday: 5,
    eggsPerTray: 30,
    trayPrice: 2000,
    dailyFeedCost: 45000,
  });
  assert.equal(layer.totalEggs, 1500);
  assert.equal(layer.henDayPct, 83.33);
  assert.equal(layer.damagedPct, 10);
  assert.equal(layer.costPerTray, 1000);
  assert.equal(layer.dailyRevenue, 90000);
  assert.equal(layer.dailyMargin, 45000);

  assert.equal(computeNetPoultryWeight({ grossWeightKg: 520, cratesCount: 12, crateTareKg: 2.5 }), 490);

  const vaccines = generateStandardBroilerVaccines("2026-12-01", "V");
  assert.equal(vaccines.length, 6);
  assert.equal(vaccines[0].dueDate, "2026-12-02");
  assert.equal(vaccines[5].withdrawalDays, 7);

  const flock: PoultryFlockRecord = {
    id: "F1",
    cycleName: "لاحم",
    kind: "broiler",
    startDate: "2026-11-15",
    initialChicks: 1000,
    mortalityTotal: 90,
    chicksCost: 0,
    feedCost: 0,
    vaccinesCost: 0,
    heatingGasCost: 0,
    litterAndLaborCost: 0,
    feedConsumedKg: 2000,
    liveWeightSoldKg: 1000,
    birdSalesRevenue: 0,
    manureRevenue: 0,
    eggTraysToday: 0,
    eggTrayPrice: 0,
    dailyFeedCost: 0,
    withdrawalUntil: "2026-12-30",
    closed: false,
    dailyLogs: [{ id: "L1", date: "2026-12-28", ageDays: 43, mortality: 2, feedKg: 50, feedStage: "ناهي", feedUnitCost: 250, tempC: 36 }],
    vaccines: [{ id: "V1", dayAge: 7, name: "هتشنر", method: "مياه شرب", dueDate: "2026-12-10", done: false }],
  };
  const alerts = buildFlockAlerts(flock, "2026-12-28");
  assert.equal(alerts.length, 5);
  assert.ok(alerts.some((a) => a.level === "critical" && a.message.includes("النفوق")));
  assert.ok(alerts.some((a) => a.level === "critical" && a.message.includes("FCR")));
  assert.ok(alerts.some((a) => a.level === "critical" && a.message.includes("سحب مضاد")));
  assert.ok(alerts.some((a) => a.message.includes("حرارة")));
  assert.ok(alerts.some((a) => a.message.includes("تحصين")));
  assert.equal(buildFlockAlerts({ ...flock, closed: true }, "2026-12-28").length, 0);
});

test("livestock ear tag ADG and withdrawal checks", () => {
  const adg = computeAnimalAdg({
    startDate: "2026-11-28",
    asOfDate: "2026-12-28",
    purchaseWeightKg: 25,
    currentWeightKg: 34,
  });
  assert.equal(adg.daysElapsed, 30);
  assert.equal(adg.totalGainKg, 9);
  assert.equal(adg.adgKgPerDay, 0.3);

  assert.equal(isWithdrawalActive("2026-12-30", "2026-12-28"), true);
  assert.equal(isWithdrawalActive("2026-12-28", "2026-12-28"), true);
  assert.equal(isWithdrawalActive("2026-12-27", "2026-12-28"), false);
  assert.equal(isWithdrawalActive(undefined, "2026-12-28"), false);
});
