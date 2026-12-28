import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildHotelFolioEntryInput,
  computeCafeItemPrice,
  computeEventContractSummary,
  computeHotelFolioSummary,
  computeOccupancyRate,
  computeStampLoyalty,
  hasEventBookingConflict,
  mergeTables,
  splitBillEqual,
  transferTableOrder,
  type DiningTableRecord,
  type EventBookingRecord,
} from "../src/lib/hospitality-ops";

describe("hospitality-ops: restaurants tables & split bill", () => {
  it("splits bill evenly and merges/transfers tables accurately", () => {
    const split = splitBillEqual(10000, 3);
    assert.equal(split.perPerson, 3333.33);
    assert.equal(split.remainder, 0.01);

    const tables: DiningTableRecord[] = [
      { id: "T1", label: "طاولة 1", seats: 4, status: "occupied", currentTotal: 5000, orderNote: "مندي" },
      { id: "T2", label: "طاولة 2", seats: 4, status: "occupied", currentTotal: 3000, orderNote: "عصير" },
    ];
    const merged = mergeTables(tables, "T1", "T2");
    assert.equal(merged.find((t) => t.id === "T1")?.status, "available");
    assert.equal(merged.find((t) => t.id === "T2")?.currentTotal, 8000);

    const transferred = transferTableOrder(merged, "T2", "T1");
    assert.equal(transferred.find((t) => t.id === "T1")?.currentTotal, 8000);
    assert.equal(transferred.find((t) => t.id === "T2")?.status, "available");
  });
});

describe("hospitality-ops: cafe modifiers & stamp loyalty", () => {
  it("calculates size/modifier pricing and stamp loyalty progress", () => {
    const price = computeCafeItemPrice(1000, "large", [{ label: "كراميل", price: 200 }, { label: "شوت إضافي", price: 250 }], 2);
    assert.equal(price.unitTotal, 1850);
    assert.equal(price.lineTotal, 3700);

    const notReady = computeStampLoyalty(3, 5);
    assert.equal(notReady.remainingToFree, 2);
    assert.equal(notReady.freeReady, false);

    const ready = computeStampLoyalty(5, 5);
    assert.equal(ready.freeReady, true);
  });
});

describe("hospitality-ops: hotels room rack & folio", () => {
  it("computes folio balance, occupancy rate, and balanced checkout entry", () => {
    const folio = computeHotelFolioSummary(
      { dailyRate: 20000, deposit: 15000, folioExtras: [{ label: "مغسلة", amount: 3000 }, { label: "مياه", amount: 500 }] },
      2,
    );
    assert.equal(folio.roomCharge, 40000);
    assert.equal(folio.extrasTotal, 3500);
    assert.equal(folio.grossTotal, 43500);
    assert.equal(folio.netBalanceDue, 28500);

    const occ = computeOccupancyRate([{ status: "occupied" }, { status: "occupied" }, { status: "available" }, { status: "cleaning" }]);
    assert.equal(occ.occupancyPct, 50);

    const entry = buildHotelFolioEntryInput({ date: "2026-12-25", roomNo: "101", guestName: "سالم", grossTotal: folio.grossTotal, baseCurrency: "YER" });
    assert.ok(entry);
    assert.equal(entry.lines[0].dr, 43500);
    assert.equal(entry.lines[1].cr, 43500);
  });
});

describe("hospitality-ops: event halls double-booking guard & contracts", () => {
  const existing: EventBookingRecord[] = [
    { id: "E1", eventDate: "2027-01-15", slot: "evening", clientName: "خالد", phone: "77", basePrice: 400000, addonsPrice: 80000, addonsDesc: "كوشة", paidAmount: 150000, eventExpenses: 60000, status: "booked" },
  ];

  it("prevents overlapping bookings across afternoon/evening/full_day slots", () => {
    assert.ok(hasEventBookingConflict(existing, "2027-01-15", "evening"));
    assert.ok(hasEventBookingConflict(existing, "2027-01-15", "full_day"));
    assert.equal(hasEventBookingConflict(existing, "2027-01-15", "afternoon"), null);
    assert.equal(hasEventBookingConflict(existing, "2027-01-16", "full_day"), null);
  });

  it("computes event contract remaining balance and net profit", () => {
    const res = computeEventContractSummary(existing[0]);
    assert.equal(res.contractTotal, 480000);
    assert.equal(res.remaining, 330000);
    assert.equal(res.netProfit, 420000);
  });
});
