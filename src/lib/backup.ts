import type { LocalSnapshot } from "./local-store";
import type { CurCode } from "./format";

export interface BackupEnvelope {
  format: "mizan-smart-erp-backup";
  formatVersion: 1;
  exportedAt: string;
  checksumAlgorithm: "SHA-256";
  checksum: string;
  snapshot: Omit<LocalSnapshot, "updatedAt">;
}

const VALID_CURS: CurCode[] = ["YER", "SAR", "USD"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ISO_DATE.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}

/** حساب بصمة SHA-256 لبيانات اللقطة للتحقق من عدم تلف ملف النسخة الاحتياطية */
export async function computeSnapshotChecksum(snapshot: Omit<LocalSnapshot, "updatedAt">): Promise<string> {
  const payload = JSON.stringify(snapshot);
  const bytes = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** إنشاء مغلف نسخة احتياطية كاملة قابلة للتصدير والتحقق */
export async function buildBackupEnvelope(
  snapshot: Omit<LocalSnapshot, "updatedAt">,
  exportedAt = new Date().toISOString(),
): Promise<BackupEnvelope> {
  const checksum = await computeSnapshotChecksum(snapshot);
  return {
    format: "mizan-smart-erp-backup",
    formatVersion: 1,
    exportedAt,
    checksumAlgorithm: "SHA-256",
    checksum,
    snapshot,
  };
}

export type BackupValidationResult =
  | {
      ok: true;
      envelope: BackupEnvelope;
      summary: {
        entries: number;
        accounts: number;
        parties: number;
        items: number;
        warehouses: number;
        costCenters: number;
        fixedAssets: number;
        employees: number;
        payrollRuns: number;
        posShifts: number;
        boms: number;
        productionOrders: number;
        localUsers: number;
        branches: number;
        baseCurrency: CurCode;
        companyName: string;
      };
    }
  | { ok: false; errors: string[] };

/** التحقق الكامل من سلامة النسخة الاحتياطية (البصمة، الهيكل، توازن القيود، عدم التكرار) */
export async function validateBackupJson(rawText: string): Promise<BackupValidationResult> {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, errors: ["الملف ليس ملف JSON صالحاً."] };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, errors: ["محتوى ملف النسخة الاحتياطية غير صالح."] };
  }

  const env = parsed as Partial<BackupEnvelope>;
  if (env.format !== "mizan-smart-erp-backup" || env.formatVersion !== 1 || !env.snapshot || typeof env.snapshot !== "object") {
    return { ok: false, errors: ["تنسيق النسخة الاحتياطية غير معروف أو غير مدعوم."] };
  }

  if (env.checksumAlgorithm !== "SHA-256" || typeof env.checksum !== "string" || !/^[0-9a-f]{64}$/i.test(env.checksum)) {
    return { ok: false, errors: ["بصمة التحقق (SHA-256) مفقودة أو غير صالحة."] };
  }

  const snap = env.snapshot;
  const expectedChecksum = await computeSnapshotChecksum(snap);
  if (expectedChecksum !== env.checksum.toLowerCase()) {
    return { ok: false, errors: ["فشل التحقق من سلامة الملف: تم تعديل الملف أو تعرض للتلف بعد التصدير."] };
  }

  if (![1, 2, 3, 4, 5, 6, 7, 8, 9].includes(snap.schemaVersion)) {
    errors.push("إصدار مخطط البيانات غير مدعوم.");
  }
  if (!snap.rates || VALID_CURS.some((c) => !Number.isFinite(snap.rates[c]) || snap.rates[c] <= 0)) {
    errors.push("جدول أسعار الصرف داخل النسخة غير صالح.");
  }
  if (!VALID_CURS.includes(snap.displayCur)) {
    errors.push("عملة العرض غير صالحة.");
  }
  if (!snap.company || typeof snap.company.name !== "string" || !snap.company.name.trim() || !VALID_CURS.includes(snap.company.baseCurrency) || !isValidDate(snap.company.fiscalYearStart)) {
    errors.push("بيانات الشركة داخل النسخة غير صالحة.");
  }
  if (snap.company?.closedThrough !== undefined && snap.company.closedThrough !== "" && !isValidDate(snap.company.closedThrough)) {
    errors.push("تاريخ إقفال الفترة داخل النسخة غير صالح.");
  }

  if (!Array.isArray(snap.entries)) {
    errors.push("قائمة القيود مفقودة أو غير صالحة.");
  } else {
    const ids = new Set<string>();
    const numbers = new Set<string>();
    for (const entry of snap.entries) {
      if (!entry || typeof entry.id !== "string" || !entry.id || typeof entry.no !== "string" || !entry.no || !isValidDate(entry.date) || !VALID_CURS.includes(entry.cur) || !Number.isFinite(entry.rate) || entry.rate <= 0 || !Array.isArray(entry.lines) || entry.lines.length < 2) {
        errors.push(`القيد ${entry?.no ?? entry?.id ?? "(غير معروف)"} يحتوي على بيانات غير صالحة.`);
        break;
      }
      if (ids.has(entry.id) || numbers.has(entry.no)) {
        errors.push(`يوجد تكرار في معرف أو رقم القيد: ${entry.no}.`);
        break;
      }
      ids.add(entry.id);
      numbers.add(entry.no);
      if (entry.status === "posted") {
        const dr = entry.lines.reduce((s, l) => s + (l.dr || 0), 0);
        const cr = entry.lines.reduce((s, l) => s + (l.cr || 0), 0);
        if (!Number.isFinite(dr) || !Number.isFinite(cr) || Math.abs(dr - cr) >= 0.005) {
          errors.push(`القيد المرحّل ${entry.no} غير متوازن داخل النسخة الاحتياطية.`);
          break;
        }
      }
    }
  }

  const accounts = snap.accounts ?? [];
  const parties = snap.parties ?? [];
  const items = snap.items ?? [];
  const warehouses = snap.warehouses ?? [];
  const costCenters = snap.costCenters ?? [];
  const fixedAssets = snap.fixedAssets ?? [];
  const employees = snap.employees ?? [];
  const payrollRuns = snap.payrollRuns ?? [];
  const posShifts = snap.posShifts ?? [];
  const boms = snap.boms ?? [];
  const productionOrders = snap.productionOrders ?? [];
  const localUsers = snap.localUsers ?? [];
  const branches = snap.branches ?? [];

  if (!Array.isArray(accounts) || new Set(accounts.map((a) => a.code)).size !== accounts.length) {
    errors.push("دليل الحسابات غير صالح أو يحتوي على أكواد مكررة.");
  }
  if (!Array.isArray(parties) || new Set(parties.map((p) => p.id)).size !== parties.length) {
    errors.push("سجل العملاء والموردين غير صالح أو يحتوي على معرفات مكررة.");
  }
  if (!Array.isArray(items) || new Set(items.map((i) => i.code)).size !== items.length) {
    errors.push("سجل الأصناف غير صالح أو يحتوي على أكواد مكررة.");
  }
  if (!Array.isArray(warehouses) || warehouses.length === 0 || new Set(warehouses.map((w) => w.id)).size !== warehouses.length) {
    errors.push("سجل المستودعات غير صالح أو فارغ.");
  }
  if (
    !Array.isArray(costCenters) ||
    costCenters.some((cc) => !cc || typeof cc.id !== "string" || !cc.id || typeof cc.code !== "string" || !cc.code || typeof cc.name !== "string" || !cc.name || (cc.budget !== undefined && (!Number.isFinite(cc.budget) || cc.budget < 0))) ||
    new Set(costCenters.map((cc) => cc.id)).size !== costCenters.length ||
    new Set(costCenters.map((cc) => cc.code)).size !== costCenters.length
  ) {
    errors.push("سجل مراكز التكلفة غير صالح أو يحتوي على أكواد مكررة.");
  }
  if (
    !Array.isArray(fixedAssets) ||
    fixedAssets.some((fa) => !fa || typeof fa.id !== "string" || !fa.id || typeof fa.code !== "string" || !fa.code || typeof fa.name !== "string" || !fa.name || !isValidDate(fa.purchaseDate) || ![fa.cost, fa.salvageValue, fa.accumulatedOpening].every((v) => Number.isFinite(v) && v >= 0) || !Number.isFinite(fa.usefulLifeMonths) || fa.usefulLifeMonths <= 0) ||
    new Set(fixedAssets.map((fa) => fa.id)).size !== fixedAssets.length ||
    new Set(fixedAssets.map((fa) => fa.code)).size !== fixedAssets.length
  ) {
    errors.push("سجل الأصول الثابتة غير صالح أو يحتوي على أكواد مكررة.");
  }
  if (
    !Array.isArray(employees) ||
    employees.some((em) => !em || typeof em.id !== "string" || !em.id || typeof em.code !== "string" || !em.code || typeof em.name !== "string" || !em.name || !isValidDate(em.hireDate) || ![em.baseSalary, em.allowances, em.deductions].every((v) => Number.isFinite(v) && v >= 0)) ||
    new Set(employees.map((em) => em.id)).size !== employees.length ||
    new Set(employees.map((em) => em.code)).size !== employees.length
  ) {
    errors.push("سجل الموظفين غير صالح أو يحتوي على أكواد مكررة.");
  }
  if (
    !Array.isArray(payrollRuns) ||
    payrollRuns.some((pr) => !pr || typeof pr.id !== "string" || !pr.id || !/^\d{4}-\d{2}$/.test(pr.period) || !isValidDate(pr.date) || ![pr.totalGross, pr.totalDeductions, pr.totalNet].every((v) => Number.isFinite(v) && v >= 0)) ||
    new Set(payrollRuns.map((pr) => pr.id)).size !== payrollRuns.length ||
    new Set(payrollRuns.map((pr) => pr.period)).size !== payrollRuns.length
  ) {
    errors.push("سجل مسيرات الرواتب غير صالح أو يحتوي على فترات مكررة.");
  }
  if (!Array.isArray(posShifts) || new Set(posShifts.map((s) => s.id)).size !== posShifts.length) {
    errors.push("سجل ورديات نقطة البيع غير صالح.");
  }
  if (!Array.isArray(boms) || new Set(boms.map((b) => b.id)).size !== boms.length) {
    errors.push("سجل قوائم المواد غير صالح.");
  }
  if (!Array.isArray(productionOrders) || new Set(productionOrders.map((o) => o.id)).size !== productionOrders.length) {
    errors.push("سجل أوامر الإنتاج غير صالح.");
  }
  if (!Array.isArray(localUsers) || new Set(localUsers.map((u) => u.id)).size !== localUsers.length || new Set(localUsers.map((u) => u.username.toLowerCase())).size !== localUsers.length) {
    errors.push("سجل المستخدمين المحليين غير صالح أو يحتوي على أسماء مكررة.");
  }
  if (!Array.isArray(branches) || branches.some((br) => !br || typeof br.id !== "string" || !br.id || typeof br.code !== "string" || !br.code || typeof br.name !== "string" || !br.name) || new Set(branches.map((br) => br.id)).size !== branches.length || new Set(branches.map((br) => br.code)).size !== branches.length) {
    errors.push("سجل الفروع غير صالح أو يحتوي على أكواد مكررة.");
  }
  if (snap.retailCycle !== undefined) {
    const rc = snap.retailCycle as unknown as Record<string, unknown>;
    const okObj = rc && typeof rc === "object" && !Array.isArray(rc);
    if (
      !okObj ||
      (rc.batches !== undefined && !Array.isArray(rc.batches)) ||
      (rc.promos !== undefined && !Array.isArray(rc.promos)) ||
      (rc.purchases !== undefined && !Array.isArray(rc.purchases)) ||
      (rc.loyaltyAccounts !== undefined && (!rc.loyaltyAccounts || typeof rc.loyaltyAccounts !== "object" || Array.isArray(rc.loyaltyAccounts)))
    ) {
      errors.push("سجل دفعات الصلاحية والعروض والولاء داخل النسخة غير صالح.");
    }
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    envelope: env as BackupEnvelope,
    summary: {
      entries: snap.entries.length,
      accounts: accounts.length,
      parties: parties.length,
      items: items.length,
      warehouses: warehouses.length,
      costCenters: costCenters.length,
      fixedAssets: fixedAssets.length,
      employees: employees.length,
      payrollRuns: payrollRuns.length,
      posShifts: posShifts.length,
      boms: boms.length,
      productionOrders: productionOrders.length,
      localUsers: localUsers.length,
      branches: branches.length,
      baseCurrency: snap.company!.baseCurrency,
      companyName: snap.company!.name,
    },
  };
}
