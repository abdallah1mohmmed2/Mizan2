import {
  ACCOUNTS, FISCAL_START, PARTIES,
  type Account, type JEntry, type JLine, type EntryType, type Item, type Warehouse,
} from "./demo-data";
import { AR_MONTHS, CURRENCIES, round2, type CurCode } from "./format";
import { lowStockItems } from "./inventory";

export const accMap = new Map<string, Account>(ACCOUNTS.map((a) => [a.code, a]));

/** Replace the chart used by accounting validations and balance helpers. */
export function registerAccounts(accounts: Account[]) {
  accMap.clear();
  for (const account of accounts) accMap.set(account.code, account);
  leafAccounts = accounts.filter((account) => account.leaf);
}

export let leafAccounts = ACCOUNTS.filter((a) => a.leaf);
export const partyMap = new Map(PARTIES.map((p) => [p.id, { ...p, active: p.active ?? true }]));
/** Replace the party registry after local restore or a customer/supplier change. */
export function registerParties(parties: import("./demo-data").Party[]) {
  partyMap.clear();
  for (const party of parties) partyMap.set(party.id, { ...party, active: party.active ?? true });
}
export const accName = (code: string) => accMap.get(code)?.name ?? code;
export const partyName = (id?: string) => (id ? partyMap.get(id)?.name ?? id : "");

export interface Range { from: string; to: string }

export const posted = (es: JEntry[]) => es.filter((e) => e.status === "posted");
const inRange = (d: string, r?: Range) => !r || (d >= r.from && d <= r.to);

export function lineBase(e: JEntry, l: JLine) {
  const rate = e.baseRate ?? e.rate;
  return { dr: round2(l.dr * rate), cr: round2(l.cr * rate) };
}
export function entryTotalBase(e: JEntry) {
  return e.lines.reduce((s, l) => s + lineBase(e, l).dr, 0);
}
export function entryTotals(lines: JLine[]) {
  const dr = round2(lines.reduce((s, l) => s + (l.dr || 0), 0));
  const cr = round2(lines.reduce((s, l) => s + (l.cr || 0), 0));
  return { dr, cr, diff: round2(dr - cr) };
}

/** صافي (مدين − دائن) بالعملة الأساسية لحسابات تحقق الشرط */
export function net(es: JEntry[], pred: (code: string) => boolean, r?: Range, only?: (e: JEntry) => boolean): number {
  let s = 0;
  for (const e of es) {
    if (e.status !== "posted" || !inRange(e.date, r) || (only && !only(e))) continue;
    for (const l of e.lines) {
      if (!pred(l.acc)) continue;
      const b = lineBase(e, l);
      s += b.dr - b.cr;
    }
  }
  return round2(s);
}

export function natureOf(a: Account): "dr" | "cr" {
  return a.nature ?? (a.type === "asset" || a.type === "expense" ? "dr" : "cr");
}

/** رصيد الحساب بالعملة الأساسية بحسب طبيعته (موجب = طبيعي) */
export function accountBalance(es: JEntry[], code: string, to?: string): number {
  const a = accMap.get(code);
  const n = net(es, (c) => c === code, to ? { from: "0000-00-00", to } : undefined);
  return a && natureOf(a) === "cr" ? -n : n;
}

/** رصيد الحساب بعملته الأصلية (للصناديق والبنوك) */
export function accountOriginalBalance(es: JEntry[], code: string, baseCurrency: CurCode = "YER"): number {
  const a = accMap.get(code);
  let s = 0;
  for (const e of es) {
    if (e.status !== "posted" || e.cur !== (a?.cur ?? baseCurrency)) continue;
    for (const l of e.lines) if (l.acc === code) s += l.dr - l.cr;
  }
  return round2(s);
}

/** أرصدة الأطراف (عملاء: مدين − دائن | موردون: دائن − مدين) */
export function partyBalances(es: JEntry[], kind: "customer" | "supplier"): Map<string, number> {
  const acc = kind === "customer" ? "1121" : "2101";
  const m = new Map<string, number>();
  for (const e of es) {
    if (e.status !== "posted") continue;
    for (const l of e.lines) {
      if (l.acc !== acc || !l.party) continue;
      const b = lineBase(e, l);
      const v = kind === "customer" ? b.dr - b.cr : b.cr - b.dr;
      m.set(l.party, round2((m.get(l.party) ?? 0) + v));
    }
  }
  return m;
}

