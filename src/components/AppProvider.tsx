"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from "react";
import {
  ACCOUNTS, COMPANY as DEMO_COMPANY, DEFAULT_RATES, FISCAL_START, ITEMS, PARTIES, SEED_ENTRIES,
  type Account, type CompanyProfile, type Item, type JEntry, type Party, type Warehouse,
} from "@/lib/demo-data";
import { fmtMoney, type CurCode } from "@/lib/format";
import {
  readLocalSnapshot, writeLocalSnapshot, writeCurrencyMigrationAtomically,
} from "@/lib/local-store";
import {
  buildAlerts, buildEntry, buildReversalEntry, validateEntry, type AppAlert, type EntryInput,
} from "@/lib/accounting";
import { buildCurrencyMigration, type CurrencyMigrationResult } from "@/lib/currency-migration";
import { verifyManagerPassword } from "@/lib/manager-auth";

export type ModalState =
  | { kind: "journal" }
  | { kind: "receipt" }
  | { kind: "payment" }
  | { kind: "sale" }
  | { kind: "purchase" }
  | { kind: "entry"; id: string }
  | { kind: "kpi"; key: string; period: string }
  | { kind: "shortcuts" };

export interface Toast { id: number; kind: "success" | "error" | "warn" | "info"; title: string; text?: string }

type MutationResult = { ok: true } | { ok: false; error: string };
type MigrationPreview =
  | { ok: true; preview: CurrencyMigrationResult; fingerprint: string }
  | { ok: false; error: string };

