import assert from "node:assert/strict";
import test from "node:test";
import { buildEntry, partyBalances, registerAccounts, registerParties, validateEntry } from "../src/lib/accounting";
import { createStoredProfile, resolveBusinessProfile } from "../src/lib/business-profiles";
import { ACCOUNTS, type Party } from "../src/lib/demo-data";
import { buildQuickPartyOpeningEntry, nextSequentialCode } from "../src/lib/quick-forms-store";
import { getEffectiveInvoiceMode, isNavSlugVisible, shouldShowInvoiceModeToggle } from "../src/lib/ui-visibility";

function profileOf(id: Parameters<typeof createStoredProfile>[0]) {
  return resolveBusinessProfile(createStoredProfile(id));
}

test("buildQuickPartyOpeningEntry creates valid, unique, party-linked opening entries on the same day", () => {
  registerAccounts(ACCOUNTS);
  const c1: Party = { id: "P-C1", name: "عميل أول", kind: "customer", city: "صنعاء", phone: "", active: true };
  const c2: Party = { id: "P-C2", name: "عميل ثانٍ", kind: "customer", city: "عدن", phone: "", active: true };
  const s1: Party = { id: "P-S1", name: "مورد أول", kind: "supplier", city: "تعز", phone: "", active: true };
  registerParties([c1, c2, s1]);

  const e1 = buildQuickPartyOpeningEntry({
    partyId: c1.id,
    partyName: c1.name,
    kind: "customer",
    amount: 50000,
    dir: "dr",
    cur: "YER",
    rate: 1,
    date: "2026-12-28",
  });
  const e2 = buildQuickPartyOpeningEntry({
    partyId: c2.id,
    partyName: c2.name,
    kind: "customer",
    amount: 25000,
    dir: "dr",
    cur: "YER",
    rate: 1,
    date: "2026-12-28",
  });
  const e3 = buildQuickPartyOpeningEntry({
    partyId: s1.id,
    partyName: s1.name,
    kind: "supplier",
    amount: 40000,
    dir: "cr",
    cur: "YER",
    rate: 1,
    date: "2026-12-28",
  });

  assert.deepEqual(validateEntry(e1, "post"), []);
  assert.deepEqual(validateEntry(e2, "post"), []);
  assert.deepEqual(validateEntry(e3, "post"), []);
  assert.notEqual(e1.openingKey, e2.openingKey);

  const built1 = buildEntry([], e1, "post", "مدير");
  assert.equal(built1.ok, true);
  if (!built1.ok) return;

  const built2 = buildEntry([built1.entry], e2, "post", "مدير");
  assert.equal(built2.ok, true);
  if (!built2.ok) return;

  const built3 = buildEntry([built1.entry, built2.entry], e3, "post", "مدير");
  assert.equal(built3.ok, true);
  if (!built3.ok) return;

  const ledger = [built1.entry, built2.entry, built3.entry];
  const custBal = partyBalances(ledger, "customer");
  const suppBal = partyBalances(ledger, "supplier");
  assert.equal(custBal.get(c1.id), 50000);
  assert.equal(custBal.get(c2.id), 25000);
  assert.equal(suppBal.get(s1.id), 40000);
});

test("nextSequentialCode avoids collisions after deletions or gaps", () => {
  assert.equal(nextSequentialCode([], "IT-", 4), "IT-0001");
  assert.equal(nextSequentialCode(["IT-0001", "IT-0005", "CUSTOM"], "IT-", 4), "IT-0006");
  assert.equal(nextSequentialCode(["E-001", "E-009", "e-012"], "E-", 3), "E-013");
});

test("NewMenu and InvoicePreModal visibility rules filter disallowed items for wifi_network and service profiles", () => {
  const wifi = profileOf("wifi_network");
  assert.equal(isNavSlugVisible("returns", wifi, "simple"), false);
  assert.equal(isNavSlugVisible("journal", wifi, "simple"), false);
  assert.equal(isNavSlugVisible("metering", wifi, "simple"), false);
  assert.equal(isNavSlugVisible("sales", wifi, "simple"), true);
  assert.equal(isNavSlugVisible("parties", wifi, "simple"), true);

  const salon = profileOf("salon");
  if (!salon.features.inventory) {
    assert.equal(shouldShowInvoiceModeToggle(salon), false);
    assert.equal(getEffectiveInvoiceMode("items", salon), "free");
  }
});
