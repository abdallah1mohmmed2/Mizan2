/**
 * أدوات ضريبة القيمة المضافة متعددة الشرائح وترميز QR (TLV Base64 المتوافق مع ZATCA).
 */
import type { Account, JEntry } from "./demo-data";
import { lineBase, type Range } from "./accounting";
import { round2 } from "./format";

export interface VatPreset {
  id: string;
  label: string;
  rate: number;
}

export const VAT_PRESETS: VatPreset[] = [
  { id: "exempt", label: "معفى / بدون ضريبة (0%)", rate: 0 },
  { id: "gcc5", label: "مخفضة / الإمارات وعُمان (5%)", rate: 5 },
  { id: "bh10", label: "البحرين (10%)", rate: 10 },
  { id: "eg14", label: "مصر (14%)", rate: 14 },
  { id: "sa15", label: "السعودية – ZATCA (15%)", rate: 15 },
  { id: "jo16", label: "الأردن (16%)", rate: 16 },
];

export interface VatRateBucket {
  rateLabel: string;
  ratePct: number | null;
  count: number;
  outputVat: number;
  adjustments: number;
  netVat: number;
}

const RATE_REGEX = /(\d+(?:\.\d+)?)\s*%/;

/** تجميع حركات حساب الضريبة 2103 حسب نسبة الشريحة المستخرجة من بيان القيد أو السطر */
export function buildVatRateBreakdown(
  entries: JEntry[],
  accounts: Account[],
  range?: Range,
  fallbackRate = 0,
): VatRateBucket[] {
  const vatCode = accounts.find((a) => a.code === "2103")?.code ?? "2103";
  const map = new Map<string, VatRateBucket>();

  for (const e of entries) {
    if (e.status !== "posted") continue;
    if (range?.from && e.date < range.from) continue;
    if (range?.to && e.date > range.to) continue;

    for (const l of e.lines) {
      if (l.acc !== vatCode) continue;
      const b = lineBase(e, l);
      const sourceText = `${l.memo ?? ""} ${e.desc ?? ""}`;
      const match = sourceText.match(RATE_REGEX);
      const parsed = match ? Number(match[1]) : (fallbackRate > 0 ? fallbackRate : null);
      const key = parsed !== null && Number.isFinite(parsed) ? `${parsed}%` : "غير محددة";
      const cur = map.get(key) ?? {
        rateLabel: parsed !== null ? `شريحة ${parsed}%` : "غير محددة",
        ratePct: parsed,
        count: 0,
        outputVat: 0,
        adjustments: 0,
        netVat: 0,
      };
      cur.count += 1;
      cur.outputVat = round2(cur.outputVat + b.cr);
      cur.adjustments = round2(cur.adjustments + b.dr);
      cur.netVat = round2(cur.outputVat - cur.adjustments);
      map.set(key, cur);
    }
  }

  return Array.from(map.values()).sort((a, b) => (b.ratePct ?? -1) - (a.ratePct ?? -1));
}

function utf8Bytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/**
 * ترميز TLV Base64 المتوافق مع الفوترة الإلكترونية السعودية (ZATCA المرحلة الأولى):
 * Tag 1: اسم المورد، Tag 2: الرقم الضريبي، Tag 3: الوقت ISO،
 * Tag 4: إجمالي الفاتورة مع الضريبة، Tag 5: مبلغ الضريبة.
 */
export function encodeTlvQrBase64(input: {
  sellerName: string;
  taxNumber: string;
  timestamp: string;
  totalWithVat: number;
  vatAmount: number;
}): string {
  const fields: [number, string][] = [
    [1, input.sellerName.trim()],
    [2, input.taxNumber.trim()],
    [3, input.timestamp.trim()],
    [4, input.totalWithVat.toFixed(2)],
    [5, input.vatAmount.toFixed(2)],
  ];
  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  for (const [tag, value] of fields) {
    const valBytes = utf8Bytes(value);
    if (valBytes.length > 255) throw new Error(`الحقل الضريبي ${tag} أطول من 255 بايت.`);
    const buf = new Uint8Array(2 + valBytes.length);
    buf[0] = tag;
    buf[1] = valBytes.length;
    buf.set(valBytes, 2);
    chunks.push(buf);
    totalLen += buf.length;
  }
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return bytesToBase64(merged);
}