/* ------------------------- الفترات والمؤشرات ------------------------- */

export type PeriodKey = "month" | "lastMonth" | "ytd";
const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const todayISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export function rangeFor(p: PeriodKey, fiscalStart = FISCAL_START): { cur: Range; prev: Range | null; label: string } {
  const today = todayISO();
  const [y, m, d] = today.split("-").map(Number);
  if (p === "ytd") return { cur: { from: fiscalStart, to: today }, prev: null, label: "منذ بداية السنة المالية" };
  if (p === "month") {
    const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    return {
      cur: { from: `${y}-${pad(m)}-01`, to: today },
      prev: { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(Math.min(d, lastDay(py, pm)))}` },
      label: `${AR_MONTHS[m - 1]} ${y} (حتى ${d})`,
    };
  }
  const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  const ppm = pm === 1 ? 12 : pm - 1, ppy = pm === 1 ? py - 1 : py;
  return {
    cur: { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${lastDay(py, pm)}` },
    prev: { from: `${ppy}-${pad(ppm)}-01`, to: `${ppy}-${pad(ppm)}-${lastDay(ppy, ppm)}` },
    label: `${AR_MONTHS[pm - 1]} ${py}`,
  };
}

export interface Stats {
  sales: number; returns: number; netSales: number; otherIncome: number; revenue: number;
  cogs: number; opex: number; expenses: number; purchases: number; netProfit: number; gross: number;
}

export function periodStats(es: JEntry[], r: Range): Stats {
  const sales = -net(es, (c) => c === "4101", r);
  const returns = net(es, (c) => c === "4102", r);
  const otherIncome = -net(es, (c) => c.startsWith("42"), r);
  const cogs = net(es, (c) => c === "5101", r);
  const opex = net(es, (c) => c.startsWith("52"), r);
  const purchases = net(es, (c) => c === "1131", r, (e) => e.type === "purchase");
  const netSales = round2(sales - returns);
  const revenue = round2(netSales + otherIncome);
  return {
    sales, returns, netSales, otherIncome, revenue, cogs, opex, purchases,
    expenses: opex, gross: round2(netSales - cogs),
    netProfit: round2(revenue - cogs - opex),
  };
}

