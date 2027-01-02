"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownCircle, ArrowUpCircle, Calculator, FileText, Layers, Minus, PauseCircle, PlayCircle, Plus, Printer, Receipt, RotateCcw, ScanBarcode, Search,
  Share2, ShoppingCart, Store, Trash2, UserPlus, Zap,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls, printModal } from "@/components/ui/ui";
import { partyBalances } from "@/lib/accounting";
import { buildShiftCloseSummary } from "@/lib/batch3-erp";
import { buildWarehouseBalanceMap, itemWarehouseBalance } from "@/lib/inventory";
import { CURRENCIES, fmtDate, localISODate, round2 } from "@/lib/format";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import {
  findItemByBarcodeOrUnit, getEffectiveAltUnits,
  loadAllItemMeta, loadCategoryCatalog, loadCategoryFunds, loadLastPosReceipt, loadParkedCarts, saveCategoryFunds, saveLastPosReceipt, saveParkedCarts,
  type AltUnit, type ItemExtendedMeta, type ParkedCart, type SavedPosReceipt,
} from "@/lib/items-pos-store";
import {
  allocateAmountByWeights,
  defaultFundName,
  findExistingCategoryFund,
  nextCashAccountCode,
} from "@/lib/category-funds";
import { encodeTlvQrBase64 } from "@/lib/tax-utils";
import { BarcodeScannerModal, QrCodeImg } from "@/components/inventory/BarcodeTools";
import { EditItemModal } from "@/components/inventory/EditItemModal";
import { VoiceInputButton } from "@/components/modals/quick/QuickWidgets";
import { parseVoiceItemCommand } from "@/lib/voice-parse";
import { computeWeightFromAmount, loadRetailState, parseScaleBarcode } from "@/lib/retail-food-ops";
import {
  allocateFefoBatches,
  commitPosRetailCycleWithOpKey,
  computeFefoCost,
  computeLoyaltyRedemption,
  evaluateCartPromotions,
  loadRetailCycleStateSafe,
  type FefoAllocationItem,
  type PosPendingRetailPayload,
  type RetailCycleState,
} from "@/lib/retail-supply-engine";
import {
  findMatchingEntry,
  loadPendingOps,
  makeOpKey,
  reconcilePendingOp,
  removePendingOp,
  upsertPendingOp,
  type PendingOpRecord,
} from "@/lib/op-tx";
import { CategoryFilterChips } from "./CategoryFilterChips";
import { DailyCashLogPanel } from "./DailyCashLogPanel";
import { PosItemCard } from "./PosItemCard";
import { ShiftReportModal } from "./ShiftReportModal";
import {
  AutoCompatibilityBar,
  ChargeToRoomButton,
  FashionVariantPickerBar,
  KitchenTicketModal,
  PendingRxDispatchBar,
  ScaleGramQuickButtons,
  TradeInAndExchangeFooter,
} from "./PosSectorExtras";
import { PrintArchiveSection } from "@/components/shared/PrintArchiveSection";
import {
  buildKitchenTicketPayload,
  buildPosTradeInEntry,
  buildRecipeDeductionEntry,
  buildSoldTechDeviceRecords,
  computePosExchangeNet,
  computeRecipeIngredientsForSale,
  deductSoldFashionVariants,
  getAgriSafetyAlert,
  validateCartSerials,
  type KitchenTicketPayload,
} from "@/lib/sector-deep-links";
import { loadFashionState, saveFashionState } from "@/lib/fashion-ops";
import { loadTechState, saveTechState } from "@/lib/tech-ops";
import { loadHospitalityState, saveHospitalityState } from "@/lib/hospitality-ops";
import { loadFurnitureState, saveFurnitureState } from "@/lib/furniture-ops";
import { loadAgriState } from "@/lib/agri-ops";
import {
  buildPosKdsTicket,
  buildSoldApplianceWarrantyRecords,
  buildTradeInUsedDeviceRecord,
  findAgriSafetyWarnings,
  restockExchangedFashionVariant,
} from "@/lib/batch2-pos-bridges";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
  isItemInActivity,
} from "@/lib/activity-isolation";
import { shouldShowPosRxDispatch, shouldShowPosSerialInput } from "@/lib/ui-visibility";
import { classifyPosExpiryDays } from "@/lib/medical-pro-suite";
import { SectionProfileBanner } from "@/components/inventory/SectionProfileBanner";
import {
  buildReceiptContextSummary,
  computeTierUnitPrice,
  getSectionUiConfig,
} from "@/lib/section-ui-config";
import type { Account, Item, PosShift } from "@/lib/demo-data";

interface CartRow {
  itemCode: string;
  name: string;
  unit: string;
  unitFactor: number;
  unitPrice: number;
  quantity: number;
  lineDiscount: number;
  available: number; // بالوحدة الأساسية
  serialNo?: string;
  variantId?: string;
  variantBarcode?: string;
}

const makeParkId = () =>
  `PK-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 6) : Math.random().toString(36).slice(2, 8)}`;

