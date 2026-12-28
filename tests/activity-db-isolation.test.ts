import assert from "node:assert/strict";
import test from "node:test";
import {
  activityDbScopeId,
  activitySqliteFilename,
  activityStorageKey,
  parseActivityDbScopeId,
} from "../src/lib/activity-isolation";
import {
  createEmptySqliteDb,
  populateSqliteDatabase,
  runReadOnlyQuery,
} from "../src/lib/sqlite-db";
import type { LocalSnapshot } from "../src/lib/local-store";

function makeMemoryStorage(initial: Record<string, string>) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return map.has(key) ? map.get(key)! : null;
    },
  };
}

function makeMinimalSnapshot(opts: {
  companyName: string;
  items: LocalSnapshot["items"];
  parties: LocalSnapshot["parties"];
  entries: LocalSnapshot["entries"];
}): LocalSnapshot {
  return {
    version: 1,
    updatedAt: "2026-12-27T07:00:00Z",
    displayCur: "YER",
    rates: { YER: 1, SAR: 530, USD: 2000 },
    company: {
      name: opts.companyName,
      activity: "",
      baseCurrency: "YER",
      phone: "",
      address: "",
      taxNumber: "",
      fiscalYearStart: "2026-01-01",
    },
    items: opts.items,
    parties: opts.parties,
    entries: opts.entries,
    warehouses: [{ id: "WH-1", name: "المستودع الرئيسي", location: "صنعاء", active: true }],
    accounts: [
      { code: "1101", name: "الصندوق", type: "asset", leaf: true },
      { code: "4101", name: "المبيعات", type: "revenue", leaf: true },
    ],
    branches: [],
    costCenters: [],
    localUsers: [],
    employees: [],
    payrollRuns: [],
    fixedAssets: [],
    posShifts: [],
    boms: [],
    productionOrders: [],
  } as unknown as LocalSnapshot;
}

test("activityDbScopeId keeps bare companyId for general_trade and isolates every other activity", () => {
  assert.equal(activityDbScopeId("primary", "general_trade"), "primary");
  assert.equal(activityDbScopeId("primary", undefined), "primary");
  assert.equal(activityDbScopeId("primary", "pharmacy"), "primary__act__pharmacy");
  assert.equal(activityDbScopeId("co-2", "dental_clinic"), "co-2__act__dental_clinic");
  // Idempotent if called with an already-scoped ID
  assert.equal(activityDbScopeId("primary__act__pharmacy", "restaurant"), "primary__act__restaurant");
  assert.equal(activityDbScopeId("primary__act__pharmacy", "general_trade"), "primary");
});

test("parseActivityDbScopeId splits real company ID and activity ID deterministically", () => {
  assert.deepEqual(parseActivityDbScopeId("primary"), {
    companyId: "primary",
    activityId: "general_trade",
  });
  assert.deepEqual(parseActivityDbScopeId("primary__act__pharmacy"), {
    companyId: "primary",
    activityId: "pharmacy",
  });
  assert.deepEqual(parseActivityDbScopeId("co-99__act__medical_center"), {
    companyId: "co-99",
    activityId: "medical_center",
  });
});

test("activitySqliteFilename produces clean isolated filenames per activity", () => {
  assert.equal(activitySqliteFilename("primary", "general_trade"), "mizan_general_trade.db");
  assert.equal(activitySqliteFilename("primary", "pharmacy"), "mizan_pharmacy.db");
  assert.equal(activitySqliteFilename("co-2", "bakery"), "mizan_co-2_bakery.db");
  assert.equal(activitySqliteFilename("primary__act__pharmacy", "dental_clinic"), "mizan_dental_clinic.db");
});