export function pctChange(cur: number, prev: number | undefined): number | null {
  if (prev === undefined || Math.abs(prev) < 1) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

export function dailySales(es: JEntry[], days = 14): { date: string; value: number }[] {
  const end = Date.parse(`${todayISO()}T00:00:00Z`);
  const out: { date: string; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    const r = { from: date, to: date };
    out.push({ date, value: round2(-net(es, (c) => c === "4101", r) - net(es, (c) => c === "4102", r)) });
  }
  return out;
}

export function monthlySeries(es: JEntry[]) {
  const [y, m] = todayISO().split("-").map(Number);
  const out: { label: string; revenue: number; expenses: number; profit: number; range: Range }[] = [];
  for (let i = 1; i <= m; i++) {
    const range = { from: `${y}-${pad(i)}-01`, to: `${y}-${pad(i)}-${lastDay(y, i)}` };
    const s = periodStats(es, range);
    out.push({ label: AR_MONTHS[i - 1], revenue: s.revenue, expenses: round2(s.cogs + s.opex), profit: s.netProfit, range });
  }
  return out;
}

/* ------------------------- التحقق والترحيل ------------------------- */

export interface EntryInput {
  date: string; desc: string; type: EntryType; cur: CurCode; rate: number;
  lines: JLine[]; auto: boolean; reverses?: string; openingKey?: string;
  refNo?: string; attachment?: string; opKey?: string;
  document?: import("./demo-data").SourceDocument;
}

export function validateEntry(inp: EntryInput, mode: "post" | "draft"): string[] {
  const errs: string[] = [];
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(inp.date) &&
    Number.isFinite(Date.parse(`${inp.date}T00:00:00Z`)) &&
    new Date(`${inp.date}T00:00:00Z`).toISOString().slice(0, 10) === inp.date;
  if (!validDate) errs.push("تاريخ القيد غير صالح. استخدم تاريخاً صحيحاً بصيغة سنة-شهر-يوم.");
  if (!inp.desc.trim()) errs.push("يرجى كتابة بيان القيد.");
  if (!Number.isFinite(inp.rate) || inp.rate <= 0) errs.push("سعر الصرف غير صالح.");
  const lines = inp.lines.filter((l) => l.acc || l.dr || l.cr);
  if (lines.length < 2) errs.push("القيد يجب أن يحتوي على سطرين على الأقل.");
  lines.forEach((l, i) => {
    const n = i + 1;
    const a = accMap.get(l.acc);
    if (!a) errs.push(`السطر ${n}: اختر حساباً.`);
    else {
      if (!a.leaf) errs.push(`السطر ${n}: الحساب «${a.name}» حساب رئيسي، اختر حساباً فرعياً.`);
      if (a.cur && a.cur !== inp.cur)
        errs.push(`السطر ${n}: الحساب «${a.name}» مخصص لعملة ${a.cur} ولا يقبل قيداً بعملة ${inp.cur}.`);
      if ((a.role === "ar" || a.role === "ap") && !l.party)
        errs.push(`السطر ${n}: يجب تحديد ${a.role === "ar" ? "العميل" : "المورد"} لهذا الحساب.`);
      if (a.role !== "ar" && a.role !== "ap" && l.party)
        errs.push(`السطر ${n}: لا يمكن ربط طرف بهذا الحساب.`);
    }
    if (!Number.isFinite(l.dr) || !Number.isFinite(l.cr)) {
      errs.push(`السطر ${n}: المبلغ يجب أن يكون رقماً صالحاً ومحدوداً.`);
      return;
    }
    if (l.dr > 0 && l.cr > 0) errs.push(`السطر ${n}: لا يجوز إدخال مدين ودائن في نفس السطر.`);
    if (l.dr < 0 || l.cr < 0) errs.push(`السطر ${n}: لا يجوز إدخال مبلغ سالب.`);
    if (l.dr > Number.MAX_SAFE_INTEGER || l.cr > Number.MAX_SAFE_INTEGER)
      errs.push(`السطر ${n}: المبلغ أكبر من الحد الآمن للأرقام.`);
    if (!(l.dr > 0) && !(l.cr > 0)) errs.push(`السطر ${n}: أدخل مبلغاً مديناً أو دائناً.`);
    if (a?.role === "ar" && l.party && !(partyMap.get(l.party)?.kind === "customer" && partyMap.get(l.party)?.active !== false))
      errs.push(`السطر ${n}: الطرف المحدد ليس عميلاً مسجلاً.`);
    if (a?.role === "ap" && l.party && !(partyMap.get(l.party)?.kind === "supplier" && partyMap.get(l.party)?.active !== false))
      errs.push(`السطر ${n}: الطرف المحدد ليس مورداً مسجلاً.`);
  });
  if (mode === "post") {
    if (!["YER", "SAR", "USD"].includes(inp.cur))
      errs.push("عملة القيد غير مدعومة.");
    const t = entryTotals(lines);
    if (!Number.isFinite(t.dr) || !Number.isFinite(t.cr) || !Number.isFinite(t.diff))
      errs.push("إجمالي القيد يتجاوز النطاق الرقمي المسموح.");
    if (t.dr <= 0) errs.push("إجمالي القيد يجب أن يكون أكبر من صفر.");
    if (Math.abs(t.diff) >= 0.005)
      errs.push(`القيد غير متوازن: المدين ${t.dr.toLocaleString("en-US")} والدائن ${t.cr.toLocaleString("en-US")} (الفرق ${Math.abs(t.diff).toLocaleString("en-US")}). لا يمكن ترحيل قيد غير متوازن.`);

  }
  return errs;
}

export function nextNo(es: JEntry[], prefix: string): string {
  let max = 0;
  for (const e of es) {
    if (e.no.startsWith(prefix + "-")) max = Math.max(max, Number(e.no.split("-")[1]));
  }
  return `${prefix}-${String(max + 1).padStart(5, "0")}`;
}

export function nextId(es: JEntry[]): string {
  const max = es.reduce((m, e) => Math.max(m, Number(e.id.slice(1))), 0);
  return `E${String(max + 1).padStart(5, "0")}`;
}


export type EntryBuildResult =
  | { ok: true; entry: JEntry }
  | { ok: false; errors: string[] };

/** Build one entry against the latest ledger snapshot; callers append synchronously. */
export function buildEntry(entries: JEntry[], inp: EntryInput, mode: "post" | "draft", user: string): EntryBuildResult {
  const errors = validateEntry(inp, mode);
  const openingKey = inp.type === "opening" ? (inp.openingKey ?? `opening:${inp.date}:${inp.cur}`) : inp.openingKey;
  if (openingKey && entries.some((entry) => entry.type === "opening" && entry.openingKey === openingKey)) {
    errors.push("يوجد قيد افتتاحي مسجل بالفعل لهذا التاريخ وهذه العملة. افتح القيد الموجود بدلاً من تكراره.");
  }
  const opKey = inp.opKey?.trim() || undefined;
  if (opKey && entries.some((entry) => entry.opKey === opKey)) {
    errors.push("تم ترحيل قيد لهذه العملية مسبقاً بنفس المعرّف الفريد؛ تم منع التكرار تلقائياً.");
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      id: nextId(entries),
      no: nextNo(entries, TYPE_PREFIX[inp.type]),
      date: inp.date,
      desc: inp.desc.trim(),
      type: inp.type,
      cur: inp.cur,
      rate: inp.rate,
      lines: inp.lines.filter((line) => line.acc),
      status: mode === "post" ? "posted" : "draft",
      auto: inp.auto,
      user,
      reverses: inp.reverses,
      ...(inp.refNo?.trim() ? { refNo: inp.refNo.trim() } : {}),
      ...(inp.attachment ? { attachment: inp.attachment } : {}),
      openingKey,
      ...(opKey ? { opKey } : {}),
      document: inp.document,
    },
  };
}

