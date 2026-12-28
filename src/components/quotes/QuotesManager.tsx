"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  Repeat2,
  Search,
  Share2,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { QrCodeImg } from "@/components/inventory/BarcodeTools";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls, printModal } from "@/components/ui/ui";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import type { SourceDocumentLine } from "@/lib/demo-data";
import {
  loadQuotes,
  pushToTrash,
  saveQuotes,
  type QuoteDoc,
  type QuoteLine,
  type QuoteStatus,
} from "@/lib/extra-modules-store";
import { CURRENCIES, CUR_CODES, fmtDate, fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";
import { buildInvoiceJournalLines, computeInvoiceTotals } from "@/lib/invoice-utils";
import { getEffectiveAltUnits, loadAllItemMeta, loadUnitCatalog } from "@/lib/items-pos-store";
import { consumePendingPreAction } from "@/lib/quick-forms-store";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
} from "@/lib/activity-isolation";
import { tafqeet } from "@/lib/tafqeet";

const makeQuoteId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

const STATUS_META: Record<QuoteStatus, { label: string; tone: "amber" | "blue" | "red" | "navy" | "green" }> = {
  open: { label: "مفتوح", tone: "amber" },
  accepted: { label: "مقبول", tone: "blue" },
  rejected: { label: "مرفوض", tone: "red" },
  expired: { label: "منتهي", tone: "navy" },
  converted: { label: "محوّل لفاتورة", tone: "green" },
};

