"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Filter,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  ScanBarcode,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { BarcodeScannerModal } from "@/components/inventory/BarcodeTools";
import { ReceiptCameraButton, VoiceInputButton } from "@/components/modals/quick/QuickWidgets";
import { parseVoiceItemCommand } from "@/lib/voice-parse";
import { InvoicePrintModal } from "./InvoicePrintModal";
import { Badge, Btn, Modal, inputCls } from "@/components/ui/ui";
import type { JEntry, SourceDocumentLine } from "@/lib/demo-data";
import { itemWarehouseBalance } from "@/lib/inventory";
import { partyBalances } from "@/lib/accounting";
import { loadPrintSettings } from "@/lib/app-prefs";
import {
  CUR_CODES,
  CURRENCIES,
  fmtDate,
  fmtMoney,
  localISODate,
  round2,
  type CurCode,
} from "@/lib/format";
import {
  buildInvoiceJournalLines,
  computeInvoiceTotals,
  computeUpdatedItemCost,
  exportInvoicesCsv,
  filterInvoiceRegister,
  getInvoiceEffectiveAmounts,
  isInvoiceOverdue,
  summarizeInvoiceRegister,
  type InvoiceKind,
  type InvoiceMode,
  type InvoicePayStatus,
} from "@/lib/invoice-utils";
import {
  findItemByBarcodeOrUnit,
  getEffectiveAltUnits,
  loadAllItemMeta,
} from "@/lib/items-pos-store";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
} from "@/lib/activity-isolation";
import {
  getEffectiveInvoiceMode,
  shouldShowInvoiceBarcode,
  shouldShowInvoiceExtraCharges,
  shouldShowInvoiceModeToggle,
  shouldShowInvoiceSalesRep,
} from "@/lib/ui-visibility";
import { tafqeet } from "@/lib/tafqeet";

type FormLine = {
  itemCode: string;
  freeName: string;
  unit: string;
  unitFactor: number;
  quantity: string;
  unitPrice: string;
  discount: string;
};

const initialLine = (): FormLine => ({
  itemCode: "",
  freeName: "",
  unit: "",
  unitFactor: 1,
  quantity: "1",
  unitPrice: "",
  discount: "",
});

const PAGE_SIZE = 20;

