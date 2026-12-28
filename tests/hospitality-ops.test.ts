import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HOSPITALITY_STATE,
  buildCafeSaleEntryInput,
  buildEventCancellationRefundEntryInput,
  buildEventDepositEntryInput,
  buildEventExpenseEntryInput,
  buildEventSettlementEntryInput,
  buildHospitalityWasteEntryInput,
  buildHotelDepositEntryInput,
  buildHotelFolioEntryInput,
  buildLoyaltyRedemptionEntryInput,
  buildMonthCalendarDays,
  buildNightAuditEntryInput,
  buildTableSettlementEntryInput,
  computeCafeCustomPrice,
  computeCafeItemPrice,
  computeChannelRevenueSummary,
  computeCustomSplitSummary,
  computeEventContractSummary,
  computeHotelFolioSummary,
  computeKdsElapsedMinutes,
  computeOccupancyRate,
  computeSplitBillShares,
  computeStampLoyalty,
  computeStayNights,
  getKdsSlaLevel,
  hasEventBookingConflict,
  isValidPhoneBasic,
  mergeTables,
  nextKdsStatus,
  splitBillEqual,
  transferHotelGuest,
  transferTableOrder,
  type DiningTableRecord,
  type EventBookingRecord,
  type HotelRoomRecord,
} from "../src/lib/hospitality-ops";