export type ReversalBuildResult =
  | { ok: true; entry: JEntry }
  | { ok: false; error: string };

/** Build a validated, one-time reversal without mutating the source entry. */
export function buildReversalEntry(
  original: JEntry,
  entries: JEntry[],
  date: string,
  user: string,
  reason?: string,
): ReversalBuildResult {
  if (!entries.some((entry) => entry.id === original.id) ||
      original.status !== "posted" ||
      original.reversedBy ||
      original.type === "reversal" ||
      Boolean(original.reverses) ||
      entries.some((entry) => entry.reverses === original.id)) {
    return { ok: false, error: "يسمح بعكس القيد المرحّل الأصلي مرة واحدة فقط، ولا يمكن عكس قيد عكسي." };
  }
  const reversal: JEntry = {
    id: nextId(entries),
    no: nextNo(entries, "JV"),
    date,
    desc: `قيد عكسي للقيد ${original.no}${reason ? ` – السبب: ${reason}` : ""}`,
    type: "reversal",
    cur: original.cur,
    rate: original.rate,
    ...(original.rateBaseCurrency ? { rateBaseCurrency: original.rateBaseCurrency } : {}),
    ...(original.baseRate !== undefined ? { baseRate: original.baseRate } : {}),
    ...(original.baseRateCurrency ? { baseRateCurrency: original.baseRateCurrency } : {}),
    lines: original.lines.map((line) => ({ ...line, dr: line.cr, cr: line.dr })),
    status: "posted",
    auto: true,
    user,
    reverses: original.id,
    ...(reason?.trim() ? { reversalReason: reason.trim() } : {}),
    reversedAt: new Date().toISOString(),
    reversedByUser: user,
  };
  const errors = validateEntry({
    date: reversal.date,
    desc: reversal.desc,
    type: reversal.type,
    cur: reversal.cur,
    rate: reversal.rate,
    lines: reversal.lines,
    auto: reversal.auto,
    reverses: reversal.reverses,
  }, "post");
  return errors.length
    ? { ok: false, error: errors[0] }
    : { ok: true, entry: reversal };
}