export function InvoiceManager({ kind }: { kind: InvoiceKind }) {
  const isSale = kind === "sale";
  const {
    activeCompanyId,
    parties,
    entries,
    accounts,
    items,
    warehouses,
    costCenters,
    rates,
    company,
    money,
    submitEntry,
    updateDraft,
    postDraft,
    deleteDraft,
    reverseEntry,
    updateItem,
    openModal,
    toast,
    storageReady,
    storageError,
    businessProfile,
    uiMode,
  } = useApp();

  const [metaRev, setMetaRev] = useState(0);
  useEffect(() => {
    const sync = () => setMetaRev((v) => v + 1);
    window.addEventListener("mizan-item-meta-updated", sync);
    return () => window.removeEventListener("mizan-item-meta-updated", sync);
  }, []);
  const itemMeta = useMemo(() => {
    void metaRev;
    return loadAllItemMeta(activeCompanyId);
  }, [activeCompanyId, metaRev]);
  const printSettings = useMemo(() => loadPrintSettings(), []);

  // Builder State
  const [rawMode, setMode] = useState<InvoiceMode>("items");
  const showModeToggle = shouldShowInvoiceModeToggle(businessProfile);
  const showBarcodeBtn = shouldShowInvoiceBarcode(businessProfile);
  const showSalesRep = shouldShowInvoiceSalesRep(businessProfile);
  const showExtraCharges = shouldShowInvoiceExtraCharges(businessProfile);
  const mode: InvoiceMode = getEffectiveInvoiceMode(rawMode, businessProfile);
  const [partyId, setPartyId] = useState("");
  const [date, setDate] = useState(localISODate);
  const [dueDate, setDueDate] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [rate, setRate] = useState("1");
  const [paid, setPaid] = useState("0");
  const [settlementAccount, setSettlementAccount] = useState("");
  const [warehouseId, setWarehouseId] = useState(
    warehouses.find((w) => w.active)?.id ?? "",
  );
  const [note, setNote] = useState("");
  const [invDiscVal, setInvDiscVal] = useState("");
  const [invDiscType, setInvDiscType] = useState<"amount" | "percent">("amount");
  const [taxRate, setTaxRate] = useState("0");
  const [extraCharges, setExtraCharges] = useState("");
  const [updateCostOnPurchase, setUpdateCostOnPurchase] = useState(false);
  const [overrideLimit, setOverrideLimit] = useState(false);
  const [lines, setLines] = useState<FormLine[]>([initialLine()]);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [salesRep, setSalesRep] = useState("");
  const [costCenter, setCostCenter] = useState("");
  const [attachment, setAttachment] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [savedEntry, setSavedEntry] = useState<JEntry | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Register Filter State
  const [search, setSearch] = useState("");
  const [filterCur, setFilterCur] = useState<"ALL" | CurCode>("ALL");
  const [filterPay, setFilterPay] = useState<"ALL" | InvoicePayStatus>("ALL");
  const [filterStatus, setFilterStatus] = useState<"ALL" | "posted" | "draft" | "reversed">("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterKey = `${search}|${filterCur}|${filterPay}|${filterStatus}|${from}|${to}`;
  const [pageState, setPageState] = useState<{ key: string; count: number }>({
    key: filterKey,
    count: PAGE_SIZE,
  });
  const visibleCount = pageState.key === filterKey ? pageState.count : PAGE_SIZE;

  // Modals
  const [printEntry, setPrintEntry] = useState<JEntry | null>(null);
  const [reverseTarget, setReverseTarget] = useState<JEntry | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<JEntry | null>(null);

  const partyKind = isSale ? "customer" : "supplier";
  const availableParties = parties.filter((p) => p.kind === partyKind && p.active !== false);
  const cashAccounts = accounts.filter(
    (a) => a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === cur,
  );
  const selectedParty = availableParties.find((p) => p.id === partyId);
  const scopedItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const hiddenOtherCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const availableItems = useMemo(
    () => scopedItems.filter((item) => item.active !== false),
    [scopedItems],
  );
  const availableWarehouses = warehouses.filter((w) => w.active);
  const rateNum = Number(rate) > 0 ? Number(rate) : 1;
  const bal = useMemo(
    () => partyBalances(entries, isSale ? "customer" : "supplier"),
    [entries, isSale],
  );

  const calculated = useMemo(() => {
    const rawInputs = lines.map((l) => {
      const it = items.find((c) => c.code === l.itemCode);
      return {
        itemCode: l.itemCode,
        itemName: mode === "free" ? l.freeName : it?.name ?? "",
        unit: mode === "free" ? l.unit || "خدمة" : l.unit || it?.unit || "حبة",
        quantity: Number(l.quantity) || 0,
        unitFactor: mode === "free" ? 1 : l.unitFactor || 1,
        unitPrice: Number(l.unitPrice) || 0,
        discount: Number(l.discount) || 0,
        isFree: mode === "free",
        unitCostBase: it?.cost,
      };
    });
    return computeInvoiceTotals({
      kind,
      lines: rawInputs,
      invoiceDiscountValue: Number(invDiscVal) || 0,
      invoiceDiscountType: invDiscType,
      taxRate: Number(taxRate) || 0,
      extraCharges: Number(extraCharges) || 0,
      paidAmount: Number(paid) || 0,
      rate: rateNum,
    });
  }, [lines, items, mode, kind, invDiscVal, invDiscType, taxRate, extraCharges, paid, rateNum]);

  const newBalBase = (bal.get(partyId) ?? 0) + calculated.dueAmount * rateNum;
  const overLimit = isSale && calculated.dueAmount > 0 && !!selectedParty?.limit && newBalBase > selectedParty.limit;
  const hasBelowCost = isSale && mode === "items" && calculated.belowCostLines.length > 0;

  const filteredDocs = useMemo(
    () =>
      filterInvoiceRegister(entries, kind, {
        search,
        cur: filterCur,
        payStatus: filterPay,
        entryStatus: filterStatus,
        from,
        to,
      }),
    [entries, kind, search, filterCur, filterPay, filterStatus, from, to],
  );

  const today = localISODate();
  const activeCostCenters = costCenters.filter((c) => c.active !== false);
  const changeDue = useMemo(
    () => round2(Math.max(0, (Number(paid) || 0) - calculated.grandTotal)),
    [paid, calculated.grandTotal],
  );
  const summary = useMemo(
    () => summarizeInvoiceRegister(filteredDocs, entries),
    [filteredDocs, entries],
  );
  const visibleDocs = useMemo(
    () => filteredDocs.slice(0, visibleCount),
    [filteredDocs, visibleCount],
  );

  const updateLine = (index: number, patch: Partial<FormLine>) => {
    setLines((current) =>
      current.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...patch };
        if (patch.itemCode !== undefined) {
          const item = items.find((c) => c.code === patch.itemCode);
          if (item) {
            const alts = getEffectiveAltUnits(item, itemMeta[item.code]);
            const def = alts.find((u) => (isSale ? u.isDefaultSale : u.isDefaultPurchase));
            next.unit = def ? def.name : item.unit;
            next.unitFactor = def ? def.factor : 1;
            const pVal = def
              ? isSale
                ? def.price
                : def.cost ?? round2(item.cost * def.factor)
              : isSale
                ? item.price
                : item.cost;
            next.unitPrice = String(round2(pVal / rateNum));
          } else {
            next.unit = "";
            next.unitFactor = 1;
            next.unitPrice = "";
          }
        }
        return next;
      }),
    );
  };

  const pickUnit = (index: number, unitName: string) => {
    const line = lines[index];
    const it = items.find((c) => c.code === line.itemCode);
    if (!it) return;
    if (unitName === it.unit) {
      updateLine(index, {
        unit: it.unit,
        unitFactor: 1,
        unitPrice: String(round2((isSale ? it.price : it.cost) / rateNum)),
      });
      return;
    }
    const alt = getEffectiveAltUnits(it, itemMeta[it.code]).find((u) => u.name === unitName);
    if (alt) {
      const pVal = isSale ? alt.price : alt.cost ?? round2(it.cost * alt.factor);
      updateLine(index, {
        unit: alt.name,
        unitFactor: alt.factor,
        unitPrice: String(round2(pVal / rateNum)),
      });
    }
  };

  const handleBarcode = (code: string) => {
    setScannerOpen(false);
    const match = findItemByBarcodeOrUnit(availableItems, itemMeta, code);
    if (!match) {
      toast("warn", "لم يُعثر على الصنف", `الباركود: ${code}`);
      return;
    }
    const unitName = match.altUnit ? match.altUnit.name : match.item.unit;
    const unitFactor = match.altUnit ? match.altUnit.factor : 1;
    const basePrice = match.altUnit
      ? isSale
        ? match.altUnit.price
        : match.altUnit.cost ?? round2(match.item.cost * match.altUnit.factor)
      : isSale
        ? match.item.price
        : match.item.cost;
    const nextRow: FormLine = {
      itemCode: match.item.code,
      freeName: "",
      unit: unitName,
      unitFactor,
      quantity: "1",
      unitPrice: String(round2(basePrice / rateNum)),
      discount: "",
    };
    setLines((ls) => {
      const idx = ls.findIndex((l) => !l.itemCode && !l.freeName);
      return idx >= 0 ? ls.map((l, k) => (k === idx ? nextRow : l)) : [...ls, nextRow];
    });
    toast("success", `تمت إضافة ${match.item.name}`, `الوحدة: ${unitName}`);
  };

  const handleVoiceLine = (transcript: string) => {
    const raw = transcript.trim();
    if (!raw) return;
    if (mode === "free") {
      const parsed = parseVoiceItemCommand(raw, []);
      const row: FormLine = {
        itemCode: "",
        freeName: parsed.queryText || raw,
        unit: "خدمة",
        unitFactor: 1,
        quantity: String(parsed.quantity),
        unitPrice: "",
        discount: "",
      };
      setLines((ls) => {
        const idx = ls.findIndex((l) => !l.itemCode && !l.freeName.trim());
        return idx >= 0 ? ls.map((l, k) => (k === idx ? row : l)) : [...ls, row];
      });
      toast("success", "تمت إضافة السطر بالصوت", `${row.freeName} (الكمية: ${row.quantity})`);
      return;
    }
    const parsed = parseVoiceItemCommand(raw, availableItems);
    if (!parsed.item) {
      toast("warn", "لم يُعثر على صنف مطابق", `المسموع: «${raw}»`);
      return;
    }
    const item = parsed.item;
    const alts = getEffectiveAltUnits(item, itemMeta[item.code]);
    const def = alts.find((u) => (isSale ? u.isDefaultSale : u.isDefaultPurchase));
    const unitName = def ? def.name : item.unit;
    const unitFactor = def ? def.factor : 1;
    const basePrice = def
      ? isSale
        ? def.price
        : def.cost ?? round2(item.cost * def.factor)
      : isSale
        ? item.price
        : item.cost;
    const nextRow: FormLine = {
      itemCode: item.code,
      freeName: "",
      unit: unitName,
      unitFactor,
      quantity: String(parsed.quantity),
      unitPrice: String(round2(basePrice / rateNum)),
      discount: "",
    };
    setLines((ls) => {
      const idx = ls.findIndex((l) => !l.itemCode && !l.freeName);
      return idx >= 0 ? ls.map((l, k) => (k === idx ? nextRow : l)) : [...ls, nextRow];
    });
    toast("success", `تمت إضافة ${item.name} بالصوت`, `الكمية: ${parsed.quantity} ${unitName}`);
  };

  const changeCurrency = (next: CurCode) => {
    const nextRate = next === company.baseCurrency ? 1 : rates[next] || 1;
    setCur(next);
    setRate(String(nextRate));
    setSettlementAccount("");
    setLines((current) =>
      current.map((line) => {
        const item = items.find((c) => c.code === line.itemCode);
        if (!item) return line;
        const pVal = (isSale ? item.price : item.cost) * (line.unitFactor || 1);
        return { ...line, unitPrice: String(round2(pVal / nextRate)) };
      }),
    );
  };

  const resetBuilder = () => {
    setEditingDraftId(null);
    setPartyId("");
    setDueDate("");
    setPaid("0");
    setSettlementAccount("");
    setNote("");
    setInvDiscVal("");
    setInvDiscType("amount");
    setExtraCharges("");
    setSalesRep("");
    setCostCenter("");
    setAttachment("");
    setOverrideLimit(false);
    setLines([initialLine()]);
    setErrors([]);
  };

  const duplicateIntoForm = (entry: JEntry) => {
    const doc = entry.document;
    if (!doc) return;
    setEditingDraftId(null);
    setMode(doc.invoiceMode ?? "items");
    setPartyId(doc.partyId);
    setCur(entry.cur);
    setRate(String(entry.rate));
    setWarehouseId(doc.warehouseId || warehouses.find((w) => w.active)?.id || "");
    setNote(doc.note ? `${doc.note} (نسخة)` : "نسخة فاتورة");
    setTaxRate(String(doc.taxRate ?? 0));
    setExtraCharges(doc.extraCharges ? String(doc.extraCharges) : "");
    setSalesRep(doc.salesRep ?? "");
    setCostCenter(doc.costCenter ?? "");
    setAttachment("");
    setInvDiscVal("");
    setPaid("0");
    setLines(
      doc.lines.map((l) => ({
        itemCode: l.isFree ? "" : l.itemCode,
        freeName: l.isFree ? l.itemName : "",
        unit: l.displayUnit ?? l.unit,
        unitFactor: l.unitFactor ?? 1,
        quantity: String(l.displayQty ?? l.quantity),
        unitPrice: String(
          l.unitFactor && l.unitFactor > 1 ? round2(l.unitPrice * l.unitFactor) : l.unitPrice,
        ),
        discount: l.discount ? String(l.discount) : "",
      })),
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast("info", `تم نسخ بيانات الفاتورة ${entry.no}`, "راجع الكميات والأسعار ثم رحّل.");
  };

  const editDraftIntoForm = (entry: JEntry) => {
    const doc = entry.document;
    if (!doc || entry.status !== "draft") return;
    const lineDiscSum = doc.lines.reduce((s, l) => s + (l.discount ?? 0), 0);
    const invDisc = Math.max(0, round2((doc.discountTotal ?? 0) - lineDiscSum));
    setEditingDraftId(entry.id);
    setMode(doc.invoiceMode ?? "items");
    setPartyId(doc.partyId);
    setDate(entry.date);
    setDueDate(doc.dueDate ?? "");
    setCur(entry.cur);
    setRate(String(entry.rate));
    setWarehouseId(doc.warehouseId || warehouses.find((w) => w.active)?.id || "");
    setNote(doc.note ?? "");
    setTaxRate(String(doc.taxRate ?? 0));
    setExtraCharges(doc.extraCharges ? String(doc.extraCharges) : "");
    setInvDiscType("amount");
    setInvDiscVal(invDisc > 0 ? String(invDisc) : "");
    setPaid(String(doc.paidAmount ?? 0));
    setSettlementAccount(doc.settlementAccount ?? "");
    setSalesRep(doc.salesRep ?? "");
    setCostCenter(doc.costCenter ?? "");
    setAttachment(doc.attachment ?? entry.attachment ?? "");
    setOverrideLimit(false);
    setErrors([]);
    setLines(
      doc.lines.map((l) => ({
        itemCode: l.isFree ? "" : l.itemCode,
        freeName: l.isFree ? l.itemName : "",
        unit: l.displayUnit ?? l.unit,
        unitFactor: l.unitFactor ?? 1,
        quantity: String(l.displayQty ?? l.quantity),
        unitPrice: String(
          l.unitFactor && l.unitFactor > 1 ? round2(l.unitPrice * l.unitFactor) : l.unitPrice,
        ),
        discount: l.discount ? String(l.discount) : "",
      })),
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast("info", `تحرير المسودة ${entry.no}`, "عدّل البيانات ثم احفظ كمسودة أو رحّل.");
  };

  const handleExportCsv = () => {
    const csv = exportInvoicesCsv(filteredDocs, entries, kind);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${isSale ? "sales" : "purchases"}-invoices-${localISODate()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast("success", "تم تصدير السجل", `تم تنزيل ${filteredDocs.length} فاتورة بصيغة CSV.`);
  };

  const saveInvoice = (saveMode: "post" | "draft") => {
    const nextErrors: string[] = [];
    if (!storageReady) nextErrors.push("انتظر حتى يكتمل تحميل قاعدة البيانات المحلية.");
    if (storageError) nextErrors.push(storageError);
    if (!selectedParty && calculated.dueAmount > 0) {
      nextErrors.push(isSale ? "اختر عميلاً للفاتورة الآجلة أو الجزئية." : "اختر مورداً للفاتورة الآجلة أو الجزئية.");
    }
    const activeLines = lines
      .map((l, idx) => ({ l, idx }))
      .filter(({ l }) => (mode === "free" ? Boolean(l.freeName.trim()) : Boolean(l.itemCode)));
    if (activeLines.length === 0) {
      nextErrors.push(mode === "free" ? "أدخل بنداً واحداً على الأقل." : "اختر صنفاً واحداً على الأقل.");
    }
    if (mode === "items") {
      if (!availableWarehouses.some((w) => w.id === warehouseId)) nextErrors.push("اختر مستودعاً نشطاً.");
      const requested = new Map<string, number>();
      for (const { l, idx } of activeLines) {
        const it = items.find((c) => c.code === l.itemCode);
        const qty = Number(l.quantity);
        const price = Number(l.unitPrice);
        if (!it || !(qty > 0) || !(price > 0)) {
          nextErrors.push(`أكمل الصنف والكمية والسعر في السطر ${idx + 1}.`);
          continue;
        }
        requested.set(it.code, (requested.get(it.code) ?? 0) + round2(qty * (l.unitFactor || 1)));
      }
      if (isSale && saveMode === "post") {
        for (const [code, qty] of requested) {
          if (itemWarehouseBalance(entries, items, warehouses, code, warehouseId) < qty - 0.0001) {
            const name = items.find((x) => x.code === code)?.name ?? code;
            nextErrors.push(`الكمية المطلوبة من «${name}» تتجاوز المتاح في المستودع.`);
          }
        }
      }
    }
    if (!(Number(rate) > 0)) nextErrors.push("سعر الصرف يجب أن يكون أكبر من صفر.");
    if (calculated.grandTotal <= 0) nextErrors.push("إجمالي الفاتورة يجب أن يكون أكبر من صفر.");
    if (calculated.paidAmount > 0 && !cashAccounts.some((a) => a.code === settlementAccount)) {
      nextErrors.push("اختر صندوقاً أو بنكاً مطابقاً لعملة الفاتورة للمبلغ المدفوع.");
    }
    if (hasBelowCost && printSettings.belowCostRule === "block" && saveMode === "post") {
      nextErrors.push("البيع بأقل من التكلفة محظور وفق إعدادات النظام.");
    }
    if (overLimit && !overrideLimit && saveMode === "post") {
      nextErrors.push("تتجاوز الفاتورة حد الائتمان للعميل. أكّد التجاوز للمتابعة.");
    }
    if (nextErrors.length) {
      setErrors(nextErrors);
      return;
    }

    const pId = selectedParty?.id ?? "";
    const pName = selectedParty?.name ?? (isSale ? "عميل نقدي" : "مورد نقدي");
    const docLines: SourceDocumentLine[] = activeLines.map(({ l, idx }) => {
      const it = items.find((c) => c.code === l.itemCode);
      const factor = mode === "free" ? 1 : l.unitFactor > 0 ? l.unitFactor : 1;
      const displayQty = Number(l.quantity);
      const displayPrice = Number(l.unitPrice);
      const baseQty = round2(displayQty * factor);
      const disc = round2(Number(l.discount) || 0);
      const net = calculated.lineTotals[idx] ?? round2(displayQty * displayPrice - disc);
      return {
        itemCode: mode === "free" ? "FREE" : it!.code,
        itemName: mode === "free" ? l.freeName.trim() : it!.name,
        unit: mode === "free" ? l.unit || "خدمة" : it!.unit,
        quantity: baseQty,
        unitPrice: factor === 1 ? displayPrice : round2(displayPrice / factor),
        lineTotal: net,
        ...(disc > 0 ? { discount: disc } : {}),
        ...(mode === "free" ? { isFree: true } : {}),
        ...(isSale && mode === "items" && it ? { costTotal: round2((baseQty * it.cost) / rateNum) } : {}),
        ...(factor !== 1 ? { displayUnit: l.unit || it!.unit, unitFactor: factor, displayQty } : {}),
      };
    });

    const journalLines = buildInvoiceJournalLines({
      kind,
      calc: calculated,
      partyId: pId || undefined,
      settlementAccount: calculated.paidAmount > 0 ? settlementAccount : undefined,
      includeCogs: isSale && mode === "items",
    });

    const payload = {
      date,
      desc: `${isSale ? "فاتورة بيع" : "فاتورة شراء"} – ${pName}${note.trim() ? ` (${note.trim()})` : ""}`,
      type: (isSale ? "sales" : "purchase") as "sales" | "purchase",
      cur,
      rate: rateNum,
      lines: journalLines,
      auto: true,
      attachment: attachment || undefined,
      document: {
        kind,
        partyId: pId,
        partyName: pName,
        paidAmount: calculated.paidAmount,
        dueAmount: calculated.dueAmount,
        settlementAccount: calculated.paidAmount > 0 ? settlementAccount : undefined,
        warehouseId: mode === "items" ? warehouseId : undefined,
        dueDate: dueDate || undefined,
        subtotal: calculated.grossSubtotal,
        discountTotal: calculated.totalDiscount,
        taxRate: Number(taxRate) || 0,
        taxAmount: calculated.taxAmount,
        extraCharges: calculated.extraCharges,
        note: note.trim() || undefined,
        salesRep: salesRep.trim() || undefined,
        costCenter: costCenter || undefined,
        attachment: attachment || undefined,
        invoiceMode: mode,
        lines: docLines,
      },
    };

    const result = editingDraftId
      ? updateDraft(editingDraftId, payload, saveMode)
      : submitEntry(payload, saveMode);

    if (!result.ok || !result.entry) {
      setErrors(result.errors.length ? result.errors : ["تعذر حفظ الفاتورة."]);
      return;
    }

    // Optional: update item last cost on posted purchases
    if (!isSale && saveMode === "post" && updateCostOnPurchase && mode === "items") {
      const subtotalNet = calculated.taxableBase || 1;
      for (const line of docLines) {
        const it = items.find((c) => c.code === line.itemCode);
        if (!it || line.quantity <= 0) continue;
        const shareExtra = (line.lineTotal / subtotalNet) * calculated.extraCharges;
        const lineBase = round2((line.lineTotal + shareExtra) * rateNum);
        const newCost = computeUpdatedItemCost(it, line.quantity, lineBase);
        if (newCost > 0 && Math.abs(newCost - it.cost) > 0.005) {
          const { sold: _s, prevSold: _p, ...rest } = it;
          void _s;
          void _p;
          updateItem(it.code, { ...rest, cost: newCost });
        }
      }
    }

    setSavedEntry(result.entry);
    toast(
      "success",
      editingDraftId
        ? saveMode === "post"
          ? "تم تحديث وترحيل المسودة"
          : "تم تحديث المسودة"
        : saveMode === "post"
          ? "تم ترحيل الفاتورة"
          : "تم حفظ الفاتورة كمسودة",
      `${result.entry.no} · ${pName}`,
    );
    resetBuilder();
  };

  const handleConfirmReverse = () => {
    if (!reverseTarget) return;
    const reason = reverseReason.trim() || "إلغاء / عكس فاتورة من سجل الفواتير";
    if (reverseEntry(reverseTarget.id, reason)) {
      toast("success", "تم عكس الفاتورة", `تم إنشاء قيد عكسي للفاتورة ${reverseTarget.no}.`);
    }
    setReverseTarget(null);
    setReverseReason("");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav className="mb-1 text-xs text-muted">
            <Link href="/parties" className="hover:text-blue-mid">{businessProfile.labels.customers} و{businessProfile.labels.suppliers}</Link> /{" "}
            <span className="font-bold text-navy-800">{isSale ? businessProfile.labels.saleInvoices : businessProfile.labels.purchaseInvoices}</span>
          </nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">
            {isSale ? businessProfile.labels.saleInvoices : businessProfile.labels.purchaseInvoices}
          </h1>
          <p className="text-xs text-muted">
            إصدار {isSale ? businessProfile.labels.saleInvoice : businessProfile.labels.purchaseInvoice} مع الخصم والضريبة
            {businessProfile.features.inventory ? " والوحدات البديلة" : ""}
            {businessProfile.features.barcode ? " والباركود" : ""}
            {businessProfile.features.expiryDates ? " وتواريخ الصلاحية" : ""}
            {businessProfile.features.serialNumbers ? " والأرقام التسلسلية والضمان" : ""}
            {businessProfile.features.variants ? " والمقاسات والألوان" : ""}
            {businessProfile.features.appointments ? " والعربون والمواعيد" : ""}
            {" "}والطباعة QR.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {showModeToggle ? (
            <div className="flex items-center gap-1 rounded-lg border border-line bg-white p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode("items")}
                className={`rounded-md px-3 py-1.5 ${mode === "items" ? "bg-accent text-accent-ink" : "text-navy-800"}`}
              >
                أصناف مخزنية
              </button>
              <button
                type="button"
                onClick={() => setMode("free")}
                className={`rounded-md px-3 py-1.5 ${mode === "free" ? "bg-accent text-accent-ink" : "text-navy-800"}`}
              >
                حرة / خدمات
              </button>
            </div>
          ) : (
            <Badge tone="blue">فواتير خدمات ورسوم</Badge>
          )}
          <Btn size="sm" onClick={() => window.print()}>
            <Printer size={15} /> طباعة السجل
          </Btn>
        </div>
      </header>

      {storageError && (
        <div className="rounded-lg border border-bad/30 bg-bad-soft p-3 text-sm text-bad">
          {storageError}
        </div>
      )}
      {savedEntry && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ok/30 bg-ok-soft px-4 py-2.5 text-xs font-bold text-ok">
          <span>تم حفظ الفاتورة {savedEntry.no} بنجاح.</span>
          <div className="flex items-center gap-2">
            <Btn size="sm" variant="success" onClick={() => setPrintEntry(savedEntry)}>
              <Printer size={14} /> طباعة A4 / 80mm + QR
            </Btn>
            <button type="button" onClick={() => setSavedEntry(null)} className="p-1 text-ok hover:opacity-75">
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Invoice Builder */}
      <section className="no-print rounded-xl border border-line bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText size={17} className="text-blue-mid" />
            <h2 className="font-bold text-navy-900">
              {editingDraftId
                ? `تعديل مسودة فاتورة ${isSale ? "بيع" : "شراء"}`
                : `إنشاء فاتورة ${isSale ? "بيع" : "شراء"} ${mode === "free" ? "(حرة)" : ""}`}
            </h2>
            {mode === "items" && hiddenOtherCount > 0 && (
              <Badge tone="blue" className="text-[10px]">معزول · {hiddenOtherCount} مخفي</Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Btn
              size="sm"
              variant="outline"
              onClick={() => openModal({ kind: "quick-account", defaultKind: isSale ? "customer" : "supplier", onCreated: (id) => setPartyId(id) })}
            >
              <Plus size={14} /> {isSale ? "عميل سريع" : "مورد سريع"}
            </Btn>
            {mode === "items" && (
              <Btn
                size="sm"
                variant="outline"
                onClick={() =>
                  openModal({
                    kind: "quick-item",
                    onCreated: (code, meta) =>
                      setLines((ls) => {
                        const idx = ls.findIndex((x) => !x.itemCode);
                        const item = items.find((x) => x.code === code);
                        const resolvedUnit = meta?.unit ?? item?.unit ?? "";
                        const rawPrice = meta ? (isSale ? meta.price : meta.cost) : item ? (isSale ? item.price : item.cost) : 0;
                        const row: FormLine = {
                          ...initialLine(),
                          itemCode: code,
                          unit: resolvedUnit,
                          unitPrice: rawPrice > 0 || item ? String(round2(rawPrice / rateNum)) : "",
                        };
                        return idx >= 0 ? ls.map((x, k) => (k === idx ? row : x)) : [...ls, row];
                      }),
                  })
                }
              >
                <Plus size={14} /> صنف سريع
              </Btn>
            )}
          </div>
        </div>

        {editingDraftId && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
            <span>وضع تعديل مسودة — أي حفظ سيُحدّث المسودة الحالية دون إنشاء سجل مكرر.</span>
            <button
              type="button"
              onClick={resetBuilder}
              className="rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-navy-800 shadow-sm hover:bg-surface-2"
            >
              إلغاء التعديل
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-xs font-semibold text-muted">
            {isSale ? "العميل" : "المورد"}
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink">
              <option value="">نقدي مباشر…</option>
              {availableParties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted">
            تاريخ الفاتورة
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink" />
          </label>
          <label className="text-xs font-semibold text-muted">
            تاريخ الاستحقاق
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink" />
          </label>
          <label className="text-xs font-semibold text-muted">
            العملة
            <select value={cur} onChange={(e) => changeCurrency(e.target.value as CurCode)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink">
              {CUR_CODES.map((c) => (
                <option key={c} value={c}>{CURRENCIES[c].name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted">
            سعر الصرف
            <input
              type="number"
              min="0.0001"
              step="any"
              disabled={cur === company.baseCurrency}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink disabled:bg-slate-100"
            />
          </label>
          {mode === "items" ? (
            <label className="text-xs font-semibold text-muted">
              المستودع
              <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink">
                <option value="">اختر المستودع</option>
                {availableWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="text-xs font-semibold text-muted">
              ملاحظة
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري…" className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink" />
            </label>
          )}
        </div>

        {/* Lines Editor: Table on md+, stacked cards on mobile */}
        <div className="mt-4 rounded-lg border border-line">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[740px] text-right text-xs">
              <thead className="bg-navy-50 font-bold text-navy-800">
                <tr>
                  <th className="px-2.5 py-2.5">{mode === "free" ? "وصف الخدمة / البند" : "الصنف"}</th>
                  <th className="px-2 py-2.5">الوحدة</th>
                  <th className="px-2 py-2.5">الكمية</th>
                  <th className="px-2 py-2.5">سعر الوحدة</th>
                  <th className="px-2 py-2.5">خصم السطر</th>
                  <th className="px-2.5 py-2.5">الصافي</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {lines.map((line, index) => {
                  const it = items.find((c) => c.code === line.itemCode);
                  const alts = it ? getEffectiveAltUnits(it, itemMeta[it.code]) : [];
                  const isBelow = calculated.belowCostLines.includes(index);
                  return (
                    <tr key={index} className={isBelow ? "bg-warn-soft/50" : ""}>
                      <td className="px-2 py-2">
                        {mode === "free" ? (
                          <input
                            value={line.freeName}
                            onChange={(e) => updateLine(index, { freeName: e.target.value })}
                            placeholder={businessProfile.sectorId === "health_medical" ? "مثال: كشفية استشارية أو جلسة علاج" : "مثال: خدمة نقل أو صيانة"}
                            className="h-9 w-full rounded-md border border-line px-2"
                          />
                        ) : (
                          <select
                            value={line.itemCode}
                            onChange={(e) => updateLine(index, { itemCode: e.target.value })}
                            className="h-9 w-full rounded-md border border-line bg-white px-2"
                          >
                            <option value="">اختر الصنف…</option>
                            {availableItems.map((item) => (
                              <option key={item.code} value={item.code}>
                                {item.name} ({item.code}) · متاح {itemWarehouseBalance(entries, items, warehouses, item.code, warehouseId)}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        {mode === "free" ? (
                          <input value={line.unit} onChange={(e) => updateLine(index, { unit: e.target.value })} placeholder="خدمة" className="h-9 w-24 rounded-md border border-line px-2" />
                        ) : it && alts.length > 0 ? (
                          <select value={line.unit || it.unit} onChange={(e) => pickUnit(index, e.target.value)} className="h-9 rounded-md border border-line bg-white px-2">
                            <option value={it.unit}>{it.unit}</option>
                            {alts.map((u) => (
                              <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-muted">{it ? it.unit : "—"}</span>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" min="0.001" step="any" value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} className="num h-9 w-20 rounded-md border border-line px-2" />
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" min="0.001" step="any" value={line.unitPrice} onChange={(e) => updateLine(index, { unitPrice: e.target.value })} className="num h-9 w-24 rounded-md border border-line px-2" />
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" min="0" step="any" value={line.discount} onChange={(e) => updateLine(index, { discount: e.target.value })} placeholder="0" className="num h-9 w-20 rounded-md border border-line px-2" />
                      </td>
                      <td className="num whitespace-nowrap px-2.5 py-2 font-bold text-navy-900">
                        {fmtMoney(calculated.lineTotals[index] ?? 0, cur)}
                        {isBelow && <Badge tone="amber" className="ms-1">أقل من التكلفة</Badge>}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => setLines((curL) => (curL.length > 1 ? curL.filter((_, i) => i !== index) : [initialLine()]))}
                          aria-label="حذف السطر"
                          className="rounded-md p-1.5 text-bad hover:bg-bad-soft"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="divide-y divide-line md:hidden">
            {lines.map((line, index) => {
              const it = items.find((c) => c.code === line.itemCode);
              const alts = it ? getEffectiveAltUnits(it, itemMeta[it.code]) : [];
              const isBelow = calculated.belowCostLines.includes(index);
              return (
                <div key={index} className={`space-y-2.5 p-3 text-xs ${isBelow ? "bg-warn-soft/50" : "bg-white"}`}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="mb-1 block text-[11px] font-bold text-muted">
                        {mode === "free" ? `البند #${index + 1}` : `الصنف #${index + 1}`}
                      </span>
                      {mode === "free" ? (
                        <input
                          value={line.freeName}
                          onChange={(e) => updateLine(index, { freeName: e.target.value })}
                          placeholder="مثال: خدمة نقل أو صيانة"
                          className="h-9 w-full rounded-md border border-line px-2"
                        />
                      ) : (
                        <select
                          value={line.itemCode}
                          onChange={(e) => updateLine(index, { itemCode: e.target.value })}
                          className="h-9 w-full rounded-md border border-line bg-white px-2"
                        >
                          <option value="">اختر الصنف…</option>
                          {availableItems.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.name} ({item.code}) · {itemWarehouseBalance(entries, items, warehouses, item.code, warehouseId)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLines((curL) => (curL.length > 1 ? curL.filter((_, i) => i !== index) : [initialLine()]))}
                      aria-label="حذف السطر"
                      className="mt-5 shrink-0 rounded-md p-2 text-bad hover:bg-bad-soft"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] font-bold text-muted">
                      الوحدة
                      {mode === "free" ? (
                        <input value={line.unit} onChange={(e) => updateLine(index, { unit: e.target.value })} placeholder="خدمة" className="mt-1 h-9 w-full rounded-md border border-line px-2 font-normal text-ink" />
                      ) : it && alts.length > 0 ? (
                        <select value={line.unit || it.unit} onChange={(e) => pickUnit(index, e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 font-normal text-ink">
                          <option value={it.unit}>{it.unit}</option>
                          {alts.map((u) => (
                            <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>
                          ))}
                        </select>
                      ) : (
                        <div className="mt-1 flex h-9 items-center rounded-md border border-line bg-paper px-2 font-normal text-muted">
                          {it ? it.unit : "—"}
                        </div>
                      )}
                    </label>
                    <label className="text-[11px] font-bold text-muted">
                      الكمية
                      <input type="number" min="0.001" step="any" value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} className="num mt-1 h-9 w-full rounded-md border border-line px-2 font-normal text-ink" />
                    </label>
                    <label className="text-[11px] font-bold text-muted">
                      سعر الوحدة
                      <input type="number" min="0.001" step="any" value={line.unitPrice} onChange={(e) => updateLine(index, { unitPrice: e.target.value })} className="num mt-1 h-9 w-full rounded-md border border-line px-2 font-normal text-ink" />
                    </label>
                    <label className="text-[11px] font-bold text-muted">
                      خصم السطر
                      <input type="number" min="0" step="any" value={line.discount} onChange={(e) => updateLine(index, { discount: e.target.value })} placeholder="0" className="num mt-1 h-9 w-full rounded-md border border-line px-2 font-normal text-ink" />
                    </label>
                  </div>
                  <div className="flex items-center justify-between border-t border-line/60 pt-2">
                    <span className="text-[11px] font-bold text-muted">صافي السطر</span>
                    <div className="flex items-center gap-1.5">
                      {isBelow && <Badge tone="amber">أقل من التكلفة</Badge>}
                      <span className="num font-extrabold text-navy-900">{fmtMoney(calculated.lineTotals[index] ?? 0, cur)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-slate-50 px-3 py-2">
            <Btn size="sm" onClick={() => setLines((c) => [...c, initialLine()])}>
              <Plus size={14} /> إضافة سطر
            </Btn>
            <VoiceInputButton
              onText={handleVoiceLine}
              label="إضافة بالصوت"
              title="إضافة صنف وكمية بالصوت (مثال: 3 سكر)"
              className="h-8 px-2.5 text-xs"
            />
            {mode === "items" && showBarcodeBtn && (
              <Btn size="sm" variant="outline" onClick={() => setScannerOpen(true)}>
                <ScanBarcode size={14} /> مسح باركود بالكاميرا
              </Btn>
            )}
            {!isSale && mode === "items" && (
              <label className="ms-auto flex cursor-pointer items-center gap-1.5 text-xs font-bold text-navy-800">
                <input
                  type="checkbox"
                  checked={updateCostOnPurchase}
                  onChange={(e) => setUpdateCostOnPurchase(e.target.checked)}
                  className="h-4 w-4 accent-navy-800"
                />
                تحديث تكلفة الأصناف بآخر سعر شراء (+ المصاريف)
              </label>
            )}
          </div>
        </div>

        {/* Summary Inputs */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-[11px] font-bold text-muted">
            خصم إضافي على الفاتورة
            <div className="mt-1 flex gap-1">
              <input type="number" min="0" step="any" value={invDiscVal} onChange={(e) => setInvDiscVal(e.target.value)} className="num h-9 min-w-0 flex-1 rounded-md border border-line px-2 text-xs text-ink" />
              <select value={invDiscType} onChange={(e) => setInvDiscType(e.target.value as "amount" | "percent")} className="h-9 shrink-0 rounded-md border border-line bg-white px-1.5 text-xs font-bold">
                <option value="amount">مبلغ</option>
                <option value="percent">%</option>
              </select>
            </div>
          </label>
          <label className="text-[11px] font-bold text-muted">
            الضريبة (%)
            <input type="number" min="0" max="100" step="any" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="num mt-1 h-9 w-full rounded-md border border-line px-2 text-xs text-ink" />
          </label>
          {showExtraCharges && (
            <label className="text-[11px] font-bold text-muted">
              {isSale ? "رسوم توصيل/إضافية" : "شحن/جمارك مضافة"}
              <input type="number" min="0" step="any" value={extraCharges} onChange={(e) => setExtraCharges(e.target.value)} className="num mt-1 h-9 w-full rounded-md border border-line px-2 text-xs text-ink" />
            </label>
          )}
          <label className="text-[11px] font-bold text-muted">
            المدفوع الآن
            <div className="mt-1 flex gap-1">
              <input type="number" min="0" step="any" value={paid} onChange={(e) => setPaid(e.target.value)} className="num h-9 min-w-0 flex-1 rounded-md border border-line px-2 text-xs text-ink" />
              <VoiceInputButton numericOnly title="إدخال المبلغ المدفوع بالصوت" onText={setPaid} />
            </div>
          </label>
          <div className="rounded-lg bg-navy-50 px-3 py-1.5">
            <div className="text-[10px] font-bold text-muted">الإجمالي النهائي</div>
            <div className="num text-sm font-extrabold text-navy-900">
              {fmtMoney(calculated.grandTotal, cur)}
            </div>
          </div>
          <div className="rounded-lg bg-blue-soft px-3 py-1.5">
            <div className="text-[10px] font-bold text-muted">المتبقي آجل</div>
            <div className="num text-sm font-extrabold text-bad">
              {fmtMoney(calculated.dueAmount, cur)}
            </div>
          </div>
        </div>

        {changeDue > 0.005 && (
          <div className="mt-2.5 flex items-center justify-between rounded-lg border border-ok/30 bg-ok-soft px-3 py-2 text-xs font-bold text-ok">
            <span>حاسبة الباقي للعميل (النقد المستلم يتجاوز الإجمالي)</span>
            <span className="num text-sm font-extrabold">{fmtMoney(changeDue, cur)}</span>
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap items-end gap-2.5">
          {calculated.paidAmount > 0 && (
            <label className="min-w-44 flex-1 text-xs font-bold text-muted">
              الصندوق / البنك ({isSale ? "إيداع" : "صرف"})
              <select value={settlementAccount} onChange={(e) => setSettlementAccount(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink">
                <option value="">اختر الحساب المالي…</option>
                {cashAccounts.map((a) => (
                  <option key={a.code} value={a.code}>{a.name}</option>
                ))}
              </select>
            </label>
          )}
          {mode === "items" && (
            <label className="min-w-52 flex-[2] text-xs font-bold text-muted">
              ملاحظات الفاتورة (اختياري)
              <div className="mt-1 flex gap-1.5">
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="تظهر في القيد والطباعة…" className="h-9 min-w-0 flex-1 rounded-md border border-line bg-white px-2 text-xs text-ink" />
                <VoiceInputButton title="إملاء ملاحظات الفاتورة بالصوت" onText={(t) => setNote((v) => (v ? `${v} ${t}` : t))} />
              </div>
            </label>
          )}
          {isSale && showSalesRep && (
            <label className="min-w-40 flex-1 text-xs font-bold text-muted">
              مندوب المبيعات (اختياري)
              <div className="mt-1 flex gap-1.5">
                <input value={salesRep} onChange={(e) => setSalesRep(e.target.value)} placeholder="اسم المندوب…" className="h-9 min-w-0 flex-1 rounded-md border border-line bg-white px-2 text-xs text-ink" />
                <VoiceInputButton title="إدخال اسم المندوب بالصوت" onText={setSalesRep} />
              </div>
            </label>
          )}
          {uiMode === "advanced" && activeCostCenters.length > 0 && (
            <label className="min-w-40 flex-1 text-xs font-bold text-muted">
              مركز التكلفة (اختياري)
              <select value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink">
                <option value="">بدون مركز تكلفة</option>
                {activeCostCenters.map((c) => (
                  <option key={c.id} value={c.name}>{c.code} - {c.name}</option>
                ))}
              </select>
            </label>
          )}
          <div className="shrink-0">
            <ReceiptCameraButton imageName={attachment} onPick={(n) => setAttachment(n ?? "")} />
          </div>
        </div>

        <div className="mt-2.5 rounded-lg border border-line bg-paper/60 px-3 py-2 text-xs">
          <span className="font-bold text-muted">التفقيط: </span>
          <span className="font-bold text-navy-900">{tafqeet(calculated.grandTotal, cur)}</span>
        </div>

        {hasBelowCost && (
          <div className="mt-2 flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
            <AlertTriangle size={15} />
            <span>
              {printSettings.belowCostRule === "block"
                ? "تنبيه: توجد أصناف بأقل من التكلفة والترحيل محظور."
                : "تحذير: توجد أصناف مسعّرة بأقل من التكلفة."}
            </span>
          </div>
        )}

        {isSale && calculated.dueAmount > 0 && partyId && (
          <div className={`mt-2 rounded-md p-2.5 text-xs font-semibold ${overLimit ? "bg-bad-soft text-bad" : "bg-blue-soft text-blue-mid"}`}>
            <span>
              الرصيد الحالي {money(bal.get(partyId) ?? 0)} · بعد الفاتورة {money(newBalBase)} · حد الائتمان {money(selectedParty?.limit ?? 0)}
            </span>
            {overLimit && (
              <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-ink">
                <input type="checkbox" checked={overrideLimit} onChange={(e) => setOverrideLimit(e.target.checked)} />
                أؤكد تجاوز حد الائتمان بصلاحية المدير
              </label>
            )}
          </div>
        )}

        {errors.length > 0 && (
          <div className="mt-3 rounded-lg border border-bad/30 bg-bad-soft p-3 text-xs text-bad">
            <ul className="list-disc space-y-1 pe-4">
              {errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {editingDraftId && (
            <Btn variant="outline" onClick={resetBuilder}>
              إلغاء
            </Btn>
          )}
          <Btn onClick={() => saveInvoice("draft")} disabled={!storageReady || !!storageError}>
            {editingDraftId ? "تحديث المسودة" : "حفظ كمسودة"}
          </Btn>
          <Btn variant="primary" onClick={() => saveInvoice("post")} disabled={!storageReady || !!storageError}>
            <Save size={15} /> {editingDraftId ? "تحديث وترحيل" : "ترحيل الفاتورة"}
          </Btn>
        </div>
      </section>

      {/* Register KPI Strip */}
      <div className="no-print grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">عدد الفواتير</div>
          <div className="num mt-0.5 text-base font-extrabold text-navy-900">{summary.count}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">إجمالي المرحّلة</div>
          <div className="num mt-0.5 text-base font-extrabold text-navy-900">{money(summary.totalBase)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">المرتجعات</div>
          <div className="num mt-0.5 text-base font-extrabold text-warn">{money(summary.returnedBase)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">{isSale ? "المحصّل" : "المدفوع"}</div>
          <div className="num mt-0.5 text-base font-extrabold text-ok">{money(summary.paidBase)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">المتبقي آجل</div>
          <div className="num mt-0.5 text-base font-extrabold text-bad">{money(summary.dueBase)}</div>
        </div>
      </div>

      {/* Invoice Register with Filters */}
      <section className="overflow-hidden rounded-xl border border-line bg-white shadow-sm print-flat">
        <div className="no-print space-y-2.5 border-b border-line p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-navy-900">سجل الفواتير ({filteredDocs.length})</h2>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
              <div className="flex min-w-44 flex-1 items-center gap-1.5 sm:max-w-xs">
                <div className="relative flex-1">
                  <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="بحث برقم الفاتورة، الطرف، أو الصنف…"
                    className="h-9 w-full rounded-lg border border-line bg-paper pe-3 ps-8 text-xs"
                  />
                </div>
                <VoiceInputButton title="بحث في السجل بالصوت" onText={setSearch} />
              </div>
              <Btn size="sm" variant="outline" onClick={handleExportCsv} disabled={filteredDocs.length === 0}>
                <Download size={14} /> تصدير CSV
              </Btn>
              <Btn size="sm" variant={filtersOpen ? "primary" : "secondary"} onClick={() => setFiltersOpen((v) => !v)}>
                <Filter size={14} /> الفلاتر
              </Btn>
            </div>
          </div>

          {filtersOpen && (
            <div className="grid grid-cols-2 gap-2 border-t border-line pt-2.5 sm:grid-cols-5">
              <select value={filterPay} onChange={(e) => setFilterPay(e.target.value as "ALL" | InvoicePayStatus)} className={inputCls}>
                <option value="ALL">كل حالات السداد</option>
                <option value="paid">مدفوعة بالكامل</option>
                <option value="partial">مدفوعة جزئياً</option>
                <option value="unpaid">آجلة غير مدفوعة</option>
              </select>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as "ALL" | "posted" | "draft" | "reversed")} className={inputCls}>
                <option value="ALL">كل الحالات</option>
                <option value="posted">مرحّل</option>
                <option value="draft">مسودة</option>
                <option value="reversed">معكوس</option>
              </select>
              <select value={filterCur} onChange={(e) => setFilterCur(e.target.value as "ALL" | CurCode)} className={inputCls}>
                <option value="ALL">كل العملات</option>
                {CUR_CODES.map((c) => (
                  <option key={c} value={c}>{CURRENCIES[c].name}</option>
                ))}
              </select>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} aria-label="من تاريخ" />
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} aria-label="إلى تاريخ" />
            </div>
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] text-right text-xs">
            <thead className="bg-navy-50 font-bold text-navy-800">
              <tr>
                <th className="px-3 py-2.5">التاريخ</th>
                <th className="px-3 py-2.5">رقم الفاتورة</th>
                <th className="px-3 py-2.5">الطرف</th>
                <th className="px-3 py-2.5">الإجمالي</th>
                <th className="px-3 py-2.5">المرتجع</th>
                <th className="px-3 py-2.5">{isSale ? "المحصّل" : "المدفوع"}</th>
                <th className="px-3 py-2.5">المتبقي</th>
                <th className="px-3 py-2.5 text-center">الحالة</th>
                <th className="no-print px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleDocs.map((entry) => {
                const doc = entry.document!;
                const eff = getInvoiceEffectiveAmounts(entries, entry);
                const overdue = isInvoiceOverdue(entry, eff.dueAmount, today);
                const isDraft = entry.status === "draft";
                const canReverse = entry.status === "posted" && !entry.reversedBy;
                return (
                  <tr key={entry.id} className={entry.reversedBy ? "opacity-60" : ""}>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div>{fmtDate(entry.date)}</div>
                      {doc.dueDate && eff.dueAmount > 0.005 && !isDraft && !entry.reversedBy && (
                        <div className={`text-[10px] ${overdue ? "font-bold text-bad" : "text-muted"}`}>
                          استحقاق {fmtDate(doc.dueDate)}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-bold text-blue-mid" dir="ltr">
                      {entry.no}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-ink">
                      <div>
                        {doc.partyName}
                        {doc.invoiceMode === "free" && <Badge tone="blue" className="ms-1">حرة</Badge>}
                      </div>
                      {(doc.salesRep || doc.costCenter) && (
                        <div className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] font-normal text-muted">
                          {doc.salesRep && <span>مندوب: {doc.salesRep}</span>}
                          {doc.costCenter && <span>مركز: {doc.costCenter}</span>}
                        </div>
                      )}
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 font-bold">{fmtMoney(eff.total, entry.cur)}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-warn">{fmtMoney(eff.returnedAmount, entry.cur)}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-ok" title={eff.settledAfter > 0 ? `منها ${fmtMoney(eff.settledAfter, entry.cur)} ${isSale ? "تحصيلات" : "سداد"} لاحقة` : undefined}>
                      {fmtMoney(eff.paidAmount, entry.cur)}
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-bad">{fmtMoney(eff.dueAmount, entry.cur)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {entry.reversedBy ? (
                          <Badge tone="red">معكوسة</Badge>
                        ) : isDraft ? (
                          <Badge tone="amber">مسودة</Badge>
                        ) : eff.payStatus === "paid" ? (
                          <Badge tone="green">مدفوعة</Badge>
                        ) : eff.payStatus === "partial" ? (
                          <Badge tone="amber">جزئية</Badge>
                        ) : (
                          <Badge tone="navy">آجلة</Badge>
                        )}
                        {overdue && <Badge tone="red">متأخرة</Badge>}
                      </div>
                    </td>
                    <td className="no-print whitespace-nowrap px-2 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" onClick={() => setPrintEntry(entry)} title="طباعة A4 / حراري + QR" className="rounded p-1.5 text-navy-800 hover:bg-blue-soft hover:text-blue-mid">
                          <Printer size={14} />
                        </button>
                        <button type="button" onClick={() => setPrintEntry(entry)} title="مشاركة واتساب" className="rounded p-1.5 text-ok hover:bg-ok-soft">
                          <MessageCircle size={14} />
                        </button>
                        <button type="button" onClick={() => duplicateIntoForm(entry)} title="تكرار الفاتورة" className="rounded p-1.5 text-navy-800 hover:bg-surface-3">
                          <Copy size={14} />
                        </button>
                        {!isDraft && !entry.reversedBy && (
                          <button
                            type="button"
                            onClick={() => openModal({ kind: "return-pre", initialOp: isSale ? "salesReturn" : "purchaseReturn", initialInvoiceId: entry.id })}
                            title="إنشاء مردود مرتبط بالفاتورة"
                            className="rounded p-1.5 text-warn hover:bg-warn-soft"
                          >
                            <RotateCcw size={14} />
                          </button>
                        )}
                        {!isDraft && !entry.reversedBy && eff.dueAmount > 0.005 && (
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                kind: isSale ? "receipt" : "payment",
                                preset: {
                                  partyId: doc.partyId,
                                  invoiceId: entry.id,
                                  amount: eff.dueAmount,
                                  cur: entry.cur,
                                  rate: entry.rate,
                                },
                              })
                            }
                            title={isSale ? "سند قبض للمتبقي" : "سند صرف للمتبقي"}
                            className="rounded p-1.5 text-ok hover:bg-ok-soft"
                          >
                            <Receipt size={14} />
                          </button>
                        )}
                        {isDraft && (
                          <>
                            <button type="button" onClick={() => editDraftIntoForm(entry)} title="تعديل المسودة" className="rounded p-1.5 text-blue-mid hover:bg-blue-soft">
                              <Pencil size={14} />
                            </button>
                            <button type="button" onClick={() => postDraft(entry.id)} title="ترحيل المسودة" className="rounded p-1.5 text-ok hover:bg-ok-soft">
                              <CheckCircle2 size={14} />
                            </button>
                            <button type="button" onClick={() => setDeleteTarget(entry)} title="حذف المسودة" className="rounded p-1.5 text-bad hover:bg-bad-soft">
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                        {canReverse && (
                          <button type="button" onClick={() => setReverseTarget(entry)} title="عكس / حذف ناعم" className="rounded p-1.5 text-bad hover:bg-bad-soft">
                            <Undo2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {visibleDocs.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted">
                    لا توجد فواتير مطابقة للبحث أو الفلاتر الحالية.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="divide-y divide-line md:hidden">
          {visibleDocs.map((entry) => {
            const doc = entry.document!;
            const eff = getInvoiceEffectiveAmounts(entries, entry);
            const overdue = isInvoiceOverdue(entry, eff.dueAmount, today);
            const isDraft = entry.status === "draft";
            const canReverse = entry.status === "posted" && !entry.reversedBy;
            return (
              <div key={entry.id} className={`space-y-2 p-3.5 text-xs ${entry.reversedBy ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-blue-mid" dir="ltr">{entry.no}</span>
                      {doc.invoiceMode === "free" && <Badge tone="blue">حرة</Badge>}
                      <span className="text-[11px] text-muted">{fmtDate(entry.date)}</span>
                    </div>
                    <div className="mt-0.5 truncate font-bold text-navy-900">{doc.partyName}</div>
                    {(doc.salesRep || doc.costCenter) && (
                      <div className="text-[10px] text-muted">
                        {[doc.salesRep && `مندوب: ${doc.salesRep}`, doc.costCenter && `مركز: ${doc.costCenter}`].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    {entry.reversedBy ? (
                      <Badge tone="red">معكوسة</Badge>
                    ) : isDraft ? (
                      <Badge tone="amber">مسودة</Badge>
                    ) : eff.payStatus === "paid" ? (
                      <Badge tone="green">مدفوعة</Badge>
                    ) : eff.payStatus === "partial" ? (
                      <Badge tone="amber">جزئية</Badge>
                    ) : (
                      <Badge tone="navy">آجلة</Badge>
                    )}
                    {overdue && <Badge tone="red">متأخرة</Badge>}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-paper px-2.5 py-2 text-[11px]">
                  <div>
                    <div className="text-muted">الإجمالي</div>
                    <div className="num font-bold text-navy-900">{fmtMoney(eff.total, entry.cur)}</div>
                  </div>
                  <div>
                    <div className="text-muted">{isSale ? "المحصّل" : "المدفوع"}</div>
                    <div className="num font-bold text-ok">{fmtMoney(eff.paidAmount, entry.cur)}</div>
                  </div>
                  <div>
                    <div className="text-muted">المتبقي</div>
                    <div className="num font-bold text-bad">{fmtMoney(eff.dueAmount, entry.cur)}</div>
                  </div>
                </div>
                {doc.dueDate && eff.dueAmount > 0.005 && !isDraft && !entry.reversedBy && (
                  <div className={`text-[10px] ${overdue ? "font-bold text-bad" : "text-muted"}`}>
                    تاريخ الاستحقاق: {fmtDate(doc.dueDate)}
                  </div>
                )}
                <div className="no-print flex flex-wrap items-center justify-end gap-1 pt-0.5">
                  <button type="button" onClick={() => setPrintEntry(entry)} title="طباعة" className="rounded-md border border-line p-1.5 text-navy-800 hover:bg-blue-soft">
                    <Printer size={14} />
                  </button>
                  <button type="button" onClick={() => duplicateIntoForm(entry)} title="تكرار" className="rounded-md border border-line p-1.5 text-navy-800 hover:bg-surface-3">
                    <Copy size={14} />
                  </button>
                  {!isDraft && !entry.reversedBy && (
                    <button
                      type="button"
                      onClick={() => openModal({ kind: "return-pre", initialOp: isSale ? "salesReturn" : "purchaseReturn", initialInvoiceId: entry.id })}
                      title="مردود"
                      className="rounded-md border border-line p-1.5 text-warn hover:bg-warn-soft"
                    >
                      <RotateCcw size={14} />
                    </button>
                  )}
                  {!isDraft && !entry.reversedBy && eff.dueAmount > 0.005 && (
                    <button
                      type="button"
                      onClick={() =>
                        openModal({
                          kind: isSale ? "receipt" : "payment",
                          preset: { partyId: doc.partyId, invoiceId: entry.id, amount: eff.dueAmount, cur: entry.cur, rate: entry.rate },
                        })
                      }
                      title={isSale ? "سند قبض" : "سند صرف"}
                      className="rounded-md border border-line p-1.5 text-ok hover:bg-ok-soft"
                    >
                      <Receipt size={14} />
                    </button>
                  )}
                  {isDraft && (
                    <>
                      <button type="button" onClick={() => editDraftIntoForm(entry)} title="تعديل" className="rounded-md border border-line p-1.5 text-blue-mid hover:bg-blue-soft">
                        <Pencil size={14} />
                      </button>
                      <button type="button" onClick={() => postDraft(entry.id)} title="ترحيل" className="rounded-md border border-line p-1.5 text-ok hover:bg-ok-soft">
                        <CheckCircle2 size={14} />
                      </button>
                      <button type="button" onClick={() => setDeleteTarget(entry)} title="حذف" className="rounded-md border border-line p-1.5 text-bad hover:bg-bad-soft">
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                  {canReverse && (
                    <button type="button" onClick={() => setReverseTarget(entry)} title="عكس" className="rounded-md border border-line p-1.5 text-bad hover:bg-bad-soft">
                      <Undo2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {visibleDocs.length === 0 && (
            <div className="px-4 py-10 text-center text-xs text-muted">
              لا توجد فواتير مطابقة للبحث أو الفلاتر الحالية.
            </div>
          )}
        </div>

        {visibleDocs.length < filteredDocs.length && (
          <div className="no-print flex justify-center border-t border-line bg-paper/40 p-3">
            <Btn
              size="sm"
              onClick={() => setPageState({ key: filterKey, count: visibleCount + PAGE_SIZE })}
            >
              عرض المزيد ({filteredDocs.length - visibleDocs.length} فاتورة متبقية)
            </Btn>
          </div>
        )}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper/70 px-4 py-3 text-xs">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span className="font-bold text-navy-900">
              إجمالي المرحّلة: <b className="num">{money(summary.totalBase)}</b>
            </span>
            <span className="font-bold text-ok">
              {isSale ? "محصّل: " : "مدفوع: "}
              <b className="num">{money(summary.paidBase)}</b>
            </span>
            <span className="font-bold text-bad">
              متبقي: <b className="num">{money(summary.dueBase)}</b>
            </span>
          </div>
          <span className="font-semibold text-muted">المسودات: {summary.draftCount}</span>
        </div>
      </section>

      {scannerOpen && <BarcodeScannerModal onDetected={handleBarcode} onClose={() => setScannerOpen(false)} />}
      {printEntry && <InvoicePrintModal entry={printEntry} onClose={() => setPrintEntry(null)} />}

      {deleteTarget && (
        <Modal
          title="تأكيد حذف مسودة الفاتورة"
          subtitle={`سيتم حذف ${deleteTarget.no} قبل الترحيل.`}
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Btn size="sm" onClick={() => setDeleteTarget(null)}>إلغاء</Btn>
              <Btn
                size="sm"
                variant="danger"
                onClick={() => {
                  const res = deleteDraft(deleteTarget.id);
                  if (res.ok) toast("success", "تم حذف المسودة");
                  else toast("error", "تعذر الحذف", res.error);
                  setDeleteTarget(null);
                }}
              >
                حذف
              </Btn>
            </>
          }
        >
          <p className="text-xs text-ink">{deleteTarget.desc}</p>
        </Modal>
      )}

      {reverseTarget && (
        <Modal
          title="تأكيد عكس الفاتورة"
          subtitle={`سيُنشأ قيد عكسي للفاتورة ${reverseTarget.no} ويبقى السجل الأصلي محفوظاً.`}
          size="sm"
          onClose={() => setReverseTarget(null)}
          footer={
            <>
              <Btn size="sm" onClick={() => setReverseTarget(null)}>تراجع</Btn>
              <Btn size="sm" variant="danger" onClick={handleConfirmReverse}>تأكيد العكس</Btn>
            </>
          }
        >
          <label className="block text-xs">
            <span className="mb-1 block font-bold text-navy-800">سبب العكس (اختياري)</span>
            <input
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="مثال: خطأ في الأسعار أو إلغاء الطلب"
              className={inputCls}
            />
          </label>
        </Modal>
      )}
    </div>
  );
}
