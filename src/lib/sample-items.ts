import type { Item } from "./demo-data";
import { round2 } from "./format";
import type { StockOpeningRow } from "./inventory";
import { DEFAULT_ITEM_CATEGORIES, type ItemExtendedMeta } from "./items-pos-store";

export const SAMPLE_ITEM_PREFIX = "SM-";

const CATEGORY_TEMPLATES: Record<string, { names: string[]; units: string[]; baseCost: number }> = {
  "مواد غذائية": {
    names: ["أرز بسمتي", "سكر ناعم", "طحين أبيض", "زيت طبخ", "معجون طماطم", "مكرونة", "عدس أحمر", "فاصوليا", "حمص حب", "فول مدمس", "شوفان", "برغل ناعم", "سميد", "ملح بحري", "خل أبيض", "عسل طبيعي", "دبس رمان", "طحينة", "حليب بودرة", "جبن شيدر"],
    units: ["كيس", "علبة", "حبة", "كيلو", "كرتون"],
    baseCost: 260,
  },
  "مشروبات": {
    names: ["عصير مانجو", "عصير تفاح", "عصير برتقال", "ماء معدني", "مشروب غازي", "لبن رائب", "شاي أحمر", "شاي أخضر", "قهوة عربية", "نسكافيه", "كاكاو ساخن", "حليب بالشوكولاتة", "مشروب طاقة", "عصير جوافة", "عصير أناناس", "عصير ليمون", "ماء فوار", "كركديه", "زنجبيل بالعسل", "قهوة تركية"],
    units: ["علبة", "باكت", "حبة", "كرتون", "لتر"],
    baseCost: 140,
  },
  "منظفات": {
    names: ["صابون سائل", "مسحوق غسيل", "مطهر أرضيات", "كلوركس", "إسفنج جلي", "مناديل ورقية", "شامبو شعر", "معجون أسنان", "فرشاة أسنان", "منعم أقمشة", "ملمع زجاج", "أكياس قمامة", "معطر جو", "سائل غسيل يدين", "جل تنظيف", "مزيل بقع", "ورق مطبخ", "فوط تنظيف", "صابون قطع", "مبيد حشرات"],
    units: ["حبة", "علبة", "باكت", "كرتون", "لتر"],
    baseCost: 210,
  },
  "إلكترونيات": {
    names: ["شاحن سريع", "كابل USB-C", "سماعة أذن", "بطارية AA", "بطارية AAA", "فلاش ميموري", "ذاكرة SD", "باور بانك", "ماوس لاسلكي", "لوحة مفاتيح", "محول كهرباء", "مصباح LED", "توصيلة كهرباء", "حامل جوال", "لاصق حماية", "غطاء جوال", "مكبر صوت", "راوتر واي فاي", "سماعة بلوتوث", "ساعة ذكية"],
    units: ["قطعة", "حبة", "علبة", "طقم"],
    baseCost: 900,
  },
  "ملابس": {
    names: ["قميص قطني", "بنطال جينز", "تيشيرت رياضي", "جورب قطني", "فانيلة داخلية", "جاكيت خفيف", "شماغ فاخر", "ثوب رجالي", "عباية سادة", "طرحة شيفون", "قبعة صيفية", "وشاح صوفي", "قفازات شتوية", "حزام جلدي", "بجامة قطنية", "سترة أطفال", "بنطال رياضي", "معطف مطر", "منديل جيب", "بدلة تدريب"],
    units: ["قطعة", "زوج", "طقم", "حبة"],
    baseCost: 1100,
  },
  "عام": {
    names: ["دفتر مدرسي", "قلم حبر", "مقص منزلي", "شريط لاصق", "ولاعة", "شمع إنارة", "حبل غسيل", "دلو بلاستيك", "طبق تقديم", "كوب زجاجي", "ملعقة طعام", "سكين مطبخ", "منشفة قطن", "سلة حفظ", "قفل حديد", "مفتاح إنجليزي", "مظلة مطر", "مرآة يد", "حقيبة تسوق", "ميزان مطبخ"],
    units: ["قطعة", "حبة", "باكت", "طقم"],
    baseCost: 180,
  },
  "أخرى": {
    names: ["عطر مركز", "بخور عود", "مسواك طازج", "كريم يدين", "فازلين طبي", "لوشن جسم", "مشط شعر", "مبرد أظافر", "علكة نعناع", "شوكولاتة داكنة", "بسكويت زبدة", "بطاطس مقرمشة", "مكسرات مشكلة", "تمر سكري", "فشار جاهز", "حلوى أطفال", "زبيب أصفر", "لوز محمص", "كاجو مملح", "فستق حلبي"],
    units: ["حبة", "علبة", "كيس", "باكت", "قطعة"],
    baseCost: 220,
  },
};

