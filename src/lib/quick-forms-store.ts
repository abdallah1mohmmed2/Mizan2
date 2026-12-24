import type { CurCode } from "./format";

/** Safe recursive-descent math evaluator (+, -, *, /, parentheses) with no eval/Function. */
export function safeCalcEval(raw: string): number | null {
  const normalized = raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/,/g, "")
    .replace(/\s+/g, "");
  if (!normalized || !/^[0-9+\-*/().]+$/.test(normalized)) return null;

  let pos = 0;
  const peek = () => normalized[pos];
  const next = () => normalized[pos++];

  function parseExpr(): number {
    let val = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = next();
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const op = next();
      const rhs = parseFactor();
      if (op === "/") {
        if (rhs === 0) throw new Error("div0");
        val /= rhs;
      } else {
        val *= rhs;
      }
    }
    return val;
  }

  function parseFactor(): number {
    if (peek() === "+") {
      next();
      return parseFactor();
    }
    if (peek() === "-") {
      next();
      return -parseFactor();
    }
    if (peek() === "(") {
      next();
      const val = parseExpr();
      if (next() !== ")") throw new Error("paren");
      return val;
    }
    const start = pos;
    while (pos < normalized.length && /[0-9.]/.test(normalized[pos])) pos++;
    if (start === pos) throw new Error("num");
    const num = Number(normalized.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("nan");
    return num;
  }

  try {
    const result = parseExpr();
    if (pos !== normalized.length || !Number.isFinite(result)) return null;
    return Math.round(result * 100) / 100;
  } catch {
    return null;
  }
}

export interface CurrencyMeta {
  code: string;
  name: string;
  symbol: string;
  subunit: string;
  buyRate: number;
  sellRate: number;
  isDefault?: boolean;
}

export const CURRENCY_PRESETS: Omit<CurrencyMeta, "buyRate" | "sellRate" | "isDefault">[] = [
  { code: "YER", name: "ريال يمني", symbol: "ر.ي", subunit: "فلس" },
  { code: "SAR", name: "ريال سعودي", symbol: "ر.س", subunit: "هللة" },
  { code: "USD", name: "دولار أمريكي", symbol: "$", subunit: "سنت" },
  { code: "AED", name: "درهم إماراتي", symbol: "د.إ", subunit: "فلس" },
  { code: "KWD", name: "دينار كويتي", symbol: "د.ك", subunit: "فلس" },
  { code: "QAR", name: "ريال قطري", symbol: "ر.ق", subunit: "درهم" },
  { code: "OMR", name: "ريال عماني", symbol: "ر.ع", subunit: "بيسة" },
  { code: "BHD", name: "دينار بحريني", symbol: "د.ب", subunit: "فلس" },
  { code: "JOD", name: "دينار أردني", symbol: "د.أ", subunit: "قرش" },
  { code: "EGP", name: "جنيه مصري", symbol: "ج.م", subunit: "قرش" },
  { code: "EUR", name: "يورو أوروبي", symbol: "€", subunit: "سنت" },
  { code: "GBP", name: "جنيه إسترليني", symbol: "£", subunit: "بنس" },
  { code: "TRY", name: "ليرة تركية", symbol: "₺", subunit: "قرش" },
];

export interface PartyExtraMeta {
  groupName?: string;
  address?: string;
  notes?: string;
  countryCode?: string;
  accountType?: "customer" | "supplier" | "employee" | "expense" | "other";
}

function readJson<T>(storage: Storage | undefined, key: string, fallback: T): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(storage: Storage | undefined, key: string, value: T): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues.
  }
}

export const loadCustomCurrencies = (companyId: string) =>
  readJson<CurrencyMeta[]>(typeof window !== "undefined" ? window.localStorage : undefined, `mizan-currencies-meta:${companyId}`, []);
export const saveCustomCurrencies = (companyId: string, rows: CurrencyMeta[]) =>
  writeJson(typeof window !== "undefined" ? window.localStorage : undefined, `mizan-currencies-meta:${companyId}`, rows);

export const loadPartyExtras = (companyId: string) =>
  readJson<Record<string, PartyExtraMeta>>(typeof window !== "undefined" ? window.localStorage : undefined, `mizan-party-extras:${companyId}`, {});
export const savePartyExtra = (companyId: string, partyKey: string, meta: PartyExtraMeta) => {
  const all = loadPartyExtras(companyId);
  all[partyKey] = meta;
  writeJson(typeof window !== "undefined" ? window.localStorage : undefined, `mizan-party-extras:${companyId}`, all);
};

export const loadDefaultCashAccount = (companyId: string) =>
  typeof window !== "undefined" ? window.localStorage.getItem(`mizan-default-cash:${companyId}`) ?? "" : "";
export const saveDefaultCashAccount = (companyId: string, code: string) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`mizan-default-cash:${companyId}`, code);
  } catch {
    // Ignore quota.
  }
};

export interface InvoicePreset {
  date?: string;
  invoiceMode?: "items" | "free";
  payMode?: "cash" | "credit";
  cur?: CurCode;
  rate?: number;
  warehouseId?: string;
  note?: string;
  partyId?: string;
}

export function savePendingPreAction(key: string, payload: unknown): void {
  writeJson(typeof window !== "undefined" ? window.sessionStorage : undefined, `mizan-pre:${key}`, payload);
}

export function consumePendingPreAction<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  const fullKey = `mizan-pre:${key}`;
  try {
    const raw = window.sessionStorage.getItem(fullKey);
    if (!raw) return null;
    window.sessionStorage.removeItem(fullKey);
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function isSupportedBaseCur(code: string): code is CurCode {
  return code === "YER" || code === "SAR" || code === "USD";
}
