import type { CompanyProfile, Item, JEntry, Party } from "./demo-data";
import type { CurCode } from "./format";

export interface CurrencyMigrationAudit {
  id: string;
  from: CurCode;
  to: CurCode;
  at: string;
  approvedBy: string;
  approvedRate: number;
  factor: number;
  ratesBefore: Record<CurCode, number>;
  ratesAfter: Record<CurCode, number>;
  entriesCount: number;
  itemsCount: number;
  partiesCount: number;
}

export interface CurrencyMigrationInput {
  company: CompanyProfile;
  /** الأساس الفعلي الذي حُسبت به الدفاتر الحالية، لا مجرد قيمة إعداد قديم. */
  ledgerBaseCurrency: CurCode;
  rates: Record<CurCode, number>;
  entries: JEntry[];
  items: Item[];
  parties: Party[];
  target: CurCode;
  approvedBy: string;
  auditId: string;
  at: string;
}

export interface CurrencyMigrationResult {
  company: CompanyProfile;
  rates: Record<CurCode, number>;
  entries: JEntry[];
  items: Item[];
  parties: Party[];
  audit: CurrencyMigrationAudit;
}

const CURRENCIES: CurCode[] = ["YER", "SAR", "USD"];
const closeTo = (a: number, b: number) => Math.abs(a - b) <= 1e-9;

function assertFinitePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new Error(label + " يجب أن يكون رقماً موجباً ومحدوداً.");
}

/**
 * Pure migration builder. It never mutates its input and does not persist anything.
 * Callers must create a local backup and atomically persist the returned snapshot.
 */
export function buildCurrencyMigration(input: CurrencyMigrationInput): CurrencyMigrationResult {
  const { company, rates, entries, items, parties, target } = input;
  if (!CURRENCIES.includes(target)) throw new Error("العملة المستهدفة غير مدعومة.");
  if (!CURRENCIES.includes(company.baseCurrency) || !CURRENCIES.includes(input.ledgerBaseCurrency)) {
    throw new Error("أساس العملة الحالي غير معروف؛ أوقفنا الترحيل لحماية الدفاتر.");
  }
  // Older snapshots may display a selected SAR/USD value even though the
  // ledger engine historically calculated balances in YER. The caller must
  // explicitly identify the verified ledger basis; never infer it from the
  // company setting. The migration then reconciles the setting to the target.
  if (!input.approvedBy.trim() || !input.auditId.trim() || !Number.isFinite(Date.parse(input.at))) {
    throw new Error("بيانات موافقة وسجل الترحيل غير مكتملة.");
  }
  for (const currency of CURRENCIES) assertFinitePositive(rates[currency], "سعر " + currency);
  if (!closeTo(rates[input.ledgerBaseCurrency], 1)) {
    throw new Error("سعر أساس الدفاتر الفعلي يجب أن يساوي 1.");
  }
  if (target === input.ledgerBaseCurrency) throw new Error("العملة المستهدفة هي أساس الدفاتر الفعلي بالفعل.");

  for (const entry of entries) {
    assertFinitePositive(entry.rate, "سعر القيد " + entry.no);
    if (entry.baseRate !== undefined) {
      assertFinitePositive(entry.baseRate, "سعر الأساس للقيد " + entry.no);
      if (entry.baseRateCurrency !== company.baseCurrency) {
        throw new Error("عملة سعر الأساس للقيد " + entry.no + " لا تطابق العملة الأساسية الحالية.");
      }
    }
    if (entry.lines.some((line) => !Number.isFinite(line.dr) || !Number.isFinite(line.cr) || line.dr < 0 || line.cr < 0)) {
      throw new Error("توجد مبالغ غير صالحة في القيد " + entry.no + ".");
    }
    if (entry.status === "posted") {
      const debit = entry.lines.reduce((sum, line) => sum + line.dr, 0);
      const credit = entry.lines.reduce((sum, line) => sum + line.cr, 0);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || Math.abs(debit - credit) >= 0.005) {
        throw new Error("القيد المرحّل " + entry.no + " غير متوازن؛ أوقفنا الترحيل.");
      }
    }
  }
  for (const item of items) {
    if (![item.cost, item.price].every((value) => Number.isFinite(value) && value >= 0)) {
      throw new Error("تكلفة أو سعر الصنف " + item.code + " غير صالح.");
    }
  }
  for (const party of parties) {
    if (party.limit !== undefined && (!Number.isFinite(party.limit) || party.limit < 0)) {
      throw new Error("حد الائتمان للطرف " + party.name + " غير صالح.");
    }
  }

  const approvedRate = rates[target];
  assertFinitePositive(approvedRate, "سعر التحويل المعتمد");
  const factor = 1 / approvedRate;
  assertFinitePositive(factor, "عامل التحويل");
  const ratesAfter = Object.fromEntries(
    CURRENCIES.map((currency) => [currency, currency === target ? 1 : rates[currency] * factor]),
  ) as Record<CurCode, number>;
  if (CURRENCIES.some((currency) => !Number.isFinite(ratesAfter[currency]) || ratesAfter[currency] <= 0)) {
    throw new Error("نتجت أسعار صرف غير صالحة؛ لم يتم إنشاء الترحيل.");
  }

  const migratedEntries = entries.map((entry) => ({
    ...entry,
    rateBaseCurrency: entry.rateBaseCurrency ?? input.ledgerBaseCurrency,
    baseRate: (entry.baseRate ?? entry.rate) * factor,
    baseRateCurrency: target,
  }));
  const migratedItems = items.map((item) => ({
    ...item,
    cost: item.cost * factor,
    price: item.price * factor,
  }));
  const migratedParties = parties.map((party) => ({
    ...party,
    ...(party.limit === undefined ? {} : { limit: party.limit * factor }),
  }));
  if (migratedEntries.some((entry) => !Number.isFinite(entry.baseRate) || (entry.baseRate ?? 0) <= 0) ||
      migratedItems.some((item) => !Number.isFinite(item.cost) || !Number.isFinite(item.price)) ||
      migratedParties.some((party) => party.limit !== undefined && !Number.isFinite(party.limit))) {
    throw new Error("نتجت قيمة غير صالحة أثناء التحويل؛ لم يتم اعتماد أي تغيير.");
  }

  return {
    company: { ...company, baseCurrency: target },
    rates: ratesAfter,
    entries: migratedEntries,
    items: migratedItems,
    parties: migratedParties,
    audit: {
      id: input.auditId,
      from: input.ledgerBaseCurrency,
      to: target,
      at: input.at,
      approvedBy: input.approvedBy,
      approvedRate,
      factor,
      ratesBefore: { ...rates },
      ratesAfter: { ...ratesAfter },
      entriesCount: entries.length,
      itemsCount: items.length,
      partiesCount: parties.length,
    },
  };
}