export const TYPE_LABEL: Record<EntryType, string> = {
  opening: "افتتاحي", sales: "مبيعات", purchase: "مشتريات", receipt: "سند قبض",
  payment: "سند صرف", expense: "مصروف", manual: "يدوي", depreciation: "إهلاك",
  fx: "فروق عملة", reversal: "عكسي", return: "مرتجع", adjustment: "تسوية", transfer: "تحويل",
};
export const TYPE_PREFIX: Record<EntryType, string> = {
  opening: "JV", sales: "INV", purchase: "PUR", receipt: "RV", payment: "PV", expense: "PV",
  manual: "JV", depreciation: "JV", fx: "JV", reversal: "JV", return: "SR", adjustment: "JV", transfer: "JV",
};

/* ------------------------- التنبيهات والشذوذ ------------------------- */

export interface Anomaly { id: string; entryId: string; text: string; level: "danger" | "warn" }

export function findAnomalies(es: JEntry[]): Anomaly[] {
  const out: Anomaly[] = [];
  for (const e of es) {
    if (e.status === "draft") {
      const t = entryTotals(e.lines);
      if (Math.abs(t.diff) >= 0.005)
        out.push({ id: `u-${e.id}`, entryId: e.id, level: "danger", text: `المسودة ${e.no} غير متوازنة (الفرق ${Math.abs(t.diff).toLocaleString("en-US")}) ولا يمكن ترحيلها.` });
    }
  }
  // مبالغ شاذة لكل حساب مصروف
  const stats = new Map<string, { n: number; sum: number }>();
  for (const e of posted(es)) {
    if (e.type === "reversal" || e.reversedBy) continue;
    for (const l of e.lines) {
      const a = accMap.get(l.acc);
      if (a?.type !== "expense" || a.role === "cogs") continue;
      const v = lineBase(e, l).dr;
      if (!v) continue;
      const s = stats.get(l.acc) ?? { n: 0, sum: 0 };
      s.n++; s.sum += v; stats.set(l.acc, s);
    }
  }
  for (const e of posted(es)) {
    if (e.type === "reversal" || e.reversedBy) continue;
    for (const l of e.lines) {
      const a = accMap.get(l.acc);
      const s = stats.get(l.acc);
      if (a?.type !== "expense" || !s || s.n < 4 || a.role === "cogs") continue;
      const v = lineBase(e, l).dr;
      const avgOthers = (s.sum - v) / (s.n - 1);
      if (v > avgOthers * 2.5 && v > 1_000_000)
        out.push({ id: `a-${e.id}`, entryId: e.id, level: "warn", text: `القيد ${e.no} على «${a.name}» بمبلغ ${v.toLocaleString("en-US")} يزيد ${(v / avgOthers).toFixed(1)} ضعفاً عن متوسط الحساب (${Math.round(avgOthers).toLocaleString("en-US")}).` });
    }
  }
  // قيود يدوية في يوم الجمعة
  for (const e of posted(es)) {
    if (!e.auto && e.type !== "opening" && new Date(`${e.date}T00:00:00Z`).getUTCDay() === 5)
      out.push({ id: `f-${e.id}`, entryId: e.id, level: "warn", text: `القيد ${e.no} مسجل بتاريخ يوم عطلة (الجمعة) – يُنصح بمراجعته.` });
  }
  return out;
}

export interface CreditRow { party: string; name: string; balance: number; limit: number; over: number; usage: number }

export function creditStatus(es: JEntry[]): CreditRow[] {
  const bal = partyBalances(es, "customer");
  return [...partyMap.values()].filter((p) => p.kind === "customer" && p.active !== false).map((p) => {
    const balance = bal.get(p.id) ?? 0;
    const limit = p.limit ?? 0;
    return { party: p.id, name: p.name, balance, limit, over: Math.max(0, balance - limit), usage: limit ? balance / limit : 0 };
  }).sort((a, b) => b.usage - a.usage);
}

