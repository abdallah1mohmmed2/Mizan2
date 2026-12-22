"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { ACCOUNTS, COMPANY, DEFAULT_RATES, DEFAULT_WAREHOUSES, type Account, type CompanyProfile, type JEntry, type Party, type Item, type Warehouse } from "@/lib/demo-data";
import { fmtMoney, localISODate, type CurCode } from "@/lib/format";
import { readLocalSnapshot, writeLocalSnapshot, writeCurrencyMigrationAtomically } from "@/lib/local-store";
import { buildCurrencyMigration, type CurrencyMigrationResult } from "@/lib/currency-migration";
import { verifyManagerPassword } from "@/lib/manager-auth";
import {
  buildAlerts, buildEntry, buildReversalEntry, nextId, nextNo, TYPE_PREFIX, validateEntry, registerAccounts, registerParties, type AppAlert, type EntryInput,
} from "@/lib/accounting";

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

interface Ctx {
  entries: JEntry[];
  accounts: Account[];
  parties: Party[];
  items: Item[];
  warehouses: Warehouse[];
  addItem: (item: Omit<Item, "sold" | "prevSold">, openingEntry?: EntryInput) => { ok: boolean; error?: string };
  updateItem: (code: string, item: Omit<Item, "sold" | "prevSold">) => { ok: boolean; error?: string };
  addWarehouse: (warehouse: Omit<Warehouse, "id" | "active">) => { ok: boolean; error?: string };
  addParty: (party: Omit<Party, "id">) => { ok: boolean; error?: string };
  updateParty: (id: string, patch: Pick<Party, "name" | "city" | "phone" | "limit" | "cur">) => { ok: boolean; error?: string };
  setPartyActive: (id: string, active: boolean) => { ok: boolean; error?: string };
  company: CompanyProfile;
  updateCompany: (company: CompanyProfile) => { ok: boolean; error?: string };
  addAccount: (account: Account) => { ok: boolean; error?: string };
  updateAccount: (code: string, patch: Pick<Account, "name" | "type">) => { ok: boolean; error?: string };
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
  previewCurrencyMigration: (target: CurCode) => { ok: true; preview: CurrencyMigrationResult; fingerprint: string } | { ok: false; error: string };
  migrateBaseCurrency: (target: CurCode, password: string, expectedFingerprint: string) => Promise<{ ok: boolean; error?: string }>;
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
  const [company, setCompany] = useState<CompanyProfile>({ ...COMPANY, activity: "تجارة عامة", phone: "", address: "", baseCurrency: "YER", fiscalYearStart: "2026-01-01" });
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
  const reversalLocks = useRef<Set<string>>(new Set());
  const migrationLock = useRef(false);
  const skipNextAutoSave = useRef(false);
  const snapshotRevisionRef = useRef<string | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveFailedRef = useRef(false);

