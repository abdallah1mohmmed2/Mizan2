export type CurCode = "YER" | "SAR" | "USD";

export const CURRENCIES: Record<CurCode, { name: string; symbol: string; dec: number }> = {
  YER: { name: "ريال يمني", symbol: "ر.ي", dec: 0 },
  SAR: { name: "ريال سعودي", symbol: "ر.س", dec: 2 },
  USD: { name: "دولار أمريكي", symbol: "$", dec: 2 },
};

export const CUR_CODES: CurCode[] = ["YER", "SAR", "USD"];

/** Local calendar date (not UTC), suitable for date inputs and journal documents. */
export function localISODate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export const AR_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

const LRI = "\u2066";
const PDI = "\u2069";

/** يعزل الأرقام اتجاهياً حتى لا ينقلب علامة السالب في الواجهة العربية */
export function fmtNum(n: number, dec = 0): string {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  const s = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  }).format(v);
  return `${LRI}${s}${PDI}`;
}

export function fmtMoney(n: number, cur: CurCode = "YER", dec?: number): string {
  const c = CURRENCIES[cur];
  return `${fmtNum(n, dec ?? c.dec)} ${c.symbol}`;
}

export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  let s: string;
  if (a >= 1_000_000) s = `${(a / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1)} م`;
  else if (a >= 1_000) s = `${(a / 1_000).toFixed(0)} ألف`;
  else s = `${Math.round(a)}`;
  return `${LRI}${sign}${s}${PDI}`;
}

/** تاريخ اليوم بصيغة YYYY-MM-DD حسب المنطقة الزمنية المحلية، دون تحويل UTC. */
export function localISODate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${LRI}${d}/${m}/${y}${PDI}`;
}

export function fmtDateLong(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${AR_MONTHS[m - 1]} ${y}`;
}

export function plain(s: string): string {
  return s.replace(/[\u2066-\u2069]/g, "");
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
