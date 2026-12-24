"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Eye, EyeOff, RefreshCw, Tag } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import {
  loadStocktakes,
  pushToTrash,
  saveStocktakes,
  type StocktakeSession,
} from "@/lib/extra-modules-store";
import { fmtDate, fmtMoney, fmtNum, localISODate, round2 } from "@/lib/format";

type Tab = "stocktake" | "pricing" | "fx-audit";

export function AuditToolsManager() {
  const { activeCompanyId, company, items, warehouses, entries, rates, updateItem, submitEntry, toast } = useApp();
  const [tab, setTab] = useState<Tab>("stocktake");
  const [errors, setErrors] = useState<string[]>([]);

  // Stocktake state
  const [sessions, setSessions] = useState<StocktakeSession[]>(() => loadStocktakes(activeCompanyId));
  const [stWh, setStWh] = useState(warehouses[0]?.id ?? "WH-MAIN");
  const [stName, setStName] = useState("");
  const [stMode, setStMode] = useState<"summary" | "expiry">("summary");
  const [stBlind, setStBlind] = useState(true);
  const [stNote, setStNote] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // Bulk price updater state
  const [priceFilter, setPriceFilter] = useState<"all" | "loss" | "low">("all");
  const [priceSearch, setPriceSearch] = useState("");
  const [sellRule, setSellRule] = useState<"keepMargin" | "fixedMargin" | "noChange">("fixedMargin");
  const [fixedMarginPct, setFixedMarginPct] = useState("20");
  const [roundStep, setRoundStep] = useState<"1" | "10" | "100">("1");

  // FX audit state
  const [selectedFxIds, setSelectedFxIds] = useState<Set<string>>(new Set());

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
    const sess: StocktakeSession = {
      id: `ST-${Date.now()}`,
      name: stName.trim() || `جرد ${localISODate()}`,
      warehouseId: stWh,
      date: localISODate(),
      mode: stMode,
      blind: stBlind,
      note: stNote.trim(),
      status: "open",
      rows: items.map((it) => ({
        itemCode: it.code,
        itemName: it.name,
        unit: it.unit,
        bookQty: it.stock,
        countedQty: stBlind ? 0 : it.stock,
        cost: it.cost,
      })),
    };
    persistSessions([sess, ...sessions]);
    setActiveSessionId(sess.id);
    setStName("");
    setStNote("");
    toast("success", "بدأت جلسة الجرد", sess.name);
  };

  const updateCount = (code: string, val: number) => {
    if (!activeSession || activeSession.status === "posted") return;
    persistSessions(
      sessions.map((s) =>
        s.id === activeSession.id
          ? { ...s, rows: s.rows.map((r) => (r.itemCode === code ? { ...r, countedQty: Math.max(0, val) } : r)) }
          : s,
      ),
    );
  };

  const postStocktake = () => {
    if (!activeSession || activeSession.status === "posted") return;
    const diffValue = round2(
      activeSession.rows.reduce((sum, r) => sum + (r.countedQty - r.bookQty) * r.cost, 0),
    );
    let adjNo: string | undefined;
    if (Math.abs(diffValue) >= 0.01) {
      const absVal = Math.abs(diffValue);
      const res = submitEntry(
        {
          date: localISODate(),
          type: "adjustment",
          cur: company.baseCurrency,
          rate: 1,
          auto: false,
          desc: `تسوية جلسة جرد: ${activeSession.name}`,
          lines:
            diffValue > 0
              ? [
                  { acc: "1131", dr: absVal, cr: 0, memo: activeSession.name },
                  { acc: "4202", dr: 0, cr: absVal, memo: "فائض جرد" },
                ]
              : [
                  { acc: "5210", dr: absVal, cr: 0, memo: "عجز جرد" },
                  { acc: "1131", dr: 0, cr: absVal, memo: activeSession.name },
                ],
        },
        "post",
      );
      if (!res.ok) { setErrors(res.errors); return; }
      adjNo = res.entry?.no;
    }
    persistSessions(
      sessions.map((s) => (s.id === activeSession.id ? { ...s, status: "posted", adjustmentEntryNo: adjNo } : s)),
    );
    toast("success", "تم اعتماد جلسة الجرد", adjNo ? `قيد التسوية: ${adjNo}` : "لا توجد فروقات جردية");
  };

  // Pricing computed
  const lossCount = items.filter((i) => i.price < i.cost).length;
  const lowCount = items.filter((i) => i.stock <= i.reorder).length;
  const filteredItems = useMemo(() => {
    const q = priceSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (priceFilter === "loss" && it.price >= it.cost) return false;
      if (priceFilter === "low" && it.stock > it.reorder) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, priceFilter, priceSearch]);

  const computeSuggestedPrice = (cost: number, currentPrice: number) => {
    if (sellRule === "noChange") return currentPrice;
    const step = Number(roundStep) || 1;
    let raw = currentPrice;
    if (sellRule === "fixedMargin") {
      raw = cost * (1 + (Number(fixedMarginPct) || 0) / 100);
    } else if (sellRule === "keepMargin") {
      const margin = cost > 0 && currentPrice > cost ? (currentPrice - cost) / cost : 0.15;
      raw = cost * (1 + margin);
    }
    return round2(Math.round(raw / step) * step);
  };

  const applyBulkPricing = () => {
    let updated = 0;
    for (const it of filteredItems) {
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
    toast("success", "تم تحديث أسعار الأصناف", `عدد الأصناف المحدّثة: ${updated}`);
  };

  // FX Audit
  const fxAnomalies = useMemo(() => {
    return entries
      .filter((e) => e.status === "posted" && e.cur !== company.baseCurrency)
      .map((e) => {
        const currentRate = rates[e.cur];
        const recorded = e.baseRate ?? e.rate;
        const pctDiff = currentRate > 0 ? Math.abs((recorded - currentRate) / currentRate) * 100 : 0;
        const severity: "critical" | "warn" | "ok" = pctDiff >= 15 ? "critical" : pctDiff >= 5 ? "warn" : "ok";
        return { entry: e, recorded, currentRate, pctDiff, severity };
      })
      .sort((a, b) => b.pctDiff - a.pctDiff);
  }, [entries, company.baseCurrency, rates]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header>
        <nav className="mb-0.5 text-xs text-muted">المخزون والتدقيق / <span className="font-bold text-navy-800">أدوات الجرد والتسعير والتدقيق</span></nav>
        <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">جلسات الجرد وتحديث الأسعار وتدقيق العملات</h1>
        <p className="text-xs text-muted">جرد أعمى للمستودعات مع قيد تسوية تلقائي، تحديث جماعي لأسعار البيع مع تشخيص البيع بخسارة، وفحص تفاوت أسعار صرف الفواتير.</p>
      </header>

      <div role="tablist" className="flex flex-wrap gap-1.5 rounded-lg border border-line bg-white p-1">
        {([
          ["stocktake", "جلسات الجرد (الأعمى)", <ClipboardCheck key="a" size={15} />],
          ["pricing", "تحديث أسعار الأصناف", <Tag key="b" size={15} />],
          ["fx-audit", "تدقيق أسعار صرف الفواتير", <AlertTriangle key="c" size={15} />],
        ] as const).map(([k, l, ic]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setErrors([]); }}
            className={`flex flex-1 min-w-44 items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold ${tab === k ? "bg-navy-800 text-white" : "text-navy-800 hover:bg-navy-50"}`}>
            {ic}{l}
          </button>
        ))}
      </div>

      <ErrorList errors={errors} />

      {tab === "stocktake" && (
        <div className="space-y-4">
          <Panel title="بدء جلسة جرد جديدة" icon={<ClipboardCheck size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
              <Field label="اسم الجلسة"><input value={stName} onChange={(e) => setStName(e.target.value)} className={inputCls} placeholder="جرد ربع سنوي" /></Field>
              <Field label="المستودع">
                <select value={stWh} onChange={(e) => setStWh(e.target.value)} className={inputCls}>
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              <Field label="نمط الجرد">
                <select value={stMode} onChange={(e) => setStMode(e.target.value as "summary" | "expiry")} className={inputCls}>
                  <option value="summary">إجمالي بدون تواريخ</option>
                  <option value="expiry">مفصل حسب تواريخ الانتهاء</option>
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

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sessions.map((s) => (
              <div key={s.id} className={`rounded-lg border p-3 ${activeSessionId === s.id ? "border-navy-800 bg-navy-50" : "border-line bg-white"}`}>
                <div className="flex items-center justify-between gap-2">
                  <button onClick={() => setActiveSessionId(s.id)} className="font-bold text-navy-900 hover:underline text-start">{s.name}</button>
                  <Badge tone={s.status === "posted" ? "green" : "amber"}>{s.status === "posted" ? "معتمد" : "مفتوح"}</Badge>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                  <span>{fmtDate(s.date)} • {s.blind ? "أعمى" : "ظاهر"}</span>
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
                  <Btn size="sm" variant="primary" onClick={postStocktake}><CheckCircle2 size={14} /> اعتماد وترحيل التسوية</Btn>
                ) : (
                  <Badge tone="green">معتمدة {activeSession.adjustmentEntryNo ? `(${activeSession.adjustmentEntryNo})` : ""}</Badge>
                )
              }
            >
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[600px] text-xs">
                  <thead className="bg-navy-50 font-bold">
                    <tr>
                      <th className="p-2 text-start">الصنف</th>
                      <th className="p-2 text-center">
                        {activeSession.blind && activeSession.status === "open" ? (
                          <span className="inline-flex items-center gap-1"><EyeOff size={12} /> الدفتري (مخفي)</span>
                        ) : (
                          <span className="inline-flex items-center gap-1"><Eye size={12} /> الدفتري</span>
                        )}
                      </th>
                      <th className="p-2 text-center">المعدود فعلياً</th>
                      <th className="p-2 text-center">الفرق</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeSession.rows.map((r) => {
                      const showBook = !activeSession.blind || activeSession.status === "posted";
                      const diff = r.countedQty - r.bookQty;
                      return (
                        <tr key={r.itemCode} className="border-t border-line">
                          <td className="p-2 font-semibold">{r.itemName} <span className="text-muted">({r.itemCode})</span></td>
                          <td className="num p-2 text-center">{showBook ? r.bookQty : "•••"}</td>
                          <td className="p-2 text-center">
                            <input
                              type="number"
                              min="0"
                              disabled={activeSession.status === "posted"}
                              value={r.countedQty}
                              onChange={(e) => updateCount(r.itemCode, Number(e.target.value) || 0)}
                              className="h-8 w-24 rounded border border-line px-2 text-center num disabled:bg-slate-100"
                            />
                          </td>
                          <td className={`num p-2 text-center font-bold ${!showBook ? "text-muted" : diff === 0 ? "text-ok" : "text-bad"}`}>
                            {showBook ? (diff > 0 ? `+${diff}` : diff) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      )}

      {tab === "pricing" && (
        <Panel title="تحديث أسعار الأصناف الجماعي" icon={<Tag size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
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
            <Btn variant="primary" onClick={applyBulkPricing}>تحديث الأسعار الظاهرة ({filteredItems.length})</Btn>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Btn size="sm" variant={priceFilter === "all" ? "primary" : "ghost"} onClick={() => setPriceFilter("all")}>الكل ({items.length})</Btn>
            <Btn size="sm" variant={priceFilter === "loss" ? "danger" : "ghost"} onClick={() => setPriceFilter("loss")}>تُباع بخسارة ({lossCount})</Btn>
            <Btn size="sm" variant={priceFilter === "low" ? "primary" : "ghost"} onClick={() => setPriceFilter("low")}>منخفضة المخزون ({lowCount})</Btn>
            <input value={priceSearch} onChange={(e) => setPriceSearch(e.target.value)} className={`${inputCls} ms-auto max-w-xs`} placeholder="بحث باسم الصنف أو الرمز…" />
          </div>

          <div className="scroll-thin overflow-x-auto rounded border border-line">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="bg-navy-50 font-bold">
                <tr>
                  <th className="p-2 text-start">الصنف</th>
                  <th className="p-2 text-end">التكلفة</th>
                  <th className="p-2 text-end">البيع الحالي</th>
                  <th className="p-2 text-end">البيع المقترح</th>
                  <th className="p-2 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((it) => {
                  const nextPrice = computeSuggestedPrice(it.cost, it.price);
                  return (
                    <tr key={it.code} className="border-t border-line">
                      <td className="p-2 font-semibold">{it.name} <span className="text-muted">({it.code})</span></td>
                      <td className="num p-2 text-end">{fmtMoney(it.cost, company.baseCurrency)}</td>
                      <td className="num p-2 text-end">{fmtMoney(it.price, company.baseCurrency)}</td>
                      <td className="num p-2 text-end font-bold text-blue-mid">{fmtMoney(nextPrice, company.baseCurrency)}</td>
                      <td className="p-2 text-center">{it.price < it.cost ? <Badge tone="red">خسارة</Badge> : <Badge tone="green">سليم</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "fx-audit" && (
        <Panel title="تدقيق أسعار صرف الفواتير والقيود الأجنبية" icon={<RefreshCw size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
          <div className="rounded-md bg-blue-soft p-3 text-xs text-blue-mid">
            يفحص هذا التقرير القيود الأجنبية مقارنة بسعر الصرف الحالي في النظام لرصد الشذوذ والتفاوت الكبير. لحماية سلامة الأستاذ العام، لا يُعدَّل السعر التاريخي المحفوظ داخل القيد تلقائياً؛ يمكن عكس القيد أو تسجيل تسوية فروق عملة من شاشة العملات.
          </div>
          <div className="scroll-thin overflow-x-auto rounded border border-line">
            <table className="w-full min-w-[680px] text-xs">
              <thead className="bg-navy-50 font-bold">
                <tr>
                  <th className="p-2 text-center">
                    <input
                      type="checkbox"
                      checked={fxAnomalies.length > 0 && selectedFxIds.size === fxAnomalies.length}
                      onChange={(e) => setSelectedFxIds(e.target.checked ? new Set(fxAnomalies.map((x) => x.entry.id)) : new Set())}
                    />
                  </th>
                  <th className="p-2 text-start">رقم القيد</th>
                  <th className="p-2 text-start">التاريخ</th>
                  <th className="p-2 text-center">العملة</th>
                  <th className="p-2 text-end">السعر المسجل</th>
                  <th className="p-2 text-end">السعر الحالي</th>
                  <th className="p-2 text-center">التفاوت</th>
                </tr>
              </thead>
              <tbody>
                {fxAnomalies.map((row) => (
                  <tr key={row.entry.id} className="border-t border-line">
                    <td className="p-2 text-center">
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
                    <td className="num p-2 font-bold text-blue-mid">{row.entry.no}</td>
                    <td className="num p-2">{fmtDate(row.entry.date)}</td>
                    <td className="p-2 text-center font-bold">{row.entry.cur}</td>
                    <td className="num p-2 text-end">{fmtNum(row.recorded, 2)}</td>
                    <td className="num p-2 text-end">{fmtNum(row.currentRate, 2)}</td>
                    <td className="p-2 text-center">
                      <Badge tone={row.severity === "critical" ? "red" : row.severity === "warn" ? "amber" : "green"}>
                        {fmtNum(row.pctDiff, 1)}% {row.severity === "critical" ? "شذوذ حرج" : row.severity === "warn" ? "تفاوت" : "سليم"}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {fxAnomalies.length === 0 && (
                  <tr><td colSpan={7} className="p-6 text-center text-muted">لا توجد قيود بعملات أجنبية حالياً؛ جميع القيود بالعملة الأساسية.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