interface Ctx {
  entries: JEntry[];
  accounts: Account[];
  parties: Party[];
  items: Item[];
  warehouses: Warehouse[];
  company: CompanyProfile;
  addAccount: (input: Omit<Account, "leaf"> & { leaf?: boolean }) => MutationResult;
  updateAccount: (code: string, patch: Partial<Account>) => MutationResult;
  addParty: (input: Omit<Party, "id">) => MutationResult;
  updateParty: (id: string, patch: Partial<Party>) => MutationResult;
  setPartyActive: (id: string, active: boolean) => MutationResult;
  addItem: (input: Omit<Item, "sold" | "prevSold"> & Partial<Pick<Item, "sold" | "prevSold">>, openingEntry?: EntryInput) => MutationResult;
  addWarehouse: (input: { name: string; location: string }) => MutationResult;
  updateCompany: (company: CompanyProfile) => MutationResult;
  previewCurrencyMigration: (target: CurCode) => MigrationPreview;
  migrateBaseCurrency: (target: CurCode, password: string, fingerprint: string) => Promise<{ ok: boolean; error?: string }>;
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
  postDraft: (id: string) => boolean;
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
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp must be inside AppProvider");
  return c;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<JEntry[]>(SEED_ENTRIES);
  const [accounts, setAccounts] = useState<Account[]>(ACCOUNTS);
  const [parties, setParties] = useState<Party[]>(PARTIES);
  const [items, setItems] = useState<Item[]>(ITEMS);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([{ id: "WH-001", name: "المستودع الرئيسي", location: "", active: true }]);
  const [company, setCompany] = useState<CompanyProfile>({
    name: DEMO_COMPANY.name, activity: "تجارة عامة", phone: "", address: "",
    baseCurrency: "YER", fiscalYearStart: FISCAL_START,
    branch: DEMO_COMPANY.branch, user: DEMO_COMPANY.user, role: DEMO_COMPANY.role,
  });
  const [rates, setRates] = useState(DEFAULT_RATES);
  const [displayCur, setDisplayCur] = useState<CurCode>("YER");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [modals, setModals] = useState<ModalState[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [palette, setPalette] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [quickSheet, setQuickSheet] = useState(false);
  const [readAlerts, setRead] = useState<Set<string>>(new Set());
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  // Restore the last durable local snapshot before enabling writes.
  useEffect(() => {
    let active = true;
    void readLocalSnapshot()
      .then((snapshot) => {
        if (!active) return;
        if (snapshot !== null) {
          const valid =
            [1, 6].includes(snapshot.schemaVersion) &&
            Array.isArray(snapshot.entries) &&
            snapshot.rates &&
            Number.isFinite(snapshot.rates.YER) && snapshot.rates.YER > 0 &&
            Number.isFinite(snapshot.rates.SAR) && snapshot.rates.SAR > 0 &&
            Number.isFinite(snapshot.rates.USD) && snapshot.rates.USD > 0 &&
            ["YER", "SAR", "USD"].includes(snapshot.displayCur);
          if (!valid) throw new Error("نسخة البيانات المحلية غير صالحة أو من إصدار غير مدعوم. أوقفنا الكتابة لحماية بياناتك.");
          setEntries(snapshot.entries);
          setAccounts(Array.isArray(snapshot.accounts) ? snapshot.accounts : ACCOUNTS);
          setParties(Array.isArray(snapshot.parties) ? snapshot.parties : PARTIES);
          setItems(Array.isArray(snapshot.items) ? snapshot.items : ITEMS);
          setWarehouses(Array.isArray(snapshot.warehouses) ? snapshot.warehouses : [{ id: "WH-001", name: "المستودع الرئيسي", location: "", active: true }]);
          if (snapshot.company) setCompany(snapshot.company);
          setRates(snapshot.rates);
          setDisplayCur(snapshot.displayCur);
        }
        setStorageError(null);
        setStorageReady(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStorageError(error instanceof Error ? error.message : "تعذر الوصول إلى التخزين المحلي.");
        setStorageReady(true);
      });
    return () => { active = false; };
  }, []);

  // Persist changes locally. Cloud services are deliberately not involved.
  useEffect(() => {
    if (!storageReady || storageError) return;
    void writeLocalSnapshot({ schemaVersion: 6, entries, rates, displayCur, accounts, parties, items, warehouses, company })
      .catch((error: unknown) => {
        setStorageError(error instanceof Error ? error.message : "تعذر حفظ البيانات محلياً.");
      });
  }, [entries, rates, displayCur, accounts, parties, items, warehouses, company, storageReady, storageError]);

  const alerts = useMemo(() => buildAlerts(entries, items, warehouses), [entries, items, warehouses]);

  const toast = useCallback((kind: Toast["kind"], title: string, text?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, title, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 4500);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const setRate = useCallback((c: CurCode, v: number) => setRates((r) => ({ ...r, [c]: v })), []);

  const money = useCallback(
    (base: number, dec?: number) => fmtMoney(base / rates[displayCur], displayCur, dec),
    [rates, displayCur],
  );

  const submitEntry: Ctx["submitEntry"] = useCallback((inp, mode) => {
    const result = buildEntry(entries, inp, mode, company.user);
    if (!result.ok) return { ok: false, errors: result.errors };
    setEntries((es) => [...es, result.entry]);
    return { ok: true, errors: [], entry: result.entry };
  }, [entries, company.user]);

  const postDraft = useCallback((id: string) => {
    const e = entries.find((x) => x.id === id);
    if (!e) return false;
    const errs = validateEntry({ date: e.date, desc: e.desc, type: e.type, cur: e.cur, rate: e.rate, lines: e.lines, auto: e.auto }, "post");
    if (errs.length) { toast("error", "تعذّر ترحيل القيد", errs[0]); return false; }
    setEntries((es) => es.map((x) => (x.id === id ? { ...x, status: "posted" } : x)));
    toast("success", "تم ترحيل القيد", `القيد ${e.no} أصبح مرحّلاً ولا يمكن تعديله.`);
    return true;
  }, [entries, toast]);

  const reverseEntry = useCallback((id: string, reason?: string) => {
    const e = entries.find((x) => x.id === id);
    if (!e || e.status !== "posted" || e.reversedBy) return false;
    const today = new Date().toISOString().slice(0, 10);
    const built = buildReversalEntry(e, entries, today, company.user, reason ?? "عكس القيد");
    if (!built.ok) { toast("error", "تعذر عكس القيد", built.error); return false; }
    const rev = built.entry;
    setEntries((es) => [...es.map((x) => (x.id === id ? { ...x, reversedBy: rev.id } : x)), rev]);
    toast("success", "تم إنشاء القيد العكسي", `${rev.no} يعكس ${e.no}. القيد الأصلي محفوظ دون تعديل.`);
    return true;
  }, [entries, toast, company.user]);

  const addAccount: Ctx["addAccount"] = useCallback((input) => {
    const code = input.code.trim(), name = input.name.trim();
    if (!code || !name) return { ok: false, error: "رمز الحساب واسمه مطلوبان." };
    if (accounts.some((account) => account.code === code)) return { ok: false, error: "رمز الحساب مستخدم مسبقاً." };
    const parent = accounts.find((account) => account.code === input.parent);
    if (!parent || parent.leaf) return { ok: false, error: "اختر حساباً رئيسياً صالحاً." };
    if (parent.type !== input.type) return { ok: false, error: "تصنيف الحساب الفرعي يجب أن يطابق الحساب الرئيسي." };
    setAccounts((current) => [...current, { ...input, code, name, leaf: input.leaf ?? true }]);
    return { ok: true };
  }, [accounts]);

  const updateAccount: Ctx["updateAccount"] = useCallback((code, patch) => {
    if (!accounts.some((account) => account.code === code)) return { ok: false, error: "الحساب غير موجود." };
    if (entries.some((entry) => entry.lines.some((line) => line.acc === code)) && patch.type) {
      const current = accounts.find((account) => account.code === code);
      if (current && patch.type !== current.type) return { ok: false, error: "لا يمكن تغيير تصنيف حساب له حركات مسجلة." };
    }
    setAccounts((current) => current.map((account) => account.code === code ? { ...account, ...patch, code } : account));
    return { ok: true };
  }, [accounts, entries]);

  const addParty: Ctx["addParty"] = useCallback((input) => {
    const name = input.name.trim();
    if (!name) return { ok: false, error: "اسم الطرف مطلوب." };
    if (parties.some((party) => party.name.trim().toLowerCase() === name.toLowerCase() && party.kind === input.kind)) return { ok: false, error: "يوجد طرف من النوع نفسه بهذا الاسم." };
    const prefix = input.kind === "customer" ? "C" : "S";
    const max = parties.filter((party) => party.id.startsWith(prefix)).reduce((n, party) => Math.max(n, Number(party.id.slice(1)) || 0), 0);
    setParties((current) => [...current, { ...input, id: `${prefix}${String(max + 1).padStart(2, "0")}`, name, active: true }]);
    return { ok: true };
  }, [parties]);

  const updateParty: Ctx["updateParty"] = useCallback((id, patch) => {
    if (!parties.some((party) => party.id === id)) return { ok: false, error: "الطرف غير موجود." };
    if (patch.name !== undefined && !patch.name.trim()) return { ok: false, error: "اسم الطرف مطلوب." };
    setParties((current) => current.map((party) => party.id === id ? { ...party, ...patch, name: patch.name?.trim() ?? party.name } : party));
    return { ok: true };
  }, [parties]);

  const setPartyActive: Ctx["setPartyActive"] = useCallback((id, active) => {
    if (!parties.some((party) => party.id === id)) return { ok: false, error: "الطرف غير موجود." };
    setParties((current) => current.map((party) => party.id === id ? { ...party, active } : party));
    return { ok: true };
  }, [parties]);

  const addItem: Ctx["addItem"] = useCallback((input, openingEntry) => {
    const code = input.code.trim().toUpperCase(), name = input.name.trim();
    if (!code || !name) return { ok: false, error: "رمز الصنف واسمه مطلوبان." };
    if (items.some((item) => item.code === code)) return { ok: false, error: "رمز الصنف موجود مسبقاً." };
    if (![input.cost, input.price, input.reorder ?? 0].every((value) => Number.isFinite(value) && value >= 0)) return { ok: false, error: "التكلفة والسعر وحد الطلب يجب أن تكون قيماً غير سالبة." };
    let opening: JEntry | undefined;
    if (openingEntry) {
      const built = buildEntry(entries, openingEntry, "post", company.user);
      if (!built.ok) return { ok: false, error: built.errors[0] ?? "قيد الرصيد الافتتاحي غير صالح." };
      opening = built.entry;
    }
    setItems((current) => [...current, { ...input, code, name, stock: input.stock ?? 0, reorder: input.reorder ?? 0, sold: input.sold ?? 0, prevSold: input.prevSold ?? 0, active: true }]);
    if (opening) setEntries((current) => [...current, opening!]);
    return { ok: true };
  }, [items, entries, company.user]);

  const addWarehouse: Ctx["addWarehouse"] = useCallback((input) => {
    const name = input.name.trim();
    if (!name) return { ok: false, error: "اسم المستودع مطلوب." };
    if (warehouses.some((warehouse) => warehouse.name.trim().toLowerCase() === name.toLowerCase())) return { ok: false, error: "اسم المستودع مستخدم مسبقاً." };
    setWarehouses((current) => [...current, { id: `WH-${String(current.length + 1).padStart(3, "0")}`, name, location: input.location.trim(), active: true }]);
    return { ok: true };
  }, [warehouses]);

  const updateCompany: Ctx["updateCompany"] = useCallback((next) => {
    if (!next.name.trim() || !next.activity.trim()) return { ok: false, error: "اسم الشركة والنشاط التجاري مطلوبان." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next.fiscalYearStart) || !Number.isFinite(Date.parse(next.fiscalYearStart + "T00:00:00Z"))) return { ok: false, error: "تاريخ بداية السنة المالية غير صالح." };
    if (next.baseCurrency !== company.baseCurrency) return { ok: false, error: "لا يمكن تغيير العملة الأساسية إلا من إجراء الترحيل المعتمد." };
    setCompany({ ...next, name: next.name.trim(), activity: next.activity.trim() });
    return { ok: true };
  }, [company.baseCurrency]);

  const migrationFingerprint = (value: unknown) => {
    const raw = JSON.stringify(value);
    let hash = 2166136261;
    for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(16);
  };

  const previewCurrencyMigration: Ctx["previewCurrencyMigration"] = useCallback((target) => {
    try {
      const preview = buildCurrencyMigration({
        company, ledgerBaseCurrency: company.baseCurrency, rates, entries, items, parties,
        target, approvedBy: company.user, auditId: "preview", at: new Date().toISOString(),
      });
      return { ok: true, preview, fingerprint: migrationFingerprint({ company, rates, entries, items, parties, target }) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذرت معاينة ترحيل العملة." };
    }
  }, [company, rates, entries, items, parties]);

  const migrateBaseCurrency: Ctx["migrateBaseCurrency"] = useCallback(async (target, password, fingerprint) => {
    try {
      if (!await verifyManagerPassword(password)) return { ok: false, error: "كلمة مرور المدير غير صحيحة." };
      if (fingerprint !== migrationFingerprint({ company, rates, entries, items, parties, target })) return { ok: false, error: "تغيرت البيانات بعد المعاينة؛ أنشئ معاينة جديدة قبل الاعتماد." };
      const currentSnapshot = await readLocalSnapshot();
      if (!currentSnapshot?.updatedAt) return { ok: false, error: "لا توجد نسخة محلية حالية يمكن اعتماد ترحيل العملة عليها." };
      const migrated = buildCurrencyMigration({
        company, ledgerBaseCurrency: company.baseCurrency, rates, entries, items, parties,
        target, approvedBy: company.user, auditId: `CUR-${Date.now()}`, at: new Date().toISOString(),
      });
      const nextSnapshot = {
        schemaVersion: 6, entries: migrated.entries, rates: migrated.rates, displayCur,
        accounts, parties: migrated.parties, items: migrated.items, warehouses, company: migrated.company,
      };
      await writeCurrencyMigrationAtomically({
        expectedSnapshotUpdatedAt: currentSnapshot.updatedAt,
        audit: migrated.audit,
        snapshot: nextSnapshot,
      });
      setEntries(migrated.entries); setRates(migrated.rates); setParties(migrated.parties);
      setItems(migrated.items); setCompany(migrated.company);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذر ترحيل العملة الأساسية." };
    }
  }, [company, rates, entries, items, parties, accounts, warehouses, displayCur]);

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

  const value: Ctx = {
    entries, accounts, parties, items, warehouses, company,
    addAccount, updateAccount, addParty, updateParty, setPartyActive, addItem, addWarehouse,
    updateCompany, previewCurrencyMigration, migrateBaseCurrency,
    rates, setRate, displayCur, setDisplayCur, money, alerts, readAlerts, markAlertsRead,
    submitEntry, postDraft, reverseEntry, toast, toasts, dismissToast,
    modals, openModal, closeModal, closeAllModals,
    sidebarCollapsed: collapsed, toggleSidebar: () => setCollapsed((v) => !v),
    mobileNav, setMobileNav, palette, setPalette, assistant, setAssistant, quickSheet, setQuickSheet,
    storageReady, storageError,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
