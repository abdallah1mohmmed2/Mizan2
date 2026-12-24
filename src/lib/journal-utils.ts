import type { Account, EntryType, JEntry, JLine } from "./demo-data";
import type { CurCode } from "./format";
import { round2 } from "./format";
import { entryTotalBase, TYPE_LABEL } from "./accounting";

export interface JournalTemplate {
  id: string;
  name: string;
  desc: string;
  cur: CurCode;
  lines: Array<{
    acc: string;
    dr: number;
    cr: number;
    memo?: string;
    costCenter?: string;
  }>;
}

export type RecurringFrequency = "weekly" | "monthly" | "quarterly";

export interface RecurringJournalRule {
  id: string;
  name: string;
  desc: string;
  cur: CurCode;
  rate: number;
  frequency: RecurringFrequency;
  nextRunDate: string; // YYYY-MM-DD
  lastRunDate?: string;
  active: boolean;
  lines: JLine[];
}

export interface JournalFilterOptions {
  search: string;
  type: "ALL" | EntryType;
  status: "ALL" | "posted" | "draft" | "reversed";
  currency: "ALL" | CurCode;
  month: "ALL" | string; // "01".."12"
  from: string;
  to: string;
}

export interface JournalSummary {
  count: number;
  postedCount: number;
  draftCount: number;
  reversedCount: number;
  totalBase: number;
}

export const ALL_MONTHS: Array<{ value: string; label: string }> = [
  { value: "01", label: "يناير (1)" },
  { value: "02", label: "فبراير (2)" },
  { value: "03", label: "مارس (3)" },
  { value: "04", label: "أبريل (4)" },
  { value: "05", label: "مايو (5)" },
  { value: "06", label: "يونيو (6)" },
  { value: "07", label: "يوليو (7)" },
  { value: "08", label: "أغسطس (8)" },
  { value: "09", label: "سبتمبر (9)" },
  { value: "10", label: "أكتوبر (10)" },
  { value: "11", label: "نوفمبر (11)" },
  { value: "12", label: "ديسمبر (12)" },
];

export const DEFAULT_JOURNAL_TEMPLATES: JournalTemplate[] = [
  {
    id: "JT-RENT",
    name: "مصروف إيجار شهري",
    desc: "سداد إيجار المقر / المحل الشهري",
    cur: "YER",
    lines: [
      { acc: "5201", dr: 0, cr: 0, memo: "إيجار شهري" },
      { acc: "1111", dr: 0, cr: 0, memo: "سداد نقدي من الصندوق" },
    ],
  },
  {
    id: "JT-UTIL",
    name: "كهرباء ومياه وإنترنت",
    desc: "سداد فواتير الخدمات الشهرية",
    cur: "YER",
    lines: [
      { acc: "5203", dr: 0, cr: 0, memo: "كهرباء / مياه / إنترنت" },
      { acc: "1111", dr: 0, cr: 0, memo: "سداد من الصندوق" },
    ],
  },
  {
    id: "JT-HOSP",
    name: "نثريات وضيافة",
    desc: "مصروفات ضيافة ونثريات يومية",
    cur: "YER",
    lines: [
      { acc: "5205", dr: 0, cr: 0, memo: "مصروفات ضيافة" },
      { acc: "1111", dr: 0, cr: 0, memo: "صرف من العهدة / الصندوق" },
    ],
  },
];

