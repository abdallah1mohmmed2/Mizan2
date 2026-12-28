import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateEntry } from "../src/lib/accounting";
import { BUSINESS_PROFILES, getNavLabel, isNavSlugEnabled, resolveBusinessProfile } from "../src/lib/business-profiles";
import {
  buildApplianceServiceEntry,
  buildCustomOrderDepositEntry,
  buildCustomOrderSettlementEntry,
  buildHousewareBreakageEntry,
  computeFurnitureOrderTotals,
  computeInstallmentPlan,
  computeSetSplitPlan,
  computeWarrantyExpiry,
  getWarrantyStatus,
  validateApplianceSerial,
  type ApplianceDispatchRecord,
} from "../src/lib/furniture-ops";
import { createEmptySqliteDb, populateSqliteDatabase, runReadOnlyQuery } from "../src/lib/sqlite-db";
import { SECTOR_OPS_TABLE_MAP } from "../src/lib/sqlite-schema";

describe("Sector 9 — furniture-ops pure engine", () => {
  it("computes custom order area, linear, and fixed totals and guards deposit bounds", () => {
    const area = computeFurnitureOrderTotals({ calcMode: "area", lengthM: 6, widthM: 4.5, unitPrice: 8500, deposit: 100000 });
    assert.equal(area.ok, true);
    assert.equal(area.quantity, 27);
    assert.equal(area.total, 229500);
    assert.equal(area.remaining, 129500);

    const lin = computeFurnitureOrderTotals({ calcMode: "linear", lengthM: 12, widthM: 0, unitPrice: 45000, deposit: 200000 });
    assert.equal(lin.ok, true);
    assert.equal(lin.quantity, 12);
    assert.equal(lin.total, 540000);
    assert.equal(lin.remaining, 340000);

    const fixed = computeFurnitureOrderTotals({ calcMode: "fixed", lengthM: 0, widthM: 0, unitPrice: 300000, deposit: 50000 });
    assert.equal(fixed.ok, true);
    assert.equal(fixed.quantity, 1);
    assert.equal(fixed.total, 300000);

    const overDeposit = computeFurnitureOrderTotals({ calcMode: "fixed", lengthM: 0, widthM: 0, unitPrice: 1000, deposit: 1500 });
    assert.equal(overDeposit.ok, false);
  });

  it("validates appliance serial uniqueness, warranty expiry rollover, status, and installments", () => {
    const existing: ApplianceDispatchRecord[] = [
      {
        id: "AP-1", ticketNo: "AP-2001", serialNo: "LG-REF-904812", brand: "LG", model: "ثلاجة",
        customerName: "خالد", phone: "777", saleDate: "2026-12-01", warrantyMonths: 12,
        warrantyExpiry: "2027-12-01", warrantyKind: "agent", deliveryAddress: "", scheduledDate: "2026-12-02",
        technicianName: "", price: 420000, deliveryFee: 5000, installFee: 3000, status: "scheduled",
        notes: "", currency: "YER", date: "2026-12-01",
      },
    ];

    assert.equal(validateApplianceSerial("ab", existing).ok, false);
    assert.equal(validateApplianceSerial("lg-ref-904812", existing).ok, false);
    assert.equal(validateApplianceSerial("SM-TV-5511", existing).ok, true);

    assert.equal(computeWarrantyExpiry("2026-01-31", 1), "2026-02-28");
    assert.equal(computeWarrantyExpiry("2026-12-20", 24), "2028-12-20");

    assert.equal(getWarrantyStatus("2026-12-10", "2026-12-26").state, "expired");
    assert.equal(getWarrantyStatus("2027-01-10", "2026-12-26").state, "expiring");
    assert.equal(getWarrantyStatus("2027-08-01", "2026-12-26").state, "active");

    const plan = computeInstallmentPlan(420000, 120000, 6);
    assert.deepEqual(plan, { months: 6, downPayment: 120000, financedAmount: 300000, monthlyAmount: 50000 });
    assert.equal(computeInstallmentPlan(1000, 1000, 6), null);
  });

  it("allocates houseware set cost across output pieces to the exact penny", () => {
    const plan = computeSetSplitPlan({
      setsOpened: 2,
      costPerSet: 50000,
      components: [
        { id: "c1", name: "قدر كبير", qtyPerSet: 1, unit: "قطعة", retailUnitPrice: 30000 },
        { id: "c2", name: "قدر صغير", qtyPerSet: 1, unit: "قطعة", retailUnitPrice: 20000 },
        { id: "c3", name: "غطاء", qtyPerSet: 2, unit: "حبة", retailUnitPrice: 10000 },
      ],
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.totalInputCost, 100000);
    assert.equal(plan.totalOutputUnits, 8);
    assert.equal(plan.totalRetailValue, 140000);
    assert.equal(plan.projectedProfit, 40000);
    const allocatedSum = plan.components.reduce((s, c) => s + c.allocatedTotalCost, 0);
    assert.equal(Math.round(allocatedSum * 100) / 100, 100000);
  });

  it("builds balanced journal entries for all Sector 9 accounting actions", () => {
    const dep = buildCustomOrderDepositEntry({ date: "2026-12-26", orderNo: "CF-1", customerName: "أحمد", amount: 50000, cur: "YER", rate: 1 });
    assert.deepEqual(validateEntry(dep, "post"), []);

    const settle = buildCustomOrderSettlementEntry({ date: "2026-12-26", orderNo: "CF-1", customerName: "أحمد", remainingAmount: 75000, cur: "SAR", rate: 530 });
    assert.deepEqual(validateEntry(settle, "post"), []);

    const svc = buildApplianceServiceEntry({ date: "2026-12-26", ticketNo: "AP-1", customerName: "خالد", deliveryFee: 8000, installFee: 5000, cur: "YER", rate: 1 });
    assert.ok(svc);
    assert.deepEqual(validateEntry(svc, "post"), []);

    const brk = buildHousewareBreakageEntry({ date: "2026-12-26", sourceSetName: "طقم كاسات", brokenQty: 2, brokenLossCost: 3000, cur: "YER", rate: 1 });
    assert.ok(brk);
    assert.deepEqual(validateEntry(brk, "post"), []);
  });

  it("exposes /furniture-ops in profiles, localized nav labels, and SQLite routing", async () => {
    assert.equal(SECTOR_OPS_TABLE_MAP.furniture_appliances.route, "/furniture-ops");
    for (const id of ["furniture_carpets", "home_appliances", "housewares"] as const) {
      assert.ok(BUSINESS_PROFILES[id]);
      const resolved = resolveBusinessProfile({ profileId: id, configured: true });
      assert.equal(isNavSlugEnabled("furniture-ops", resolved), true);
      assert.ok(getNavLabel("furniture-ops", "الأثاث والأجهزة المنزلية", resolved).length > 0);
    }

    const db = await createEmptySqliteDb();
    try {
      const storage = {
        getItem: (k: string) =>
          k === "mizan-furniture-ops:primary"
            ? JSON.stringify({
                customOrders: [{ id: "FO-1", orderNo: "CF-1001", customerName: "أحمد", total: 100000, date: "2026-12-26", stage: "ready" }],
                appliances: [{ id: "AP-1", serialNo: "LG-1234", customerName: "خالد", price: 250000, date: "2026-12-26", status: "installed" }],
                setSplits: [{ id: "SP-1", sourceSetName: "طقم قدور", totalSetCost: 48000, date: "2026-12-26" }],
              })
            : null,
      };
      populateSqliteDatabase(db, {
        companies: [{ id: "primary", name: "معرض", baseCurrency: "YER", createdAt: "2026-12-26T00:00:00Z", snapshot: null }],
        storage,
        now: "2026-12-26T00:00:00Z",
      });
      const route = runReadOnlyQuery(db, "SELECT ops_route FROM sectors_catalog WHERE id = 'furniture_appliances'");
      assert.equal(route.rows[0][0], "/furniture-ops");
      const recs = runReadOnlyQuery(db, "SELECT COUNT(*) FROM ops_records WHERE sector_id = 'furniture_appliances'");
      assert.equal(recs.rows[0][0], 3);
    } finally {
      db.close();
    }
  });
});
