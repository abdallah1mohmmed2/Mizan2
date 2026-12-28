"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  Printer,
  RefreshCw,
  ScanBarcode,
  Search,
  Tag,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { BarcodeScannerModal } from "@/components/inventory/BarcodeTools";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { entryTotalBase } from "@/lib/accounting";
import type { SourceDocumentLine } from "@/lib/demo-data";
import {
  loadStocktakes,
  pushToTrash,
  saveStocktakes,
  type StocktakeCountRow,
  type StocktakeSession,
} from "@/lib/extra-modules-store";
import { CUR_CODES, CURRENCIES, fmtDate, fmtMoney, fmtNum, localISODate, round2, type CurCode } from "@/lib/format";
import { itemWarehouseBalance } from "@/lib/inventory";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
} from "@/lib/activity-isolation";
import { findItemByBarcodeOrUnit, loadAllItemMeta } from "@/lib/items-pos-store";

type Tab = "stocktake" | "pricing" | "fx-audit";

function csvCell(val: string | number): string {
  const s = String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const csv = "\uFEFF" + [header.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AuditToolsManager() {
  const { activeCompanyId, businessProfile, company, items, warehouses, entries, rates, updateItem, submitEntry, openModal, toast } = useApp();
  const [tab, setTab] = useState<Tab>("stocktake");
  const [errors, setErrors] = useState<string[]>([]);

  // Stocktake state
  const [sessions, setSessions] = useState<StocktakeSession[]>(() => loadStocktakes(activeCompanyId));
  const [stWh, setStWh] = useState(warehouses.find((w) => w.active)?.id ?? warehouses[0]?.id ?? "WH-MAIN");
  const [stName, setStName] = useState("");
  const [stMode, setStMode] = useState<"summary" | "expiry">("summary");
  const [stBlind, setStBlind] = useState(true);
  const [stNote, setStNote] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [rowSearch, setRowSearch] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);

  // Bulk price updater state
  const [priceFilter, setPriceFilter] = useState<"all" | "loss" | "low">("all");
  const [priceSearch, setPriceSearch] = useState("");
  const [sellRule, setSellRule] = useState<"keepMargin" | "fixedMargin" | "noChange">("fixedMargin");
  const [fixedMarginPct, setFixedMarginPct] = useState("20");
  const [roundStep, setRoundStep] = useState<"1" | "10" | "100">("1");
  const [selectedItemCodes, setSelectedItemCodes] = useState<Set<string>>(new Set());
  const [confirmPriceOpen, setConfirmPriceOpen] = useState(false);

  // FX audit state
  const [selectedFxIds, setSelectedFxIds] = useState<Set<string>>(new Set());
  const [fxCurFilter, setFxCurFilter] = useState<"ALL" | CurCode>("ALL");
  const [fxSeverityFilter, setFxSeverityFilter] = useState<"all" | "critical" | "warn" | "ok">("all");
  const [fxSearch, setFxSearch] = useState("");
  const [fxFrom, setFxFrom] = useState("");
  const [fxTo, setFxTo] = useState("");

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
  const scopedItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const hiddenOtherCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const activeWh = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const activeItems = useMemo(() => scopedItems.filter((i) => i.active !== false), [scopedItems]);

  useEffect(() => {
    let cancel = false;
    const id = window.setTimeout(() => { if (!cancel) setSessions(loadStocktakes(activeCompanyId)); }, 0);
    return () => { cancel = true; window.clearTimeout(id); };
  }, [activeCompanyId]);

  const persistSessions = (next: StocktakeSession[]) => {
    setSessions(next);
    saveStocktakes(activeCompanyId, next);
  };

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  const startSession = () => {
    if (!activeWh.some((w) => w.id === stWh)) {
      setErrors(["اختر مستودعاً نشطاً لبدء الجرد."]);
      return;
    }
    const rows: StocktakeCountRow[] = activeItems.map((it) => {
      const bookQty = itemWarehouseBalance(entries, items, warehouses, it.code, stWh);
      return {
        itemCode: it.code,
        itemName: it.name,
        unit: it.unit,
        bookQty,
        countedQty: stBlind ? 0 : bookQty,
        expiryDate: stMode === "expiry" ? itemMeta[it.code]?.expiryDate : undefined,
        cost: it.cost,
      };
    });
    const sess: StocktakeSession = {
      id: `ST-${Date.now()}`,
      name: stName.trim() || `جرد ${localISODate()}`,
      warehouseId: stWh,
      date: localISODate(),
      mode: stMode,
      blind: stBlind,
      note: stNote.trim(),
      status: "open",
      rows,
    };
    persistSessions([sess, ...sessions]);
    setActiveSessionId(sess.id);
    setStName("");
    setStNote("");
    setRowSearch("");
    setErrors([]);
    toast("success", "بدأت جلسة الجرد", `${sess.name} (${rows.length} صنف نشط)`);
  };

  const updateRow = (code: string, patch: Partial<StocktakeCountRow>) => {
    if (!activeSession || activeSession.status === "posted") return;
    persistSessions(
      sessions.map((s) =>
        s.id === activeSession.id
          ? { ...s, rows: s.rows.map((r) => (r.itemCode === code ? { ...r, ...patch } : r)) }
          : s,
      ),
    );
  };

  const handleBarcodeCount = (code: string) => {
    setScannerOpen(false);
    if (!activeSession || activeSession.status === "posted") return;
    const match = findItemByBarcodeOrUnit(activeItems, itemMeta, code);
    if (!match) {
      toast("warn", "لم يُعثر على الصنف", `الباركود: ${code}`);
      return;
    }
    const row = activeSession.rows.find((r) => r.itemCode === match.item.code);
    if (!row) {
      toast("warn", "الصنف غير مدرج في هذه الجلسة", match.item.name);
      return;
    }
    const inc = match.altUnit ? match.altUnit.factor : 1;
    updateRow(row.itemCode, { countedQty: round2(row.countedQty + inc) });
    setRowSearch(match.item.code);
    toast("success", `تم عدّ ${match.item.name}`, `الكمية الجديدة: ${round2(row.countedQty + inc)} ${row.unit}`);
  };

  const sessionStats = useMemo(() => {
    if (!activeSession) return { surplusVal: 0, shortageVal: 0, netVal: 0, surplusCount: 0, shortageCount: 0 };
    let surplusVal = 0;
    let shortageVal = 0;
    let surplusCount = 0;
    let shortageCount = 0;
    for (const r of activeSession.rows) {
      const diff = round2(r.countedQty - r.bookQty);
      if (diff > 0.0001) { surplusVal += diff * r.cost; surplusCount += 1; }
      else if (diff < -0.0001) { shortageVal += Math.abs(diff) * r.cost; shortageCount += 1; }
    }
    return {
      surplusVal: round2(surplusVal),
      shortageVal: round2(shortageVal),
      netVal: round2(surplusVal - shortageVal),
      surplusCount,
      shortageCount,
    };
  }, [activeSession]);

  const visibleSessionRows = useMemo(() => {
    if (!activeSession) return [];
    const q = rowSearch.trim().toLowerCase();
    if (!q) return activeSession.rows;
    return activeSession.rows.filter(
      (r) => r.itemName.toLowerCase().includes(q) || r.itemCode.toLowerCase().includes(q),
    );
  }, [activeSession, rowSearch]);

  const postStocktake = () => {
    if (!activeSession || activeSession.status === "posted") return;
    const surplusLines: SourceDocumentLine[] = [];
    const shortageLines: SourceDocumentLine[] = [];

    for (const r of activeSession.rows) {
      const diff = round2(r.countedQty - r.bookQty);
      if (Math.abs(diff) <= 0.0001) continue;
      const qty = Math.abs(diff);
      const val = round2(qty * r.cost);
      const line: SourceDocumentLine = {
        itemCode: r.itemCode,
        itemName: r.itemName,
        unit: r.unit,
        quantity: qty,
        unitPrice: r.cost,
        lineTotal: val,
        costTotal: val,
      };
      if (diff > 0) surplusLines.push(line);
      else shortageLines.push(line);
    }

    let inNo: string | undefined;
    let outNo: string | undefined;
    const date = localISODate();

    if (surplusLines.length > 0) {
      const total = round2(surplusLines.reduce((s, l) => s + l.lineTotal, 0));
      if (total > 0) {
        const res = submitEntry(
          {
            date,
            type: "adjustment",
            cur: company.baseCurrency,
            rate: 1,
            auto: true,
            desc: `فائض جلسة جرد: ${activeSession.name}`,
            lines: [
              { acc: "1131", dr: total, cr: 0, memo: activeSession.name },
              { acc: "4202", dr: 0, cr: total, memo: "فائض جرد" },
            ],
            document: {
              kind: "stockIn",
              partyId: "",
              partyName: "تسوية فائض جرد",
              paidAmount: 0,
              dueAmount: 0,
              warehouseId: activeSession.warehouseId,
              note: activeSession.note || activeSession.name,
              lines: surplusLines,
            },
          },
          "post",
        );
        if (!res.ok) { setErrors(res.errors); return; }
        inNo = res.entry?.no;
      }
    }

    if (shortageLines.length > 0) {
      const total = round2(shortageLines.reduce((s, l) => s + l.lineTotal, 0));
      if (total > 0) {
        const res = submitEntry(
          {
            date,
            type: "adjustment",
            cur: company.baseCurrency,
            rate: 1,
            auto: true,
            desc: `عجز جلسة جرد: ${activeSession.name}`,
            lines: [
              { acc: "5210", dr: total, cr: 0, memo: "عجز جرد" },
              { acc: "1131", dr: 0, cr: total, memo: activeSession.name },
            ],
            document: {
              kind: "stockOut",
              partyId: "",
              partyName: "تسوية عجز جرد",
              paidAmount: 0,
              dueAmount: 0,
              warehouseId: activeSession.warehouseId,
              note: activeSession.note || activeSession.name,
              lines: shortageLines,
            },
          },
          "post",
        );
        if (!res.ok) { setErrors(res.errors); return; }
        outNo = res.entry?.no;
      }
    }

    persistSessions(
      sessions.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              status: "posted",
              adjustmentEntryNo: inNo ?? outNo,
              adjustmentOutEntryNo: inNo && outNo ? outNo : undefined,
              postedAt: new Date().toISOString(),
            }
          : s,
      ),
    );
    setErrors([]);
    toast(
      "success",
      "تم اعتماد جلسة الجرد وتحديث أرصدة المستودع",
      [inNo && `فائض: ${inNo}`, outNo && `عجز: ${outNo}`].filter(Boolean).join(" · ") || "لا توجد فروقات جردية",
    );
  };

  const exportSessionCsv = () => {
    if (!activeSession) return;
    const showBook = !activeSession.blind || activeSession.status === "posted";
    downloadCsv(
      `stocktake-${activeSession.id}.csv`,
      ["رمز الصنف", "اسم الصنف", "الوحدة", "الرصيد الدفتري", "المعدود فعلياً", "الفرق", "التكلفة", "قيمة الفرق", "تاريخ الانتهاء"],
      activeSession.rows.map((r) => {
        const diff = round2(r.countedQty - r.bookQty);
        return [
          r.itemCode,
          r.itemName,
          r.unit,
          showBook ? r.bookQty : "مخفي",
          r.countedQty,
          showBook ? diff : "—",
          r.cost,
          showBook ? round2(diff * r.cost) : "—",
          r.expiryDate ?? "",
        ];
      }),
    );
  };

  // Pricing computed (exclude archived items)
  const lossCount = activeItems.filter((i) => i.price < i.cost).length;
  const lowCount = activeItems.filter((i) => i.stock <= i.reorder).length;
  const filteredItems = useMemo(() => {
    const q = priceSearch.trim().toLowerCase();
    return activeItems.filter((it) => {
      if (priceFilter === "loss" && it.price >= it.cost) return false;
      if (priceFilter === "low" && it.stock > it.reorder) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeItems, priceFilter, priceSearch]);

  const computeSuggestedPrice = (cost: number, currentPrice: number) => {
    if (sellRule === "noChange") return currentPrice;
    const step = Number(roundStep) || 1;
    let raw = currentPrice;
    if (sellRule === "fixedMargin") raw = cost * (1 + (Number(fixedMarginPct) || 0) / 100);
    else if (sellRule === "keepMargin") {
      const margin = cost > 0 && currentPrice > cost ? (currentPrice - cost) / cost : 0.15;
      raw = cost * (1 + margin);
    }
    return round2(Math.round(raw / step) * step);
  };

  const priceTargets = useMemo(() => {
    if (selectedItemCodes.size === 0) return filteredItems;
    return filteredItems.filter((i) => selectedItemCodes.has(i.code));
  }, [filteredItems, selectedItemCodes]);

  const applyBulkPricing = () => {
    let updated = 0;
    for (const it of priceTargets) {
      const nextPrice = computeSuggestedPrice(it.cost, it.price);
      if (Math.abs(nextPrice - it.price) > 0.001) {
        const res = updateItem(it.code, {
          code: it.code,
          barcode: it.barcode,
          name: it.name,
          unit: it.unit,
          cost: it.cost,
          price: nextPrice,
          stock: it.stock,
          reorder: it.reorder,
          active: it.active,
        });
        if (res.ok) updated += 1;
      }
    }
    setConfirmPriceOpen(false);
    setSelectedItemCodes(new Set());
    toast("success", "تم تحديث أسعار الأصناف", `عدد الأصناف المحدّثة: ${updated}`);
  };

  // FX Audit
  const fxAnomalies = useMemo(() => {
    const q = fxSearch.trim().toLowerCase();
    return entries
      .filter((e) => e.status === "posted" && !e.reversedBy && e.cur !== company.baseCurrency)
      .filter((e) => (fxCurFilter === "ALL" ? true : e.cur === fxCurFilter))
      .filter((e) => (!fxFrom || e.date >= fxFrom) && (!fxTo || e.date <= fxTo))
      .map((e) => {
        const currentRate = rates[e.cur] || 1;
        const recorded = e.baseRate ?? e.rate;
        const pctDiff = currentRate > 0 ? Math.abs((recorded - currentRate) / currentRate) * 100 : 0;
        const origTotal = entryTotalBase(e) / (recorded || 1);
        const impactBase = round2(origTotal * (currentRate - recorded));
        const severity: "critical" | "warn" | "ok" = pctDiff >= 15 ? "critical" : pctDiff >= 5 ? "warn" : "ok";
        return { entry: e, recorded, currentRate, pctDiff, impactBase, severity };
      })
      .filter((row) => (fxSeverityFilter === "all" ? true : row.severity === fxSeverityFilter))
      .filter((row) => !q || row.entry.no.toLowerCase().includes(q) || row.entry.desc.toLowerCase().includes(q))
      .sort((a, b) => b.pctDiff - a.pctDiff);
  }, [entries, company.baseCurrency, rates, fxCurFilter, fxFrom, fxTo, fxSeverityFilter, fxSearch]);

  const exportFxCsv = () => {
    const rows = (selectedFxIds.size > 0 ? fxAnomalies.filter((r) => selectedFxIds.has(r.entry.id)) : fxAnomalies);
    downloadCsv(
      `fx-audit-${localISODate()}.csv`,
      ["رقم القيد", "التاريخ", "البيان", "العملة", "السعر المسجل", "السعر الحالي", "نسبة التفاوت %", "الأثر المالي بالعملة الأساسية"],
      rows.map((r) => [r.entry.no, r.entry.date, r.entry.desc, r.entry.cur, r.recorded, r.currentRate, round2(r.pctDiff), r.impactBase]),
    );
  };

  const postFxDiffAdjustment = () => {
    const chosen = fxAnomalies.filter((r) => selectedFxIds.has(r.entry.id) && Math.abs(r.impactBase) >= 0.01);
    if (chosen.length === 0) {
      toast("warn", "اختر قيداً واحداً على الأقل له فرق صرف قابل للتسوية.");
      return;
    }
    const netImpact = round2(chosen.reduce((s, r) => s + r.impactBase, 0));
    if (Math.abs(netImpact) < 0.01) {
      toast("info", "صافي فروق الصرف للقيود المحددة يساوي صفراً.");
      return;
    }
    const absVal = Math.abs(netImpact);
    const memo = `تسوية فروق صرف لـ ${chosen.length} قيد (${chosen.map((c) => c.entry.no).join(", ")})`;
    const res = submitEntry(
      {
        date: localISODate(),
        type: "fx",
        cur: company.baseCurrency,
        rate: 1,
        auto: false,
        desc: memo,
        lines:
          netImpact > 0
            ? [
                { acc: "1101", dr: absVal, cr: 0, memo },
                { acc: "4201", dr: 0, cr: absVal, memo: "أرباح فروق عملة" },
              ]
            : [
                { acc: "5209", dr: absVal, cr: 0, memo: "خسائر فروق عملة" },
                { acc: "1101", dr: 0, cr: absVal, memo },
              ],
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    setSelectedFxIds(new Set());
    toast("success", "تم ترحيل قيد تسوية فروق العملة", res.entry?.no);
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المخزون والتدقيق / <span className="font-bold text-navy-800">أدوات الجرد والتسعير والتدقيق</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">جلسات الجرد وتحديث الأسعار وتدقيق العملات</h1>
          <p className="text-xs text-muted">
            جرد أعمى حسب رصيد المستودع الفعلي مع ترحيل مستندات فائض/عجز، تحديث جماعي انتقائي للأسعار، وتدقيق فروق الصرف.
            {hiddenOtherCount > 0 && <Badge tone="blue" className="ms-2 text-[10px]">معزول · {hiddenOtherCount} مخفي</Badge>}
          </p>
        </div>
        <Btn size="sm" onClick={() => window.print()} className="no-print"><Printer size={14} /> طباعة</Btn>
      </header>

      <div role="tablist" className="no-print flex flex-wrap gap-1.5 rounded-lg border border-line bg-white p-1">
        {([
          ["stocktake", "جلسات الجرد (الأعمى)", <ClipboardCheck key="a" size={15} />],
          ["pricing", "تحديث أسعار الأصناف", <Tag key="b" size={15} />],
          ["fx-audit", "تدقيق أسعار صرف الفواتير", <AlertTriangle key="c" size={15} />],
        ] as const).map(([k, l, ic]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setErrors([]); }}
            className={`flex min-w-40 flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold ${tab === k ? "bg-accent text-accent-ink" : "text-navy-800 hover:bg-surface-2"}`}>
            {ic}{l}
          </button>
        ))}
      </div>

      <ErrorList errors={errors} />

      {tab === "stocktake" && (
        <div className="space-y-4">
          <Panel title="بدء جلسة جرد جديدة" icon={<ClipboardCheck size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3" className="no-print">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="اسم الجلسة"><input value={stName} onChange={(e) => setStName(e.target.value)} className={inputCls} placeholder="جرد ربع سنوي" /></Field>
              <Field label="المستودع">
                <select value={stWh} onChange={(e) => setStWh(e.target.value)} className={inputCls}>
                  {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              <Field label="نمط الجرد">
                <select value={stMode} onChange={(e) => setStMode(e.target.value as "summary" | "expiry")} className={inputCls}>
                  <option value="summary">إجمالي بدون تواريخ</option>
                  <option value="expiry">مفصل مع تاريخ الانتهاء</option>
                </select>
              </Field>
              <Btn variant="primary" onClick={startSession}>بدء الجرد</Btn>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs font-bold text-navy-900">
                <input type="checkbox" checked={stBlind} onChange={(e) => setStBlind(e.target.checked)} />
                جرد أعمى (إخفاء الرصيد الدفتري أثناء العد)
              </label>
              <input value={stNote} onChange={(e) => setStNote(e.target.value)} className={`${inputCls} max-w-md`} placeholder="ملاحظات الجلسة" />
            </div>
          </Panel>

          <div className="no-print grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sessions.map((s) => (
              <div key={s.id} className={`rounded-lg border p-3 ${activeSessionId === s.id ? "border-accent bg-navy-50" : "border-line bg-white"}`}>
                <div className="flex items-center justify-between gap-2">
                  <button onClick={() => setActiveSessionId(s.id)} className="text-start font-bold text-navy-900 hover:underline">{s.name}</button>
                  <Badge tone={s.status === "posted" ? "green" : "amber"}>{s.status === "posted" ? "معتمد" : "مفتوح"}</Badge>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                  <span>{fmtDate(s.date)} • {warehouses.find((w) => w.id === s.warehouseId)?.name ?? s.warehouseId} • {s.blind ? "أعمى" : "ظاهر"}</span>
                  <button onClick={() => {
                    pushToTrash(activeCompanyId, { kind: "stocktake", title: s.name, partyName: s.warehouseId, payload: s });
                    persistSessions(sessions.filter((x) => x.id !== s.id));
                    if (activeSessionId === s.id) setActiveSessionId(null);
                  }} className="text-bad hover:underline">حذف</button>
                </div>
              </div>
            ))}
          </div>

          {activeSession && (
            <Panel
              title={`أصناف الجلسة: ${activeSession.name}`}
              actions={
                activeSession.status === "open" ? (
                  <div className="no-print flex flex-wrap gap-1.5">
                    <Btn size="sm" variant="outline" onClick={exportSessionCsv}><Download size={13} /> CSV</Btn>
                    <Btn size="sm" variant="primary" onClick={postStocktake}><CheckCircle2 size={14} /> اعتماد وترحيل</Btn>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Btn size="sm" variant="outline" onClick={exportSessionCsv} className="no-print"><Download size={13} /> CSV</Btn>
                    <Badge tone="green">
                      معتمدة {[activeSession.adjustmentEntryNo, activeSession.adjustmentOutEntryNo].filter(Boolean).join(" · ")}
                    </Badge>
                  </div>
                )
              }
            >
              {/* Summary & search bar */}
              <div className="no-print space-y-2.5 border-b border-line p-3">
                {(!activeSession.blind || activeSession.status === "posted") && (
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-ok-soft px-3 py-2">
                      <div className="text-[10px] font-bold text-ok">فائض ({sessionStats.surplusCount})</div>
                      <div className="num font-extrabold text-ok">{fmtMoney(sessionStats.surplusVal, company.baseCurrency)}</div>
                    </div>
                    <div className="rounded-lg bg-bad-soft px-3 py-2">
                      <div className="text-[10px] font-bold text-bad">عجز ({sessionStats.shortageCount})</div>
                      <div className="num font-extrabold text-bad">{fmtMoney(sessionStats.shortageVal, company.baseCurrency)}</div>
                    </div>
                    <div className="rounded-lg bg-navy-50 px-3 py-2">
                      <div className="text-[10px] font-bold text-muted">صافي الفرق</div>
                      <div className={`num font-extrabold ${sessionStats.netVal >= 0 ? "text-ok" : "text-bad"}`}>{fmtMoney(sessionStats.netVal, company.baseCurrency)}</div>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-44 flex-1">
                    <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input value={rowSearch} onChange={(e) => setRowSearch(e.target.value)} placeholder="بحث بالاسم أو الرمز…" className="h-9 w-full rounded-md border border-line bg-paper pe-3 ps-8 text-xs" />
                  </div>
                  {activeSession.status === "open" && (
                    <Btn size="sm" variant="outline" onClick={() => setScannerOpen(true)}><ScanBarcode size={14} /> عدّ بالباركود</Btn>
                  )}
                </div>
              </div>

              {/* Desktop table */}
              <div className="hidden scroll-thin overflow-x-auto md:block">
                <table className="w-full min-w-[660px] text-xs">
                  <thead className="bg-navy-50 font-bold">
                    <tr>
                      <th className="p-2.5 text-start">الصنف</th>
                      <th className="p-2.5 text-center">
                        {activeSession.blind && activeSession.status === "open" ? (
                          <span className="inline-flex items-center gap-1"><EyeOff size={12} /> الدفتري (مخفي)</span>
                        ) : (
                          <span className="inline-flex items-center gap-1"><Eye size={12} /> الدفتري</span>
                        )}
                      </th>
                      <th className="p-2.5 text-center">المعدود فعلياً</th>
                      {activeSession.mode === "expiry" && <th className="p-2.5 text-center">تاريخ الانتهاء</th>}
                      <th className="p-2.5 text-center">الفرق</th>
                      <th className="p-2.5 text-end">قيمة الفرق</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleSessionRows.map((r) => {
                      const showBook = !activeSession.blind || activeSession.status === "posted";
                      const diff = round2(r.countedQty - r.bookQty);
                      return (
                        <tr key={r.itemCode} className="border-t border-line">
                          <td className="p-2.5 font-semibold">{r.itemName} <span className="text-muted">({r.itemCode})</span></td>
                          <td className="num p-2.5 text-center">{showBook ? r.bookQty : "•••"}</td>
                          <td className="p-2.5 text-center">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              disabled={activeSession.status === "posted"}
                              value={r.countedQty}
                              onChange={(e) => updateRow(r.itemCode, { countedQty: Math.max(0, Number(e.target.value) || 0) })}
                              className="num h-8 w-24 rounded border border-line px-2 text-center disabled:bg-slate-100"
                            />
                          </td>
                          {activeSession.mode === "expiry" && (
                            <td className="p-2.5 text-center">
                              <input
                                type="date"
                                disabled={activeSession.status === "posted"}
                                value={r.expiryDate ?? ""}
                                onChange={(e) => updateRow(r.itemCode, { expiryDate: e.target.value })}
                                className="h-8 rounded border border-line px-2 text-xs disabled:bg-slate-100"
                              />
                            </td>
                          )}
                          <td className={`num p-2.5 text-center font-bold ${!showBook ? "text-muted" : diff === 0 ? "text-ok" : "text-bad"}`}>
                            {showBook ? (diff > 0 ? `+${diff}` : diff) : "—"}
                          </td>
                          <td className={`num p-2.5 text-end font-bold ${!showBook ? "text-muted" : diff === 0 ? "text-muted" : diff > 0 ? "text-ok" : "text-bad"}`}>
                            {showBook ? fmtMoney(diff * r.cost, company.baseCurrency) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="divide-y divide-line md:hidden">
                {visibleSessionRows.map((r) => {
                  const showBook = !activeSession.blind || activeSession.status === "posted";
                  const diff = round2(r.countedQty - r.bookQty);
                  return (
                    <div key={r.itemCode} className="space-y-2 p-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-navy-900">{r.itemName}</div>
                          <div className="text-[10px] text-muted">{r.itemCode} · {r.unit}</div>
                        </div>
                        <span className={`num font-bold ${!showBook ? "text-muted" : diff === 0 ? "text-ok" : "text-bad"}`}>
                          {showBook ? (diff > 0 ? `+${diff}` : diff) : "مخفي"}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded bg-paper px-2.5 py-1.5">
                          <div className="text-[10px] text-muted">الدفتري</div>
                          <div className="num font-bold">{showBook ? r.bookQty : "•••"}</div>
                        </div>
                        <label className="block">
                          <span className="text-[10px] text-muted">المعدود فعلياً</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            disabled={activeSession.status === "posted"}
                            value={r.countedQty}
                            onChange={(e) => updateRow(r.itemCode, { countedQty: Math.max(0, Number(e.target.value) || 0) })}
                            className="num h-8 w-full rounded border border-line px-2 disabled:bg-slate-100"
                          />
                        </label>
                      </div>
                      {activeSession.mode === "expiry" && (
                        <input
                          type="date"
                          disabled={activeSession.status === "posted"}
                          value={r.expiryDate ?? ""}
                          onChange={(e) => updateRow(r.itemCode, { expiryDate: e.target.value })}
                          className="h-8 w-full rounded border border-line px-2 text-xs disabled:bg-slate-100"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}
        </div>
      )}

      {tab === "pricing" && (
        <Panel title="تحديث أسعار الأصناف الجماعي" icon={<Tag size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-4">
            <Field label="قاعدة سعر البيع">
              <select value={sellRule} onChange={(e) => setSellRule(e.target.value as "keepMargin" | "fixedMargin" | "noChange")} className={inputCls}>
                <option value="fixedMargin">نسبة ربح ثابتة فوق التكلفة</option>
                <option value="keepMargin">نفس نسبة الربح الحالية</option>
                <option value="noChange">بدون تغيير</option>
              </select>
            </Field>
            <Field label="نسبة الربح (%)"><input type="number" min="0" value={fixedMarginPct} disabled={sellRule !== "fixedMargin"} onChange={(e) => setFixedMarginPct(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="التقريب لأقرب">
              <select value={roundStep} onChange={(e) => setRoundStep(e.target.value as "1" | "10" | "100")} className={inputCls}>
                <option value="1">1</option>
                <option value="10">10</option>
                <option value="100">100</option>
              </select>
            </Field>
            <Btn variant="primary" onClick={() => setConfirmPriceOpen(true)} disabled={priceTargets.length === 0}>
              تطبيق على {selectedItemCodes.size > 0 ? `المحدد (${priceTargets.length})` : `الظاهرة (${priceTargets.length})`}
            </Btn>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Btn size="sm" variant={priceFilter === "all" ? "primary" : "ghost"} onClick={() => setPriceFilter("all")}>النشطة ({activeItems.length})</Btn>
            <Btn size="sm" variant={priceFilter === "loss" ? "danger" : "ghost"} onClick={() => setPriceFilter("loss")}>تُباع بخسارة ({lossCount})</Btn>
            <Btn size="sm" variant={priceFilter === "low" ? "primary" : "ghost"} onClick={() => setPriceFilter("low")}>منخفضة المخزون ({lowCount})</Btn>
            <input value={priceSearch} onChange={(e) => setPriceSearch(e.target.value)} className={`${inputCls} ms-auto max-w-xs`} placeholder="بحث باسم الصنف أو الرمز…" />
          </div>

          <div className="hidden scroll-thin overflow-x-auto rounded border border-line md:block">
            <table className="w-full min-w-[680px] text-xs">
              <thead className="bg-navy-50 font-bold">
                <tr>
                  <th className="w-10 p-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={filteredItems.length > 0 && filteredItems.every((i) => selectedItemCodes.has(i.code))}
                      onChange={(e) => setSelectedItemCodes(e.target.checked ? new Set(filteredItems.map((i) => i.code)) : new Set())}
                    />
                  </th>
                  <th className="p-2.5 text-start">الصنف</th>
                  <th className="p-2.5 text-end">التكلفة</th>
                  <th className="p-2.5 text-end">البيع الحالي</th>
                  <th className="p-2.5 text-end">البيع المقترح</th>
                  <th className="p-2.5 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((it) => {
                  const nextPrice = computeSuggestedPrice(it.cost, it.price);
                  return (
                    <tr key={it.code} className="border-t border-line">
                      <td className="p-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedItemCodes.has(it.code)}
                          onChange={(e) => {
                            const next = new Set(selectedItemCodes);
                            if (e.target.checked) next.add(it.code);
                            else next.delete(it.code);
                            setSelectedItemCodes(next);
                          }}
                        />
                      </td>
                      <td className="p-2.5 font-semibold">{it.name} <span className="text-muted">({it.code})</span></td>
                      <td className="num p-2.5 text-end">{fmtMoney(it.cost, company.baseCurrency)}</td>
                      <td className="num p-2.5 text-end">{fmtMoney(it.price, company.baseCurrency)}</td>
                      <td className="num p-2.5 text-end font-bold text-blue-mid">{fmtMoney(nextPrice, company.baseCurrency)}</td>
                      <td className="p-2.5 text-center">{it.price < it.cost ? <Badge tone="red">خسارة</Badge> : <Badge tone="green">سليم</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-line rounded border border-line md:hidden">
            {filteredItems.map((it) => {
              const nextPrice = computeSuggestedPrice(it.cost, it.price);
              return (
                <div key={it.code} className="space-y-1.5 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-bold text-navy-900">
                      <input
                        type="checkbox"
                        checked={selectedItemCodes.has(it.code)}
                        onChange={(e) => {
                          const next = new Set(selectedItemCodes);
                          if (e.target.checked) next.add(it.code);
                          else next.delete(it.code);
                          setSelectedItemCodes(next);
                        }}
                      />
                      {it.name}
                    </label>
                    {it.price < it.cost ? <Badge tone="red">خسارة</Badge> : <Badge tone="green">سليم</Badge>}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div><span className="text-muted">تكلفة:</span> <b className="num">{fmtMoney(it.cost, company.baseCurrency)}</b></div>
                    <div><span className="text-muted">حالي:</span> <b className="num">{fmtMoney(it.price, company.baseCurrency)}</b></div>
                    <div><span className="text-muted">مقترح:</span> <b className="num text-blue-mid">{fmtMoney(nextPrice, company.baseCurrency)}</b></div>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {tab === "fx-audit" && (
        <Panel title="تدقيق أسعار صرف الفواتير والقيود الأجنبية" icon={<RefreshCw size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
          <div className="rounded-md bg-blue-soft p-3 text-xs text-blue-mid">
            يفحص هذا التقرير القيود الأجنبية مقارنة بسعر الصرف الحالي لرصد الشذوذ والأثر المالي. يمكنك تحديد القيود وترحيل قيد تسوية فروق عملة أو تصديرها CSV دون المساس بالسعر التاريخي المحفوظ داخل القيود.
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <input value={fxSearch} onChange={(e) => setFxSearch(e.target.value)} placeholder="بحث برقم القيد/البيان…" className={inputCls} />
            <select value={fxCurFilter} onChange={(e) => setFxCurFilter(e.target.value as "ALL" | CurCode)} className={inputCls}>
              <option value="ALL">كل العملات</option>
              {CUR_CODES.filter((c) => c !== company.baseCurrency).map((c) => (
                <option key={c} value={c}>{CURRENCIES[c].name}</option>
              ))}
            </select>
            <select value={fxSeverityFilter} onChange={(e) => setFxSeverityFilter(e.target.value as "all" | "critical" | "warn" | "ok")} className={inputCls}>
              <option value="all">كل الدرجات</option>
              <option value="critical">شذوذ حرج (≥15%)</option>
              <option value="warn">تفاوت (5–15%)</option>
              <option value="ok">سليم (&lt;5%)</option>
            </select>
            <input type="date" value={fxFrom} onChange={(e) => setFxFrom(e.target.value)} className={inputCls} aria-label="من تاريخ" />
            <input type="date" value={fxTo} onChange={(e) => setFxTo(e.target.value)} className={inputCls} aria-label="إلى تاريخ" />
          </div>

          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted">المحدد: {selectedFxIds.size} من {fxAnomalies.length}</span>
            <div className="flex flex-wrap gap-1.5">
              <Btn size="sm" variant="outline" onClick={exportFxCsv} disabled={fxAnomalies.length === 0}><Download size={13} /> تصدير CSV</Btn>
              <Btn size="sm" variant="primary" onClick={postFxDiffAdjustment} disabled={selectedFxIds.size === 0}>ترحيل تسوية فروق عملة</Btn>
            </div>
          </div>

          <div className="hidden scroll-thin overflow-x-auto rounded border border-line md:block">
            <table className="w-full min-w-[780px] text-xs">
              <thead className="bg-navy-50 font-bold">
                <tr>
                  <th className="w-10 p-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={fxAnomalies.length > 0 && selectedFxIds.size === fxAnomalies.length}
                      onChange={(e) => setSelectedFxIds(e.target.checked ? new Set(fxAnomalies.map((x) => x.entry.id)) : new Set())}
                    />
                  </th>
                  <th className="p-2.5 text-start">رقم القيد</th>
                  <th className="p-2.5 text-start">التاريخ</th>
                  <th className="p-2.5 text-center">العملة</th>
                  <th className="p-2.5 text-end">السعر المسجل</th>
                  <th className="p-2.5 text-end">السعر الحالي</th>
                  <th className="p-2.5 text-end">الأثر المالي</th>
                  <th className="p-2.5 text-center">التفاوت</th>
                </tr>
              </thead>
              <tbody>
                {fxAnomalies.map((row) => (
                  <tr key={row.entry.id} className="border-t border-line hover:bg-blue-soft/30">
                    <td className="p-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedFxIds.has(row.entry.id)}
                        onChange={(e) => {
                          const next = new Set(selectedFxIds);
                          if (e.target.checked) next.add(row.entry.id);
                          else next.delete(row.entry.id);
                          setSelectedFxIds(next);
                        }}
                      />
                    </td>
                    <td className="num p-2.5">
                      <button type="button" onClick={() => openModal({ kind: "entry", id: row.entry.id })} className="font-bold text-blue-mid hover:underline">
                        {row.entry.no}
                      </button>
                    </td>
                    <td className="num p-2.5">{fmtDate(row.entry.date)}</td>
                    <td className="p-2.5 text-center font-bold">{row.entry.cur}</td>
                    <td className="num p-2.5 text-end">{fmtNum(row.recorded, 2)}</td>
                    <td className="num p-2.5 text-end">{fmtNum(row.currentRate, 2)}</td>
                    <td className={`num p-2.5 text-end font-bold ${row.impactBase >= 0 ? "text-ok" : "text-bad"}`}>
                      {fmtMoney(row.impactBase, company.baseCurrency)}
                    </td>
                    <td className="p-2.5 text-center">
                      <Badge tone={row.severity === "critical" ? "red" : row.severity === "warn" ? "amber" : "green"}>
                        {fmtNum(row.pctDiff, 1)}% {row.severity === "critical" ? "شذوذ حرج" : row.severity === "warn" ? "تفاوت" : "سليم"}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {fxAnomalies.length === 0 && (
                  <tr><td colSpan={8} className="p-6 text-center text-muted">لا توجد قيود أجنبية مطابقة للفلتر الحالي.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-line rounded border border-line md:hidden">
            {fxAnomalies.map((row) => (
              <div key={row.entry.id} className="space-y-1.5 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedFxIds.has(row.entry.id)}
                      onChange={(e) => {
                        const next = new Set(selectedFxIds);
                        if (e.target.checked) next.add(row.entry.id);
                        else next.delete(row.entry.id);
                        setSelectedFxIds(next);
                      }}
                    />
                    <button type="button" onClick={() => openModal({ kind: "entry", id: row.entry.id })} className="font-mono font-bold text-blue-mid hover:underline">{row.entry.no}</button>
                  </label>
                  <Badge tone={row.severity === "critical" ? "red" : row.severity === "warn" ? "amber" : "green"}>{fmtNum(row.pctDiff, 1)}%</Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div><span className="text-muted">مسجل:</span> <b className="num">{fmtNum(row.recorded, 2)}</b></div>
                  <div><span className="text-muted">حالي:</span> <b className="num">{fmtNum(row.currentRate, 2)}</b></div>
                  <div><span className="text-muted">الأثر:</span> <b className={`num ${row.impactBase >= 0 ? "text-ok" : "text-bad"}`}>{fmtMoney(row.impactBase, company.baseCurrency)}</b></div>
                </div>
              </div>
            ))}
            {fxAnomalies.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد قيود أجنبية مطابقة.</div>}
          </div>
        </Panel>
      )}

      {scannerOpen && <BarcodeScannerModal onDetected={handleBarcodeCount} onClose={() => setScannerOpen(false)} />}

      {confirmPriceOpen && (
        <Modal
          title="تأكيد تحديث الأسعار الجماعي"
          subtitle={`سيتم تطبيق قاعدة التسعير الجديدة على ${priceTargets.length} صنف نشط.`}
          size="sm"
          onClose={() => setConfirmPriceOpen(false)}
          footer={
            <>
              <Btn size="sm" onClick={() => setConfirmPriceOpen(false)}>إلغاء</Btn>
              <Btn size="sm" variant="primary" onClick={applyBulkPricing}>تأكيد التحديث</Btn>
            </>
          }
        >
          <p className="text-xs text-ink">
            هل أنت متأكد من تحديث أسعار البيع للأصناف {selectedItemCodes.size > 0 ? "المحددة" : "الظاهرة في الجدول"}؟
          </p>
        </Modal>
      )}
    </div>
  );
}
