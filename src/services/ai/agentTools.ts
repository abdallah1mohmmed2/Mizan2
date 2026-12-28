/**
 * طبقة أدوات وكيل المبيعات الذكي (Client-Side Tool Execution).
 * دوال نقية قابلة للتشغيل في المتصفح (Web / Capacitor Android / Electron)
 * وفي اختبارات Node.js دون أي اعتماد على DOM أو React.
 */
import type { JEntry, Party, Item, Warehouse } from "@/lib/demo-data";
import { partyBalances } from "@/lib/accounting";
import { buildWarehouseBalanceMap, itemWarehouseBalance } from "@/lib/inventory";
import { round2 } from "@/lib/format";
import type { ItemExtendedMeta } from "@/lib/items-pos-store";

/* -------------------------- Tool Declarations -------------------------- */

export const SALES_AGENT_TOOLS = [
  {
    type: "function" as const,
    name: "search_customer",
    description:
      "البحث عن عميل بالاسم أو رقم الهاتف في قاعدة البيانات المحلية وجلب رصيده الحالي وحد الائتمان المتاح.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "اسم العميل أو جزء منه أو رقم هاتفه",
        },
      },
      required: ["query"],
    },
  },
  {
    type: "function" as const,
    name: "search_products",
    description:
      "البحث عن قائمة من الأصناف في المخزون المحلي لجلب الرمز الدقيق وسعر البيع والكمية المتوفرة في المستودع.",
    parameters: {
      type: "object",
      properties: {
        queries: {
          type: "array",
          items: { type: "string" },
          description: "قائمة بأسماء الأصناف أو جزء منها أو الباركود",
        },
      },
      required: ["queries"],
    },
  },
  {
    type: "function" as const,
    name: "draft_sale_invoice",
    description:
      "تجهيز مسودة فاتورة بيع تفاعلية لعرضها على المستخدم قبل الاعتماد النهائي. يتم حساب الأسعار والإجماليات برمجياً من قاعدة البيانات المحلية.",
    parameters: {
      type: "object",
      properties: {
        customerId: {
          type: "string",
          description:
            "معرف العميل exact id كما أعادته أداة search_customer. مطلوب عند البيع الآجل.",
        },
        items: {
          type: "array",
          description: "الأصناف المطلوبة مع الكميات الموجبة",
          items: {
            type: "object",
            properties: {
              productCode: {
                type: "string",
                description: "رمز الصنف exact code كما أعادته أداة search_products",
              },
              quantity: {
                type: "number",
                description: "الكمية المطلوبة (رقم موجب أكبر من صفر)",
              },
            },
            required: ["productCode", "quantity"],
          },
        },
        paymentType: {
          type: "string",
          enum: ["cash", "credit"],
          description: "نوع الدفع: cash (نقدي) أو credit (آجل) فقط. لا يوجد دفع مختلط.",
        },
        paidAmount: {
          type: "number",
          description:
            "المبلغ المدفوع مقدماً عند البيع الآجل فقط (اختياري، الافتراضي 0).",
        },
      },
      required: ["items", "paymentType"],
    },
  },
];

export const SALES_AGENT_SYSTEM_INSTRUCTION = `أنت وكيل مبيعات ومحاسبة ذكي داخل نظام «ميزان الذكي» (Local-First ERP).
مهمتك مساعدة التاجر أو الكاشير في تجهيز مسودات فواتير البيع بسرعة ودقة عالية باللغة العربية.

قواعد عمل صارمة:
1. استخدم دائماً أداتي search_customer و search_products قبل ذكر أي عميل أو سعر أو رصيد أو كمية متوفرة.
2. لا تخترع أو تخمّن أي أسعار أو أرصدة عملاء أو كميات مخزون أو إجماليات فواتير إطلاقاً. الإجمالي يُحسب برمجياً داخل أداة draft_sale_invoice.
3. إذا لم يحدد المستخدم كمية صنف أو كان هناك أكثر من صنف مطابق للبحث بشكل غامض، اسأله بإيجاز ووضوح لتحديد الصنف أو الكمية قبل إنشاء المسودة.
4. إذا لم يحدد المستخدم نوع الدفع (نقدي أم آجل) مع وجود عميل مسمّى، اسأله أو اقترح عليه بوضوح، وعندما تكون جميع البيانات جاهزة استدعِ draft_sale_invoice.
5. أنواع الدفع المسموحة فقط هي: "cash" (نقدي) أو "credit" (آجل). لا يوجد وضع دفع "مختلط". في البيع الآجل يمكن تمرير paidAmount إذا ذكر المستخدم دفعة مقدمة.
6. إذا لم يُعثر على العميل أو الصنف في النتائج المحلية، أبلغ المستخدم بوضوح واطلب اسماً بديلاً.
7. اجعل ردودك قصيرة وعملية ومباشرة بالعربية دون حشو تقني أو ذكر أسماء الأدوات البرمجية.
8. بعد إنشاء مسودة الفاتورة عبر draft_sale_invoice، أخبر المستخدم بإيجاز أن بطاقة المسودة جاهزة للمراجعة والاعتماد والترحيل.`;

