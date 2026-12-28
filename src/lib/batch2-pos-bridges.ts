import type { AgriProductRecord } from "./agri-ops";
import type { ClinicEmrState, ClinicalOrderRecord, MedicalVisitRecord } from "./clinic-emr";
import type { FashionVariantRecord } from "./fashion-ops";
import type { ApplianceDispatchRecord } from "./furniture-ops";
import type { LabSampleRecord } from "./healthcare-ops";
import type { KdsTicketRecord, OrderChannel } from "./hospitality-ops";
import type { MobileDeviceRecord } from "./tech-ops";

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 6)}`;

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

// =============================================================================
// 1. FASHION: Direct Exchange -> Automatic Variant Restock (+1)
// =============================================================================
export function restockExchangedFashionVariant(
  variants: FashionVariantRecord[],
  exchangeLabel: string,
): { nextVariants: FashionVariantRecord[]; restocked: FashionVariantRecord | null } {
  const q = norm(exchangeLabel);
  if (!q) return { nextVariants: variants, restocked: null };

  const matchIdx = variants.findIndex((v) => {
    const barcode = norm(v.barcode || "");
    const combo = norm(`${v.modelName} ${v.size} ${v.color}`);
    const model = norm(v.modelName);
    return (barcode && barcode === q) || (combo && combo.includes(q)) || (model && q.includes(model) && q.includes(norm(v.size || ""))) || model === q;
  });

  if (matchIdx < 0) return { nextVariants: variants, restocked: null };
  const updated = { ...variants[matchIdx], qty: Math.max(0, Number(variants[matchIdx].qty) || 0) + 1 };
  const nextVariants = variants.map((v, i) => (i === matchIdx ? updated : v));
  return { nextVariants, restocked: updated };
}

// =============================================================================
// 2. TECH: Trade-in -> Auto Used Device Intake Record
// =============================================================================
export function buildTradeInUsedDeviceRecord(input: {
  deviceLabel: string;
  serialOrImei: string;
  tradeInValue: number;
  sellerName: string;
  sellerPhone?: string;
  invoiceNo: string;
}): MobileDeviceRecord | null {
  const model = input.deviceLabel.trim();
  const price = Math.max(0, Number(input.tradeInValue) || 0);
  if (!model || price <= 0) return null;
  const serial = input.serialOrImei.trim() || `TI-${input.invoiceNo}`;
  return {
    id: uid("TI"),
    kind: "device",
    model: `${model} (مستعمل - مقاصة ${input.invoiceNo})`,
    imeiOrBarcode: serial,
    condition: "used",
    warrantyLabel: "وارد مقاصة (Trade-in)",
    price,
    qty: 1,
    sellerName: input.sellerName.trim() || "عميل نقدي",
    sellerPhone: input.sellerPhone?.trim() || undefined,
  };
}

// =============================================================================
// 3. HOSPITALITY: POS Checkout -> Live KDS Kitchen Ticket
// =============================================================================
export function buildPosKdsTicket(input: {
  entryNo: string;
  contextSummary?: string;
  customerName: string;
  orderNote?: string;
  total: number;
  timestamp: string;
  items: { name: string; quantity: number; unit: string }[];
}): KdsTicketRecord {
  const ctx = (input.contextSummary ?? "").toLowerCase();
  let channel: OrderChannel = "takeaway";
  if (ctx.includes("طاولة") || ctx.includes("صالة") || ctx.includes("عوائل") || ctx.includes("dine")) {
    channel = "dine_in";
  } else if (ctx.includes("توصيل") || ctx.includes("دليفري") || ctx.includes("سائق") || ctx.includes("delivery")) {
    channel = "delivery";
  }
  const summary = input.items.map((i) => `${i.name} ×${i.quantity}`).join(" · ");
  return {
    id: `KDS-${input.entryNo}`,
    channel,
    tableOrCustomer: input.contextSummary?.trim() || input.customerName || "طلب كاشير",
    station: "kitchen",
    itemsSummary: summary,
    modifiers: input.orderNote?.trim() || "",
    totalAmount: Math.max(0, Number(input.total) || 0),
    deliveryFee: 0,
    status: "new",
    createdAtTime: input.timestamp,
    createdAtIso: new Date().toISOString(),
  };
}

// =============================================================================
// 4. FURNITURE & APPLIANCES: POS Checkout -> Auto Warranty & Delivery Record
// =============================================================================
function addMonthsIso(dateIso: string, months: number): string {
  const ms = Date.parse(`${dateIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(ms)) return dateIso;
  const d = new Date(ms);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function buildSoldApplianceWarrantyRecords(
  cart: { name: string; quantity: number; unitPrice: number; serialNo?: string }[],
  opts: {
    saleDate: string;
    entryNo: string;
    customerName: string;
    customerPhone?: string;
    warrantyMonths?: number;
    currency?: "YER" | "SAR" | "USD";
  },
): ApplianceDispatchRecord[] {
  const months = opts.warrantyMonths ?? 12;
  const expiry = addMonthsIso(opts.saleDate, months);
  const out: ApplianceDispatchRecord[] = [];
  cart.forEach((line, idx) => {
    const qty = Math.max(1, Math.round(Number(line.quantity) || 1));
    const hasSerial = Boolean(line.serialNo?.trim());
    // Track appliances that have a serial number OR clearly match electrical/home appliance items
    const isApplianceName = /ثلاجة|غسالة|مكيف|تلفاز|شاشة|فرن|سخان|مروحة|مكنسة|خلاط|براد|ديب فريزر/.test(line.name);
    if (!hasSerial && !isApplianceName) return;
    out.push({
      id: uid("APP"),
      ticketNo: `${opts.entryNo}-${idx + 1}`,
      serialNo: line.serialNo?.trim() || `SN-${opts.entryNo}-${idx + 1}`,
      brand: "—",
      model: qty > 1 ? `${line.name} (×${qty})` : line.name,
      customerName: opts.customerName.trim() || "عميل نقدي",
      phone: opts.customerPhone?.trim() || "",
      saleDate: opts.saleDate,
      warrantyMonths: months,
      warrantyExpiry: expiry,
      warrantyKind: "agent",
      deliveryAddress: "قيد تأكيد العنوان",
      scheduledDate: opts.saleDate,
      technicianName: "غير معيّن",
      price: Math.max(0, Number(line.unitPrice) || 0) * qty,
      deliveryFee: 0,
      installFee: 0,
      status: "sold",
      notes: `مُنشأ تلقائياً من الكاشير — فاتورة ${opts.entryNo}`,
      currency: opts.currency ?? "YER",
      date: opts.saleDate,
    });
  });
  return out;
}

