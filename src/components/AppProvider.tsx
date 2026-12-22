"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from "react";
import { COMPANY, DEFAULT_RATES, SEED_ENTRIES, type JEntry } from "@/lib/demo-data";
import { fmtMoney, type CurCode } from "@/lib/format";
import { readLocalSnapshot, writeLocalSnapshot } from "@/lib/local-store";
import {
  buildAlerts, nextId, nextNo, TYPE_PREFIX, validateEntry, type AppAlert, type EntryInput,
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
            snapshot.schemaVersion === 1 &&
            Array.isArray(snapshot.entries) &&
            snapshot.rates &&
            Number.isFinite(snapshot.rates.YER) && snapshot.rates.YER > 0 &&
            Number.isFinite(snapshot.rates.SAR) && snapshot.rates.SAR > 0 &&
            Number.isFinite(snapshot.rates.USD) && snapshot.rates.USD > 0 &&
            ["YER", "SAR", "USD"].includes(snapshot.displayCur);
          if (!valid) throw new Error("نسخة البيانات المحلية غير صالحة أو من إصدار غير مدعوم. أوقفنا الكتابة لحماية بياناتك.");
          setEntries(snapshot.entries);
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
    void writeLocalSnapshot({ schemaVersion: 1, entries, rates, displayCur })
      .catch((error: unknown) => {
        setStorageError(error instanceof Error ? error.message : "تعذر حفظ البيانات محلياً.");
      });
  }, [entries, rates, displayCur, storageReady, storageError]);

  const alerts = useMemo(() => buildAlerts(entries), [entries]);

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
    const errors = validateEntry(inp, mode);
    if (errors.length) return { ok: false, errors };
    const lines = inp.lines.filter((l) => l.acc);
    const prefix = TYPE_PREFIX[inp.type];
    const entry: JEntry = {
      id: nextId(entries), no: nextNo(entries, prefix), date: inp.date, desc: inp.desc.trim(),
      type: inp.type, cur: inp.cur, rate: inp.rate, lines, status: mode === "post" ? "posted" : "draft",
      auto: inp.auto, user: COMPANY.user, reverses: inp.reverses,
    };
    setEntries((es) => [...es, entry]);
    return { ok: true, errors: [], entry };
  }, [entries]);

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
    const rev: JEntry = {
      id: nextId(entries), no: nextNo(entries, "JV"), date: today,
      desc: `قيد عكسي للقيد ${e.no}${reason ? ` – السبب: ${reason}` : ""}`, type: "reversal", cur: e.cur, rate: e.rate,
      lines: e.lines.map((l) => ({ ...l, dr: l.cr, cr: l.dr })), status: "posted", auto: true,
      user: COMPANY.user, reverses: e.id,
    };
    setEntries((es) => [...es.map((x) => (x.id === id ? { ...x, reversedBy: rev.id } : x)), rev]);
    toast("success", "تم إنشاء القيد العكسي", `${rev.no} يعكس ${e.no}. القيد الأصلي محفوظ دون تعديل.`);
    return true;
  }, [entries, toast]);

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
    entries, rates, setRate, displayCur, setDisplayCur, money, alerts, readAlerts, markAlertsRead,
    submitEntry, postDraft, reverseEntry, toast, toasts, dismissToast,
    modals, openModal, closeModal, closeAllModals,
    sidebarCollapsed: collapsed, toggleSidebar: () => setCollapsed((v) => !v),
    mobileNav, setMobileNav, palette, setPalette, assistant, setAssistant, quickSheet, setQuickSheet,
    storageReady, storageError,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