export interface AppAlert {
  id: string; level: "danger" | "warn" | "info"; title: string; detail: string;
  target?: { kind: "kpi"; key: string } | { kind: "entry"; id: string };
}

export function buildAlerts(es: JEntry[], items: Item[] = [], warehouses: Warehouse[] = []): AppAlert[] {
  const out: AppAlert[] = [];
  const credit = creditStatus(es).filter((c) => c.over > 0);
  for (const c of credit)
    out.push({ id: `cr-${c.party}`, level: "danger", title: `تجاوز حد الائتمان: ${c.name}`, detail: `الرصيد ${Math.round(c.balance).toLocaleString("en-US")} من حد ${c.limit.toLocaleString("en-US")} (تجاوز ${Math.round(c.over).toLocaleString("en-US")})`, target: { kind: "kpi", key: "ar" } });
  for (const a of findAnomalies(es))
    out.push({ id: a.id, level: a.level, title: a.level === "danger" ? "قيد غير متوازن" : "قيد غير طبيعي", detail: a.text, target: { kind: "entry", id: a.entryId } });
  const low = lowStockItems(es, items, warehouses);
  if (low.length)
    out.push({ id: "low-stock", level: "warn", title: `${low.length} أصناف وصلت لحد إعادة الطلب`, detail: low.map((i) => i.name).slice(0, 3).join("، ") + (low.length > 3 ? " …" : ""), target: { kind: "kpi", key: "inventory" } });
  const hasDepr = posted(es).some((e) => e.type === "depreciation" && e.date.startsWith(todayISO().slice(0, 7)));
  if (!hasDepr)
    out.push({ id: "depr", level: "info", title: "قيد الإهلاك الشهري لم يُنشأ بعد", detail: "يُنشأ قيد إهلاك الأصول الثابتة آلياً في نهاية الشهر الحالي." });
  out.push({ id: "period", level: "info", title: "الفترات المالية", detail: "إدارة إقفال الفترات المالية لم تُفعّل بعد؛ لا يفرض النظام تاريخ إقفال تجريبياً على القيود." });
  return out;
}

/* ------------------------- المساعد المحاسبي ------------------------- */

export interface AssistantAnswer {
  title: string;
  lines: string[];
  table?: { head: string[]; rows: string[][] };
  source: string;
}

export const ASSISTANT_QUESTIONS = [
  "كم صافي أرباحي هذا الشهر؟",
  "من أكبر خمسة عملاء مديونية؟",
  "ما أكثر الأصناف مبيعاً؟",
  "ما المصروفات التي ارتفعت؟",
  "هل توجد أخطاء أو قيود غير طبيعية؟",
];

