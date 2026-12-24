import test from "node:test";
import assert from "node:assert/strict";
import {
  computePartyMetrics,
  filterAndSortParties,
  summarizePartyTotals,
} from "../src/lib/party-entity-utils";
import type { JEntry, Party } from "../src/lib/demo-data";

const PARTIES: Party[] = [
  { id: "C1", name: "متجر النور", kind: "customer", city: "صنعاء", phone: "777111222", limit: 1000, cur: "YER", active: true },
  { id: "C2", name: "سوبرماركت الأمل", kind: "customer", city: "عدن", phone: "777333444", limit: 500, cur: "YER", active: true },
  { id: "C3", name: "عميل متوازن", kind: "customer", city: "تعز", phone: "777555666", cur: "YER", active: true },
  { id: "S1", name: "مورد الألبان", kind: "supplier", city: "صنعاء", phone: "771000111", cur: "SAR", active: true },
  { id: "C4", name: "عميل موقوف", kind: "customer", city: "إب", phone: "", cur: "YER", active: false },
];

const ENTRIES: JEntry[] = [
  {
    id: "E1", no: "SI-1", date: "2026-12-01", desc: "بيع آجل", type: "sales", cur: "YER", rate: 1,
    status: "posted", auto: true, user: "u",
    lines: [{ acc: "1121", dr: 900, cr: 0, party: "C1" }, { acc: "4101", dr: 0, cr: 900 }],
  },
  {
    id: "E2", no: "SI-2", date: "2026-12-20", desc: "بيع دولار", type: "sales", cur: "USD", rate: 530,
    status: "posted", auto: true, user: "u",
    lines: [{ acc: "1121", dr: 2, cr: 0, party: "C1" }, { acc: "4101", dr: 0, cr: 2 }],
  },
  {
    id: "E3", no: "SI-3", date: "2026-12-10", desc: "بيع آجل 2", type: "sales", cur: "YER", rate: 1,
    status: "posted", auto: true, user: "u",
    lines: [{ acc: "1121", dr: 600, cr: 0, party: "C2" }, { acc: "4101", dr: 0, cr: 600 }],
  },
  {
    id: "E4", no: "PI-1", date: "2026-12-15", desc: "شراء آجل", type: "purchase", cur: "SAR", rate: 140,
    status: "posted", auto: true, user: "u",
    lines: [{ acc: "1131", dr: 10, cr: 0 }, { acc: "2101", dr: 0, cr: 10, party: "S1" }],
  },
];

test("computePartyMetrics tracks multi-currency balances, credit limit alerts, and movement age", () => {
  const m = computePartyMetrics(PARTIES, ENTRIES, "2026-12-23", "ALL");
  const c1 = m.get("C1")!;
  assert.equal(c1.debtStatus, "debit");
  assert.equal(c1.baseNet, 1960); // 900 + 2*530
  assert.deepEqual(c1.otherCurrencies.sort(), ["USD", "YER"]);
  assert.equal(c1.creditAlert, "over");
  assert.equal(c1.lastMoveDate, "2026-12-20");
  assert.equal(c1.daysSinceLastMove, 3);

  const s1 = m.get("S1")!;
  assert.equal(s1.debtStatus, "credit"); // له
  assert.equal(s1.baseNet, -1400);

  const mUsd = computePartyMetrics(PARTIES, ENTRIES, "2026-12-23", "USD");
  assert.equal(mUsd.get("C1")!.displayNet, 2);
  assert.deepEqual(mUsd.get("C1")!.otherCurrencies, ["YER"]);
  assert.equal(mUsd.get("C2")!.displayNet, 0);
});

test("filterAndSortParties filters by kind, status, group, hideZero, inactive, and sorts accurately", () => {
  const m = computePartyMetrics(PARTIES, ENTRIES, "2026-12-23", "ALL");
  const extras = { C1: { groupName: "عملاء آجل" }, S1: { groupName: "موردو ألبان" } };

  const activeCusts = filterAndSortParties(PARTIES, m, extras, {
    kind: "customer", query: "", status: "all", group: "", hideZero: false, sort: "debt-desc",
  });
  assert.deepEqual(activeCusts.map((p) => p.id), ["C1", "C2", "C3"]); // excludes inactive C4

  const hideZero = filterAndSortParties(PARTIES, m, extras, {
    kind: "customer", query: "", status: "all", group: "", hideZero: true, sort: "recent",
  });
  assert.deepEqual(hideZero.map((p) => p.id), ["C1", "C2"]); // C1 most recent (Dec 20)

  const byGroup = filterAndSortParties(PARTIES, m, extras, {
    kind: "all", query: "", status: "all", group: "موردو ألبان", hideZero: false, sort: "alpha",
  });
  assert.deepEqual(byGroup.map((p) => p.id), ["S1"]);

  const creditOnly = filterAndSortParties(PARTIES, m, extras, {
    kind: "all", query: "", status: "credit", group: "", hideZero: false, sort: "alpha",
  });
  assert.deepEqual(creditOnly.map((p) => p.id), ["S1"]);

  const totals = summarizePartyTotals(
    filterAndSortParties(PARTIES, m, extras, { kind: "all", query: "", status: "all", group: "", hideZero: false, sort: "alpha" }),
    m,
  );
  assert.equal(totals.totalDebit, 2560); // 1960 + 600
  assert.equal(totals.totalCredit, 1400);
  assert.equal(totals.netBalance, 1160);
});