const VARIANTS = [
  "صغير", "وسط", "كبير", "عائلي", "فاخر", "اقتصادي", "طبيعي", "ممتاز",
  "عبوة مزدوجة", "جديد", "أصلي", "مستورد", "محلي", "حجم خاص", "توفير", "مطور",
];

function makeEan13(seed: number): string {
  const body = `200${String(seed).padStart(9, "0")}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body}${check}`;
}

export interface SampleItemsBatch {
  items: Omit<Item, "sold" | "prevSold">[];
  metaPatch: Record<string, ItemExtendedMeta>;
  stockRows: StockOpeningRow[];
  categoriesUsed: string[];
}

/**
 * Generates `count` (default 1000) distinct Arabic sample items evenly distributed
 * across all provided categories, with unique codes, valid EAN-13 barcodes, and opening stock rows.
 */
export function buildSampleItemsBatch(opts: {
  count?: number;
  categories?: string[];
  existingItems?: Item[];
}): SampleItemsBatch {
  const count = Math.max(1, Math.floor(opts.count ?? 1000));
  const rawCats = (opts.categories ?? []).map((c) => c.trim()).filter(Boolean);
  const categories = Array.from(new Set(rawCats.length > 0 ? rawCats : DEFAULT_ITEM_CATEGORIES));
  const existingCodes = new Set((opts.existingItems ?? []).map((i) => i.code.toUpperCase()));
  const existingBarcodes = new Set((opts.existingItems ?? []).map((i) => i.barcode).filter(Boolean));

  const items: Omit<Item, "sold" | "prevSold">[] = [];
  const metaPatch: Record<string, ItemExtendedMeta> = {};
  const stockRows: StockOpeningRow[] = [];
  const perCatIndex = new Map<string, number>();

  let codeSeq = 1;
  let barcodeSeq = 100001;

  for (let i = 0; i < count; i++) {
    const category = categories[i % categories.length];
    const idxInCat = perCatIndex.get(category) ?? 0;
    perCatIndex.set(category, idxInCat + 1);

    const tpl = CATEGORY_TEMPLATES[category] ?? {
      names: [`صنف ${category}`, `منتج ${category}`, `عرض ${category}`, `مجموعة ${category}`],
      units: ["قطعة", "حبة", "علبة", "كرتون"],
      baseCost: 200,
    };

    const baseName = tpl.names[idxInCat % tpl.names.length];
    const variantRound = Math.floor(idxInCat / tpl.names.length);
    const variant = VARIANTS[variantRound % VARIANTS.length];
    const suffix = variantRound >= VARIANTS.length ? ` ${variantRound - VARIANTS.length + 2}` : "";
    const name = `${baseName} ${variant}${suffix}`.trim();
    const unit = tpl.units[(idxInCat + variantRound) % tpl.units.length];

    let code = `${SAMPLE_ITEM_PREFIX}${String(codeSeq).padStart(4, "0")}`;
    while (existingCodes.has(code)) {
      codeSeq++;
      code = `${SAMPLE_ITEM_PREFIX}${String(codeSeq).padStart(4, "0")}`;
    }
    codeSeq++;
    existingCodes.add(code);

    let barcode = makeEan13(barcodeSeq);
    while (existingBarcodes.has(barcode)) {
      barcodeSeq++;
      barcode = makeEan13(barcodeSeq);
    }
    barcodeSeq++;
    existingBarcodes.add(barcode);

    const cost = round2(tpl.baseCost + ((i * 37) % 900));
    const price = round2(cost + Math.max(50, Math.round((cost * (0.2 + ((i % 4) * 0.05))) / 10) * 10));
    const openingQty = 15 + ((i * 7) % 36);

    items.push({
      code,
      barcode,
      name,
      unit,
      cost,
      price,
      stock: 0,
      reorder: 5,
      active: true,
    });
    metaPatch[code] = {
      category,
      wholesalePrice: round2(price - Math.max(10, Math.round((price - cost) * 0.35))),
    };
    stockRows.push({
      code,
      name,
      unit,
      quantity: openingQty,
      unitCost: cost,
    });
  }

  return { items, metaPatch, stockRows, categoriesUsed: categories };
}