test("populateSqliteDatabase strictly isolates items, parties, entries, and activity-scoped storage between two activities in the same company", async () => {
  const db = await createEmptySqliteDb();
  try {
    const gtScope = activityDbScopeId("primary", "general_trade");
    const phScope = activityDbScopeId("primary", "pharmacy");

    const storage = makeMemoryStorage({
      // Simulate user currently switched to pharmacy in the shared profile registry
      "mizan-business-profile:primary": JSON.stringify({
        profileId: "pharmacy",
        configured: true,
        featureOverrides: { expiryDates: true },
        labelOverrides: { items: "الأدوية" },
      }),
      // general_trade scoped metadata (legacy bare + scoped)
      [activityStorageKey("mizan-item-categories", gtScope, "general_trade")]: JSON.stringify(["مواد غذائية"]),
      [activityStorageKey("mizan-unit-catalog", gtScope, "general_trade")]: JSON.stringify(["كرتون"]),
      [activityStorageKey("mizan-pos-parked", gtScope, "general_trade")]: JSON.stringify([{ id: "PK-GT", label: "سلة تجارة" }]),
      // pharmacy scoped metadata
      [activityStorageKey("mizan-item-categories", phScope, "pharmacy")]: JSON.stringify(["مضادات حيوية"]),
      [activityStorageKey("mizan-unit-catalog", phScope, "pharmacy")]: JSON.stringify(["شريط", "علبة"]),
      [activityStorageKey("mizan-pos-parked", phScope, "pharmacy")]: JSON.stringify([{ id: "PK-PH", label: "وصفة صيدلية" }]),
    });

    populateSqliteDatabase(db, {
      storage,
      companies: [
        {
          id: gtScope,
          name: "شركة الأمل",
          baseCurrency: "YER",
          createdAt: "2026-01-01T00:00:00Z",
          snapshot: makeMinimalSnapshot({
            companyName: "شركة الأمل - تجارة",
            items: [
              { code: "GT-1", barcode: "1001", name: "أرز بسمتي", unit: "كرتون", cost: 10, price: 15, stock: 20, reorder: 5, sold: 0, prevSold: 0, activityId: "general_trade" },
            ],
            parties: [
              { id: "C-GT", name: "تاجر جملة", kind: "customer", limit: 1000, city: "صنعاء", phone: "770000001" },
            ],
            entries: [
              {
                id: "JE-GT-1", no: "0001", date: "2026-12-01", type: "sale", status: "posted", cur: "YER", rate: 1,
                desc: "مبيعات تجارة عامة", auto: true, user: "مدير",
                lines: [{ acc: "1101", dr: 15, cr: 0 }, { acc: "4101", dr: 0, cr: 15 }],
              },
            ],
          }),
        },
        {
          id: phScope,
          name: "شركة الأمل",
          baseCurrency: "YER",
          createdAt: "2026-01-01T00:00:00Z",
          snapshot: makeMinimalSnapshot({
            companyName: "شركة الأمل - صيدلية",
            items: [
              { code: "PH-1", barcode: "2001", name: "أموكسيسيلين 500", unit: "علبة", cost: 5, price: 9, stock: 50, reorder: 10, sold: 0, prevSold: 0, activityId: "pharmacy" },
              { code: "PH-2", barcode: "2002", name: "باراسيتامول", unit: "شريط", cost: 1, price: 2, stock: 100, reorder: 20, sold: 0, prevSold: 0, activityId: "pharmacy" },
            ],
            parties: [
              { id: "C-PH", name: "مستشفى النور", kind: "customer", limit: 5000, city: "عدن", phone: "770000002" },
            ],
            entries: [
              {
                id: "JE-PH-1", no: "0001", date: "2026-12-02", type: "sale", status: "posted", cur: "YER", rate: 1,
                desc: "مبيعات دواء", auto: true, user: "صيدلي",
                lines: [{ acc: "1101", dr: 9, cr: 0 }, { acc: "4101", dr: 0, cr: 9 }],
              },
            ],
          }),
        },
      ],
    });

    // Companies keep their own pinned profile_id and overrides do NOT leak from pharmacy into general_trade
    const compRows = runReadOnlyQuery(
      db,
      `SELECT id, profile_id, profile_overrides_json FROM companies ORDER BY id`,
    );
    assert.deepEqual(compRows.rows.map((r) => [r[0], r[1], r[2] !== null]), [
      ["primary", "general_trade", false],
      ["primary__act__pharmacy", "pharmacy", true],
    ]);

    // Zero cross-activity item leakage
    const gtItems = runReadOnlyQuery(db, `SELECT code FROM items WHERE company_id = 'primary'`);
    assert.deepEqual(gtItems.rows.map((r) => r[0]), ["GT-1"]);
    const phItems = runReadOnlyQuery(db, `SELECT code FROM items WHERE company_id = 'primary__act__pharmacy' ORDER BY code`);
    assert.deepEqual(phItems.rows.map((r) => r[0]), ["PH-1", "PH-2"]);

    // Zero cross-activity party and entry leakage
    const gtParties = runReadOnlyQuery(db, `SELECT id FROM parties WHERE company_id = 'primary'`);
    assert.deepEqual(gtParties.rows.map((r) => r[0]), ["C-GT"]);
    const phParties = runReadOnlyQuery(db, `SELECT id FROM parties WHERE company_id = 'primary__act__pharmacy'`);
    assert.deepEqual(phParties.rows.map((r) => r[0]), ["C-PH"]);

    const gtEntries = runReadOnlyQuery(db, `SELECT id FROM journal_entries WHERE company_id = 'primary'`);
    assert.deepEqual(gtEntries.rows.map((r) => r[0]), ["JE-GT-1"]);
    const phEntries = runReadOnlyQuery(db, `SELECT id FROM journal_entries WHERE company_id = 'primary__act__pharmacy'`);
    assert.deepEqual(phEntries.rows.map((r) => r[0]), ["JE-PH-1"]);

    // Activity-scoped localStorage tables hydrate strictly per scope
    const gtCats = runReadOnlyQuery(db, `SELECT name FROM item_categories WHERE company_id = 'primary'`);
    assert.deepEqual(gtCats.rows.map((r) => r[0]), ["مواد غذائية"]);
    const phCats = runReadOnlyQuery(db, `SELECT name FROM item_categories WHERE company_id = 'primary__act__pharmacy'`);
    assert.deepEqual(phCats.rows.map((r) => r[0]), ["مضادات حيوية"]);

    const phUnits = runReadOnlyQuery(db, `SELECT unit_name FROM unit_catalog WHERE company_id = 'primary__act__pharmacy' ORDER BY unit_name`);
    assert.deepEqual(phUnits.rows.map((r) => r[0]), ["شريط", "علبة"]);

    const gtParked = runReadOnlyQuery(db, `SELECT id FROM pos_parked_carts WHERE company_id = 'primary'`);
    assert.deepEqual(gtParked.rows.map((r) => r[0]), ["PK-GT"]);
    const phParked = runReadOnlyQuery(db, `SELECT id FROM pos_parked_carts WHERE company_id = 'primary__act__pharmacy'`);
    assert.deepEqual(phParked.rows.map((r) => r[0]), ["PK-PH"]);
  } finally {
    db.close();
  }
});

