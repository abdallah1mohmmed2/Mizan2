"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Download, Eye, PackageCheck, Plus, Printer, Search, Trash2, Undo2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls } from "@/components/ui/ui";
import type { JEntry, SourceDocumentLine } from "@/lib/demo-data";
import { fmtDate, fmtMoney, localISODate, round2 } from "@/lib/format";
import { itemWarehouseBalance } from "@/lib/inventory";
import { filterItemsByActivity } from "@/lib/activity-isolation";
import { getEffectiveAltUnits, type ItemExtendedMeta } from "@/lib/items-pos-store";
import { consumePendingPreAction } from "@/lib/quick-forms-store";
import { downloadCsv } from "@/lib/reports";

type VoucherRow = { itemCode: string; unit: string; qty: string };
const emptyRow = (): VoucherRow => ({ itemCode: "", unit: "", qty: "1" });

export function StockVouchersSection({ itemMeta }: { itemMeta: Record<string, ItemExtendedMeta> }) {
  const { items, warehouses, entries, accounts, company, businessProfile, submitEntry, reverseEntry, openModal, toast } = useApp();
  const activeWh = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const activeItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, businessProfile.id).filter((i) => i.active !== false),
    [items, itemMeta, businessProfile.id],
  );

  // Voucher state
  const [stockAction, setStockAction] = useState<"stockIn" | "stockOut">("stockIn");
  const leafAccounts = useMemo(() => accounts.filter((account) => account.leaf && (stockAction === "stockIn" ? account.type === "revenue" || account.type === "equity" || account.type === "liability" : account.type === "expense")), [accounts, stockAction]);
  const [stockWh, setStockWh] = useState(activeWh[0]?.id ?? "");
  const [stockDate, setStockDate] = useState(localISODate);
  const [stockRef, setStockRef] = useState("");
  const [stockNote, setStockNote] = useState("");
  const [stockCounterAcc, setStockCounterAcc] = useState("4202");
  const [voucherRows, setVoucherRows] = useState<VoucherRow[]>([emptyRow()]);

  // Transfer state
  const [trFrom, setTrFrom] = useState(activeWh[0]?.id ?? "");
  const [trTo, setTrTo] = useState(activeWh[1]?.id ?? activeWh[0]?.id ?? "");
  const [trDate, setTrDate] = useState(localISODate);
  const [trRef, setTrRef] = useState("");
  const [trNote, setTrNote] = useState("");
  const [transferRows, setTransferRows] = useState<VoucherRow[]>([emptyRow()]);

  // Register filters
  const [regSearch, setRegSearch] = useState("");
  const [regKind, setRegKind] = useState<"all" | "stockIn" | "stockOut" | "transfer">("all");
  const [regWh, setRegWh] = useState("all");
  const [regFrom, setRegFrom] = useState("");
  const [regTo, setRegTo] = useState("");
  const [reverseTarget, setReverseTarget] = useState<JEntry | null>(null);
  const [reverseReason, setReverseReason] = useState("");

  useEffect(() => {
    const pre = consumePendingPreAction<{
      kind?: "stockIn" | "stockOut" | "transfer";
      warehouseId?: string;
      toWarehouseId?: string;
      note?: string;
    }>("stock-voucher");
    if (!pre) return;
    window.setTimeout(() => {
      if (pre.kind === "stockIn" || pre.kind === "stockOut") {
        setStockAction(pre.kind);
        setStockCounterAcc(pre.kind === "stockIn" ? "4202" : "5210");
        if (pre.warehouseId) setStockWh(pre.warehouseId);
        if (pre.note) setStockNote(pre.note);
      } else if (pre.kind === "transfer") {
        if (pre.warehouseId) setTrFrom(pre.warehouseId);
        if (pre.toWarehouseId) setTrTo(pre.toWarehouseId);
        if (pre.note) setTrNote(pre.note);
      }
    }, 0);
  }, []);

  const rowHelper = (row: VoucherRow) => {
    const item = activeItems.find((i) => i.code === row.itemCode);
    const alts = item ? getEffectiveAltUnits(item, itemMeta[item.code]) : [];
    const alt = alts.find((u) => u.name === row.unit);
    const factor = alt ? alt.factor : 1;
    const baseQty = round2((Number(row.qty) || 0) * factor);
    return { item, alts, alt, factor, baseQty };
  };

  const handleActionChange = (next: "stockIn" | "stockOut") => {
    setStockAction(next);
    setStockCounterAcc(next === "stockIn" ? "4202" : "5210");
  };

  const saveStockVoucher = () => {
    if (!activeWh.some((w) => w.id === stockWh)) {
      toast("error", "اختر مستودعاً نشطاً.");
      return;
    }
    if (company.closedThrough && stockDate <= company.closedThrough) {
      toast("error", "الفترة المالية مغلقة", `لا يمكن الترحيل بتاريخ ${stockDate} (مغلق حتى ${company.closedThrough}).`);
      return;
    }
    const valid = voucherRows.filter((r) => r.itemCode);
    if (valid.length === 0) { toast("error", "أضف صنفاً واحداً على الأقل."); return; }

    const docLines: SourceDocumentLine[] = [];
    const outRequested = new Map<string, number>();

    for (const r of valid) {
      const { item, alt, factor, baseQty } = rowHelper(r);
      const dispQty = Number(r.qty) || 0;
      if (!item || dispQty <= 0 || item.cost <= 0) {
        toast("error", "بيانات السطر غير مكتملة", "تأكد من الكمية الموجبة ووجود تكلفة للصنف.");
        return;
      }
      const val = round2(baseQty * item.cost);
      docLines.push({
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        quantity: baseQty,
        unitPrice: item.cost,
        lineTotal: val,
        costTotal: val,
        ...(alt ? { displayUnit: alt.name, unitFactor: factor, displayQty: dispQty } : {}),
      });
      if (stockAction === "stockOut") {
        outRequested.set(item.code, (outRequested.get(item.code) ?? 0) + baseQty);
      }
    }

    if (stockAction === "stockOut") {
      for (const [code, reqQty] of outRequested) {
        const avail = itemWarehouseBalance(entries, items, warehouses, code, stockWh);
        if (reqQty > avail + 0.0001) {
          const nm = items.find((i) => i.code === code)?.name ?? code;
          toast("error", "الرصيد غير كافٍ", `«${nm}»: المطلوب ${reqQty} والمتاح ${avail}.`);
          return;
        }
      }
    }

    const total = round2(docLines.reduce((s, l) => s + l.lineTotal, 0));
    const counter = leafAccounts.some((a) => a.code === stockCounterAcc) ? stockCounterAcc : stockAction === "stockIn" ? "4202" : "5210";
    const lines =
      stockAction === "stockIn"
        ? [
            { acc: "1131", dr: total, cr: 0, memo: stockNote.trim() || "توريد مخزني" },
            { acc: counter, dr: 0, cr: total, memo: stockNote.trim() || "توريد مخزني" },
          ]
        : [
            { acc: counter, dr: total, cr: 0, memo: stockNote.trim() || "صرف مخزني" },
            { acc: "1131", dr: 0, cr: total, memo: stockNote.trim() || "صرف مخزني" },
          ];

    const res = submitEntry(
      {
        date: stockDate,
        refNo: stockRef.trim() || undefined,
        desc: `${stockAction === "stockIn" ? "سند توريد مخزني" : "سند صرف مخزني"} (${docLines.length} صنف)${stockNote.trim() ? ` — ${stockNote.trim()}` : ""}`,
        type: "adjustment",
        cur: company.baseCurrency,
        rate: 1,
        auto: true,
        lines,
        document: {
          kind: stockAction,
          partyId: "",
          partyName: stockAction === "stockIn" ? "توريد مخزني" : "صرف مخزني",
          paidAmount: 0,
          dueAmount: 0,
          warehouseId: stockWh,
          note: stockNote.trim() || undefined,
          lines: docLines,
        },
      },
      "post",
    );
    if (!res.ok) { toast("error", "تعذر ترحيل السند", res.errors[0]); return; }
    toast("success", "تم ترحيل السند المخزني", `${res.entry?.no} · ${fmtMoney(total, company.baseCurrency)}`);
    setVoucherRows([emptyRow()]);
    setStockRef("");
    setStockNote("");
  };

  const saveTransfer = () => {
    const src = activeWh.find((w) => w.id === trFrom);
    const dst = activeWh.find((w) => w.id === trTo);
    if (!src || !dst || trFrom === trTo) {
      toast("error", "اختر مستودعين نشطين ومختلفين.");
      return;
    }
    if (company.closedThrough && trDate <= company.closedThrough) {
      toast("error", "الفترة المالية مغلقة", `مغلق حتى ${company.closedThrough}.`);
      return;
    }
    const valid = transferRows.filter((r) => r.itemCode);
    if (valid.length === 0) { toast("error", "أضف صنفاً واحداً على الأقل للتحويل."); return; }

    const docLines: SourceDocumentLine[] = [];
    const requested = new Map<string, number>();

    for (const r of valid) {
      const { item, alt, factor, baseQty } = rowHelper(r);
      const dispQty = Number(r.qty) || 0;
      if (!item || dispQty <= 0 || item.cost <= 0) {
        toast("error", "بيانات التحويل غير مكتملة", "تأكد من الكمية الموجبة ووجود تكلفة للصنف.");
        return;
      }
      const val = round2(baseQty * item.cost);
      docLines.push({
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        quantity: baseQty,
        unitPrice: item.cost,
        lineTotal: val,
        costTotal: val,
        ...(alt ? { displayUnit: alt.name, unitFactor: factor, displayQty: dispQty } : {}),
      });
      requested.set(item.code, (requested.get(item.code) ?? 0) + baseQty);
    }

    for (const [code, reqQty] of requested) {
      const avail = itemWarehouseBalance(entries, items, warehouses, code, src.id);
      if (reqQty > avail + 0.0001) {
        const nm = items.find((i) => i.code === code)?.name ?? code;
        toast("error", "الرصيد غير كافٍ", `«${nm}» في ${src.name}: المطلوب ${reqQty} والمتاح ${avail}.`);
        return;
      }
    }

    const total = round2(docLines.reduce((s, l) => s + l.lineTotal, 0));
    const res = submitEntry(
      {
        date: trDate,
        refNo: trRef.trim() || undefined,
        desc: `تحويل مخزني من ${src.name} إلى ${dst.name} (${docLines.length} صنف)${trNote.trim() ? ` — ${trNote.trim()}` : ""}`,
        type: "transfer",
        cur: company.baseCurrency,
        rate: 1,
        auto: true,
        lines: [
          { acc: "1131", dr: total, cr: 0, memo: `إلى ${dst.name}` },
          { acc: "1131", dr: 0, cr: total, memo: `من ${src.name}` },
        ],
        document: {
          kind: "transfer",
          partyId: "",
          partyName: "تحويل داخلي",
          paidAmount: 0,
          dueAmount: 0,
          fromWarehouseId: src.id,
          toWarehouseId: dst.id,
          note: trNote.trim() || undefined,
          lines: docLines,
        },
      },
      "post",
    );
    if (!res.ok) { toast("error", "تعذر ترحيل التحويل", res.errors[0]); return; }
    toast("success", "تم ترحيل التحويل المخزني", res.entry?.no);
    setTransferRows([emptyRow()]);
    setTrRef("");
    setTrNote("");
  };

  const stockRegister = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return entries
      .filter((e) => e.document && (e.document.kind === "stockIn" || e.document.kind === "stockOut" || e.document.kind === "transfer"))
      .filter((e) => (regKind === "all" ? true : e.document!.kind === regKind))
      .filter((e) => (!regFrom || e.date >= regFrom) && (!regTo || e.date <= regTo))
      .filter((e) => {
        if (regWh === "all") return true;
        const d = e.document!;
        return d.warehouseId === regWh || d.fromWarehouseId === regWh || d.toWarehouseId === regWh;
      })
      .filter((e) => {
        if (!q) return true;
        const hay = [e.no, e.desc, e.refNo ?? "", ...e.document!.lines.map((l) => `${l.itemName} ${l.itemCode}`)].join(" ").toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  }, [entries, regKind, regWh, regFrom, regTo, regSearch]);

  const whName = (id?: string) => warehouses.find((w) => w.id === id)?.name ?? "—";

  const exportStockCsv = () => {
    downloadCsv(
      `stock-vouchers-${localISODate()}`,
      ["التاريخ", "رقم السند", "النوع", "المستودع", "الأصناف", "العملة", "القيمة", "الحالة"],
      stockRegister.map((e) => {
        const d = e.document!;
        const kLabel = d.kind === "stockIn" ? "توريد مخزني" : d.kind === "stockOut" ? "صرف مخزني" : "تحويل مخزني";
        const wh = d.kind === "transfer" ? `${whName(d.fromWarehouseId)} ← ${whName(d.toWarehouseId)}` : whName(d.warehouseId);
        const val = round2(d.lines.reduce((s, l) => s + l.lineTotal, 0));
        return [
          e.date,
          e.no,
          kLabel,
          wh,
          d.lines.map((l) => `${l.itemName} × ${l.displayQty ?? l.quantity}`).join(" | "),
          e.cur,
          val,
          e.reversedBy ? "معكوس" : "مرحّل",
        ];
      }),
    );
  };

  const renderLinesEditor = (
    rows: VoucherRow[],
    setRows: React.Dispatch<React.SetStateAction<VoucherRow[]>>,
    whId: string,
  ) => (
    <div className="space-y-2">
      {rows.map((r, idx) => {
        const { item, alts, baseQty } = rowHelper(r);
        const avail = item && whId ? itemWarehouseBalance(entries, items, warehouses, item.code, whId) : null;
        return (
          <div key={idx} className="grid grid-cols-1 items-end gap-2 rounded-lg border border-line bg-paper/40 p-2.5 sm:grid-cols-[2fr_1fr_1fr_auto]">
            <Field label={`الصنف #${idx + 1}`}>
              <select
                value={r.itemCode}
                onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, itemCode: e.target.value, unit: "" } : x)))}
                className={inputCls}
              >
                <option value="">اختر الصنف…</option>
                {activeItems.map((it) => (
                  <option key={it.code} value={it.code}>{it.name} ({it.code})</option>
                ))}
              </select>
            </Field>
            <Field label="الوحدة">
              {item && alts.length > 0 ? (
                <select
                  value={r.unit}
                  onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))}
                  className={inputCls}
                >
                  <option value="">{item.unit} (أساسية)</option>
                  {alts.map((u) => <option key={u.name} value={u.name}>{u.name} (×{u.factor})</option>)}
                </select>
              ) : (
                <div className="flex h-9 items-center rounded-md border border-line bg-white px-2.5 text-xs text-muted">{item ? item.unit : "—"}</div>
              )}
            </Field>
            <Field label={avail !== null ? `الكمية (متاح: ${avail})` : "الكمية"}>
              <input
                type="number"
                min="0.001"
                step="any"
                value={r.qty}
                onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))}
                className={`${inputCls} num`}
              />
            </Field>
            <button
              type="button"
              onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : [emptyRow()]))}
              aria-label="حذف السطر"
              className="grid h-9 w-9 place-items-center rounded-md border border-line bg-white text-bad hover:bg-bad-soft"
            >
              <Trash2 size={14} />
            </button>
            {item && (
              <div className="text-[11px] text-muted sm:col-span-4">
                المعادل بالوحدة الأساسية: <b className="num text-navy-900">{baseQty} {item.unit}</b> · القيمة التقديرية: <b className="num text-navy-900">{fmtMoney(round2(baseQty * item.cost), company.baseCurrency)}</b>
              </div>
            )}
          </div>
        );
      })}
      <Btn size="sm" variant="outline" onClick={() => setRows((prev) => [...prev, emptyRow()])}>
        <Plus size={14} /> إضافة صنف آخر
      </Btn>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* سند توريد / صرف مخزني متعدد الأصناف */}
      <section className="space-y-3 rounded-xl border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-bold text-navy-900"><PackageCheck size={17} className="text-blue-mid" /> سند توريد / صرف مخزني (متعدد الأصناف)</h2>
          <div className="flex gap-1 rounded-lg border border-line bg-paper p-0.5 text-xs font-bold">
            <button type="button" onClick={() => handleActionChange("stockIn")} className={`rounded-md px-3 py-1 ${stockAction === "stockIn" ? "bg-ok-btn text-white" : "text-navy-800"}`}>توريد / زيادة</button>
            <button type="button" onClick={() => handleActionChange("stockOut")} className={`rounded-md px-3 py-1 ${stockAction === "stockOut" ? "bg-bad-btn text-white" : "text-navy-800"}`}>صرف / عجز</button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="المستودع">
            <select value={stockWh} onChange={(e) => setStockWh(e.target.value)} className={inputCls}>
              {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          <Field label="التاريخ"><input type="date" value={stockDate} onChange={(e) => setStockDate(e.target.value)} className={inputCls} /></Field>
          <Field label="الحساب المقابل">
            <select value={stockCounterAcc} onChange={(e) => setStockCounterAcc(e.target.value)} className={inputCls}>
              {leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
            </select>
          </Field>
          <Field label="رقم المرجع (اختياري)"><input value={stockRef} onChange={(e) => setStockRef(e.target.value)} dir="ltr" className={inputCls} placeholder="ST-01" /></Field>
        </div>
        {renderLinesEditor(voucherRows, setVoucherRows, stockWh)}
        <div className="flex flex-wrap items-end justify-between gap-2.5">
          <Field label="ملاحظات / سبب السند" className="min-w-52 flex-1">
            <input value={stockNote} onChange={(e) => setStockNote(e.target.value)} className={inputCls} placeholder="مثال: تسوية جرد أو تالف أو عينات…" />
          </Field>
          <Btn variant="primary" onClick={saveStockVoucher}>ترحيل السند بقيد محاسبي</Btn>
        </div>
      </section>

      {/* تحويل مخزني متعدد الأصناف */}
      <section className="space-y-3 rounded-xl border border-line bg-white p-4">
        <h2 className="flex items-center gap-2 font-bold text-navy-900"><ArrowLeftRight size={17} className="text-blue-mid" /> تحويل بين المستودعات (متعدد الأصناف)</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="من مستودع">
            <select value={trFrom} onChange={(e) => setTrFrom(e.target.value)} className={inputCls}>
              {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          <Field label="إلى مستودع">
            <select value={trTo} onChange={(e) => setTrTo(e.target.value)} className={inputCls}>
              {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          <Field label="التاريخ"><input type="date" value={trDate} onChange={(e) => setTrDate(e.target.value)} className={inputCls} /></Field>
          <Field label="رقم المرجع (اختياري)"><input value={trRef} onChange={(e) => setTrRef(e.target.value)} dir="ltr" className={inputCls} placeholder="TR-01" /></Field>
        </div>
        {renderLinesEditor(transferRows, setTransferRows, trFrom)}
        <div className="flex flex-wrap items-end justify-between gap-2.5">
          <Field label="ملاحظات التحويل" className="min-w-52 flex-1">
            <input value={trNote} onChange={(e) => setTrNote(e.target.value)} className={inputCls} placeholder="سبب أو مسؤول النقل…" />
          </Field>
          <Btn variant="primary" onClick={saveTransfer}>ترحيل التحويل المخزني</Btn>
        </div>
      </section>

      {/* سجل السندات والتحويلات المخزنية */}
      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="print-only border-b-2 border-accent p-3 text-center">
          <div className="text-base font-extrabold">{company.name} — سجل السندات والتحويلات المخزنية</div>
          <div className="text-[11px] text-muted">عدد السندات: {stockRegister.length}</div>
        </div>
        <div className="flex flex-col gap-2.5 border-b border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-navy-900">سجل السندات والتحويلات المخزنية ({stockRegister.length})</h2>
            <div className="no-print flex flex-wrap gap-1.5">
              <Btn size="sm" onClick={exportStockCsv} disabled={stockRegister.length === 0}><Download size={14} /> تصدير CSV</Btn>
              <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة السجل</Btn>
            </div>
          </div>
          <div className="no-print grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input value={regSearch} onChange={(e) => setRegSearch(e.target.value)} placeholder="بحث برقم السند أو الصنف…" className="h-9 w-full rounded-md border border-line bg-paper pe-3 ps-8 text-xs" />
            </div>
            <select value={regKind} onChange={(e) => setRegKind(e.target.value as "all" | "stockIn" | "stockOut" | "transfer")} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
              <option value="all">كل الأنواع</option>
              <option value="stockIn">توريد مخزني</option>
              <option value="stockOut">صرف مخزني</option>
              <option value="transfer">تحويل بين مخازن</option>
            </select>
            <select value={regWh} onChange={(e) => setRegWh(e.target.value)} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
              <option value="all">كل المستودعات</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <input type="date" value={regFrom} onChange={(e) => setRegFrom(e.target.value)} aria-label="من تاريخ" className="h-9 rounded-md border border-line bg-white px-2 text-xs" />
            <input type="date" value={regTo} onChange={(e) => setRegTo(e.target.value)} aria-label="إلى تاريخ" className="h-9 rounded-md border border-line bg-white px-2 text-xs" />
          </div>
        </div>

        <div className="hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[760px] text-right text-xs">
            <thead className="bg-navy-50 font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5">التاريخ</th>
                <th className="px-3 py-2.5">رقم السند</th>
                <th className="px-3 py-2.5">النوع</th>
                <th className="px-3 py-2.5">المستودع</th>
                <th className="px-3 py-2.5">الأصناف</th>
                <th className="px-3 py-2.5 text-end">القيمة</th>
                <th className="px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {stockRegister.map((e) => {
                const d = e.document!;
                const val = round2(d.lines.reduce((s, l) => s + l.lineTotal, 0));
                const kLabel = d.kind === "stockIn" ? "توريد" : d.kind === "stockOut" ? "صرف" : "تحويل";
                const kTone = d.kind === "stockIn" ? "green" : d.kind === "stockOut" ? "red" : "blue";
                return (
                  <tr key={e.id} className={e.reversedBy ? "opacity-60" : ""}>
                    <td className="num whitespace-nowrap px-3 py-2.5">{fmtDate(e.date)}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 font-mono font-bold text-blue-mid" dir="ltr">{e.no}</td>
                    <td className="px-3 py-2.5"><Badge tone={kTone}>{kLabel}</Badge>{e.reversedBy && <Badge tone="red" className="ms-1">معكوس</Badge>}</td>
                    <td className="px-3 py-2.5 text-muted">
                      {d.kind === "transfer" ? `${whName(d.fromWarehouseId)} ← ${whName(d.toWarehouseId)}` : whName(d.warehouseId)}
                    </td>
                    <td className="max-w-xs truncate px-3 py-2.5">{d.lines.map((l) => `${l.itemName} × ${l.displayQty ?? l.quantity}`).join("، ")}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end font-bold">{fmtMoney(val, e.cur)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" onClick={() => openModal({ kind: "entry", id: e.id })} title="عرض / طباعة السند" className="rounded p-1.5 text-blue-mid hover:bg-blue-soft"><Eye size={14} /></button>
                        {!e.reversedBy && (
                          <button type="button" onClick={() => setReverseTarget(e)} title="عكس السند" className="rounded p-1.5 text-bad hover:bg-bad-soft"><Undo2 size={14} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {stockRegister.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد سندات أو تحويلات مخزنية مطابقة.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-line md:hidden">
          {stockRegister.map((e) => {
            const d = e.document!;
            const val = round2(d.lines.reduce((s, l) => s + l.lineTotal, 0));
            const kLabel = d.kind === "stockIn" ? "توريد" : d.kind === "stockOut" ? "صرف" : "تحويل";
            const kTone = d.kind === "stockIn" ? "green" : d.kind === "stockOut" ? "red" : "blue";
            return (
              <div key={e.id} className={`space-y-1.5 p-3.5 text-xs ${e.reversedBy ? "opacity-60" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-blue-mid" dir="ltr">{e.no}</span>
                  <div className="flex gap-1"><Badge tone={kTone}>{kLabel}</Badge>{e.reversedBy && <Badge tone="red">معكوس</Badge>}</div>
                </div>
                <div className="text-[11px] text-muted">{fmtDate(e.date)} · {d.kind === "transfer" ? `${whName(d.fromWarehouseId)} ← ${whName(d.toWarehouseId)}` : whName(d.warehouseId)}</div>
                <div className="truncate font-semibold text-navy-900">{d.lines.map((l) => `${l.itemName} × ${l.displayQty ?? l.quantity}`).join("، ")}</div>
                <div className="flex items-center justify-between pt-1">
                  <span className="num font-extrabold text-navy-900">{fmtMoney(val, e.cur)}</span>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => openModal({ kind: "entry", id: e.id })} className="rounded border border-line p-1.5 text-blue-mid"><Eye size={14} /></button>
                    {!e.reversedBy && <button type="button" onClick={() => setReverseTarget(e)} className="rounded border border-line p-1.5 text-bad"><Undo2 size={14} /></button>}
                  </div>
                </div>
              </div>
            );
          })}
          {stockRegister.length === 0 && <div className="p-8 text-center text-xs text-muted">لا توجد سندات مخزنية مطابقة.</div>}
        </div>
      </section>

      {reverseTarget && (
        <Modal
          title="تأكيد عكس السند المخزني"
          subtitle={`سيُنشأ قيد عكسي للسند ${reverseTarget.no}.`}
          size="sm"
          onClose={() => setReverseTarget(null)}
          footer={
            <>
              <Btn size="sm" onClick={() => setReverseTarget(null)}>إلغاء</Btn>
              <Btn size="sm" variant="danger" onClick={() => {
                if (reverseEntry(reverseTarget.id, reverseReason.trim() || "عكس سند مخزني")) {
                  toast("success", "تم عكس السند المخزني", reverseTarget.no);
                }
                setReverseTarget(null);
                setReverseReason("");
              }}>تأكيد العكس</Btn>
            </>
          }
        >
          <input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="سبب العكس (اختياري)" className={inputCls} />
        </Modal>
      )}
    </div>
  );
}