/* ----------------------------- Domain Types ---------------------------- */

export interface AgentToolContext {
  parties: Party[];
  items: Item[];
  entries: JEntry[];
  warehouses: Warehouse[];
  warehouseId: string;
  itemMeta?: Record<string, ItemExtendedMeta>;
  defaultTaxRate?: number;
  allowZeroStock?: boolean;
}

export interface CustomerMatch {
  id: string;
  name: string;
  phone: string;
  city: string;
  balance: number;
  limit: number;
  availableCredit: number;
  active: boolean;
}

export interface ProductMatch {
  code: string;
  barcode: string;
  name: string;
  unit: string;
  price: number;
  cost: number;
  stock: number;
  category: string;
}

export interface DraftInvoiceLine {
  productCode: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  availableStock: number;
  lineTotal: number;
  stockWarning?: string;
}

export interface DraftInvoiceData {
  draftId: string;
  createdAt: string;
  customerId: string;
  customerName: string;
  customerBalance: number;
  customerLimit: number;
  paymentType: "cash" | "credit";
  paidAmount: number;
  dueAmount: number;
  warehouseId: string;
  warehouseName: string;
  taxRate: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  lines: DraftInvoiceLine[];
  warnings: string[];
}

export type AgentToolResult = {
  output: Record<string, unknown>;
  draftInvoice?: DraftInvoiceData;
};

/* ------------------------- Arabic Text Helpers ------------------------- */

const ARABIC_DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;