  // Restore the last durable local snapshot before enabling writes.
  useEffect(() => {
    let active = true;
    void readLocalSnapshot()
      .then((snapshot) => {
        if (!active) return;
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
            (snapshot.schemaVersion === 1 || snapshot.schemaVersion === 2 || snapshot.schemaVersion === 3 || snapshot.schemaVersion === 4 || snapshot.schemaVersion === 5 || snapshot.schemaVersion === 6) &&
            entriesValid &&
            snapshot.rates &&
            Number.isFinite(snapshot.rates.YER) && snapshot.rates.YER > 0 &&
            Number.isFinite(snapshot.rates.SAR) && snapshot.rates.SAR > 0 &&
            Number.isFinite(snapshot.rates.USD) && snapshot.rates.USD > 0 &&
            ["YER", "SAR", "USD"].includes(snapshot.displayCur);
          if (!valid) throw new Error("نسخة البيانات المحلية غير صالحة أو من إصدار غير مدعوم. أوقفنا الكتابة لحماية بياناتك.");
          const restoredAccounts = snapshot.accounts ? [...snapshot.accounts, ...ACCOUNTS.filter((account) => (account.code === "4202" || account.code === "5210") && !snapshot.accounts?.some((saved) => saved.code === account.code))] : ACCOUNTS;
          if (!Array.isArray(restoredAccounts) || restoredAccounts.some((a) => !a || typeof a.code !== "string" || !a.code.trim() || typeof a.name !== "string" || !a.name.trim() || !["asset", "liability", "equity", "revenue", "expense"].includes(a.type) || typeof a.leaf !== "boolean") || new Set(restoredAccounts.map((a) => a.code)).size !== restoredAccounts.length || restoredAccounts.some((a) => a.parent && !restoredAccounts.some((p) => p.code === a.parent && !p.leaf))) throw new Error("دليل الحسابات المحلي غير صالح. أوقفنا الكتابة لحماية البيانات.");
          // Older snapshots may not contain these registers. Never inject demo customers or products into a real company restore.
          const restoredParties = snapshot.parties ?? [];
          if (!Array.isArray(restoredParties) || restoredParties.some((p) => !p || typeof p.id !== "string" || !p.id.trim() || typeof p.name !== "string" || !p.name.trim() || !["customer", "supplier"].includes(p.kind) || typeof p.city !== "string" || typeof p.phone !== "string" || (p.active !== undefined && typeof p.active !== "boolean") || (p.limit !== undefined && (!Number.isFinite(p.limit) || p.limit < 0))) || new Set(restoredParties.map((p) => p.id)).size !== restoredParties.length) throw new Error("قائمة العملاء والموردين المحلية غير صالحة. أوقفنا الكتابة لحماية البيانات.");
          registerParties(restoredParties);
          setParties(restoredParties);
          const restoredCompany = snapshot.company ?? { ...COMPANY, activity: "تجارة عامة", phone: "", address: "", baseCurrency: "YER" as const, fiscalYearStart: "2026-01-01" };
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
          commitEntries(snapshot.entries.map((entry) => entry.document && (entry.document.kind === "sale" || entry.document.kind === "purchase") && !entry.document.warehouseId ? { ...entry, document: { ...entry.document, warehouseId: restoredWarehouses[0].id } } : entry));
          setRates(snapshot.rates);
          setDisplayCur(snapshot.displayCur);
        } else {
          // A genuinely new local company starts with an empty party register.
          registerParties([]);
          setParties([]);
          setItems([]);
          setWarehouses(DEFAULT_WAREHOUSES);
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
  }, [commitEntries]);

  // Persist changes locally. Cloud services are deliberately not involved.
  useEffect(() => {
    if (!storageReady || storageError || migrationLock.current) return;
    if (skipNextAutoSave.current) { skipNextAutoSave.current = false; return; }
    const snapshot = { schemaVersion: 6 as const, entries, rates, displayCur, accounts, parties, items, warehouses, company };
    saveQueueRef.current = saveQueueRef.current.then(async () => {
      const updatedAt = await writeLocalSnapshot(snapshot, snapshotRevisionRef.current);
      snapshotRevisionRef.current = updatedAt;
      saveFailedRef.current = false;
    }).catch((error: unknown) => {
      saveFailedRef.current = true;
      setStorageError(error instanceof Error ? error.message : "تعذر حفظ البيانات محلياً أو تعارضت نسخة جهاز آخر.");
    });
  }, [entries, rates, displayCur, accounts, parties, items, warehouses, company, storageReady, storageError]);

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
    setCompany({ ...next, name: next.name.trim(), activity: next.activity.trim(), branch: next.branch.trim(), phone: next.phone.trim(), address: next.address.trim(), user: next.user.trim(), role: next.role.trim() });
    return { ok: true };
  }, [company.baseCurrency]);

