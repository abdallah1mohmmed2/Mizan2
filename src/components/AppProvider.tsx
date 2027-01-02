"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { ACCOUNTS, COMPANY, DEFAULT_RATES, DEFAULT_WAREHOUSES, type Account, type BillOfMaterial, type Branch, type CompanyProfile, type CostCenter, type Employee, type FixedAsset, type JEntry, type LocalUser, type Party, type Item, type PayrollRun, type PosShift, type ProductionOrder, type UserRole, type Warehouse } from "@/lib/demo-data";
import { fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";
import { createIsolatedCompany, deleteIsolatedCompany, readCompaniesRegistry, readLocalSnapshot, restoreSnapshotAtomically, saveCompaniesRegistry, writeLocalSnapshot, writeCurrencyMigrationAtomically, type CompanyWorkspaceMeta, type LocalSnapshot } from "@/lib/local-store";
import { buildCurrencyMigration, type CurrencyMigrationResult } from "@/lib/currency-migration";
import { verifyManagerPassword } from "@/lib/manager-auth";
import {
  accountOriginalBalance, buildAlerts, buildEntry, buildReversalEntry, nextId, nextNo, TYPE_PREFIX, validateEntry, registerAccounts, registerParties, type AppAlert, type EntryInput,
} from "@/lib/accounting";
import {
  buildDepreciationPlan, buildDisposalPlan, buildPayrollAccrualLines, buildPayrollPaymentLines, computePayrollLine, validatePayrollLines,
} from "@/lib/operations-erp";
import {
  buildPosCheckoutPlan, buildProductionPlan, buildShiftCloseSummary, ROLE_LABEL, type PosCartItem,
} from "@/lib/batch3-erp";
import {
  activityDbScopeId,
  normalizeActivityId,
  registerActivityScope,
  resolveItemActivityId,
} from "@/lib/activity-isolation";
import { loadUiMode, saveUiMode, type UiMode } from "@/lib/ui-visibility";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import { loadRetailCycleStateSafe, restoreRetailCycleChecked } from "@/lib/retail-supply-engine";

import type { InvoicePreset } from "@/lib/quick-forms-store";
import type { VoucherPreset } from "@/lib/voucher-utils";
import { saveQuickActionIds } from "@/lib/app-prefs";
import {
  BUSINESS_PROFILES,
  clearStoredBusinessProfile,
  createStoredProfile,
  loadStoredBusinessProfile,
  resolveBusinessProfile,
  saveStoredBusinessProfile,
  type BusinessLabels,
  type BusinessProfileId,
  type FeatureFlags,
  type ResolvedBusinessProfile,
  type StoredBusinessProfile,
} from "@/lib/business-profiles";

export type ModalState =
  | { kind: "journal"; editId?: string; duplicateFromId?: string; templateId?: string }
  | { kind: "receipt"; preset?: VoucherPreset }
  | { kind: "payment"; preset?: VoucherPreset }
  | { kind: "sale"; preset?: InvoicePreset }
  | { kind: "purchase"; preset?: InvoicePreset }
  | { kind: "invoice-pre"; initialOp?: "sale" | "purchase"; initialPartyId?: string }
  | { kind: "return-pre"; initialOp?: "salesReturn" | "purchaseReturn"; initialInvoiceId?: string }
  | { kind: "quote-pre"; docKind?: "quote" | "order"; initialCustomerName?: string; initialPartyId?: string }
  | { kind: "stock-voucher-pre"; initialKind?: "stockIn" | "stockOut" | "transfer" }
  | { kind: "simple-entry" }
  | { kind: "remittance" }
  | { kind: "fx-exchange" }
  | { kind: "cash-transfer" }
  | { kind: "statement-lookup" }
  | { kind: "new-stocktake" }
  | { kind: "new-cashbox" }
  | { kind: "new-currency" }
  | { kind: "new-metering" }
  | { kind: "quick-account"; defaultKind?: "customer" | "supplier" | "employee" | "expense" | "other"; onCreated?: (partyId: string) => void }
  | { kind: "quick-item"; initialBarcode?: string; onCreated?: (code: string, meta?: { name: string; unit: string; cost: number; price: number }) => void }
  | { kind: "entry"; id: string }
  | { kind: "kpi"; key: string; period: string }
  | { kind: "shortcuts" };

export interface Toast { id: number; kind: "success" | "error" | "warn" | "info"; title: string; text?: string }

interface Ctx {
  entries: JEntry[];
  accounts: Account[];
  parties: Party[];
  items: Item[];
  warehouses: Warehouse[];
  costCenters: CostCenter[];
  fixedAssets: FixedAsset[];
  employees: Employee[];
  payrollRuns: PayrollRun[];
  posShifts: PosShift[];
  boms: BillOfMaterial[];
  productionOrders: ProductionOrder[];
  localUsers: LocalUser[];
  branches: Branch[];
  activeCompanyId: string;
  workspaceCompanyId: string;
  companies: CompanyWorkspaceMeta[];
  addBranch: (branch: { code: string; name: string; city: string; phone: string }) => { ok: boolean; error?: string };
  updateBranch: (id: string, patch: { code?: string; name: string; city: string; phone: string }) => { ok: boolean; error?: string };
  setBranchActive: (id: string, active: boolean) => { ok: boolean; error?: string };
  switchBranch: (id: string) => { ok: boolean; error?: string };
  createCompanyWorkspace: (input: { name: string; activity: string; branch: string; baseCurrency: CurCode; fiscalYearStart: string }) => Promise<{ ok: boolean; error?: string }>;
  switchCompanyWorkspace: (companyId: string) => Promise<{ ok: boolean; error?: string }>;
  deleteCompanyWorkspace: (companyId: string) => Promise<{ ok: boolean; error?: string }>;
  addItem: (item: Omit<Item, "sold" | "prevSold">, openingEntry?: EntryInput) => { ok: boolean; error?: string };
  updateItem: (code: string, item: Omit<Item, "sold" | "prevSold">) => { ok: boolean; error?: string };
  addWarehouse: (warehouse: Omit<Warehouse, "id" | "active">) => { ok: boolean; error?: string };
  addCostCenter: (cc: Omit<CostCenter, "id" | "active">) => { ok: boolean; error?: string };
  updateCostCenter: (id: string, patch: Pick<CostCenter, "name" | "budget" | "parent">) => { ok: boolean; error?: string };
  setCostCenterActive: (id: string, active: boolean) => { ok: boolean; error?: string };
  addFixedAsset: (asset: Omit<FixedAsset, "id" | "status" | "depreciationHistory" | "disposedAt" | "disposalProceeds" | "disposalEntryId">) => { ok: boolean; error?: string };
  updateFixedAsset: (id: string, patch: Partial<Pick<FixedAsset, "name" | "category" | "location" | "costCenter" | "salvageValue" | "usefulLifeMonths" | "method">>) => { ok: boolean; error?: string };
  postMonthlyDepreciation: (period: string, date: string) => { ok: boolean; error?: string; entryNo?: string; total?: number };
  disposeFixedAsset: (id: string, date: string, proceeds: number, cashAccount?: string) => { ok: boolean; error?: string; entryNo?: string; gainLoss?: number };
  addEmployee: (emp: Omit<Employee, "id" | "active">) => { ok: boolean; id?: string; error?: string };
  updateEmployee: (id: string, patch: Omit<Employee, "id" | "code" | "active">) => { ok: boolean; error?: string };
  setEmployeeActive: (id: string, active: boolean) => { ok: boolean; error?: string };
  postPayrollAccrual: (period: string, date: string, customLines?: PayrollRun["lines"]) => { ok: boolean; error?: string; run?: PayrollRun; entryNo?: string };
  payPayrollRun: (runId: string, date: string, cashAccount: string, employeeIds?: string[]) => { ok: boolean; error?: string; entryNo?: string };
  reversePayrollRun: (runId: string, reason?: string) => { ok: boolean; error?: string };
  openPosShift: (warehouseId: string, cashAccount: string, openingCash: number) => { ok: boolean; error?: string; shift?: PosShift };
  checkoutPos: (input: { shiftId?: string; cart: PosCartItem[]; discount: number; taxRate: number; paymentMode: "cash" | "credit"; settlementAccount?: string; paidAmount?: number; cashAllocations?: { acc: string; dr: number; memo?: string }[]; partyId?: string; date: string; allowZeroStock?: boolean; contextDesc?: string; opKey?: string }) => { ok: boolean; error?: string; entry?: JEntry; total?: number; taxAmount?: number; subtotal?: number; discount?: number; paidAmount?: number; dueAmount?: number };
  recordShiftCashMovement: (shiftId: string, kind: "in" | "out", amount: number, reason: string, counterAcc: string, date: string) => { ok: boolean; error?: string; entryNo?: string };
  closePosShift: (shiftId: string, countedCash: number, date: string, note?: string) => { ok: boolean; error?: string; variance?: number; adjustmentEntryNo?: string };
  addBom: (bom: Omit<BillOfMaterial, "id" | "active">) => { ok: boolean; error?: string };
  setBomActive: (id: string, active: boolean) => { ok: boolean; error?: string };
  executeProductionOrder: (bomId: string, batches: number, warehouseId: string, date: string) => { ok: boolean; error?: string; order?: ProductionOrder };
  addLocalUser: (user: { username: string; displayName: string; role: UserRole; pinHash?: string }) => { ok: boolean; error?: string };
  updateLocalUser: (id: string, patch: { displayName?: string; role?: UserRole; pinHash?: string | null }) => { ok: boolean; error?: string };
  deleteLocalUser: (id: string) => { ok: boolean; error?: string };
  setLocalUserActive: (id: string, active: boolean) => { ok: boolean; error?: string };
  switchActiveUser: (id: string) => { ok: boolean; error?: string };
  importAccountsBatch: (rows: Account[]) => { ok: boolean; imported: number; error?: string };
  importPartiesBatch: (rows: Omit<Party, "id">[]) => { ok: boolean; imported: number; error?: string };
  importItemsBatch: (rows: Omit<Item, "sold" | "prevSold">[]) => { ok: boolean; imported: number; error?: string };
  addParty: (party: Omit<Party, "id">) => { ok: boolean; id?: string; error?: string };
  updateParty: (id: string, patch: Pick<Party, "name" | "city" | "phone" | "limit" | "cur">) => { ok: boolean; error?: string };
  setPartyActive: (id: string, active: boolean) => { ok: boolean; error?: string };
  company: CompanyProfile;
  updateCompany: (company: CompanyProfile) => { ok: boolean; error?: string };
  addAccount: (account: Account) => { ok: boolean; error?: string };
  addAccountsBatch: (newAccounts: Account[]) => { ok: boolean; error?: string; added: Account[] };
  updateAccount: (code: string, patch: Pick<Account, "name" | "type"> & Partial<Pick<Account, "cur" | "role" | "nature" | "active">>) => { ok: boolean; error?: string };
  deleteAccount: (code: string) => { ok: boolean; error?: string };
  rates: Record<CurCode, number>;
  setRate: (c: CurCode, v: number) => void;
  displayCur: CurCode;
  setDisplayCur: (c: CurCode) => void;
  /** يحوّل مبلغاً بالعملة الأساسية إلى عملة العرض (للعرض فقط، لا يغيّر القيود) */
  money: (base: number, dec?: number) => string;
  alerts: AppAlert[];
  readAlerts: Set<string>;
  markAlertsRead: () => void;
  submitEntry: (inp: EntryInput, mode: "post" | "draft") => { ok: boolean; errors: string[]; entry?: JEntry };
  updateDraft: (id: string, inp: EntryInput, mode: "post" | "draft") => { ok: boolean; errors: string[]; entry?: JEntry };
  deleteDraft: (id: string) => { ok: boolean; error?: string };
  postDraft: (id: string) => boolean;
  postDraftsBatch: (ids: string[]) => { posted: number; failed: number };
  reverseEntry: (id: string, reason?: string) => boolean;
  toast: (kind: Toast["kind"], title: string, text?: string) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  modals: ModalState[];
  openModal: (m: ModalState) => void;
  closeModal: () => void;
  closeAllModals: () => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileNav: boolean;
  setMobileNav: (v: boolean) => void;
  palette: boolean;
  setPalette: (v: boolean) => void;
  assistant: boolean;
  setAssistant: (v: boolean) => void;
  quickSheet: boolean;
  setQuickSheet: (v: boolean) => void;
  storageReady: boolean;
  storageError: string | null;
  previewCurrencyMigration: (target: CurCode, customRate?: number) => { ok: true; preview: CurrencyMigrationResult; fingerprint: string } | { ok: false; error: string };
  migrateBaseCurrency: (target: CurCode, password: string, expectedFingerprint: string, customRate?: number) => Promise<{ ok: boolean; error?: string }>;
  getCurrentSnapshot: () => Omit<LocalSnapshot, "updatedAt">;
  restoreBackup: (snapshot: Omit<LocalSnapshot, "updatedAt">) => Promise<{ ok: boolean; error?: string }>;
  updateClosedThrough: (date: string | undefined) => { ok: boolean; error?: string };
  businessProfile: ResolvedBusinessProfile;
  onboardingOpen: boolean;
  selectBusinessProfile: (id: BusinessProfileId, customFeatures?: Partial<FeatureFlags>) => void;
  updateBusinessFeatures: (patch: Partial<FeatureFlags>) => void;
  updateBusinessLabels: (patch: Partial<BusinessLabels>) => void;
  resetBusinessProfileDefaults: () => void;
  openOnboardingWizard: () => void;
  closeOnboardingWizard: () => void;
  uiMode: UiMode;
  setUiMode: (mode: UiMode) => void;
  toggleUiMode: () => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp must be inside AppProvider");
  return c;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<JEntry[]>([]);
  // Synchronous ledger snapshot: React state updates are deferred, but numbering must not be.
  const entriesRef = useRef<JEntry[]>([]);
  const commitEntries = useCallback((next: JEntry[]) => { entriesRef.current = next; setEntries(next); }, []);
  const [accounts, setAccounts] = useState<Account[]>(ACCOUNTS);
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>(DEFAULT_WAREHOUSES);
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
  const [fixedAssets, setFixedAssets] = useState<FixedAsset[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]);
  const [posShifts, setPosShifts] = useState<PosShift[]>([]);
  const [boms, setBoms] = useState<BillOfMaterial[]>([]);
  const [productionOrders, setProductionOrders] = useState<ProductionOrder[]>([]);
  const [localUsers, setLocalUsers] = useState<LocalUser[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string>("primary");
  const activeCompanyIdRef = useRef<string>("primary");
  const [workspaceCompanyId, setWorkspaceCompanyId] = useState<string>("primary");
  const workspaceCompanyIdRef = useRef<string>("primary");
  const [companies, setCompanies] = useState<CompanyWorkspaceMeta[]>([]);
  const [storedProfile, setStoredProfile] = useState<StoredBusinessProfile | null>(null);
  const activeActivityIdRef = useRef<string>("general_trade");
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [company, setCompany] = useState<CompanyProfile>({ ...COMPANY, activity: "تجارة عامة", phone: "", address: "", baseCurrency: "YER", fiscalYearStart: "2026-01-01" });
  const [rates, setRates] = useState(DEFAULT_RATES);
  const [displayCur, setDisplayCur] = useState<CurCode>("YER");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [modals, setModals] = useState<ModalState[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [uiModeOverrides, setUiModeOverrides] = useState<Record<string, UiMode>>({});
  const [mobileNav, setMobileNav] = useState(false);
  const [palette, setPalette] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [quickSheet, setQuickSheet] = useState(false);
  const [readAlerts, setRead] = useState<Set<string>>(new Set());
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const reversalLocks = useRef<Set<string>>(new Set());
  const migrationLock = useRef(false);
  const skipNextAutoSave = useRef(false);
  const snapshotRevisionRef = useRef<string | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveFailedRef = useRef(false);

  const hydrateSnapshot = useCallback((snapshot: LocalSnapshot | null, fallbackCompany?: CompanyProfile) => {
    snapshotRevisionRef.current = snapshot?.updatedAt ?? null;
    if (snapshot !== null) {
      const ids = new Set<string>();
      const numbers = new Set<string>();
      const entriesValid = Array.isArray(snapshot.entries) && snapshot.entries.every((entry) => {
        if (!entry || typeof entry.id !== "string" || !entry.id ||
          typeof entry.no !== "string" || !entry.no ||
          typeof entry.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
          !Number.isFinite(Date.parse(`${entry.date}T00:00:00Z`)) ||
          new Date(`${entry.date}T00:00:00Z`).toISOString().slice(0, 10) !== entry.date ||
          typeof entry.desc !== "string" || !entry.desc.trim() ||
          !["YER", "SAR", "USD"].includes(entry.cur) ||
          !Number.isFinite(entry.rate) || entry.rate <= 0 ||
          !["posted", "draft"].includes(entry.status) ||
          !Array.isArray(entry.lines) || entry.lines.length < 2 ||
          entry.lines.some((line) => !line || typeof line.acc !== "string" ||
            !Number.isFinite(line.dr) || !Number.isFinite(line.cr) ||
            line.dr < 0 || line.cr < 0 || (line.dr > 0 && line.cr > 0))) return false;
        if (ids.has(entry.id) || numbers.has(entry.no)) return false;
        ids.add(entry.id);
        numbers.add(entry.no);
        return true;
      });
      const valid =
        [1, 2, 3, 4, 5, 6, 7, 8, 9].includes(snapshot.schemaVersion) &&
        entriesValid &&
        snapshot.rates &&
        Number.isFinite(snapshot.rates.YER) && snapshot.rates.YER > 0 &&
        Number.isFinite(snapshot.rates.SAR) && snapshot.rates.SAR > 0 &&
        Number.isFinite(snapshot.rates.USD) && snapshot.rates.USD > 0 &&
        ["YER", "SAR", "USD"].includes(snapshot.displayCur);
      if (!valid) throw new Error("نسخة البيانات المحلية غير صالحة أو من إصدار غير مدعوم. أوقفنا الكتابة لحماية بياناتك.");
      const restoredAccounts = snapshot.accounts ? [...snapshot.accounts, ...ACCOUNTS.filter((account) => (account.code === "4202" || account.code === "5210" || account.code === "2103") && !snapshot.accounts?.some((saved) => saved.code === account.code))] : ACCOUNTS;
      if (!Array.isArray(restoredAccounts) || restoredAccounts.some((a) => !a || typeof a.code !== "string" || !a.code.trim() || typeof a.name !== "string" || !a.name.trim() || !["asset", "liability", "equity", "revenue", "expense"].includes(a.type) || typeof a.leaf !== "boolean") || new Set(restoredAccounts.map((a) => a.code)).size !== restoredAccounts.length || restoredAccounts.some((a) => a.parent && !restoredAccounts.some((p) => p.code === a.parent && !p.leaf))) throw new Error("دليل الحسابات المحلي غير صالح. أوقفنا الكتابة لحماية البيانات.");
      const restoredParties = snapshot.parties ?? [];
      if (!Array.isArray(restoredParties) || restoredParties.some((p) => !p || typeof p.id !== "string" || !p.id.trim() || typeof p.name !== "string" || !p.name.trim() || !["customer", "supplier"].includes(p.kind) || typeof p.city !== "string" || typeof p.phone !== "string" || (p.active !== undefined && typeof p.active !== "boolean") || (p.limit !== undefined && (!Number.isFinite(p.limit) || p.limit < 0))) || new Set(restoredParties.map((p) => p.id)).size !== restoredParties.length) throw new Error("قائمة العملاء والموردين المحلية غير صالحة. أوقفنا الكتابة لحماية البيانات.");
      registerParties(restoredParties);
      setParties(restoredParties);
      const restoredCompany = snapshot.company ?? fallbackCompany ?? { ...COMPANY, activity: "تجارة عامة", phone: "", address: "", baseCurrency: "YER" as const, fiscalYearStart: "2026-01-01" };
      if (!restoredCompany || typeof restoredCompany.name !== "string" || !restoredCompany.name.trim() || typeof restoredCompany.activity !== "string" || !["YER", "SAR", "USD"].includes(restoredCompany.baseCurrency) || typeof restoredCompany.fiscalYearStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(restoredCompany.fiscalYearStart) || typeof restoredCompany.branch !== "string" || typeof restoredCompany.phone !== "string" || typeof restoredCompany.address !== "string" || typeof restoredCompany.user !== "string" || typeof restoredCompany.role !== "string") throw new Error("ملف الشركة المحلي غير صالح. أوقفنا الكتابة لحماية البيانات.");
      setCompany(restoredCompany);
      registerAccounts(restoredAccounts);
      setAccounts(restoredAccounts);
      const restoredItems = snapshot.items ?? [];
      if (!Array.isArray(restoredItems) || restoredItems.some((item) => !item || typeof item.code !== "string" || !item.code.trim() || typeof item.name !== "string" || !item.name.trim() || typeof item.barcode !== "string" || typeof item.unit !== "string" || !item.unit.trim() || ![item.cost, item.price, item.stock, item.reorder].every((v) => Number.isFinite(v) && v >= 0)) || new Set(restoredItems.map((item) => item.code)).size !== restoredItems.length || new Set(restoredItems.map((item) => item.barcode).filter(Boolean)).size !== restoredItems.filter((item) => item.barcode).length) throw new Error("قائمة الأصناف المحلية غير صالحة. أوقفنا الكتابة لحماية البيانات.");
      const restoredWarehouses = snapshot.warehouses ?? DEFAULT_WAREHOUSES;
      if (!Array.isArray(restoredWarehouses) || restoredWarehouses.length === 0 || restoredWarehouses.some((warehouse) => !warehouse || typeof warehouse.id !== "string" || !warehouse.id.trim() || typeof warehouse.name !== "string" || !warehouse.name.trim() || typeof warehouse.location !== "string" || typeof warehouse.active !== "boolean") || new Set(restoredWarehouses.map((warehouse) => warehouse.id)).size !== restoredWarehouses.length) throw new Error("قائمة المستودعات المحلية غير صالحة. أوقفنا الكتابة لحماية البيانات.");
      setItems(restoredItems);
      setWarehouses(restoredWarehouses);
      setCostCenters(Array.isArray(snapshot.costCenters) ? snapshot.costCenters : []);
      setFixedAssets(Array.isArray(snapshot.fixedAssets) ? snapshot.fixedAssets : []);
      setEmployees(Array.isArray(snapshot.employees) ? snapshot.employees : []);
      setPayrollRuns(Array.isArray(snapshot.payrollRuns) ? snapshot.payrollRuns : []);
      setPosShifts(Array.isArray(snapshot.posShifts) ? snapshot.posShifts : []);
      setBoms(Array.isArray(snapshot.boms) ? snapshot.boms : []);
      setProductionOrders(Array.isArray(snapshot.productionOrders) ? snapshot.productionOrders : []);
      setLocalUsers(Array.isArray(snapshot.localUsers) ? snapshot.localUsers : []);
      setBranches(Array.isArray(snapshot.branches) ? snapshot.branches : [{ id: "BR-01", code: "MAIN", name: restoredCompany.branch || "الفرع الرئيسي", city: "", phone: restoredCompany.phone || "", active: true }]);
      commitEntries(snapshot.entries.map((entry) => entry.document && (entry.document.kind === "sale" || entry.document.kind === "purchase") && !entry.document.warehouseId ? { ...entry, document: { ...entry.document, warehouseId: restoredWarehouses[0].id } } : entry));
      setRates(snapshot.rates);
      setDisplayCur(snapshot.displayCur);
      return restoredCompany;
    }
    const freshCompany = fallbackCompany ?? { ...COMPANY, activity: "تجارة عامة", phone: "", address: "", baseCurrency: "YER" as const, fiscalYearStart: "2026-01-01" };
    registerAccounts(ACCOUNTS);
    setAccounts(ACCOUNTS);
    registerParties([]);
    setParties([]);
    setItems([]);
    setWarehouses(DEFAULT_WAREHOUSES);
    setCostCenters([]);
    setFixedAssets([]);
    setEmployees([]);
    setPayrollRuns([]);
    setPosShifts([]);
    setBoms([]);
    setProductionOrders([]);
    setLocalUsers([]);
    setBranches([{ id: "BR-01", code: "MAIN", name: freshCompany.branch || "الفرع الرئيسي", city: "", phone: "", active: true }]);
    setCompany(freshCompany);
    setRates(DEFAULT_RATES);
    setDisplayCur(freshCompany.baseCurrency);
    commitEntries([]);
    return freshCompany;
  }, [commitEntries]);

  // Restore the active company workspace from durable IndexedDB before enabling writes.
  useEffect(() => {
    let active = true;
    void readCompaniesRegistry({ id: "primary", name: COMPANY.name, baseCurrency: "YER", createdAt: new Date().toISOString() })
      .then(async (registry) => {
        if (!active) return;
        const targetWsId = registry.activeCompanyId || "primary";
        const existingProfile = loadStoredBusinessProfile(targetWsId);
        const initialActId = normalizeActivityId(existingProfile?.profileId);
        const initialScope = activityDbScopeId(targetWsId, initialActId);
        registerActivityScope(targetWsId, initialActId);
        const snapshot = await readLocalSnapshot(initialScope);
        if (!active) return;
        workspaceCompanyIdRef.current = targetWsId;
        setWorkspaceCompanyId(targetWsId);
        activeCompanyIdRef.current = initialScope;
        setActiveCompanyId(initialScope);
        const loadedCompany = hydrateSnapshot(snapshot);
        const normalizedCompanies = registry.companies.map((c) =>
          c.id === targetWsId ? { ...c, name: loadedCompany.name, baseCurrency: loadedCompany.baseCurrency } : c
        );
        setCompanies(normalizedCompanies);
        activeActivityIdRef.current = initialActId;
        setStoredProfile(existingProfile);
        setOnboardingOpen(!existingProfile?.configured);
        setStorageError(null);
        setStorageReady(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStorageError(error instanceof Error ? error.message : "تعذر الوصول إلى التخزين المحلي.");
        setStorageReady(true);
      });
    return () => { active = false; };
  }, [hydrateSnapshot]);

  // Keep activeActivityIdRef aligned with the currently active profile without cross-activity seeding.
  useEffect(() => {
    activeActivityIdRef.current = normalizeActivityId(storedProfile?.profileId);
  }, [storedProfile?.profileId]);

  // Persist changes locally for the active isolated company workspace.
  useEffect(() => {
    if (!storageReady || storageError || migrationLock.current) return;
    if (skipNextAutoSave.current) { skipNextAutoSave.current = false; return; }
    const cid = activeCompanyIdRef.current;
    const snapshot = { schemaVersion: 9 as const, entries, rates, displayCur, accounts, parties, items, warehouses, costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders, localUsers, branches, company };
    saveQueueRef.current = saveQueueRef.current.then(async () => {
      const updatedAt = await writeLocalSnapshot(snapshot, snapshotRevisionRef.current, cid);
      snapshotRevisionRef.current = updatedAt;
      saveFailedRef.current = false;
    }).catch((error: unknown) => {
      saveFailedRef.current = true;
      setStorageError(error instanceof Error ? error.message : "تعذر حفظ البيانات محلياً أو تعارضت نسخة جهاز آخر.");
    });
  }, [entries, rates, displayCur, accounts, parties, items, warehouses, costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders, localUsers, branches, company, storageReady, storageError]);

  const alerts = useMemo(() => buildAlerts(entries, items, warehouses), [entries, items, warehouses]);

  const toast = useCallback((kind: Toast["kind"], title: string, text?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, title, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 4500);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const setRate = useCallback((c: CurCode, v: number) => { if (migrationLock.current || !Number.isFinite(v) || v <= 0) return; setRates((r) => ({ ...r, [c]: c === company.baseCurrency ? 1 : v })); }, [company.baseCurrency]);

  const money = useCallback(
    (base: number, dec?: number) => fmtMoney(base / rates[displayCur], displayCur, dec),
    [rates, displayCur],
  );

  const updateCompany: Ctx["updateCompany"] = useCallback((next) => {
    if (migrationLock.current) return { ok: false, error: "هناك عملية ترحيل عملة جارية؛ انتظر حتى تنتهي." };
    if (!next.name.trim()) return { ok: false, error: "اسم الشركة مطلوب." };
    if (!next.activity.trim()) return { ok: false, error: "النشاط التجاري مطلوب." };
    if (!["YER", "SAR", "USD"].includes(next.baseCurrency)) return { ok: false, error: "العملة الأساسية غير مدعومة." };
    if (next.baseCurrency !== company.baseCurrency) return { ok: false, error: "تغيير العملة الأساسية غير متاح حالياً؛ محرك الأستاذ والتقارير ما زال يعتمد الريال اليمني. لن نغيّر تصنيف الأرصدة أو القيود القديمة قبل تنفيذ ترحيل محاسبي كامل للعملة." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next.fiscalYearStart) || !Number.isFinite(Date.parse(next.fiscalYearStart + "T00:00:00Z")) || new Date(next.fiscalYearStart + "T00:00:00Z").toISOString().slice(0,10) !== next.fiscalYearStart) return { ok: false, error: "تاريخ بداية السنة المالية غير صالح." };
    const taxRate = next.defaultTaxRate === undefined ? undefined : Number(next.defaultTaxRate);
    if (taxRate !== undefined && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100)) return { ok: false, error: "نسبة الضريبة يجب أن تكون بين 0% و100%." };
    const cleaned = { ...next, name: next.name.trim(), activity: next.activity.trim(), branch: next.branch.trim(), phone: next.phone.trim(), address: next.address.trim(), user: next.user.trim(), role: next.role.trim(), defaultTaxRate: taxRate, ...(next.taxNumber !== undefined ? { taxNumber: next.taxNumber.trim() || undefined } : {}) };
    setCompany(cleaned);
    setCompanies((cur) => {
      const updated = cur.map((c) => c.id === workspaceCompanyIdRef.current ? { ...c, name: cleaned.name, baseCurrency: cleaned.baseCurrency } : c);
      void saveCompaniesRegistry({ activeCompanyId: workspaceCompanyIdRef.current, companies: updated }).catch(() => {});
      return updated;
    });
    return { ok: true };
  }, [company.baseCurrency]);

  const updateClosedThrough: Ctx["updateClosedThrough"] = useCallback((date) => {
    if (migrationLock.current) return { ok: false, error: "هناك عملية ترحيل عملة جارية؛ انتظر حتى تنتهي." };
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z")) || new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date)) {
      return { ok: false, error: "تاريخ إقفال الفترة غير صالح." };
    }
    setCompany((current) => ({ ...current, closedThrough: date || undefined }));
    return { ok: true };
  }, []);

  const addAccount: Ctx["addAccount"] = useCallback((account) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!/^\d{1,12}$/.test(account.code)) return { ok: false, error: "رمز الحساب يجب أن يتكون من أرقام فقط (حتى 12 رقماً)." };
    if (!account.name.trim()) return { ok: false, error: "اسم الحساب مطلوب." };
    if (accounts.some((a) => a.code === account.code)) return { ok: false, error: "رمز الحساب مستخدم بالفعل." };
    const isLeaf = account.leaf !== false;
    let parentCode: string | undefined = account.parent || undefined;
    if (isLeaf) {
      const parent = accounts.find((a) => a.code === account.parent);
      if (!parent || parent.leaf) return { ok: false, error: "اختر حساباً رئيسياً صالحاً." };
      if (parent.type !== account.type) return { ok: false, error: "يجب أن تتطابق طبيعة الحساب الفرعي مع حسابه الرئيسي." };
      parentCode = parent.code;
    } else if (parentCode) {
      const parent = accounts.find((a) => a.code === parentCode);
      if (!parent || parent.leaf) return { ok: false, error: "الحساب الأب غير صالح." };
      if (parent.type !== account.type) return { ok: false, error: "يجب أن تتطابق طبيعة الحساب مع حسابه الأب." };
    }
    const created: Account = {
      ...account,
      name: account.name.trim(),
      parent: parentCode,
      leaf: isLeaf,
      active: account.active !== false,
    };
    const next = [
      ...accounts.map((a) => parentCode && a.code === parentCode ? { ...a, leaf: false } : a),
      created,
    ];
    setAccounts(next); registerAccounts(next);
    return { ok: true };
  }, [accounts]);

  const addAccountsBatch: Ctx["addAccountsBatch"] = useCallback((newAccounts) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة.", added: [] };
    if (!newAccounts.length) return { ok: true, added: [] };
    const parentUpdates = new Set<string>();
    const existingCodes = new Set(accounts.map((a) => a.code));
    const added: Account[] = [];
    for (const acc of newAccounts) {
      if (!/^\d{1,12}$/.test(acc.code) || !acc.name.trim() || existingCodes.has(acc.code)) continue;
      const isLeaf = acc.leaf !== false;
      if (isLeaf && acc.parent) {
        const parent = accounts.find((a) => a.code === acc.parent);
        if (!parent || parent.type !== acc.type) continue;
        parentUpdates.add(parent.code);
      }
      existingCodes.add(acc.code);
      added.push({ ...acc, name: acc.name.trim(), leaf: isLeaf, active: acc.active !== false });
    }
    if (!added.length) return { ok: true, added: [] };
    const next = [
      ...accounts.map((a) => parentUpdates.has(a.code) ? { ...a, leaf: false } : a),
      ...added,
    ];
    setAccounts(next);
    registerAccounts(next);
    return { ok: true, added };
  }, [accounts]);

  const addItem: Ctx["addItem"] = useCallback((item, openingEntry) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const code = item.code.trim().toUpperCase();
    const barcode = item.barcode.trim();
    const ownerActivity = normalizeActivityId(item.activityId ?? activeActivityIdRef.current);
    const allMeta = loadAllItemMeta(activeCompanyId);
    if (!code || !item.name.trim() || !item.unit.trim()) return { ok: false, error: "رمز الصنف والاسم ووحدة القياس مطلوبة." };
    if (items.some((current) => current.code === code)) return { ok: false, error: "رمز الصنف مستخدم مسبقاً." };
    if (
      barcode &&
      items.some(
        (current) =>
          current.barcode === barcode &&
          resolveItemActivityId(current, allMeta[current.code]) === ownerActivity,
      )
    ) {
      return { ok: false, error: "الباركود مستخدم لصنف آخر ضمن نفس النشاط." };
    }
    if (![item.cost, item.price, item.stock, item.reorder].every((value) => Number.isFinite(value) && value >= 0)) return { ok: false, error: "التكلفة والسعر والرصيد وحد إعادة الطلب يجب أن تكون أرقاماً غير سالبة." };

    let openingJournal: JEntry | undefined;
    if (openingEntry) {
      const documentLine = openingEntry.document?.lines[0];
      const expectedValue = documentLine ? Math.round(documentLine.quantity * item.cost * 100) / 100 : 0;
      const debit = openingEntry.lines.find((line) => line.acc === "1131");
      const credit = openingEntry.lines.find((line) => line.acc === "3101");
      if (openingEntry.type !== "opening" || openingEntry.document?.kind !== "stockIn" ||
          openingEntry.document.lines.length !== 1 || documentLine?.itemCode !== code ||
          !openingEntry.document.warehouseId || !Number.isFinite(documentLine?.quantity) || (documentLine?.quantity ?? 0) <= 0 ||
          !debit || !credit || openingEntry.lines.length !== 2 ||
          Math.abs(debit.dr - expectedValue) >= 0.005 || debit.cr !== 0 ||
          Math.abs(credit.cr - expectedValue) >= 0.005 || credit.dr !== 0) {
        return { ok: false, error: "بيانات الرصيد الافتتاحي لا تطابق الصنف أو قيمة المخزون المتوقعة." };
      }
      const errors = validateEntry(openingEntry, "post");
      const openingKey = openingEntry.openingKey ?? `opening:${openingEntry.date}:${openingEntry.cur}`;
      if (entriesRef.current.some((entry) => entry.type === "opening" && entry.openingKey === openingKey)) errors.push("يوجد قيد افتتاحي مسجل بالفعل لهذا الصنف.");
      if (errors.length) return { ok: false, error: errors[0] };
      openingJournal = {
        id: nextId(entriesRef.current), no: nextNo(entriesRef.current, TYPE_PREFIX.opening), date: openingEntry.date,
        desc: openingEntry.desc.trim(), type: "opening", cur: openingEntry.cur, rate: openingEntry.rate,
        lines: openingEntry.lines.filter((line) => line.acc), status: "posted", auto: openingEntry.auto,
        user: company.user || COMPANY.user, openingKey, document: openingEntry.document,
      };
    }

    setItems((current) => [...current, { ...item, activityId: ownerActivity, code, barcode, name: item.name.trim(), unit: item.unit.trim(), sold: 0, prevSold: 0, active: true }]);
    if (openingJournal) commitEntries([...entriesRef.current, openingJournal]);
    return { ok: true };
  }, [activeCompanyId, items, company.user, commitEntries]);

  const updateItem: Ctx["updateItem"] = useCallback((code, item) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const existingItem = items.find((current) => current.code === code);
    if (!existingItem) return { ok: false, error: "الصنف غير موجود." };
    if (!item.name.trim() || !item.unit.trim()) return { ok: false, error: "اسم الصنف ووحدة القياس مطلوبان." };
    if (item.code.trim().toUpperCase() !== code) return { ok: false, error: "لا يمكن تغيير رمز الصنف بعد استخدامه في الحركات." };
    const trimmedBarcode = item.barcode.trim();
    const allMeta = loadAllItemMeta(activeCompanyId);
    const ownerActivity = resolveItemActivityId(existingItem, allMeta[code]);
    if (
      trimmedBarcode &&
      items.some(
        (current) =>
          current.code !== code &&
          current.barcode === trimmedBarcode &&
          resolveItemActivityId(current, allMeta[current.code]) === ownerActivity,
      )
    ) {
      return { ok: false, error: "الباركود مستخدم لصنف آخر ضمن نفس النشاط." };
    }
    if (![item.cost, item.price, item.stock, item.reorder].every((value) => Number.isFinite(value) && value >= 0)) return { ok: false, error: "قيم الصنف غير صالحة." };
    setItems((current) => current.map((existing) => existing.code === code ? { ...existing, ...item, activityId: existing.activityId ?? item.activityId ?? ownerActivity, code, barcode: trimmedBarcode, name: item.name.trim(), unit: item.unit.trim() } : existing));
    return { ok: true };
  }, [activeCompanyId, items]);

  const addWarehouse: Ctx["addWarehouse"] = useCallback((warehouse) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const name = warehouse.name.trim();
    if (!name) return { ok: false, error: "اسم المستودع مطلوب." };
    if (warehouses.some((current) => current.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return { ok: false, error: "يوجد مستودع بهذا الاسم." };
    setWarehouses((current) => [...current, { ...warehouse, id: "WH-" + Date.now().toString(36).toUpperCase(), name, location: warehouse.location.trim(), active: true }]);
    return { ok: true };
  }, [warehouses]);

  const addCostCenter: Ctx["addCostCenter"] = useCallback((cc) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const code = cc.code.trim().toUpperCase();
    const name = cc.name.trim();
    if (!code || !name) return { ok: false, error: "رمز مركز التكلفة والاسم مطلوبان." };
    if (costCenters.some((c) => c.code.toUpperCase() === code)) return { ok: false, error: "رمز مركز التكلفة مستخدم بالفعل." };
    if (cc.budget !== undefined && (!Number.isFinite(cc.budget) || cc.budget < 0)) return { ok: false, error: "الموازنة التقديرية يجب أن تكون صفراً أو أكبر." };
    if (cc.parent && !costCenters.some((center) => center.id === cc.parent)) return { ok: false, error: "مركز التكلفة الأب غير موجود." };
    const id = "CC-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 5).toUpperCase();
    setCostCenters((current) => [...current, { ...cc, id, code, name, active: true }]);
    return { ok: true };
  }, [costCenters]);

  const updateCostCenter: Ctx["updateCostCenter"] = useCallback((id, patch) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!costCenters.some((c) => c.id === id)) return { ok: false, error: "مركز التكلفة غير موجود." };
    if (!patch.name.trim()) return { ok: false, error: "اسم مركز التكلفة مطلوب." };
    if (patch.budget !== undefined && (!Number.isFinite(patch.budget) || patch.budget < 0)) return { ok: false, error: "الموازنة التقديرية غير صالحة." };
    if (patch.parent) {
      if (patch.parent === id) return { ok: false, error: "لا يمكن جعل مركز التكلفة أباً لنفسه." };
      let cursor = costCenters.find((center) => center.id === patch.parent);
      if (!cursor) return { ok: false, error: "مركز التكلفة الأب غير موجود." };
      const visited = new Set<string>();
      while (cursor) {
        if (cursor.id === id) return { ok: false, error: "هذا التعديل ينشئ دورة في تسلسل مراكز التكلفة." };
        if (visited.has(cursor.id)) return { ok: false, error: "يوجد تسلسل أبوة غير صالح في مراكز التكلفة." };
        visited.add(cursor.id);
        cursor = cursor.parent ? costCenters.find((center) => center.id === cursor!.parent) : undefined;
      }
    }
    setCostCenters((current) => current.map((c) => c.id === id ? { ...c, name: patch.name.trim(), budget: patch.budget, parent: patch.parent || undefined } : c));
    return { ok: true };
  }, [costCenters]);

  const setCostCenterActive: Ctx["setCostCenterActive"] = useCallback((id, active) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!costCenters.some((c) => c.id === id)) return { ok: false, error: "مركز التكلفة غير موجود." };
    setCostCenters((current) => current.map((c) => c.id === id ? { ...c, active } : c));
    return { ok: true };
  }, [costCenters]);

  const addFixedAsset: Ctx["addFixedAsset"] = useCallback((asset) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const code = asset.code.trim().toUpperCase();
    const name = asset.name.trim();
    if (!code || !name) return { ok: false, error: "رمز الأصل واسمه مطلوبان." };
    if (fixedAssets.some((a) => a.code.toUpperCase() === code)) return { ok: false, error: "رمز الأصل الثابت مستخدم بالفعل." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asset.purchaseDate)) return { ok: false, error: "تاريخ الشراء غير صالح." };
    if (!accounts.some((a) => a.code === asset.assetAccount && a.leaf && a.type === "asset")) return { ok: false, error: "اختر حساب أصل ثابت فرعي صالحاً." };
    if (![asset.cost, asset.salvageValue, asset.accumulatedOpening].every((v) => Number.isFinite(v) && v >= 0) || asset.cost <= 0) {
      return { ok: false, error: "التكلفة يجب أن تكون أكبر من صفر والخردة ومجمع الإهلاك غير سالبين." };
    }
    if (asset.salvageValue > asset.cost) return { ok: false, error: "قيمة الخردة لا يمكن أن تتجاوز تكلفة الأصل." };
    if (asset.accumulatedOpening > asset.cost - asset.salvageValue) return { ok: false, error: "مجمع الإهلاك الافتتاحي يتجاوز القيمة القابلة للإهلاك." };
    if (!Number.isFinite(asset.usefulLifeMonths) || asset.usefulLifeMonths < 1) return { ok: false, error: "العمر الإنتاجي بالشهور يجب أن يكون شهراً واحداً على الأقل." };
    const id = "FA-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 5).toUpperCase();
    setFixedAssets((current) => [...current, { ...asset, id, code, name, category: asset.category.trim() || "عام", location: asset.location?.trim() || "", status: "active", depreciationHistory: [] }]);
    return { ok: true };
  }, [fixedAssets, accounts]);

  const updateFixedAsset: Ctx["updateFixedAsset"] = useCallback((id, patch) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const existing = fixedAssets.find((a) => a.id === id);
    if (!existing) return { ok: false, error: "الأصل غير موجود." };
    if (patch.name !== undefined && !patch.name.trim()) return { ok: false, error: "اسم الأصل مطلوب." };
    if (patch.usefulLifeMonths !== undefined && (!Number.isFinite(patch.usefulLifeMonths) || patch.usefulLifeMonths < 1)) return { ok: false, error: "العمر الإنتاجي يجب أن يكون شهراً على الأقل." };
    if (patch.salvageValue !== undefined && (!Number.isFinite(patch.salvageValue) || patch.salvageValue < 0 || patch.salvageValue > existing.cost)) return { ok: false, error: "قيمة الخردة غير صالحة." };
    const depreciationAssumptionsChanged =
      (patch.method !== undefined && patch.method !== existing.method) ||
      (patch.usefulLifeMonths !== undefined && patch.usefulLifeMonths !== existing.usefulLifeMonths) ||
      (patch.salvageValue !== undefined && patch.salvageValue !== existing.salvageValue);
    if (depreciationAssumptionsChanged) {
      const activeEntryIds = new Set(entriesRef.current
        .filter((entry) => entry.status === "posted" && !entry.reversedBy)
        .map((entry) => entry.id));
      const hasPostedDepreciation = existing.accumulatedOpening > 0.005 ||
        (existing.depreciationHistory ?? []).some((history) => activeEntryIds.has(history.entryId));
      if (hasPostedDepreciation) {
        return { ok: false, error: "لا يمكن تغيير طريقة الإهلاك أو العمر الإنتاجي أو قيمة الخردة بعد ترحيل إهلاك. استخدم إجراء تصحيح محاسبياً موثقاً بدلاً من تغيير أساس الأصول بأثر رجعي." };
      }
    }
    setFixedAssets((current) => current.map((a) => a.id === id ? {
      ...a,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.category !== undefined ? { category: patch.category.trim() || "عام" } : {}),
      ...(patch.location !== undefined ? { location: patch.location.trim() } : {}),
      ...(patch.costCenter !== undefined ? { costCenter: patch.costCenter || undefined } : {}),
      ...(patch.usefulLifeMonths !== undefined ? { usefulLifeMonths: patch.usefulLifeMonths } : {}),
      ...(patch.salvageValue !== undefined ? { salvageValue: patch.salvageValue } : {}),
      ...(patch.method !== undefined ? { method: patch.method } : {}),
    } : a));
    return { ok: true };
  }, [fixedAssets]);

  const addEmployee: Ctx["addEmployee"] = useCallback((emp) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const code = emp.code.trim().toUpperCase();
    const name = emp.name.trim();
    if (!code || !name) return { ok: false, error: "الرقم الوظيفي واسم الموظف مطلوبان." };
    if (employees.some((e) => e.code.toUpperCase() === code)) return { ok: false, error: "الرقم الوظيفي مستخدم بالفعل." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(emp.hireDate)) return { ok: false, error: "تاريخ التعيين غير صالح." };
    if (![emp.baseSalary, emp.allowances, emp.deductions].every((v) => Number.isFinite(v) && v >= 0)) return { ok: false, error: "الراتب والبدلات والاستقطاعات يجب أن تكون غير سالبة." };
    if (emp.baseSalary + emp.allowances - emp.deductions < 0) return { ok: false, error: "الاستقطاعات تتجاوز إجمالي الراتب والبدلات." };
    const id = "EMP-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 5).toUpperCase();
    setEmployees((current) => [...current, { ...emp, id, code, name, role: emp.role.trim(), department: emp.department.trim(), phone: emp.phone.trim(), active: true }]);
    return { ok: true, id };
  }, [employees]);

  const updateEmployee: Ctx["updateEmployee"] = useCallback((id, patch) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!employees.some((e) => e.id === id)) return { ok: false, error: "الموظف غير موجود." };
    if (!patch.name.trim()) return { ok: false, error: "اسم الموظف مطلوب." };
    if (![patch.baseSalary, patch.allowances, patch.deductions].every((v) => Number.isFinite(v) && v >= 0)) return { ok: false, error: "القيم المالية غير صالحة." };
    if (patch.baseSalary + patch.allowances - patch.deductions < 0) return { ok: false, error: "الاستقطاعات تتجاوز إجمالي الراتب والبدلات." };
    setEmployees((current) => current.map((e) => e.id === id ? { ...e, ...patch, name: patch.name.trim(), role: patch.role.trim(), department: patch.department.trim(), phone: patch.phone.trim() } : e));
    return { ok: true };
  }, [employees]);

  const setEmployeeActive: Ctx["setEmployeeActive"] = useCallback((id, active) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!employees.some((e) => e.id === id)) return { ok: false, error: "الموظف غير موجود." };
    setEmployees((current) => current.map((e) => e.id === id ? { ...e, active } : e));
    return { ok: true };
  }, [employees]);

  const addParty: Ctx["addParty"] = useCallback((party) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const name = party.name.trim();
    if (!name) return { ok: false, error: "اسم العميل أو المورد مطلوب." };
    const dup = parties.some(
      (p) => p.active !== false && p.kind === party.kind && p.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (dup) {
      return { ok: false, error: party.kind === "customer" ? "يوجد عميل نشط بهذا الاسم بالفعل." : "يوجد مورد نشط بهذا الاسم بالفعل." };
    }
    const city = party.city.trim() || "غير محدد";
    if (party.limit !== undefined && (!Number.isFinite(party.limit) || party.limit < 0)) return { ok: false, error: "حد الائتمان يجب أن يكون صفراً أو مبلغاً موجباً." };
    const existingIds = new Set(parties.map((p) => p.id));
    let id = `P${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    while (existingIds.has(id)) {
      id = `P${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    }
    const next = [...parties, { ...party, id, name, city, phone: party.phone.trim(), active: true }];
    setParties(next); registerParties(next);
    return { ok: true, id };
  }, [parties]);

  const updateParty: Ctx["updateParty"] = useCallback((id, patch) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const current = parties.find((p) => p.id === id);
    if (!current) return { ok: false, error: "العميل أو المورد غير موجود." };
    if (!patch.name.trim() || !patch.city.trim()) return { ok: false, error: "الاسم والمدينة مطلوبان." };
    if (patch.limit !== undefined && (!Number.isFinite(patch.limit) || patch.limit < 0)) return { ok: false, error: "حد الائتمان غير صالح." };
    const next = parties.map((p) => p.id === id ? { ...p, ...patch, name: patch.name.trim(), city: patch.city.trim(), phone: patch.phone.trim() } : p);
    setParties(next); registerParties(next);
    return { ok: true };
  }, [parties]);

  const setPartyActive: Ctx["setPartyActive"] = useCallback((id, active) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!parties.some((p) => p.id === id)) return { ok: false, error: "الطرف غير موجود." };
    const next = parties.map((p) => p.id === id ? { ...p, active } : p);
    setParties(next); registerParties(next);
    return { ok: true };
  }, [parties]);

  const updateAccount: Ctx["updateAccount"] = useCallback((code, patch) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const current = accounts.find((a) => a.code === code);
    if (!current) return { ok: false, error: "الحساب غير موجود." };
    const hasEntries = entries.some((e) => e.lines.some((line) => line.acc === code));
    if (hasEntries && patch.type !== current.type) return { ok: false, error: "لا يمكن تغيير طبيعة حساب مرتبط بحركات محاسبية." };
    if (patch.active === false && accounts.some((a) => a.parent === code && a.active !== false)) {
      return { ok: false, error: "لا يمكن إيقاف حساب رئيسي تحته حسابات فرعية نشطة." };
    }
    if (!patch.name.trim()) return { ok: false, error: "اسم الحساب مطلوب." };
    const next = accounts.map((a) => a.code === code ? {
      ...a,
      name: patch.name.trim(),
      type: patch.type,
      ...(patch.cur !== undefined ? { cur: patch.cur || undefined } : {}),
      ...(patch.role !== undefined ? { role: patch.role || undefined } : {}),
      ...(patch.nature !== undefined ? { nature: patch.nature || undefined } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
    } : a);
    setAccounts(next); registerAccounts(next);
    return { ok: true };
  }, [accounts, entries]);

  const deleteAccount: Ctx["deleteAccount"] = useCallback((code) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const current = accounts.find((a) => a.code === code);
    if (!current) return { ok: false, error: "الحساب غير موجود." };
    if (entries.some((e) => e.lines.some((line) => line.acc === code))) {
      return { ok: false, error: "لا يمكن حذف حساب مرتبط بحركات محاسبية. يمكنك إيقافه فقط." };
    }
    if (accounts.some((a) => a.parent === code)) {
      return { ok: false, error: "لا يمكن حذف حساب رئيسي يحتوي على حسابات فرعية." };
    }
    const next = accounts.filter((a) => a.code !== code);
    setAccounts(next); registerAccounts(next);
    return { ok: true };
  }, [accounts, entries]);

  const submitEntry: Ctx["submitEntry"] = useCallback((inp, mode) => {
    if (migrationLock.current) return { ok: false, errors: ["عمليات الكتابة موقوفة أثناء ترحيل العملة."] };
    const current = entriesRef.current;
    const cleanOpKey = inp.opKey?.trim();
    if (cleanOpKey) {
      const existing = current.find((e) => e.opKey === cleanOpKey);
      if (existing) {
        return { ok: true, errors: [], entry: existing };
      }
    }
    if (mode === "post" && company.closedThrough && inp.date <= company.closedThrough) {
      return { ok: false, errors: [`الفترة المالية مغلقة حتى ${company.closedThrough}؛ لا يمكن ترحيل قيد بهذا التاريخ.`] };
    }
    // Reserve IDs and numbers synchronously; consecutive calls must see the previous append.
    const built = buildEntry(current, inp, mode, company.user || COMPANY.user);
    if (!built.ok) return { ok: false, errors: built.errors };
    commitEntries([...current, built.entry]);
    return { ok: true, errors: [], entry: built.entry };
  }, [company.user, company.closedThrough, commitEntries]);

  const updateDraft: Ctx["updateDraft"] = useCallback((id, inp, mode) => {
    if (migrationLock.current) return { ok: false, errors: ["عمليات الكتابة موقوفة أثناء ترحيل العملة."] };
    const current = entriesRef.current;
    const existing = current.find((x) => x.id === id);
    if (!existing) return { ok: false, errors: ["المسودة غير موجودة."] };
    if (existing.status !== "draft") return { ok: false, errors: ["لا يمكن تعديل قيد مرحّل؛ استخدم القيد العكسي للتصحيح."] };
    if (mode === "post" && company.closedThrough && inp.date <= company.closedThrough) {
      return { ok: false, errors: [`الفترة المالية مغلقة حتى ${company.closedThrough}؛ لا يمكن ترحيل قيد بهذا التاريخ.`] };
    }
    const errs = validateEntry(inp, mode);
    if (errs.length) return { ok: false, errors: errs };
    const updated: JEntry = {
      ...existing,
      date: inp.date,
      desc: inp.desc.trim(),
      cur: inp.cur,
      rate: inp.rate,
      lines: inp.lines.filter((line) => line.acc),
      status: mode === "post" ? "posted" : "draft",
      refNo: inp.refNo?.trim() || undefined,
      attachment: inp.attachment || undefined,
      ...(inp.document !== undefined ? { document: inp.document } : {}),
    };
    commitEntries(current.map((x) => (x.id === id ? updated : x)));
    return { ok: true, errors: [], entry: updated };
  }, [company.closedThrough, commitEntries]);

  const deleteDraft: Ctx["deleteDraft"] = useCallback((id) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const current = entriesRef.current;
    const existing = current.find((x) => x.id === id);
    if (!existing) return { ok: false, error: "المسودة غير موجودة." };
    if (existing.status !== "draft") return { ok: false, error: "لا يمكن حذف قيد مرحّل؛ يُسمح بحذف المسودات فقط." };
    commitEntries(current.filter((x) => x.id !== id));
    return { ok: true };
  }, [commitEntries]);

  const postDraft = useCallback((id: string) => {
    if (migrationLock.current) return false;
    const current = entriesRef.current;
    const e = current.find((x) => x.id === id);
    if (!e) return false;
    if (company.closedThrough && e.date <= company.closedThrough) {
      toast("error", "الفترة المالية مغلقة", `لا يمكن ترحيل قيد بتاريخ ${e.date} لأن الفترة مغلقة حتى ${company.closedThrough}.`);
      return false;
    }
    const errs = validateEntry({ date: e.date, desc: e.desc, type: e.type, cur: e.cur, rate: e.rate, lines: e.lines, auto: e.auto }, "post");
    if (errs.length) { toast("error", "تعذّر ترحيل القيد", errs[0]); return false; }
    commitEntries(current.map((x) => (x.id === id ? { ...x, status: "posted" } : x)));
    toast("success", "تم ترحيل القيد", `القيد ${e.no} أصبح مرحّلاً ولا يمكن تعديله.`);
    return true;
  }, [company.closedThrough, toast, commitEntries]);

  const postDraftsBatch: Ctx["postDraftsBatch"] = useCallback((ids) => {
    if (migrationLock.current || ids.length === 0) return { posted: 0, failed: 0 };
    const idSet = new Set(ids);
    let posted = 0;
    let failed = 0;
    const next = entriesRef.current.map((e) => {
      if (!idSet.has(e.id) || e.status !== "draft") return e;
      if (company.closedThrough && e.date <= company.closedThrough) {
        failed++;
        return e;
      }
      const errs = validateEntry({ date: e.date, desc: e.desc, type: e.type, cur: e.cur, rate: e.rate, lines: e.lines, auto: e.auto }, "post");
      if (errs.length) {
        failed++;
        return e;
      }
      posted++;
      return { ...e, status: "posted" as const };
    });
    if (posted > 0) commitEntries(next);
    return { posted, failed };
  }, [company.closedThrough, commitEntries]);

  const reverseEntry = useCallback((id: string, reason?: string) => {
    if (migrationLock.current) return false;
    const current = entriesRef.current;
    const original = current.find((entry) => entry.id === id);
    if (!original) {
      toast("warn", "لا يمكن عكس هذا القيد", "القيد غير موجود.");
      return false;
    }
    if (reversalLocks.current.has(id)) {
      toast("warn", "لا يمكن عكس هذا القيد", "بدأ عكس هذا القيد بالفعل.");
      return false;
    }
    reversalLocks.current.add(id);
    const result = buildReversalEntry(
      original, current, localISODate(), company.user || COMPANY.user, reason,
    );
    if (!result.ok) {
      reversalLocks.current.delete(id);
      toast("warn", "لا يمكن عكس هذا القيد", result.error);
      return false;
    }
    const reversal = result.entry;
    commitEntries([
      ...current.map((entry) => entry.id === id ? { ...entry, reversedBy: reversal.id } : entry),
      reversal,
    ]);
    setPayrollRuns((runs) => runs.map((run) => {
      if (!run.lines.some((line) => line.paidEntryId === id)) return run;
      const lines = run.lines.map((line) => line.paidEntryId === id
        ? { ...line, paid: false, paidAt: undefined, paidEntryId: undefined }
        : line);
      const paidLines = lines.filter((line) => line.paid && line.net > 0);
      const allPaid = lines.every((line) => line.paid || line.net <= 0);
      const paidAmount = round2(paidLines.reduce((sum, line) => sum + line.net, 0));
      const paymentEntryId = lines.filter((line) => line.paidEntryId).at(-1)?.paidEntryId;
      const paidAt = lines.filter((line) => line.paidAt).map((line) => line.paidAt!).sort().at(-1);
      return {
        ...run,
        lines,
        paidAmount,
        status: allPaid ? "paid" : paidLines.length ? "partial" : "posted",
        paymentEntryId,
        paidAt,
        ...(paidLines.length === 0 ? { paidFromAccount: undefined } : {}),
      };
    }));
    toast("success", "تم إنشاء القيد العكسي", `${reversal.no} يعكس ${original.no}. القيد الأصلي محفوظ دون تعديل.`);
    return true;
  }, [toast, company.user, commitEntries]);

  const postMonthlyDepreciation: Ctx["postMonthlyDepreciation"] = useCallback((period, date) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!/^\d{4}-\d{2}$/.test(period)) return { ok: false, error: "صيغة الشهر غير صالحة (YYYY-MM)." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 7) !== period) return { ok: false, error: "تاريخ قيد الإهلاك يجب أن يقع داخل شهر الإهلاك المحدد." };
    const plan = buildDepreciationPlan(fixedAssets, entriesRef.current, period);
    if (!plan.items.length || plan.total <= 0) {
      return { ok: false, error: "لا توجد أصول مستحقة للإهلاك في هذه الفترة (أو تم إهلاكها مسبقاً)." };
    }
    const r = submitEntry({
      date,
      desc: `قيد إهلاك الأصول الثابتة – شهر ${period} (${plan.items.length} أصل)`,
      type: "depreciation",
      cur: company.baseCurrency,
      rate: 1,
      lines: plan.lines,
      auto: true,
    }, "post");
    if (!r.ok || !r.entry) return { ok: false, error: r.errors[0] ?? "تعذر ترحيل قيد الإهلاك." };
    const entryId = r.entry.id;
    const planById = new Map(plan.items.map((it) => [it.assetId, it.amount]));
    setFixedAssets((current) => current.map((fa) => {
      const amount = planById.get(fa.id);
      if (!amount) return fa;
      return {
        ...fa,
        depreciationHistory: [...(fa.depreciationHistory ?? []), { period, date, amount, entryId }],
      };
    }));
    return { ok: true, entryNo: r.entry.no, total: plan.total };
  }, [fixedAssets, submitEntry, company.baseCurrency]);

  const disposeFixedAsset: Ctx["disposeFixedAsset"] = useCallback((id, date, proceeds, cashAccount) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const asset = fixedAssets.find((a) => a.id === id);
    if (!asset) return { ok: false, error: "الأصل غير موجود." };
    if (asset.status === "disposed") return { ok: false, error: "هذا الأصل مستبعد بالفعل." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < asset.purchaseDate) return { ok: false, error: "تاريخ الاستبعاد لا يمكن أن يسبق تاريخ شراء الأصل." };
    if (!Number.isFinite(proceeds) || proceeds < 0) return { ok: false, error: "قيمة البيع يجب أن تكون صفراً أو أكبر." };
    if (proceeds > 0 && (!cashAccount || !accounts.some((a) => a.code === cashAccount && a.leaf && (a.role === "cash" || a.role === "bank")))) {
      return { ok: false, error: "اختر صندوقاً أو بنكاً صالحاً لاستلام قيمة البيع." };
    }
    const plan = buildDisposalPlan(asset, entriesRef.current, proceeds, cashAccount);
    const r = submitEntry({
      date,
      desc: `استبعاد أصل ثابت – ${asset.code} ${asset.name}`,
      type: "adjustment",
      cur: company.baseCurrency,
      rate: 1,
      lines: plan.lines,
      auto: true,
    }, "post");
    if (!r.ok || !r.entry) return { ok: false, error: r.errors[0] ?? "تعذر ترحيل قيد الاستبعاد." };
    setFixedAssets((current) => current.map((fa) => fa.id === id ? {
      ...fa,
      status: "disposed",
      disposedAt: date,
      disposalProceeds: proceeds,
      disposalEntryId: r.entry!.id,
    } : fa));
    return { ok: true, entryNo: r.entry.no, gainLoss: plan.gainLoss };
  }, [fixedAssets, accounts, submitEntry, company.baseCurrency]);

  const postPayrollAccrual: Ctx["postPayrollAccrual"] = useCallback((period, date, customLines) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!/^\d{4}-\d{2}$/.test(period)) return { ok: false, error: "صيغة الشهر غير صالحة (YYYY-MM)." };
    if (payrollRuns.some((r) => r.period === period && r.status !== "reversed")) return { ok: false, error: `تم إنشاء مسيّر رواتب لشهر ${period} مسبقاً.` };
    const activeEmps = employees.filter((e) => e.active);
    const lines = customLines && customLines.length > 0 ? customLines : activeEmps.map((e) => computePayrollLine(e));
    const activeEmployeeIds = new Set(activeEmps.map((employee) => employee.id));
    if (lines.some((line) => !activeEmployeeIds.has(line.employeeId))) return { ok: false, error: "يحتوي مسيّر الرواتب على موظف غير نشط أو غير موجود." };
    const errs = validatePayrollLines(lines);
    if (errs.length) return { ok: false, error: errs[0] };
    const totalGross = round2(lines.reduce((s, l) => s + l.gross, 0));
    const totalDeductions = round2(lines.reduce((s, l) => s + l.deductions, 0));
    const totalNet = round2(lines.reduce((s, l) => s + l.net, 0));
    const entryLines = buildPayrollAccrualLines(lines, period);
    const r = submitEntry({
      date,
      desc: `استحقاق رواتب الموظفين – شهر ${period} (${lines.length} موظف)`,
      type: "expense",
      cur: company.baseCurrency,
      rate: 1,
      lines: entryLines,
      auto: true,
    }, "post");
    if (!r.ok || !r.entry) return { ok: false, error: r.errors[0] ?? "تعذر ترحيل قيد استحقاق الرواتب." };
    const run: PayrollRun = {
      id: "PR-" + Date.now().toString(36).toUpperCase(),
      period,
      date,
      status: "posted",
      lines,
      totalGross,
      totalDeductions,
      totalNet,
      paidAmount: 0,
      accrualEntryId: r.entry.id,
    };
    setPayrollRuns((current) => [run, ...current]);
    return { ok: true, run, entryNo: r.entry.no };
  }, [payrollRuns, employees, submitEntry, company.baseCurrency]);

  const payPayrollRun: Ctx["payPayrollRun"] = useCallback((runId, date, cashAccount, employeeIds) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const run = payrollRuns.find((r) => r.id === runId);
    if (!run) return { ok: false, error: "مسيّر الرواتب غير موجود." };
    if (run.status === "paid") return { ok: false, error: "تم صرف هذا المسيّر بالكامل مسبقاً." };
    if (run.status === "reversed") return { ok: false, error: "لا يمكن صرف مسيّر معكوس." };
    const acc = accounts.find((a) => a.code === cashAccount && a.leaf && (a.role === "cash" || a.role === "bank"));
    if (!acc) return { ok: false, error: "اختر صندوقاً أو بنكاً صالحاً للصرف." };
    if ((acc.cur ?? company.baseCurrency) !== company.baseCurrency) {
      return { ok: false, error: `صرف الرواتب يجب أن يتم من حساب بعملة الشركة الأساسية (${company.baseCurrency}).` };
    }
    const targetLines = employeeIds && employeeIds.length > 0
      ? run.lines.filter((l) => !l.paid && employeeIds.includes(l.employeeId))
      : run.lines.filter((l) => !l.paid);
    if (targetLines.length === 0) return { ok: false, error: "لا يوجد موظفون مستحقون غير مصروفين في هذا الاختيار." };
    const payTotal = round2(targetLines.reduce((s, l) => s + l.net, 0));
    const available = accountOriginalBalance(entriesRef.current, cashAccount, company.baseCurrency);
    if (payTotal > available + 0.005) {
      return { ok: false, error: `رصيد «${acc.name}» غير كافٍ لصرف المبلغ (${payTotal.toLocaleString("en-US")}، المتاح ${available.toLocaleString("en-US")}).` };
    }
    const label = targetLines.length === 1 ? `صرف راتب ${targetLines[0].name} – شهر ${run.period}` : `صرف رواتب الموظفين (${targetLines.length}) – شهر ${run.period}`;
    const r = submitEntry({
      date,
      desc: label,
      type: "payment",
      cur: company.baseCurrency,
      rate: 1,
      lines: buildPayrollPaymentLines(payTotal, cashAccount, run.period),
      auto: true,
    }, "post");
    if (!r.ok || !r.entry) return { ok: false, error: r.errors[0] ?? "تعذر ترحيل قيد الصرف." };
    const paidSet = new Set(targetLines.map((l) => l.employeeId));
    setPayrollRuns((current) => current.map((pr) => {
      if (pr.id !== runId) return pr;
      const updatedLines = pr.lines.map((l) => paidSet.has(l.employeeId) ? { ...l, paid: true, paidAt: date, paidEntryId: r.entry!.id } : l);
      const allPaid = updatedLines.every((l) => l.paid || l.net <= 0);
      const paidAmount = round2(updatedLines.filter((l) => l.paid).reduce((s, l) => s + l.net, 0));
      return {
        ...pr,
        lines: updatedLines,
        paidAmount,
        status: allPaid ? "paid" : "partial",
        paymentEntryId: r.entry!.id,
        paidFromAccount: cashAccount,
        paidAt: date,
      };
    }));
    return { ok: true, entryNo: r.entry.no };
  }, [payrollRuns, accounts, submitEntry, company.baseCurrency]);

  const reversePayrollRun: Ctx["reversePayrollRun"] = useCallback((runId, reason) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const run = payrollRuns.find((r) => r.id === runId);
    if (!run) return { ok: false, error: "المسيّر غير موجود." };
    if (run.status === "reversed") return { ok: false, error: "تم عكس هذا المسيّر مسبقاً." };
    const activeEntryIds = new Set(entriesRef.current
      .filter((entry) => entry.status === "posted" && !entry.reversedBy)
      .map((entry) => entry.id));
    const hasActivePayment = run.lines.some((line) =>
      line.paid && (!line.paidEntryId || activeEntryIds.has(line.paidEntryId)),
    );
    if (hasActivePayment) {
      return { ok: false, error: "لا يمكن عكس الاستحقاق قبل عكس جميع قيود صرف الرواتب المرتبطة به." };
    }
    const ok = reverseEntry(run.accrualEntryId, reason || `إلغاء/عكس مسيّر رواتب شهر ${run.period}`);
    if (!ok) return { ok: false, error: "تعذر عكس قيد الاستحقاق (تأكد أن الفترة غير مقفلة وأن القيد غير معكوس)." };
    setPayrollRuns((current) => current.map((pr) => pr.id === runId ? { ...pr, status: "reversed" } : pr));
    return { ok: true };
  }, [payrollRuns, reverseEntry]);

  const openPosShift: Ctx["openPosShift"] = useCallback((warehouseId, cashAccount, openingCash) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (posShifts.some((s) => s.status === "open" && s.warehouseId === warehouseId && s.cashAccount === cashAccount)) {
      return { ok: false, error: "توجد وردية مفتوحة بالفعل على نفس المستودع والصندوق." };
    }
    if (!warehouses.some((w) => w.id === warehouseId && w.active)) return { ok: false, error: "اختر مستودعاً نشطاً." };
    if (!accounts.some((a) => a.code === cashAccount && a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === company.baseCurrency)) {
      return { ok: false, error: "اختر صندوقاً أو بنكاً صالحاً بالعملة الأساسية." };
    }
    if (!Number.isFinite(openingCash) || openingCash < 0) return { ok: false, error: "الرصيد الافتتاحي للوردية يجب أن يكون صفراً أو أكبر." };
    const shift: PosShift = {
      id: "SH-" + Date.now().toString(36).toUpperCase(),
      openedAt: new Date().toISOString(),
      openedBy: company.user || COMPANY.user,
      warehouseId,
      cashAccount,
      openingCash: round2(openingCash),
      cashSales: 0,
      bankSales: 0,
      creditSales: 0,
      totalDiscount: 0,
      cashReturns: 0,
      cashIns: 0,
      cashOuts: 0,
      movements: [],
      taxCollected: 0,
      salesCount: 0,
      entryIds: [],
      status: "open",
    };
    setPosShifts((current) => [shift, ...current]);
    return { ok: true, shift };
  }, [posShifts, warehouses, accounts, company.baseCurrency, company.user]);

  const checkoutPos: Ctx["checkoutPos"] = useCallback((input) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const activeShift = input.shiftId
      ? posShifts.find((s) => s.id === input.shiftId && s.status === "open")
      : posShifts.find((s) => s.status === "open");
    if (!activeShift) return { ok: false, error: "افتح وردية نقطة بيع أولاً قبل تسجيل المبيعات." };
    const planned = buildPosCheckoutPlan({
      cart: input.cart,
      items,
      entries: entriesRef.current,
      warehouses,
      warehouseId: activeShift.warehouseId,
      discount: input.discount,
      taxRate: input.taxRate,
      paymentMode: input.paymentMode,
      settlementAccount: input.settlementAccount || activeShift.cashAccount,
      paidAmount: input.paymentMode === "credit" ? input.paidAmount : undefined,
      cashAllocations: input.cashAllocations,
      partyId: input.partyId,
      allowZeroStock: input.allowZeroStock,
    });
    if (!planned.ok) return planned;
    const party = input.partyId ? parties.find((p) => p.id === input.partyId) : undefined;
    const paidAmt = planned.plan.paidAmount;
    const dueAmt = planned.plan.dueAmount;
    const contextSuffix = input.contextDesc?.trim() ? ` [${input.contextDesc.trim()}]` : "";
    const cleanOpKey = input.opKey?.trim() || undefined;
    if (cleanOpKey) {
      const existing = entriesRef.current.find((e) => e.opKey === cleanOpKey);
      if (existing) {
        return {
          ok: true,
          entry: existing,
          total: round2((existing.document?.paidAmount ?? 0) + (existing.document?.dueAmount ?? 0)),
          taxAmount: existing.document?.taxAmount ?? 0,
          subtotal: existing.document?.subtotal ?? 0,
          discount: existing.document?.discountTotal ?? 0,
          paidAmount: existing.document?.paidAmount ?? 0,
          dueAmount: existing.document?.dueAmount ?? 0,
        };
      }
    }
    const res = submitEntry({
      date: input.date,
      desc: `فاتورة نقطة بيع${party ? ` – ${party.name}` : " – عميل نقدي"}${contextSuffix}`,
      type: "sales",
      cur: company.baseCurrency,
      rate: 1,
      auto: true,
      ...(cleanOpKey ? { opKey: cleanOpKey } : {}),
      lines: planned.plan.entryLines,
      document: {
        kind: "sale",
        partyId: party?.id ?? "",
        partyName: party?.name ?? "عميل نقدي (POS)",
        paidAmount: paidAmt,
        dueAmount: dueAmt,
        settlementAccount: paidAmt > 0 ? (input.settlementAccount || activeShift.cashAccount) : undefined,
        warehouseId: activeShift.warehouseId,
        subtotal: planned.plan.subtotal,
        discountTotal: planned.plan.discount,
        taxRate: input.taxRate,
        taxAmount: planned.plan.taxAmount,
        lines: planned.plan.documentLines,
      },
    }, "post");
    if (!res.ok || !res.entry) return { ok: false, error: res.errors[0] ?? "تعذر ترحيل فاتورة نقطة البيع." };
    const cashAdded = paidAmt;
    const creditAdded = dueAmt;
    setPosShifts((current) => current.map((s) => s.id === activeShift.id && !s.entryIds.includes(res.entry!.id) ? {
      ...s,
      cashSales: round2(s.cashSales + cashAdded),
      creditSales: round2(s.creditSales + creditAdded),
      totalDiscount: round2((s.totalDiscount ?? 0) + planned.plan.discount),
      taxCollected: round2(s.taxCollected + planned.plan.taxAmount),
      salesCount: s.salesCount + 1,
      entryIds: [...s.entryIds, res.entry!.id],
    } : s));
    return {
      ok: true,
      entry: res.entry,
      total: planned.plan.total,
      taxAmount: planned.plan.taxAmount,
      subtotal: planned.plan.subtotal,
      discount: planned.plan.discount,
      paidAmount: paidAmt,
      dueAmount: dueAmt,
    };
  }, [posShifts, items, warehouses, parties, submitEntry, company.baseCurrency]);

  const recordShiftCashMovement: Ctx["recordShiftCashMovement"] = useCallback((shiftId, kind, amount, reason, counterAcc, date) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const shift = posShifts.find((s) => s.id === shiftId && s.status === "open");
    if (!shift) return { ok: false, error: "الوردية غير موجودة أو مغلقة." };
    const val = round2(amount);
    if (!Number.isFinite(val) || val <= 0) return { ok: false, error: "أدخل مبلغاً أكبر من صفر." };
    const cleanReason = reason.trim() || (kind === "in" ? "تغذية نقدية للوردية" : "سحب نقدي من الوردية");
    const cAcc = counterAcc || (kind === "in" ? "1102" : "5208");
    if (cAcc === shift.cashAccount) return { ok: false, error: "اختر حساباً مقابلاً مختلفاً عن صندوق الوردية." };
    const lines = kind === "in"
      ? [{ acc: shift.cashAccount, dr: val, cr: 0, memo: cleanReason }, { acc: cAcc, dr: 0, cr: val, memo: cleanReason }]
      : [{ acc: cAcc, dr: val, cr: 0, memo: cleanReason }, { acc: shift.cashAccount, dr: 0, cr: val, memo: cleanReason }];
    const r = submitEntry({
      date,
      desc: `${kind === "in" ? "تغذية صندوق" : "سحب نقدي"} – وردية ${shift.id}: ${cleanReason}`,
      type: kind === "in" ? "transfer" : "expense",
      cur: company.baseCurrency,
      rate: 1,
      auto: true,
      lines,
    }, "post");
    if (!r.ok || !r.entry) return { ok: false, error: r.errors[0] ?? "تعذر ترحيل حركة الصندوق." };
    const movement = {
      id: "MV-" + Date.now().toString(36).toUpperCase(),
      kind,
      amount: val,
      reason: cleanReason,
      at: new Date().toISOString(),
      entryId: r.entry.id,
      entryNo: r.entry.no,
    };
    setPosShifts((current) => current.map((s) => s.id === shiftId ? {
      ...s,
      cashIns: round2((s.cashIns ?? 0) + (kind === "in" ? val : 0)),
      cashOuts: round2((s.cashOuts ?? 0) + (kind === "out" ? val : 0)),
      movements: [...(s.movements ?? []), movement],
    } : s));
    return { ok: true, entryNo: r.entry.no };
  }, [posShifts, submitEntry, company.baseCurrency]);

  const closePosShift: Ctx["closePosShift"] = useCallback((shiftId, countedCash, date, note) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const shift = posShifts.find((s) => s.id === shiftId);
    if (!shift || shift.status === "closed") return { ok: false, error: "الوردية غير موجودة أو مغلقة بالفعل." };
    if (!Number.isFinite(countedCash) || countedCash < 0) return { ok: false, error: "النقدية المعدودة يجب أن تكون صفراً أو أكبر." };
    const summary = buildShiftCloseSummary(shift, countedCash);
    let adjustmentEntryId: string | undefined;
    let adjustmentEntryNo: string | undefined;
    if (summary.adjustmentLines.length) {
      const r = submitEntry({
        date,
        desc: `تسوية ${summary.variance > 0 ? "زيادة" : "عجز"} نقدية – إغلاق وردية ${shift.id}`,
        type: "adjustment",
        cur: company.baseCurrency,
        rate: 1,
        auto: true,
        lines: summary.adjustmentLines,
      }, "post");
      if (!r.ok || !r.entry) return { ok: false, error: r.errors[0] ?? "تعذر ترحيل قيد تسوية الوردية." };
      adjustmentEntryId = r.entry.id;
      adjustmentEntryNo = r.entry.no;
    }
    setPosShifts((current) => current.map((s) => s.id === shiftId ? {
      ...s,
      status: "closed",
      closedAt: new Date().toISOString(),
      countedCash: summary.counted,
      expectedCash: summary.expected,
      variance: summary.variance,
      note: note?.trim() || undefined,
      ...(adjustmentEntryId ? { adjustmentEntryId } : {}),
    } : s));
    return { ok: true, variance: summary.variance, adjustmentEntryNo };
  }, [posShifts, submitEntry, company.baseCurrency]);

  const addBom: Ctx["addBom"] = useCallback((bom) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const code = bom.code.trim().toUpperCase();
    const name = bom.name.trim();
    if (!code || !name) return { ok: false, error: "رمز قائمة المواد والاسم مطلوبان." };
    if (boms.some((b) => b.code.toUpperCase() === code)) return { ok: false, error: "رمز قائمة المواد مستخدم بالفعل." };
    if (!items.some((i) => i.code === bom.finishedItemCode)) return { ok: false, error: "اختر صنفاً نهائياً صالحاً." };
    if (!Number.isFinite(bom.outputQty) || bom.outputQty <= 0) return { ok: false, error: "الكمية الناتجة يجب أن تكون أكبر من صفر." };
    if (!Number.isFinite(bom.overheadCost) || bom.overheadCost < 0) return { ok: false, error: "تكلفة التصنيع غير المباشرة غير صالحة." };
    if (!bom.components.length || bom.components.some((c) => !items.some((i) => i.code === c.itemCode) || c.itemCode === bom.finishedItemCode || !Number.isFinite(c.quantity) || c.quantity <= 0)) {
      return { ok: false, error: "تحقق من المكونات الخام (لا يمكن استخدام المنتج النهائي كمادة خام ويجب أن تكون الكميات موجبة)." };
    }
    const id = "BOM-" + Date.now().toString(36).toUpperCase();
    setBoms((current) => [...current, { ...bom, id, code, name, active: true }]);
    return { ok: true };
  }, [boms, items]);

  const setBomActive: Ctx["setBomActive"] = useCallback((id, active) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    setBoms((current) => current.map((b) => b.id === id ? { ...b, active } : b));
    return { ok: true };
  }, []);

  const executeProductionOrder: Ctx["executeProductionOrder"] = useCallback((bomId, batches, warehouseId, date) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const bom = boms.find((b) => b.id === bomId && b.active);
    if (!bom) return { ok: false, error: "قائمة المواد غير موجودة أو موقوفة." };
    const planned = buildProductionPlan({ bom, batches, items, entries: entriesRef.current, warehouses, warehouseId });
    if (!planned.ok) return planned;

    const issue = submitEntry({
      date,
      desc: `أمر تصنيع (صرف مواد خام) – ${bom.name} (${batches} دفعة)`,
      type: "adjustment",
      cur: company.baseCurrency,
      rate: 1,
      auto: true,
      lines: planned.plan.issueEntryLines,
      document: {
        kind: "stockOut", partyId: "", partyName: "قسم التصنيع", paidAmount: 0, dueAmount: 0,
        warehouseId, lines: planned.plan.issueDocumentLines,
      },
    }, "post");
    if (!issue.ok || !issue.entry) return { ok: false, error: issue.errors[0] ?? "تعذر صرف المواد الخام." };

    const receipt = submitEntry({
      date,
      desc: `أمر تصنيع (إضافة منتج تام) – ${bom.name} (${round2(bom.outputQty * batches)} وحدة)`,
      type: "adjustment",
      cur: company.baseCurrency,
      rate: 1,
      auto: true,
      lines: planned.plan.receiptEntryLines,
      document: {
        kind: "stockIn", partyId: "", partyName: "قسم التصنيع", paidAmount: 0, dueAmount: 0,
        warehouseId, lines: planned.plan.receiptDocumentLines,
      },
    }, "post");
    if (!receipt.ok || !receipt.entry) return { ok: false, error: receipt.errors[0] ?? "تعذر إضافة المنتج التام." };

    const order: ProductionOrder = {
      id: "PRD-" + Date.now().toString(36).toUpperCase(),
      no: `PRD-${String(productionOrders.length + 1).padStart(4, "0")}`,
      date,
      bomId: bom.id,
      bomName: bom.name,
      finishedItemCode: bom.finishedItemCode,
      outputQty: round2(bom.outputQty * batches),
      warehouseId,
      batches,
      rawCost: planned.plan.rawCost,
      overheadCost: planned.plan.overheadCost,
      totalCost: planned.plan.totalFinishedCost,
      issueEntryId: issue.entry.id,
      receiptEntryId: receipt.entry.id,
    };
    setProductionOrders((current) => [order, ...current]);
    return { ok: true, order };
  }, [boms, items, warehouses, productionOrders.length, submitEntry, company.baseCurrency]);

  const addLocalUser: Ctx["addLocalUser"] = useCallback((user) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const username = user.username.trim().toLowerCase();
    const displayName = user.displayName.trim();
    if (!username || !displayName) return { ok: false, error: "اسم الدخول والاسم الكامل مطلوبان." };
    if (localUsers.some((u) => u.username.toLowerCase() === username)) return { ok: false, error: "اسم الدخول مستخدم بالفعل." };
    const created: LocalUser = {
      id: "USR-" + Date.now().toString(36).toUpperCase(),
      username,
      displayName,
      role: user.role,
      active: true,
      createdAt: new Date().toISOString(),
      ...(user.pinHash ? { pinHash: user.pinHash } : {}),
    };
    setLocalUsers((current) => [...current, created]);
    return { ok: true };
  }, [localUsers]);

  const updateLocalUser: Ctx["updateLocalUser"] = useCallback((id, patch) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const existing = localUsers.find((u) => u.id === id);
    if (!existing) return { ok: false, error: "المستخدم غير موجود." };
    if (patch.displayName !== undefined && !patch.displayName.trim()) return { ok: false, error: "الاسم الكامل مطلوب." };
    const nextDisplay = patch.displayName !== undefined ? patch.displayName.trim() : existing.displayName;
    const nextRole = patch.role ?? existing.role;
    setLocalUsers((current) => current.map((u) => u.id === id ? {
      ...u,
      displayName: nextDisplay,
      role: nextRole,
      ...(patch.pinHash === null ? { pinHash: undefined } : patch.pinHash ? { pinHash: patch.pinHash } : {}),
    } : u));
    if (company.user === existing.displayName && company.role === ROLE_LABEL[existing.role]) {
      setCompany((current) => ({ ...current, user: nextDisplay, role: ROLE_LABEL[nextRole] }));
    }
    return { ok: true };
  }, [localUsers, company.user, company.role]);

  const deleteLocalUser: Ctx["deleteLocalUser"] = useCallback((id) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const target = localUsers.find((u) => u.id === id);
    if (!target) return { ok: false, error: "المستخدم غير موجود." };
    if (company.user === target.displayName && company.role === ROLE_LABEL[target.role]) {
      return { ok: false, error: "لا يمكن حذف المشغل النشط حالياً." };
    }
    setLocalUsers((current) => current.filter((u) => u.id !== id));
    return { ok: true };
  }, [localUsers, company.user, company.role]);

  const setLocalUserActive: Ctx["setLocalUserActive"] = useCallback((id, active) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    setLocalUsers((current) => current.map((u) => u.id === id ? { ...u, active } : u));
    return { ok: true };
  }, []);

  const switchActiveUser: Ctx["switchActiveUser"] = useCallback((id) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const target = localUsers.find((u) => u.id === id && u.active);
    if (!target) return { ok: false, error: "المستخدم غير موجود أو موقوف." };
    setCompany((current) => ({ ...current, user: target.displayName, role: ROLE_LABEL[target.role] }));
    return { ok: true };
  }, [localUsers]);

  const importAccountsBatch: Ctx["importAccountsBatch"] = useCallback((rows) => {
    if (migrationLock.current) return { ok: false, imported: 0, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!rows.length) return { ok: false, imported: 0, error: "لا توجد صفوف صالحة للاستيراد." };
    const nextMap = new Map(accounts.map((a) => [a.code, { ...a }]));
    let imported = 0;
    for (const acc of rows) {
      if (nextMap.has(acc.code)) continue;
      if (acc.parent && nextMap.has(acc.parent)) {
        nextMap.get(acc.parent)!.leaf = false;
      }
      nextMap.set(acc.code, { ...acc, leaf: true });
      imported++;
    }
    const next = [...nextMap.values()];
    setAccounts(next);
    registerAccounts(next);
    return { ok: true, imported };
  }, [accounts]);

  const importPartiesBatch: Ctx["importPartiesBatch"] = useCallback((rows) => {
    if (migrationLock.current) return { ok: false, imported: 0, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!rows.length) return { ok: false, imported: 0, error: "لا توجد صفوف صالحة للاستيراد." };
    const stamp = Date.now().toString(36).toUpperCase();
    const added = rows.map((p, idx) => ({ ...p, id: `P${stamp}${idx}`, active: true }));
    const next = [...parties, ...added];
    setParties(next);
    registerParties(next);
    return { ok: true, imported: added.length };
  }, [parties]);

  const importItemsBatch: Ctx["importItemsBatch"] = useCallback((rows) => {
    if (migrationLock.current) return { ok: false, imported: 0, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!rows.length) return { ok: false, imported: 0, error: "لا توجد صفوف صالحة للاستيراد." };
    const allMeta = loadAllItemMeta(activeCompanyId);
    const existingCodes = new Set(items.map((it) => it.code.toUpperCase()));
    const existingBarcodes = new Set(
      items
        .filter((it) => Boolean(it.barcode))
        .map((it) => `${resolveItemActivityId(it, allMeta[it.code])}::${it.barcode}`),
    );
    const added: Item[] = [];
    for (const it of rows) {
      const code = it.code.trim().toUpperCase();
      const barcode = it.barcode.trim();
      const activityId = normalizeActivityId(it.activityId ?? activeActivityIdRef.current);
      if (!code || existingCodes.has(code)) {
        return { ok: false, imported: 0, error: `رمز الصنف ${code} مكرر أو غير صالح.` };
      }
      if (barcode && existingBarcodes.has(`${activityId}::${barcode}`)) {
        return { ok: false, imported: 0, error: `الباركود ${barcode} مستخدم لصنف آخر ضمن نفس النشاط (${activityId}).` };
      }
      existingCodes.add(code);
      if (barcode) existingBarcodes.add(`${activityId}::${barcode}`);
      added.push({ ...it, code, barcode, activityId, stock: 0, sold: 0, prevSold: 0, active: true });
    }
    setItems((current) => [...current, ...added]);
    return { ok: true, imported: added.length };
  }, [activeCompanyId, items]);

  const getLedgerBaseCurrency = useCallback((): CurCode => {
    const historicalBasis = entriesRef.current.find((entry) => entry.baseRateCurrency)?.baseRateCurrency;
    if (historicalBasis) return historicalBasis;
    if (entriesRef.current.length === 0) {
      if (Math.abs(rates[company.baseCurrency] - 1) <= 1e-9) return company.baseCurrency;
      throw new Error("أساس الدفاتر غير قابل للتحقق من نسخة بلا قيود؛ أوقفنا الترحيل لحماية الأرصدة.");
    }
    return "YER";
  }, [company.baseCurrency, rates]);

  const previewCurrencyMigration: Ctx["previewCurrencyMigration"] = useCallback((target, customRate) => {
    try {
      const effectiveRates = customRate && Number.isFinite(customRate) && customRate > 0 && target !== getLedgerBaseCurrency()
        ? { ...rates, [target]: customRate }
        : rates;
      const preview = buildCurrencyMigration({
        company, ledgerBaseCurrency: getLedgerBaseCurrency(), rates: effectiveRates,
        entries: entriesRef.current, items, parties, costCenters, fixedAssets, employees, payrollRuns,
        posShifts, boms, productionOrders, target,
        approvedBy: company.user || "مدير الجهاز", auditId: "PREVIEW",
        at: new Date().toISOString(),
      });
      const fingerprint = JSON.stringify({ company, rates: effectiveRates, entries: entriesRef.current, items, parties, accounts, warehouses, costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders });
      return { ok: true, preview, fingerprint };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذرت معاينة ترحيل العملة." };
    }
  }, [company, getLedgerBaseCurrency, rates, items, parties, accounts, warehouses, costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders]);

  const migrateBaseCurrency: Ctx["migrateBaseCurrency"] = useCallback(async (target, password, expectedFingerprint, customRate) => {
    if (migrationLock.current) return { ok: false, error: "توجد عملية كتابة أو ترحيل جارية بالفعل." };
    migrationLock.current = true;
    try {
      await saveQueueRef.current;
      if (saveFailedRef.current) throw new Error("فشل حفظ تعديل سابق أو تعارض مع نافذة أخرى؛ أعد تحميل البيانات قبل الترحيل.");
      const ledgerBaseCurrency = getLedgerBaseCurrency();
      const effectiveRates = customRate && Number.isFinite(customRate) && customRate > 0 && target !== ledgerBaseCurrency
        ? { ...rates, [target]: customRate }
        : rates;
      const currentFingerprint = JSON.stringify({ company, rates: effectiveRates, entries: entriesRef.current, items, parties, accounts, warehouses, costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders });
      if (currentFingerprint !== expectedFingerprint) throw new Error("تغيرت البيانات بعد المعاينة. أنشئ معاينة جديدة قبل الاعتماد.");
      if (!storageReady || storageError) throw new Error("التخزين المحلي غير جاهز أو يحتوي على خطأ.");
      if (!(await verifyManagerPassword(password))) throw new Error("كلمة مرور المدير غير صحيحة.");
      const snapshot = await readLocalSnapshot(activeCompanyIdRef.current);
      if (!snapshot) throw new Error("لا توجد نسخة محلية محفوظة يمكن ترحيلها بأمان.");
      const currentEntries = entriesRef.current;
      if (!snapshot.updatedAt || snapshot.updatedAt !== snapshotRevisionRef.current ||
          snapshot.company?.baseCurrency !== company.baseCurrency) {
        throw new Error("تغير إصدار البيانات المحلية منذ المعاينة. أعد تحميل البيانات ثم أعد المعاينة.");
      }
      const result = buildCurrencyMigration({
        company, ledgerBaseCurrency, rates: effectiveRates, entries: currentEntries, items, parties,
        costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders,
        target, approvedBy: company.user.trim() || "مدير الجهاز",
        auditId: crypto.randomUUID(), at: new Date().toISOString(),
      });
      const migratedRevision = await writeCurrencyMigrationAtomically({
        expectedSnapshotUpdatedAt: snapshot.updatedAt,
        audit: result.audit,
        snapshot: {
          schemaVersion: 9, company: result.company, branches, accounts,
          parties: result.parties, items: result.items, warehouses,
          costCenters: result.costCenters ?? costCenters,
          fixedAssets: result.fixedAssets ?? fixedAssets,
          employees: result.employees ?? employees,
          payrollRuns: result.payrollRuns ?? payrollRuns,
          posShifts: result.posShifts ?? posShifts,
          boms: result.boms ?? boms,
          productionOrders: result.productionOrders ?? productionOrders,
          localUsers,
          entries: result.entries, rates: result.rates, displayCur,
        },
      }, activeCompanyIdRef.current);
      snapshotRevisionRef.current = migratedRevision;
      skipNextAutoSave.current = true;
      setCompany(result.company);
      setCompanies((cur) => {
        const updated = cur.map((c) => c.id === workspaceCompanyIdRef.current ? { ...c, name: result.company.name, baseCurrency: result.company.baseCurrency } : c);
        void saveCompaniesRegistry({ activeCompanyId: workspaceCompanyIdRef.current, companies: updated }).catch(() => {});
        return updated;
      });
      setRates(result.rates);
      setItems(result.items);
      setParties(result.parties);
      if (result.costCenters) setCostCenters(result.costCenters);
      if (result.fixedAssets) setFixedAssets(result.fixedAssets);
      if (result.employees) setEmployees(result.employees);
      if (result.payrollRuns) setPayrollRuns(result.payrollRuns);
      if (result.posShifts) setPosShifts(result.posShifts);
      if (result.boms) setBoms(result.boms);
      if (result.productionOrders) setProductionOrders(result.productionOrders);
      registerParties(result.parties);
      commitEntries(result.entries);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "فشل ترحيل العملة؛ بقيت البيانات السابقة دون تغيير." };
    } finally {
      migrationLock.current = false;
    }
  }, [storageReady, storageError, company, branches, rates, items, parties, accounts, warehouses, costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders, localUsers, displayCur, getLedgerBaseCurrency, commitEntries]);

  const getCurrentSnapshot: Ctx["getCurrentSnapshot"] = useCallback(() => {
    const retailCheck = loadRetailCycleStateSafe(activeCompanyIdRef.current);
    return {
      schemaVersion: 9,
      company,
      branches,
      accounts,
      parties,
      items,
      warehouses,
      costCenters,
      fixedAssets,
      employees,
      payrollRuns,
      posShifts,
      boms,
      productionOrders,
      localUsers,
      ...(retailCheck.status === "ok" || retailCheck.status === "recovered_backup"
        ? { retailCycle: retailCheck.state }
        : {}),
      entries: entriesRef.current,
      rates,
      displayCur,
    };
  }, [company, branches, accounts, parties, items, warehouses, costCenters, fixedAssets, employees, payrollRuns, posShifts, boms, productionOrders, localUsers, rates, displayCur]);

  const addBranch: Ctx["addBranch"] = useCallback((input) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء الترحيل." };
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    if (!code || !name) return { ok: false, error: "رمز الفرع واسم الفرع مطلوبان." };
    if (branches.some((b) => b.code.toUpperCase() === code)) return { ok: false, error: "رمز الفرع مستخدم بالفعل." };
    const next: Branch = {
      id: `BR-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      code,
      name,
      city: input.city.trim(),
      phone: input.phone.trim(),
      active: true,
    };
    setBranches((cur) => [...cur, next]);
    return { ok: true };
  }, [branches]);

  const updateBranch: Ctx["updateBranch"] = useCallback((id, patch) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء الترحيل." };
    const existing = branches.find((b) => b.id === id);
    if (!existing) return { ok: false, error: "الفرع غير موجود." };
    const name = patch.name.trim();
    if (!name) return { ok: false, error: "اسم الفرع مطلوب." };
    const code = (patch.code ?? existing.code).trim().toUpperCase();
    if (!code) return { ok: false, error: "رمز الفرع مطلوب." };
    if (branches.some((b) => b.id !== id && b.code.toUpperCase() === code)) return { ok: false, error: "رمز الفرع مستخدم بالفعل." };
    setBranches((cur) => cur.map((b) => b.id === id ? { ...b, code, name, city: patch.city.trim(), phone: patch.phone.trim() } : b));
    if (company.branch === existing.name) {
      setCompany((cur) => ({ ...cur, branch: name }));
    }
    return { ok: true };
  }, [branches, company.branch]);

  const setBranchActive: Ctx["setBranchActive"] = useCallback((id, active) => {
    if (!active && branches.filter((b) => b.active).length <= 1) return { ok: false, error: "يجب إبقاء فرع نشط واحد على الأقل." };
    setBranches((cur) => cur.map((b) => b.id === id ? { ...b, active } : b));
    return { ok: true };
  }, [branches]);

  const switchBranch: Ctx["switchBranch"] = useCallback((id) => {
    const found = branches.find((b) => b.id === id);
    if (!found) return { ok: false, error: "الفرع غير موجود." };
    if (!found.active) return { ok: false, error: "لا يمكن التبديل إلى فرع موقوف." };
    setCompany((cur) => ({ ...cur, branch: found.name }));
    return { ok: true };
  }, [branches]);

  const createCompanyWorkspace: Ctx["createCompanyWorkspace"] = useCallback(async (input) => {
    if (migrationLock.current) return { ok: false, error: "توجد عملية كتابة جارية." };
    const name = input.name.trim();
    const activity = input.activity.trim() || "تجارة عامة";
    const branch = input.branch.trim() || "الفرع الرئيسي";
    if (!name) return { ok: false, error: "اسم الشركة الجديدة مطلوب." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fiscalYearStart)) return { ok: false, error: "تاريخ بداية السنة المالية غير صالح." };
    migrationLock.current = true;
    try {
      await saveQueueRef.current;
      const id = `co-${crypto.randomUUID().slice(0, 8)}`;
      const baseCur = input.baseCurrency;
      const newRates: Record<CurCode, number> = baseCur === "YER"
        ? { YER: 1, SAR: 425, USD: 1600 }
        : baseCur === "SAR"
          ? { YER: 0.00235, SAR: 1, USD: 3.75 }
          : { YER: 0.000625, SAR: 0.2667, USD: 1 };
      const newCompanyProfile: CompanyProfile = {
        name,
        activity,
        phone: "",
        address: "",
        baseCurrency: baseCur,
        fiscalYearStart: input.fiscalYearStart,
        branch,
        user: company.user || COMPANY.user,
        role: company.role || COMPANY.role,
      };
      const initialSnap: Omit<LocalSnapshot, "updatedAt"> = {
        schemaVersion: 9,
        company: newCompanyProfile,
        branches: [{ id: "BR-01", code: "MAIN", name: branch, city: "", phone: "", active: true }],
        accounts: ACCOUNTS,
        parties: [],
        items: [],
        warehouses: DEFAULT_WAREHOUSES,
        costCenters: [],
        fixedAssets: [],
        employees: [],
        payrollRuns: [],
        posShifts: [],
        boms: [],
        productionOrders: [],
        localUsers: [],
        entries: [],
        rates: newRates,
        displayCur: baseCur,
      };
      const meta: CompanyWorkspaceMeta = { id, name, baseCurrency: baseCur, createdAt: new Date().toISOString() };
      const { registry } = await createIsolatedCompany(meta, initialSnap, {
        id: "primary",
        name: company.name,
        baseCurrency: company.baseCurrency,
        createdAt: new Date().toISOString(),
      });
      clearStoredBusinessProfile(id);
      setCompanies(registry.companies);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذر إنشاء الشركة الجديدة." };
    } finally {
      migrationLock.current = false;
    }
  }, [company]);

  const switchCompanyWorkspace: Ctx["switchCompanyWorkspace"] = useCallback(async (companyId) => {
    if (companyId === workspaceCompanyIdRef.current) return { ok: true };
    if (migrationLock.current) return { ok: false, error: "توجد عملية كتابة جارية؛ انتظر لحظة." };
    migrationLock.current = true;
    try {
      await saveQueueRef.current;
      const targetMeta = companies.find((c) => c.id === companyId);
      if (!targetMeta) return { ok: false, error: "الشركة غير موجودة في السجل المحلي." };
      const targetProfile = loadStoredBusinessProfile(companyId);
      const targetActId = normalizeActivityId(targetProfile?.profileId);
      const targetScope = activityDbScopeId(companyId, targetActId);
      registerActivityScope(companyId, targetActId);
      const snapshot = await readLocalSnapshot(targetScope);
      skipNextAutoSave.current = true;
      workspaceCompanyIdRef.current = companyId;
      setWorkspaceCompanyId(companyId);
      activeCompanyIdRef.current = targetScope;
      setActiveCompanyId(targetScope);
      activeActivityIdRef.current = targetActId;
      hydrateSnapshot(snapshot, {
        ...COMPANY,
        name: targetMeta.name,
        activity: targetProfile?.configured ? resolveBusinessProfile(targetProfile).name : "تجارة عامة",
        phone: "",
        address: "",
        baseCurrency: targetMeta.baseCurrency,
        fiscalYearStart: "2026-01-01",
      });
      await saveCompaniesRegistry({ activeCompanyId: companyId, companies });
      setStoredProfile(targetProfile);
      setOnboardingOpen(!targetProfile?.configured);
      if (targetProfile?.configured) {
        saveQuickActionIds(resolveBusinessProfile(targetProfile).quickActionIds);
      }
      setStorageError(null);
      saveFailedRef.current = false;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذر التبديل بين الشركات." };
    } finally {
      migrationLock.current = false;
    }
  }, [companies, hydrateSnapshot]);

  const deleteCompanyWorkspace: Ctx["deleteCompanyWorkspace"] = useCallback(async (companyId) => {
    if (migrationLock.current) return { ok: false, error: "توجد عملية كتابة جارية." };
    migrationLock.current = true;
    try {
      const nextRegistry = await deleteIsolatedCompany(companyId);
      setCompanies(nextRegistry.companies);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذر حذف الشركة." };
    } finally {
      migrationLock.current = false;
    }
  }, []);

  const restoreBackup: Ctx["restoreBackup"] = useCallback(async (snapshot) => {
    if (migrationLock.current) return { ok: false, error: "توجد عملية ترحيل أو استعادة جارية بالفعل." };
    migrationLock.current = true;
    try {
      await saveQueueRef.current;
      const nextAccounts = snapshot.accounts ? [...snapshot.accounts, ...ACCOUNTS.filter((account) => (account.code === "4202" || account.code === "5210" || account.code === "2103") && !snapshot.accounts?.some((saved) => saved.code === account.code))] : ACCOUNTS;
      const nextParties = snapshot.parties ?? [];
      const nextItems = snapshot.items ?? [];
      const nextWarehouses = snapshot.warehouses ?? DEFAULT_WAREHOUSES;
      const nextCostCenters = Array.isArray(snapshot.costCenters) ? snapshot.costCenters : [];
      const nextFixedAssets = Array.isArray(snapshot.fixedAssets) ? snapshot.fixedAssets : [];
      const nextEmployees = Array.isArray(snapshot.employees) ? snapshot.employees : [];
      const nextPayrollRuns = Array.isArray(snapshot.payrollRuns) ? snapshot.payrollRuns : [];
      const nextPosShifts = Array.isArray(snapshot.posShifts) ? snapshot.posShifts : [];
      const nextBoms = Array.isArray(snapshot.boms) ? snapshot.boms : [];
      const nextProductionOrders = Array.isArray(snapshot.productionOrders) ? snapshot.productionOrders : [];
      const nextLocalUsers = Array.isArray(snapshot.localUsers) ? snapshot.localUsers : [];
      const nextCompany = snapshot.company ?? company;
      const nextBranches = Array.isArray(snapshot.branches) ? snapshot.branches : [{ id: "BR-01", code: "MAIN", name: nextCompany.branch || "الفرع الرئيسي", city: "", phone: nextCompany.phone || "", active: true }];
      const normalized: Omit<LocalSnapshot, "updatedAt"> = {
        schemaVersion: 9,
        company: nextCompany,
        branches: nextBranches,
        accounts: nextAccounts,
        parties: nextParties,
        items: nextItems,
        warehouses: nextWarehouses,
        costCenters: nextCostCenters,
        fixedAssets: nextFixedAssets,
        employees: nextEmployees,
        payrollRuns: nextPayrollRuns,
        posShifts: nextPosShifts,
        boms: nextBoms,
        productionOrders: nextProductionOrders,
        localUsers: nextLocalUsers,
        ...(snapshot.retailCycle ? { retailCycle: snapshot.retailCycle } : {}),
        entries: snapshot.entries,
        rates: snapshot.rates,
        displayCur: snapshot.displayCur,
      };
      let rollbackRetail: (() => void) | null = null;
      if (snapshot.retailCycle) {
        const rcRes = restoreRetailCycleChecked(activeCompanyIdRef.current, snapshot.retailCycle);
        if (!rcRes.ok) {
          return {
            ok: false,
            error: `تعذر حفظ سجل الدفعات والعروض أثناء الاستعادة: ${rcRes.error} — أُوقفت عملية الاستعادة لحماية تطابق البيانات.`,
          };
        }
        rollbackRetail = rcRes.rollback;
      }
      let newRevision: string;
      try {
        newRevision = await restoreSnapshotAtomically(normalized, "pre-restore", activeCompanyIdRef.current);
      } catch (err) {
        rollbackRetail?.();
        throw err;
      }
      snapshotRevisionRef.current = newRevision;
      skipNextAutoSave.current = true;
      registerAccounts(nextAccounts);
      registerParties(nextParties);
      setAccounts(nextAccounts);
      setParties(nextParties);
      setItems(nextItems);
      setWarehouses(nextWarehouses);
      setCostCenters(nextCostCenters);
      setFixedAssets(nextFixedAssets);
      setEmployees(nextEmployees);
      setPayrollRuns(nextPayrollRuns);
      setPosShifts(nextPosShifts);
      setBoms(nextBoms);
      setProductionOrders(nextProductionOrders);
      setLocalUsers(nextLocalUsers);
      setBranches(nextBranches);
      setCompany(nextCompany);
      setRates(snapshot.rates);
      setDisplayCur(snapshot.displayCur);
      commitEntries(snapshot.entries);
      setCompanies((cur) => {
        const updated = cur.map((c) => c.id === workspaceCompanyIdRef.current ? { ...c, name: nextCompany.name, baseCurrency: nextCompany.baseCurrency } : c);
        void saveCompaniesRegistry({ activeCompanyId: workspaceCompanyIdRef.current, companies: updated }).catch(() => {});
        return updated;
      });
      setStorageError(null);
      saveFailedRef.current = false;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "فشلت استعادة النسخة الاحتياطية." };
    } finally {
      migrationLock.current = false;
    }
  }, [company, commitEntries]);

  const openModal = useCallback((m: ModalState) => { setQuickSheet(false); setPalette(false); setModals((s) => [...s, m]); }, []);
  const closeModal = useCallback(() => setModals((s) => s.slice(0, -1)), []);
  const closeAllModals = useCallback(() => setModals([]), []);

  const markAlertsRead = useCallback(() => setRead(new Set(alerts.map((a) => a.id))), [alerts]);

  // اختصارات لوحة المفاتيح (تعمل بغض النظر عن لغة لوحة المفاتيح عبر e.code)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") { e.preventDefault(); setPalette(true); return; }
      if (e.code === "Escape") {
        if (palette) setPalette(false);
        else if (modals.length) closeModal();
        else if (assistant) setAssistant(false);
        else if (mobileNav) setMobileNav(false);
        return;
      }
      if (e.altKey) {
        const map: Record<string, ModalState> = {
          KeyN: { kind: "journal" }, KeyS: { kind: "sale" }, KeyP: { kind: "purchase" },
          KeyR: { kind: "receipt" }, KeyV: { kind: "payment" },
        };
        if (map[e.code]) { e.preventDefault(); openModal(map[e.code]); }
        else if (e.code === "KeyA") { e.preventDefault(); setAssistant((v) => !v); }
        else if (e.code === "KeyB") { e.preventDefault(); setCollapsed((v) => !v); }
        return;
      }
      if (!typing && e.key === "/") { e.preventDefault(); setPalette(true); }
      if (!typing && e.key === "?") { e.preventDefault(); openModal({ kind: "shortcuts" }); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [palette, modals.length, assistant, mobileNav, openModal, closeModal]);

  const businessProfile = useMemo(() => resolveBusinessProfile(storedProfile), [storedProfile]);

  const selectBusinessProfile = useCallback((id: BusinessProfileId, customFeatures?: Partial<FeatureFlags>) => {
    const wsId = workspaceCompanyIdRef.current;
    const next = createStoredProfile(id, {
      configured: true,
      featureOverrides: id === "custom" ? customFeatures : undefined,
      labelOverrides: undefined,
    });
    const resolved = resolveBusinessProfile(next);
    const nextActId = normalizeActivityId(id);
    const nextScope = activityDbScopeId(wsId, nextActId);
    const prevScope = activeCompanyIdRef.current;
    const baseCompanyFallback: CompanyProfile = {
      ...COMPANY,
      name: company.name,
      activity: resolved.name,
      branch: company.branch,
      phone: company.phone,
      address: company.address,
      baseCurrency: company.baseCurrency,
      fiscalYearStart: company.fiscalYearStart,
    };

    registerActivityScope(wsId, nextActId);
    activeActivityIdRef.current = nextActId;
    setStoredProfile(next);
    saveStoredBusinessProfile(wsId, next);
    saveQuickActionIds(resolved.quickActionIds);
    setOnboardingOpen(false);

    if (nextScope === prevScope) {
      setCompany((cur) => ({ ...cur, activity: resolved.name }));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("mizan-categories-updated", { detail: { companyId: nextScope, activityId: id } }));
        window.dispatchEvent(new CustomEvent("mizan-item-meta-updated", { detail: { companyId: nextScope, activityId: id } }));
      }
      toast("success", `تم تفعيل نشاط: ${resolved.name}`, "تم ربط قاعدة البيانات المعزولة الخاصة بهذا النشاط.");
      return;
    }

    // Physically swap to this activity's isolated IndexedDB snapshot so zero records ever mix.
    migrationLock.current = true;
    void saveQueueRef.current
      .then(() => readLocalSnapshot(nextScope))
      .then((nextSnap) => {
        skipNextAutoSave.current = true;
        activeCompanyIdRef.current = nextScope;
        setActiveCompanyId(nextScope);
        hydrateSnapshot(nextSnap, baseCompanyFallback);
        setCompany((cur) => ({ ...cur, activity: resolved.name }));
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("mizan-categories-updated", { detail: { companyId: nextScope, activityId: id } }));
          window.dispatchEvent(new CustomEvent("mizan-item-meta-updated", { detail: { companyId: nextScope, activityId: id } }));
        }
        toast(
          "success",
          `تم عزل وفتح قاعدة بيانات: ${resolved.name}`,
          nextSnap
            ? "تم استرجاع بيانات هذا النشاط المنفصلة دون أي اختلاط."
            : "تم فتح قاعدة بيانات جديدة فارغة ومخصصة لهذا النشاط فقط.",
        );
      })
      .catch((err: unknown) => {
        toast("error", err instanceof Error ? err.message : "تعذر التبديل إلى قاعدة بيانات النشاط.");
      })
      .finally(() => {
        migrationLock.current = false;
      });
  }, [company, hydrateSnapshot, toast]);

  const updateBusinessFeatures = useCallback((patch: Partial<FeatureFlags>) => {
    setStoredProfile((cur) => {
      const baseId: BusinessProfileId = cur?.profileId ?? "general_trade";
      const next: StoredBusinessProfile = {
        profileId: baseId,
        configured: true,
        featureOverrides: { ...(cur?.featureOverrides ?? {}), ...patch },
        labelOverrides: cur?.labelOverrides,
        updatedAt: new Date().toISOString(),
      };
      saveStoredBusinessProfile(workspaceCompanyIdRef.current, next);
      if (baseId === "custom") {
        saveQuickActionIds(resolveBusinessProfile(next).quickActionIds);
      }
      return next;
    });
  }, []);

  const updateBusinessLabels = useCallback((patch: Partial<BusinessLabels>) => {
    setStoredProfile((cur) => {
      const baseId: BusinessProfileId = cur?.profileId ?? "general_trade";
      const nextOverrides: Partial<BusinessLabels> = { ...(cur?.labelOverrides ?? {}) };
      for (const k of Object.keys(patch) as (keyof BusinessLabels)[]) {
        const val = patch[k];
        if (!val || !val.trim()) delete nextOverrides[k];
        else nextOverrides[k] = val.trim();
      }
      const next: StoredBusinessProfile = {
        profileId: baseId,
        configured: true,
        featureOverrides: cur?.featureOverrides,
        labelOverrides: Object.keys(nextOverrides).length ? nextOverrides : undefined,
        updatedAt: new Date().toISOString(),
      };
      saveStoredBusinessProfile(workspaceCompanyIdRef.current, next);
      return next;
    });
  }, []);

  const resetBusinessProfileDefaults = useCallback(() => {
    const baseId: BusinessProfileId = storedProfile?.profileId ?? "general_trade";
    const base = BUSINESS_PROFILES[baseId];
    const next = createStoredProfile(baseId, { configured: true });
    setStoredProfile(next);
    saveStoredBusinessProfile(workspaceCompanyIdRef.current, next);
    saveQuickActionIds(base.quickActionIds);
    toast("info", `تمت استعادة الإعدادات الافتراضية لنشاط ${base.name}`);
  }, [storedProfile?.profileId, toast]);

  const openOnboardingWizard = useCallback(() => setOnboardingOpen(true), []);
  const closeOnboardingWizard = useCallback(() => {
    if (!storedProfile?.configured) {
      selectBusinessProfile("general_trade");
      return;
    }
    setOnboardingOpen(false);
  }, [storedProfile?.configured, selectBusinessProfile]);

  const uiMode: UiMode = useMemo(
    () => uiModeOverrides[activeCompanyId] ?? loadUiMode(activeCompanyId, businessProfile.id),
    [uiModeOverrides, activeCompanyId, businessProfile.id],
  );
  const setUiMode = useCallback((mode: UiMode) => {
    const scope = activeCompanyIdRef.current;
    saveUiMode(scope, mode);
    setUiModeOverrides((prev) => ({ ...prev, [scope]: mode }));
  }, []);
  const toggleUiMode = useCallback(() => {
    const next: UiMode = uiMode === "simple" ? "advanced" : "simple";
    setUiMode(next);
  }, [uiMode, setUiMode]);

  const value: Ctx = {
    entries, accounts, parties, items, warehouses, costCenters, fixedAssets, employees, payrollRuns,
    posShifts, boms, productionOrders, localUsers, branches, activeCompanyId, workspaceCompanyId, companies,
    addBranch, updateBranch, setBranchActive, switchBranch,
    createCompanyWorkspace, switchCompanyWorkspace, deleteCompanyWorkspace,
    addItem, updateItem, addWarehouse,
    addCostCenter, updateCostCenter, setCostCenterActive,
    addFixedAsset, updateFixedAsset, postMonthlyDepreciation, disposeFixedAsset,
    addEmployee, updateEmployee, setEmployeeActive,
    postPayrollAccrual, payPayrollRun, reversePayrollRun,
    openPosShift, checkoutPos, recordShiftCashMovement, closePosShift,
    addBom, setBomActive, executeProductionOrder,
    addLocalUser, updateLocalUser, deleteLocalUser, setLocalUserActive, switchActiveUser,
    importAccountsBatch, importPartiesBatch, importItemsBatch,
    addParty, updateParty, setPartyActive, addAccount, addAccountsBatch, updateAccount, deleteAccount, company, updateCompany, rates, setRate, displayCur, setDisplayCur, money, alerts, readAlerts, markAlertsRead,
    submitEntry, updateDraft, deleteDraft, postDraft, postDraftsBatch, reverseEntry, toast, toasts, dismissToast,
    modals, openModal, closeModal, closeAllModals,
    sidebarCollapsed: collapsed, toggleSidebar: () => setCollapsed((v) => !v),
    mobileNav, setMobileNav, palette, setPalette, assistant, setAssistant, quickSheet, setQuickSheet,
    storageReady, storageError, previewCurrencyMigration, migrateBaseCurrency,
    getCurrentSnapshot, restoreBackup, updateClosedThrough,
    businessProfile, onboardingOpen, selectBusinessProfile, updateBusinessFeatures,
    updateBusinessLabels, resetBusinessProfileDefaults, openOnboardingWizard, closeOnboardingWizard,
    uiMode, setUiMode, toggleUiMode,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
