import test from "node:test";
import assert from "node:assert/strict";
import { validateEntry, type EntryInput } from "../src/lib/accounting";
import { PARTIES } from "../src/lib/demo-data";
import { buildSoldTechDeviceRecords } from "../src/lib/sector-deep-links";
import {
  DEFAULT_TECH_STATE,
  addMonthsIso,
  buildAdOrStudioDeliveryEntryInput,
  buildAdOrStudioDepositEntryInput,
  buildAdOrStudioRefundEntryInput,
  buildAirtimeTopupEntryInput,
  buildCopierAuditEntryInput,
  buildMaintenanceContractEntryInput,
  buildMobileDeviceSaleEntryInput,
  buildMobileTradeInEntryInput,
  buildPcBuildSaleEntryInput,
  buildPrintDeliveryEntryInput,
  buildPrintDepositEntryInput,
  buildPrintRefundEntryInput,
  buildRepairDepositEntryInput,
  buildRepairEntryInput,
  buildRepairRefundEntryInput,
  buildRepairWageSettlementEntryInput,
  buildSchoolBundleSaleEntryInput,
  buildSimRechargeEntryInput,
  buildTechWhatsAppUrl,
  buildWifiExpenseEntryInput,
  buildWifiSettlementEntryInput,
  buildWifiSubscriptionEntryInput,
  computeAdBannerQuote,
  computeAirtimeSale,
  computeCopierAudit,
  computeCorporateQuoteTotals,
  computeMobileTradeIn,
  computePcBuildTotal,
  computeRepairBilling,
  computeWifiActualProfit,
  computeWifiBatchRemaining,
  computeWifiPosSettlement,
  hasPhotographerConflict,
  hasWifiSerialOverlap,
  isImeiDuplicate,
  isWifiSubscriberOverdue,
  resolveTechSettlementAcc,
  sumUnsettledTechWages,
  validateImei,
} from "../src/lib/tech-ops";

const CUST_ID = PARTIES.find((p) => p.kind === "customer")!.id;

