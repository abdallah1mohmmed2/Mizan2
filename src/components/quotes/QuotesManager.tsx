"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, FileSpreadsheet, Plus, Printer, Share2, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import {
  loadQuotes,
  pushToTrash,
  saveQuotes,
  type QuoteDoc,
  type QuoteLine,
} from "@/lib/extra-modules-store";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import { getEffectiveAltUnits, loadAllItemMeta, loadUnitCatalog } from "@/lib/items-pos-store";
import { CURRENCIES, CUR_CODES, fmtDate, fmtMoney, localISODate, round2, type CurCode } from "@/lib/format";

const makeQuoteId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function QuotesManager() {
  const { activeCompanyId, company, parties, items, rates, submitEntry, toast } = useApp();
  const [quotes, setQuotes] = useState<QuoteDoc[]>(() => loadQuotes(activeCompanyId));
  const [unitCatalog] = useState<string[]>(() => loadUnitCatalog(activeCompanyId));
  const [itemMeta] = useState(() => loadAllItemMeta(activeCompanyId));
  const [kind, setKind] = useState<"quote" | "order">("quote");
  const [direction, setDirection] = useState<"sale" | "purchase">("sale");
  const [mode, setMode] = useState<"items" | "free">("items");
  const [partyId, setPartyId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [lineItemCode, setLineItemCode] = useState("");
  const [lineName, setLineName] = useState("");
  const [lineUnit, setLineUnit] = useState("قطعة");
  const [lineQty, setLineQty] = useState("1");
  const [linePrice, setLinePrice] = useState("0");
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let cancel = false;
    const id = window.setTimeout(() => { if (!cancel) setQuotes(loadQuotes(activeCompanyId)); }, 0);
    return () => { cancel = true; window.clearTimeout(id); };
  }, [activeCompanyId]);

  const persist = (next: QuoteDoc[]) => {
    setQuotes(next);
    saveQuotes(activeCompanyId, next);
  };

  const addLine = () => {
    const qty = Number(lineQty) || 0;
    const price = Number(linePrice) || 0;
    const name = lineName.trim();
    if (!name || qty <= 0 || price < 0) {
      setErrors(["أدخل اسم البند وكمية موجبة وسعراً صالحاً."]);
      return;
    }
    setErrors([]);
    setLines((prev) => [...prev, { itemCode: lineItemCode || undefined, name, unit: lineUnit || "قطعة", qty, price }]);
    setLineItemCode("");
    setLineName("");
    setLineQty("1");
    setLinePrice("0");
  };

  const total = round2(lines.reduce((s, l) => s + l.qty * l.price, 0));

  const saveQuote = () => {
    const resolvedName = partyName.trim() || parties.find((p) => p.id === partyId)?.name || "عميل عام";
    if (lines.length === 0) { setErrors(["أضف بنداً واحداً على الأقل."]); return; }
    const prefix = kind === "quote" ? "QT" : "ORD";
    const doc: QuoteDoc = {
      id: makeQuoteId(prefix),
      no: `${prefix}-${String(quotes.length + 1).padStart(4, "0")}`,
      kind,
      direction,
      date: localISODate(),
      partyId: partyId || undefined,
      partyName: resolvedName,
      cur,
      rate: cur === company.baseCurrency ? 1 : rates[cur],
      mode,
      note: note.trim(),
      lines,
      total,
      status: "open",
    };
    persist([doc, ...quotes]);
    setLines([]);
    setNote("");
    setPartyName("");
    setErrors([]);
    toast("success", kind === "quote" ? "تم حفظ عرض السعر" : "تم حفظ الطلبية", doc.no);
  };

  const convertToInvoice = (q: QuoteDoc) => {
    if (q.status === "converted") return;
    const rate = q.cur === company.baseCurrency ? 1 : rates[q.cur];
    const isSale = q.direction === "sale";
    const res = submitEntry(
      {
        date: localISODate(),
        type: isSale ? "sales" : "purchase",
        cur: q.cur,
        rate,
        auto: false,
        desc: `تحويل ${q.kind === "quote" ? "عرض سعر" : "طلبية"} ${q.no} — ${q.partyName}`,
        lines: isSale
          ? [
              { acc: "1121", dr: q.total, cr: 0, party: q.partyId, memo: q.no },
              { acc: "4101", dr: 0, cr: q.total, memo: q.no },
            ]
          : [
              { acc: "1131", dr: q.total, cr: 0, memo: q.no },
              { acc: "2101", dr: 0, cr: q.total, party: q.partyId, memo: q.no },
            ],
      },
      "post",
    );
    if (!res.ok) { setErrors(res.errors); return; }
    persist(quotes.map((row) => (row.id === q.id ? { ...row, status: "converted", convertedEntryNo: res.entry?.no } : row)));
    toast("success", "تم التحويل إلى فاتورة مرحّلة", res.entry?.no);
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

  const shareWhatsApp = (q: QuoteDoc) => {
    const p = parties.find((x) => x.id === q.partyId);
    const ps = loadPrintSettings();
    const linesTxt = q.lines.map((l) => `- ${l.name}: ${l.qty} × ${l.price} = ${round2(l.qty * l.price)}`).join("\n");
    const msg = `${q.kind === "quote" ? "عرض سعر" : "طلبية"} رقم ${q.no}\nالعميل/المورد: ${q.partyName}\nالتاريخ: ${q.date}\n${linesTxt}\nالإجمالي: ${fmtMoney(q.total, q.cur)}\n${company.name}`;
    window.open(buildWhatsAppUrl(p?.phone || "", msg, ps.whatsappCountryCode), "_blank", "noopener,noreferrer");
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">المبيعات والمشتريات / <span className="font-bold text-navy-800">عروض الأسعار والطلبيات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">عروض الأسعار والطلبيات</h1>
          <p className="text-xs text-muted">إعداد عروض الأسعار والطلبيات (أصناف أو حرة)، طباعة PDF، مشاركة واتساب، وتحويل بضغطة واحدة إلى فاتورة مرحّلة.</p>
        </div>
        <Btn onClick={() => window.print()}><Printer size={15} /> طباعة</Btn>
      </header>

      <ErrorList errors={errors} />

      <Panel title="إنشاء عرض سعر أو طلبية جديدة" icon={<FileSpreadsheet size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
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
          <Field label="ملاحظة / البيان" className="sm:col-span-2"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="صلاحية العرض، شروط التوصيل…" /></Field>
        </div>

        <div className="rounded-lg border border-line bg-slate-50 p-3 space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6 items-end">
            {mode === "items" && (
              <Field label="اختيار صنف">
                <select value={lineItemCode} onChange={(e) => {
                  const code = e.target.value;
                  setLineItemCode(code);
                  const it = items.find((i) => i.code === code);
                  if (it) { setLineName(it.name); setLineUnit(it.unit); setLinePrice(String(direction === "sale" ? it.price : it.cost)); }
                }} className={inputCls}>
                  <option value="">— اختر —</option>
                  {items.map((it) => <option key={it.code} value={it.code}>{it.name}</option>)}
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
                      if (chosen === it.unit) setLinePrice(String(direction === "sale" ? it.price : it.cost));
                      else {
                        const alt = alts.find((u) => u.name === chosen);
                        if (alt) setLinePrice(String(direction === "sale" ? alt.price : (alt.cost ?? round2(it.cost * alt.factor))));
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
            <Btn variant="primary" onClick={addLine}><Plus size={14} /> إضافة</Btn>
          </div>

          {lines.length > 0 && (
            <div className="mt-2 overflow-x-auto rounded border border-line bg-white">
              <table className="w-full text-xs">
                <thead className="bg-navy-50 font-bold"><tr><th className="p-2 text-start">البند</th><th className="p-2 text-center">الكمية</th><th className="p-2 text-end">السعر</th><th className="p-2 text-end">الإجمالي</th><th className="p-2" /></tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="p-2 font-semibold">{l.name} ({l.unit})</td>
                      <td className="num p-2 text-center">{l.qty}</td>
                      <td className="num p-2 text-end">{fmtMoney(l.price, cur)}</td>
                      <td className="num p-2 text-end font-bold">{fmtMoney(l.qty * l.price, cur)}</td>
                      <td className="p-2 text-center"><button onClick={() => setLines(lines.filter((_, idx) => idx !== i))} className="text-bad"><Trash2 size={13} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-extrabold text-navy-900">الإجمالي: <span className="num text-blue-mid">{fmtMoney(total, cur)}</span></div>
          <Btn variant="primary" onClick={saveQuote}>حفظ {kind === "quote" ? "عرض السعر" : "الطلبية"}</Btn>
        </div>
      </Panel>

      <Panel title={`سجل عروض الأسعار والطلبيات (${quotes.length})`}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">الرقم</th>
                <th className="px-3 py-2 text-start">النوع</th>
                <th className="px-3 py-2 text-start">العميل/المورد</th>
                <th className="px-3 py-2 text-start">التاريخ</th>
                <th className="px-3 py-2 text-end">الإجمالي</th>
                <th className="px-3 py-2 text-center">الحالة</th>
                <th className="px-3 py-2 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.id} className="border-t border-line">
                  <td className="num px-3 py-2 font-bold text-blue-mid">{q.no}</td>
                  <td className="px-3 py-2">{q.kind === "quote" ? "عرض سعر" : "طلبية"} ({q.direction === "sale" ? "بيع" : "شراء"})</td>
                  <td className="px-3 py-2 font-semibold">{q.partyName}</td>
                  <td className="num px-3 py-2 text-xs">{fmtDate(q.date)}</td>
                  <td className="num px-3 py-2 text-end font-bold">{fmtMoney(q.total, q.cur)}</td>
                  <td className="px-3 py-2 text-center">
                    <Badge tone={q.status === "converted" ? "green" : "amber"}>
                      {q.status === "converted" ? `محوّل (${q.convertedEntryNo})` : "مفتوح"}
                    </Badge>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-center gap-1">
                      {q.status === "open" && (
                        <Btn size="sm" variant="primary" onClick={() => convertToInvoice(q)}><ArrowUpRight size={13} /> تحويل لفاتورة</Btn>
                      )}
                      <Btn size="sm" variant="ghost" onClick={() => shareWhatsApp(q)} title="مشاركة واتساب"><Share2 size={14} className="text-ok" /></Btn>
                      <Btn size="sm" variant="ghost" onClick={() => deleteQuote(q)} title="نقل لسلة المحذوفات"><Trash2 size={14} className="text-bad" /></Btn>
                    </div>
                  </td>
                </tr>
              ))}
              {quotes.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">لا توجد عروض أسعار أو طلبيات بعد.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