test("standalone per-activity SQLite export contains zero records from other activities", async () => {
  const db = await createEmptySqliteDb();
  try {
    const phScope = activityDbScopeId("primary", "pharmacy");
    populateSqliteDatabase(db, {
      storage: makeMemoryStorage({
        "mizan-business-profile:primary": JSON.stringify({ profileId: "pharmacy", configured: true }),
      }),
      companies: [
        {
          id: phScope,
          name: "صيدلية الشفاء",
          baseCurrency: "YER",
          createdAt: "2026-01-01T00:00:00Z",
          snapshot: makeMinimalSnapshot({
            companyName: "صيدلية الشفاء",
            items: [
              { code: "RX-9", barcode: "9009", name: "إنسولين", unit: "عبوة", cost: 40, price: 55, stock: 12, reorder: 3, sold: 0, prevSold: 0, activityId: "pharmacy" },
            ],
            parties: [],
            entries: [],
          }),
        },
      ],
    });

    const companiesCount = runReadOnlyQuery(db, `SELECT COUNT(*) FROM companies`).rows[0][0];
    assert.equal(companiesCount, 1);
    const items = runReadOnlyQuery(db, `SELECT company_id, code, activity_id FROM items`);
    assert.deepEqual(items.rows, [["primary__act__pharmacy", "RX-9", "pharmacy"]]);
    const otherRows = runReadOnlyQuery(db, `SELECT COUNT(*) FROM items WHERE company_id != 'primary__act__pharmacy'`).rows[0][0];
    assert.equal(otherRows, 0);
  } finally {
    db.close();
  }
});
