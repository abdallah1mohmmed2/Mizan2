"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownCircle, ArrowUpCircle, FileText, Minus, PauseCircle, PlayCircle, Plus, Printer, Receipt, RotateCcw, ScanBarcode, Search,
  Share2, ShoppingCart, Store, Trash2, UserPlus,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls, printModal } from "@/components/ui/ui";
import { partyBalances } from "@/lib/accounting";
import { buildShiftCloseSummary } from "@/lib/batch3-erp";
import { itemWarehouseBalance } from "@/lib/inventory";
import { CURRENCIES, fmtDate, localISODate, round2 } from "@/lib/format";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import {
  findItemByBarcodeOrUnit, getEffectiveAltUnits,
  loadAllItemMeta, loadLastPosReceipt, loadParkedCarts, saveLastPosReceipt, saveParkedCarts,
  type AltUnit, type ItemExtendedMeta, type ParkedCart, type SavedPosReceipt,
} from "@/lib/items-pos-store";
import { encodeTlvQrBase64 } from "@/lib/tax-utils";
import { BarcodeScannerModal, QrCodeImg } from "@/components/inventory/BarcodeTools";
import { VoiceInputButton } from "@/components/modals/quick/QuickWidgets";
import { parseVoiceItemCommand } from "@/lib/voice-parse";
import { ShiftReportModal } from "./ShiftReportModal";
import type { PosShift } from "@/lib/demo-data";

interface CartRow {
  itemCode: string;
  name: string;
  unit: string;
  unitFactor: number;
  unitPrice: number;
  quantity: number;
  lineDiscount: number;
  available: number; // بالوحدة الأساسية
}

const makeParkId = () =>
  `PK-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 6) : Math.random().toString(36).slice(2, 8)}`;

