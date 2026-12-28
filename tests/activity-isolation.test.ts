import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LEGACY_DEFAULT_ACTIVITY_ID,
  activityStorageKey,
  countHiddenOtherActivityItems,
  filterItemMetaForItems,
  filterItemsByActivity,
  isItemInActivity,
  resolveItemActivityId,
} from "../src/lib/activity-isolation";
import type { Item } from "../src/lib/demo-data";
import { exportItemsCsv, type ItemExtendedMeta } from "../src/lib/items-pos-store";
import { validateItemCsv } from "../src/lib/batch3-erp";

const makeItem = (code: string, name: string, activityId?: string): Item => ({
  code,
  barcode: `628100000${code.replace(/\D/g, "").padStart(4, "0")}`,
  name,
  unit: "قطعة",
  cost: 10,
  price: 15,
  stock: 5,
  reorder: 1,
  sold: 0,
  prevSold: 0,
  active: true,
  ...(activityId ? { activityId } : {}),
});

describe("activity-isolation — strict per-activity item & catalog separation", () => {
  it("confines untagged legacy items strictly to general_trade", () => {
    const legacy = makeItem("P001", "أرز بسمتي 5 كجم");
    assert.equal(resolveItemActivityId(legacy, undefined), LEGACY_DEFAULT_ACTIVITY_ID);
    assert.equal(isItemInActivity(legacy, undefined, "general_trade"), true);
    assert.equal(isItemInActivity(legacy, undefined, "auto_parts"), false);
    assert.equal(isItemInActivity(legacy, undefined, "pharmacy"), false);
    assert.equal(isItemInActivity(legacy, undefined, "restaurant"), false);
    assert.equal(isItemInActivity(legacy, undefined, "clinic"), false);
  });

  it("never leaks items across activities when filtering by activityId", () => {
    const items: Item[] = [
      makeItem("G1", "سكر أبيض"), // legacy untagged -> general_trade
      makeItem("A1", "فحمات فرامل هايلكس", "auto_parts"),
      makeItem("A2", "فلتر زيت تويوتا"), // tagged via meta.activityId below
      makeItem("P1", "باراسيتامول 500", "pharmacy"),
      makeItem("R1", "برجر لحم مشوي", "restaurant"),
      makeItem("C1", "كشفية باطنية", "clinic"),
    ];
    const meta: Record<string, ItemExtendedMeta> = {
      A2: { activityId: "auto_parts", category: "محرك وفلاتر" },
      P1: { activityId: "pharmacy", category: "مسكنات" },
      R1: { activityId: "restaurant", category: "مشويات" },
      C1: { activityId: "clinic", category: "كشفيات" },
    };

    assert.deepEqual(
      filterItemsByActivity(items, meta, "general_trade").map((i) => i.code),
      ["G1"],
    );
    assert.deepEqual(
      filterItemsByActivity(items, meta, "auto_parts").map((i) => i.code),
      ["A1", "A2"],
    );
    assert.deepEqual(
      filterItemsByActivity(items, meta, "pharmacy").map((i) => i.code),
      ["P1"],
    );
    assert.deepEqual(
      filterItemsByActivity(items, meta, "restaurant").map((i) => i.code),
      ["R1"],
    );
    assert.deepEqual(
      filterItemsByActivity(items, meta, "clinic").map((i) => i.code),
      ["C1"],
    );
    // Empty brand-new activity shows zero items from any other section
    assert.deepEqual(filterItemsByActivity(items, meta, "clothing_shoes"), []);
    assert.equal(countHiddenOtherActivityItems(items, meta, "clothing_shoes"), 6);
    assert.equal(countHiddenOtherActivityItems(items, meta, "auto_parts"), 4);

    // Filtered metadata excludes other activities
    const autoItems = filterItemsByActivity(items, meta, "auto_parts");
    const autoMeta = filterItemMetaForItems(meta, autoItems);
    assert.deepEqual(Object.keys(autoMeta), ["A2"]);
  });

  it("prefers item.activityId over stale meta.activityId", () => {
    const item = makeItem("X1", "صنف منسوب", "pharmacy");
    assert.equal(resolveItemActivityId(item, { activityId: "auto_parts" }), "pharmacy");
  });

  it("builds isolated localStorage keys per company and activity", () => {
    assert.equal(
      activityStorageKey("mizan-item-categories", "primary", "auto_parts"),
      "mizan-item-categories:primary:auto_parts",
    );
    assert.equal(
      activityStorageKey("mizan-item-categories", "primary", "pharmacy"),
      "mizan-item-categories:primary:pharmacy",
    );
    assert.notEqual(
      activityStorageKey("mizan-pos-parked", "primary", "restaurant"),
      activityStorageKey("mizan-pos-parked", "primary", "clinic"),
    );
    // Backward compatibility when activityId is omitted
    assert.equal(
      activityStorageKey("mizan-item-categories", "primary"),
      "mizan-item-categories:primary",
    );
  });

  it("scopes CSV import barcodes per activity while keeping item codes unique company-wide", () => {
    const existing: Item[] = [
      { ...makeItem("P1", "دواء مسكن", "pharmacy"), barcode: "6281111111111" },
      { ...makeItem("A1", "فلتر زيت"), barcode: "6282222222222" }, // meta tagged as auto_parts
    ];
    const csv = [
      "code,name,unit,cost,price,reorder,barcode,activityId",
      "A2,قطعة برقم مشترك,قطعة,50,80,2,6281111111111,auto_parts", // same barcode as pharmacy -> allowed
      "P2,دواء مكرر باركود,علبة,10,15,1,6281111111111,pharmacy", // same barcode in pharmacy -> rejected
      "P3,دواء افتراضي للنشاط,علبة,20,30,1,6283333333333,", // omitted -> uses activeActivityId
      "P1,رمز مكرر عالمياً,قطعة,1,2,0,6284444444444,restaurant", // duplicate code globally -> rejected
      "A3,تعارض مع ميتا,قطعة,10,15,1,6282222222222,auto_parts", // conflicts with meta-tagged auto_parts barcode -> rejected
    ].join("\n");

    const res = validateItemCsv(csv, existing, {
      activeActivityId: "clinic",
      itemMeta: { A1: { activityId: "auto_parts" } },
    });

    assert.deepEqual(
      res.validRows.map((r) => ({ code: r.code, activityId: r.activityId })),
      [
        { code: "A2", activityId: "auto_parts" },
        { code: "P3", activityId: "clinic" },
      ],
    );
    assert.equal(res.errors.length, 3);
  });

  it("exports resolved activityId column in exportItemsCsv", () => {
    const items: Item[] = [
      makeItem("G1", "سكر"), // untagged -> general_trade
      makeItem("P1", "باراسيتامول", "pharmacy"),
      makeItem("A1", "فلتر"), // via meta
    ];
    const csv = exportItemsCsv(
      items,
      { A1: { activityId: "auto_parts" } },
      { G1: 5, P1: 10, A1: 3 },
    );
    assert.ok(csv.includes("النشاط"));
    assert.ok(csv.includes(",general_trade,"));
    assert.ok(csv.includes(",pharmacy,"));
    assert.ok(csv.includes(",auto_parts,"));
  });
});
