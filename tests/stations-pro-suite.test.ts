import assert from "node:assert/strict";
import test from "node:test";
import { validateEntry } from "../src/lib/accounting";
import { DEFAULT_STATIONS_STATE } from "../src/lib/stations-ops";
import {
  applyGasStockForCustodyOut,
  applyGasStockForCustodyReturn,
  applyGasStockForTruckSettlement,
  buildGasTruckSettlementEntry,
  buildPartnerPayoutEntry,
  buildWorkerWageEntry,
  computeDaysHeld,
  computeFeederLossBreakdown,
  computeGasRefillConversion,
  computeGeneratorMetrics,
  computeNetPumpLitersAfterCalibration,
  computePrepaidTopUpSplit,
  computeSolarSystemSizing,
  computeTankFillStatus,
  computeTankerDeliveryVariance,
  repairDamagedCylinderStock,
  resolveEffectivePumpRate,
  sumCashDenominations,
} from "../src/lib/stations-pro-suite";

test("DEFAULT_STATIONS_STATE contains zero hardcoded demo records", () => {
  assert.equal(DEFAULT_STATIONS_STATE.powerSubscribers.length, 0);
  assert.equal(DEFAULT_STATIONS_STATE.fuelTanks.length, 0);
  assert.equal(DEFAULT_STATIONS_STATE.solarDevices.length, 0);
  assert.equal(DEFAULT_STATIONS_STATE.solarTechVisits.length, 0);
  assert.equal(DEFAULT_STATIONS_STATE.gasStock.every((s) => s.full === 0 && s.empty === 0 && s.damaged === 0), true);
});

test("water pro helpers: dual rate, partner payout and worker wage balanced entries", () => {
  assert.equal(resolveEffectivePumpRate(5000, 3500, true), 3500);
  assert.equal(resolveEffectivePumpRate(5000, 3500, false), 5000);
  assert.equal(resolveEffectivePumpRate(5000, 0, true), 5000);
  const p = buildPartnerPayoutEntry({ date: "2026-12-27", partnerName: "علي", amount: 50000 });
  assert.equal(validateEntry(p).length, 0);
  const w = buildWorkerWageEntry({ date: "2026-12-27", workerName: "سعيد", amount: 30000 });
  assert.equal(validateEntry(w).length, 0);
});

test("power pro helpers: generator efficiency, feeder loss breakdown, prepaid arrears split", () => {
  const gm = computeGeneratorMetrics({
    id: "G1",
    name: "مولد 1",
    capacityKva: 500,
    status: "active",
    runtimeHours: 260,
    oilServiceEveryHours: 250,
    lastOilServiceHours: 0,
    fuelLitersUsed: 300,
    kwhProduced: 1000,
  });
  assert.equal(gm.litersPerKwh, 0.3);
  assert.equal(gm.oilServiceDue, true);

  const feeders = computeFeederLossBreakdown(
    [
      {
        id: "S1", name: "م1", feederLine: "خط أ", meterNo: "1", meterType: "residential",
        breakerAmps: 10, depositAmount: 0, previousReading: 100, currentReading: 200,
        ratePerKwh: 280, monthlyFee: 0, arrears: 0, prepaidCredit: false, disconnected: false, reconnectFee: 0,
      },
      {
        id: "S2", name: "م2", feederLine: "خط ب", meterNo: "2", meterType: "commercial",
        breakerAmps: 30, depositAmount: 0, previousReading: 50, currentReading: 250,
        ratePerKwh: 320, monthlyFee: 0, arrears: 0, prepaidCredit: false, disconnected: false, reconnectFee: 0,
      },
    ],
    { "خط أ": 125, "خط ب": 210 },
  );
  assert.equal(feeders.find((f) => f.feederLine === "خط أ")?.lossPct, 20);
  assert.equal(feeders.find((f) => f.feederLine === "خط أ")?.status, "critical");
  assert.equal(feeders.find((f) => f.feederLine === "خط ب")?.status, "ok");

  const split = computePrepaidTopUpSplit({ amountPaid: 10000, arrears: 6000, arrearsDeductPct: 30 });
  assert.equal(split.arrearsDeducted, 3000);
  assert.equal(split.netCreditAmount, 7000);
  assert.equal(split.remainingArrears, 3000);
});

test("fuel pro helpers: tank fill gauge, evaporation tolerance, delivery variance, calibration, cash count", () => {
  const ok = computeTankFillStatus({ bookBalance: 15000, capacityLiters: 20000, varianceLiters: -20, waterLevelMm: 5 });
  assert.equal(ok.fillPct, 75);
  assert.equal(ok.ullageLiters, 5000);
  assert.equal(ok.evaporationStatus, "ok");
  assert.equal(ok.waterAlert, false);

  const leak = computeTankFillStatus({ bookBalance: 10000, capacityLiters: 20000, varianceLiters: -80, waterLevelMm: 20 });
  assert.equal(leak.evaporationStatus, "leak_alert");
  assert.equal(leak.waterAlert, true);

  const del = computeTankerDeliveryVariance({ invoiceLiters: 10000, preDipLiters: 5000, postDipLiters: 14950 });
  assert.equal(del.measuredReceived, 9950);
  assert.equal(del.varianceLiters, -50);
  assert.equal(del.shortage, true);

  assert.equal(computeNetPumpLitersAfterCalibration(1000, 1520, 20), 500);
  assert.equal(sumCashDenominations({ "1000": 5, "500": 4, "200": 3 }), 7600);
});

test("gas pro helpers: auto stock updates, repair flow, refill conversion, days held, balanced truck entry", () => {
  const base = [{ size: "domestic" as const, full: 50, empty: 20, damaged: 3, unitPrice: 7500, depositValue: 18000 }];
  const afterOut = applyGasStockForCustodyOut(base, "domestic", 5);
  assert.equal(afterOut[0].full, 45);
  const afterRet = applyGasStockForCustodyReturn(afterOut, "domestic", 3);
  assert.equal(afterRet[0].empty, 23);
  const afterTruck = applyGasStockForTruckSettlement(afterRet, { size: "domestic", soldCash: 10, soldCredit: 2, returnedEmpty: 11 });
  assert.equal(afterTruck[0].full, 33);
  assert.equal(afterTruck[0].empty, 34);
  const afterRepair = repairDamagedCylinderStock(afterTruck, "domestic", 2);
  assert.equal(afterRepair[0].damaged, 1);
  assert.equal(afterRepair[0].empty, 36);

  const conv = computeGasRefillConversion({ size: "domestic", cylindersFilled: 10, kgWithdrawn: 125 });
  assert.equal(conv.expectedKgUsed, 120);
  assert.equal(conv.lossKg, 5);
  assert.equal(computeDaysHeld("2026-12-01", "2026-12-16"), 15);

  const truckEntry = buildGasTruckSettlementEntry({ date: "2026-12-27", driverName: "خالد", cashDue: 75000, creditDue: 15000, partyId: "C01" });
  assert.equal(validateEntry(truckEntry, "post").length, 0);
});

test("solar pro helpers: sizing calculator recommends valid inverter, panels, and batteries", () => {
  const sz = computeSolarSystemSizing({
    dailyLoadWh: 8000,
    peakLoadW: 3200,
    autonomyHours: 12,
    batteryType: "lifepo4",
  });
  assert.equal(sz.recommendedInverterKw, 4);
  assert.ok(sz.recommendedPanelsCount >= 4);
  assert.ok(sz.batteryKwh >= 5);
  assert.ok(sz.batteryAh > 0);
});