export function PosManager() {
  const {
    activeCompanyId, items, warehouses, accounts, parties, entries, posShifts, company, money,
    openPosShift, checkoutPos, recordShiftCashMovement, closePosShift, openModal, toast,
  } = useApp();

  const searchRef = useRef<HTMLInputElement>(null);
  const printPrefs = useMemo(() => loadPrintSettings(), []);
  const [itemMeta, setItemMeta] = useState<Record<string, ItemExtendedMeta>>(() => loadAllItemMeta(activeCompanyId));
  const [parked, setParked] = useState<ParkedCart[]>(() => loadParkedCarts(activeCompanyId));
  const [lastReceipt, setLastReceipt] = useState<SavedPosReceipt | null>(() => loadLastPosReceipt(activeCompanyId));

  useEffect(() => {
    const t = window.setTimeout(() => {
      setItemMeta(loadAllItemMeta(activeCompanyId));
      setParked(loadParkedCarts(activeCompanyId));
      setLastReceipt(loadLastPosReceipt(activeCompanyId));
    }, 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const activeWarehouses = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const baseCashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === company.baseCurrency),
    [accounts, company.baseCurrency],
  );
  const bankAccounts = useMemo(() => baseCashAccounts.filter((a) => a.role === "bank"), [baseCashAccounts]);
  const activeCustomers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);
  const openShifts = useMemo(() => posShifts.filter((s) => s.status === "open"), [posShifts]);
  const [selectedShiftId, setSelectedShiftId] = useState<string>("");
  const activeShift = openShifts.find((s) => s.id === selectedShiftId) ?? openShifts[0] ?? null;
  const custBalances = useMemo(() => partyBalances(entries, "customer"), [entries]);
  const leafAccounts = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);

  // فتح وردية
  const [shiftWh, setShiftWh] = useState(() => activeWarehouses[0]?.id ?? "");
  const [shiftCashAcc, setShiftCashAcc] = useState(() => baseCashAccounts[0]?.code ?? "1101");
  const [openingCash, setOpeningCash] = useState("0");

  // السلة والبحث
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [cart, setCart] = useState<CartRow[]>([]);
  const [discount, setDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState(() => String(company.defaultTaxRate ?? 0));
  const [paymentMode, setPaymentMode] = useState<"cash" | "credit" | "split">("cash");
  const [partyId, setPartyId] = useState("");
  const [paidInput, setPaidInput] = useState("");
  const [splitCash, setSplitCash] = useState("0");
  const [splitBank, setSplitBank] = useState("0");
  const [splitCredit, setSplitCredit] = useState("0");
  const [splitBankAcc, setSplitBankAcc] = useState(() => bankAccounts[0]?.code ?? baseCashAccounts[0]?.code ?? "");
  const [saleDate, setSaleDate] = useState(localISODate);
  const [errors, setErrors] = useState<string[]>([]);

  // النوافذ الفرعية
  const [closingShift, setClosingShift] = useState(false);
  const [countedCash, setCountedCash] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [overrideLimit, setOverrideLimit] = useState(false);
  const [movementKind, setMovementKind] = useState<"in" | "out" | null>(null);
  const [movementAmt, setMovementAmt] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [movementCounterAcc, setMovementCounterAcc] = useState("");
  const [reportShift, setReportShift] = useState<PosShift | null>(null);
  const [shiftSearch, setShiftSearch] = useState("");
  const [shiftStatusFilter, setShiftStatusFilter] = useState<"all" | "open" | "closed">("all");
  const [shiftWhFilter, setShiftWhFilter] = useState("all");
  const [showNewShiftModal, setShowNewShiftModal] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [showParked, setShowParked] = useState(false);
  const [receipt, setReceipt] = useState<SavedPosReceipt | null>(null);

  const baseSym = CURRENCIES[company.baseCurrency].symbol;

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => itemMeta[i.code]?.category).filter(Boolean))) as string[],
    [items, itemMeta],
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (it.active === false) return false;
      if (catFilter && (itemMeta[it.code]?.category ?? "") !== catFilter) return false;
      if (!q) return true;
      const unitBarcodes = getEffectiveAltUnits(it, itemMeta[it.code]).map((u) => u.barcode ?? "").join(" ").toLowerCase();
      return it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q) || it.barcode.toLowerCase().includes(q) || unitBarcodes.includes(q);
    });
  }, [items, query, catFilter, itemMeta]);

  const addToCart = useCallback((itemCode: string, forcedAlt?: AltUnit, qty = 1) => {
    if (!activeShift) return;
    const item = items.find((i) => i.code === itemCode);
    if (!item) return;
    const addQty = Math.max(0.01, round2(qty));
    const altUnits = getEffectiveAltUnits(item, itemMeta[item.code]);
    const pickedAlt = forcedAlt ?? altUnits.find((u) => u.isDefaultSale);
    const targetUnit = pickedAlt ? pickedAlt.name : item.unit;
    const targetFactor = pickedAlt ? pickedAlt.factor : 1;
    const targetPrice = pickedAlt ? pickedAlt.price : item.price;

    const avail = itemWarehouseBalance(entries, items, warehouses, item.code, activeShift.warehouseId);
    if (avail < addQty * targetFactor) {
      toast("warn", "رصيد غير كافٍ", `لا يوجد رصيد متاح لـ ${addQty} ${targetUnit} من «${item.name}» (المتاح: ${avail} ${item.unit}).`);
      return;
    }
    setCart((prev) => {
      const usedOther = prev
        .filter((r) => !(r.itemCode === item.code && r.unit === targetUnit && r.unitFactor === targetFactor))
        .filter((r) => r.itemCode === item.code)
        .reduce((s, r) => s + r.quantity * r.unitFactor, 0);
      const existing = prev.find((r) => r.itemCode === item.code && r.unit === targetUnit && r.unitFactor === targetFactor);
      if (existing) {
        const nextBase = round2(usedOther + (existing.quantity + addQty) * targetFactor);
        if (nextBase > avail + 0.0001) { toast("warn", "تجاوز الرصيد المتاح", `المتاح: ${avail} ${item.unit}`); return prev; }
        return prev.map((r) => r.itemCode === item.code && r.unit === targetUnit && r.unitFactor === targetFactor ? { ...r, quantity: round2(r.quantity + addQty), available: avail } : r);
      }
      if (usedOther + addQty * targetFactor > avail + 0.0001) { toast("warn", "تجاوز الرصيد المتاح", `المتاح: ${avail} ${item.unit}`); return prev; }
      return [...prev, { itemCode: item.code, name: item.name, unit: targetUnit, unitFactor: targetFactor, unitPrice: targetPrice, quantity: addQty, lineDiscount: 0, available: avail }];
    });
  }, [activeShift, entries, itemMeta, items, toast, warehouses]);

  const handleVoiceCommand = useCallback((transcript: string) => {
    const raw = transcript.trim();
    if (!raw) return;
    const parsed = parseVoiceItemCommand(raw, items);
    if (parsed.item) {
      if (!activeShift) return;
      const altUnits = getEffectiveAltUnits(parsed.item, itemMeta[parsed.item.code]);
      const pickedAlt = altUnits.find((u) => u.isDefaultSale);
      const factor = pickedAlt ? pickedAlt.factor : 1;
      const avail = itemWarehouseBalance(entries, items, warehouses, parsed.item.code, activeShift.warehouseId);
      const usedInCart = cart
        .filter((r) => r.itemCode === parsed.item!.code)
        .reduce((s, r) => s + r.quantity * r.unitFactor, 0);
      addToCart(parsed.item.code, undefined, parsed.quantity);
      if (usedInCart + parsed.quantity * factor <= avail + 0.0001) {
        setQuery("");
        toast("success", `أُضيف ${parsed.item.name} بالصوت`, `الكمية: ${parsed.quantity}`);
      }
      return;
    }
    setQuery(parsed.queryText || raw);
    toast("info", "تم تحويل الصوت إلى بحث", `المسموع: «${raw}»`);
  }, [activeShift, addToCart, cart, entries, itemMeta, items, toast, warehouses]);

  const handleBarcodeSubmit = useCallback((raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const hit = findItemByBarcodeOrUnit(items, itemMeta, code);
    if (hit) {
      addToCart(hit.item.code, hit.altUnit);
      setQuery("");
      if (hit.altUnit) toast("info", "تمت إضافة الوحدة", `${hit.item.name} — ${hit.altUnit.name}`);
      return;
    }
    // باركود غير مسجل → فتح فورم إضافة صنف سريع مباشرة
    toast("info", "باركود غير مسجل", "يمكنك إضافة الصنف الآن دون مغادرة الكاشير.");
    openModal({
      kind: "quick-item",
      initialBarcode: code,
      onCreated: (createdCode) => {
        setQuery("");
        toast("success", "أُضيف الصنف الجديد", `الرمز ${createdCode} — أدخل له رصيداً من المشتريات أو المخزون لبيعه.`);
      },
    });
  }, [addToCart, itemMeta, items, openModal, toast]);

  const updateRow = (idx: number, patch: Partial<CartRow>) => {
    setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const subtotal = round2(cart.reduce((s, r) => s + r.quantity * r.unitPrice, 0));
  const lineDiscTotal = round2(cart.reduce((s, r) => s + (r.lineDiscount || 0), 0));
  const discVal = Math.max(0, round2(Number(discount) || 0));
  const taxable = Math.max(0, round2(subtotal - lineDiscTotal - discVal));
  const taxPct = Math.max(0, Math.min(100, Number(taxRate) || 0));
  const taxAmount = taxPct > 0 ? round2((taxable * taxPct) / 100) : 0;
  const total = round2(taxable + taxAmount);

  const paidNum = paidInput === "" ? total : Math.max(0, Number(paidInput) || 0);
  const changeDue = paymentMode === "cash" ? round2(paidNum - total) : 0;

  const holdCart = useCallback(() => {
    if (!cart.length) { toast("warn", "السلة فارغة"); return; }
    const customer = activeCustomers.find((c) => c.id === partyId)?.name;
    const entry: ParkedCart = {
      id: makeParkId(),
      label: customer ? `فاتورة ${customer}` : `سلة معلّقة (${cart.length} أصناف)`,
      savedAt: new Date().toLocaleTimeString("ar-YE", { hour: "2-digit", minute: "2-digit" }),
      partyId,
      discount,
      taxRate,
      items: cart.map((c) => ({ ...c })),
    };
    const next = [entry, ...parked];
    setParked(next);
    saveParkedCarts(activeCompanyId, next);
    setCart([]);
    setDiscount("0");
    setPaidInput("");
    toast("info", "تم تعليق الفاتورة", entry.label);
  }, [activeCompanyId, activeCustomers, cart, discount, parked, partyId, taxRate, toast]);

  const resumeCart = (pk: ParkedCart) => {
    setCart(pk.items.map((x) => ({ ...x })));
    setPartyId(pk.partyId);
    setDiscount(pk.discount);
    setTaxRate(pk.taxRate);
    const next = parked.filter((p) => p.id !== pk.id);
    setParked(next);
    saveParkedCarts(activeCompanyId, next);
    setShowParked(false);
    toast("success", "تم استرجاع الفاتورة المعلّقة", pk.label);
  };

  const handleOpenShift = () => {
    const res = openPosShift(shiftWh || activeWarehouses[0]?.id, shiftCashAcc || baseCashAccounts[0]?.code, Number(openingCash) || 0);
    if (!res.ok) { setErrors([res.error ?? "تعذر فتح الوردية."]); return; }
    setErrors([]);
    if (res.shift) setSelectedShiftId(res.shift.id);
    setShowNewShiftModal(false);
    toast("success", "تم فتح وردية نقطة البيع", `معرف الوردية: ${res.shift?.id}`);
  };

  const handleSaveMovement = () => {
    if (!activeShift || !movementKind) return;
    const res = recordShiftCashMovement(
      activeShift.id,
      movementKind,
      Number(movementAmt) || 0,
      movementReason,
      movementCounterAcc || (movementKind === "in" ? "1102" : "5208"),
      localISODate(),
    );
    if (!res.ok) { toast("error", "تعذر تسجيل الحركة", res.error); return; }
    toast("success", movementKind === "in" ? "تم تسجيل تغذية الصندوق" : "تم تسجيل سحب نقدي", res.entryNo);
    setMovementKind(null);
    setMovementAmt("");
    setMovementReason("");
  };

  const handleCheckout = useCallback(() => {
    if (!cart.length) return;
    // احترام قاعدة البيع بأقل من التكلفة من الإعدادات
    if (printPrefs.belowCostRule !== "none") {
      const below = cart.find((r) => {
        const it = items.find((i) => i.code === r.itemCode);
        return it && r.unitPrice / r.unitFactor < it.cost;
      });
      if (below) {
        if (printPrefs.belowCostRule === "block") {
          setErrors([`ممنوع البيع بأقل من التكلفة للصنف «${below.name}» حسب إعدادات النظام.`]);
          return;
        }
        toast("warn", "تنبيه سعر بيع", `الصنف «${below.name}» يُباع بأقل من التكلفة.`);
      }
    }

    // التحقق من سقف المديونية للعميل عند البيع الآجل أو المختلط
    const creditPortion = paymentMode === "credit" ? total : paymentMode === "split" ? round2(Number(splitCredit) || 0) : 0;
    if (creditPortion > 0 && partyId) {
      const custObj = parties.find((p) => p.id === partyId);
      const curBal = custBalances.get(partyId) ?? 0;
      if (custObj?.limit && custObj.limit > 0 && curBal + creditPortion > custObj.limit && !overrideLimit) {
        setErrors([`تجاوز سقف المديونية للعميل «${custObj.name}» (${money(curBal + creditPortion)} > ${money(custObj.limit)}). فعّل خيار التجاوز أو خفّض الآجل.`]);
        return;
      }
    }

    const res = checkoutPos({
      shiftId: activeShift?.id,
      cart: cart.map((r) => ({
        itemCode: r.itemCode,
        quantity: round2(r.quantity * r.unitFactor),
        unitPrice: r.unitPrice,
        lineDiscount: r.lineDiscount,
        displayUnit: r.unit,
        unitFactor: r.unitFactor,
        displayQty: r.quantity,
      })),
      discount: discVal,
      taxRate: taxPct,
      paymentMode,
      settlementAccount: activeShift?.cashAccount,
      partyId: paymentMode !== "cash" ? partyId : undefined,
      date: saleDate,
      split: paymentMode === "split"
        ? { cash: Number(splitCash) || 0, bank: Number(splitBank) || 0, credit: Number(splitCredit) || 0, bankAccount: splitBankAcc }
        : undefined,
    });
    if (!res.ok || !res.entry) { setErrors([res.error ?? "تعذر إتمام البيع."]); return; }
    setErrors([]);

    const cust = parties.find((p) => p.id === partyId);
    let tlvQr = "";
    try {
      tlvQr = encodeTlvQrBase64({
        sellerName: company.name,
        taxNumber: company.taxNumber || "0000000000",
        timestamp: new Date().toISOString(),
        totalWithVat: res.total ?? total,
        vatAmount: res.taxAmount ?? taxAmount,
      });
    } catch {
      tlvQr = "";
    }

    const savedRec: SavedPosReceipt = {
      entryId: res.entry.id,
      entryNo: res.entry.no,
      date: res.entry.date,
      timestamp: new Date().toLocaleTimeString("ar-YE", { hour: "2-digit", minute: "2-digit" }),
      customerName: cust?.name ?? "عميل نقدي",
      customerPhone: cust?.phone,
      paymentSummary: paymentMode === "cash" ? "نقدي" : paymentMode === "credit" ? "آجل" : "دفع مختلط",
      subtotal: res.subtotal ?? subtotal,
      discount: res.discount ?? round2(discVal + lineDiscTotal),
      taxAmount: res.taxAmount ?? taxAmount,
      taxRate: taxPct,
      total: res.total ?? total,
      paidAmount: paymentMode === "cash" ? paidNum : paymentMode === "split" ? round2((Number(splitCash) || 0) + (Number(splitBank) || 0)) : 0,
      changeDue: paymentMode === "cash" ? Math.max(0, changeDue) : 0,
      cashPaid: paymentMode === "split" ? Number(splitCash) || 0 : undefined,
      bankPaid: paymentMode === "split" ? Number(splitBank) || 0 : undefined,
      creditAmount: paymentMode === "split" ? Number(splitCredit) || 0 : undefined,
      tlvQr,
      items: cart.map((c) => ({
        itemCode: c.itemCode, name: c.name, unit: c.unit, quantity: c.quantity, unitPrice: c.unitPrice,
        lineTotal: round2(c.quantity * c.unitPrice - c.lineDiscount),
      })),
    };
    setReceipt(savedRec);
    setLastReceipt(savedRec);
    saveLastPosReceipt(activeCompanyId, savedRec);
    setCart([]);
    setDiscount("0");
    setPaidInput("");
    setSplitCash("0"); setSplitBank("0"); setSplitCredit("0");
    setOverrideLimit(false);
    toast("success", "تم إتمام البيع وترحيل القيد", `فاتورة ${res.entry.no} بمبلغ ${money(res.total ?? total)}`);
  }, [
    activeCompanyId, activeShift?.cashAccount, activeShift?.id, cart, changeDue, checkoutPos, company.name, company.taxNumber,
    custBalances, discVal, items, lineDiscTotal, money, overrideLimit, paidNum, parties, partyId, paymentMode,
    printPrefs.belowCostRule, saleDate, splitBank, splitBankAcc, splitCash, splitCredit, subtotal, taxAmount, taxPct, toast, total,
  ]);

  // اختصارات الكاشير: F2 بحث، F4 تعليق، F8 إعادة طباعة، F9 إتمام البيع
  useEffect(() => {
    if (!activeShift) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") { e.preventDefault(); searchRef.current?.focus(); }
      else if (e.key === "F4") { e.preventDefault(); holdCart(); }
      else if (e.key === "F8" && lastReceipt) { e.preventDefault(); setReceipt(lastReceipt); }
      else if (e.key === "F9" && cart.length > 0) { e.preventDefault(); handleCheckout(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeShift, cart.length, handleCheckout, holdCart, lastReceipt]);

  const handleCloseShift = () => {
    if (!activeShift) return;
    const res = closePosShift(activeShift.id, Number(countedCash) || 0, localISODate(), closeNote);
    if (!res.ok) { toast("error", "تعذر إغلاق الوردية", res.error); return; }
    setClosingShift(false);
    setCountedCash("");
    setCloseNote("");
    const v = res.variance ?? 0;
    toast("success", "تم إغلاق الوردية بنجاح", Math.abs(v) < 0.005 ? "الصندوق مطابق تماماً." : `فرق النقدية: ${money(v)}`);
  };

  const filteredShifts = useMemo(() => {
    const q = shiftSearch.trim().toLowerCase();
    return posShifts.filter((s) => {
      if (shiftStatusFilter !== "all" && s.status !== shiftStatusFilter) return false;
      if (shiftWhFilter !== "all" && s.warehouseId !== shiftWhFilter) return false;
      if (q) {
        const whName = warehouses.find((w) => w.id === s.warehouseId)?.name ?? s.warehouseId;
        const hay = `${s.id} ${s.openedBy} ${whName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posShifts, shiftSearch, shiftStatusFilter, shiftWhFilter, warehouses]);

  const activeExpectedCash = activeShift ? buildShiftCloseSummary(activeShift, 0).expected : 0;

  return (
    <div className="mx-auto max-w-[1460px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المبيعات والمشتريات / <span className="font-bold text-navy-800">نقطة البيع (POS)</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">نقطة البيع السريعة وإدارة الورديات</h1>
          <p className="text-xs text-muted">اختصارات الكاشير: <kbd className="rounded border px-1">F2</kbd> بحث · <kbd className="rounded border px-1">F4</kbd> تعليق · <kbd className="rounded border px-1">F8</kbd> آخر إيصال · <kbd className="rounded border px-1">F9</kbd> إتمام البيع</p>
        </div>
        {activeShift && (
          <div className="flex flex-wrap items-center gap-1.5">
            {openShifts.length > 1 ? (
              <select
                value={activeShift.id}
                onChange={(e) => setSelectedShiftId(e.target.value)}
                className="h-8 rounded-md border border-ok-border bg-ok-soft px-2 text-xs font-bold text-ok"
              >
                {openShifts.map((s) => (
                  <option key={s.id} value={s.id}>{s.id} · {warehouses.find((w) => w.id === s.warehouseId)?.name ?? s.warehouseId}</option>
                ))}
              </select>
            ) : (
              <Badge tone="green">وردية: {activeShift.id}</Badge>
            )}
            <Badge tone="navy">فواتير: {activeShift.salesCount} · نقدي: {money(activeShift.cashSales)}</Badge>
            <Btn size="sm" variant="outline" onClick={() => setShowNewShiftModal(true)}><Plus size={13} /> وردية إضافية</Btn>
            <Btn size="sm" variant="outline" onClick={() => { setMovementKind("in"); setMovementCounterAcc("1102"); setMovementAmt(""); setMovementReason(""); }}><ArrowDownCircle size={14} className="text-ok" /> تغذية</Btn>
            <Btn size="sm" variant="outline" onClick={() => { setMovementKind("out"); setMovementCounterAcc("5208"); setMovementAmt(""); setMovementReason(""); }}><ArrowUpCircle size={14} className="text-bad" /> سحب</Btn>
            <Btn size="sm" variant="outline" onClick={() => setReportShift(activeShift)}><FileText size={14} /> تقرير X</Btn>
            {parked.length > 0 && <Btn size="sm" variant="outline" onClick={() => setShowParked(true)}><PlayCircle size={14} /> معلّقة ({parked.length})</Btn>}
            {lastReceipt && <Btn size="sm" onClick={() => setReceipt(lastReceipt)}><Printer size={14} /> آخر إيصال</Btn>}
            <Btn size="sm" onClick={() => openModal({ kind: "return-pre", initialOp: "salesReturn" })}><RotateCcw size={14} /> مرتجع سريع</Btn>
            <Btn size="sm" variant="danger" onClick={() => { setCountedCash(String(activeExpectedCash)); setCloseNote(""); setClosingShift(true); }}>إغلاق الوردية</Btn>
          </div>
        )}
      </header>

      <ErrorList errors={errors} />

      {!activeShift ? (
        <Panel title="فتح وردية نقطة بيع جديدة" icon={<Store size={17} className="text-blue-mid" />} bodyClass="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="مستودع البيع">
              <select value={shiftWh} onChange={(e) => setShiftWh(e.target.value)} className={inputCls}>
                {activeWarehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
            <Field label={`صندوق النقدية (${baseSym})`}>
              <select value={shiftCashAcc} onChange={(e) => setShiftCashAcc(e.target.value)} className={inputCls}>
                {baseCashAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
              </select>
            </Field>
            <Field label={`عهدة بداية الوردية (${baseSym})`}>
              <input type="number" min="0" step="any" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} className={`${inputCls} num`} />
            </Field>
          </div>
          <Btn variant="primary" onClick={handleOpenShift}><Store size={16} /> فتح الوردية والبدء بالبيع</Btn>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
          {/* الأصناف */}
          <Panel title="الأصناف المتاحة" icon={<Search size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
            <div className="flex gap-1.5">
              <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleBarcodeSubmit(query)}
                placeholder="امسح الباركود أو ابحث بالاسم/الكود ثم Enter (F2)…" className={inputCls} autoFocus />
              <VoiceInputButton
                onText={handleVoiceCommand}
                title="بحث أو إضافة صنف بالصوت (مثال: 2 بيبسي)"
              />
              <button type="button" onClick={() => setShowScanner(true)} title="مسح الباركود بالكاميرا"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white hover:bg-surface-2"><ScanBarcode size={17} /></button>
              <button type="button" onClick={() => openModal({ kind: "quick-item", initialBarcode: query.trim() })} title="إضافة صنف سريع"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-accent-ink hover:bg-accent-hover"><Plus size={17} /></button>
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                <button type="button" onClick={() => setCatFilter("")} className={`rounded-md border px-2.5 py-1 font-bold ${!catFilter ? "border-accent bg-accent text-accent-ink" : "border-line bg-white"}`}>الكل</button>
                {categories.map((c) => (
                  <button key={c} type="button" onClick={() => setCatFilter(c)} className={`rounded-md border px-2.5 py-1 font-bold ${catFilter === c ? "border-accent bg-accent text-accent-ink" : "border-line bg-white"}`}>{c}</button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {filteredItems.map((it) => {
                const avail = itemWarehouseBalance(entries, items, warehouses, it.code, activeShift.warehouseId);
                const img = itemMeta[it.code]?.imageDataUrl;
                return (
                  <button key={it.code} disabled={avail <= 0} onClick={() => addToCart(it.code)}
                    className="rounded-lg border border-line bg-white p-2.5 text-start transition hover:border-blue-mid hover:bg-blue-soft/30 disabled:opacity-45">
                    {img && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img} alt={it.name} className="mb-1.5 h-16 w-full rounded object-cover" />
                    )}
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span className="num" dir="ltr">{it.code}</span>
                      <Badge tone={avail > it.reorder ? "green" : avail > 0 ? "amber" : "red"}>{avail}</Badge>
                    </div>
                    <div className="mt-1 line-clamp-2 text-xs font-bold text-navy-900">{it.name}</div>
                    <div className="num mt-1 text-sm font-extrabold text-blue-mid">{money(it.price)}</div>
                  </button>
                );
              })}
              {filteredItems.length === 0 && (
                <div className="col-span-full rounded-lg border border-dashed border-line p-8 text-center text-xs text-muted">
                  لا توجد أصناف مطابقة — اضغط Enter أو زر (+) لإضافة صنف سريع بالباركود.
                </div>
              )}
            </div>
          </Panel>

          {/* السلة */}
          <Panel title="سلة البيع والدفع" icon={<ShoppingCart size={16} className="text-blue-mid" />}
            actions={<Btn size="sm" variant="ghost" disabled={cart.length === 0} onClick={holdCart}><PauseCircle size={14} /> تعليق (F4)</Btn>}
            bodyClass="p-4 space-y-3">
            <div className="scroll-thin max-h-72 space-y-2 overflow-y-auto">
              {cart.map((r, idx) => {
                const it = items.find((i) => i.code === r.itemCode);
                const altUnits = getEffectiveAltUnits(it, itemMeta[r.itemCode]);
                const lineNet = round2(r.quantity * r.unitPrice - r.lineDiscount);
                return (
                  <div key={`${r.itemCode}-${idx}`} className="space-y-1.5 rounded-lg border border-line p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 truncate font-bold text-navy-900">{r.name}</div>
                      <span className="num font-extrabold text-navy-900">{money(lineNet)}</span>
                      <button onClick={() => setCart((p) => p.filter((_, i) => i !== idx))} className="text-bad hover:bg-bad-soft rounded p-1" aria-label="حذف"><Trash2 size={13} /></button>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      <div className="flex items-center gap-0.5">
                        <button type="button" onClick={() => updateRow(idx, { quantity: Math.max(0.1, round2(r.quantity - 1)) })} className="grid h-7 w-6 place-items-center rounded border border-line"><Minus size={11} /></button>
                        <input type="number" step="any" min="0.01" aria-label="الكمية" value={r.quantity}
                          onChange={(e) => updateRow(idx, { quantity: Math.max(0.01, Number(e.target.value) || 0) })}
                          className="num h-7 w-full rounded border border-line px-1 text-center text-xs font-bold" />
                        <button type="button" onClick={() => updateRow(idx, { quantity: round2(r.quantity + 1) })} className="grid h-7 w-6 place-items-center rounded border border-line"><Plus size={11} /></button>
                      </div>
                      <input type="number" step="any" min="0" aria-label="السعر" title="سعر الوحدة" value={r.unitPrice}
                        onChange={(e) => updateRow(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                        className="num h-7 rounded border border-line px-1.5 text-xs" />
                      <input type="number" step="any" min="0" aria-label="خصم السطر" title="خصم السطر" value={r.lineDiscount || ""} placeholder="خصم"
                        onChange={(e) => updateRow(idx, { lineDiscount: Math.max(0, Number(e.target.value) || 0) })}
                        className="num h-7 rounded border border-line px-1.5 text-xs" />
                      {altUnits.length > 0 && it ? (
                        <select value={r.unit} onChange={(e) => {
                          if (e.target.value === it.unit) updateRow(idx, { unit: it.unit, unitFactor: 1, unitPrice: it.price });
                          else {
                            const u = altUnits.find((a) => a.name === e.target.value);
                            if (u) updateRow(idx, { unit: u.name, unitFactor: u.factor, unitPrice: u.price });
                          }
                        }} className="h-7 rounded border border-line bg-white px-1 text-[11px]">
                          <option value={it.unit}>{it.unit}</option>
                          {altUnits.map((u) => <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>)}
                        </select>
                      ) : <span className="self-center text-center text-[11px] text-muted">{r.unit}</span>}
                    </div>
                  </div>
                );
              })}
              {cart.length === 0 && <div className="rounded-lg border border-dashed border-line p-6 text-center text-xs text-muted">اختر صنفاً من القائمة أو امسح الباركود لإضافته للسلة.</div>}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
              <Field label="التاريخ"><input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className={inputCls} /></Field>
              <Field label="طريقة الدفع">
                <select value={paymentMode} onChange={(e) => {
                  const m = e.target.value as "cash" | "credit" | "split";
                  setPaymentMode(m);
                  if (m === "split") { setSplitCash(String(total)); setSplitBank("0"); setSplitCredit("0"); }
                }} className={inputCls}>
                  <option value="cash">نقدي (مع حساب الباقي)</option>
                  <option value="credit">آجل (ذمم عملاء)</option>
                  <option value="split">دفع مختلط (نقد + بنك + آجل)</option>
                </select>
              </Field>

              {(paymentMode === "credit" || paymentMode === "split") && (
                <Field label="العميل" className="col-span-2">
                  <div className="flex gap-1.5">
                    <select value={partyId} onChange={(e) => { setPartyId(e.target.value); setOverrideLimit(false); }} className={inputCls}>
                      <option value="">اختر العميل…</option>
                      {activeCustomers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <button type="button" title="إضافة عميل جديد" onClick={() => openModal({ kind: "quick-account", defaultKind: "customer" })}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white hover:bg-surface-2"><UserPlus size={16} /></button>
                  </div>
                  {partyId && (() => {
                    const custObj = parties.find((p) => p.id === partyId);
                    const curBal = custBalances.get(partyId) ?? 0;
                    const creditAmt = paymentMode === "credit" ? total : round2(Number(splitCredit) || 0);
                    const isOver = Boolean(custObj?.limit && custObj.limit > 0 && curBal + creditAmt > custObj.limit);
                    return (
                      <div className={`mt-1.5 rounded-md px-2 py-1 text-[11px] font-semibold ${isOver ? "bg-bad-soft text-bad" : "bg-blue-soft/60 text-blue-mid"}`}>
                        <div>الرصيد الحالي: {money(curBal)}{custObj?.limit ? ` · السقف: ${money(custObj.limit)}` : ""}</div>
                        {isOver && (
                          <label className="mt-1 flex cursor-pointer items-center gap-1.5 text-ink">
                            <input type="checkbox" checked={overrideLimit} onChange={(e) => setOverrideLimit(e.target.checked)} />
                            تجاوز سقف المديونية بصلاحية المدير
                          </label>
                        )}
                      </div>
                    );
                  })()}
                </Field>
              )}

              <Field label={`خصم إضافي (${baseSym})`}><input type="number" min="0" step="any" value={discount} onChange={(e) => setDiscount(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="ضريبة %"><input type="number" min="0" max="100" step="any" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>

            {paymentMode === "cash" && (
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-ok-border bg-ok-soft/40 p-2.5 text-xs">
                <Field label={`المدفوع من العميل (${baseSym})`}>
                  <div className="flex gap-1.5">
                    <input type="number" min="0" step="any" value={paidInput} placeholder={String(total)} onChange={(e) => setPaidInput(e.target.value)} className={`${inputCls} num font-bold`} />
                    <VoiceInputButton numericOnly title="إدخال المبلغ المدفوع بالصوت" onText={setPaidInput} />
                  </div>
                </Field>
                <div className="flex flex-col justify-end">
                  <span className="text-[11px] font-bold text-muted">الباقي للعميل</span>
                  <div className={`num text-base font-extrabold ${changeDue < 0 ? "text-bad" : "text-ok"}`}>{money(changeDue)}</div>
                </div>
              </div>
            )}

            {paymentMode === "split" && (
              <div className="space-y-2 rounded-lg border border-accent/30 bg-blue-soft/40 p-2.5 text-xs">
                <div className="grid grid-cols-3 gap-1.5">
                  <Field label="نقداً"><input type="number" min="0" step="any" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} className={`${inputCls} num`} /></Field>
                  <Field label="بنك / شبكة"><input type="number" min="0" step="any" value={splitBank} onChange={(e) => setSplitBank(e.target.value)} className={`${inputCls} num`} /></Field>
                  <Field label="آجل"><input type="number" min="0" step="any" value={splitCredit} onChange={(e) => setSplitCredit(e.target.value)} className={`${inputCls} num`} /></Field>
                </div>
                {Number(splitBank) > 0 && (
                  <Field label="حساب البنك / الشبكة">
                    <select value={splitBankAcc} onChange={(e) => setSplitBankAcc(e.target.value)} className={inputCls}>
                      {(bankAccounts.length ? bankAccounts : baseCashAccounts).map((b) => <option key={b.code} value={b.code}>{b.code} – {b.name}</option>)}
                    </select>
                  </Field>
                )}
              </div>
            )}

            <div className="space-y-1 rounded-lg bg-navy-50/70 p-3 text-sm">
              <div className="flex justify-between"><span>المجموع الفرعي:</span><b className="num">{money(subtotal)}</b></div>
              {(discVal + lineDiscTotal) > 0 && <div className="flex justify-between text-bad"><span>إجمالي الخصم:</span><b className="num">−{money(discVal + lineDiscTotal)}</b></div>}
              {taxAmount > 0 && <div className="flex justify-between text-muted"><span>ضريبة ({taxPct}%):</span><b className="num">{money(taxAmount)}</b></div>}
              <div className="flex justify-between border-t border-line pt-1.5 text-base font-extrabold text-navy-900">
                <span>الإجمالي المطلوب:</span><span className="num">{money(total)}</span>
              </div>
            </div>

            <Btn variant="success" size="lg" className="w-full" disabled={cart.length === 0} onClick={handleCheckout}>
              <Receipt size={17} /> إتمام البيع وترحيل الفاتورة (F9)
            </Btn>
          </Panel>
        </div>
      )}

      {/* سجل الورديات */}
      <Panel
        title={`سجل الورديات (${filteredShifts.length})`}
        icon={<Receipt size={16} className="text-blue-mid" />}
      >
        <div className="no-print flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center sm:justify-between">
          <input
            value={shiftSearch}
            onChange={(e) => setShiftSearch(e.target.value)}
            placeholder="بحث بالوردية أو المسؤول…"
            className="h-9 w-full rounded-md border border-line bg-paper px-3 text-xs sm:max-w-xs"
          />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <select value={shiftStatusFilter} onChange={(e) => setShiftStatusFilter(e.target.value as "all" | "open" | "closed")} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
              <option value="all">كل الحالات</option>
              <option value="open">مفتوحة</option>
              <option value="closed">مغلقة</option>
            </select>
            <select value={shiftWhFilter} onChange={(e) => setShiftWhFilter(e.target.value)} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
              <option value="all">كل المستودعات</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
        </div>
        {/* Desktop Table */}
        <div className="hidden scroll-thin overflow-x-auto md:block">
          <table className="w-full min-w-[880px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">الوردية</th>
                <th className="px-3 py-2 text-start">المسؤول</th>
                <th className="px-3 py-2 text-center">الفواتير</th>
                <th className="px-3 py-2 text-end">العهدة</th>
                <th className="px-3 py-2 text-end">نقدي</th>
                <th className="px-3 py-2 text-end">بنك/شبكة</th>
                <th className="px-3 py-2 text-end">آجل</th>
                <th className="px-3 py-2 text-end">الضريبة</th>
                <th className="px-3 py-2 text-end">الفرق</th>
                <th className="px-3 py-2 text-center">الحالة</th>
                <th className="px-3 py-2 text-center">تقرير</th>
              </tr>
            </thead>
            <tbody>
              {filteredShifts.map((s) => (
                <tr key={s.id} className="border-t border-line">
                  <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{s.id}</td>
                  <td className="px-3 py-2">
                    <div className="font-semibold text-ink">{s.openedBy}</div>
                    <div className="text-[11px] text-muted">{warehouses.find((w) => w.id === s.warehouseId)?.name ?? s.warehouseId}</div>
                  </td>
                  <td className="num px-3 py-2 text-center">{s.salesCount}</td>
                  <td className="num px-3 py-2 text-end">{money(s.openingCash)}</td>
                  <td className="num px-3 py-2 text-end text-ok">{money(s.cashSales)}</td>
                  <td className="num px-3 py-2 text-end text-blue-mid">{money(s.bankSales ?? 0)}</td>
                  <td className="num px-3 py-2 text-end">{money(s.creditSales)}</td>
                  <td className="num px-3 py-2 text-end">{money(s.taxCollected)}</td>
                  <td className={`num px-3 py-2 text-end font-bold ${(s.variance ?? 0) === 0 ? "text-ok" : "text-bad"}`}>{s.status === "closed" ? money(s.variance ?? 0) : "—"}</td>
                  <td className="px-3 py-2 text-center"><Badge tone={s.status === "open" ? "green" : "gray"}>{s.status === "open" ? "مفتوحة" : "مغلقة"}</Badge></td>
                  <td className="px-3 py-2 text-center">
                    <Btn size="sm" variant="outline" onClick={() => setReportShift(s)}>
                      <FileText size={13} /> {s.status === "closed" ? "Z" : "X"}
                    </Btn>
                  </td>
                </tr>
              ))}
              {filteredShifts.length === 0 && <tr><td colSpan={11} className="p-6 text-center text-muted">لا توجد ورديات مطابقة للبحث أو الفلاتر.</td></tr>}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="divide-y divide-line md:hidden">
          {filteredShifts.map((s) => (
            <div key={s.id} className="space-y-2 p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="num font-mono font-bold text-blue-mid" dir="ltr">{s.id}</span>
                  <div className="mt-0.5 font-bold text-ink">{s.openedBy}</div>
                  <div className="text-[11px] text-muted">{warehouses.find((w) => w.id === s.warehouseId)?.name ?? s.warehouseId} · {s.salesCount} فواتير</div>
                </div>
                <Badge tone={s.status === "open" ? "green" : "gray"}>{s.status === "open" ? "مفتوحة" : "مغلقة"}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-paper p-2 text-[11px]">
                <div><div className="text-muted">نقدي</div><b className="num text-ok">{money(s.cashSales)}</b></div>
                <div><div className="text-muted">بنك</div><b className="num text-blue-mid">{money(s.bankSales ?? 0)}</b></div>
                <div><div className="text-muted">آجل</div><b className="num">{money(s.creditSales)}</b></div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-muted">الفرق: <b className={`num ${(s.variance ?? 0) === 0 ? "text-ok" : "text-bad"}`}>{s.status === "closed" ? money(s.variance ?? 0) : "—"}</b></span>
                <Btn size="sm" variant="outline" onClick={() => setReportShift(s)}>
                  <FileText size={13} /> {s.status === "closed" ? "تقرير Z" : "تقرير X"}
                </Btn>
              </div>
            </div>
          ))}
          {filteredShifts.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد ورديات مطابقة.</div>}
        </div>
      </Panel>

      {/* الفواتير المعلّقة */}
      {showParked && (
        <Modal title="الفواتير المعلّقة" size="sm" onClose={() => setShowParked(false)}>
          <div className="space-y-2">
            {parked.map((pk) => (
              <div key={pk.id} className="flex items-center justify-between gap-2 rounded-lg border border-line p-3 text-xs">
                <div>
                  <div className="font-bold text-navy-900">{pk.label}</div>
                  <div className="text-muted">الساعة {pk.savedAt} · {pk.items.length} سطر</div>
                </div>
                <div className="flex gap-1">
                  <Btn size="sm" variant="primary" onClick={() => resumeCart(pk)}><PlayCircle size={13} /> استرجاع</Btn>
                  <button type="button" onClick={() => { const n = parked.filter((x) => x.id !== pk.id); setParked(n); saveParkedCarts(activeCompanyId, n); }} className="rounded p-1.5 text-bad hover:bg-bad-soft"><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
            {parked.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد فواتير معلّقة.</div>}
          </div>
        </Modal>
      )}

      {/* فتح وردية إضافية */}
      {showNewShiftModal && (
        <Modal title="فتح وردية إضافية" size="sm" onClose={() => setShowNewShiftModal(false)}
          footer={<><Btn onClick={() => setShowNewShiftModal(false)}>إلغاء</Btn><Btn variant="primary" onClick={handleOpenShift}>فتح الوردية</Btn></>}>
          <div className="space-y-3">
            <Field label="مستودع البيع">
              <select value={shiftWh} onChange={(e) => setShiftWh(e.target.value)} className={inputCls}>
                {activeWarehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
            <Field label={`صندوق النقدية (${baseSym})`}>
              <select value={shiftCashAcc} onChange={(e) => setShiftCashAcc(e.target.value)} className={inputCls}>
                {baseCashAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
              </select>
            </Field>
            <Field label={`عهدة بداية الوردية (${baseSym})`}>
              <input type="number" min="0" step="any" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} className={`${inputCls} num`} />
            </Field>
          </div>
        </Modal>
      )}

      {/* حركة تغذية / سحب نقدي للوردية */}
      {movementKind && activeShift && (
        <Modal
          title={movementKind === "in" ? "تغذية نقدية للصندوق" : "سحب نقدي من الصندوق"}
          subtitle={`وردية ${activeShift.id} — يُرحّل قيد متوازن تلقائياً`}
          size="sm"
          onClose={() => setMovementKind(null)}
          footer={<><Btn onClick={() => setMovementKind(null)}>إلغاء</Btn><Btn variant={movementKind === "in" ? "success" : "danger"} onClick={handleSaveMovement}>تسجيل وترحيل</Btn></>}
        >
          <div className="space-y-3 text-xs">
            <Field label={`المبلغ (${baseSym})`}>
              <input type="number" min="0" step="any" value={movementAmt} onChange={(e) => setMovementAmt(e.target.value)} className={`${inputCls} num font-bold`} autoFocus />
            </Field>
            <Field label="الحساب المقابل">
              <select value={movementCounterAcc} onChange={(e) => setMovementCounterAcc(e.target.value)} className={inputCls}>
                {leafAccounts.filter((a) => a.code !== activeShift.cashAccount).map((a) => (
                  <option key={a.code} value={a.code}>{a.code} – {a.name}</option>
                ))}
              </select>
            </Field>
            <Field label="السبب / البيان">
              <input value={movementReason} onChange={(e) => setMovementReason(e.target.value)} placeholder={movementKind === "in" ? "مثال: توفير فكة" : "مثال: توريد للخزنة الرئيسية"} className={inputCls} />
            </Field>
          </div>
        </Modal>
      )}

      {/* إغلاق الوردية */}
      {closingShift && activeShift && (() => {
        const expected = activeExpectedCash;
        const countedNum = Number(countedCash) || 0;
        const liveVar = round2(countedNum - expected);
        return (
          <Modal title={`إغلاق وردية ${activeShift.id}`} onClose={() => setClosingShift(false)} size="sm"
            footer={<><Btn onClick={() => setClosingShift(false)}>إلغاء</Btn><Btn variant="danger" onClick={handleCloseShift}>تأكيد الإغلاق</Btn></>}>
            <div className="space-y-3 text-sm">
              <div className="space-y-1 rounded-lg border border-line bg-navy-50/60 p-3 text-xs">
                <div className="flex justify-between"><span>عهدة البداية:</span><b className="num">{money(activeShift.openingCash)}</b></div>
                <div className="flex justify-between"><span>+ المبيعات النقدية:</span><b className="num text-ok">{money(activeShift.cashSales)}</b></div>
                {(activeShift.cashIns ?? 0) > 0 && <div className="flex justify-between"><span>+ تغذية الصندوق:</span><b className="num text-ok">{money(activeShift.cashIns ?? 0)}</b></div>}
                {(activeShift.cashOuts ?? 0) > 0 && <div className="flex justify-between"><span>− سحوبات نقدية:</span><b className="num text-bad">{money(activeShift.cashOuts ?? 0)}</b></div>}
                {(activeShift.cashReturns ?? 0) > 0 && <div className="flex justify-between"><span>− مرتجعات نقدية:</span><b className="num text-bad">{money(activeShift.cashReturns ?? 0)}</b></div>}
                <div className="flex justify-between border-t border-line pt-1 text-sm"><span>النقدية المتوقعة:</span><b className="num">{money(expected)}</b></div>
              </div>
              <Field label={`النقدية المعدودة فعلياً (${baseSym})`}><input type="number" min="0" step="any" value={countedCash} onChange={(e) => setCountedCash(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
              <div className={`rounded-md px-3 py-1.5 text-xs font-bold ${Math.abs(liveVar) < 0.005 ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
                {Math.abs(liveVar) < 0.005 ? "مطابق تماماً" : `الفرق: ${money(liveVar)}`}
              </div>
              <Field label="ملاحظة الإغلاق (اختياري)"><input value={closeNote} onChange={(e) => setCloseNote(e.target.value)} placeholder="اختياري…" className={inputCls} /></Field>
            </div>
          </Modal>
        );
      })()}

      {reportShift && <ShiftReportModal shift={reportShift} onClose={() => setReportShift(null)} />}

      {/* الإيصال الحراري المحسّن */}
      {receipt && (
        <Modal title={`إيصال بيع #${receipt.entryNo}`} subtitle={`${fmtDate(receipt.date)} · ${receipt.timestamp} · مقاس ${printPrefs.paperSize}`} onClose={() => setReceipt(null)} size="sm"
          headerExtra={
            <div className="flex gap-1">
              <Btn size="sm" onClick={() => printModal(printPrefs.paperSize !== "A4")}><Printer size={14} /> طباعة</Btn>
              <a target="_blank" rel="noopener noreferrer"
                href={buildWhatsAppUrl(receipt.customerPhone || "", `فاتورة رقم ${receipt.entryNo}\nالعميل: ${receipt.customerName}\nالإجمالي: ${money(receipt.total)}\n${company.name}`, printPrefs.whatsappCountryCode)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-ok-border bg-ok-soft px-2.5 text-xs font-bold text-ok hover:bg-ok-soft">
                <Share2 size={13} /> واتساب
              </a>
            </div>
          }
          footer={<><Btn onClick={() => openModal({ kind: "entry", id: receipt.entryId })}>عرض القيد</Btn><Btn variant="primary" onClick={() => setReceipt(null)}>فاتورة جديدة</Btn></>}>
          <div className={`mx-auto space-y-2 text-xs ${printPrefs.paperSize === "58mm" ? "max-w-[210px]" : "max-w-[300px]"}`}>
            <div className="text-center font-extrabold text-navy-900">{company.name}</div>
            <div className="text-center text-muted">{company.branch} · {receipt.entryNo}</div>
            <div className="flex justify-between text-[11px] font-bold text-navy-800"><span>العميل: {receipt.customerName}</span><span>{receipt.paymentSummary}</span></div>
            <div className="divide-y divide-line border-y border-line py-1">
              {receipt.items.map((it, i) => (
                <div key={`${it.itemCode}-${i}`} className="flex justify-between py-1">
                  <span>{it.name} × {it.quantity} {it.unit}</span>
                  <span className="num font-bold">{money(it.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-between"><span>المجموع:</span><span className="num">{money(receipt.subtotal)}</span></div>
            {receipt.discount > 0 && <div className="flex justify-between"><span>الخصم:</span><span className="num">−{money(receipt.discount)}</span></div>}
            {receipt.taxAmount > 0 && <div className="flex justify-between"><span>ضريبة ({receipt.taxRate}%):</span><span className="num">{money(receipt.taxAmount)}</span></div>}
            <div className="flex justify-between border-t border-line pt-1 text-sm font-extrabold text-navy-900"><span>الإجمالي:</span><span className="num">{money(receipt.total)}</span></div>
            {receipt.paidAmount > 0 && <div className="flex justify-between"><span>المدفوع:</span><span className="num">{money(receipt.paidAmount)}</span></div>}
            {receipt.changeDue > 0 && <div className="flex justify-between font-bold text-ok"><span>الباقي:</span><span className="num">{money(receipt.changeDue)}</span></div>}
            {(receipt.cashPaid || receipt.bankPaid || receipt.creditAmount) ? (
              <div className="rounded bg-slate-50 p-1.5 text-[10.5px] text-muted">
                نقدي: {money(receipt.cashPaid ?? 0)} · شبكة/بنك: {money(receipt.bankPaid ?? 0)} · آجل: {money(receipt.creditAmount ?? 0)}
              </div>
            ) : null}
            {receipt.tlvQr && <div className="pt-2 text-center"><QrCodeImg value={receipt.tlvQr} size={116} alt="Receipt QR" /></div>}
            <div className="text-center text-[10px] text-muted">{printPrefs.invoiceFooter}</div>
          </div>
        </Modal>
      )}

      {showScanner && (
        <BarcodeScannerModal onClose={() => setShowScanner(false)} onDetected={(raw) => { setShowScanner(false); handleBarcodeSubmit(raw); }} />
      )}
    </div>
  );
}
