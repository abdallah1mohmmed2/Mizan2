import assert from "node:assert/strict";
import test from "node:test";
import { registerAccounts, registerParties } from "../src/lib/accounting";
import { ACCOUNTS, PARTIES, type JEntry } from "../src/lib/demo-data";
import {
  allocateFifo,
  buildVoucherJournalLines,
  computePartyBalanceByCurrency,
  filterVouchers,
  getInvoiceAllocatedAmount,
  getOpenInvoices,
  summarizeVouchers,
} from "../src/lib/voucher-utils";

registerAccounts(ACCOUNTS);
registerParties(PARTIES);

function makeInvoice(id: string, no: string, date: string, dueAmount: number, cur: "YER" | "USD" = "YER", rate = 1): JEntry {
  return {
    id,
    no,
    date,
    desc: `فاتورة ${no}`,
    type: "sales",
    cur,
    rate,
    status: "posted",
    auto: true,
    user: "tester",
    lines: [
      { acc: "1121", dr: dueAmount, cr: 0, party: "C01" },
      { acc: "4101", dr: 0, cr: dueAmount },
    ],
    document: {
      kind: "sale",
      partyId: "C01",
      partyName: "مؤسسة الرحمة التجارية",
      paidAmount: 0,
      dueAmount,
      lines: [],
    },
  };
}

test("getOpenInvoices excludes fully paid invoices and allocateFifo distributes oldest-first", () => {
  const inv1 = makeInvoice("E1", "SI-00001", "2026-05-01", 1000);
  const inv2 = makeInvoice("E2", "SI-00002", "2026-05-05", 2000);
  const inv3 = makeInvoice("E3", "SI-00003", "2026-05-10", 500);
  const fullPaid: JEntry = {
    id: "E4",
    no: "RV-00001",
    date: "2026-05-11",
    desc: "سند قبض",
    type: "receipt",
    cur: "YER",
    rate: 1,
    status: "posted",
    auto: true,
    user: "tester",
    lines: [
      { acc: "1101", dr: 500, cr: 0 },
      { acc: "1121", dr: 0, cr: 500, party: "C01" },
    ],
    document: {
      kind: "receipt",
      partyId: "C01",
      partyName: "مؤسسة الرحمة التجارية",
      paidAmount: 500,
      dueAmount: 0,
      originalEntryId: "E3",
      allocatedAmount: 500,
      lines: [],
    },
  };

  assert.equal(getInvoiceAllocatedAmount([inv1, inv2, inv3, fullPaid], "E3"), 500);
  const open = getOpenInvoices([inv1, inv2, inv3, fullPaid], { voucherKind: "receipt", partyId: "C01" });
  assert.equal(open.length, 2);
  assert.equal(open[0].entry.id, "E1");
  assert.equal(open[1].entry.id, "E2");

  const fifo = allocateFifo(open, 1600);
  assert.deepEqual(fifo.allocations, [
    { entryId: "E1", entryNo: "SI-00001", amount: 1000 },
    { entryId: "E2", entryNo: "SI-00002", amount: 600 },
  ]);
  assert.equal(fifo.allocatedTotal, 1600);
  assert.equal(fifo.unallocated, 0);
});

test("buildVoucherJournalLines creates balanced lines for party and general account modes", () => {
  const partyReceipt = buildVoucherJournalLines({
    kind: "receipt",
    targetMode: "party",
    settlementAccount: "1101",
    partyId: "C01",
    amount: 750,
    memo: "دفعة",
  });
  assert.equal(partyReceipt.reduce((s, l) => s + l.dr, 0), 750);
  assert.equal(partyReceipt.reduce((s, l) => s + l.cr, 0), 750);
  assert.equal(partyReceipt[1].acc, "1121");
  assert.equal(partyReceipt[1].party, "C01");

  const accPayment = buildVoucherJournalLines({
    kind: "payment",
    targetMode: "account",
    settlementAccount: "1101",
    counterAccount: "5202",
    amount: 1200,
    memo: "إيجار مايو",
  });
  assert.equal(accPayment.reduce((s, l) => s + l.dr, 0), 1200);
  assert.equal(accPayment.reduce((s, l) => s + l.cr, 0), 1200);
  assert.equal(accPayment[0].acc, "5202");
  assert.equal(accPayment[0].party, undefined);
});

test("computePartyBalanceByCurrency, filterVouchers, and summarizeVouchers handle multi-currency accurately", () => {
  const entries: JEntry[] = [
    makeInvoice("E10", "SI-00010", "2026-05-01", 100, "USD", 1600),
    {
      id: "E11",
      no: "RV-00010",
      date: "2026-05-03",
      desc: "قبض دولار",
      type: "receipt",
      cur: "USD",
      rate: 1600,
      status: "posted",
      auto: false,
      user: "tester",
      refNo: "CHK-88",
      lines: [
        { acc: "1113", dr: 40, cr: 0 },
        { acc: "1121", dr: 0, cr: 40, party: "C01" },
      ],
      document: {
        kind: "receipt",
        partyId: "C01",
        partyName: "مؤسسة الرحمة التجارية",
        paidAmount: 40,
        dueAmount: 60,
        paymentMethod: "cheque",
        lines: [],
      },
    },
    {
      id: "E12",
      no: "PV-00001",
      date: "2026-05-04",
      desc: "صرف إيجار",
      type: "payment",
      cur: "YER",
      rate: 1,
      status: "posted",
      auto: false,
      user: "tester",
      lines: [
        { acc: "5202", dr: 10000, cr: 0 },
        { acc: "1101", dr: 0, cr: 10000 },
      ],
      document: {
        kind: "payment",
        partyId: "",
        partyName: "إيجارات",
        targetMode: "account",
        targetAccountCode: "5202",
        targetAccountName: "إيجارات",
        paidAmount: 10000,
        dueAmount: 0,
        paymentMethod: "cash",
        lines: [],
      },
    },
    {
      id: "E13",
      no: "PV-00002",
      date: "2026-05-05",
      desc: "مسودة صرف",
      type: "payment",
      cur: "YER",
      rate: 1,
      status: "draft",
      auto: false,
      user: "tester",
      lines: [
        { acc: "5203", dr: 5000, cr: 0 },
        { acc: "1101", dr: 0, cr: 5000 },
      ],
    },
  ];

  const bal = computePartyBalanceByCurrency(entries, "C01", "customer");
  assert.equal(bal.byCurrency.USD, 60);
  assert.equal(bal.baseBalance, 96000);

  const cheques = filterVouchers(entries, {
    kind: "all",
    status: "all",
    cur: "all",
    paymentMethod: "cheque",
    from: "",
    to: "",
    search: "CHK-88",
  });
  assert.equal(cheques.length, 1);
  assert.equal(cheques[0].no, "RV-00010");

  const summary = summarizeVouchers(entries);
  assert.equal(summary.postedCount, 2);
  assert.equal(summary.draftCount, 1);
  assert.equal(summary.receiptBase, 64000);
  assert.equal(summary.paymentBase, 10000);
  assert.equal(summary.netBase, 54000);
});