export function filterJournalEntries(
  entries: JEntry[],
  opts: JournalFilterOptions,
): JEntry[] {
  const q = opts.search.trim().toLowerCase();
  return [...entries]
    .filter((e) => {
      if (opts.type !== "ALL" && e.type !== opts.type) return false;
      if (opts.status === "reversed" && !e.reversedBy) return false;
      if (opts.status === "posted" && (e.status !== "posted" || Boolean(e.reversedBy))) return false;
      if (opts.status === "draft" && e.status !== "draft") return false;
      if (opts.currency !== "ALL" && e.cur !== opts.currency) return false;
      if (opts.month !== "ALL" && e.date.slice(5, 7) !== opts.month) return false;
      if (opts.from && e.date < opts.from) return false;
      if (opts.to && e.date > opts.to) return false;
      if (q) {
        const hay = [
          e.no,
          e.desc,
          e.user,
          e.refNo ?? "",
          TYPE_LABEL[e.type] ?? e.type,
          e.cur,
          ...e.lines.map((l) => `${l.acc} ${l.memo ?? ""}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
}

export function summarizeJournalEntries(entries: JEntry[]): JournalSummary {
  let postedCount = 0;
  let draftCount = 0;
  let reversedCount = 0;
  let totalBase = 0;
  for (const e of entries) {
    if (e.reversedBy) reversedCount++;
    else if (e.status === "posted") postedCount++;
    else draftCount++;
    totalBase += entryTotalBase(e);
  }
  return {
    count: entries.length,
    postedCount,
    draftCount,
    reversedCount,
    totalBase: round2(totalBase),
  };
}

export function advanceNextRunDate(
  dateIso: string,
  frequency: RecurringFrequency,
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!m) return dateIso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (frequency === "weekly") {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (frequency === "monthly") {
    d.setUTCMonth(d.getUTCMonth() + 1);
  } else {
    d.setUTCMonth(d.getUTCMonth() + 3);
  }
  return d.toISOString().slice(0, 10);
}

export function getDueRecurringRules(
  rules: RecurringJournalRule[],
  todayIso: string,
): RecurringJournalRule[] {
  return rules.filter(
    (r) => r.active && /^\d{4}-\d{2}-\d{2}$/.test(r.nextRunDate) && r.nextRunDate <= todayIso,
  );
}

export interface ParsedJournalCsvBatch {
  groups: Array<{
    key: string;
    date: string;
    desc: string;
    cur: CurCode;
    rate: number;
    refNo?: string;
    lines: JLine[];
  }>;
  errors: string[];
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses CSV rows into balanced manual journal entry groups.
 * Expected columns: date,ref,desc,acc,dr,cr,memo,cur,rate
 */
export function parseJournalCsv(
  rawText: string,
  accounts: Account[],
  defaultCur: CurCode,
  rates: Record<CurCode, number>,
): ParsedJournalCsvBatch {
  const cleaned = rawText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) return { groups: [], errors: ["الملف فارغ."] };
  const rawLines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) {
    return { groups: [], errors: ["يجب أن يحتوي ملف CSV على سطر العناوين وسطر بيانات واحد على الأقل."] };
  }

  const accSet = new Set(accounts.filter((a) => a.leaf).map((a) => a.code));
  const grouped = new Map<string, ParsedJournalCsvBatch["groups"][number]>();
  const errors: string[] = [];

  for (let i = 1; i < rawLines.length; i++) {
    const cols = splitCsvLine(rawLines[i]);
    const [date = "", refNo = "", desc = "", acc = "", drRaw = "0", crRaw = "0", memo = "", curRaw = "", rateRaw = ""] = cols;
    const rowNo = i + 1;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push(`سطر ${rowNo}: تاريخ غير صالح (${date || "فارغ"}).`);
      continue;
    }
    if (!accSet.has(acc)) {
      errors.push(`سطر ${rowNo}: رقم الحساب (${acc || "فارغ"}) غير موجود أو ليس حساباً فرعياً.`);
      continue;
    }
    const dr = Number(drRaw.replace(/,/g, "")) || 0;
    const cr = Number(crRaw.replace(/,/g, "")) || 0;
    if (dr < 0 || cr < 0 || (dr > 0 && cr > 0) || (dr === 0 && cr === 0)) {
      errors.push(`سطر ${rowNo}: يجب إدخال مبلغ مدين أو دائن موجب في أحد العمودين فقط.`);
      continue;
    }
    const upperCur = (curRaw.toUpperCase() || defaultCur) as CurCode;
    const cur: CurCode = upperCur === "YER" || upperCur === "SAR" || upperCur === "USD" ? upperCur : defaultCur;
    const parsedRate = Number(rateRaw);
    const rate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : cur === defaultCur ? 1 : rates[cur] || 1;
    const key = refNo ? `REF:${refNo}` : `AUTO:${date}|${desc}`;
    const existing = grouped.get(key);
    const line: JLine = { acc, dr: round2(dr), cr: round2(cr), ...(memo ? { memo } : {}) };
    if (existing) {
      existing.lines.push(line);
    } else {
      grouped.set(key, {
        key,
        date,
        desc: desc || `قيد مستورد ${refNo || date}`,
        cur,
        rate,
        ...(refNo ? { refNo } : {}),
        lines: [line],
      });
    }
  }

  const validGroups: ParsedJournalCsvBatch["groups"] = [];
  for (const g of grouped.values()) {
    const drSum = round2(g.lines.reduce((s, l) => s + l.dr, 0));
    const crSum = round2(g.lines.reduce((s, l) => s + l.cr, 0));
    if (g.lines.length < 2) {
      errors.push(`المجموعة «${g.desc}»: تحتوي على سطر واحد فقط.`);
    } else if (Math.abs(drSum - crSum) >= 0.005) {
      errors.push(`المجموعة «${g.desc}»: غير متوازنة (مدين ${drSum} ≠ دائن ${crSum}).`);
    } else {
      validGroups.push(g);
    }
  }

  return { groups: validGroups, errors };
}

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota.
  }
}

export const loadJournalTemplates = (companyId: string): JournalTemplate[] =>
  readLocal<JournalTemplate[]>(`mizan-journal-templates:${companyId}`, DEFAULT_JOURNAL_TEMPLATES);

export const saveJournalTemplates = (companyId: string, rows: JournalTemplate[]): void =>
  writeLocal(`mizan-journal-templates:${companyId}`, rows);

export const loadRecurringRules = (companyId: string): RecurringJournalRule[] =>
  readLocal<RecurringJournalRule[]>(`mizan-journal-recurring:${companyId}`, []);

export const saveRecurringRules = (companyId: string, rows: RecurringJournalRule[]): void =>
  writeLocal(`mizan-journal-recurring:${companyId}`, rows);