export function PosManager() {
  const {
    activeCompanyId, items, warehouses, accounts, parties, entries, posShifts, boms, company, money,
    addAccountsBatch, openPosShift, checkoutPos, submitEntry, recordShiftCashMovement, closePosShift, openModal, toast, businessProfile,
  } = useApp();

  const sectionCfg = useMemo(() => getSectionUiConfig(businessProfile), [businessProfile]);
  const searchRef = useRef<HTMLInputElement>(null);
  const printPrefs = useMemo(() => loadPrintSettings(), []);
  const [itemMeta, setItemMeta] = useState<Record<string, ItemExtendedMeta>>(() => loadAllItemMeta(activeCompanyId));
  const [categoryCatalog, setCategoryCatalog] = useState<string[]>(() =>
    loadCategoryCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories),
  );
  const [categoryFundMap, setCategoryFundMap] = useState<Record<string, string>>(() =>
    loadCategoryFunds(activeCompanyId, sectionCfg.activityId),
  );
  const [parked, setParked] = useState<ParkedCart[]>(() => loadParkedCarts(activeCompanyId, sectionCfg.activityId));
  const [lastReceipt, setLastReceipt] = useState<SavedPosReceipt | null>(() => loadLastPosReceipt(activeCompanyId, sectionCfg.activityId));
  const [quickPinnedCodes, setQuickPinnedCodes] = useState<string[]>(() => loadRetailState(activeCompanyId).quickPinnedCodes);
  const [retailCycle, setRetailCycle] = useState<RetailCycleState>(() => loadRetailCycleStateSafe(activeCompanyId).state);
  const [redeemPointsInput, setRedeemPointsInput] = useState("");
  const [allowExpiredSale, setAllowExpiredSale] = useState(false);

  // Strict per-activity isolation: items from other activities are NEVER shown or sellable here.
  const scopedItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, sectionCfg.activityId),
    [items, itemMeta, sectionCfg.activityId],
  );
  const hiddenOtherCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, sectionCfg.activityId),
    [items, itemMeta, sectionCfg.activityId],
  );
  const [amountCalcIdx, setAmountCalcIdx] = useState<number | null>(null);
  const [amountCalcVal, setAmountCalcVal] = useState("");
  const [orderCtxState, setOrderCtxState] = useState<{ activityId: string; orderType: string; priceTier: string; orderRef: string; cartNote: string }>({
    activityId: sectionCfg.activityId,
    orderType: sectionCfg.pos.orderTypes[0] ?? "",
    priceTier: sectionCfg.pos.priceTiers[0] ?? "تجزئة",
    orderRef: "",
    cartNote: "",
  });
  const effOrderType =
    orderCtxState.activityId === sectionCfg.activityId
      ? orderCtxState.orderType
      : (sectionCfg.pos.orderTypes[0] ?? "");
  const effPriceTier =
    orderCtxState.activityId === sectionCfg.activityId
      ? orderCtxState.priceTier
      : (sectionCfg.pos.priceTiers[0] ?? "تجزئة");
  const effOrderRef = orderCtxState.activityId === sectionCfg.activityId ? orderCtxState.orderRef : "";
  const effCartNote = orderCtxState.activityId === sectionCfg.activityId ? orderCtxState.cartNote : "";
  const patchOrderCtx = useCallback(
    (patch: Partial<{ orderType: string; priceTier: string; orderRef: string; cartNote: string }>) =>
      setOrderCtxState((prev) => ({
        activityId: sectionCfg.activityId,
        orderType: prev.activityId === sectionCfg.activityId ? prev.orderType : (sectionCfg.pos.orderTypes[0] ?? ""),
        priceTier: prev.activityId === sectionCfg.activityId ? prev.priceTier : (sectionCfg.pos.priceTiers[0] ?? "تجزئة"),
        orderRef: prev.activityId === sectionCfg.activityId ? prev.orderRef : "",
        cartNote: prev.activityId === sectionCfg.activityId ? prev.cartNote : "",
        ...patch,
      })),
    [sectionCfg.activityId, sectionCfg.pos.orderTypes, sectionCfg.pos.priceTiers],
  );

  useEffect(() => {
    const syncMeta = () => {
      setItemMeta(loadAllItemMeta(activeCompanyId));
      setCategoryCatalog(loadCategoryCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories));
      setCategoryFundMap(loadCategoryFunds(activeCompanyId, sectionCfg.activityId));
    };
    const syncRetail = () => {
      setQuickPinnedCodes(loadRetailState(activeCompanyId).quickPinnedCodes);
    };
    const syncCycle = () => {
      setRetailCycle(loadRetailCycleStateSafe(activeCompanyId).state);
    };
    const t = window.setTimeout(() => {
      syncMeta();
      syncRetail();
      syncCycle();
      setParked(loadParkedCarts(activeCompanyId, sectionCfg.activityId));
      setLastReceipt(loadLastPosReceipt(activeCompanyId, sectionCfg.activityId));
    }, 0);
    window.addEventListener("mizan-categories-updated", syncMeta);
    window.addEventListener("mizan-item-meta-updated", syncMeta);
    window.addEventListener("mizan-retail-ops-updated", syncRetail);
    window.addEventListener("mizan-retail-cycle-updated", syncCycle);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mizan-categories-updated", syncMeta);
      window.removeEventListener("mizan-item-meta-updated", syncMeta);
      window.removeEventListener("mizan-retail-ops-updated", syncRetail);
      window.removeEventListener("mizan-retail-cycle-updated", syncCycle);
    };
  }, [activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories]);

  const [pendingPosOps, setPendingPosOps] = useState<PendingOpRecord<PosPendingRetailPayload>[]>([]);
  const refreshPendingPosOps = useCallback(() => {
    const ops = loadPendingOps(activeCompanyId)
      .filter((o): o is PendingOpRecord<PosPendingRetailPayload> => o.module === "pos");
    setPendingPosOps(ops);
    return ops;
  }, [activeCompanyId]);

  const handleReconcilePosOp = useCallback(
    (op: PendingOpRecord<PosPendingRetailPayload>, silent = false) => {
      const res = reconcilePendingOp<PosPendingRetailPayload>({
        scopeId: activeCompanyId,
        op,
        entries,
        applyFinal: (_entry, pending) => {
          if (!pending.payload) return false;
          const commitRes = commitPosRetailCycleWithOpKey(activeCompanyId, {
            ...pending.payload,
            opCreatedAt: pending.payload.opCreatedAt ?? pending.createdAt,
          });
          if (!commitRes.ok) return false;
          if (commitRes.state) setRetailCycle(commitRes.state);
          return true;
        },
      });
      refreshPendingPosOps();
      if (res.ok) {
        if (!silent) {
          toast("success", `تمت مصالحة فاتورة #${res.matchedEntry.no}`, "اكتمل خصم الدفعات وتحديث الولاء دون تكرار.");
        }
        return true;
      }
      if (!silent) {
        toast(res.phase === "cleanup_failed" ? "warn" : "error", "تعذر استكمال مصالحة الفاتورة", res.error);
      }
      return false;
    },
    [activeCompanyId, entries, refreshPendingPosOps, toast],
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      const ops = loadPendingOps(activeCompanyId)
        .filter((o): o is PendingOpRecord<PosPendingRetailPayload> => o.module === "pos");
      if (ops.length === 0) {
        setPendingPosOps([]);
        return;
      }
      for (const op of ops) {
        if (op.payload && findMatchingEntry(entries, op)) {
          reconcilePendingOp<PosPendingRetailPayload>({
            scopeId: activeCompanyId,
            op,
            entries,
            applyFinal: (_entry, pending) => {
              if (!pending.payload) return false;
              const commitRes = commitPosRetailCycleWithOpKey(activeCompanyId, {
                ...pending.payload,
                opCreatedAt: pending.payload.opCreatedAt ?? pending.createdAt,
              });
              if (!commitRes.ok) return false;
              if (commitRes.state) setRetailCycle(commitRes.state);
              return true;
            },
          });
        }
      }
      refreshPendingPosOps();
    }, 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId, entries, refreshPendingPosOps]);

  const activeWarehouses = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const baseCashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === company.baseCurrency),
    [accounts, company.baseCurrency],
  );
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

  // السلة والبحث (معزولة حسب النشاط حتى لا تبقى أصناف نشاط سابق داخل السلة عند التبديل)
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [cartState, setCartState] = useState<{ activityId: string; rows: CartRow[] }>({
    activityId: sectionCfg.activityId,
    rows: [],
  });
  const cart = useMemo(
    () => (cartState.activityId === sectionCfg.activityId ? cartState.rows : []),
    [cartState, sectionCfg.activityId],
  );
  const setCart = useCallback(
    (updater: CartRow[] | ((prev: CartRow[]) => CartRow[])) => {
      setCartState((prev) => {
        const currentRows = prev.activityId === sectionCfg.activityId ? prev.rows : [];
        const nextRows = typeof updater === "function" ? updater(currentRows) : updater;
        return { activityId: sectionCfg.activityId, rows: nextRows };
      });
    },
    [sectionCfg.activityId],
  );
  const [discount, setDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState(() => String(company.defaultTaxRate ?? 0));
  const [paymentMode, setPaymentMode] = useState<"cash" | "credit">("cash");
  const [partyId, setPartyId] = useState("");
  const [paidInput, setPaidInput] = useState("");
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
  const [kotPayload, setKotPayload] = useState<KitchenTicketPayload | null>(null);
  const [showKotArchive, setShowKotArchive] = useState(false);
  const [tradeInDevice, setTradeInDevice] = useState("");
  const [tradeInSerial, setTradeInSerial] = useState("");
  const [tradeInAmount, setTradeInAmount] = useState("");
  const [exchangeLabel, setExchangeLabel] = useState("");
  const [exchangeCredit, setExchangeCredit] = useState("");
  const [editingItem, setEditingItem] = useState<{ item: Item; meta: ItemExtendedMeta } | null>(null);
  const [tab, setTab] = useState<"main" | "more">("main");

  const isAutoSector = Boolean(businessProfile.features.autoPartsFitment || businessProfile.id === "auto_parts");
  const isFashionSector = Boolean(businessProfile.features.fashionVariantsExchange || businessProfile.id === "clothing_shoes");
  const isTechSerialSector = Boolean(businessProfile.features.serialNumbers || businessProfile.id === "mobile_electronics" || businessProfile.id === "computer_networks");
  const isHospitalitySector = Boolean(businessProfile.features.diningTablesKds || businessProfile.id === "restaurant" || businessProfile.id === "cafe");
  const isAgriOrExpirySector = Boolean(businessProfile.features.expiryDates || businessProfile.id === "agri_supplies" || businessProfile.id === "pharmacy");
  const isPharmacySector = shouldShowPosRxDispatch(businessProfile);
  const isFurnitureSector = Boolean(businessProfile.features.applianceSerialDelivery || businessProfile.id === "home_appliances");
  const showSerialInput = shouldShowPosSerialInput(businessProfile);

  const baseSym = CURRENCIES[company.baseCurrency].symbol;

  const categories = useMemo(
    () => Array.from(new Set([...categoryCatalog, ...scopedItems.map((i) => itemMeta[i.code]?.category).filter(Boolean)])) as string[],
    [categoryCatalog, scopedItems, itemMeta],
  );

  const activeCatFilter = catFilter && categories.includes(catFilter) ? catFilter : "";
  const [renderLimitState, setRenderLimitState] = useState<{ key: string; limit: number }>({ key: "", limit: 80 });
  const filterKey = `${sectionCfg.activityId}|${query.trim().toLowerCase()}|${activeCatFilter}`;
  const visibleLimit = renderLimitState.key === filterKey ? renderLimitState.limit : 80;

  const shiftBalances = useMemo(
    () => (activeShift ? buildWarehouseBalanceMap(entries, scopedItems, warehouses, activeShift.warehouseId) : new Map<string, number>()),
    [activeShift, entries, scopedItems, warehouses],
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedItems.filter((it) => {
      if (it.active === false) return false;
      const meta = itemMeta[it.code];
      if (activeCatFilter && (meta?.category ?? "") !== activeCatFilter) return false;
      if (!q) return true;
      const unitBarcodes = getEffectiveAltUnits(it, meta).map((u) => u.barcode ?? "").join(" ").toLowerCase();
      const specVals = meta?.specs ? Object.values(meta.specs).join(" ").toLowerCase() : "";
      const shelf = (meta?.shelfLocation ?? "").toLowerCase();
      return (
        it.name.toLowerCase().includes(q) ||
        it.code.toLowerCase().includes(q) ||
        it.barcode.toLowerCase().includes(q) ||
        unitBarcodes.includes(q) ||
        specVals.includes(q) ||
        shelf.includes(q)
      );
    });
  }, [scopedItems, query, activeCatFilter, itemMeta]);

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleLimit), [filteredItems, visibleLimit]);

  const addToCart = useCallback((itemCode: string, forcedAlt?: AltUnit, qty = 1) => {
    if (!activeShift) return;
    const item = scopedItems.find((i) => i.code === itemCode);
    if (!item || !isItemInActivity(item, itemMeta[item.code], sectionCfg.activityId)) return;
    const addQty = Math.max(0.001, Math.round(qty * 1000) / 1000);
    const meta = itemMeta[item.code];
    const altUnits = getEffectiveAltUnits(item, meta);
    const pickedAlt = forcedAlt ?? altUnits.find((u) => u.isDefaultSale);
    const targetUnit = pickedAlt ? pickedAlt.name : item.unit;
    const targetFactor = pickedAlt ? pickedAlt.factor : 1;
    const tieredBasePrice = computeTierUnitPrice(item, meta, effPriceTier);
    const targetPrice = pickedAlt ? pickedAlt.price : tieredBasePrice;

    const avail = itemWarehouseBalance(entries, scopedItems, warehouses, item.code, activeShift.warehouseId);
    const allowZero = sectionCfg.pos.allowZeroStockSale;
    if (!allowZero && avail < addQty * targetFactor) {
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
        if (!allowZero && nextBase > avail + 0.0001) { toast("warn", "تجاوز الرصيد المتاح", `المتاح: ${avail} ${item.unit}`); return prev; }
        return prev.map((r) => r.itemCode === item.code && r.unit === targetUnit && r.unitFactor === targetFactor ? { ...r, quantity: round2(r.quantity + addQty), available: avail } : r);
      }
      if (!allowZero && usedOther + addQty * targetFactor > avail + 0.0001) { toast("warn", "تجاوز الرصيد المتاح", `المتاح: ${avail} ${item.unit}`); return prev; }
      return [...prev, { itemCode: item.code, name: item.name, unit: targetUnit, unitFactor: targetFactor, unitPrice: targetPrice, quantity: addQty, lineDiscount: 0, available: avail }];
    });
  }, [activeShift, effPriceTier, entries, itemMeta, scopedItems, sectionCfg.activityId, sectionCfg.pos.allowZeroStockSale, setCart, toast, warehouses]);

  const handleVoiceCommand = useCallback((transcript: string) => {
    const raw = transcript.trim();
    if (!raw) return;
    const parsed = parseVoiceItemCommand(raw, scopedItems);
    if (parsed.item) {
      if (!activeShift) return;
      const altUnits = getEffectiveAltUnits(parsed.item, itemMeta[parsed.item.code]);
      const pickedAlt = altUnits.find((u) => u.isDefaultSale);
      const factor = pickedAlt ? pickedAlt.factor : 1;
      const avail = itemWarehouseBalance(entries, scopedItems, warehouses, parsed.item.code, activeShift.warehouseId);
      const usedInCart = cart
        .filter((r) => r.itemCode === parsed.item!.code)
        .reduce((s, r) => s + r.quantity * r.unitFactor, 0);
      addToCart(parsed.item.code, undefined, parsed.quantity);
      if (sectionCfg.pos.allowZeroStockSale || usedInCart + parsed.quantity * factor <= avail + 0.0001) {
        setQuery("");
        toast("success", `أُضيف ${parsed.item.name} بالصوت`, `الكمية: ${parsed.quantity}`);
      }
      return;
    }
    setQuery(parsed.queryText || raw);
    toast("info", "تم تحويل الصوت إلى بحث", `المسموع: «${raw}»`);
  }, [activeShift, addToCart, cart, entries, itemMeta, scopedItems, sectionCfg.pos.allowZeroStockSale, toast, warehouses]);

  const handleBarcodeSubmit = useCallback((raw: string) => {
    const code = raw.trim();
    if (!code) return;
    if (businessProfile.features.scaleBarcode) {
      const parsed = parseScaleBarcode(code);
      if (parsed) {
        const matched = scopedItems.find((it) => {
          if (it.active === false) return false;
          const cleanCode = it.code.replace(/\D/g, "").replace(/^0+/, "");
          const cleanBar = (it.barcode || "").replace(/\D/g, "").replace(/^0+/, "");
          return it.code === parsed.pluCode || it.code === parsed.pluRaw || cleanCode === parsed.pluCode || cleanBar === parsed.pluCode || (it.barcode && it.barcode.endsWith(parsed.pluRaw));
        });
        if (matched) {
          const qty = parsed.mode === "weight"
            ? parsed.value
            : computeWeightFromAmount(parsed.value, matched.price);
          if (qty > 0) {
            addToCart(matched.code, undefined, qty);
            setQuery("");
            toast(
              "success",
              `تمت قراءة باركود الميزان (${matched.name})`,
              parsed.mode === "weight" ? `الوزن: ${qty} كجم` : `المبلغ: ${parsed.value} ← ${qty} ${matched.unit}`,
            );
            return;
          }
        }
      }
    }
    const hit = findItemByBarcodeOrUnit(scopedItems, itemMeta, code);
    if (hit) {
      addToCart(hit.item.code, hit.altUnit);
      setQuery("");
      if (hit.altUnit) toast("info", "تمت إضافة الوحدة", `${hit.item.name} — ${hit.altUnit.name}`);
      return;
    }
    // باركود غير مسجل ضمن هذا النشاط → فتح فورم إضافة صنف سريع مباشرة
    toast("info", "باركود غير مسجل في هذا النشاط", "يمكنك إضافة الصنف الآن دون مغادرة الكاشير.");
    openModal({
      kind: "quick-item",
      initialBarcode: code,
      onCreated: (createdCode) => {
        setQuery("");
        toast("success", "أُضيف الصنف الجديد", `الرمز ${createdCode} — خاص بنشاط «${sectionCfg.activityName}».`);
      },
    });
  }, [addToCart, businessProfile.features.scaleBarcode, itemMeta, openModal, scopedItems, sectionCfg.activityName, toast]);

  const updateRow = (idx: number, patch: Partial<CartRow>) => {
    setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const subtotal = round2(cart.reduce((s, r) => s + r.quantity * r.unitPrice, 0));
  const lineDiscTotal = round2(cart.reduce((s, r) => s + (r.lineDiscount || 0), 0));
  const discVal = Math.max(0, round2(Number(discount) || 0));
  const evaluatedPromos = useMemo(
    () =>
      evaluateCartPromotions(
        cart.map((r) => ({
          itemCode: r.itemCode,
          category: itemMeta[r.itemCode]?.category,
          quantity: r.quantity,
          unitPrice: r.unitPrice,
        })),
        retailCycle.promos,
        saleDate,
      ),
    [cart, itemMeta, retailCycle.promos, saleDate],
  );
  const promoDiscount = evaluatedPromos.totalDiscount;
  const bonusBaseQtyByIdx = useMemo(
    () => cart.map((r, idx) => round2((evaluatedPromos.freeQtyByLine[idx] ?? 0) * r.unitFactor)),
    [cart, evaluatedPromos.freeQtyByLine],
  );
  const selectedLoyaltyAcc = partyId ? retailCycle.loyaltyAccounts[partyId] : undefined;
  const maxLoyaltyDisc = round2(Math.max(0, subtotal - lineDiscTotal - discVal - promoDiscount));
  const loyaltyRedeem = useMemo(
    () =>
      computeLoyaltyRedemption(
        selectedLoyaltyAcc,
        Number(redeemPointsInput) || 0,
        maxLoyaltyDisc,
        retailCycle.loyaltyConfig,
      ),
    [maxLoyaltyDisc, redeemPointsInput, retailCycle.loyaltyConfig, selectedLoyaltyAcc],
  );
  const effectiveInvoiceDisc = useMemo(
    () => round2(discVal + promoDiscount + loyaltyRedeem.discountAmount),
    [discVal, loyaltyRedeem.discountAmount, promoDiscount],
  );
  const fefoByIdx = useMemo(() => {
    const whId = activeShift?.warehouseId ?? "";
    return cart.map((r, idx) =>
      allocateFefoBatches(
        retailCycle.batches,
        r.itemCode,
        whId,
        round2(r.quantity * r.unitFactor + (bonusBaseQtyByIdx[idx] ?? 0)),
        saleDate,
        { allowExpired: allowExpiredSale },
      ),
    );
  }, [activeShift?.warehouseId, allowExpiredSale, bonusBaseQtyByIdx, cart, retailCycle.batches, saleDate]);
  const fefoCostByIdx = useMemo(
    () =>
      cart.map((r, idx) => {
        const it = items.find((i) => i.code === r.itemCode);
        return computeFefoCost(fefoByIdx[idx], it?.cost ?? 0);
      }),
    [cart, fefoByIdx, items],
  );
  const hasExpiredBlock = fefoByIdx.some((f) => f.blockedByExpiry);
  const tradeInVal = isTechSerialSector ? Math.max(0, round2(Number(tradeInAmount) || 0)) : 0;
  const exchangeVal = isFashionSector ? Math.max(0, round2(Number(exchangeCredit) || 0)) : 0;
  const exNet = computePosExchangeNet({
    saleSubtotal: subtotal - lineDiscTotal,
    exchangeCredit: exchangeVal + tradeInVal,
    discount: effectiveInvoiceDisc,
    taxRate: Number(taxRate) || 0,
  });
  const taxable = exNet.taxable;
  const taxPct = Math.max(0, Math.min(100, Number(taxRate) || 0));
  const taxAmount = exNet.taxAmount;
  const total = exNet.netDue;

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
    saveParkedCarts(activeCompanyId, next, sectionCfg.activityId);
    setCart([]);
    setDiscount("0");
    toast("info", "تم تعليق الفاتورة", entry.label);
  }, [activeCompanyId, activeCustomers, cart, discount, parked, partyId, sectionCfg.activityId, setCart, taxRate, toast]);

  const resumeCart = (pk: ParkedCart) => {
    setCart(pk.items.map((x) => ({ ...x })));
    setPartyId(pk.partyId);
    setDiscount(pk.discount);
    setTaxRate(pk.taxRate);
    const next = parked.filter((p) => p.id !== pk.id);
    setParked(next);
    saveParkedCarts(activeCompanyId, next, sectionCfg.activityId);
    setShowParked(false);
    setTab("main");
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
    // إلزامية إدخال الرقم التسلسلي / IMEI للأصناف المتتبعة في قطاع التقنية والأجهزة
    if (isTechSerialSector) {
      const serialErrs = validateCartSerials(
        cart.map((r) => ({
          name: r.name,
          serialNo: r.serialNo,
          requireSerial: true,
          requireImei: businessProfile.id === "mobile_electronics" && /هاتف|جوال|موبايل|phone|iphone|samsung|redmi/i.test(r.name),
        })),
      );
      if (serialErrs.length > 0) {
        setErrors(serialErrs);
        return;
      }
    }
    // احترام قاعدة البيع بأقل من التكلفة من الإعدادات
    if (printPrefs.belowCostRule !== "none") {
      const below = cart.find((r) => {
        const it = scopedItems.find((i) => i.code === r.itemCode);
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

    const expiredIdx = fefoByIdx.findIndex((f) => f.blockedByExpiry);
    if (expiredIdx >= 0 && !allowExpiredSale) {
      const blockedRow = cart[expiredIdx];
      setErrors([`الصنف «${blockedRow?.name ?? ""}» متاح منه دفعات منتهية الصلاحية فقط (${fefoByIdx[expiredIdx].expiredOnlyQty}). لا يمكن البيع إلا بعد تفعيل «تجاوز الصلاحية» أو شطب التالف.`]);
      return;
    }
    if ((Number(redeemPointsInput) || 0) > 0 && loyaltyRedeem.error) {
      setErrors([loyaltyRedeem.error]);
      return;
    }

    // التحقق من المدفوع وسقف المديونية للعميل عند البيع الآجل
    const rawCreditPaid = paymentMode === "credit" ? (paidInput.trim() === "" ? 0 : Number(paidInput)) : 0;
    if (paymentMode === "credit" && (!Number.isFinite(rawCreditPaid) || rawCreditPaid < 0)) {
      setErrors(["المبلغ المدفوع يجب أن يكون صفراً أو أكبر."]);
      return;
    }
    const creditPaidAmt = paymentMode === "credit" ? round2(rawCreditPaid) : 0;
    if (paymentMode === "credit" && creditPaidAmt > total + 0.005) {
      setErrors([`المبلغ المدفوع (${money(creditPaidAmt)}) لا يمكن أن يتجاوز إجمالي الفاتورة (${money(total)}).`]);
      return;
    }
    const creditPortion = paymentMode === "credit" ? round2(Math.max(0, total - creditPaidAmt)) : 0;
    if (creditPortion > 0 && partyId) {
      const custObj = parties.find((p) => p.id === partyId);
      const curBal = custBalances.get(partyId) ?? 0;
      if (custObj?.limit && custObj.limit > 0 && curBal + creditPortion > custObj.limit && !overrideLimit) {
        setErrors([`تجاوز سقف المديونية للعميل «${custObj.name}» (${money(curBal + creditPortion)} > ${money(custObj.limit)}). فعّل خيار التجاوز أو ارفع المدفوع.`]);
        return;
      }
    }

    // توزيع النقدي تلقائياً على صناديق الفئات (مع إنشاء صندوق باسم الفئة تلقائياً إذا لم يوجد)
    const cashTarget = paymentMode === "cash" ? total : creditPaidAmt;
    let cashAllocations: { acc: string; dr: number; memo?: string }[] | undefined;
    const allocatedFundNames: string[] = [];

    if (cashTarget > 0) {
      const simulatedAccounts: Account[] = [...accounts];
      const nextFundMap: Record<string, string> = { ...categoryFundMap };
      const accountsToAdd: Account[] = [];
      let mapChanged = false;

      const weights = cart.map((row) => {
        const cat = (itemMeta[row.itemCode]?.category ?? "").trim() || "عام";
        let fund = findExistingCategoryFund(cat, simulatedAccounts, nextFundMap, company.baseCurrency);
        if (!fund) {
          const code = nextCashAccountCode(simulatedAccounts);
          fund = {
            code,
            name: defaultFundName(cat),
            type: "asset",
            parent: "11",
            leaf: true,
            role: "cash",
            cur: company.baseCurrency,
            active: true,
          };
          simulatedAccounts.push(fund);
          accountsToAdd.push(fund);
          nextFundMap[cat] = code;
          mapChanged = true;
        } else if (nextFundMap[cat] !== fund.code) {
          nextFundMap[cat] = fund.code;
          mapChanged = true;
        }
        const net = Math.max(0, round2(row.quantity * row.unitPrice - (row.lineDiscount || 0)));
        return { key: fund.code, weight: net };
      });

      if (accountsToAdd.length > 0) {
        addAccountsBatch(accountsToAdd);
      }
      if (mapChanged) {
        saveCategoryFunds(activeCompanyId, nextFundMap, sectionCfg.activityId);
        setCategoryFundMap(nextFundMap);
      }

      const distributed = allocateAmountByWeights(cashTarget, weights);
      if (distributed.length > 0) {
        cashAllocations = distributed.map((d) => {
          const accObj = simulatedAccounts.find((a) => a.code === d.key);
          const label = accObj?.name ?? d.key;
          if (!allocatedFundNames.includes(label)) allocatedFundNames.push(label);
          return { acc: d.key, dr: d.amount, memo: `تحصيل نقدي – ${label}` };
        });
      }
    }

    const contextSummary = buildReceiptContextSummary({
      sectionName: sectionCfg.pos.receiptBadge,
      orderType: effOrderType,
      orderRef: effOrderRef,
      priceTier: effPriceTier,
    });
    const cust = parties.find((p) => p.id === partyId);
    const allAllocations: FefoAllocationItem[] = fefoByIdx.flatMap((f) => f.allocations);
    const shouldUpdateLoyalty = Boolean(partyId && retailCycle.loyaltyConfig.enabled);
    const needsRetailCommit = allAllocations.length > 0 || shouldUpdateLoyalty;
    let posOpKey: string | undefined;
    let retailPayload: PosPendingRetailPayload | undefined;

    if (needsRetailCommit) {
      const preLoad = loadRetailCycleStateSafe(activeCompanyId);
      if (preLoad.status === "corrupt_blocked") {
        setErrors(["سجل الدفعات/الولاء المحلي تالف؛ تم إيقاف ترحيل الفاتورة لحماية البيانات القديمة. افتح شاشة التجزئة للاستعادة أولاً."]);
        return;
      }
      const uniqueSaleId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().slice(0, 12)
          : `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      posOpKey = makeOpKey("pos", "sale", uniqueSaleId);
      retailPayload = {
        opKey: posOpKey,
        allocations: allAllocations,
        ...(shouldUpdateLoyalty
          ? {
              loyalty: {
                partyId,
                partyName: cust?.name ?? partyId,
                date: saleDate,
                netSaleAmount: total,
                redeemedPoints: loyaltyRedeem.pointsToRedeem,
                redeemedDiscount: loyaltyRedeem.discountAmount,
                config: preLoad.state.loyaltyConfig,
              },
            }
          : {}),
      };
      const intentCreatedAt = new Date().toISOString();
      retailPayload.opCreatedAt = intentCreatedAt;
      const intentSaved = upsertPendingOp<PosPendingRetailPayload>(activeCompanyId, {
        opKey: posOpKey,
        module: "pos",
        kind: "sale",
        label: `فاتورة نقطة بيع${cust ? ` — ${cust.name}` : ""}`,
        amount: total,
        createdAt: intentCreatedAt,
        status: "pending",
        payload: retailPayload,
      });
      if (!intentSaved) {
        setErrors(["تعذر تسجيل حالة العملية المعلّقة محلياً — لم يتم ترحيل الفاتورة لحماية تطابق الدفعات والولاء."]);
        return;
      }
    }

    const res = checkoutPos({
      shiftId: activeShift?.id,
      ...(posOpKey ? { opKey: posOpKey } : {}),
      cart: cart.map((r, idx) => ({
        itemCode: r.itemCode,
        quantity: round2(r.quantity * r.unitFactor),
        bonusFreeQty: bonusBaseQtyByIdx[idx] || undefined,
        exactCostTotal: fefoCostByIdx[idx],
        batchAllocations: fefoByIdx[idx]?.allocations.map(({ batchId, batchNo, qty, unitCost }) => ({
          batchId,
          batchNo,
          qty,
          unitCost,
        })),
        unitPrice: r.unitPrice,
        lineDiscount: r.lineDiscount,
        displayUnit: r.unit,
        unitFactor: r.unitFactor,
        displayQty: r.quantity,
      })),
      discount: effectiveInvoiceDisc,
      taxRate: taxPct,
      paymentMode,
      settlementAccount: cashAllocations?.[0]?.acc ?? activeShift?.cashAccount,
      paidAmount: paymentMode === "credit" ? creditPaidAmt : undefined,
      cashAllocations,
      partyId: paymentMode === "credit" ? partyId : undefined,
      date: saleDate,
      allowZeroStock: sectionCfg.pos.allowZeroStockSale,
      contextDesc: contextSummary,
    });
    if (!res.ok || !res.entry) {
      if (posOpKey) removePendingOp(activeCompanyId, posOpKey);
      setErrors([res.error ?? "تعذر إتمام البيع."]);
      return;
    }
    setErrors([]);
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

    const finalPaid = res.paidAmount ?? (paymentMode === "cash" ? total : creditPaidAmt);
    const finalDue = res.dueAmount ?? (paymentMode === "credit" ? creditPortion : 0);

    const savedRec: SavedPosReceipt = {
      entryId: res.entry.id,
      entryNo: res.entry.no,
      date: res.entry.date,
      timestamp: new Date().toLocaleTimeString("ar-YE", { hour: "2-digit", minute: "2-digit" }),
      customerName: cust?.name ?? "عميل نقدي",
      customerPhone: cust?.phone,
      paymentSummary: paymentMode === "cash" ? "نقدي" : "آجل",
      subtotal: res.subtotal ?? subtotal,
      discount: res.discount ?? round2(effectiveInvoiceDisc + lineDiscTotal),
      taxAmount: res.taxAmount ?? taxAmount,
      taxRate: taxPct,
      total: res.total ?? total,
      paidAmount: paymentMode === "credit" ? finalPaid : 0,
      changeDue: paymentMode === "credit" ? finalDue : 0,
      creditAmount: paymentMode === "credit" ? finalDue : undefined,
      tlvQr,
      contextSummary: contextSummary || undefined,
      orderNote: [
        effCartNote.trim(),
        promoDiscount > 0 ? `خصم عروض تلقائي: −${money(promoDiscount)}` : "",
        evaluatedPromos.totalBonusFreeQty > 0 ? `بونص مجاني مخصوم من المخزون: ${evaluatedPromos.totalBonusFreeQty}` : "",
        loyaltyRedeem.pointsToRedeem > 0 ? `استبدال ${loyaltyRedeem.pointsToRedeem} نقطة ولاء (−${money(loyaltyRedeem.discountAmount)})` : "",
      ].filter(Boolean).join(" • ") || undefined,
      safetyWarnings: isAgriOrExpirySector
        ? findAgriSafetyWarnings(cart, loadAgriState(activeCompanyId).products).map((w) => w.text)
        : undefined,
      items: cart.map((c) => ({
        itemCode: c.itemCode, name: c.name, unit: c.unit, quantity: c.quantity, unitPrice: c.unitPrice,
        lineTotal: round2(c.quantity * c.unitPrice - c.lineDiscount),
        serialNo: c.serialNo?.trim() || undefined,
      })),
    };
    // في البيع النقدي لا نفتح نافذة الفاتورة تلقائياً — تُضاف للحركة اليومية بالأسفل وتبقى متاحة عبر F8 أو «آخر إيصال»
    if (paymentMode !== "cash") {
      setReceipt(savedRec);
    }
      if (res.entry) {
        // خصم مكونات الوجبات تلقائياً من المخزون عند البيع في المطاعم والمقاهي (إن وُجدت وصفة BOM)
        if (isHospitalitySector) {
          const ingredients = computeRecipeIngredientsForSale(
            cart.map((r) => ({ itemCode: r.itemCode, quantity: round2(r.quantity * r.unitFactor) })),
            boms,
            items,
          );
          const bomEntry = buildRecipeDeductionEntry({
            date: saleDate,
            entryNo: res.entry.no,
            ingredients,
            cur: company.baseCurrency,
            rate: 1,
          });
          if (bomEntry) submitEntry(bomEntry, "post");
        }
        // إرسال تلقائي لتذكرة المطبخ الحية (KDS) في قطاع المطاعم والكافيهات
        if (isHospitalitySector) {
          const hState = loadHospitalityState(activeCompanyId);
          const kdsTicket = buildPosKdsTicket({
            entryNo: savedRec.entryNo,
            contextSummary: savedRec.contextSummary,
            customerName: savedRec.customerName,
            orderNote: savedRec.orderNote,
            total: savedRec.total,
            timestamp: savedRec.timestamp,
            items: savedRec.items,
          });
          saveHospitalityState(activeCompanyId, { ...hState, kdsTickets: [kdsTicket, ...hState.kdsTickets] });
        }
        // خصم تلقائي من رصيد المتغير (مقاس × لون) + إعادة القطعة المستبدلة للمخزون في قطاع الأزياء
        if (isFashionSector && (cart.some((r) => r.variantId || r.variantBarcode) || (exchangeVal > 0 && exchangeLabel.trim()))) {
          const fState = loadFashionState(activeCompanyId);
          let nextVariants = fState.variants;
          if (cart.some((r) => r.variantId || r.variantBarcode)) {
            nextVariants = deductSoldFashionVariants(nextVariants, cart).nextVariants;
          }
          if (exchangeVal > 0 && exchangeLabel.trim()) {
            const exRes = restockExchangedFashionVariant(nextVariants, exchangeLabel);
            nextVariants = exRes.nextVariants;
          }
          saveFashionState(activeCompanyId, { ...fState, variants: nextVariants });
        }
        // تسجيل تلقائي للأجهزة المباعة بالسيريال/IMEI + إدخال المستعمل (Trade-in) في سجل الأجهزة
        if (isTechSerialSector && (cart.some((r) => (r.serialNo ?? "").trim().length > 0) || tradeInVal > 0)) {
          const tState = loadTechState(activeCompanyId);
          const addedDevices = buildSoldTechDeviceRecords(cart, tState.devices, {
            saleDate,
            entryNo: res.entry.no,
            customerName: cust?.name ?? "عميل نقدي",
            customerPhone: cust?.phone,
          });
          const tradeInRec = tradeInVal > 0
            ? buildTradeInUsedDeviceRecord({
                deviceLabel: tradeInDevice.trim() || "جهاز مستعمل",
                serialOrImei: tradeInSerial.trim(),
                tradeInValue: tradeInVal,
                sellerName: cust?.name ?? "عميل نقدي",
                sellerPhone: cust?.phone,
                invoiceNo: res.entry.no,
              })
            : null;
          const allNew = [...(tradeInRec ? [tradeInRec] : []), ...addedDevices];
          if (allNew.length > 0) {
            saveTechState(activeCompanyId, { ...tState, devices: [...allNew, ...tState.devices] });
          }
        }
        // إنشاء تلقائي لسجل الضمان والتوصيل للأجهزة الكهربائية في قطاع الأثاث والأجهزة
        if (isFurnitureSector) {
          const addedApps = buildSoldApplianceWarrantyRecords(cart, {
            saleDate,
            entryNo: res.entry.no,
            customerName: cust?.name ?? "عميل نقدي",
            customerPhone: cust?.phone,
            currency: company.baseCurrency,
          });
          if (addedApps.length > 0) {
            const frState = loadFurnitureState(activeCompanyId);
            saveFurnitureState(activeCompanyId, { ...frState, appliances: [...addedApps, ...frState.appliances] });
          }
        }
        // قيد مقاصة استبدال مستعمل (Trade-in)
        if (tradeInVal > 0) {
          const tiEntry = buildPosTradeInEntry({
            date: saleDate,
            invoiceNo: res.entry.no,
            deviceLabel: tradeInDevice.trim() || "جهاز مستعمل",
            serialOrImei: tradeInSerial.trim(),
            tradeInValue: tradeInVal,
            cur: company.baseCurrency,
            rate: 1,
          });
          if (tiEntry) submitEntry(tiEntry, "post");
        }
        if (needsRetailCommit && posOpKey && retailPayload) {
          const finalPayload: PosPendingRetailPayload = {
            ...retailPayload,
            ...(retailPayload.loyalty
              ? {
                  loyalty: {
                    ...retailPayload.loyalty,
                    netSaleAmount: res.total ?? total,
                    entryNo: res.entry.no,
                  },
                }
              : {}),
          };
          const finalCreatedAt = retailPayload.opCreatedAt ?? new Date().toISOString();
          finalPayload.opCreatedAt = finalCreatedAt;
          upsertPendingOp<PosPendingRetailPayload>(activeCompanyId, {
            opKey: posOpKey,
            module: "pos",
            kind: "sale",
            label: `فاتورة نقطة بيع #${res.entry.no}${cust ? ` — ${cust.name}` : ""}`,
            amount: res.total ?? total,
            createdAt: finalCreatedAt,
            status: "journal_posted",
            entryId: res.entry.id,
            entryNo: res.entry.no,
            payload: finalPayload,
          });
          const commitRes = commitPosRetailCycleWithOpKey(activeCompanyId, finalPayload);
          if (commitRes.ok) {
            if (commitRes.state) setRetailCycle(commitRes.state);
            const cleaned = removePendingOp(activeCompanyId, posOpKey);
            refreshPendingPosOps();
            if (!cleaned) {
              toast("warn", `تم ترحيل الفاتورة #${res.entry.no} وحفظ الدفعات`, "تعذر حذف سجل المتابعة المعلّق — لن يتكرر الخصم عند المصالحة.");
            }
            if (commitRes.earnedPoints > 0 && cust) {
              toast("info", `تم إضافة ${commitRes.earnedPoints} نقطة ولاء`, `للعميل «${cust.name}»`);
            }
          } else {
            refreshPendingPosOps();
            toast(
              "error",
              `تم ترحيل الفاتورة #${res.entry.no} وحُفظت للمصالحة التلقائية`,
              commitRes.error ?? "استخدم زر «استكمال ومصالحة» بالأعلى لإتمام خصم الدفعات والولاء دون تكرار.",
            );
          }
        }
      }
      setLastReceipt(savedRec);
      saveLastPosReceipt(activeCompanyId, savedRec, sectionCfg.activityId);
      setCart([]);
      setDiscount("0");
      setRedeemPointsInput("");
      setAllowExpiredSale(false);
      setPaidInput("");
      setTradeInDevice("");
      setTradeInSerial("");
      setTradeInAmount("");
      setExchangeLabel("");
      setExchangeCredit("");
      setOverrideLimit(false);
      patchOrderCtx({ orderRef: "", cartNote: "" });
      const fundsHint = allocatedFundNames.length ? ` · ${allocatedFundNames.join("، ")}` : "";
      toast(
        "success",
        paymentMode === "cash" ? "تم تسجيل البيع النقدي في الحركة اليومية" : "تم إتمام البيع وترحيل القيد",
        `${res.entry.no} بمبلغ ${money(res.total ?? total)}${fundsHint}`,
      );
  }, [
    accounts, activeCompanyId, activeShift?.cashAccount, activeShift?.id, addAccountsBatch, allowExpiredSale, boms,
    bonusBaseQtyByIdx, businessProfile.id, cart, categoryFundMap, checkoutPos, company.baseCurrency, company.name,
    company.taxNumber, custBalances, effCartNote, effOrderRef, effPriceTier, effOrderType, effectiveInvoiceDisc,
    evaluatedPromos.totalBonusFreeQty, fefoByIdx, fefoCostByIdx, isAgriOrExpirySector, isFashionSector, isFurnitureSector, isHospitalitySector, isTechSerialSector, itemMeta, items, lineDiscTotal,
    loyaltyRedeem, money, overrideLimit,
    exchangeLabel, exchangeVal, promoDiscount, redeemPointsInput, retailCycle.loyaltyConfig.enabled,
    paidInput, parties, partyId, patchOrderCtx, paymentMode, printPrefs.belowCostRule, refreshPendingPosOps, saleDate,
    scopedItems, sectionCfg.activityId, sectionCfg.pos.allowZeroStockSale, sectionCfg.pos.receiptBadge,
    setCart, submitEntry, subtotal, taxAmount, taxPct, toast, total, tradeInDevice, tradeInSerial, tradeInVal,
  ]);

  // اختصارات الكاشير: F2 بحث، F4 تعليق، F8 إعادة طباعة، F9 إتمام البيع
  useEffect(() => {
    if (!activeShift) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        setTab("main");
        requestAnimationFrame(() => searchRef.current?.focus());
      }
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
    <div className="mx-auto max-w-[1460px] space-y-3">
      <SectionProfileBanner screen="pos" config={sectionCfg} hiddenOtherCount={hiddenOtherCount} />

      {sectionCfg.pos.posNoteBanner && (
        <div className="no-print rounded-xl border border-amber-300/70 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900">
          {sectionCfg.pos.posNoteBanner}
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">{sectionCfg.pos.pageTitle}</h1>
          {sectionCfg.pos.modeChips.slice(0, 5).map((chip) => (
            <Badge key={chip} tone="blue">{chip}</Badge>
          ))}
        </div>
        {activeShift && (
          <div className="flex flex-wrap items-center gap-1.5">
            {openShifts.length > 1 ? (
              <select
                value={activeShift.id}
                onChange={(e) => setSelectedShiftId(e.target.value)}
                aria-label="اختيار الوردية"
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
          </div>
        )}
      </header>

      <div
        role="tablist"
        aria-label="أقسام الكاشير"
        className="no-print pill-tabs grid w-full grid-cols-2 sm:inline-grid sm:w-auto sm:min-w-[340px]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "main"}
          aria-controls="pos-panel-main"
          id="pos-tab-main"
          onClick={() => setTab("main")}
          className={`inline-flex h-9 items-center justify-center gap-2 rounded-full px-4 text-xs font-bold transition-all sm:text-[13px] ${
            tab === "main"
              ? "pill-tab-active"
              : "text-sub hover:text-ink"
          }`}
        >
          <ShoppingCart size={16} />
          <span>الرئيسية</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "more"}
          aria-controls="pos-panel-more"
          id="pos-tab-more"
          onClick={() => setTab("more")}
          className={`inline-flex h-9 items-center justify-center gap-2 rounded-full px-4 text-xs font-bold transition-all sm:text-[13px] ${
            tab === "more"
              ? "pill-tab-active"
              : "text-sub hover:text-ink"
          }`}
        >
          <Layers size={16} />
          <span>الورديات والأخرى{parked.length > 0 ? ` (${parked.length})` : ""}</span>
        </button>
        {isHospitalitySector && (
          <button
            type="button"
            onClick={() => setShowKotArchive(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-bold text-navy-900 transition hover:border-blue-400"
          >
            <Printer size={14} />
            <span>أرشيف المطبخ</span>
          </button>
        )}
      </div>

      <ErrorList errors={errors} />

      {pendingPosOps.length > 0 && (
        <div
          role="alert"
          data-testid="pos-pending-ops-banner"
          className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-950"
        >
          <div className="font-extrabold">
            توجد {pendingPosOps.length} عملية بيع بانتظار استكمال تحديث الدفعات/الولاء (محمية من تكرار القيد أو الخصم)
          </div>
          <div className="space-y-1.5">
            {pendingPosOps.map((op) => {
              const matched = findMatchingEntry(entries, op);
              return (
                <div key={op.opKey} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/80 px-2.5 py-1.5">
                  <div className="min-w-0">
                    <span className="font-bold">{op.label}</span>
                    {matched && <span className="ms-2 text-[11px] text-ok">• القيد #{matched.no} مرحّل</span>}
                    {!matched && op.status === "pending" && <span className="ms-2 text-[11px] text-bad">• لم يُرحّل القيد بعد</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {matched && op.payload && (
                      <Btn size="sm" variant="primary" onClick={() => handleReconcilePosOp(op)}>
                        استكمال ومصالحة
                      </Btn>
                    )}
                    {!matched && op.status === "pending" && (
                      <Btn
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          removePendingOp(activeCompanyId, op.opKey);
                          refreshPendingPosOps();
                          toast("info", "تم حذف العملية غير المرحّلة");
                        }}
                      >
                        حذف غير المرحّلة
                      </Btn>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "main" && (
        <div role="tabpanel" id="pos-panel-main" aria-labelledby="pos-tab-main" className="space-y-4">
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
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.65fr_1fr]">
          {/* الأصناف */}
          <Panel title={`${businessProfile.labels.items} (${filteredItems.length})`} icon={<Search size={15} className="text-blue-mid" />} bodyClass="p-2.5 sm:p-3 space-y-2.5">
            <div className="space-y-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleBarcodeSubmit(query)}
                  placeholder={sectionCfg.pos.searchPlaceholder} aria-label="بحث أو باركود" className={`${inputCls} h-9 flex-1`} autoFocus />
                <VoiceInputButton
                  onText={handleVoiceCommand}
                  title="بحث أو إضافة بالصوت"
                />
                <button type="button" onClick={() => setShowScanner(true)} title="مسح الباركود" aria-label="مسح الباركود"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-surface hover:bg-surface-2"><ScanBarcode size={16} /></button>
                <button type="button" onClick={() => openModal({ kind: "quick-item", initialBarcode: query.trim(), onCreated: (code) => setQuery(code) })} title="إضافة صنف سريع" aria-label="إضافة صنف سريع"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-accent-ink hover:bg-accent-hover"><Plus size={16} /></button>
              </div>
              {sectionCfg.pos.showPriceTierSwitch && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]" aria-label="شريحة التسعير">
                  <span className="font-bold text-muted">التسعير:</span>
                  {sectionCfg.pos.priceTiers.map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => patchOrderCtx({ priceTier: tier })}
                      className={`rounded-full border px-2.5 py-0.5 font-bold transition ${
                        effPriceTier === tier
                          ? "border-accent bg-accent text-accent-ink"
                          : "border-line bg-white text-navy-800 hover:bg-surface-2"
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCart((prev) =>
                          prev.map((row) => {
                            if (row.unitFactor !== 1) return row;
                            const it = scopedItems.find((i) => i.code === row.itemCode);
                            if (!it) return row;
                            return { ...row, unitPrice: computeTierUnitPrice(it, itemMeta[it.code], effPriceTier) };
                          }),
                        );
                        toast("info", `تم تحديث أسعار السلة حسب شريحة «${effPriceTier}»`);
                      }}
                      className="rounded-full border border-blue-mid/40 bg-blue-soft px-2 py-0.5 font-bold text-blue-mid hover:bg-blue-soft/80"
                    >
                      تطبيق على السلة
                    </button>
                  )}
                </div>
              )}
              {(() => {
                const pinnedItems = quickPinnedCodes
                  .map((c) => scopedItems.find((i) => i.code === c && i.active !== false))
                  .filter((i): i is Item => Boolean(i));
                const stripItems = pinnedItems.length > 0
                  ? pinnedItems
                  : (sectionCfg.pos.showQuickStrip ? scopedItems.filter((i) => i.active !== false).slice(0, 6) : []);
                if (stripItems.length === 0) return null;
                return (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scroll-thin" aria-label="أصناف سريعة باللمس">
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/12 px-2 py-1 text-[10px] font-extrabold text-amber-700">
                      <Zap size={11} /> {sectionCfg.pos.quickStripLabel}
                    </span>
                    {stripItems.map((it) => {
                      const tiered = computeTierUnitPrice(it, itemMeta[it.code], effPriceTier);
                      return (
                        <button
                          key={it.code}
                          type="button"
                          onClick={() => addToCart(it.code)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-2/80 px-2.5 py-1 text-[11px] font-bold text-navy-900 shadow-2xs transition hover:border-accent hover:bg-accent-soft"
                        >
                          <span className="max-w-[110px] truncate">{it.name}</span>
                          <span className="num text-[10px] font-extrabold text-accent">{money(tiered)}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
              <CategoryFilterChips
                categories={categories}
                selected={activeCatFilter}
                onSelect={setCatFilter}
              />
              {isPharmacySector && (
                <PendingRxDispatchBar
                  companyId={activeCompanyId}
                  onPickDrug={(drug, note) => {
                    setQuery(drug);
                    patchOrderCtx({ cartNote: note });
                    toast("info", "تم جلب دواء الروشتة في البحث", drug);
                  }}
                />
              )}
              {isAutoSector && (
                <AutoCompatibilityBar
                  companyId={activeCompanyId}
                  money={money}
                  onPickQuery={(val) => {
                    setQuery(val);
                    toast("info", "تم جلب القطعة في البحث", val);
                  }}
                />
              )}
              {isFashionSector && (
                <FashionVariantPickerBar
                  companyId={activeCompanyId}
                  money={money}
                  onSelectVariant={(v) => {
                    const matched = scopedItems.find((i) => i.barcode === v.barcode || i.code === v.barcode || i.code === v.modelCode);
                    if (!activeShift) return;
                    if (!matched && scopedItems.length === 0) {
                      toast("warn", "لا يوجد صنف مرتبط", `أضف صنفاً بالباركود ${v.barcode} في المخزون أولاً.`);
                      return;
                    }
                    const targetCode = matched?.code ?? scopedItems[0].code;
                    setCart((prev) => {
                      const existing = prev.find((r) => r.variantId === v.id);
                      if (existing) {
                        return prev.map((r) =>
                          r.variantId === v.id ? { ...r, quantity: round2(r.quantity + 1), available: v.qty } : r,
                        );
                      }
                      return [
                        ...prev,
                        {
                          itemCode: targetCode,
                          name: `${v.modelName} (${v.size} / ${v.color})`,
                          unit: matched?.unit ?? "قطعة",
                          unitFactor: 1,
                          unitPrice: v.price,
                          quantity: 1,
                          lineDiscount: 0,
                          available: v.qty,
                          variantId: v.id,
                          variantBarcode: v.barcode,
                        },
                      ];
                    });
                    toast("success", `أُضيف متغير ${v.size}/${v.color}`, `باركود: ${v.barcode} · رصيد: ${v.qty}`);
                  }}
                />
              )}
            </div>

            <div
              data-testid="pos-items-grid"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (visibleLimit < filteredItems.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 160) {
                  setRenderLimitState({ key: filterKey, limit: Math.min(filteredItems.length, visibleLimit + 80) });
                }
              }}
              className="scroll-thin grid max-h-[545px] min-h-[260px] touch-pan-y grid-cols-2 content-start gap-1.5 overflow-y-auto overscroll-contain pe-0.5 sm:max-h-[580px] sm:grid-cols-3 lg:grid-cols-4"
            >
              {visibleItems.map((it) => {
                const avail = shiftBalances.get(it.code) ?? 0;
                const meta = itemMeta[it.code] ?? {};
                const tieredPrice = computeTierUnitPrice(it, meta, effPriceTier);
                const specBadge = sectionCfg.pos.cardSpecKey ? meta.specs?.[sectionCfg.pos.cardSpecKey] : undefined;
                const shelfBadge = sectionCfg.pos.showShelfOnCard && meta.shelfLocation ? meta.shelfLocation : undefined;
                const expiryLevel = meta.expiryDate ? classifyPosExpiryDays(meta.expiryDate, localISODate()) : "ok";
                const expiryBadge =
                  sectionCfg.pos.showExpiryWarning && meta.expiryDate
                    ? expiryLevel === "expired"
                      ? `منتهي! ${fmtDate(meta.expiryDate)}`
                      : expiryLevel === "soon"
                        ? `قريب: ${fmtDate(meta.expiryDate)}`
                        : fmtDate(meta.expiryDate)
                    : undefined;
                const altUnitsCount = sectionCfg.pos.showAltUnitsHint ? getEffectiveAltUnits(it, meta).length : 0;
                return (
                  <PosItemCard
                    key={it.code}
                    item={it}
                    avail={avail}
                    priceLabel={money(tieredPrice)}
                    imageDataUrl={meta.imageDataUrl}
                    specBadge={specBadge}
                    shelfBadge={shelfBadge}
                    expiryBadge={expiryBadge}
                    altUnitsCount={altUnitsCount}
                    allowZeroStock={sectionCfg.pos.allowZeroStockSale}
                    onAdd={() => addToCart(it.code)}
                    onLongPressEdit={() => setEditingItem({ item: { ...it }, meta: { ...meta } })}
                  />
                );
              })}
              {filteredItems.length === 0 && (
                <div className="col-span-full space-y-2 rounded-lg border border-dashed border-line p-8 text-center text-xs text-muted">
                  {scopedItems.length === 0 ? (
                    <>
                      <div className="font-bold text-navy-900">لا توجد {businessProfile.labels.items} مسجلة لنشاط «{sectionCfg.activityName}» بعد</div>
                      <div>أصناف الأنشطة الأخرى معزولة تماماً ولا تظهر هنا{hiddenOtherCount > 0 ? ` (${hiddenOtherCount} صنف مخفي من أنشطة أخرى)` : ""}.</div>
                      <div className="pt-1">
                        <Btn size="sm" variant="primary" onClick={() => openModal({ kind: "quick-item", onCreated: (code) => setQuery(code) })}>
                          <Plus size={13} /> إضافة أول {businessProfile.labels.item} لهذا النشاط
                        </Btn>
                      </div>
                    </>
                  ) : (
                    <>لا توجد {businessProfile.labels.items} مطابقة.</>
                  )}
                </div>
              )}
            </div>
          </Panel>

          {/* السلة */}
          <Panel title="السلة" icon={<ShoppingCart size={15} className="text-blue-mid" />}
            actions={<Btn size="sm" variant="ghost" disabled={cart.length === 0} onClick={holdCart}><PauseCircle size={14} /> تعليق</Btn>}
            bodyClass="p-3 space-y-2.5">
            <div className="scroll-thin max-h-72 space-y-2 overflow-y-auto">
              {cart.map((r, idx) => {
                const it = scopedItems.find((i) => i.code === r.itemCode);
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
                        <button type="button" onClick={() => updateRow(idx, { quantity: Math.max(0.01, round2(r.quantity - (sectionCfg.pos.allowDecimalQty ? Number(sectionCfg.pos.qtyStep) || 0.5 : 1))) })} className="grid h-7 w-6 place-items-center rounded border border-line"><Minus size={11} /></button>
                        <input type="number" step={sectionCfg.pos.qtyStep} min="0.01" aria-label={sectionCfg.pos.qtyLabel} title={sectionCfg.pos.qtyLabel} value={r.quantity}
                          onChange={(e) => updateRow(idx, { quantity: Math.max(0.01, Number(e.target.value) || 0) })}
                          className="num h-7 w-full rounded border border-line px-1 text-center text-xs font-bold" />
                        <button type="button" onClick={() => updateRow(idx, { quantity: round2(r.quantity + (sectionCfg.pos.allowDecimalQty ? Number(sectionCfg.pos.qtyStep) || 0.5 : 1)) })} className="grid h-7 w-6 place-items-center rounded border border-line"><Plus size={11} /></button>
                      </div>
                      <input type="number" step="any" min="0" aria-label="السعر" title="سعر الوحدة" value={r.unitPrice}
                        onChange={(e) => updateRow(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                        className="num h-7 rounded border border-line px-1.5 text-xs" />
                      <input type="number" step="any" min="0" aria-label="خصم السطر" title="خصم السطر" value={r.lineDiscount || ""} placeholder="خصم"
                        onChange={(e) => updateRow(idx, { lineDiscount: Math.max(0, Number(e.target.value) || 0) })}
                        className="num h-7 rounded border border-line px-1.5 text-xs" />
                      {altUnits.length > 0 && it ? (
                        <select value={r.unit} onChange={(e) => {
                          if (e.target.value === it.unit) updateRow(idx, { unit: it.unit, unitFactor: 1, unitPrice: computeTierUnitPrice(it, itemMeta[it.code], effPriceTier) });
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
                    {sectionCfg.pos.showAmountToQtyCalc && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (amountCalcIdx === idx) {
                              setAmountCalcIdx(null);
                              setAmountCalcVal("");
                            } else {
                              setAmountCalcIdx(idx);
                              setAmountCalcVal(String(round2(r.quantity * r.unitPrice)));
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-accent hover:border-accent"
                        >
                          <Calculator size={11} /> مبلغ ← وزن
                        </button>
                        {amountCalcIdx === idx && (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="1"
                              value={amountCalcVal}
                              onChange={(e) => setAmountCalcVal(e.target.value)}
                              placeholder="المبلغ"
                              aria-label="المبلغ لحساب الوزن"
                              className="num h-6 w-20 rounded border border-accent bg-surface px-1.5 text-[11px] font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const w = computeWeightFromAmount(Number(amountCalcVal) || 0, r.unitPrice);
                                if (w > 0) {
                                  updateRow(idx, { quantity: w });
                                  toast("info", "تم ضبط الوزن حسب المبلغ", `${amountCalcVal} ← ${w} ${r.unit}`);
                                }
                                setAmountCalcIdx(null);
                                setAmountCalcVal("");
                              }}
                              className="h-6 rounded bg-accent px-2 text-[10px] font-bold text-white"
                            >
                              تطبيق
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {businessProfile.features.scaleBarcode && (
                      <ScaleGramQuickButtons
                        unitPrice={r.unitPrice}
                        money={money}
                        onSetWeight={(kg) => updateRow(idx, { quantity: kg })}
                      />
                    )}
                    {showSerialInput && (
                      <input
                        value={r.serialNo ?? ""}
                        onChange={(e) => updateRow(idx, { serialNo: e.target.value })}
                        placeholder={isTechSerialSector ? "أدخل IMEI / الرقم التسلسلي (إلزامي قبل الدفع)" : "الرقم التسلسلي / ضمان الجهاز (اختياري)"}
                        dir="ltr"
                        className="h-7 w-full rounded border border-amber-300 bg-amber-50/70 px-2 font-mono text-[11px] font-bold text-slate-900 placeholder:text-right placeholder:font-sans placeholder:font-normal"
                      />
                    )}
                    {isAgriOrExpirySector && (() => {
                      const alert = getAgriSafetyAlert(itemMeta[r.itemCode], saleDate);
                      if (!alert) return null;
                      return (
                        <div className={`rounded px-2 py-1 text-[10.5px] font-bold ${alert.level === "danger" ? "bg-bad-soft text-bad" : "bg-amber-50 text-amber-900 border border-amber-200"}`}>
                          {alert.title} — {alert.detail}
                        </div>
                      );
                    })()}
                    {(() => {
                      const promoHit = evaluatedPromos.appliedLines.find((p) => p.lineIndex === idx);
                      const fefo = fefoByIdx[idx];
                      if (!promoHit && (!fefo || (fefo.allocations.length === 0 && !fefo.blockedByExpiry))) return null;
                      return (
                        <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-bold">
                          {promoHit && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 border border-emerald-200">
                              عرض: {promoHit.promoName} ({promoHit.bonusFreeQty > 0 ? `+${promoHit.bonusFreeQty} مجاناً` : `−${money(promoHit.discount)}`})
                            </span>
                          )}
                          {fefo?.blockedByExpiry && (
                            <span className="rounded bg-bad-soft px-1.5 py-0.5 text-bad">
                              دفعة منتهية الصلاحية ({fefo.expiredOnlyQty})
                            </span>
                          )}
                          {fefo && !fefo.blockedByExpiry && fefo.allocations.length > 0 && (
                            <span className="rounded bg-blue-soft/60 px-1.5 py-0.5 text-blue-mid">
                              FEFO: {fefo.allocations.map((a) => `${a.batchNo}${a.expiryDate ? ` (${a.expiryDate})` : ""}`).join("، ")}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
              {cart.length === 0 && <div className="rounded-lg border border-dashed border-line p-5 text-center text-xs text-muted">السلة فارغة</div>}
            </div>

            {(sectionCfg.pos.showOrderTypeToggle || sectionCfg.pos.showOrderRefInput || sectionCfg.pos.showCartNote) && (
              <div className="space-y-2 rounded-lg border border-blue-mid/20 bg-blue-soft/25 p-2.5 text-xs">
                {sectionCfg.pos.showOrderTypeToggle && (
                  <div className="flex flex-wrap gap-1">
                    {sectionCfg.pos.orderTypes.map((ot) => (
                      <button
                        key={ot}
                        type="button"
                        onClick={() => patchOrderCtx({ orderType: ot })}
                        className={`rounded-md border px-2 py-1 text-[11px] font-bold transition ${
                          effOrderType === ot
                            ? "border-accent bg-accent text-accent-ink"
                            : "border-line bg-white text-navy-800 hover:bg-surface-2"
                        }`}
                      >
                        {ot}
                      </button>
                    ))}
                  </div>
                )}
                {sectionCfg.pos.showOrderRefInput && (
                  <Field label={sectionCfg.pos.orderRefLabel}>
                    <input
                      value={effOrderRef}
                      onChange={(e) => patchOrderCtx({ orderRef: e.target.value })}
                      placeholder={sectionCfg.pos.orderRefPlaceholder}
                      className={`${inputCls} h-8 text-xs`}
                    />
                  </Field>
                )}
                {sectionCfg.pos.showCartNote && (
                  <Field label={sectionCfg.pos.cartNoteLabel}>
                    <input
                      value={effCartNote}
                      onChange={(e) => patchOrderCtx({ cartNote: e.target.value })}
                      placeholder={sectionCfg.pos.cartNotePlaceholder}
                      className={`${inputCls} h-8 text-xs`}
                    />
                  </Field>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 border-t border-line pt-2.5">
              <Field label="التاريخ"><input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className={inputCls} /></Field>
              <Field label="الدفع">
                <select value={paymentMode} onChange={(e) => {
                  const m = e.target.value as "cash" | "credit";
                  setPaymentMode(m);
                  if (m === "cash") setPaidInput("");
                }} className={inputCls}>
                  <option value="cash">نقدي</option>
                  <option value="credit">آجل</option>
                </select>
              </Field>

              {paymentMode === "credit" && (
                <>
                  <Field label={sectionCfg.pos.partyLabel} className="col-span-2">
                    <div className="flex gap-1.5">
                      <select value={partyId} onChange={(e) => { setPartyId(e.target.value); setOverrideLimit(false); }} className={inputCls}>
                        <option value="">اختر {sectionCfg.pos.partyLabel}…</option>
                        {activeCustomers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      <button type="button" title={`إضافة ${sectionCfg.pos.partyLabel} جديد`} onClick={() => openModal({ kind: "quick-account", defaultKind: "customer", onCreated: (id) => { setPartyId(id); setOverrideLimit(false); } })}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white hover:bg-surface-2"><UserPlus size={16} /></button>
                    </div>
                    {partyId && (() => {
                      const custObj = parties.find((p) => p.id === partyId);
                      const curBal = custBalances.get(partyId) ?? 0;
                      const creditAmt = round2(Math.max(0, total - Math.max(0, Number(paidInput) || 0)));
                      const isOver = Boolean(custObj?.limit && custObj.limit > 0 && curBal + creditAmt > custObj.limit);
                      return (
                        <div className={`mt-1.5 rounded-md px-2 py-1 text-[11px] font-semibold ${isOver ? "bg-bad-soft text-bad" : "bg-blue-soft/60 text-blue-mid"}`}>
                          <div>الرصيد: {money(curBal)}{custObj?.limit ? ` · السقف: ${money(custObj.limit)}` : ""}</div>
                          {isOver && (
                            <label className="mt-1 flex cursor-pointer items-center gap-1.5 text-ink">
                              <input type="checkbox" checked={overrideLimit} onChange={(e) => setOverrideLimit(e.target.checked)} />
                              تجاوز السقف
                            </label>
                          )}
                        </div>
                      );
                    })()}
                  </Field>
                  <Field label={`المدفوع (${baseSym})`} className="col-span-2">
                    <input
                      type="number"
                      min="0"
                      max={total}
                      step="any"
                      value={paidInput}
                      onChange={(e) => setPaidInput(e.target.value)}
                      placeholder="0"
                      className={`${inputCls} num font-bold`}
                    />
                  </Field>
                </>
              )}

              {paymentMode === "cash" && retailCycle.loyaltyConfig.enabled && activeCustomers.length > 0 && (
                <Field label={`${sectionCfg.pos.partyLabel} (اختياري لنقاط الولاء)`} className="col-span-2">
                  <select value={partyId} onChange={(e) => { setPartyId(e.target.value); setRedeemPointsInput(""); }} className={inputCls}>
                    <option value="">عميل نقدي بدون نقاط</option>
                    {activeCustomers.map((c) => {
                      const pts = retailCycle.loyaltyAccounts[c.id]?.pointsBalance ?? 0;
                      return <option key={c.id} value={c.id}>{c.name}{pts > 0 ? ` (${pts} نقطة)` : ""}</option>;
                    })}
                  </select>
                </Field>
              )}

              {partyId && retailCycle.loyaltyConfig.enabled && (selectedLoyaltyAcc?.pointsBalance ?? 0) > 0 && (
                <div className="col-span-2 flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px]">
                  <span className="font-bold text-emerald-800">
                    نقاط الولاء: <span className="num">{selectedLoyaltyAcc?.pointsBalance ?? 0}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      max={selectedLoyaltyAcc?.pointsBalance ?? 0}
                      value={redeemPointsInput}
                      onChange={(e) => setRedeemPointsInput(e.target.value)}
                      placeholder="استبدال"
                      aria-label="عدد نقاط الولاء للاستبدال"
                      className="num h-6 w-20 rounded border border-emerald-300 bg-white px-1.5 text-[11px] font-bold"
                    />
                    <span className="text-[10px] text-emerald-700">نقطة</span>
                  </div>
                </div>
              )}

              <Field label={`خصم (${baseSym})`}><input type="number" min="0" step="any" value={discount} onChange={(e) => setDiscount(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="ضريبة %"><input type="number" min="0" max="100" step="any" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>

            {hasExpiredBlock && (
              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-bad/30 bg-bad-soft/70 px-2.5 py-1.5 text-[11px] font-bold text-bad">
                <input type="checkbox" checked={allowExpiredSale} onChange={(e) => setAllowExpiredSale(e.target.checked)} />
                السماح بتجاوز حظر الصلاحية (توجد دفعات منتهية فقط)
              </label>
            )}

            <TradeInAndExchangeFooter
              showTradeIn={isTechSerialSector}
              showExchange={isFashionSector}
              tradeInDevice={tradeInDevice}
              setTradeInDevice={setTradeInDevice}
              tradeInSerial={tradeInSerial}
              setTradeInSerial={setTradeInSerial}
              tradeInAmount={tradeInAmount}
              setTradeInAmount={setTradeInAmount}
              exchangeLabel={exchangeLabel}
              setExchangeLabel={setExchangeLabel}
              exchangeCredit={exchangeCredit}
              setExchangeCredit={setExchangeCredit}
            />

            <div className="space-y-1 rounded-lg bg-navy-50/70 p-2.5 text-sm">
              {(discVal + lineDiscTotal) > 0 && <div className="flex justify-between text-xs text-bad"><span>الخصم:</span><b className="num">−{money(discVal + lineDiscTotal)}</b></div>}
              {promoDiscount > 0 && <div className="flex justify-between text-xs text-emerald-700"><span>خصم العروض التلقائي:</span><b className="num">−{money(promoDiscount)}</b></div>}
              {evaluatedPromos.totalBonusFreeQty > 0 && <div className="flex justify-between text-xs text-emerald-700"><span>كمية مجانية (مخصومة من المخزون والدفعات):</span><b className="num">+{evaluatedPromos.totalBonusFreeQty}</b></div>}
              {loyaltyRedeem.discountAmount > 0 && <div className="flex justify-between text-xs text-emerald-700"><span>استبدال نقاط الولاء ({loyaltyRedeem.pointsToRedeem}):</span><b className="num">−{money(loyaltyRedeem.discountAmount)}</b></div>}
              {tradeInVal > 0 && <div className="flex justify-between text-xs text-amber-700"><span>خصم مستعمل (Trade-in):</span><b className="num">−{money(tradeInVal)}</b></div>}
              {exchangeVal > 0 && <div className="flex justify-between text-xs text-purple-700"><span>قيمة الاستبدال ({exchangeLabel || "مرتجع"}):</span><b className="num">−{money(exchangeVal)}</b></div>}
              {taxAmount > 0 && <div className="flex justify-between text-xs text-muted"><span>ضريبة ({taxPct}%):</span><b className="num">{money(taxAmount)}</b></div>}
              <div className="flex justify-between text-base font-extrabold text-navy-900">
                <span>الإجمالي</span><span className="num">{money(total)}</span>
              </div>
              {exNet.refundToCustomer > 0 && (
                <div className="flex justify-between text-xs font-extrabold text-purple-700">
                  <span>المبلغ المستحق للعميل (فارق الاستبدال):</span><span className="num">{money(exNet.refundToCustomer)}</span>
                </div>
              )}
              {paymentMode === "credit" && (() => {
                const paidVal = round2(Math.max(0, Number(paidInput) || 0));
                const remVal = round2(Math.max(0, total - paidVal));
                return (
                  <>
                    <div className="flex justify-between border-t border-line pt-1 text-xs font-bold text-ok">
                      <span>المدفوع</span><span className="num">{money(paidVal)}</span>
                    </div>
                    <div className={`flex justify-between text-xs font-extrabold ${remVal > 0 ? "text-bad" : "text-ok"}`}>
                      <span>المتبقي</span><span className="num">{money(remVal)}</span>
                    </div>
                  </>
                );
              })()}
            </div>

            <Btn variant="success" size="lg" className="w-full" disabled={cart.length === 0} onClick={handleCheckout}>
              <Receipt size={17} /> {sectionCfg.pos.checkoutLabel}
            </Btn>
          </Panel>
        </div>
      )}

      {/* الحركة اليومية للمبيعات النقدية ومداخيل الصناديق */}
      <DailyCashLogPanel
        entries={entries}
        accounts={accounts}
        items={scopedItems}
        itemMeta={itemMeta}
        categoryFundMap={categoryFundMap}
        categories={categories}
        baseCurrency={company.baseCurrency}
        money={money}
        onOpenEntry={(entryId) => openModal({ kind: "entry", id: entryId })}
      />
        </div>
      )}

      {tab === "more" && (
        <div role="tabpanel" id="pos-panel-more" aria-labelledby="pos-tab-more" className="space-y-4">
          {/* أدوات الوردية والعمليات المساندة */}
          <Panel
            title={activeShift ? `إدارة الوردية والأدوات (${activeShift.id})` : "الأدوات والورديات"}
            icon={<Layers size={16} className="text-blue-mid" />}
            bodyClass="p-4 space-y-4"
          >
            {activeShift ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  <div className="rounded-lg border border-line bg-surface-2/60 p-3">
                    <div className="text-[11px] font-bold text-muted">العهدة</div>
                    <div className="num mt-1 text-sm font-extrabold text-ink">{money(activeShift.openingCash)}</div>
                  </div>
                  <div className="rounded-lg border border-line bg-surface-2/60 p-3">
                    <div className="text-[11px] font-bold text-muted">مبيعات نقدي</div>
                    <div className="num mt-1 text-sm font-extrabold text-ok">{money(activeShift.cashSales)}</div>
                  </div>
                  <div className="rounded-lg border border-line bg-surface-2/60 p-3">
                    <div className="text-[11px] font-bold text-muted">بنك / شبكة</div>
                    <div className="num mt-1 text-sm font-extrabold text-blue-mid">{money(activeShift.bankSales ?? 0)}</div>
                  </div>
                  <div className="rounded-lg border border-line bg-surface-2/60 p-3">
                    <div className="text-[11px] font-bold text-muted">مبيعات آجل</div>
                    <div className="num mt-1 text-sm font-extrabold text-ink">{money(activeShift.creditSales)}</div>
                  </div>
                  <div className="col-span-2 rounded-lg border border-accent/30 bg-blue-soft/30 p-3 sm:col-span-1">
                    <div className="text-[11px] font-bold text-muted">المتوقع بالصندوق</div>
                    <div className="num mt-1 text-sm font-extrabold text-accent">{money(activeExpectedCash)}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <Btn size="sm" variant="outline" onClick={() => setShowNewShiftModal(true)}><Plus size={13} /> وردية إضافية</Btn>
                  <Btn size="sm" variant="outline" onClick={() => { setMovementKind("in"); setMovementCounterAcc("1102"); setMovementAmt(""); setMovementReason(""); }}><ArrowDownCircle size={14} className="text-ok" /> تغذية الصندوق</Btn>
                  <Btn size="sm" variant="outline" onClick={() => { setMovementKind("out"); setMovementCounterAcc("5208"); setMovementAmt(""); setMovementReason(""); }}><ArrowUpCircle size={14} className="text-bad" /> سحب نقدي</Btn>
                  <Btn size="sm" variant="outline" onClick={() => setReportShift(activeShift)}><FileText size={14} /> تقرير X</Btn>
                  <Btn size="sm" variant="outline" onClick={() => setShowParked(true)}><PlayCircle size={14} /> الفواتير المعلّقة ({parked.length})</Btn>
                  {lastReceipt && <Btn size="sm" onClick={() => setReceipt(lastReceipt)}><Printer size={14} /> آخر إيصال</Btn>}
                  <Btn size="sm" onClick={() => openModal({ kind: "return-pre", initialOp: "salesReturn" })}><RotateCcw size={14} /> مرتجع سريع</Btn>
                  <Btn size="sm" variant="danger" onClick={() => { setCountedCash(String(activeExpectedCash)); setCloseNote(""); setClosingShift(true); }}>إغلاق الوردية</Btn>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-muted">لا توجد وردية مفتوحة حالياً. افتح وردية من التبويب الرئيسي أو استخدم الأدوات السريعة أدناه.</div>
                <div className="flex flex-wrap items-center gap-2">
                  <Btn size="sm" variant="primary" onClick={() => setTab("main")}><Store size={14} /> فتح وردية</Btn>
                  {parked.length > 0 && <Btn size="sm" variant="outline" onClick={() => setShowParked(true)}><PlayCircle size={14} /> الفواتير المعلّقة ({parked.length})</Btn>}
                  {lastReceipt && <Btn size="sm" onClick={() => setReceipt(lastReceipt)}><Printer size={14} /> آخر إيصال</Btn>}
                  <Btn size="sm" onClick={() => openModal({ kind: "return-pre", initialOp: "salesReturn" })}><RotateCcw size={14} /> مرتجع سريع</Btn>
                </div>
              </div>
            )}
          </Panel>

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
        </div>
      )}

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
                  <button type="button" onClick={() => { const n = parked.filter((x) => x.id !== pk.id); setParked(n); saveParkedCarts(activeCompanyId, n, sectionCfg.activityId); }} className="rounded p-1.5 text-bad hover:bg-bad-soft"><Trash2 size={14} /></button>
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
            <div className="flex flex-wrap gap-1">
              <Btn size="sm" onClick={() => printModal(printPrefs.paperSize !== "A4")}><Printer size={14} /> طباعة</Btn>
              {isHospitalitySector && (
                <Btn size="sm" onClick={() => setKotPayload(buildKitchenTicketPayload(receipt))}>
                  <Printer size={14} /> تذكرة مطبخ
                </Btn>
              )}
              {(businessProfile.features.hotelRoomsFolio || businessProfile.id === "hotel") && (
                <ChargeToRoomButton
                  companyId={activeCompanyId}
                  receiptNo={receipt.entryNo}
                  total={receipt.total}
                  label="خدمات نقطة البيع"
                  onCharged={(roomNo) => toast("success", `تم تحميل الإيصال على فوليو غرفة ${roomNo}`)}
                />
              )}
              <a target="_blank" rel="noopener noreferrer"
                href={buildWhatsAppUrl(receipt.customerPhone || "", `${receipt.contextSummary ? `${receipt.contextSummary}\n` : ""}فاتورة رقم ${receipt.entryNo}\n${sectionCfg.pos.partyLabel}: ${receipt.customerName}\n${receipt.items.some((x) => x.serialNo) ? `الأجهزة/السيريال:\n${receipt.items.filter((x) => x.serialNo).map((x) => `- ${x.name}: ${x.serialNo}`).join("\n")}\n` : ""}${receipt.safetyWarnings?.length ? `⚠️ تنبيه فترة الأمان:\n${receipt.safetyWarnings.map((w) => `- ${w}`).join("\n")}\n` : ""}الإجمالي: ${money(receipt.total)}${receipt.orderNote ? `\nملاحظة: ${receipt.orderNote}` : ""}\n${company.name}`, printPrefs.whatsappCountryCode)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-ok-border bg-ok-soft px-2.5 text-xs font-bold text-ok hover:bg-ok-soft">
                <Share2 size={13} /> واتساب
              </a>
            </div>
          }
          footer={<><Btn onClick={() => openModal({ kind: "entry", id: receipt.entryId })}>عرض القيد</Btn><Btn variant="primary" onClick={() => setReceipt(null)}>فاتورة جديدة</Btn></>}>
          <div className={`mx-auto space-y-2 text-xs ${printPrefs.paperSize === "58mm" ? "max-w-[210px]" : "max-w-[300px]"}`}>
            <div className="text-center font-extrabold text-navy-900">{company.name}</div>
            <div className="text-center text-muted">{company.branch} · {receipt.entryNo}</div>
            {receipt.contextSummary && (
              <div className="rounded bg-blue-soft/60 px-2 py-1 text-center text-[10.5px] font-bold text-blue-mid">
                {receipt.contextSummary}
              </div>
            )}
            <div className="flex justify-between text-[11px] font-bold text-navy-800"><span>{sectionCfg.pos.partyLabel}: {receipt.customerName}</span><span>{receipt.paymentSummary}</span></div>
            {receipt.orderNote && (
              <div className="rounded bg-slate-100 px-2 py-1 text-[10.5px] text-navy-800">{receipt.orderNote}</div>
            )}
            {receipt.safetyWarnings && receipt.safetyWarnings.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-900">
                <div>⚠️ تنبيه فترة الأمان (PHI)</div>
                {receipt.safetyWarnings.map((w, idx) => (
                  <div key={idx} className="mt-0.5 font-semibold">{w}</div>
                ))}
              </div>
            )}
            <div className="divide-y divide-line border-y border-line py-1">
              {receipt.items.map((it, i) => (
                <div key={`${it.itemCode}-${i}`} className="py-1">
                  <div className="flex justify-between">
                    <span>{it.name} × {it.quantity} {it.unit}</span>
                    <span className="num font-bold">{money(it.lineTotal)}</span>
                  </div>
                  {it.serialNo && (
                    <div className="mt-0.5 font-mono text-[10px] font-bold text-slate-600" dir="ltr">
                      IMEI/SN: {it.serialNo}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-between"><span>المجموع:</span><span className="num">{money(receipt.subtotal)}</span></div>
            {receipt.discount > 0 && <div className="flex justify-between"><span>الخصم:</span><span className="num">−{money(receipt.discount)}</span></div>}
            {receipt.taxAmount > 0 && <div className="flex justify-between"><span>ضريبة ({receipt.taxRate}%):</span><span className="num">{money(receipt.taxAmount)}</span></div>}
            <div className="flex justify-between border-t border-line pt-1 text-sm font-extrabold text-navy-900"><span>الإجمالي:</span><span className="num">{money(receipt.total)}</span></div>
            {receipt.paymentSummary === "آجل" && (
              <>
                <div className="flex justify-between font-bold text-ok"><span>المدفوع:</span><span className="num">{money(receipt.paidAmount)}</span></div>
                <div className={`flex justify-between font-bold ${(receipt.creditAmount ?? receipt.changeDue) > 0 ? "text-bad" : "text-ok"}`}>
                  <span>المتبقي:</span><span className="num">{money(receipt.creditAmount ?? receipt.changeDue)}</span>
                </div>
              </>
            )}
            {receipt.tlvQr && <div className="pt-2 text-center"><QrCodeImg value={receipt.tlvQr} size={116} alt="Receipt QR" /></div>}
            <div className="text-center text-[10px] text-muted">{printPrefs.invoiceFooter}</div>
          </div>
        </Modal>
      )}

      {showScanner && (
        <BarcodeScannerModal onClose={() => setShowScanner(false)} onDetected={(raw) => { setShowScanner(false); handleBarcodeSubmit(raw); }} />
      )}

      {editingItem && (
        <EditItemModal
          item={editingItem.item}
          meta={editingItem.meta}
          onClose={() => setEditingItem(null)}
          onSaved={(updated, _meta, allMeta) => {
            setItemMeta(allMeta);
            setCart((prev) => prev.map((r) => (r.itemCode === updated.code ? { ...r, name: updated.name } : r)));
          }}
          onCategoriesChange={(next) => {
            setCategoryCatalog(next);
            if (catFilter && !next.includes(catFilter) && !scopedItems.some((it) => itemMeta[it.code]?.category === catFilter)) {
              setCatFilter("");
            }
          }}
        />
      )}
      <KitchenTicketModal
        payload={kotPayload}
        onClose={() => setKotPayload(null)}
        companyId={activeCompanyId}
        companyName={company.name}
      />
      {showKotArchive && (
        <Modal
          onClose={() => setShowKotArchive(false)}
          title="أرشيف تذاكر المطبخ (KOT) — بدون أسعار"
          size="md"
          footer={<Btn onClick={() => setShowKotArchive(false)}>إغلاق</Btn>}
        >
          <PrintArchiveSection
            companyId={activeCompanyId}
            allowedKinds={["kot"]}
            compact
            emptyHint="كل تذكرة مطبخ تُطبع من نقطة البيع أو شاشة المطبخ تُحفظ هنا لإعادة طباعتها."
          />
        </Modal>
      )}
    </div>
  );
}
