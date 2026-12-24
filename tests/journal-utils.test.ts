import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceNextRunDate,
  filterJournalEntries,
  getDueRecurringRules,
  parseJournalCsv,
  summarizeJournalEntries,
  type RecurringJournalRule,
} from "../src/lib/journal-utils";
import type { Account, JEntry } from "../src/lib/demo-data";

const sampleEntries: JEntry[] = [
  {
    id: "E00001",
    no: "JV-00001",
    date: "2026-06-05",
    desc: "سداد إيجار المقر",
    type: "manual",
    cur: "YER",
    rate: 1,
    refNo: "R-100",
    lines: [
      { acc: "5201", dr: 100000, cr: 0, memo: "إيجار يونيو" },
      { acc: "1111", dr: 0, cr: 100000 },
    ],
    status: "posted",
    auto: false,
    user: "أحمد",
  },
  {
    id: "E00002",
    no: "JV-00002",
    date: "2026-08-12",
    desc: "تسوية دولار",
    type: "manual",
    cur: "USD",
    rate: 530,
    lines: [
      { acc: "5205", dr: 10, cr: 0 },
      { acc: "1111", dr: 0, cr: 10 },
    ],
    status: "draft",
    auto: false,
    user: "أحمد",
  },
  {
    id: "E00003",
    no: "JV-00003",
    date: "2026-10-01",
    desc: "قيد معكوس",
    type: "manual",
    cur: "YER",
    rate: 1,
    reversedBy: "E00004",
    lines: [
      { acc: "5205", dr: 5000, cr: 0 },
      { acc: "1111", dr: 0, cr: 5000 },
    ],
    status: "posted",
    auto: false,
    user: "سالم",
  },
];

const sampleAccounts: Account[] = [
  { code: "1111", name: "الصندوق الرئيسي", type: "asset", leaf: true },
  { code: "5201", name: "الإيجارات", type: "expense", leaf: true },
  { code: "5000", name: "المصروفات", type: "expense", leaf: false },
];

test("filterJournalEntries supports months 6-12, date range, currency, reversed status, refNo, and line memo search", () => {
  const june = filterJournalEntries(sampleEntries, {
    search: "يونيو",
    type: "ALL",
    status: "posted",
    currency: "YER",
    month: "06",
    from: "2026-06-01",
    to: "2026-06-30",
  });
  assert.equal(june.length, 1);
  assert.equal(june[0].no, "JV-00001");

  const rev = filterJournalEntries(sampleEntries, {
    search: "",
    type: "ALL",
    status: "reversed",
    currency: "ALL",
    month: "ALL",
    from: "",
    to: "",
  });
  assert.equal(rev.length, 1);
  assert.equal(rev[0].id, "E00003");

  const usdDrafts = filterJournalEntries(sampleEntries, {
    search: "",
    type: "ALL",
    status: "draft",
    currency: "USD",
    month: "08",
    from: "",
    to: "",
  });
  assert.equal(usdDrafts.length, 1);
  assert.equal(usdDrafts[0].id, "E00002");

  const sum = summarizeJournalEntries(sampleEntries);
  assert.equal(sum.count, 3);
  assert.equal(sum.postedCount, 1);
  assert.equal(sum.draftCount, 1);
  assert.equal(sum.reversedCount, 1);
  assert.equal(sum.totalBase, 100000 + 5300 + 5000);
});

test("parseJournalCsv groups balanced entries and reports unbalanced or non-leaf accounts", () => {
  const csv = [
    "date,ref,desc,acc,dr,cr,memo,cur,rate",
    "2026-12-01,IMP-1,إيجار ديسمبر,5201,50000,0,إيجار,YER,1",
    "2026-12-01,IMP-1,إيجار ديسمبر,1111,0,50000,نقدي,YER,1",
    "2026-12-02,IMP-2,قيد غير متوازن,5201,1000,0,,YER,1",
    "2026-12-02,IMP-2,قيد غير متوازن,1111,0,500,,YER,1",
  ].join("\n");

  const res = parseJournalCsv(csv, sampleAccounts, "YER", { YER: 1, SAR: 140, USD: 530 });
  assert.equal(res.groups.length, 1);
  assert.equal(res.groups[0].refNo, "IMP-1");
  assert.equal(res.groups[0].lines[0].memo, "إيجار");
  assert.equal(res.errors.length, 1);
});

test("advanceNextRunDate and getDueRecurringRules calculate recurring schedules correctly", () => {
  assert.equal(advanceNextRunDate("2026-01-15", "weekly"), "2026-01-22");
  assert.equal(advanceNextRunDate("2026-01-15", "monthly"), "2026-02-15");
  assert.equal(advanceNextRunDate("2026-01-15", "quarterly"), "2026-04-15");

  const rules: RecurringJournalRule[] = [
    {
      id: "R1",
      name: "إيجار",
      desc: "إيجار شهري",
      cur: "YER",
      rate: 1,
      frequency: "monthly",
      nextRunDate: "2026-12-01",
      active: true,
      lines: [
        { acc: "5201", dr: 50000, cr: 0 },
        { acc: "1111", dr: 0, cr: 50000 },
      ],
    },
    {
      id: "R2",
      name: "مستقبلي",
      desc: "لاحقاً",
      cur: "YER",
      rate: 1,
      frequency: "monthly",
      nextRunDate: "2027-01-01",
      active: true,
      lines: [],
    },
  ];
  const due = getDueRecurringRules(rules, "2026-12-23");
  assert.equal(due.length, 1);
  assert.equal(due[0].id, "R1");
});