function assertValidEntry(entry: EntryInput, label: string) {
  const errors = validateEntry(entry, "post");
  assert.deepEqual(errors, [], `${label} failed validateEntry: ${errors.join("; ")}`);
  const dr = Math.round(entry.lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(entry.lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  assert.equal(dr, cr, `${label} unbalanced: dr=${dr} cr=${cr}`);
}

test("DEFAULT_TECH_STATE ships completely clean without fake demo records", () => {
  assert.equal(DEFAULT_TECH_STATE.devices.length, 0);
  assert.equal(DEFAULT_TECH_STATE.repairs.length, 0);
  assert.equal(DEFAULT_TECH_STATE.sims.length, 0);
  assert.equal(DEFAULT_TECH_STATE.airtimeLogs.length, 0);
  assert.equal(DEFAULT_TECH_STATE.pcBuilds.length, 0);
  assert.equal(DEFAULT_TECH_STATE.corporateQuotes.length, 0);
  assert.equal(DEFAULT_TECH_STATE.maintenanceContracts.length, 0);
  assert.equal(DEFAULT_TECH_STATE.wifiBatches.length, 0);
  assert.equal(DEFAULT_TECH_STATE.wifiPosAccounts.length, 0);
  assert.equal(DEFAULT_TECH_STATE.wifiSettlements.length, 0);
  assert.equal(DEFAULT_TECH_STATE.wifiSubscribers.length, 0);
  assert.equal(DEFAULT_TECH_STATE.wifiExpenses.length, 0);
  assert.equal(DEFAULT_TECH_STATE.copierAudits.length, 0);
  assert.equal(DEFAULT_TECH_STATE.printOrders.length, 0);
  assert.equal(DEFAULT_TECH_STATE.schoolBundles.length, 0);
  assert.equal(DEFAULT_TECH_STATE.adJobs.length, 0);
  assert.equal(DEFAULT_TECH_STATE.studioStaff.length, 0);
  assert.equal(DEFAULT_TECH_STATE.studioBookings.length, 0);
});

test("buildSoldTechDeviceRecords marks sold devices with buyerName and zero stock qty", () => {
  const sold = buildSoldTechDeviceRecords(
    [{ itemCode: "P1", name: "iPhone 15", unitPrice: 500000, quantity: 1, serialNo: "356938035643809" }],
    [],
    { saleDate: "2026-12-28", entryNo: "JV-101", customerName: "أحمد علي", customerPhone: "777111222" },
  );
  assert.equal(sold.length, 1);
  assert.equal(sold[0].recordKind, "sold");
  assert.equal(sold[0].inStock, false);
  assert.equal(sold[0].qty, 0);
  assert.equal(sold[0].buyerName, "أحمد علي");
  assert.equal(sold[0].sellerName, undefined);
});

test("currency-safe settlement account resolution handles YER/SAR/USD cash/bank/credit", () => {
  assert.equal(resolveTechSettlementAcc("YER", "cash"), "1101");
  assert.equal(resolveTechSettlementAcc("YER", "bank"), "1111");
  assert.equal(resolveTechSettlementAcc("SAR", "bank"), "1112");
  assert.equal(resolveTechSettlementAcc("USD", "bank"), "1113");
  assert.equal(resolveTechSettlementAcc("USD", "credit"), "1121");
});

test("mobile IMEI validation, duplicate guard, trade-in, repair lifecycle, wages, and airtime entries", () => {
  assert.equal(validateImei("356938035643809"), true);
  assert.equal(validateImei("abc"), false);
  assert.equal(
    isImeiDuplicate(
      [{ id: "1", kind: "device", recordKind: "stock", inStock: true, model: "A", imeiOrBarcode: "356938035643809", condition: "new", warrantyLabel: "", price: 10, qty: 1 }],
      "356938035643809",
    ),
    true,
  );
  assert.equal(
    isImeiDuplicate(
      [{ id: "1", kind: "device", recordKind: "sold", inStock: false, model: "A", imeiOrBarcode: "356938035643809", condition: "new", warrantyLabel: "", price: 10, qty: 0 }],
      "356938035643809",
    ),
    false,
  );

  assertValidEntry(buildMobileDeviceSaleEntryInput({ date: "2026-12-28", desc: "بيع جوال", price: 300000, costPrice: 240000, paymentMethod: "bank" }), "mobile sale bank");
  assertValidEntry(buildMobileDeviceSaleEntryInput({ date: "2026-12-28", desc: "بيع جوال آجل", price: 300000, paymentMethod: "credit", partyId: CUST_ID }), "mobile sale credit");

  assert.equal(computeMobileTradeIn({ newDevicePrice: 500000, usedDeviceValue: 180000, sellerName: "", sellerIdNo: "" }).ok, false);
  const ti = computeMobileTradeIn({ newDevicePrice: 500000, usedDeviceValue: 180000, sellerName: "سالم", sellerIdNo: "12345" });
  assert.equal(ti.ok, true);
  assert.equal(ti.netPayable, 320000);
  assertValidEntry(buildMobileTradeInEntryInput({ date: "2026-12-28", desc: "Trade-in", newPrice: 500000, usedValue: 180000, newCostPrice: 410000, paymentMethod: "credit", partyId: CUST_ID }), "trade-in credit");

  assertValidEntry(buildRepairDepositEntryInput({ date: "2026-12-28", desc: "عربون صيانة", deposit: 10000, paymentMethod: "cash" }), "repair deposit");
  const rep = computeRepairBilling({ partsCost: 40000, laborFee: 10000, techCommissionPct: 40 });
  assert.equal(rep.total, 50000);
  assert.equal(rep.techShare, 4000);
  assertValidEntry(buildRepairEntryInput({ date: "2026-12-28", desc: "صيانة", total: rep.total, depositPaid: 10000, techShare: rep.techShare, paymentMethod: "bank" }), "repair delivery");
  assertValidEntry(buildRepairRefundEntryInput({ date: "2026-12-28", desc: "رد عربون", deposit: 10000 }), "repair refund");
  assertValidEntry(buildRepairWageSettlementEntryInput({ date: "2026-12-28", techName: "م. فؤاد", amount: 4000, paymentMethod: "cash" }), "repair wage settlement");

  const due = sumUnsettledTechWages([
    { id: "R1", ticketNo: "FX-101", date: "2026-12-28", customerName: "عميل", deviceModel: "iPhone", imei: "", faultDesc: "شاشة", deviceState: "working", lockCode: "—", partsCost: 40000, laborFee: 10000, techName: "فؤاد", techCommissionPct: 40, stage: "delivered", wageSettled: false },
    { id: "R2", ticketNo: "FX-102", date: "2026-12-28", customerName: "عميل", deviceModel: "Samsung", imei: "", faultDesc: "بطارية", deviceState: "working", lockCode: "—", partsCost: 10000, laborFee: 5000, techName: "فؤاد", techCommissionPct: 40, stage: "inspecting", wageSettled: false },
  ]);
  assert.equal(due.length, 1);
  assert.equal(due[0].amount, 4000);

  const air = computeAirtimeSale(10000, 3.5);
  assert.equal(air.commissionEarned, 350);
  assertValidEntry(buildSimRechargeEntryInput({ date: "2026-12-28", carrier: "يمن موبايل", amount: 50000, paymentMethod: "bank" }), "sim recharge");
  assertValidEntry(buildAirtimeTopupEntryInput({ date: "2026-12-28", carrier: "يمن موبايل", amount: 10000, commissionEarned: 350, paymentMethod: "cash" }), "airtime topup");
  assert.ok(buildTechWhatsAppUrl("777123456", "جهازك جاهز")?.includes("wa.me/967777123456"));
  assert.equal(addMonthsIso("2026-12-28", 12), "2027-12-28");
});

test("pc build totals, corporate quote VAT, sale entries, and SLA contracts", () => {
  assert.equal(computePcBuildTotal([{ price: 100000 }, { price: 50000 }], 15000), 165000);
  const q = computeCorporateQuoteTotals(4, 100000, 5);
  assert.equal(q.subtotal, 400000);
  assert.equal(q.taxAmount, 20000);
  assert.equal(q.total, 420000);
  assertValidEntry(buildPcBuildSaleEntryInput({ date: "2026-12-28", desc: "تجميعة", total: 165000, costTotal: 120000, paymentMethod: "bank" }), "pc build sale");
  assertValidEntry(buildMaintenanceContractEntryInput({ date: "2026-12-28", clientName: "شركة", amount: 80000, paymentMethod: "credit", partyId: CUST_ID }), "SLA contract");
});

test("wifi batches overlap guard, clamped POS settlement, actual profit, renewal, and expenses", () => {
  const b1 = { id: "W1", denom: 200, fromSerial: 10001, toSerial: 11000, soldCount: 640 };
  const rem = computeWifiBatchRemaining(b1);
  assert.equal(rem.total, 1000);
  assert.equal(rem.remaining, 360);
  assert.equal(hasWifiSerialOverlap([b1], { denom: 200, fromSerial: 10500, toSerial: 11500 }), true);
  assert.equal(hasWifiSerialOverlap([b1], { denom: 200, fromSerial: 11001, toSerial: 12000 }), false);
  assert.equal(hasWifiSerialOverlap([b1], { denom: 500, fromSerial: 10500, toSerial: 11500 }), false);

  const pos = computeWifiPosSettlement({ deliveredCards: 300, returnedCards: 50, denom: 200, commissionPct: 10 });
  assert.equal(pos.soldCards, 250);
  assert.equal(pos.netDue, 45000);
  // Clamps returnedCards > deliveredCards safely
  assert.equal(computeWifiPosSettlement({ deliveredCards: 10, returnedCards: 25, denom: 200, commissionPct: 10 }).soldCards, 0);

  assertValidEntry(buildWifiSettlementEntryInput({ date: "2026-12-28", shopName: "بقالة", grossAmount: 50000, shopCommission: 5000, paymentMethod: "bank" }), "wifi settlement");
  assertValidEntry(buildWifiSubscriptionEntryInput({ date: "2026-12-28", subscriberName: "علي", planSpeed: "8M", amount: 18000, paymentMethod: "cash" }), "wifi subscription");
  assertValidEntry(buildWifiExpenseEntryInput({ date: "2026-12-28", category: "خط إنترنت", amount: 420000, paymentMethod: "bank" }), "wifi expense");

  const profit = computeWifiActualProfit(
    [{ id: "L1", date: "2026-12-28", shopId: "P1", shopName: "بقالة", denom: 200, deliveredCards: 100, returnedCards: 10, soldCards: 90, grossAmount: 18000, shopCommission: 1800, netDue: 16200, paymentMethod: "cash" }],
    [{ id: "S1", name: "علي", planSpeed: "8M", monthlyFee: 18000, expiryDate: "2027-01-28", paid: true }],
    [{ id: "E1", date: "2026-12-28", category: "برج", amount: 10000 }],
  );
  assert.equal(profit.totalRevenue, 34200);
  assert.equal(profit.netProfit, 24200);
  assert.equal(isWifiSubscriberOverdue("2026-12-20", "2026-12-28"), true);
});

test("stationery copier audit balanced entries (shortage & surplus), print press lifecycle, and school bundles", () => {
  assert.equal(computeCopierAudit({ prevMeter: 500, currMeter: 400, pricePerCopy: 30, actualCash: 0 }).ok, false);
  const shortAudit = computeCopierAudit({ prevMeter: 1000, currMeter: 1500, pricePerCopy: 30, actualCash: 14500 });
  assert.equal(shortAudit.variance, -500);
  const shortEntry = buildCopierAuditEntryInput({ date: "2026-12-28", machineName: "Canon", copies: 500, expectedCash: 15000, actualCash: 14500 });
  assert.ok(shortEntry);
  assertValidEntry(shortEntry, "copier shortage");

  const overEntry = buildCopierAuditEntryInput({ date: "2026-12-28", machineName: "Canon", copies: 500, expectedCash: 15000, actualCash: 15500 });
  assert.ok(overEntry);
  assertValidEntry(overEntry, "copier surplus");

  assertValidEntry(buildPrintDepositEntryInput({ date: "2026-12-28", desc: "عربون مطبعة", deposit: 25000 }), "print deposit");
  assertValidEntry(buildPrintDeliveryEntryInput({ date: "2026-12-28", desc: "تسليم مطبعة", totalPrice: 65000, depositPaid: 25000, paymentMethod: "bank" }), "print delivery");
  assertValidEntry(buildPrintRefundEntryInput({ date: "2026-12-28", desc: "رد عربون مطبعة", deposit: 25000 }), "print refund");
  assertValidEntry(buildSchoolBundleSaleEntryInput({ date: "2026-12-28", bundleName: "الصف الأول", qty: 2, unitPrice: 12000, unitCost: 8500 }), "school bundle");
});

test("ad banner metering (all 4 add-ons), cancelled bookings ignored in conflict check, and entries", () => {
  const q = computeAdBannerQuote({
    lengthM: 4,
    widthM: 2,
    qty: 2,
    ratePerSqm: 5000,
    designFee: 10000,
    frameFee: 20000,
    ledFee: 30000,
    installFee: 15000,
  });
  assert.equal(q.areaSqm, 16);
  assert.equal(q.addonsTotal, 75000);
  assert.equal(q.totalPrice, 155000);

  const existing = [
    { date: "2026-12-28", timeSlot: "17:00", photographer: "عدنان", status: "booked" as const },
    { date: "2026-12-28", timeSlot: "19:00", photographer: "عدنان", status: "cancelled" as const },
  ];
  assert.equal(hasPhotographerConflict(existing, { date: "2026-12-28", timeSlot: "17:00", photographer: "عدنان" }), true);
  assert.equal(hasPhotographerConflict(existing, { date: "2026-12-28", timeSlot: "19:00", photographer: "عدنان" }), false);

  assertValidEntry(buildAdOrStudioDepositEntryInput({ date: "2026-12-28", desc: "عربون لوحة", deposit: 40000 }), "ad deposit");
  assertValidEntry(buildAdOrStudioDeliveryEntryInput({ date: "2026-12-28", desc: "تسليم لوحة", label: "إيراد دعاية", totalPrice: 155000, depositPaid: 40000, paymentMethod: "credit", partyId: CUST_ID }), "ad delivery");
  assertValidEntry(buildAdOrStudioRefundEntryInput({ date: "2026-12-28", desc: "رد عربون حجز", deposit: 20000 }), "studio refund");
});