function assertBalanced(entry: { lines: { dr: number; cr: number }[] } | null, label: string) {
  assert.ok(entry, `${label} should produce an entry`);
  const dr = Math.round(entry.lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(entry.lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  assert.equal(dr, cr, `${label} must be balanced (dr=${dr}, cr=${cr})`);
}

describe("hospitality-ops: clean empty defaults", () => {
  it("starts with empty tables, rooms, halls, and cafe extras instead of forced demo records", () => {
    assert.equal(DEFAULT_HOSPITALITY_STATE.tables.length, 0);
    assert.equal(DEFAULT_HOSPITALITY_STATE.rooms.length, 0);
    assert.equal(DEFAULT_HOSPITALITY_STATE.halls.length, 0);
    assert.equal(DEFAULT_HOSPITALITY_STATE.cafeExtras.length, 0);
  });
});

describe("hospitality-ops: restaurants tables, KDS, split bill & waste", () => {
  it("splits bill evenly with remainder allocated to person 1 and validates custom splits", () => {
    const split = splitBillEqual(10000, 3);
    assert.equal(split.perPerson, 3333.33);
    assert.equal(split.remainder, 0.01);

    const shares = computeSplitBillShares(10000, 3);
    assert.deepEqual(shares, [3333.34, 3333.33, 3333.33]);

    const customOk = computeCustomSplitSummary(1000, [600, 400]);
    assert.equal(customOk.balanced, true);
    const customBad = computeCustomSplitSummary(1000, [600, 300]);
    assert.equal(customBad.balanced, false);
    assert.equal(customBad.difference, 100);
  });

  it("merges and transfers tables preserving order items and notes", () => {
    const tables: DiningTableRecord[] = [
      { id: "T1", label: "طاولة 1", seats: 4, status: "occupied", currentTotal: 5000, orderNote: "مندي", activeOrderItems: [{ name: "مندي", qty: 1, price: 5000 }] },
      { id: "T2", label: "طاولة 2", seats: 4, status: "occupied", currentTotal: 3000, orderNote: "عصير" },
    ];
    const merged = mergeTables(tables, "T1", "T2");
    assert.equal(merged.find((t) => t.id === "T1")?.status, "available");
    assert.equal(merged.find((t) => t.id === "T2")?.currentTotal, 8000);
    assert.equal(merged.find((t) => t.id === "T2")?.activeOrderItems?.length, 1);

    const transferred = transferTableOrder(merged, "T2", "T1");
    assert.equal(transferred.find((t) => t.id === "T1")?.currentTotal, 8000);
    assert.equal(transferred.find((t) => t.id === "T2")?.status, "available");
  });

  it("advances KDS tickets forward without looping served back to new and evaluates SLA timers", () => {
    assert.equal(nextKdsStatus("new"), "preparing");
    assert.equal(nextKdsStatus("preparing"), "ready");
    assert.equal(nextKdsStatus("ready"), "served");
    assert.equal(nextKdsStatus("served"), "served");
    assert.equal(nextKdsStatus("cancelled"), "cancelled");

    const now = Date.parse("2026-12-28T12:25:00Z");
    assert.equal(computeKdsElapsedMinutes("2026-12-28T12:00:00Z", now), 25);
    assert.equal(getKdsSlaLevel(5), "ok");
    assert.equal(getKdsSlaLevel(12), "warn");
    assert.equal(getKdsSlaLevel(25), "late");
  });

  it("builds balanced table settlement, channel revenue summary, and kitchen waste entries", () => {
    const settle = buildTableSettlementEntryInput({
      date: "2026-12-28",
      tableLabel: "طاولة 1",
      subtotal: 100,
      serviceCharge: 10,
      tip: 5,
      taxRate: 15,
      paymentMethod: "bank",
      baseCurrency: "SAR",
    });
    assertBalanced(settle, "table settlement");
    assert.equal(settle?.lines[0].acc, "1111");

    const stats = computeChannelRevenueSummary([
      { id: "1", channel: "dine_in", tableOrCustomer: "T1", station: "kitchen", itemsSummary: "x", modifiers: "", totalAmount: 100, deliveryFee: 0, status: "served", createdAtTime: "12:00" },
      { id: "2", channel: "delivery", tableOrCustomer: "Ali", station: "kitchen", itemsSummary: "y", modifiers: "", totalAmount: 80, deliveryFee: 10, status: "ready", createdAtTime: "12:05", codSettled: false },
      { id: "3", channel: "takeaway", tableOrCustomer: "Sami", station: "grill", itemsSummary: "z", modifiers: "", totalAmount: 50, deliveryFee: 0, status: "cancelled", createdAtTime: "12:10" },
    ]);
    assert.equal(stats.dineInTotal, 100);
    assert.equal(stats.deliveryTotal, 80);
    assert.equal(stats.pendingCodTotal, 80);
    assert.equal(stats.grandTotal, 180);

    const waste = buildHospitalityWasteEntryInput({
      date: "2026-12-28",
      scope: "restaurant",
      itemName: "لحم غنم",
      quantity: 2,
      unitLabel: "كجم",
      estimatedCost: 120,
      reason: "تلف تبريد",
      baseCurrency: "SAR",
    });
    assertBalanced(waste, "kitchen waste");
    assert.equal(waste?.lines[0].acc, "5210");
  });
});

describe("hospitality-ops: cafe dynamic modifiers, barista sale & loyalty", () => {
  it("calculates legacy & dynamic milk/size/extra/discount pricing", () => {
    const legacy = computeCafeItemPrice(1000, "large", [{ label: "كراميل", price: 200 }, { label: "شوت إضافي", price: 250 }], 2);
    assert.equal(legacy.unitTotal, 1850);
    assert.equal(legacy.lineTotal, 3700);

    const custom = computeCafeCustomPrice({
      basePrice: 12,
      sizeDelta: 3,
      milkSurcharge: 2,
      extras: [{ label: "شوت", price: 3 }],
      quantity: 2,
      discountPct: 10,
    });
    assert.equal(custom.unitTotal, 20);
    assert.equal(custom.subtotal, 40);
    assert.equal(custom.discountAmount, 4);
    assert.equal(custom.lineTotal, 36);
  });

  it("validates phones and builds balanced cafe sale & loyalty redemption entries", () => {
    assert.equal(isValidPhoneBasic("771234567"), true);
    assert.equal(isValidPhoneBasic("123"), false);

    const ready = computeStampLoyalty(5, 5);
    assert.equal(ready.freeReady, true);

    assertBalanced(buildCafeSaleEntryInput({
      date: "2026-12-28", orderNo: "C001", description: "لاتيه", totalAmount: 25, paymentMethod: "cash", baseCurrency: "SAR",
    }), "cafe sale");
    assertBalanced(buildLoyaltyRedemptionEntryInput({
      date: "2026-12-28", customerName: "أحمد", freeCupValue: 18, baseCurrency: "SAR",
    }), "loyalty redemption");
  });
});

describe("hospitality-ops: hotels room rack, deposit, tax, refund, night audit & transfer", () => {
  it("auto-computes nights, handles deposit offset, tax, refund when overpaid, night audit & transfer", () => {
    assert.equal(computeStayNights("2026-12-20", "2026-12-23"), 3);
    assert.equal(computeStayNights("2026-12-20", "2026-12-20"), 1);

    const folio = computeHotelFolioSummary(
      { dailyRate: 20000, deposit: 15000, folioExtras: [{ label: "مغسلة", amount: 3000 }, { label: "مياه", amount: 500 }] },
      2,
    );
    assert.equal(folio.grossTotal, 43500);
    assert.equal(folio.netBalanceDue, 28500);

    const folioTax = computeHotelFolioSummary({ dailyRate: 100, deposit: 200, folioExtras: [] }, 1, 15);
    assert.equal(folioTax.taxAmount, 15);
    assert.equal(folioTax.grossTotal, 115);
    assert.equal(folioTax.netBalanceDue, -85);

    assert.equal(computeOccupancyRate([{ status: "occupied" }, { status: "occupied" }, { status: "available" }, { status: "cleaning" }]).occupancyPct, 50);

    assertBalanced(buildHotelDepositEntryInput({
      date: "2026-12-25", roomNo: "101", guestName: "سالم", amount: 15000, baseCurrency: "YER",
    }), "hotel deposit");

    // Checkout with deposit + tax + bank payment
    const checkout = buildHotelFolioEntryInput({
      date: "2026-12-25", roomNo: "101", guestName: "سالم", grossTotal: 45000, deposit: 15000, taxAmount: 5000, paymentMethod: "bank", baseCurrency: "YER",
    });
    assertBalanced(checkout, "hotel checkout with deposit & tax");
    assert.equal(checkout?.lines.find((l) => l.acc === "2102")?.dr, 15000);
    assert.equal(checkout?.lines.find((l) => l.acc === "1111")?.dr, 30000);
    assert.equal(checkout?.lines.find((l) => l.acc === "4101")?.cr, 40000);
    assert.equal(checkout?.lines.find((l) => l.acc === "2103")?.cr, 5000);

    // Checkout refund when deposit > gross
    const refund = buildHotelFolioEntryInput({
      date: "2026-12-25", roomNo: "101", guestName: "سالم", grossTotal: 115, deposit: 200, taxAmount: 15, paymentMethod: "cash", baseCurrency: "SAR",
    });
    assertBalanced(refund, "hotel refund checkout");
    assert.equal(refund?.lines.find((l) => l.acc === "1101")?.cr, 85);

    // Night audit & guest transfer
    const rooms: HotelRoomRecord[] = [
      { id: "R1", roomNo: "101", roomType: "single", dailyRate: 100, status: "occupied", guestName: "خالد", deposit: 50, folioExtras: [{ label: "عشاء", amount: 20 }] },
      { id: "R2", roomNo: "102", roomType: "double", dailyRate: 150, status: "available" },
    ];
    const audit = buildNightAuditEntryInput({ date: "2026-12-28", rooms, baseCurrency: "SAR" });
    assertBalanced(audit.entry, "night audit");
    assert.equal(audit.totalAccrued, 100);

    const moved = transferHotelGuest(rooms, "R1", "R2");
    assert.equal(moved.find((r) => r.id === "R1")?.status, "cleaning");
    assert.equal(moved.find((r) => r.id === "R2")?.guestName, "خالد");
    assert.equal(moved.find((r) => r.id === "R2")?.deposit, 50);
    assert.equal(moved.find((r) => r.id === "R2")?.folioExtras?.length, 1);
  });
});

describe("hospitality-ops: event halls multi-hall, multi-day, installments, expenses & settlement", () => {
  const existing: EventBookingRecord[] = [
    {
      id: "E1",
      hallId: "H1",
      eventDate: "2027-01-15",
      endDate: "2027-01-16",
      slot: "evening",
      clientName: "خالد",
      phone: "77",
      basePrice: 400000,
      addonsPrice: 80000,
      addonsDesc: "كوشة",
      paidAmount: 150000,
      eventExpenses: 60000,
      status: "booked",
    },
  ];

  it("guards conflicts per hall and across multi-day ranges", () => {
    // Same hall, overlapping day & slot => conflict
    assert.ok(hasEventBookingConflict(existing, "2027-01-16", "evening", undefined, "H1"));
    assert.ok(hasEventBookingConflict(existing, "2027-01-15", "full_day", undefined, "H1"));
    // Different hall, same day & slot => allowed!
    assert.equal(hasEventBookingConflict(existing, "2027-01-15", "evening", undefined, "H2"), null);
    // Same hall, non-overlapping slot => allowed
    assert.equal(hasEventBookingConflict(existing, "2027-01-15", "afternoon", undefined, "H1"), null);
  });

  it("builds balanced deposit, expense, settlement, and cancellation refund entries plus calendar grid", () => {
    const res = computeEventContractSummary(existing[0]);
    assert.equal(res.contractTotal, 480000);
    assert.equal(res.remaining, 330000);
    assert.equal(res.netProfit, 420000);

    assertBalanced(buildEventDepositEntryInput({
      date: "2026-12-28", clientName: "خالد", hallName: "الماسة", amount: 150000, baseCurrency: "YER",
    }), "event deposit");
    assertBalanced(buildEventExpenseEntryInput({
      date: "2026-12-28", clientName: "خالد", category: "كهرباء ومولدات", amount: 60000, baseCurrency: "YER",
    }), "event expense");
    assertBalanced(buildEventSettlementEntryInput({
      date: "2027-01-16", clientName: "خالد", subtotal: 480000, taxAmount: 0, paidDeposits: 150000, paymentMethod: "bank", baseCurrency: "YER",
    }), "event settlement");
    assertBalanced(buildEventCancellationRefundEntryInput({
      date: "2027-01-01", clientName: "خالد", refundAmount: 100000, baseCurrency: "YER",
    }), "event refund");

    const feb = buildMonthCalendarDays(2027, 1);
    assert.equal(feb.length, 28);
    assert.equal(feb[0].dateStr, "2027-02-01");
  });
});
