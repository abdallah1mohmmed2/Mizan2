import type { CurCode } from "./format";

const ONES = [
  "", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة",
  "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر",
  "سبعة عشر", "ثمانية عشر", "تسعة عشر",
];
const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const HUNDREDS = [
  "", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة",
  "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة",
];

function under1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h > 0) parts.push(HUNDREDS[h]);
  if (rem > 0) {
    if (rem < 20) {
      parts.push(ONES[rem]);
    } else {
      const o = rem % 10;
      const t = Math.floor(rem / 10);
      if (o > 0) parts.push(`${ONES[o]} و${TENS[t]}`);
      else parts.push(TENS[t]);
    }
  }
  return parts.join(" و");
}

function groupLabel(count: number, singular: string, dual: string, plural: string): string {
  if (count === 1) return singular;
  if (count === 2) return dual;
  if (count >= 3 && count <= 10) return `${under1000(count)} ${plural}`;
  return `${under1000(count)} ${singular}`;
}

export function numberToArabicWords(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (!Number.isFinite(n) || n === 0) return "صفر";

  const parts: string[] = [];
  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1_000);
  const rest = n % 1_000;

  if (billions > 0) parts.push(groupLabel(billions, "مليار", "ملياران", "مليارات"));
  if (millions > 0) parts.push(groupLabel(millions, "مليون", "مليونان", "ملايين"));
  if (thousands > 0) parts.push(groupLabel(thousands, "ألف", "ألفان", "آلاف"));
  if (rest > 0) parts.push(under1000(rest));

  return parts.join(" و");
}

const CUR_WORDS: Record<CurCode, { unit: string; sub: string }> = {
  YER: { unit: "ريال يمني", sub: "فلس" },
  SAR: { unit: "ريال سعودي", sub: "هللة" },
  USD: { unit: "دولار أمريكي", sub: "سنت" },
};

/** تفقيط المبلغ إلى نص عربي رسمي للسندات والحوالات والقيود */
export function tafqeet(amount: number, cur: CurCode): string {
  if (!Number.isFinite(amount) || amount === 0) {
    return `صفر ${CUR_WORDS[cur].unit} فقط لا غير`;
  }
  const abs = Math.abs(amount);
  const intPart = Math.floor(abs);
  const fracPart = Math.round((abs - intPart) * 100);
  const prefix = amount < 0 ? "سالب " : "";
  const curInfo = CUR_WORDS[cur];
  let out = `${prefix}${numberToArabicWords(intPart)} ${curInfo.unit}`;
  if (fracPart > 0) {
    out += ` و${numberToArabicWords(fracPart)} ${curInfo.sub}`;
  }
  return `${out} فقط لا غير`;
}

export interface ParsedRemittance {
  amount?: number;
  refNo?: string;
  sender?: string;
  receiver?: string;
  company?: string;
  currency?: CurCode;
}

/** استخراج بيانات الحوالة تلقائياً من رسالة نصية أو واتساب ملصوقة */
export function parseRemittanceMessage(rawText: string): ParsedRemittance {
  const text = rawText.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).trim();
  if (!text) return {};

  const out: ParsedRemittance = {};

  // Currency detection
  if (/USD|دولار|\$/i.test(text)) out.currency = "USD";
  else if (/SAR|سعودي|ر\.س/i.test(text)) out.currency = "SAR";
  else if (/YER|يمني|ر\.ي/i.test(text)) out.currency = "YER";

  // Amount detection
  const amtMatch = text.match(/(?:مبلغ|بمبلغ|المبلغ|amount|قيمة)\s*[:\-]?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i)
    || text.match(/([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\s*(?:ريال|دولار|YER|SAR|USD)/i);
  if (amtMatch) {
    const val = Number(amtMatch[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) out.amount = val;
  }

  // Reference number
  const refMatch = text.match(/(?:رقم الحوالة|رقم السند|رقم المرجع|الرقم|حوالة رقم|ref|no\.?)\s*[:#\-]?\s*([A-Z0-9\-]{4,24})/i);
  if (refMatch) out.refNo = refMatch[1].trim();

  // Sender / Receiver
  const senderMatch = text.match(/(?:اسم المرسل|المرسل|من)\s*[:\-]\s*([^\n،,|]+?)(?=\s+(?:اسم المستلم|المستلم|إلى|لصالح|رقم|عبر|بواسطة)\s*[:#\-]|[\n،,|]|$)/);
  if (senderMatch) out.sender = senderMatch[1].trim();
  const recvMatch = text.match(/(?:اسم المستلم|المستلم|إلى|لصالح)\s*[:\-]\s*([^\n،,|]+?)(?=\s+(?:اسم المرسل|المرسل|من|رقم|عبر|بواسطة)\s*[:#\-]|[\n،,|]|$)/);
  if (recvMatch) out.receiver = recvMatch[1].trim();

  // Known transfer company names
  const compMatch = text.match(/(?:شركة|عبر|بواسطة|الكريمي|النجم|العمقي|الحزمي|يمن إكسبرس|سويد|دادية|الأمل|القطيبي|ويسترن يونيون)\s*([^\n،,|]{0,25})/);
  if (compMatch) out.company = compMatch[0].trim();

  return out;
}
