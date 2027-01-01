import type { EntryInput } from "./accounting";
import { round2, type CurCode } from "./format";
import {
  computePartialDeliveryBalance,
  computeTechInvoiceSummary,
  type CeramicLotRecord,
  type ConstructionOpsState,
  type TechProjectInvoiceRecord,
  type TruckTripRecord,
  type WorkshopJobRecord,
} from "./construction-ops";

// Safe HTML escaping for printable templates
function esc(v: string | number | undefined | null): string {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function wrapPrintDoc(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  body { font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; color:#0f172a; margin:24px; direction:rtl; font-size:12px; }
  .head { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:14px; }
  .head h1 { font-size:16px; margin:0 0 4px; }
  .muted { color:#64748b; font-size:11px; }
  .grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-bottom:14px; background:#f8fafc; padding:10px; border:1px solid #e2e8f0; border-radius:8px; }
  table { width:100%; border-collapse:collapse; margin-top:8px; }
  th, td { border:1px solid #cbd5e1; padding:6px 8px; text-align:right; font-size:11px; }
  th { background:#f1f5f9; font-weight:700; }
  .sigs { display:flex; justify-content:space-between; margin-top:34px; font-size:11px; color:#334155; }
  .badge { display:inline-block; padding:2px 8px; border-radius:999px; background:#e2e8f0; font-weight:700; font-size:10px; }
  .label-card { border:2px dashed #334155; border-radius:10px; padding:14px; max-width:340px; margin:0 auto; }
</style></head><body>${bodyHtml}</body></html>`;
}

// =============================================================================
// 1. Building Materials Pro (مطاريح ومواد البناء)
// =============================================================================
export interface WeighbridgeTicket {
  id: string;
  date: string;
  plateNo: string;
  driverName: string;
  material: string;
  supplierOrCrusher: string;
  grossKg: number;
  tareKg: number;
  netKg: number;
  note?: string;
}

export interface DriverPayoutRecord {
  id: string;
  date: string;
  driverName: string;
  amount: number;
  note?: string;
}

export interface CrusherAccountRecord {
  id: string;
  date: string;
  supplierName: string;
  supplierPartyId?: string;
  material: string;
  qtyText: string;
  amount: number;
  paidAmount: number;
}

export function computeWeighbridgeNetKg(grossKg: number, tareKg: number): number {
  return round2(Math.max(0, (Number(grossKg) || 0) - (Number(tareKg) || 0)));
}

export function computeDriverAccountSummary(
  trips: TruckTripRecord[],
  payouts: DriverPayoutRecord[],
): { driverName: string; tripsCount: number; earned: number; paid: number; balance: number }[] {
  const map = new Map<string, { tripsCount: number; earned: number; paid: number }>();
  for (const t of trips) {
    const key = t.driverName.trim() || "غير محدد";
    const cur = map.get(key) ?? { tripsCount: 0, earned: 0, paid: 0 };
    cur.tripsCount += 1;
    cur.earned = round2(cur.earned + Math.max(0, t.driverWage));
    map.set(key, cur);
  }
  for (const p of payouts) {
    const key = p.driverName.trim() || "غير محدد";
    const cur = map.get(key) ?? { tripsCount: 0, earned: 0, paid: 0 };
    cur.paid = round2(cur.paid + Math.max(0, p.amount));
    map.set(key, cur);
  }
  return Array.from(map.entries()).map(([driverName, v]) => ({
    driverName,
    tripsCount: v.tripsCount,
    earned: v.earned,
    paid: v.paid,
    balance: round2(v.earned - v.paid),
  }));
}

export function buildDriverPayoutEntry(input: {
  date: string;
  driverName: string;
  amount: number;
  cur?: CurCode;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `صرف أجرة/تصفية سائق القلاب: ${input.driverName}`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines: [
      { acc: "5201", dr: amt, cr: 0, memo: `أجرة سائق — ${input.driverName}` },
      { acc: "1101", dr: 0, cr: amt, memo: "صرف نقدي من الصندوق" },
    ],
  };
}

export function buildPrepaidAdvanceEntry(input: {
  date: string;
  customerName: string;
  material: string;
  amount: number;
  cur?: CurCode;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `دفعة مقدمة مواد بناء (${input.material}) — ${input.customerName}`,
    type: "receipt",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines: [
      { acc: "1101", dr: amt, cr: 0, memo: `تحصيل مقدم — ${input.customerName}` },
      { acc: "4101", dr: 0, cr: amt, memo: `مبيعات مواد بناء مدفوعة مقدماً (${input.material})` },
    ],
  };
}

/** Balanced crusher/factory purchase entry (Dr 1131 Inventory / Cr 1101 Cash paid & Cr 2101 AP balance). */
export function buildCrusherPurchaseEntry(input: {
  date: string;
  supplierName: string;
  supplierPartyId?: string;
  material: string;
  qtyText?: string;
  amount: number;
  paidAmount: number;
  cur?: CurCode;
}): EntryInput {
  const total = round2(Math.max(0, input.amount));
  const paid = round2(Math.min(total, Math.max(0, input.paidAmount)));
  const due = round2(Math.max(0, total - paid));
  const desc = `توريد من كسارة/مصنع: ${input.supplierName} — ${input.material}${input.qtyText ? ` (${input.qtyText})` : ""}`;
  const lines: EntryInput["lines"] = [{ acc: "1131", dr: total, cr: 0, memo: desc }];
  if (paid > 0) lines.push({ acc: "1101", dr: 0, cr: paid, memo: `دفعة نقدية — ${input.supplierName}` });
  if (due > 0) {
    lines.push({
      acc: "2101",
      dr: 0,
      cr: due,
      ...(input.supplierPartyId ? { party: input.supplierPartyId } : {}),
      memo: `ذمة كسارة/مصنع — ${input.supplierName}`,
    });
  }
  return {
    date: input.date,
    desc,
    type: "purchase",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines,
  };
}

/** Balanced payment entry settling an open crusher/factory payable (Dr 2101 AP / Cr 1101 Cash). */
export function buildCrusherPaymentEntry(input: {
  date: string;
  supplierName: string;
  supplierPartyId?: string;
  amount: number;
  note?: string;
  cur?: CurCode;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  const desc = `سداد مستحق كسارة/مصنع: ${input.supplierName}${input.note ? ` — ${input.note}` : ""}`;
  return {
    date: input.date,
    desc,
    type: "payment",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines: [
      {
        acc: "2101",
        dr: amt,
        cr: 0,
        ...(input.supplierPartyId ? { party: input.supplierPartyId } : {}),
        memo: desc,
      },
      { acc: "1101", dr: 0, cr: amt, memo: `صرف نقدي — ${input.supplierName}` },
    ],
  };
}

export interface BuildingMaterialsOpsSummary {
  totalTrips: number;
  totalRevenue: number;
  totalDriverWages: number;
  totalVehicleExpenses: number;
  netFleetProfit: number;
  unpaidDriverBalance: number;
  openPrepaidOrders: number;
  totalCrusherDue: number;
  totalWeighTickets: number;
}

/** Aggregates fleet profitability, unpaid driver wages, open partial deliveries, and crusher payables. */
export function summarizeBuildingMaterialsOps(
  state: Pick<ConstructionOpsState, "trips" | "vehicleExpenses" | "prepaidOrders">,
  pro: Pick<ConstructionProState, "driverPayouts" | "crusherAccounts" | "weighTickets">,
): BuildingMaterialsOpsSummary {
  const totalRevenue = round2(state.trips.reduce((s, t) => s + Math.max(0, t.tripRevenue), 0));
  const totalDriverWages = round2(state.trips.reduce((s, t) => s + Math.max(0, t.driverWage), 0));
  const totalVehicleExpenses = round2(state.vehicleExpenses.reduce((s, e) => s + Math.max(0, e.amount), 0));
  const netFleetProfit = round2(totalRevenue - totalDriverWages - totalVehicleExpenses);
  const driverSummary = computeDriverAccountSummary(state.trips, pro.driverPayouts);
  const unpaidDriverBalance = round2(driverSummary.reduce((s, d) => s + Math.max(0, d.balance), 0));
  const openPrepaidOrders = state.prepaidOrders.filter((o) => !computePartialDeliveryBalance(o).completed).length;
  const totalCrusherDue = round2(
    pro.crusherAccounts.reduce((s, c) => s + Math.max(0, (Number(c.amount) || 0) - (Number(c.paidAmount) || 0)), 0),
  );
  return {
    totalTrips: state.trips.length,
    totalRevenue,
    totalDriverWages,
    totalVehicleExpenses,
    netFleetProfit,
    unpaidDriverBalance,
    openPrepaidOrders,
    totalCrusherDue,
    totalWeighTickets: pro.weighTickets.length,
  };
}

export function buildDispatchSlipHtml(input: {
  companyName: string;
  slipNo: string;
  date: string;
  plateNo: string;
  driverName: string;
  material: string;
  qtyText: string;
  destination: string;
  netKg?: number;
  note?: string;
}): string {
  return wrapPrintDoc(
    `بوليصة تحميل ${input.slipNo}`,
    `<div class="head">
      <div><h1>${esc(input.companyName)}</h1><div class="muted">بوليصة تحميل وتوصيل مواد بناء (Dispatch / POD)</div></div>
      <div><div>رقم البوليصة: <strong>${esc(input.slipNo)}</strong></div><div class="muted">التاريخ: ${esc(input.date)}</div></div>
    </div>
    <div class="grid">
      <div>رقم القلاب / اللوحة: <strong>${esc(input.plateNo)}</strong></div>
      <div>السائق: <strong>${esc(input.driverName)}</strong></div>
      <div>المادة المحمّلة: <strong>${esc(input.material)}</strong></div>
      <div>الكمية: <strong>${esc(input.qtyText)}</strong></div>
      <div>وجهة التفريغ / الموقع: <strong>${esc(input.destination)}</strong></div>
      <div>الصافي بالميزان: <strong>${input.netKg ? `${esc(input.netKg)} كجم` : "—"}</strong></div>
    </div>
    ${input.note ? `<p><strong>ملاحظات:</strong> ${esc(input.note)}</p>` : ""}
    <div class="sigs">
      <span>توقيع أمين المطرح: __________________</span>
      <span>توقيع السائق: __________________</span>
      <span>توقيع استلام الموقع: __________________</span>
    </div>`,
  );
}

// =============================================================================
// 2. Plumbing, Electrical & Paint Pro (السباكة والكهرباء والدهانات)
// =============================================================================
export interface TechPayoutRecord {
  id: string;
  date: string;
  technicianName: string;
  amount: number;
  note?: string;
}

export interface UnitConversionPreset {
  id: string;
  label: string;
  fromUnit: string;
  toUnit: string;
  factor: number;
}

export const PLUMBING_UNIT_PRESETS: UnitConversionPreset[] = [
  { id: "wire_coil", label: "لفة سلك كهرباء (100 ياردة ≈ 91.4 م)", fromUnit: "لفة", toUnit: "متر", factor: 91.4 },
  { id: "wire_100m", label: "لفة سلك قياسي (100 م)", fromUnit: "لفة", toUnit: "متر", factor: 100 },
  { id: "pipe_len", label: "ماسورة قياسية (4 متر)", fromUnit: "ماسورة", toUnit: "متر", factor: 4 },
  { id: "pipe_bundle", label: "ربطة مواسير (10 مواسير)", fromUnit: "ربطة", toUnit: "ماسورة", factor: 10 },
  { id: "barrel_gal", label: "برميل دهان (≈ 4.5 جالون / 18 لتر)", fromUnit: "برميل", toUnit: "جالون", factor: 4.5 },
  { id: "carton_pcs", label: "كرتون مفاتيح/أفياش (10 حبات)", fromUnit: "كرتون", toUnit: "حبة", factor: 10 },
];

export function computeUnitConversion(qty: number, factor: number): number {
  return round2(Math.max(0, Number(qty) || 0) * Math.max(0, Number(factor) || 0));
}

export function computeTechnicianTotals(
  invoices: TechProjectInvoiceRecord[],
  payouts: TechPayoutRecord[],
): { technicianName: string; invoicesCount: number; netSales: number; points: number; earned: number; paid: number; balance: number }[] {
  const map = new Map<string, { count: number; sales: number; points: number; earned: number; paid: number }>();
  for (const inv of invoices) {
    const key = inv.technicianName.trim() || "غير محدد";
    const s = computeTechInvoiceSummary(inv);
    const cur = map.get(key) ?? { count: 0, sales: 0, points: 0, earned: 0, paid: 0 };
    cur.count += 1;
    cur.sales = round2(cur.sales + s.netAmount);
    cur.points += s.loyaltyPoints;
    cur.earned = round2(cur.earned + s.commissionAmount);
    map.set(key, cur);
  }
  for (const p of payouts) {
    const key = p.technicianName.trim() || "غير محدد";
    const cur = map.get(key) ?? { count: 0, sales: 0, points: 0, earned: 0, paid: 0 };
    cur.paid = round2(cur.paid + Math.max(0, p.amount));
    map.set(key, cur);
  }
  return Array.from(map.entries()).map(([technicianName, v]) => ({
    technicianName,
    invoicesCount: v.count,
    netSales: v.sales,
    points: v.points,
    earned: v.earned,
    paid: v.paid,
    balance: round2(v.earned - v.paid),
  }));
}

export function buildTechCommissionPayoutEntry(input: {
  date: string;
  technicianName: string;
  amount: number;
  cur?: CurCode;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `صرف عمولة فني (${input.technicianName})`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines: [
      { acc: "5205", dr: amt, cr: 0, memo: `عمولة تسويق/فني — ${input.technicianName}` },
      { acc: "1101", dr: 0, cr: amt, memo: "صرف نقدي من الصندوق" },
    ],
  };
}

export function buildPaintLabelHtml(input: {
  companyName: string;
  date: string;
  customerName: string;
  colorCode: string;
  colorName: string;
  baseItem: string;
  baseQty: number;
  tinters: string;
}): string {
  return wrapPrintDoc(
    `ملصق لون ${input.colorCode}`,
    `<div class="label-card">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cbd5e1;padding-bottom:6px;margin-bottom:8px;">
        <strong>${esc(input.companyName)}</strong>
        <span class="badge">${esc(input.date)}</span>
      </div>
      <div style="font-size:20px;font-weight:900;letter-spacing:1px;text-align:center;margin:8px 0;">${esc(input.colorCode)}</div>
      <div style="text-align:center;font-weight:700;margin-bottom:10px;">${esc(input.colorName)}</div>
      <div style="font-size:11px;line-height:1.7;">
        <div>العميل: <strong>${esc(input.customerName)}</strong></div>
        <div>الأساس: <strong>${esc(input.baseItem)} (${esc(input.baseQty)})</strong></div>
        <div>الصبغات: <strong>${esc(input.tinters)}</strong></div>
      </div>
      <div style="margin-top:8px;text-align:center;font-size:10px;color:#64748b;">احتفظ بهذا الملصق لإعادة خلط نفس الدرجة لاحقاً</div>
    </div>`,
  );
}

// =============================================================================
// 3. Aluminum, Welding & Carpentry Pro (ورش الألمنيوم والحدادة والنجارة)
// =============================================================================
export interface CutBarResult {
  barIndex: number;
  cutsMm: number[];
  usedMm: number;
  wasteMm: number;
}

export interface LinearOptimizationResult {
  stockLengthMm: number;
  kerfMm: number;
  barsCount: number;
  bars: CutBarResult[];
  totalNeededMm: number;
  totalStockMm: number;
  totalWasteMm: number;
  efficiencyPct: number;
}

/** 1D First-Fit Decreasing cutting optimizer factoring saw kerf width. */
export function optimizeLinearCuts(input: {
  stockLengthMm: number;
  kerfMm: number;
  pieces: { lengthMm: number; qty: number }[];
}): LinearOptimizationResult {
  const stock = Math.max(100, Math.round(input.stockLengthMm || 6000));
  const kerf = Math.max(0, Math.round(input.kerfMm || 0));
  const expanded: number[] = [];
  for (const p of input.pieces) {
    const len = Math.round(p.lengthMm || 0);
    const q = Math.max(0, Math.floor(p.qty || 0));
    if (len <= 0 || len > stock || q <= 0) continue;
    for (let i = 0; i < q; i++) expanded.push(len);
  }
  expanded.sort((a, b) => b - a);

  const bins: { cuts: number[]; used: number }[] = [];
  for (const len of expanded) {
    let placed = false;
    for (const bin of bins) {
      const add = bin.cuts.length > 0 ? len + kerf : len;
      if (bin.used + add <= stock) {
        bin.cuts.push(len);
        bin.used += add;
        placed = true;
        break;
      }
    }
    if (!placed) bins.push({ cuts: [len], used: len });
  }

  const bars: CutBarResult[] = bins.map((b, i) => ({
    barIndex: i + 1,
    cutsMm: b.cuts,
    usedMm: b.used,
    wasteMm: Math.max(0, stock - b.used),
  }));
  const totalNeededMm = expanded.reduce((s, n) => s + n, 0);
  const totalStockMm = bars.length * stock;
  const totalWasteMm = Math.max(0, totalStockMm - totalNeededMm);
  const efficiencyPct = totalStockMm > 0 ? round2((totalNeededMm / totalStockMm) * 100) : 0;
  return { stockLengthMm: stock, kerfMm: kerf, barsCount: bars.length, bars, totalNeededMm, totalStockMm, totalWasteMm, efficiencyPct };
}

export interface WorkshopOffcutRecord {
  id: string;
  date: string;
  profileSpec: string;
  lengthMm: number;
  colorFinish: string;
  status: "usable" | "sold_scrap";
  note?: string;
}

export function buildWorkshopDepositEntry(input: {
  date: string;
  customerName: string;
  profileSpec: string;
  amount: number;
  cur?: CurCode;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `استلام عربون أمر ورشة (${input.profileSpec}) — ${input.customerName}`,
    type: "receipt",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines: [
      { acc: "1101", dr: amt, cr: 0, memo: `عربون عميل — ${input.customerName}` },
      { acc: "4101", dr: 0, cr: amt, memo: `دفعة/إيراد أمر تفصيل ورشة (${input.profileSpec})` },
    ],
  };
}

/** Price-free saw/workshop floor execution ticket (hides costs, prices, and profit!). */
export function buildWorkshopJobSheetHtml(companyName: string, job: WorkshopJobRecord): string {
  return wrapPrintDoc(
    `ورقة تشغيل ورشة ${job.id}`,
    `<div class="head">
      <div><h1>${esc(companyName)}</h1><div class="muted">ورقة تشغيل وقص للورشة (بدون أسعار أو هوامش ربح)</div></div>
      <div><div>رقم الأمر: <strong>${esc(job.id)}</strong></div><div class="muted">التسليم المطلوب: ${esc(job.expectedDelivery)}</div></div>
    </div>
    <div class="grid">
      <div>العميل / المشروع: <strong>${esc(job.customerName)}</strong></div>
      <div>المقطع / الخامة: <strong>${esc(job.profileSpec)}</strong></div>
      <div>الأبعاد: <strong>${esc(job.lengthM)} م × ${job.calcMode === "area_m2" ? `${esc(job.widthM)} م` : "طولي"}</strong></div>
      <div>العدد المطلوب: <strong>${esc(job.qty)} قطعة</strong></div>
      <div>إجمالي التمتير: <strong>${esc(job.measuredUnits)} ${job.calcMode === "area_m2" ? "م²" : "م.ط"}</strong></div>
      <div>الزجاج / التشطيب: <strong>${esc(job.glassThickness || "—")}</strong></div>
    </div>
    ${job.sketchNote ? `<p><strong>مواصفات القص والاتجاه والملاحظات الفنية:</strong> ${esc(job.sketchNote)}</p>` : ""}
    <table><thead><tr><th>المرحلة</th><th>المسؤول</th><th>تاريخ الإنجاز</th><th>ملاحظات الجودة</th></tr></thead>
    <tbody>
      <tr><td>أخذ المقاسات والتأكيد</td><td></td><td></td><td></td></tr>
      <tr><td>القص على المنشار</td><td></td><td></td><td></td></tr>
      <tr><td>التجميع / اللحام</td><td></td><td></td><td></td></tr>
      <tr><td>الزجاج / الدهان / الفحص</td><td></td><td></td><td></td></tr>
    </tbody></table>
    <div class="sigs"><span>مسؤول الورشة: __________________</span><span>فني التركيب: __________________</span></div>`,
  );
}

export function buildWorkshopQuoteReceiptHtml(companyName: string, job: WorkshopJobRecord): string {
  const rem = round2(Math.max(0, job.totalPrice - job.depositPaid));
  return wrapPrintDoc(
    `عرض سعر وإيصال عربون ${job.id}`,
    `<div class="head">
      <div><h1>${esc(companyName)}</h1><div class="muted">ملخص أمر التفصيل وإيصال استلام العربون</div></div>
      <div><div>رقم الأمر: <strong>${esc(job.id)}</strong></div><div class="muted">التاريخ: ${esc(job.date)}</div></div>
    </div>
    <div class="grid">
      <div>العميل: <strong>${esc(job.customerName)}</strong></div>
      <div>تاريخ التسليم المتوقع: <strong>${esc(job.expectedDelivery)}</strong></div>
      <div>المواصفة: <strong>${esc(job.profileSpec)}</strong></div>
      <div>الكمية والقياس: <strong>${esc(job.qty)} قطعة (${esc(job.measuredUnits)} ${job.calcMode === "area_m2" ? "م²" : "م.ط"})</strong></div>
      <div>إجمالي القيمة: <strong>${esc(job.totalPrice.toLocaleString("en-US"))}</strong></div>
      <div>العربون المدفوع: <strong>${esc(job.depositPaid.toLocaleString("en-US"))}</strong></div>
      <div>المتبقي عند التسليم: <strong>${esc(rem.toLocaleString("en-US"))}</strong></div>
      <div>الزجاج / الملاحظات: <strong>${esc(job.glassThickness || "—")}</strong></div>
    </div>
    <div class="sigs"><span>توقيع العميل: __________________</span><span>توقيع الإدارة: __________________</span></div>`,
  );
}

// =============================================================================
// 4. Marble, Ceramic & Glass Pro (الرخام والسيراميك والزجاج)
// =============================================================================
export interface RoomMeasurement {
  id: string;
  name: string;
  lengthM: number;
  widthM: number;
  deductAreaM2: number;
}

export interface ShowroomSampleRecord {
  id: string;
  date: string;
  dueDate: string;
  customerName: string;
  phone: string;
  skuName: string;
  shadeCode: string;
  depositAmount: number;
  returned: boolean;
}

export interface ProcessingOrderRecord {
  id: string;
  date: string;
  customerName: string;
  skuName: string;
  operation: "cut" | "bevel_polish" | "skirting" | "glass_drill";
  linearMeters: number;
  ratePerMeter: number;
  totalAmount: number;
  status: "pending" | "done";
  note?: string;
}

export const PROCESSING_OP_LABELS: Record<ProcessingOrderRecord["operation"], string> = {
  cut: "قص ليزر / منشار",
  bevel_polish: "شطف وجلي وتلميع حواف",
  skirting: "تفصيل نعلات / وزر",
  glass_drill: "تخريم ومفصلات زجاج",
};

export function computeMultiRoomCartons(input: {
  rooms: RoomMeasurement[];
  m2PerCarton: number;
  wastePct: number;
  pricePerM2: number;
}): {
  grossAreaM2: number;
  deductedAreaM2: number;
  netAreaM2: number;
  areaWithWasteM2: number;
  cartonsRequired: number;
  billedAreaM2: number;
  totalPrice: number;
} {
  const grossAreaM2 = round2(input.rooms.reduce((s, r) => s + Math.max(0, r.lengthM) * Math.max(0, r.widthM), 0));
  const deductedAreaM2 = round2(input.rooms.reduce((s, r) => s + Math.max(0, r.deductAreaM2 || 0), 0));
  const netAreaM2 = round2(Math.max(0, grossAreaM2 - deductedAreaM2));
  const waste = Math.min(50, Math.max(0, input.wastePct || 0));
  const areaWithWasteM2 = round2(netAreaM2 * (1 + waste / 100));
  const perCarton = Math.max(0.01, input.m2PerCarton || 1);
  const cartonsRequired = Math.ceil(areaWithWasteM2 / perCarton);
  const billedAreaM2 = round2(cartonsRequired * perCarton);
  const totalPrice = round2(billedAreaM2 * Math.max(0, input.pricePerM2 || 0));
  return { grossAreaM2, deductedAreaM2, netAreaM2, areaWithWasteM2, cartonsRequired, billedAreaM2, totalPrice };
}

export function deductCartonsFromLot(
  lots: CeramicLotRecord[],
  skuName: string,
  shadeCode: string,
  qty: number,
): CeramicLotRecord[] {
  const dec = Math.max(0, Number(qty) || 0);
  if (dec <= 0) return lots;
  let deducted = false;
  return lots.map((l) => {
    if (!deducted && l.skuName === skuName && (!shadeCode || l.shadeCode === shadeCode)) {
      deducted = true;
      return { ...l, availableCartons: round2(Math.max(0, l.availableCartons - dec)) };
    }
    return l;
  });
}

export function buildProcessingOrderHtml(companyName: string, order: ProcessingOrderRecord): string {
  return wrapPrintDoc(
    `أمر قص وتجهيز ${order.id}`,
    `<div class="head">
      <div><h1>${esc(companyName)}</h1><div class="muted">أمر معالجة / قص / تلميع رخام وزجاج</div></div>
      <div><div>رقم الأمر: <strong>${esc(order.id)}</strong></div><div class="muted">التاريخ: ${esc(order.date)}</div></div>
    </div>
    <div class="grid">
      <div>العميل: <strong>${esc(order.customerName)}</strong></div>
      <div>الصنف: <strong>${esc(order.skuName)}</strong></div>
      <div>نوع العملية: <strong>${esc(PROCESSING_OP_LABELS[order.operation])}</strong></div>
      <div>الأمتار الطولية / العدد: <strong>${esc(order.linearMeters)} م.ط</strong></div>
      <div>سعر المتر: <strong>${esc(order.ratePerMeter)}</strong></div>
      <div>الإجمالي: <strong>${esc(order.totalAmount)}</strong></div>
    </div>
    ${order.note ? `<p><strong>ملاحظات فنية:</strong> ${esc(order.note)}</p>` : ""}
    <div class="sigs"><span>فني القص والجلي: __________________</span><span>استلام العميل: __________________</span></div>`,
  );
}

// =============================================================================
// 5. Contracting & Engineering Pro (شركات المقاولات والمكاتب الهندسية)
// =============================================================================
export interface BoqItemRecord {
  id: string;
  projectId: string;
  code: string;
  description: string;
  unit: string;
  contractQty: number;
  unitRate: number;
  prevExecutedQty: number;
  currExecutedQty: number;
}

export interface ChangeOrderRecord {
  id: string;
  projectId: string;
  coNo: string;
  date: string;
  description: string;
  amountDelta: number; // + addition, - omission
  status: "pending" | "approved";
}

export interface SubcontractorRecord {
  id: string;
  projectId: string;
  name: string;
  scope: string;
  contractValue: number;
  certifiedAmount: number;
  paidAmount: number;
  retentionPct: number;
}

export interface RetentionReleaseRecord {
  id: string;
  projectId: string;
  date: string;
  amount: number;
  note?: string;
}

export interface SiteDailyLogRecord {
  id: string;
  projectId: string;
  date: string;
  weather: "sunny" | "cloudy" | "rainy" | "windy";
  workersCount: number;
  equipment: string;
  progressSummary: string;
  consultantNote?: string;
}

export const WEATHER_LABELS: Record<SiteDailyLogRecord["weather"], string> = {
  sunny: "صحو / مشمس",
  cloudy: "غائم",
  rainy: "ممطر (توقف جزئي)",
  windy: "رياح قوية",
};

export function computeBoqItemSummary(item: BoqItemRecord): {
  contractTotal: number;
  cumExecutedQty: number;
  remainingQty: number;
  currValue: number;
  cumValue: number;
  pct: number;
} {
  const cQty = Math.max(0, item.contractQty);
  const rate = Math.max(0, item.unitRate);
  const prev = Math.max(0, item.prevExecutedQty);
  const curr = Math.max(0, item.currExecutedQty);
  const cumExecutedQty = round2(prev + curr);
  const remainingQty = round2(Math.max(0, cQty - cumExecutedQty));
  const contractTotal = round2(cQty * rate);
  const currValue = round2(curr * rate);
  const cumValue = round2(cumExecutedQty * rate);
  const pct = cQty > 0 ? round2(Math.min(100, (cumExecutedQty / cQty) * 100)) : 0;
  return { contractTotal, cumExecutedQty, remainingQty, currValue, cumValue, pct };
}

export function computeProjectBoqTotals(items: BoqItemRecord[]): {
  contractTotal: number;
  currentTotal: number;
  cumulativeTotal: number;
  completionPct: number;
} {
  let contractTotal = 0;
  let currentTotal = 0;
  let cumulativeTotal = 0;
  for (const it of items) {
    const s = computeBoqItemSummary(it);
    contractTotal = round2(contractTotal + s.contractTotal);
    currentTotal = round2(currentTotal + s.currValue);
    cumulativeTotal = round2(cumulativeTotal + s.cumValue);
  }
  const completionPct = contractTotal > 0 ? round2(Math.min(100, (cumulativeTotal / contractTotal) * 100)) : 0;
  return { contractTotal, currentTotal, cumulativeTotal, completionPct };
}

export function computeSubcontractorBalance(sub: SubcontractorRecord): {
  retentionHeld: number;
  netPayable: number;
  remainingContract: number;
} {
  const retentionHeld = round2((Math.max(0, sub.certifiedAmount) * Math.min(50, Math.max(0, sub.retentionPct))) / 100);
  const netPayable = round2(Math.max(0, sub.certifiedAmount - retentionHeld - Math.max(0, sub.paidAmount)));
  const remainingContract = round2(Math.max(0, sub.contractValue - sub.certifiedAmount));
  return { retentionHeld, netPayable, remainingContract };
}

export function buildProgressCertificateEntry(input: {
  date: string;
  certNo: string;
  projectName: string;
  netPayable: number;
  partyId?: string;
  cur?: CurCode;
}): EntryInput {
  const amt = round2(Math.max(0, input.netPayable));
  return {
    date: input.date,
    desc: `استحقاق مستخلص ${input.certNo} — مشروع ${input.projectName}`,
    type: "sales",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines: [
      {
        acc: input.partyId ? "1121" : "1101",
        dr: amt,
        cr: 0,
        ...(input.partyId ? { party: input.partyId } : {}),
        memo: `صافي مستخلص ${input.certNo}`,
      },
      { acc: "4101", dr: 0, cr: amt, memo: `إيرادات عقود ومقاولات — ${input.projectName}` },
    ],
  };
}

export function buildCustodyExpenseEntry(input: {
  date: string;
  engineerName: string;
  projectName: string;
  desc: string;
  amount: number;
  cur?: CurCode;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `تصفية مصروف عُهدة (${input.engineerName} — ${input.projectName}): ${input.desc}`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: 1,
    auto: true,
    lines: [
      { acc: "5208", dr: amt, cr: 0, memo: input.desc },
      { acc: "1101", dr: 0, cr: amt, memo: `تغطية من عُهدة ${input.engineerName}` },
    ],
  };
}

export function buildIpcCertificateHtml(input: {
  companyName: string;
  certNo: string;
  kindLabel: string;
  date: string;
  projectName: string;
  clientName: string;
  boqValue: number;
  completionPct: number;
  previousBilled: number;
  currentGross: number;
  retentionPct: number;
  retentionAmount: number;
  advanceDeductionPct: number;
  advanceDeductionAmount: number;
  netPayable: number;
}): string {
  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return wrapPrintDoc(
    `مستخلص ${input.certNo}`,
    `<div class="head">
      <div><h1>${esc(input.companyName)}</h1><div class="muted">مستخلص أعمال رسمي (${esc(input.kindLabel)}) — IPC</div></div>
      <div><div>رقم المستخلص: <strong>${esc(input.certNo)}</strong></div><div class="muted">التاريخ: ${esc(input.date)}</div></div>
    </div>
    <div class="grid">
      <div>المشروع: <strong>${esc(input.projectName)}</strong></div>
      <div>المالك / الجهة: <strong>${esc(input.clientName)}</strong></div>
      <div>قيمة العقد / BOQ: <strong>${fmt(input.boqValue)}</strong></div>
      <div>نسبة الإنجاز التراكمية: <strong>${esc(input.completionPct)}%</strong></div>
    </div>
    <table>
      <thead><tr><th>البيان</th><th>النسبة / التفاصيل</th><th>المبلغ</th></tr></thead>
      <tbody>
        <tr><td>الأعمال المنفّذة تراكمياً حتى تاريخه</td><td>${esc(input.completionPct)}% من العقد</td><td>${fmt(input.previousBilled + input.currentGross)}</td></tr>
        <tr><td>يُخصم: المستخلصات السابقة المعتمدة</td><td>سابق</td><td>(${fmt(input.previousBilled)})</td></tr>
        <tr><td><strong>قيمة الأعمال الحالية (إجمالي المستخلص)</strong></td><td>حالي</td><td><strong>${fmt(input.currentGross)}</strong></td></tr>
        <tr><td>يُخصم: استقطاع ضمان الأعمال (Retention)</td><td>${esc(input.retentionPct)}%</td><td>(${fmt(input.retentionAmount)})</td></tr>
        <tr><td>يُخصم: استرداد الدفعة المقدمة</td><td>${esc(input.advanceDeductionPct)}%</td><td>(${fmt(input.advanceDeductionAmount)})</td></tr>
        <tr><td><strong>صافي المستحق للصرف عن هذا المستخلص</strong></td><td>الصافي</td><td><strong>${fmt(input.netPayable)}</strong></td></tr>
      </tbody>
    </table>
    <div class="sigs"><span>مهندس الموقع: __________________</span><span>المكتب الاستشاري: __________________</span><span>اعتماد المالك: __________________</span></div>`,
  );
}

export function buildCustodyStatementHtml(input: {
  companyName: string;
  date: string;
  engineerName: string;
  projectName: string;
  disbursedAmount: number;
  expenses: { date: string; desc: string; amount: number }[];
}): string {
  const spent = round2(input.expenses.reduce((s, e) => s + e.amount, 0));
  const net = round2(input.disbursedAmount - spent);
  const rows = input.expenses
    .map((e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.desc)}</td><td>${e.amount.toLocaleString("en-US")}</td></tr>`)
    .join("");
  return wrapPrintDoc(
    `كشف تصفية عُهدة ${input.engineerName}`,
    `<div class="head">
      <div><h1>${esc(input.companyName)}</h1><div class="muted">كشف تصفية عُهدة مالية ميدانية</div></div>
      <div class="muted">التاريخ: ${esc(input.date)}</div>
    </div>
    <div class="grid">
      <div>المهندس / المشرف: <strong>${esc(input.engineerName)}</strong></div>
      <div>المشروع: <strong>${esc(input.projectName)}</strong></div>
      <div>إجمالي المنصرف: <strong>${input.disbursedAmount.toLocaleString("en-US")}</strong></div>
      <div>الرصيد (${net >= 0 ? "بذمته" : "مستحق له"}): <strong>${Math.abs(net).toLocaleString("en-US")}</strong></div>
    </div>
    <table><thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="3" style="text-align:center;">لا توجد مصروفات مسجلة بعد</td></tr>`}</tbody></table>
    <div class="sigs"><span>توقيع المهندس: __________________</span><span>المدير المالي: __________________</span></div>`,
  );
}

// =============================================================================
// Per-Company Local Storage State (ZERO hardcoded demo records)
// =============================================================================
export interface ConstructionProState {
  // 1. Building materials
  weighTickets: WeighbridgeTicket[];
  driverPayouts: DriverPayoutRecord[];
  crusherAccounts: CrusherAccountRecord[];
  // 2. Plumbing & Paint
  techPayouts: TechPayoutRecord[];
  // 3. Workshops
  workshopOffcuts: WorkshopOffcutRecord[];
  // 4. Ceramic / Marble / Glass
  samples: ShowroomSampleRecord[];
  processingOrders: ProcessingOrderRecord[];
  // 5. Contracting
  boqItems: BoqItemRecord[];
  changeOrders: ChangeOrderRecord[];
  subcontractors: SubcontractorRecord[];
  retentionReleases: RetentionReleaseRecord[];
  dailyLogs: SiteDailyLogRecord[];
}

export const EMPTY_CONSTRUCTION_PRO_STATE: ConstructionProState = {
  weighTickets: [],
  driverPayouts: [],
  crusherAccounts: [],
  techPayouts: [],
  workshopOffcuts: [],
  samples: [],
  processingOrders: [],
  boqItems: [],
  changeOrders: [],
  subcontractors: [],
  retentionReleases: [],
  dailyLogs: [],
};

function proKey(companyId: string): string {
  return `mizan-construction-pro:${companyId || "primary"}`;
}

export function loadConstructionProState(companyId: string): ConstructionProState {
  if (typeof window === "undefined") return EMPTY_CONSTRUCTION_PRO_STATE;
  try {
    const raw = window.localStorage.getItem(proKey(companyId));
    if (!raw) return EMPTY_CONSTRUCTION_PRO_STATE;
    const p = JSON.parse(raw) as Partial<ConstructionProState>;
    return {
      weighTickets: Array.isArray(p.weighTickets) ? p.weighTickets : [],
      driverPayouts: Array.isArray(p.driverPayouts) ? p.driverPayouts : [],
      crusherAccounts: Array.isArray(p.crusherAccounts) ? p.crusherAccounts : [],
      techPayouts: Array.isArray(p.techPayouts) ? p.techPayouts : [],
      workshopOffcuts: Array.isArray(p.workshopOffcuts) ? p.workshopOffcuts : [],
      samples: Array.isArray(p.samples) ? p.samples : [],
      processingOrders: Array.isArray(p.processingOrders) ? p.processingOrders : [],
      boqItems: Array.isArray(p.boqItems) ? p.boqItems : [],
      changeOrders: Array.isArray(p.changeOrders) ? p.changeOrders : [],
      subcontractors: Array.isArray(p.subcontractors) ? p.subcontractors : [],
      retentionReleases: Array.isArray(p.retentionReleases) ? p.retentionReleases : [],
      dailyLogs: Array.isArray(p.dailyLogs) ? p.dailyLogs : [],
    };
  } catch {
    return EMPTY_CONSTRUCTION_PRO_STATE;
  }
}

export function saveConstructionProState(companyId: string, state: ConstructionProState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(proKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist construction-pro state:", err);
    return false;
  }
}