/** Normalizes Arabic text for resilient local search (hamza variants, taa marbuta, alif maqsura, diacritics). */
export function normalizeArabicText(value: string): string {
  return value
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function scoreMatch(haystack: string, queryNorm: string): number {
  if (!haystack || !queryNorm) return 0;
  if (haystack === queryNorm) return 100;
  if (haystack.startsWith(queryNorm)) return 85;
  if (haystack.includes(queryNorm)) return 70;
  const tokens = queryNorm.split(" ").filter(Boolean);
  if (tokens.length > 1 && tokens.every((t) => haystack.includes(t))) {
    return 60;
  }
  const matchedTokens = tokens.filter((t) => t.length >= 2 && haystack.includes(t)).length;
  if (matchedTokens > 0) return 30 + matchedTokens * 10;
  return 0;
}

/* --------------------------- Tool Executors ---------------------------- */

export function executeSearchCustomer(
  query: string,
  ctx: AgentToolContext,
): { query: string; matches: CustomerMatch[]; totalFound: number } {
  const clean = String(query ?? "").trim();
  const qNorm = normalizeArabicText(clean);
  if (!qNorm) {
    return { query: clean, matches: [], totalFound: 0 };
  }

  const balances = partyBalances(ctx.entries, "customer");
  const customers = ctx.parties.filter((p) => p.kind === "customer" && p.active !== false);

  const ranked = customers
    .map((c) => {
      const nameScore = scoreMatch(normalizeArabicText(c.name), qNorm);
      const phoneScore = c.phone && c.phone.replace(/\s+/g, "").includes(clean.replace(/\s+/g, "")) ? 90 : 0;
      const idScore = c.id.toLowerCase() === qNorm ? 100 : 0;
      const score = Math.max(nameScore, phoneScore, idScore);
      return { customer: c, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.customer.name.localeCompare(b.customer.name, "ar"));

  const matches: CustomerMatch[] = ranked.slice(0, 8).map(({ customer }) => {
    const balance = round2(balances.get(customer.id) ?? 0);
    const limit = round2(customer.limit ?? 0);
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone ?? "",
      city: customer.city ?? "",
      balance,
      limit,
      availableCredit: limit > 0 ? round2(limit - balance) : 0,
      active: customer.active !== false,
    };
  });

  return {
    query: clean,
    matches,
    totalFound: ranked.length,
  };
}

export function executeSearchProducts(
  queries: string[],
  ctx: AgentToolContext,
): {
  warehouseId: string;
  warehouseName: string;
  results: Array<{ query: string; matches: ProductMatch[]; totalFound: number }>;
} {
  const activeItems = ctx.items.filter((i) => i.active !== false);
  const whBalances = buildWarehouseBalanceMap(ctx.entries, ctx.items, ctx.warehouses, ctx.warehouseId);
  const warehouse = ctx.warehouses.find((w) => w.id === ctx.warehouseId) ?? ctx.warehouses[0];

  const cleanQueries = (Array.isArray(queries) ? queries : [])
    .map((q) => String(q ?? "").trim())
    .filter(Boolean)
    .slice(0, 20);

  const results = cleanQueries.map((query) => {
    const qNorm = normalizeArabicText(query);
    const ranked = activeItems
      .map((item) => {
        const nameScore = scoreMatch(normalizeArabicText(item.name), qNorm);
        const codeScore = item.code.toLowerCase() === qNorm ? 100 : item.code.toLowerCase().includes(qNorm) ? 65 : 0;
        const barcodeScore = item.barcode && item.barcode === query ? 100 : item.barcode && item.barcode.includes(query) ? 65 : 0;
        const cat = ctx.itemMeta?.[item.code]?.category ?? "";
        const catScore = cat ? Math.min(45, scoreMatch(normalizeArabicText(cat), qNorm) * 0.6) : 0;
        const score = Math.max(nameScore, codeScore, barcodeScore, catScore);
        return { item, score, cat };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || (whBalances.get(b.item.code) ?? 0) - (whBalances.get(a.item.code) ?? 0));

    const matches: ProductMatch[] = ranked.slice(0, 6).map(({ item, cat }) => ({
      code: item.code,
      barcode: item.barcode ?? "",
      name: item.name,
      unit: item.unit,
      price: round2(item.price),
      cost: round2(item.cost),
      stock: round2(whBalances.get(item.code) ?? 0),
      category: cat || "عام",
    }));

    return {
      query,
      matches,
      totalFound: ranked.length,
    };
  });

  return {
    warehouseId: warehouse?.id ?? ctx.warehouseId,
    warehouseName: warehouse?.name ?? "المستودع الرئيسي",
    results,
  };
}

/** Recalculates totals, tax, stock warnings, and paid/due amounts programmatically from local DB values. */
export function recalculateDraftInvoice(
  draft: Omit<DraftInvoiceData, "subtotal" | "taxAmount" | "total" | "dueAmount" | "warnings"> & {
    warnings?: string[];
  },
  ctx: AgentToolContext,
): DraftInvoiceData {
  const balances = partyBalances(ctx.entries, "customer");
  const customer = draft.customerId
    ? ctx.parties.find((p) => p.id === draft.customerId && p.kind === "customer" && p.active !== false)
    : undefined;

  const customerBalance = customer ? round2(balances.get(customer.id) ?? 0) : 0;
  const customerLimit = customer ? round2(customer.limit ?? 0) : 0;
  const warehouse = ctx.warehouses.find((w) => w.id === draft.warehouseId) ?? ctx.warehouses[0];
  const whId = warehouse?.id ?? draft.warehouseId;

  const warnings: string[] = [];
  let subtotal = 0;

  const lines: DraftInvoiceLine[] = draft.lines.map((line) => {
    const dbItem = ctx.items.find((i) => i.code === line.productCode && i.active !== false);
    const availableStock = dbItem
      ? round2(itemWarehouseBalance(ctx.entries, ctx.items, ctx.warehouses, dbItem.code, whId))
      : 0;
    const unitPrice = dbItem ? round2(dbItem.price) : round2(line.unitPrice);
    const unitCost = dbItem ? round2(dbItem.cost) : round2(line.unitCost);
    const qty = Number.isFinite(line.quantity) && line.quantity > 0 ? round2(line.quantity) : 0;
    const lineTotal = round2(qty * unitPrice);
    subtotal = round2(subtotal + lineTotal);

    let stockWarning: string | undefined;
    if (!dbItem) {
      stockWarning = "الصنف غير متاح أو غير نشط في النظام.";
      warnings.push(`الصنف «${line.productName}» لم يعد نشطاً.`);
    } else if (!ctx.allowZeroStock && qty > availableStock + 0.0001) {
      stockWarning = `الكمية المطلوبة (${qty}) تتجاوز المتاح في المستودع (${availableStock}).`;
      warnings.push(`رصيد «${dbItem.name}» غير كافٍ (المتاح: ${availableStock} ${dbItem.unit}).`);
    }

    return {
      productCode: dbItem?.code ?? line.productCode,
      productName: dbItem?.name ?? line.productName,
      unit: dbItem?.unit ?? line.unit,
      quantity: qty,
      unitPrice,
      unitCost,
      availableStock,
      lineTotal,
      stockWarning,
    };
  });

  const taxRate = Number.isFinite(draft.taxRate) && draft.taxRate > 0 ? round2(draft.taxRate) : 0;
  const taxAmount = taxRate > 0 ? round2((subtotal * taxRate) / 100) : 0;
  const total = round2(subtotal + taxAmount);

  const paymentType: "cash" | "credit" = draft.paymentType === "credit" ? "credit" : "cash";
  let paidAmount = total;
  let dueAmount = 0;

  if (paymentType === "credit") {
    paidAmount = round2(Math.min(total, Math.max(0, Number.isFinite(draft.paidAmount) ? draft.paidAmount : 0)));
    dueAmount = round2(Math.max(0, total - paidAmount));
    if (!customer) {
      warnings.push("يرجى اختيار عميل لإتمام البيع الآجل.");
    } else if (customerLimit > 0 && customerBalance + dueAmount > customerLimit + 0.005) {
      warnings.push(
        `المتبقي الآجل سيُجاوز حد الائتمان للعميل (${round2(customerBalance + dueAmount)} من ${customerLimit}).`,
      );
    }
  }

  return {
    ...draft,
    customerId: customer?.id ?? draft.customerId,
    customerName: customer?.name ?? (draft.customerName || "عميل نقدي"),
    customerBalance,
    customerLimit,
    paymentType,
    paidAmount,
    dueAmount,
    warehouseId: whId,
    warehouseName: warehouse?.name ?? draft.warehouseName,
    taxRate,
    subtotal,
    taxAmount,
    total,
    lines,
    warnings,
  };
}

export function executeDraftSaleInvoice(
  args: Record<string, unknown>,
  ctx: AgentToolContext,
): AgentToolResult {
  const rawPayment = String(args.paymentType ?? "cash").toLowerCase();
  if (rawPayment !== "cash" && rawPayment !== "credit") {
    return {
      output: {
        ok: false,
        error: "نوع الدفع المسموح هو cash (نقدي) أو credit (آجل) فقط.",
      },
    };
  }
  const paymentType: "cash" | "credit" = rawPayment;

  const customerId = typeof args.customerId === "string" ? args.customerId.trim() : "";
  const customer = customerId
    ? ctx.parties.find((p) => p.id === customerId && p.kind === "customer" && p.active !== false)
    : undefined;

  if (paymentType === "credit" && !customer) {
    return {
      output: {
        ok: false,
        error: "البيع الآجل يتطلب تحديد عميل صحيح عبر أداة search_customer أولاً.",
      },
    };
  }
  if (customerId && !customer) {
    return {
      output: {
        ok: false,
        error: `لم يتم العثور على عميل بالمعرف ${customerId}. استخدم search_customer للتحقق.`,
      },
    };
  }

  const rawItems = Array.isArray(args.items) ? args.items : [];
  if (rawItems.length === 0) {
    return {
      output: { ok: false, error: "يجب تحديد صنف واحد على الأقل لتجهيز مسودة الفاتورة." },
    };
  }

  // Merge duplicate item codes cleanly while validating existence and positive quantities.
  const merged = new Map<string, number>();
  for (const row of rawItems) {
    if (!row || typeof row !== "object") continue;
    const obj = row as Record<string, unknown>;
    const code = String(obj.productCode ?? obj.code ?? "").trim();
    const qty = Number(obj.quantity);
    if (!code) {
      return { output: { ok: false, error: "رمز الصنف مفقود في أحد السطور." } };
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      return { output: { ok: false, error: `كمية الصنف ${code} يجب أن تكون رقماً موجباً.` } };
    }
    const found = ctx.items.find(
      (i) => i.active !== false && i.code.toLowerCase() === code.toLowerCase(),
    );
    if (!found) {
      return {
        output: {
          ok: false,
          error: `الصنف بالرمز ${code} غير موجود أو غير نشط. استخدم search_products للتحقق.`,
        },
      };
    }
    merged.set(found.code, round2((merged.get(found.code) ?? 0) + qty));
  }

  const lines: DraftInvoiceLine[] = [];
  for (const [code, quantity] of merged.entries()) {
    const item = ctx.items.find((i) => i.code === code)!;
    lines.push({
      productCode: item.code,
      productName: item.name,
      unit: item.unit,
      quantity,
      unitPrice: round2(item.price),
      unitCost: round2(item.cost),
      availableStock: 0,
      lineTotal: 0,
    });
  }

  const warehouse = ctx.warehouses.find((w) => w.id === ctx.warehouseId) ?? ctx.warehouses[0];
  const rawPaid = Number(args.paidAmount);
  const draft = recalculateDraftInvoice(
    {
      draftId: `DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      customerId: customer?.id ?? "",
      customerName: customer?.name ?? "عميل نقدي",
      customerBalance: 0,
      customerLimit: 0,
      paymentType,
      paidAmount: paymentType === "credit" && Number.isFinite(rawPaid) && rawPaid > 0 ? rawPaid : 0,
      warehouseId: warehouse?.id ?? ctx.warehouseId,
      warehouseName: warehouse?.name ?? "المستودع الرئيسي",
      taxRate: round2(Math.max(0, ctx.defaultTaxRate ?? 0)),
      lines,
    },
    ctx,
  );

  return {
    draftInvoice: draft,
    output: {
      ok: true,
      draftId: draft.draftId,
      customerName: draft.customerName,
      paymentType: draft.paymentType,
      subtotal: draft.subtotal,
      taxAmount: draft.taxAmount,
      total: draft.total,
      paidAmount: draft.paidAmount,
      dueAmount: draft.dueAmount,
      itemCount: draft.lines.length,
      warnings: draft.warnings,
      message: "تم إنشاء مسودة الفاتورة وحساب الإجمالي برمجياً من أسعار قاعدة البيانات المحلية لعرضها للمستخدم للمراجعة والاعتماد.",
    },
  };
}

/** Unified dispatcher invoked by the React client when Gemini returns a function_call step. */
export function executeAgentToolCall(
  name: string,
  rawArgs: unknown,
  ctx: AgentToolContext,
): AgentToolResult {
  const args =
    rawArgs && typeof rawArgs === "object" ? (rawArgs as Record<string, unknown>) : {};

  switch (name) {
    case "search_customer":
      return {
        output: executeSearchCustomer(String(args.query ?? ""), ctx),
      };
    case "search_products": {
      const queries = Array.isArray(args.queries)
        ? args.queries.map((q) => String(q ?? ""))
        : typeof args.query === "string"
          ? [args.query]
          : [];
      return {
        output: executeSearchProducts(queries, ctx),
      };
    }
    case "draft_sale_invoice":
      return executeDraftSaleInvoice(args, ctx);
    default:
      return {
        output: {
          ok: false,
          error: `أداة غير معروفة: ${name}`,
        },
      };
  }
}
