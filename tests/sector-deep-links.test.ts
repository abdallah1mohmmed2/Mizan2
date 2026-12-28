import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateEntry } from "../src/lib/accounting";
import {
  buildKitchenTicketPayload,
  buildPosTradeInEntry,
  buildProgressMaterialDeductionEntry,
  buildRecipeDeductionEntry,
  buildSeasonalDeferredReceiptEntry,
  buildSoldTechDeviceRecords,
  buildStationStockAdjustmentEntry,
  buildVanTransferEntry,
  buildVanWarehouseName,
  computeCertificateMaterialTotal,
  computePosExchangeNet,
  computeRecipeIngredientsForSale,
  deductSoldFashionVariants,
  findMatchingCustomerPartyId,
  getAgriSafetyAlert,
  resolveRealItemCost,
  validateCartSerials,
} from "../src/lib/sector-deep-links";
import type { BillOfMaterial, Item } from "../src/lib/demo-data";

describe("Sector deep-links pure engine (all 10 sectors)", () => {
  it("computes recipe BOM ingredients and builds balanced deduction entry for hospitality POS sales", () => {
    const items: Item[] = [
      { code: "MEAL-1", name: "برجر دجاج", unit: "وجبة", cost: 1000, price: 2500, qty: 0, barcode: "1", sold: 0, prevSold: 0 },
      { code: "RAW-BREAD", name: "خبز برجر", unit: "حبة", cost: 150, price: 0, qty: 50, barcode: "2", sold: 0, prevSold: 0 },
      { code: "RAW-CHICK", name: "صدر دجاج", unit: "كجم", cost: 2000, price: 0, qty: 20, barcode: "3", sold: 0, prevSold: 0 },
    ];
    const boms: BillOfMaterial[] = [
      {
        id: "BOM-1",
        code: "BOM-BRG",
        name: "وصفة برجر",
        finishedItemCode: "MEAL-1",
        outputQty: 1,
        overheadCost: 0,
        active: true,
        components: [
          { itemCode: "RAW-BREAD", quantity: 1 },
          { itemCode: "RAW-CHICK", quantity: 0.25 },
        ],
      },
    ];
    const ingredients = computeRecipeIngredientsForSale([{ itemCode: "MEAL-1", quantity: 4 }], boms, items);
    assert.equal(ingredients.length, 2);
    assert.equal(ingredients.find((i) => i.itemCode === "RAW-BREAD")?.totalCost, 600);
    assert.equal(ingredients.find((i) => i.itemCode === "RAW-CHICK")?.totalCost, 2000);

    const entry = buildRecipeDeductionEntry({ date: "2026-12-26", entryNo: "JV-10", ingredients, cur: "YER", rate: 1 });
    assert.ok(entry);
    assert.deepEqual(validateEntry(entry, "post"), []);
  });

  it("builds a price-free Kitchen Ticket (KOT) payload without totals or prices", () => {
    const kot = buildKitchenTicketPayload({
      entryId: "e1",
      entryNo: "POS-55",
      date: "2026-12-26",
      timestamp: "19:30",
      customerName: "طاولة 4",
      paymentSummary: "نقدي",
      subtotal: 5000,
      discount: 0,
      taxAmount: 0,
      taxRate: 0,
      total: 5000,
      paidAmount: 5000,
      changeDue: 0,
      contextSummary: "صالة · طاولة 4",
      orderNote: "بدون بصل",
      items: [{ itemCode: "M1", name: "شاورما", unit: "وجبة", quantity: 2, unitPrice: 2500, lineTotal: 5000 }],
    });
    assert.equal(kot.ticketNo, "KOT-POS-55");
    assert.equal(kot.items[0].name, "شاورما");
    assert.equal(kot.items[0].quantity, 2);
    assert.equal("total" in kot, false);
    assert.equal("unitPrice" in kot.items[0], false);
  });

  it("builds balanced inventory movement entries for stations (scrap, warranty, shortage, surplus, gas)", () => {
    for (const kind of ["fuel_shortage", "fuel_surplus", "solar_scrap", "warranty_replace", "gas_exchange"] as const) {
      const entry = buildStationStockAdjustmentEntry({
        kind,
        date: "2026-12-26",
        refNo: "REF-1",
        label: "اختبار",
        qty: 2,
        unitCost: 15000,
        cur: kind === "solar_scrap" ? "SAR" : "YER",
        rate: kind === "solar_scrap" ? 530 : 1,
      });
      assert.ok(entry);
      assert.deepEqual(validateEntry(entry, "post"), []);
    }
  });

  it("builds balanced progress certificate material deduction & seasonal deferred receipt entries", () => {
    const mat = buildProgressMaterialDeductionEntry({
      date: "2026-12-26",
      refNo: "CERT-1",
      projectLabel: "برج النور",
      materials: [{ name: "إسمنت", qty: 100, unitCost: 3500 }],
      cur: "YER",
      rate: 1,
    });
    assert.equal(mat.totalCost, 350000);
    assert.ok(mat.entry);
    assert.deepEqual(validateEntry(mat.entry, "post"), []);

    const deferred = buildSeasonalDeferredReceiptEntry({
      date: "2026-12-26",
      dueDate: "2027-04-01",
      farmerName: "مزرعة الأمل",
      seasonName: "موسم القمح",
      amount: 120000,
      cur: "SAR",
      rate: 530,
    });
    assert.ok(deferred);
    assert.deepEqual(validateEntry(deferred, "post"), []);
  });

  it("flags agri expiry and PHI pre-harvest safety warnings inside POS", () => {
    assert.equal(getAgriSafetyAlert({ specs: { "تاريخ الانتهاء": "2026-12-01" } }, "2026-12-26")?.level, "danger");
    assert.equal(getAgriSafetyAlert({ specs: { "تاريخ الانتهاء": "2027-01-10" } }, "2026-12-26")?.level, "warn");
    assert.equal(getAgriSafetyAlert({ specs: { "فترة الأمان": "14 يوم" } }, "2026-12-26")?.title, "فترة أمان: 14 يوم");
    assert.equal(getAgriSafetyAlert({ specs: { "تاريخ الانتهاء": "2028-06-01" } }, "2026-12-26"), null);
  });

  it("builds virtual van warehouse names, van transfers, serial guards, trade-in entries, and exchange nets", () => {
    assert.equal(buildVanWarehouseName("أحمد", "أ 123"), "سيارة: أحمد (أ 123)");
    const tr = buildVanTransferEntry({
      date: "2026-12-26",
      transferNo: "TR-1",
      fromWarehouse: "الرئيسي",
      toWarehouse: "سيارة: أحمد",
      totalCost: 250000,
      direction: "load",
      cur: "YER",
      rate: 1,
    });
    assert.ok(tr);
    assert.deepEqual(validateEntry(tr, "post"), []);

    assert.ok(validateCartSerials([{ name: "هاتف", serialNo: "", requireSerial: true, requireImei: true }]).length > 0);
    assert.ok(validateCartSerials([{ name: "لابتوب", serialNo: "AB-12", requireSerial: true }, { name: "شاشة", serialNo: "AB-12", requireSerial: true }]).length > 0);
    assert.deepEqual(validateCartSerials([{ name: "لابتوب", serialNo: "DELL-9901", requireSerial: true }]), []);

    const ti = buildPosTradeInEntry({
      date: "2026-12-26",
      invoiceNo: "POS-99",
      deviceLabel: "iPhone 12",
      serialOrImei: "356938035643809",
      tradeInValue: 180000,
      cur: "YER",
      rate: 1,
    });
    assert.ok(ti);
    assert.deepEqual(validateEntry(ti, "post"), []);

    const ex = computePosExchangeNet({ saleSubtotal: 10000, exchangeCredit: 12000, discount: 0, taxRate: 10 });
    assert.equal(ex.netDue, 0);
    assert.equal(ex.refundToCustomer, 2000);
  });

  it("resolves real inventory item cost and totals progress certificate materials accurately", () => {
    const items: Item[] = [
      { code: "CMT-01", name: "إسمنت بورتلاند", unit: "كيس", cost: 3400, price: 4200, qty: 200, barcode: "629001", sold: 0, prevSold: 0 },
      { code: "STL-12", name: "حديد تسليح 12مم", unit: "طن", cost: 480000, price: 520000, qty: 10, barcode: "629002", sold: 0, prevSold: 0 },
    ];
    const byCode = resolveRealItemCost(items, "CMT-01", 999);
    assert.equal(byCode.source, "item");
    assert.equal(byCode.unitCost, 3400);

    const byName = resolveRealItemCost(items, "إسمنت", 999);
    assert.equal(byName.source, "item");
    assert.equal(byName.item?.code, "CMT-01");

    const fallback = resolveRealItemCost(items, "صنف خارجي غير مسجل", 2500);
    assert.equal(fallback.source, "manual");
    assert.equal(fallback.unitCost, 2500);

    const total = computeCertificateMaterialTotal([
      { name: "إسمنت بورتلاند", qty: 50, unitCost: 3400 },
      { name: "حديد تسليح 12مم", qty: 0.5, unitCost: 480000 },
      { name: "صفر", qty: 0, unitCost: 9000 },
    ]);
    assert.equal(total, 410000);
  });

  it("deducts sold fashion variants, records sold tech devices with IMEI/warranty, and matches agri farmer to customer AR party", () => {
    const res = deductSoldFashionVariants(
      [
        { id: "V1", modelCode: "M1", modelName: "ثوب", season: "صيفي", size: "M", color: "أبيض", sku: "M1-M", barcode: "BC-M", qty: 5, soldQty: 1, price: 8000, daysInStock: 10 },
        { id: "V2", modelCode: "M1", modelName: "ثوب", season: "صيفي", size: "L", color: "أسود", sku: "M1-L", barcode: "BC-L", qty: 2, soldQty: 0, price: 8500, daysInStock: 10 },
      ],
      [
        { variantId: "V1", quantity: 2 },
        { variantBarcode: "bc-l", quantity: 3 },
      ],
    );
    assert.equal(res.deductedCount, 2);
    assert.equal(res.nextVariants[0].qty, 3);
    assert.equal(res.nextVariants[0].soldQty, 3);
    assert.equal(res.nextVariants[1].qty, 0);
    assert.equal(res.nextVariants[1].soldQty, 3);

    const added = buildSoldTechDeviceRecords(
      [
        { itemCode: "PH-1", name: "iPhone 15", unitPrice: 350000, quantity: 1, serialNo: "356938035643809" },
        { itemCode: "PH-2", name: "Pixel 9", unitPrice: 280000, quantity: 1, serialNo: "DUP-1234" },
      ],
      [{ id: "D0", kind: "device", model: "Old", imeiOrBarcode: "dup-1234", condition: "new", warrantyLabel: "12m", price: 100, qty: 1 }],
      { saleDate: "2026-12-27", entryNo: "JV-77", customerName: "خالد", customerPhone: "777000111" },
    );
    assert.equal(added.length, 1);
    assert.equal(added[0].imeiOrBarcode, "356938035643809");
    assert.ok(added[0].warrantyLabel.includes("JV-77"));

    const partyId = findMatchingCustomerPartyId(
      [{ id: "C-10", kind: "customer", name: "مزرعة الأمل الحديثة", city: "ذمار", phone: "771", limit: 0, cur: "YER", active: true }],
      "مزرعة الأمل",
    );
    assert.equal(partyId, "C-10");
  });
});
