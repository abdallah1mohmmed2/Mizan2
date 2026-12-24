import type { Item } from "@/lib/demo-data";

export interface ParsedVoiceItem {
  raw: string;
  queryText: string;
  quantity: number;
  item: Item | null;
}

const ARABIC_NUMBER_WORDS: Record<string, number> = {
  "واحد": 1,
  "واحده": 1,
  "اثنين": 2,
  "اثنتين": 2,
  "اتنين": 2,
  "ثلاث": 3,
  "ثلاثه": 3,
  "تلاته": 3,
  "اربع": 4,
  "اربعه": 4,
  "خمس": 5,
  "خمسه": 5,
  "ست": 6,
  "سته": 6,
  "سبع": 7,
  "سبعه": 7,
  "ثمان": 8,
  "ثمانيه": 8,
  "تسع": 9,
  "تسعه": 9,
  "عشر": 10,
  "عشره": 10,
  "احدعشر": 11,
  "اثناعشر": 12,
  "درزن": 12,
  "نص": 0.5,
  "نصف": 0.5,
  "ربع": 0.25,
};

const DUAL_UNIT_WORDS = new Set([
  "حبتين",
  "علبتين",
  "كيسين",
  "كرتونين",
  "قطعتين",
  "كيلوين",
  "مترين",
  "لترين",
  "شدتين",
  "بكتين",
]);

const FILLER_WORDS = new Set([
  "اضف",
  "اضافه",
  "ضيف",
  "سجل",
  "بيع",
  "فاتوره",
  "صنف",
  "اريد",
  "ابغى",
  "ابي",
  "اعطني",
  "هات",
  "من",
  "عدد",
  "حبه",
  "حبات",
  "علبه",
  "علب",
  "كيس",
  "اكياس",
  "كرتون",
  "كراتين",
  "قطعه",
  "قطع",
  "كيلو",
  "جرام",
  "لتر",
  "متر",
  "شده",
  "باكيت",
  "بكت",
  "ب",
  "و",
]);

/** Normalizes Arabic text for resilient voice and catalog matching. */
export function normalizeArabicText(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}.\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Extracts a spoken numeric value (Western/Arabic-Indic digits or Arabic number words including hundreds/thousands). */
export function parseSpokenNumber(raw: string): number | null {
  const norm = normalizeArabicText(raw);
  if (!norm) return null;

  const tokens = norm.split(" ");
  let total = 0;
  let current = 0;
  let found = false;

  const addNumber = (n: number) => {
    current += n;
    found = true;
  };

  for (const rawTok of tokens) {
    const tok = rawTok.length > 2 && rawTok.startsWith("و") && !(rawTok in ARABIC_NUMBER_WORDS)
      ? rawTok.slice(1)
      : rawTok;
    if (/^\d+(?:\.\d+)?$/.test(tok)) {
      const n = Number(tok);
      if (Number.isFinite(n) && n >= 0) addNumber(n);
      continue;
    }
    if (tok === "الف" || tok === "الاف" || tok === "ألف") {
      total += (current > 0 ? current : 1) * 1000;
      current = 0;
      found = true;
      continue;
    }
    if (tok === "الفين") {
      total += 2000;
      current = 0;
      found = true;
      continue;
    }
    if (tok === "مئه" || tok === "مائه" || tok === "ميه") {
      current = current > 0 && current < 10 ? current * 100 : current + 100;
      found = true;
      continue;
    }
    if (tok === "مئتين" || tok === "ميتين" || tok === "مائتين") {
      addNumber(200);
      continue;
    }
    if (tok in ARABIC_NUMBER_WORDS) {
      addNumber(ARABIC_NUMBER_WORDS[tok]);
      continue;
    }
    if (DUAL_UNIT_WORDS.has(tok)) {
      addNumber(2);
      continue;
    }
  }

  if (found) {
    const res = total + current;
    return Number.isFinite(res) && res >= 0 ? res : null;
  }
  const fallback = norm.match(/\d+(?:\.\d+)?/);
  if (fallback) {
    const n = Number(fallback[0]);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

/**
 * Parses an Arabic voice phrase such as "5 حبات سكر" or "خمسة علب عصير"
 * and matches it against the active items catalog.
 */
export function parseVoiceItemCommand(raw: string, catalog: Item[]): ParsedVoiceItem {
  const norm = normalizeArabicText(raw);
  if (!norm) return { raw, queryText: "", quantity: 1, item: null };

  const tokens = norm.split(" ");
  let quantity = 1;
  let qtyExtracted = false;
  const queryTokens: string[] = [];

  for (const tok of tokens) {
    if (!qtyExtracted && /^\d+(?:\.\d+)?$/.test(tok)) {
      const n = Number(tok);
      if (Number.isFinite(n) && n > 0) {
        quantity = n;
        qtyExtracted = true;
        continue;
      }
    }
    if (!qtyExtracted && tok in ARABIC_NUMBER_WORDS) {
      quantity = ARABIC_NUMBER_WORDS[tok];
      qtyExtracted = true;
      continue;
    }
    if (!qtyExtracted && DUAL_UNIT_WORDS.has(tok)) {
      quantity = 2;
      qtyExtracted = true;
      continue;
    }
    if (FILLER_WORDS.has(tok)) continue;
    queryTokens.push(tok);
  }

  const queryText = queryTokens.join(" ").trim() || norm;
  const active = catalog.filter((it) => it.active !== false);

  let bestItem: Item | null = null;
  let bestScore = 0;

  for (const it of active) {
    const nameNorm = normalizeArabicText(it.name);
    const codeNorm = normalizeArabicText(it.code);
    const barcodeNorm = normalizeArabicText(it.barcode || "");

    let score = 0;
    if (codeNorm && (queryText === codeNorm || norm === codeNorm)) score = 100;
    else if (barcodeNorm && (queryText === barcodeNorm || norm === barcodeNorm)) score = 100;
    else if (nameNorm === queryText) score = 95;
    else if (queryText.length >= 2 && nameNorm.includes(queryText)) score = 80;
    else if (nameNorm.length >= 2 && queryText.includes(nameNorm)) score = 75;
    else if (queryTokens.length > 0) {
      const nameWords = nameNorm.split(" ");
      let hits = 0;
      for (const qt of queryTokens) {
        if (qt.length < 2) continue;
        if (nameWords.some((nw) => nw === qt || nw.includes(qt) || qt.includes(nw))) {
          hits += 1;
        }
      }
      if (hits > 0) {
        score = Math.round((hits / Math.max(queryTokens.length, 1)) * 65);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestItem = it;
    }
  }

  return {
    raw,
    queryText,
    quantity: quantity > 0 ? quantity : 1,
    item: bestScore >= 45 ? bestItem : null,
  };
}
