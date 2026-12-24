import test from "node:test";
import assert from "node:assert/strict";
import { buildPartyLedger, getPresetRange } from "../src/lib/party-ledger-utils";
import type { JEntry, Party } from "../src/lib/demo-data";

const CUSTOMER: Party = {
  id: "C1",
  name: "متجر النور",
  kind: "customer",
  city: "صنعاء",
  phone: "777111222",
  cur: "YER",
  active: true,
};

const ENTRIES: JEntry[] = [
  {
    id: "E1", no: "SI-001", date: "2026-11-15", desc: "فاتورة قديمة", type: "sales", cur: "YER", rate: 1,
    status: "posted", auto: true, user: "u",
    lines: [{ acc: "1121", dr: 1000, cr: 0, party: "C1" }, { acc: "4101", dr: 0, cr: 1000 }],
  },
  {
    id: "E2", no: "RV-001", date: "2026-12-05", desc: "سند قبض نقدي", type: "receipt", cur: "YER", rate: 1,
    status: "posted", auto: true, user: "u",
    lines: [{ acc: "1101", dr: 400, cr: 0 }, { acc: "1121", dr: 0, cr: 400, party: "C1" }],
  },
  {
    id: "E3", no: "SI-002", date: "2026-12-12", desc: "مبيعات دولار", type: "sales", cur: "USD", rate: 530,
    status: "posted", auto: true, user: "u",
    lines: [{ acc: "1121", dr: 10, cr: 0, party: "C1" }, { acc: "4101", dr: 0, cr: 10 }],
  },
];

test("getPresetRange computes month, year, and all ranges accurately", () => {
  assert.deepEqual(getPresetRange("month", "2026-12-23"), { from: "2026-12-01", to: "2026-12-23" });
  assert.deepEqual(getPresetRange("year", "2026-12-23"), { from: "2026-01-01", to: "2026-12-23" });
  assert.deepEqual(getPresetRange("all", "2026-12-23"), { from: "", to: "" });
});

test("buildPartyLedger handles opening balance toggle, currency filter, running balance, and search", () => {
  // With opening balance enabled & ALL currencies
  const resAll = buildPartyLedger(CUSTOMER, ENTRIES, {
    currency: "ALL", from: "2026-12-01", to: "2026-12-31", includeOpening: true, search: "",
  });
  assert.equal(resAll.opening, 1000);
  assert.equal(resAll.rows.length, 2);
  assert.equal(resAll.rows[0].runningBalance, 600); // 1000 - 400
  assert.equal(resAll.rows[1].runningBalance, 5900); // 600 + 10*530
  assert.equal(resAll.totalDebit, 5300);
  assert.equal(resAll.totalCredit, 400);
  assert.equal(resAll.closing, 5900);
  assert.equal(resAll.closingDir, "debit");
  assert.deepEqual(resAll.availableCurrencies.sort(), ["USD", "YER"]);

  // Opening balance disabled
  const noOpen = buildPartyLedger(CUSTOMER, ENTRIES, {
    currency: "YER", from: "2026-12-01", to: "2026-12-31", includeOpening: false, search: "",
  });
  assert.equal(noOpen.opening, 0);
  assert.equal(noOpen.rows.length, 1);
  assert.equal(noOpen.rows[0].runningBalance, -400);
  assert.equal(noOpen.closingDir, "credit"); // له

  // Search inside period by entry number
  const searched = buildPartyLedger(CUSTOMER, ENTRIES, {
    currency: "ALL", from: "", to: "", includeOpening: true, search: "RV-001",
  });
  assert.equal(searched.rows.length, 1);
  assert.equal(searched.rows[0].no, "RV-001");
});
