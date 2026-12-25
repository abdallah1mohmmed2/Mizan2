import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ITEM_CATEGORIES, ean13CheckDigit, exportItemsCsv, findItemByBarcodeOrUnit, formatStockInAltUnits,
  generateBarcode, getAllowedCategoryOptions, getItemMovements, normalizeCategoryList,
  validateAltUnit, validateNewCategory, validateRemoveCategory,
} from "../src/lib/items-pos-store";
import { buildPosCheckoutPlan } from "../src/lib/batch3-erp";
import type { Item, JEntry, Warehouse } from "../src/lib/demo-data";

const WH: Warehouse[] = [
  { id: "WH-1", name: "رئيسي", location: "", active: true },
  { id: "WH-2", name: "فرعي", location: "", active: true },
];

const ITEM: Item = {
  code: "IT-1",
  barcode: "2000000000018",
  name: "سكر",
  unit: "كيس",
  cost: 50,
  price: 100,
  stock: 10,
  reorder: 2,
  sold: 0,
  prevSold: 0,
  active: true,
};

test("generateBarcode produces unique 13-digit EAN barcodes with valid check digits", () => {
  const bc1 = generateBarcode([], 1);
  assert.equal(bc1.length, 13);
  assert.equal(bc1[12], ean13CheckDigit(bc1.slice(0, 12)));
  const bc2 = generateBarcode([bc1], 1);
  assert.notEqual(bc2, bc1);
  assert.equal(bc2[12], ean13CheckDigit(bc2.slice(0, 12)));
});

test("getItemMovements builds chronological running balance across purchases, sales, and transfers", () => {
  const entries: JEntry[] = [
    {
      id: "E1", no: "PI-1", date: "2026-05-01", desc: "شراء", type: "purchase", cur: "YER", rate: 1,
      status: "posted", auto: true, user: "u", lines: [],
      document: { kind: "purchase", partyId: "S1", partyName: "مورد", paidAmount: 0, dueAmount: 250, warehouseId: "WH-1", lines: [{ itemCode: "IT-1", itemName: "سكر", unit: "كيس", quantity: 5, unitPrice: 50, lineTotal: 250 }] },
    },
    {
      id: "E2", no: "SI-1", date: "2026-05-02", desc: "بيع", type: "sales", cur: "YER", rate: 1,
      status: "posted", auto: true, user: "u", lines: [],
      document: { kind: "sale", partyId: "C1", partyName: "عميل", paidAmount: 300, dueAmount: 0, warehouseId: "WH-1", lines: [{ itemCode: "IT-1", itemName: "سكر", unit: "كيس", quantity: 3, unitPrice: 100, lineTotal: 300 }] },
    },
  ];
  const rows = getItemMovements(entries, ITEM, WH, "WH-1");
  assert.equal(rows.length, 3);
  assert.equal(rows[0].runningBalance, 10);
  assert.equal(rows[1].runningBalance, 15);
  assert.equal(rows[2].runningBalance, 12);
});

test("exportItemsCsv emits UTF-8 BOM and escaped Arabic headers", () => {
  const csv = exportItemsCsv([ITEM], { "IT-1": { category: "مواد غذائية", wholesalePrice: 85 } }, { "IT-1": 10 });
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("مواد غذائية"));
  assert.ok(csv.includes("85"));
});

test("buildPosCheckoutPlan handles line discounts and balanced split payments (cash + bank + credit)", () => {
  const res = buildPosCheckoutPlan({
    cart: [{ itemCode: "IT-1", quantity: 2, unitPrice: 100, lineDiscount: 10 }],
    items: [ITEM],
    entries: [],
    warehouses: WH,
    warehouseId: "WH-1",
    discount: 10,
    taxRate: 10,
    paymentMode: "split",
    settlementAccount: "1101",
    partyId: "C1",
    split: { cash: 100, bank: 50, credit: 48, bankAccount: "1111" },
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.plan.subtotal, 200);
  assert.equal(res.plan.discount, 20);
  assert.equal(res.plan.taxable, 180);
  assert.equal(res.plan.taxAmount, 18);
  assert.equal(res.plan.total, 198);
  const dr = res.plan.entryLines.reduce((s, l) => s + l.dr, 0);
  const cr = res.plan.entryLines.reduce((s, l) => s + l.cr, 0);
  assert.equal(dr, cr);

  const bad = buildPosCheckoutPlan({
    cart: [{ itemCode: "IT-1", quantity: 1, unitPrice: 100 }],
    items: [ITEM],
    entries: [],
    warehouses: WH,
    warehouseId: "WH-1",
    discount: 0,
    taxRate: 0,
    paymentMode: "split",
    settlementAccount: "1101",
    split: { cash: 50, bank: 20, credit: 0, bankAccount: "1111" },
  });
  assert.equal(bad.ok, false);
});

test("validateAltUnit enforces unique names, base-unit collision, valid factor, and unique barcodes", () => {
  const existing = [{ name: "درزن", factor: 12, price: 1100, barcode: "2000000000124" }];
  assert.equal(validateAltUnit({ name: "قطعة", factor: 2, price: 10 }, "قطعة", existing, []).ok, false);
  assert.equal(validateAltUnit({ name: "درزن", factor: 12, price: 100 }, "قطعة", existing, []).ok, false);
  assert.equal(validateAltUnit({ name: "كرتون", factor: 1, price: 100 }, "قطعة", existing, []).ok, false);
  assert.equal(validateAltUnit({ name: "كرتون", factor: 0, price: 100 }, "قطعة", existing, []).ok, false);
  assert.equal(validateAltUnit({ name: "كرتون", factor: 24, price: 200, barcode: "2000000000124" }, "قطعة", existing, []).ok, false);
  assert.equal(validateAltUnit({ name: "كرتون", factor: 24, price: 200, barcode: "2000000000999" }, "قطعة", existing, ["2000000000999"]).ok, false);
  const ok = validateAltUnit({ name: " كرتون ", factor: 24, price: 100, barcode: "2000000000247", cost: 80, isDefaultSale: true }, "قطعة", existing, []);
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.clean.name, "كرتون");
  assert.equal(ok.clean.barcode, "2000000000247");
  assert.equal(ok.clean.isDefaultSale, true);
  // Editing existing unit with same name & barcode should succeed
  assert.equal(validateAltUnit(existing[0], "قطعة", existing, [], 0).ok, true);
});