// =============================================================================
// 5. AGRI: PHI (Safety Period) Alert for Receipts & WhatsApp
// =============================================================================
export interface AgriSafetyWarning {
  itemName: string;
  activeIngredient: string;
  phiDays: number;
  cropType: string;
  text: string;
}

export function findAgriSafetyWarnings(
  soldItems: { name: string }[],
  agriProducts: AgriProductRecord[],
): AgriSafetyWarning[] {
  const warnings: AgriSafetyWarning[] = [];
  const seen = new Set<string>();

  for (const sold of soldItems) {
    const sName = norm(sold.name);
    if (!sName) continue;
    const match = agriProducts.find((p) => {
      const pName = norm(p.name);
      return p.phiDays > 0 && (pName === sName || sName.includes(pName) || (sName.length >= 4 && pName.includes(sName)));
    });
    if (!match || seen.has(match.id)) continue;
    seen.add(match.id);
    warnings.push({
      itemName: match.name,
      activeIngredient: match.activeIngredient,
      phiDays: match.phiDays,
      cropType: match.cropType,
      text: `فترة الأمان (${match.name}): ${match.phiDays} يوم قبل الحصاد${match.cropType ? ` — ${match.cropType}` : ""}`,
    });
  }
  return warnings;
}

// =============================================================================
// 6. HEALTH: Dynamic EMR -> Pharmacy Rx & Lab Sample Queue
// =============================================================================
export interface PendingClinicalOrderItem {
  order: ClinicalOrderRecord;
  visit: MedicalVisitRecord | null;
}

export function extractPendingClinicalOrders(
  emr: ClinicEmrState,
  orderType: "rx" | "lab",
): PendingClinicalOrderItem[] {
  const visitMap = new Map(emr.visits.map((v) => [v.id, v]));
  return emr.orders
    .filter((o) => o.orderType === orderType && o.status !== "completed" && o.status !== "cancelled")
    .map((order) => ({ order, visit: visitMap.get(order.visitId) ?? null }));
}

export function buildLabSampleFromClinicalOrder(
  order: ClinicalOrderRecord,
  visit: MedicalVisitRecord | null,
  date: string,
): LabSampleRecord {
  return {
    id: uid("SMP"),
    date,
    patientName: visit?.patientName || "مراجع عيادة",
    phone: visit?.patientPhone || "",
    testOrPackage: order.details.title || "فحص مخبري",
    referringDoctor: visit?.doctorName || "الطبيب المعالج",
    fee: 0,
    status: "collected",
  };
}

export function markClinicalOrderCompleted(
  emr: ClinicEmrState,
  orderId: string,
): ClinicEmrState {
  return {
    ...emr,
    orders: emr.orders.map((o) =>
      o.id === orderId ? { ...o, status: "completed" } : o,
    ),
  };
}