function csvCell(val: string | number): string {
  const s = String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function QuotesManager() {
  const { activeCompanyId, businessProfile, company, parties, items, warehouses, rates, submitEntry, toast } = useApp();
  const activeWh = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const [quotes, setQuotes] = useState<QuoteDoc[]>(() => loadQuotes(activeCompanyId));
  const [metaRev, setMetaRev] = useState(0);
  useEffect(() => {
    const sync = () => setMetaRev((v) => v + 1);
    window.addEventListener("mizan-item-meta-updated", sync);
    return () => window.removeEventListener("mizan-item-meta-updated", sync);
  }, []);
  const unitCatalog = useMemo(() => {
    void metaRev;
    return loadUnitCatalog(activeCompanyId, businessProfile.id);
  }, [activeCompanyId, businessProfile.id, metaRev]);
  const itemMeta = useMemo(() => {
    void metaRev;
    return loadAllItemMeta(activeCompanyId);
  }, [activeCompanyId, metaRev]);
  const scopedItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const hiddenOtherCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kind, setKind] = useState<"quote" | "order">("quote");
  const [direction, setDirection] = useState<"sale" | "purchase">("sale");
  const [mode, setMode] = useState<"items" | "free">("items");
  const [partyId, setPartyId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [warehouseId, setWarehouseId] = useState(activeWh[0]?.id ?? "");
  const [validUntil, setValidUntil] = useState("");
  const [invDiscount, setInvDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState("0");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [lineItemCode, setLineItemCode] = useState("");
  const [lineName, setLineName] = useState("");
  const [lineUnit, setLineUnit] = useState("قطعة");
  const [lineUnitFactor, setLineUnitFactor] = useState(1);
  const [lineQty, setLineQty] = useState("1");
  const [linePrice, setLinePrice] = useState("0");
  const [lineDisc, setLineDisc] = useState("0");
  const [errors, setErrors] = useState<string[]>([]);

  // Register filters & print modal
  const [search, setSearch] = useState("");
  const [filterKind, setFilterKind] = useState<"all" | "quote" | "order">("all");
  const [filterStatus, setFilterStatus] = useState<"all" | QuoteStatus>("all");
  const [printDoc, setPrintDoc] = useState<QuoteDoc | null>(null);

  useEffect(() => {
    let cancel = false;
    const id = window.setTimeout(() => { if (!cancel) setQuotes(loadQuotes(activeCompanyId)); }, 0);
    return () => { cancel = true; window.clearTimeout(id); };
  }, [activeCompanyId]);

  // استهلاك بيانات التهيئة القادمة من QuotePreModal
  useEffect(() => {
    const pre = consumePendingPreAction<{
      kind?: "quote" | "order";
      partyId?: string;
      customerName?: string;
      cur?: CurCode;
      mode?: "items" | "free";
      note?: string;
    }>("quote");
    if (!pre) return;
    window.setTimeout(() => {
      if (pre.kind) setKind(pre.kind);
      if (pre.partyId) setPartyId(pre.partyId);
      if (pre.customerName) setPartyName(pre.customerName);
      if (pre.cur) setCur(pre.cur);
      if (pre.mode) setMode(pre.mode);
      if (pre.note) setNote(pre.note);
    }, 0);
  }, []);

  const persist = (next: QuoteDoc[]) => {
    setQuotes(next);
    saveQuotes(activeCompanyId, next);
  };

  const calc = useMemo(() => {
    const lineSub = round2(lines.reduce((s, l) => s + Math.max(0, l.qty * l.price - (l.discount ?? 0)), 0));
    const disc = round2(Math.max(0, Number(invDiscount) || 0));
    const taxable = Math.max(0, round2(lineSub - disc));
    const tRate = Math.max(0, Number(taxRate) || 0);
    const taxAmt = round2(taxable * (tRate / 100));
    return { lineSub, disc, taxable, tRate, taxAmt, total: round2(taxable + taxAmt) };
  }, [lines, invDiscount, taxRate]);

  const resetForm = () => {
    setEditingId(null);
    setLines([]);
    setNote("");
    setPartyId("");
    setPartyName("");
    setValidUntil("");
    setInvDiscount("0");
    setTaxRate("0");
    setErrors([]);
  };

  const addLine = () => {
    const qty = Number(lineQty) || 0;
    const price = Number(linePrice) || 0;
    const discount = round2(Math.max(0, Number(lineDisc) || 0));
    const name = lineName.trim();
    if (!name || qty <= 0 || price < 0) {
      setErrors(["أدخل اسم البند وكمية موجبة وسعراً صالحاً."]);
      return;
    }
    setErrors([]);
    setLines((prev) => [
      ...prev,
      {
        itemCode: lineItemCode || undefined,
        name,
        unit: lineUnit || "قطعة",
        qty,
        price,
        ...(discount > 0 ? { discount } : {}),
        ...(lineUnitFactor !== 1 ? { unitFactor: lineUnitFactor } : {}),
      },
    ]);
    setLineItemCode("");
    setLineName("");
    setLineUnit("قطعة");
    setLineUnitFactor(1);
    setLineQty("1");
    setLinePrice("0");
    setLineDisc("0");
  };

  const saveQuote = () => {
    const resolvedName = partyName.trim() || parties.find((p) => p.id === partyId)?.name || (direction === "sale" ? "عميل عام" : "مورد عام");
    if (lines.length === 0) { setErrors(["أضف بنداً واحداً على الأقل."]); return; }
    const prefix = kind === "quote" ? "QT" : "ORD";
    const rate = cur === company.baseCurrency ? 1 : rates[cur] || 1;

    if (editingId) {
      persist(
        quotes.map((q) =>
          q.id === editingId
            ? {
                ...q,
                kind,
                direction,
                partyId: partyId || undefined,
                partyName: resolvedName,
                cur,
                rate,
                mode,
                warehouseId: mode === "items" ? warehouseId : undefined,
                validUntil: validUntil || undefined,
                note: note.trim(),
                lines,
                invoiceDiscount: calc.disc || undefined,
                taxRate: calc.tRate || undefined,
                taxAmount: calc.taxAmt || undefined,
                total: calc.total,
              }
            : q,
        ),
      );
      toast("success", "تم تحديث المستند", resolvedName);
      resetForm();
      return;
    }

    const doc: QuoteDoc = {
      id: makeQuoteId(prefix),
      no: `${prefix}-${String(quotes.length + 1).padStart(4, "0")}`,
      kind,
      direction,
      date: localISODate(),
      validUntil: validUntil || undefined,
      partyId: partyId || undefined,
      partyName: resolvedName,
      cur,
      rate,
      mode,
      warehouseId: mode === "items" ? warehouseId : undefined,
      note: note.trim(),
      lines,
      invoiceDiscount: calc.disc || undefined,
      taxRate: calc.tRate || undefined,
      taxAmount: calc.taxAmt || undefined,
      total: calc.total,
      status: "open",
    };
    persist([doc, ...quotes]);
    resetForm();
    toast("success", kind === "quote" ? "تم حفظ عرض السعر" : "تم حفظ الطلبية", doc.no);
  };

  const editQuoteIntoForm = (q: QuoteDoc) => {
    setEditingId(q.id);
    setKind(q.kind);
    setDirection(q.direction);
    setMode(q.mode);
    setPartyId(q.partyId ?? "");
    setPartyName(q.partyName);
    setCur(q.cur);
    setWarehouseId(q.warehouseId || activeWh[0]?.id || "");
    setValidUntil(q.validUntil ?? "");
    setInvDiscount(String(q.invoiceDiscount ?? 0));
    setTaxRate(String(q.taxRate ?? 0));
    setNote(q.note);
    setLines(q.lines);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const convertQuoteToOrder = (q: QuoteDoc) => {
    const ord: QuoteDoc = {
      ...q,
      id: makeQuoteId("ORD"),
      no: `ORD-${String(quotes.length + 1).padStart(4, "0")}`,
      kind: "order",
      date: localISODate(),
      status: "open",
      note: `${q.note ? q.note + " — " : ""}محوّل من عرض سعر ${q.no}`,
    };
    persist([ord, ...quotes.map((x) => (x.id === q.id ? { ...x, status: "accepted" as QuoteStatus } : x))]);
    toast("success", "تم تحويل عرض السعر إلى طلبية", ord.no);
  };

  const updateStatus = (id: string, status: QuoteStatus) => {
    persist(quotes.map((q) => (q.id === id ? { ...q, status } : q)));
  };

  const convertToInvoice = (q: QuoteDoc) => {
    if (q.status === "converted") return;
    const rate = q.cur === company.baseCurrency ? 1 : rates[q.cur] || q.rate || 1;
    const isSale = q.direction === "sale";
    const whId = q.warehouseId || activeWh[0]?.id;
    const hasStockItems = q.mode === "items" && Boolean(whId) && q.lines.some((l) => Boolean(l.itemCode));

    const calcInv = computeInvoiceTotals({
      kind: q.direction,
      lines: q.lines.map((l) => {
        const it = items.find((c) => c.code === l.itemCode);
        return {
          itemCode: l.itemCode ?? "FREE",
          itemName: l.name,
          unit: l.unit,
          quantity: l.qty,
          unitFactor: l.unitFactor ?? 1,
          unitPrice: l.price,
          discount: l.discount ?? 0,
          isFree: !l.itemCode || q.mode === "free",
          unitCostBase: it?.cost,
        };
      }),
      invoiceDiscountValue: q.invoiceDiscount ?? 0,
      invoiceDiscountType: "amount",
      taxRate: q.taxRate ?? 0,
      extraCharges: 0,
      paidAmount: 0,
      rate,
    });

    const docLines: SourceDocumentLine[] = q.lines.map((l, idx) => {
      const it = items.find((c) => c.code === l.itemCode);
      const factor = l.unitFactor && l.unitFactor > 0 ? l.unitFactor : 1;
      const baseQty = round2(l.qty * factor);
      const net = calcInv.lineTotals[idx] ?? round2(l.qty * l.price - (l.discount ?? 0));
      return {
        itemCode: l.itemCode || "FREE",
        itemName: l.name,
        unit: it?.unit ?? l.unit,
        quantity: baseQty,
        unitPrice: factor === 1 ? l.price : round2(l.price / factor),
        lineTotal: net,
        ...(l.discount ? { discount: l.discount } : {}),
        ...(!l.itemCode || q.mode === "free" ? { isFree: true } : {}),
        ...(isSale && it ? { costTotal: round2((baseQty * it.cost) / rate) } : {}),
        ...(factor !== 1 ? { displayUnit: l.unit, unitFactor: factor, displayQty: l.qty } : {}),
      };
    });

    const journalLines = buildInvoiceJournalLines({
      kind: q.direction,
      calc: calcInv,
      partyId: q.partyId,
      includeCogs: isSale && hasStockItems,
    });

    const res = submitEntry(
      {
        date: localISODate(),
        type: isSale ? "sales" : "purchase",
        cur: q.cur,
        rate,
        auto: true,
        desc: `فاتورة ${isSale ? "بيع" : "شراء"} من ${q.kind === "quote" ? "عرض سعر" : "طلبية"} ${q.no} — ${q.partyName}`,
        lines: journalLines,
        document: {
          kind: q.direction,
          partyId: q.partyId ?? "",
          partyName: q.partyName,
          paidAmount: 0,
          dueAmount: calcInv.grandTotal,
          warehouseId: hasStockItems ? whId : undefined,
          subtotal: calcInv.grossSubtotal,
          discountTotal: calcInv.totalDiscount,
          taxRate: q.taxRate ?? 0,
          taxAmount: calcInv.taxAmount,
          note: q.note || `محوّل من ${q.no}`,
          invoiceMode: hasStockItems ? "items" : "free",
          lines: docLines,
        },
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    persist(quotes.map((row) => (row.id === q.id ? { ...row, status: "converted", convertedEntryNo: res.entry?.no } : row)));
    toast("success", "تم التحويل إلى فاتورة مرحّلة (مع تحديث المخزون والسجل)", res.entry?.no);
  };

  const deleteQuote = (q: QuoteDoc) => {
    pushToTrash(activeCompanyId, {
      kind: "quote",
      title: `${q.kind === "quote" ? "عرض سعر" : "طلبية"} ${q.no}`,
      partyName: q.partyName,
      amount: q.total,
      cur: q.cur,
      payload: q,
    });
    persist(quotes.filter((r) => r.id !== q.id));
    toast("info", "نُقل المستند إلى سلة المحذوفات", q.no);
  };

  const buildWhatsAppHref = (q: QuoteDoc) => {
    const p = parties.find((x) => x.id === q.partyId);
    const ps = loadPrintSettings();
    const linesTxt = q.lines.map((l) => `- ${l.name}: ${l.qty} × ${l.price} = ${round2(l.qty * l.price - (l.discount ?? 0))}`).join("\n");
    const msg = `${q.kind === "quote" ? "عرض سعر" : "طلبية"} رقم ${q.no}\nالعميل/المورد: ${q.partyName}\nالتاريخ: ${q.date}${q.validUntil ? `\nصالح حتى: ${q.validUntil}` : ""}\n${linesTxt}\nالإجمالي: ${fmtMoney(q.total, q.cur)}\n${company.name}`;
    return buildWhatsAppUrl(p?.phone || "", msg, ps.whatsappCountryCode);
  };

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((row) => {
      if (filterKind !== "all" && row.kind !== filterKind) return false;
      if (filterStatus !== "all" && row.status !== filterStatus) return false;
      if (q && !`${row.no} ${row.partyName} ${row.note}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [quotes, search, filterKind, filterStatus]);

  const exportCsv = () => {
    const header = ["الرقم", "النوع", "الاتجاه", "الطرف", "التاريخ", "صالح حتى", "العملة", "الإجمالي", "الحالة", "رقم الفاتورة"];
    const rows = filteredQuotes.map((r) => [
      r.no, r.kind === "quote" ? "عرض سعر" : "طلبية", r.direction === "sale" ? "بيع" : "شراء",
      r.partyName, r.date, r.validUntil ?? "", r.cur, r.total, STATUS_META[r.status]?.label ?? r.status, r.convertedEntryNo ?? "",
    ]);
    const csv = "\uFEFF" + [header.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quotes-orders-${localISODate()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المبيعات والمشتريات / <span className="font-bold text-navy-800">عروض الأسعار والطلبيات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">عروض الأسعار والطلبيات</h1>
          <p className="text-xs text-muted">مع الخصم والضريبة وتاريخ الصلاحية وتحويل مباشر لفاتورة مخزنية مكتملة وطباعة PDF + QR.</p>
        </div>
        <div className="no-print flex gap-1.5">
          <Btn size="sm" variant="outline" onClick={exportCsv} disabled={filteredQuotes.length === 0}><Download size={14} /> CSV</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة السجل</Btn>
        </div>
      </header>

      <ErrorList errors={errors} />

      <Panel
        title={editingId ? "تعديل عرض سعر / طلبية" : "إنشاء عرض سعر أو طلبية جديدة"}
        icon={<FileSpreadsheet size={16} className="text-blue-mid" />}
        bodyClass="p-4 space-y-3"
        className="no-print"
      >
        {editingId && (
          <div className="flex items-center justify-between rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
            <span>وضع تعديل مستند مفتوح</span>
            <button type="button" onClick={resetForm} className="rounded bg-white px-2.5 py-1 text-[11px] text-navy-900 shadow-sm">إلغاء التعديل</button>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="نوع المستند">
            <select value={kind} onChange={(e) => setKind(e.target.value as "quote" | "order")} className={inputCls}>
              <option value="quote">عرض سعر</option>
              <option value="order">طلبية</option>
            </select>
          </Field>
          <Field label="الاتجاه">
            <select value={direction} onChange={(e) => setDirection(e.target.value as "sale" | "purchase")} className={inputCls}>
              <option value="sale">بيع (عميل)</option>
              <option value="purchase">شراء (مورد)</option>
            </select>
          </Field>
          <Field label="نمط البنود">
            <select value={mode} onChange={(e) => setMode(e.target.value as "items" | "free")} className={inputCls}>
              <option value="items">أصناف من المخزون</option>
              <option value="free">بنود حرة</option>
            </select>
          </Field>
          <Field label="العملة">
            <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
              {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
            </select>
          </Field>
          <Field label="العميل / المورد المسجل">
            <select value={partyId} onChange={(e) => {
              const id = e.target.value;
              setPartyId(id);
              const found = parties.find((p) => p.id === id);
              if (found) setPartyName(found.name);
            }} className={inputCls}>
              <option value="">— حر / غير مسجل —</option>
              {parties.filter((p) => p.active !== false).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="اسم العميل / المورد"><input value={partyName} onChange={(e) => setPartyName(e.target.value)} className={inputCls} placeholder="اسم العميل" /></Field>
          <Field label="صالح حتى (اختياري)"><input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={inputCls} /></Field>
          {mode === "items" && (
            <Field label="المستودع (عند التحويل)">
              <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
                {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
          )}
        </div>

        <div className="space-y-2 rounded-lg border border-line bg-slate-50 p-3">
          <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-2 lg:grid-cols-7">
            {mode === "items" && (
              <Field label={hiddenOtherCount > 0 ? `اختيار صنف (معزول · ${hiddenOtherCount} مخفي)` : "اختيار صنف"}>
                <select value={lineItemCode} onChange={(e) => {
                  const code = e.target.value;
                  setLineItemCode(code);
                  const it = scopedItems.find((i) => i.code === code);
                  if (it) { setLineName(it.name); setLineUnit(it.unit); setLineUnitFactor(1); setLinePrice(String(direction === "sale" ? it.price : it.cost)); }
                }} className={inputCls}>
                  <option value="">— اختر —</option>
                  {scopedItems.filter((i) => i.active !== false).map((it) => <option key={it.code} value={it.code}>{it.name}</option>)}
                </select>
              </Field>
            )}
            <Field label="الوصف / الصنف" className={mode === "free" ? "lg:col-span-2" : ""}><input value={lineName} onChange={(e) => setLineName(e.target.value)} className={inputCls} /></Field>
            <Field label="الوحدة">
              {(() => {
                const it = mode === "items" ? items.find((i) => i.code === lineItemCode) : undefined;
                const alts = it ? getEffectiveAltUnits(it, itemMeta[it.code]) : [];
                if (it && alts.length > 0) {
                  return (
                    <select value={lineUnit} onChange={(e) => {
                      const chosen = e.target.value;
                      setLineUnit(chosen);
                      if (chosen === it.unit) { setLineUnitFactor(1); setLinePrice(String(direction === "sale" ? it.price : it.cost)); }
                      else {
                        const alt = alts.find((u) => u.name === chosen);
                        if (alt) { setLineUnitFactor(alt.factor); setLinePrice(String(direction === "sale" ? alt.price : (alt.cost ?? round2(it.cost * alt.factor)))); }
                      }
                    }} className={inputCls}>
                      <option value={it.unit}>{it.unit}</option>
                      {alts.map((u) => <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>)}
                    </select>
                  );
                }
                return (
                  <>
                    <input value={lineUnit} onChange={(e) => setLineUnit(e.target.value)} list="mizan-quote-units" className={inputCls} />
                    <datalist id="mizan-quote-units">{unitCatalog.map((u) => <option key={u} value={u} />)}</datalist>
                  </>
                );
              })()}
            </Field>
            <Field label="الكمية"><input type="number" min="0.01" step="any" value={lineQty} onChange={(e) => setLineQty(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="السعر"><input type="number" min="0" step="any" value={linePrice} onChange={(e) => setLinePrice(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="خصم السطر"><input type="number" min="0" step="any" value={lineDisc} onChange={(e) => setLineDisc(e.target.value)} className={`${inputCls} num`} /></Field>
            <Btn variant="primary" onClick={addLine}><Plus size={14} /> إضافة</Btn>
          </div>

          {lines.length > 0 && (
            <div className="mt-2 overflow-x-auto rounded border border-line bg-white">
              <table className="w-full text-xs">
                <thead className="bg-navy-50 font-bold"><tr><th className="p-2 text-start">البند</th><th className="p-2 text-center">الكمية</th><th className="p-2 text-end">السعر</th><th className="p-2 text-end">الخصم</th><th className="p-2 text-end">الصافي</th><th className="p-2" /></tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="p-2 font-semibold">{l.name} ({l.unit})</td>
                      <td className="num p-2 text-center">{l.qty}</td>
                      <td className="num p-2 text-end">{fmtMoney(l.price, cur)}</td>
                      <td className="num p-2 text-end text-muted">{l.discount ? fmtMoney(l.discount, cur) : "—"}</td>
                      <td className="num p-2 text-end font-bold">{fmtMoney(round2(l.qty * l.price - (l.discount ?? 0)), cur)}</td>
                      <td className="p-2 text-center"><button type="button" onClick={() => setLines(lines.filter((_, idx) => idx !== i))} className="text-bad"><Trash2 size={13} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 items-end gap-2.5 sm:grid-cols-4">
          <Field label="خصم إضافي على المستند"><input type="number" min="0" step="any" value={invDiscount} onChange={(e) => setInvDiscount(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="الضريبة (%)"><input type="number" min="0" max="100" step="any" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label="ملاحظة / شروط" className="sm:col-span-2"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="صلاحية العرض، شروط التوصيل…" /></Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
          <div className="text-sm font-extrabold text-navy-900">
            الإجمالي: <span className="num text-blue-mid">{fmtMoney(calc.total, cur)}</span>
            {calc.taxAmt > 0 && <span className="ms-2 text-[11px] font-semibold text-muted">(شامل ضريبة {fmtMoney(calc.taxAmt, cur)})</span>}
          </div>
          <Btn variant="primary" onClick={saveQuote}>{editingId ? "حفظ التعديل" : `حفظ ${kind === "quote" ? "عرض السعر" : "الطلبية"}`}</Btn>
        </div>
      </Panel>

      <Panel title={`سجل عروض الأسعار والطلبيات (${filteredQuotes.length})`}>
        <div className="no-print flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث برقم المستند أو الطرف…" className="h-9 w-full rounded-md border border-line bg-paper pe-3 ps-8 text-xs" />
          </div>
          <select value={filterKind} onChange={(e) => setFilterKind(e.target.value as "all" | "quote" | "order")} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
            <option value="all">الكل (عروض/طلبيات)</option>
            <option value="quote">عروض أسعار</option>
            <option value="order">طلبيات</option>
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as "all" | QuoteStatus)} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
            <option value="all">كل الحالات</option>
            {(Object.keys(STATUS_META) as QuoteStatus[]).map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
          </select>
        </div>

        <div className="hidden scroll-thin overflow-x-auto md:block">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">الرقم</th>
                <th className="px-3 py-2 text-start">النوع</th>
                <th className="px-3 py-2 text-start">العميل/المورد</th>
                <th className="px-3 py-2 text-start">التاريخ</th>
                <th className="px-3 py-2 text-end">الإجمالي</th>
                <th className="px-3 py-2 text-center">الحالة</th>
                <th className="no-print px-3 py-2 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredQuotes.map((q) => {
                const st = STATUS_META[q.status] ?? STATUS_META.open;
                return (
                  <tr key={q.id} className="border-t border-line">
                    <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{q.no}</td>
                    <td className="px-3 py-2 text-xs">{q.kind === "quote" ? "عرض سعر" : "طلبية"} ({q.direction === "sale" ? "بيع" : "شراء"})</td>
                    <td className="px-3 py-2 font-semibold">{q.partyName}</td>
                    <td className="num px-3 py-2 text-xs">
                      <div>{fmtDate(q.date)}</div>
                      {q.validUntil && <div className="text-[10px] text-muted">حتى {fmtDate(q.validUntil)}</div>}
                    </td>
                    <td className="num px-3 py-2 text-end font-bold">{fmtMoney(q.total, q.cur)}</td>
                    <td className="px-3 py-2 text-center">
                      {q.status === "converted" ? (
                        <Badge tone="green">محوّل ({q.convertedEntryNo})</Badge>
                      ) : (
                        <select value={q.status} onChange={(e) => updateStatus(q.id, e.target.value as QuoteStatus)} className="h-7 rounded border border-line bg-white px-1.5 text-[11px] font-bold">
                          {(["open", "accepted", "rejected", "expired"] as QuoteStatus[]).map((s) => (
                            <option key={s} value={s}>{STATUS_META[s].label}</option>
                          ))}
                        </select>
                      )}
                      {q.status !== "converted" && <Badge tone={st.tone} className="ms-1 hidden print:inline-flex">{st.label}</Badge>}
                    </td>
                    <td className="no-print px-3 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <Btn size="sm" variant="ghost" onClick={() => setPrintDoc(q)} title="طباعة A4 + QR"><Printer size={14} /></Btn>
                        {q.status !== "converted" && (
                          <>
                            <Btn size="sm" variant="ghost" onClick={() => editQuoteIntoForm(q)} title="تعديل"><Pencil size={14} className="text-blue-mid" /></Btn>
                            {q.kind === "quote" && (
                              <Btn size="sm" variant="ghost" onClick={() => convertQuoteToOrder(q)} title="تحويل لطلبية"><Repeat2 size={14} className="text-navy-800" /></Btn>
                            )}
                            <Btn size="sm" variant="primary" onClick={() => convertToInvoice(q)}><ArrowUpRight size={13} /> فاتورة</Btn>
                          </>
                        )}
                        <a href={buildWhatsAppHref(q)} target="_blank" rel="noopener noreferrer" title="مشاركة واتساب" className="grid h-8 w-8 place-items-center rounded text-ok hover:bg-ok-soft"><Share2 size={14} /></a>
                        <Btn size="sm" variant="ghost" onClick={() => deleteQuote(q)} title="نقل لسلة المحذوفات"><Trash2 size={14} className="text-bad" /></Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredQuotes.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">لا توجد عروض أسعار أو طلبيات مطابقة.</td></tr>}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="divide-y divide-line md:hidden">
          {filteredQuotes.map((q) => {
            const st = STATUS_META[q.status] ?? STATUS_META.open;
            return (
              <div key={q.id} className="space-y-2 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-blue-mid" dir="ltr">{q.no}</div>
                    <div className="font-bold text-navy-900">{q.partyName}</div>
                    <div className="text-[11px] text-muted">{q.kind === "quote" ? "عرض سعر" : "طلبية"} · {fmtDate(q.date)}</div>
                  </div>
                  <Badge tone={st.tone}>{q.status === "converted" ? `محوّل (${q.convertedEntryNo})` : st.label}</Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="num text-sm font-extrabold text-navy-900">{fmtMoney(q.total, q.cur)}</span>
                  <div className="no-print flex items-center gap-1">
                    <button type="button" onClick={() => setPrintDoc(q)} className="rounded border border-line p-1.5"><Printer size={14} /></button>
                    {q.status !== "converted" && (
                      <>
                        <button type="button" onClick={() => editQuoteIntoForm(q)} className="rounded border border-line p-1.5 text-blue-mid"><Pencil size={14} /></button>
                        <button type="button" onClick={() => convertToInvoice(q)} className="rounded bg-accent px-2 py-1 text-[11px] font-bold text-accent-ink">فاتورة</button>
                      </>
                    )}
                    <a href={buildWhatsAppHref(q)} target="_blank" rel="noopener noreferrer" className="rounded border border-line p-1.5 text-ok"><Share2 size={14} /></a>
                    <button type="button" onClick={() => deleteQuote(q)} className="rounded border border-line p-1.5 text-bad"><Trash2 size={14} /></button>
                  </div>
                </div>
              </div>
            );
          })}
          {filteredQuotes.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد مستندات مطابقة.</div>}
        </div>
      </Panel>

      {/* نافذة طباعة عرض السعر / الطلبية */}
      {printDoc && (
        <Modal
          title={`${printDoc.kind === "quote" ? "عرض سعر" : "طلبية"} — ${printDoc.no}`}
          subtitle={`${company.name} · ${printDoc.partyName}`}
          size="lg"
          onClose={() => setPrintDoc(null)}
          headerExtra={
            <div className="no-print flex gap-1.5">
              <Btn size="sm" onClick={() => printModal(false)}><Printer size={13} /> A4</Btn>
              <Btn size="sm" onClick={() => printModal(true)}><Printer size={13} /> 80mm</Btn>
            </div>
          }
          footer={<Btn size="sm" onClick={() => setPrintDoc(null)} className="no-print">إغلاق</Btn>}
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-start justify-between gap-4 border-b-2 border-accent pb-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-extrabold text-navy-900">{company.name}</h3>
                <div className="text-muted">إلى: <b className="text-navy-900">{printDoc.partyName}</b></div>
                <div className="text-muted">التاريخ: <b>{fmtDate(printDoc.date)}</b>{printDoc.validUntil ? ` · صالح حتى: ${fmtDate(printDoc.validUntil)}` : ""}</div>
              </div>
              <QrCodeImg value={`${company.name}|${printDoc.no}|${printDoc.date}|${printDoc.total} ${printDoc.cur}`} size={72} alt="QR" />
            </div>
            <table className="w-full text-xs">
              <thead className="bg-navy-50 font-bold">
                <tr>
                  <th className="p-2 text-start">البند</th>
                  <th className="p-2 text-center">الكمية</th>
                  <th className="p-2 text-end">السعر</th>
                  <th className="p-2 text-end">الخصم</th>
                  <th className="p-2 text-end">الصافي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {printDoc.lines.map((l, i) => (
                  <tr key={i}>
                    <td className="p-2 font-semibold">{l.name} ({l.unit})</td>
                    <td className="num p-2 text-center">{l.qty}</td>
                    <td className="num p-2 text-end">{fmtMoney(l.price, printDoc.cur)}</td>
                    <td className="num p-2 text-end">{l.discount ? fmtMoney(l.discount, printDoc.cur) : "—"}</td>
                    <td className="num p-2 text-end font-bold">{fmtMoney(round2(l.qty * l.price - (l.discount ?? 0)), printDoc.cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="space-y-1 rounded-lg bg-navy-50 p-3">
              {Boolean(printDoc.invoiceDiscount) && <div className="flex justify-between"><span>خصم إضافي</span><b className="num">{fmtMoney(printDoc.invoiceDiscount ?? 0, printDoc.cur)}</b></div>}
              {Boolean(printDoc.taxAmount) && <div className="flex justify-between"><span>الضريبة ({printDoc.taxRate}%)</span><b className="num">{fmtMoney(printDoc.taxAmount ?? 0, printDoc.cur)}</b></div>}
              <div className="flex justify-between border-t border-line pt-1.5 text-sm font-extrabold text-navy-900"><span>الإجمالي</span><span className="num">{fmtMoney(printDoc.total, printDoc.cur)}</span></div>
              <div className="pt-1 text-[11px] font-bold text-muted">{tafqeet(printDoc.total, printDoc.cur)}</div>
            </div>
            {printDoc.note && <div className="text-muted">ملاحظات: {printDoc.note}</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}
