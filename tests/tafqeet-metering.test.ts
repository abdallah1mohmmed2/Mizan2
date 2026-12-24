import test from "node:test";
import assert from "node:assert/strict";
import { parseRemittanceMessage, tafqeet } from "../src/lib/tafqeet";
import { computeMeteringLine } from "../src/lib/extra-modules-store";
import { buildWhatsAppUrl, renderMessageTemplate } from "../src/lib/app-prefs";

test("tafqeet converts integer and fractional amounts to Arabic words accurately", () => {
  assert.equal(tafqeet(0, "SAR"), "صفر ريال سعودي فقط لا غير");
  const sar = tafqeet(1250.5, "SAR");
  assert.ok(sar.includes("ألف"));
  assert.ok(sar.includes("مائتان"));
  assert.ok(sar.includes("خمسون"));
  assert.ok(sar.includes("هللة"));
  const usd = tafqeet(300, "USD");
  assert.ok(usd.includes("ثلاثمائة دولار أمريكي"));
});

test("parseRemittanceMessage extracts amount, currency, ref, sender, and company", () => {
  const text = "تم استلام حوالة مبلغ: 150,000 ريال يمني عبر شركة النجم رقم الحوالة: NJM-99881 من: أحمد علي إلى: محمد سالم";
  const parsed = parseRemittanceMessage(text);
  assert.equal(parsed.amount, 150000);
  assert.equal(parsed.currency, "YER");
  assert.equal(parsed.refNo, "NJM-99881");
  assert.ok(parsed.company?.includes("النجم"));
  assert.equal(parsed.sender, "أحمد علي");
  assert.equal(parsed.receiver, "محمد سالم");
});

test("computeMeteringLine handles cm conversion and under-1m rounding rule", () => {
  const rounded = computeMeteringLine({
    dim1: 50,
    dim2: 80,
    qty: 2,
    pricePerMeter: 100,
    unit: "cm",
    roundUnderMeterToOne: true,
  });
  assert.equal(rounded.unitArea, 1);
  assert.equal(rounded.totalMeters, 2);
  assert.equal(rounded.lineTotal, 200);

  const exact = computeMeteringLine({
    dim1: 2,
    dim2: 3,
    qty: 4,
    pricePerMeter: 50,
    unit: "m",
    roundUnderMeterToOne: false,
  });
  assert.equal(exact.unitArea, 6);
  assert.equal(exact.totalMeters, 24);
  assert.equal(exact.lineTotal, 1200);
});

test("renderMessageTemplate and buildWhatsAppUrl format variables cleanly", () => {
  const msg = renderMessageTemplate("مرحباً {name}، المبلغ {amount}", {
    name: "الأمل",
    amount: "500",
  });
  assert.equal(msg, "مرحباً الأمل، المبلغ 500");
  const url = buildWhatsAppUrl("0777123456", msg, "967");
  assert.ok(url.startsWith("https://wa.me/967777123456?text="));
});