test("findItemByBarcodeOrUnit matches base barcode or alternate unit barcode", () => {
  const itemWithAlt: Item = {
    ...ITEM,
    altUnits: [{ name: "كرتون", factor: 24, price: 2000, barcode: "2000000000247" }],
  };
  const direct = findItemByBarcodeOrUnit([itemWithAlt], {}, itemWithAlt.barcode);
  assert.equal(direct?.item.code, "IT-1");
  assert.equal(direct?.altUnit, undefined);
  const byAlt = findItemByBarcodeOrUnit([itemWithAlt], {}, "2000000000247");
  assert.equal(byAlt?.item.code, "IT-1");
  assert.equal(byAlt?.altUnit?.name, "كرتون");
  assert.equal(byAlt?.altUnit?.factor, 24);
  assert.equal(findItemByBarcodeOrUnit([itemWithAlt], {}, "NOPE"), null);
});

test("formatStockInAltUnits converts base quantities into largest alternate unit + remainder", () => {
  assert.equal(formatStockInAltUnits(50, "قطعة", [{ name: "كرتون", factor: 24, price: 100 }]), "2 كرتون + 2 قطعة");
  assert.equal(formatStockInAltUnits(48, "قطعة", [{ name: "كرتون", factor: 24, price: 100 }]), "2 كرتون");
  assert.equal(formatStockInAltUnits(5, "قطعة", [{ name: "كرتون", factor: 24, price: 100 }]), "5 قطعة");
});

test("buildPosCheckoutPlan preserves exact carton price with zero rounding drift", () => {
  const stockedItem: Item = { ...ITEM, unit: "قطعة", stock: 30, cost: 3, price: 5 };
  const res = buildPosCheckoutPlan({
    cart: [{ itemCode: "IT-1", quantity: 24, unitPrice: 100, displayUnit: "كرتون", unitFactor: 24, displayQty: 1 }],
    items: [stockedItem],
    entries: [],
    warehouses: WH,
    warehouseId: "WH-1",
    discount: 0,
    taxRate: 0,
    paymentMode: "cash",
    settlementAccount: "1101",
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.plan.subtotal, 100);
  assert.equal(res.plan.total, 100);
  assert.equal(res.plan.documentLines[0].quantity, 24);
  assert.equal(res.plan.documentLines[0].lineTotal, 100);
  assert.equal(res.plan.documentLines[0].displayUnit, "كرتون");
  assert.equal(res.plan.documentLines[0].displayQty, 1);
  assert.equal(res.plan.costTotal, 72);
});

test("exportItemsCsv includes alternate units column", () => {
  const itemWithAlt: Item = {
    ...ITEM,
    altUnits: [{ name: "كرتون", factor: 24, price: 2200, barcode: "2000000000247" }],
  };
  const csv = exportItemsCsv([itemWithAlt], {}, { "IT-1": 24 });
  assert.ok(csv.includes("وحدات إضافية"));
  assert.ok(csv.includes("كرتون×24@2200[2000000000247]"));
});

test("category catalog helpers normalize, validate duplicates, guard last category, and keep legacy options", () => {
  assert.ok(DEFAULT_ITEM_CATEGORIES.includes("عام"));
  assert.deepEqual(normalizeCategoryList([" مواد غذائية ", "مشروبات", "مواد غذائية", ""]), ["مواد غذائية", "مشروبات"]);
  assert.equal(validateNewCategory("", DEFAULT_ITEM_CATEGORIES).ok, false);
  assert.equal(validateNewCategory(" مشروبات ", DEFAULT_ITEM_CATEGORIES).ok, false);
  assert.equal(validateNewCategory("ا".repeat(41), DEFAULT_ITEM_CATEGORIES).ok, false);
  const added = validateNewCategory(" ألبان ", DEFAULT_ITEM_CATEGORIES);
  assert.equal(added.ok, true);
  if (added.ok) assert.equal(added.clean, "ألبان");

  assert.equal(validateRemoveCategory("عام", ["عام"]).ok, false);
  const removed = validateRemoveCategory("مشروبات", ["عام", "مشروبات"]);
  assert.equal(removed.ok, true);
  if (removed.ok) assert.deepEqual(removed.next, ["عام"]);

  assert.deepEqual(getAllowedCategoryOptions(["عام", "مشروبات"], "مشروبات"), ["عام", "مشروبات"]);
  assert.deepEqual(getAllowedCategoryOptions(["عام", "مشروبات"], "فئة قديمة"), ["عام", "مشروبات", "فئة قديمة"]);
});