  const addAccount: Ctx["addAccount"] = useCallback((account) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!/^\d{1,12}$/.test(account.code)) return { ok: false, error: "رمز الحساب يجب أن يتكون من أرقام فقط (حتى 12 رقماً)." };
    if (!account.name.trim()) return { ok: false, error: "اسم الحساب مطلوب." };
    if (accounts.some((a) => a.code === account.code)) return { ok: false, error: "رمز الحساب مستخدم بالفعل." };
    const parent = accounts.find((a) => a.code === account.parent);
    if (!parent || parent.leaf) return { ok: false, error: "اختر حساباً رئيسياً صالحاً." };
    if (parent.type !== account.type) return { ok: false, error: "يجب أن تتطابق طبيعة الحساب الفرعي مع حسابه الرئيسي." };
    const next = [...accounts.map((a) => a.code === parent.code ? { ...a, leaf: false } : a), { ...account, name: account.name.trim(), leaf: true }];
    setAccounts(next); registerAccounts(next);
    return { ok: true };
  }, [accounts]);

  const addItem: Ctx["addItem"] = useCallback((item, openingEntry) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const code = item.code.trim().toUpperCase();
    const barcode = item.barcode.trim();
    if (!code || !item.name.trim() || !item.unit.trim()) return { ok: false, error: "رمز الصنف والاسم ووحدة القياس مطلوبة." };
    if (items.some((current) => current.code === code)) return { ok: false, error: "رمز الصنف مستخدم مسبقاً." };
    if (barcode && items.some((current) => current.barcode === barcode)) return { ok: false, error: "الباركود مستخدم لصنف آخر." };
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

    setItems((current) => [...current, { ...item, code, barcode, name: item.name.trim(), unit: item.unit.trim(), sold: 0, prevSold: 0, active: true }]);
    if (openingJournal) commitEntries([...entriesRef.current, openingJournal]);
    return { ok: true };
  }, [items, company.user, commitEntries]);

  const updateItem: Ctx["updateItem"] = useCallback((code, item) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    if (!items.some((current) => current.code === code)) return { ok: false, error: "الصنف غير موجود." };
    if (!item.name.trim() || !item.unit.trim()) return { ok: false, error: "اسم الصنف ووحدة القياس مطلوبان." };
    if (item.code.trim().toUpperCase() !== code) return { ok: false, error: "لا يمكن تغيير رمز الصنف بعد استخدامه في الحركات." };
    if (item.barcode && items.some((current) => current.code !== code && current.barcode === item.barcode.trim())) return { ok: false, error: "الباركود مستخدم لصنف آخر." };
    if (![item.cost, item.price, item.stock, item.reorder].every((value) => Number.isFinite(value) && value >= 0)) return { ok: false, error: "قيم الصنف غير صالحة." };
    setItems((current) => current.map((existing) => existing.code === code ? { ...existing, ...item, code, barcode: item.barcode.trim(), name: item.name.trim(), unit: item.unit.trim() } : existing));
    return { ok: true };
  }, [items]);

  const addWarehouse: Ctx["addWarehouse"] = useCallback((warehouse) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const name = warehouse.name.trim();
    if (!name) return { ok: false, error: "اسم المستودع مطلوب." };
    if (warehouses.some((current) => current.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return { ok: false, error: "يوجد مستودع بهذا الاسم." };
    setWarehouses((current) => [...current, { ...warehouse, id: "WH-" + Date.now().toString(36).toUpperCase(), name, location: warehouse.location.trim(), active: true }]);
    return { ok: true };
  }, [warehouses]);

  const addParty: Ctx["addParty"] = useCallback((party) => {
    if (migrationLock.current) return { ok: false, error: "عمليات الكتابة موقوفة أثناء ترحيل العملة." };
    const name = party.name.trim();
    if (!name) return { ok: false, error: "اسم العميل أو المورد مطلوب." };
    if (!party.city.trim()) return { ok: false, error: "المدينة مطلوبة." };
    if (party.limit !== undefined && (!Number.isFinite(party.limit) || party.limit < 0)) return { ok: false, error: "حد الائتمان يجب أن يكون صفراً أو مبلغاً موجباً." };
    const id = `P${Date.now().toString(36).toUpperCase()}`;
    const next = [...parties, { ...party, id, name, city: party.city.trim(), phone: party.phone.trim(), active: true }];
    setParties(next); registerParties(next);
    return { ok: true };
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
    if (entries.some((e) => e.lines.some((line) => line.acc === code)) && patch.type !== current.type) return { ok: false, error: "لا يمكن تغيير طبيعة حساب مرتبط بحركات محاسبية." };
    if (!patch.name.trim()) return { ok: false, error: "اسم الحساب مطلوب." };
    const next = accounts.map((a) => a.code === code ? { ...a, name: patch.name.trim(), type: patch.type } : a);
    setAccounts(next); registerAccounts(next);
    return { ok: true };
  }, [accounts, entries]);

  const submitEntry: Ctx["submitEntry"] = useCallback((inp, mode) => {
    if (migrationLock.current) return { ok: false, errors: ["عمليات الكتابة موقوفة أثناء ترحيل العملة."] };
    // Reserve IDs and numbers synchronously; consecutive calls must see the previous append.
    const current = entriesRef.current;
    const built = buildEntry(current, inp, mode, company.user || COMPANY.user);
    if (!built.ok) return { ok: false, errors: built.errors };
    commitEntries([...current, built.entry]);
    return { ok: true, errors: [], entry: built.entry };
  }, [company.user, commitEntries]);

  const postDraft = useCallback((id: string) => {
    if (migrationLock.current) return false;
    const current = entriesRef.current;
    const e = current.find((x) => x.id === id);
    if (!e) return false;
    const errs = validateEntry({ date: e.date, desc: e.desc, type: e.type, cur: e.cur, rate: e.rate, lines: e.lines, auto: e.auto }, "post");
    if (errs.length) { toast("error", "تعذّر ترحيل القيد", errs[0]); return false; }
    commitEntries(current.map((x) => (x.id === id ? { ...x, status: "posted" } : x)));
    toast("success", "تم ترحيل القيد", `القيد ${e.no} أصبح مرحّلاً ولا يمكن تعديله.`);
    return true;
  }, [entries, toast, commitEntries]);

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
    toast("success", "تم إنشاء القيد العكسي", `${reversal.no} يعكس ${original.no}. القيد الأصلي محفوظ دون تعديل.`);
    return true;
  }, [toast, company.user, commitEntries]);

  const getLedgerBaseCurrency = useCallback((): CurCode => {
    const historicalBasis = entriesRef.current.find((entry) => entry.baseRateCurrency)?.baseRateCurrency;
    if (historicalBasis) return historicalBasis;
    if (entriesRef.current.length === 0) {
      if (Math.abs(rates[company.baseCurrency] - 1) <= 1e-9) return company.baseCurrency;
      throw new Error("أساس الدفاتر غير قابل للتحقق من نسخة بلا قيود؛ أوقفنا الترحيل لحماية الأرصدة.");
    }
    return "YER";
  }, [company.baseCurrency, rates]);

  const previewCurrencyMigration: Ctx["previewCurrencyMigration"] = useCallback((target) => {
    try {
      const preview = buildCurrencyMigration({
        company, ledgerBaseCurrency: getLedgerBaseCurrency(), rates,
        entries: entriesRef.current, items, parties, target,
        approvedBy: company.user || "مدير الجهاز", auditId: "PREVIEW",
        at: new Date().toISOString(),
      });
      const fingerprint = JSON.stringify({ company, rates, entries: entriesRef.current, items, parties, accounts, warehouses });
      return { ok: true, preview, fingerprint };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذرت معاينة ترحيل العملة." };
    }
  }, [company, getLedgerBaseCurrency, rates, items, parties, accounts, warehouses]);

  const migrateBaseCurrency: Ctx["migrateBaseCurrency"] = useCallback(async (target, password, expectedFingerprint) => {
    if (migrationLock.current) return { ok: false, error: "توجد عملية كتابة أو ترحيل جارية بالفعل." };
    migrationLock.current = true;
    try {
      await saveQueueRef.current;
      if (saveFailedRef.current) throw new Error("فشل حفظ تعديل سابق أو تعارض مع نافذة أخرى؛ أعد تحميل البيانات قبل الترحيل.");
      const currentFingerprint = JSON.stringify({ company, rates, entries: entriesRef.current, items, parties, accounts, warehouses });
      if (currentFingerprint !== expectedFingerprint) throw new Error("تغيرت البيانات بعد المعاينة. أنشئ معاينة جديدة قبل الاعتماد.");
      if (!storageReady || storageError) throw new Error("التخزين المحلي غير جاهز أو يحتوي على خطأ.");
      if (!(await verifyManagerPassword(password))) throw new Error("كلمة مرور المدير غير صحيحة.");
      const snapshot = await readLocalSnapshot();
      if (!snapshot) throw new Error("لا توجد نسخة محلية محفوظة يمكن ترحيلها بأمان.");
      const currentEntries = entriesRef.current;
      if (!snapshot.updatedAt || snapshot.updatedAt !== snapshotRevisionRef.current ||
          snapshot.company?.baseCurrency !== company.baseCurrency) {
        throw new Error("تغير إصدار البيانات المحلية منذ المعاينة. أعد تحميل البيانات ثم أعد المعاينة.");
      }
      const ledgerBaseCurrency = getLedgerBaseCurrency();
      const result = buildCurrencyMigration({
        company, ledgerBaseCurrency, rates, entries: currentEntries, items, parties,
        target, approvedBy: company.user.trim() || "مدير الجهاز",
        auditId: crypto.randomUUID(), at: new Date().toISOString(),
      });
      const migratedRevision = await writeCurrencyMigrationAtomically({
        expectedSnapshotUpdatedAt: snapshot.updatedAt,
        audit: result.audit,
        snapshot: {
          schemaVersion: 6, company: result.company, accounts,
          parties: result.parties, items: result.items, warehouses,
          entries: result.entries, rates: result.rates, displayCur,
        },
      });
      snapshotRevisionRef.current = migratedRevision;
      skipNextAutoSave.current = true;
      setCompany(result.company);
      setRates(result.rates);
      setItems(result.items);
      setParties(result.parties);
      registerParties(result.parties);
      commitEntries(result.entries);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "فشل ترحيل العملة؛ بقيت البيانات السابقة دون تغيير." };
    } finally {
      migrationLock.current = false;
    }
  }, [storageReady, storageError, company, rates, items, parties, accounts, warehouses, displayCur, getLedgerBaseCurrency, commitEntries]);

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
    entries, accounts, parties, items, warehouses, addItem, updateItem, addWarehouse, addParty, updateParty, setPartyActive, addAccount, updateAccount, company, updateCompany, rates, setRate, displayCur, setDisplayCur, money, alerts, readAlerts, markAlertsRead,
    submitEntry, postDraft, reverseEntry, toast, toasts, dismissToast,
    modals, openModal, closeModal, closeAllModals,
    sidebarCollapsed: collapsed, toggleSidebar: () => setCollapsed((v) => !v),
    mobileNav, setMobileNav, palette, setPalette, assistant, setAssistant, quickSheet, setQuickSheet,
    storageReady, storageError, previewCurrencyMigration, migrateBaseCurrency,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