export function answerQuestion(q: string, es: JEntry[], money: (v: number) => string, items: Item[] = []): AssistantAnswer {
  const t = q.replace(/[؟?]/g, "").trim();
  const r = rangeFor("month");
  if (/(ربح|أرباح|صافي)/.test(t)) {
    const s = periodStats(es, r.cur);
    const p = periodStats(es, r.prev!);
    const ch = pctChange(s.netProfit, p.netProfit);
    return {
      title: "صافي الأرباح لهذا الشهر",
      lines: [
        `صافي الربح ${r.label}: ${money(s.netProfit)}${ch === null ? "" : ` (${ch >= 0 ? "ارتفاع" : "انخفاض"} ${Math.abs(ch).toFixed(1)}% عن نفس الفترة من الشهر السابق)`}.`,
      ],
      table: { head: ["البند", "المبلغ"], rows: [
        ["صافي المبيعات", money(s.netSales)], ["تكلفة البضاعة المباعة", money(-s.cogs)],
        ["مجمل الربح", money(s.gross)], ["المصروفات التشغيلية", money(-s.opex)],
        ["إيرادات أخرى (فروق عملة)", money(s.otherIncome)], ["صافي الربح", money(s.netProfit)],
      ] },
      source: "دفتر الأستاذ – القيود المرحّلة فقط",
    };
  }
  if (/(عملاء|عميل|مديونية|ديون)/.test(t)) {
    const bal = partyBalances(es, "customer");
    const rows = [...bal.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return {
      title: "أكبر 5 عملاء مديونية",
      lines: [`إجمالي مديونية الخمسة: ${money(rows.reduce((s, x) => s + x[1], 0))}.`],
      table: { head: ["العميل", "الرصيد", "حد الائتمان"], rows: rows.map(([id, v]) => [partyName(id), money(v), money(partyMap.get(id)?.limit ?? 0)]) },
      source: "حساب العملاء 1121 – أرصدة الأطراف",
    };
  }
  if (/(صنف|أصناف|مبيع)/.test(t) && !/(مصروف)/.test(t)) {
    const soldByItem = new Map<string, number>();
    for (const entry of posted(es)) {
      if (entry.reversedBy || !entry.document) continue;
      const direction = entry.document.kind === "sale" ? 1 : entry.document.kind === "salesReturn" ? -1 : 0;
      if (!direction) continue;
      for (const line of entry.document.lines) {
        soldByItem.set(line.itemCode, (soldByItem.get(line.itemCode) ?? 0) + direction * line.quantity);
      }
    }
    const rows = items.map((item) => ({ ...item, sold: Math.max(0, soldByItem.get(item.code) ?? 0) }))
      .filter((item) => item.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, 5);
    if (!rows.length) return {
      title: "أكثر الأصناف مبيعاً",
      lines: ["لا توجد حركات بيع أصناف مرحّلة ومرتبطة بمستندات فعلية ضمن البيانات الحالية."],
      source: "مستندات البيع والمرتجعات المرحّلة فقط",
    };
    return {
      title: "أكثر الأصناف مبيعاً",
      lines: ["الترتيب بحسب صافي الكميات المباعة بعد خصم مرتجعات المبيعات."],
      table: { head: ["الصنف", "صافي الكمية", "القيمة التقديرية"], rows: rows.map((item) => [item.name, item.sold.toLocaleString("en-US"), money(item.sold * item.price)]) },
      source: "مستندات البيع ومرتجعات البيع المرحّلة، بعد استبعاد القيود المعكوسة",
    };
  }
  if (/(مصروف|ارتفع|زياد)/.test(t)) {
    const rows: { n: string; cur: number; prev: number }[] = [];
    for (const a of ACCOUNTS.filter((x) => x.code.startsWith("52") && x.leaf)) {
      const cur = net(es, (c) => c === a.code, r.cur);
      const prev = net(es, (c) => c === a.code, r.prev!);
      rows.push({ n: a.name, cur, prev });
    }
    const up = rows.filter((x) => x.cur - x.prev > 1000).sort((a, b) => b.cur - b.prev - (a.cur - a.prev));
    return {
      title: "المصروفات التي ارتفعت عن الشهر السابق",
      lines: up.length ? [`ارتفع ${up.length} بند/بنود مقارنةً بنفس الفترة من الشهر السابق.`] : ["لا توجد مصروفات ارتفعت."],
      table: up.length ? { head: ["الحساب", "هذا الشهر", "الشهر السابق", "الفرق"], rows: up.map((x) => [x.n, money(x.cur), money(x.prev), money(x.cur - x.prev)]) } : undefined,
      source: "حسابات المصروفات التشغيلية 52xx – مقارنة فترتين",
    };
  }
  if (/(خطأ|اخطاء|أخطاء|شاذ|غير طبيعي|قيود)/.test(t)) {
    const an = findAnomalies(es);
    return {
      title: "فحص القيود",
      lines: an.length ? an.map((a) => a.text) : ["لم يُكتشف أي قيد غير طبيعي ضمن قواعد الفحص الحالية."],
      source: "قواعد الفحص: توازن المسودات، المبالغ الشاذة، قيود أيام العطل",
    };
  }
  return {
    title: "لا أملك إجابة موثوقة لهذا السؤال",
    lines: ["لن أخترع أرقاماً. أستطيع حالياً الإجابة عن الأسئلة المقترحة أعلاه من بيانات النظام الفعلية. سيدعم المساعد أسئلة حرة عند ربطه بنموذج لغوي مع طبقة بيانات آمنة."],
    source: "—",
  };
}

export const currencySymbol = (c: CurCode) => CURRENCIES[c].symbol;
