import test from "node:test";
import assert from "node:assert/strict";
import type { CompanyProfile, JEntry, Item, Party } from "../src/lib/demo-data";
import { buildCurrencyMigration } from "../src/lib/currency-migration";
import type { CurCode } from "../src/lib/format";

const company = (baseCurrency: CurCode): CompanyProfile => ({
  name: "شركة اختبار", activity: "تجارة", phone: "", address: "",
  baseCurrency, fiscalYearStart: "2026-01-01", branch: "الرئيسي", user: "مدير", role: "مدير",
});
const entry: JEntry = {
  id: "E1", no: "JV-00001", date: "2026-01-01", desc: "قيد اختبار",
  type: "manual", cur: "USD", rate: 1600, lines: [
    { acc: "1101", dr: 2, cr: 0 }, { acc: "3101", dr: 0, cr: 2 },
  ], status: "posted", auto: false, user: "اختبار",
};
const item: Item = {
  code: "I1", barcode: "", name: "صنف", unit: "قطعة",
  cost: 850, price: 1000, stock: 3, reorder: 1, sold: 0, prevSold: 0,
};
const party: Party = {
  id: "C1", name: "عميل", kind: "customer", limit: 4250,
  city: "", phone: "",
};
const ratesFor = (base: CurCode): Record<CurCode, number> => {
  const yerPer = { YER: 1, SAR: 425, USD: 1600 };
  return Object.fromEntries(
    (["YER", "SAR", "USD"] as CurCode[]).map((currency) => [currency, yerPer[currency] / yerPer[base]]),
  ) as Record<CurCode, number>;
};
function migrate(from: CurCode, to: CurCode) {
  const sourceEntry = { ...entry, rate: ratesFor(from).USD };
  return buildCurrencyMigration({
    company: company(from), ledgerBaseCurrency: from, rates: ratesFor(from),
    entries: [sourceEntry], items: [item], parties: [party], target: to,
    approvedBy: "مدير", auditId: "MIG-1", at: "2026-12-22T10:00:00.000Z",
  });
}

test("ينفذ التحويلات الستة بين YER وSAR وUSD مع تثبيت سعر العملة المستهدفة على 1", () => {
  const pairs: [CurCode, CurCode][] = [
    ["YER", "SAR"], ["YER", "USD"], ["SAR", "YER"],
    ["USD", "YER"], ["SAR", "USD"], ["USD", "SAR"],
  ];
  for (const [from, to] of pairs) {
    const result = migrate(from, to);
    assert.equal(result.company.baseCurrency, to);
    assert.equal(result.rates[to], 1);
    assert.ok(Math.abs(result.entries[0].baseRate! * result.audit.approvedRate - ratesFor(from).USD) < 1e-8);
    assert.equal(result.entries[0].rate, ratesFor(from).USD, "يجب ألا يتغير سعر العملية التاريخي");
    assert.equal(result.entries[0].rateBaseCurrency, from);
    assert.equal(result.entries[0].baseRateCurrency, to);
    assert.deepEqual(result.entries[0].lines, entry.lines, "مبالغ المستند الأصلي لا تتغير");
    assert.equal(result.items[0].stock, item.stock);
    assert.equal(result.parties[0].limit! * result.audit.approvedRate, party.limit);
  }
});

test("يدعم الترحيل المتكرر ويحافظ على السعر التاريخي مع تحويل baseRate فقط", () => {
  const first = migrate("YER", "SAR");
  const second = buildCurrencyMigration({
    company: first.company, ledgerBaseCurrency: "SAR", rates: first.rates,
    entries: first.entries, items: first.items, parties: first.parties,
    target: "USD", approvedBy: "مدير", auditId: "MIG-2", at: "2026-12-22T11:00:00.000Z",
  });
  assert.equal(second.entries[0].rate, entry.rate);
  assert.equal(second.entries[0].rateBaseCurrency, "YER");
  assert.equal(second.entries[0].baseRateCurrency, "USD");
  assert.ok(Math.abs(second.entries[0].baseRate! * second.audit.approvedRate * first.audit.approvedRate - ratesFor("YER").USD) < 1e-8);
});

test("يرفض السعر غير الصالح والعملة غير المدعومة، ويعالج تعارض إعداد الشركة مع أساس الدفاتر الموثق", () => {
  const base = {
    company: company("YER"), ledgerBaseCurrency: "YER" as const,
    rates: ratesFor("YER"), entries: [entry], items: [item], parties: [party],
    target: "SAR" as const, approvedBy: "مدير", auditId: "MIG", at: "2026-12-22T10:00:00Z",
  };
  assert.throws(() => buildCurrencyMigration({ ...base, rates: { ...base.rates, SAR: 0 } }), /موجب/);
  assert.throws(() => buildCurrencyMigration({ ...base, target: "EUR" as CurCode }), /غير مدعومة/);
  const legacy = buildCurrencyMigration({ ...base, company: company("SAR") });
  assert.equal(legacy.audit.from, "YER");
  assert.equal(legacy.company.baseCurrency, "SAR");
  assert.equal(legacy.entries[0].rate, entry.rate);
});

test("يرفض القيد المرحل غير المتوازن ولا يغير البيانات الأصلية", () => {
  const invalid = { ...entry, lines: [{ acc: "1101", dr: 2, cr: 0 }, { acc: "3101", dr: 0, cr: 1 }] };
  const before = JSON.stringify({ entry, item, party });
  assert.throws(() => buildCurrencyMigration({
    company: company("YER"), ledgerBaseCurrency: "YER", rates: ratesFor("YER"),
    entries: [invalid], items: [item], parties: [party], target: "SAR",
    approvedBy: "مدير", auditId: "MIG", at: "2026-12-22T10:00:00Z",
  }), /غير متوازن/);
  assert.equal(JSON.stringify({ entry, item, party }), before);
});


test("يعالج إعداداً قديماً يعرض SAR بينما الدفاتر الفعلية محسوبة على YER", () => {
  const result = buildCurrencyMigration({
    company: company("SAR"),
    ledgerBaseCurrency: "YER",
    rates: ratesFor("YER"),
    entries: [entry],
    items: [item],
    parties: [party],
    target: "SAR",
    approvedBy: "مدير",
    auditId: "MIG-LEGACY",
    at: "2026-12-22T12:00:00Z",
  });
  assert.equal(result.audit.from, "YER");
  assert.equal(result.audit.to, "SAR");
  assert.equal(result.company.baseCurrency, "SAR");
  assert.equal(result.rates.SAR, 1);
  assert.equal(result.entries[0].rate, entry.rate, "السعر التاريخي لا يتغير");
});
