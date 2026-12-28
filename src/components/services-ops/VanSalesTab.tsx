"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Calculator, CheckCircle2, Gift, Plus, Truck, Warehouse as WarehouseIcon } from "lucide-react";
import { Badge, Btn } from "@/components/ui/ui";
import type { EntryInput } from "@/lib/accounting";
import type { Item, Warehouse } from "@/lib/demo-data";
import { round2, type CurCode } from "@/lib/format";
import { buildVanTransferEntry, buildVanWarehouseName, resolveRealItemCost } from "@/lib/sector-deep-links";
import {
  PRICE_TIER_LABELS,
  buildFxDiffEntryInput,
  buildVanSettlementEntryInput,
  computeFxDifference,
  computeVanSettlement,
  computeWholesaleBonus,
  type PriceTierKey,
  type ServicesOpsState,
} from "@/lib/services-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

interface Props {
  state: ServicesOpsState;
  persist: (next: ServicesOpsState) => void;
  today: string;
  defaultCustomerId?: string;
  items?: Item[];
  warehouses?: Warehouse[];
  addWarehouse?: (wh: Omit<Warehouse, "id" | "active">) => { ok: boolean; error?: string };
  baseCurrency?: CurCode;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function VanSalesTab({ state, persist, today, defaultCustomerId, items = [], warehouses = [], addWarehouse, baseCurrency = "YER", submitEntry, toast }: Props) {
  const [activeTier, setActiveTier] = useState<PriceTierKey>("wholesale");
  const [bonusOrderQty, setBonusOrderQty] = useState("25");
  const [fxAmount, setFxAmount] = useState("1000");
  const [bookedRate, setBookedRate] = useState("530");
  const [settledRate, setSettledRate] = useState("535");
  const [trCostInputs, setTrCostInputs] = useState<Record<string, string>>({});
  const activeItems = useMemo(() => items.filter((i) => i.active !== false), [items]);
  const [newTrItemCode, setNewTrItemCode] = useState("");
  const [newTrQty, setNewTrQty] = useState("10");
  const [newTrUnitCost, setNewTrUnitCost] = useState("");
  const [newTrToWh, setNewTrToWh] = useState("");
  const [newTrDir, setNewTrDir] = useState<"load" | "return">("load");

  const fxResult = computeFxDifference(Number(fxAmount) || 0, Number(bookedRate) || 0, Number(settledRate) || 0);

  const handleSettleSheet = (sheetId: string) => {
    const sheet = state.vanSheets.find((s) => s.id === sheetId);
    if (!sheet || sheet.status === "settled") return;
    const calc = computeVanSettlement(sheet);
    const entry = buildVanSettlementEntryInput({
      date: today,
      repName: sheet.repName,
      sheetNo: sheet.sheetNo,
      cashSales: calc.cashSales,
      creditSales: calc.creditSales,
      commissionAmount: calc.commissionAmount,
      customerPartyId: defaultCustomerId,
      cur: sheet.currency,
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل قيد تصفية المندوب.");
      return;
    }
    persist({
      ...state,
      vanSheets: state.vanSheets.map((s) => (s.id === sheetId ? { ...s, status: "settled" } : s)),
    });
    toast("success", `تمت تصفية عهدة ${sheet.repName} وترحيل قيدها (${sheet.sheetNo}).`);
  };

  const handleCreateVanWarehouse = (repName: string, plate: string) => {
    if (!addWarehouse) return;
    const name = buildVanWarehouseName(repName, plate);
    if (warehouses.some((w) => w.name === name)) {
      toast("info", `المستودع المتنقل «${name}» مرتبط مسبقاً بالتحويلات ونقطة البيع.`);
      return;
    }
    const res = addWarehouse({
      name,
      location: "سيارة توزيع متنقلة",
    });
    if (!res.ok) {
      toast("error", res.error || "تعذر إنشاء مستودع السيارة.");
      return;
    }
    toast("success", `تم اعتماد «${name}» كمستودع فعلي في التحويلات ونقطة البيع.`);
  };

  const handleReceiveTransfer = (id: string) => {
    const tr = state.transfers.find((t) => t.id === id);
    if (tr) {
      const manualUnit = Number(trCostInputs[id]) || 0;
      const resolved = resolveRealItemCost(items, tr.itemName, manualUnit);
      if (resolved.unitCost <= 0) {
        toast("error", `أدخل تكلفة الوحدة الفعلية للصنف «${tr.itemName}» قبل تأكيد الاستلام.`);
        return;
      }
      const totalCost = round2(Math.max(0, Number(tr.qty) || 0) * resolved.unitCost);
      if (totalCost > 0) {
        const entry = buildVanTransferEntry({
          date: today,
          transferNo: tr.transferNo,
          fromWarehouse: tr.fromWarehouse,
          toWarehouse: tr.toWarehouse,
          totalCost,
          direction: "load",
          cur: baseCurrency,
          rate: 1,
        });
        if (entry) {
          const res = submitEntry(entry, "post");
          if (!res.ok) {
            toast("error", res.errors[0] || "تعذر ترحيل قيد التحويل المخزني.");
            return;
          }
        }
      }
      toast(
        "success",
        `تم استلام التحويل (${tr.transferNo}) بالتكلفة الفعلية ${totalCost.toLocaleString("en-US")} ${baseCurrency} (${resolved.source === "item" ? "من بطاقة الصنف" : "يدوي"}).`,
      );
    }
    persist({
      ...state,
      transfers: state.transfers.map((t) => (t.id === id ? { ...t, status: "received" } : t)),
    });
  };

  const handleCreateVanTransfer = () => {
    const pickedItem = activeItems.find((i) => i.code === newTrItemCode);
    const qty = Math.max(0, Number(newTrQty) || 0);
    const unitCost = pickedItem && Number(pickedItem.cost) > 0 ? round2(pickedItem.cost) : Math.max(0, Number(newTrUnitCost) || 0);
    if (!pickedItem || qty <= 0) {
      toast("warn", "اختر صنفاً فعلياً من المخزون وأدخل كمية صحيحة.");
      return;
    }
    if (unitCost <= 0) {
      toast("warn", "أدخل تكلفة الوحدة الفعلية للصنف.");
      return;
    }
    const mainWh = warehouses[0]?.name || "المستودع الرئيسي";
    const targetVan = newTrToWh || warehouses.find((w) => w.name.startsWith("سيارة:"))?.name || "سيارة التوزيع";
    const fromWarehouse = newTrDir === "load" ? mainWh : targetVan;
    const toWarehouse = newTrDir === "load" ? targetVan : mainWh;
    const transferNo = `TR-VAN-${state.transfers.length + 101}`;
    const totalCost = round2(qty * unitCost);
    const entry = buildVanTransferEntry({
      date: today,
      transferNo,
      fromWarehouse,
      toWarehouse,
      totalCost,
      direction: newTrDir,
      cur: baseCurrency,
      rate: 1,
    });
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل التحويل المخزني.");
        return;
      }
    }
    persist({
      ...state,
      transfers: [
        {
          id: `TR-${Date.now()}`,
          transferNo,
          fromWarehouse,
          toWarehouse,
          itemName: pickedItem.name,
          qty,
          unit: pickedItem.unit,
          date: today,
          status: "received",
        },
        ...state.transfers,
      ],
    });
    setNewTrQty("10");
    toast("success", `تم ترحيل تحويل ${newTrDir === "load" ? "تحميل" : "إرجاع"} «${pickedItem.name}» بالتكلفة الفعلية ${totalCost.toLocaleString("en-US")} ${baseCurrency}.`);
  };

  const handlePostFx = () => {
    if (fxResult.absAmount <= 0) {
      toast("warn", "لا يوجد فرق عملة لترحيله.");
      return;
    }
    const entry = buildFxDiffEntryInput({
      date: today,
      label: `مبلغ ${fxAmount} أجنبي (من ${bookedRate} إلى ${settledRate})`,
      absAmount: fxResult.absAmount,
      isGain: fxResult.isGain,
      cur: "YER",
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل قيد فرق العملة.");
      return;
    }
    toast("success", `تم ترحيل ${fxResult.isGain ? "ربح" : "خسارة"} فرق العملة (${fxResult.absAmount.toLocaleString("en-US")} YER).`);
  };

  return (
    <div className="space-y-6">
      <section className={`${CARD} p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Truck className="h-5 w-5 text-blue-600" />
            سندات تحميل سيارات التوزيع (Van Sales) وتصفية المساء
          </h2>
          <Badge tone="blue">{state.vanSheets.filter((s) => s.status === "open").length} عهد مفتوحة</Badge>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {state.vanSheets.map((sheet) => {
            const m = computeVanSettlement(sheet);
            return (
              <article key={sheet.id} className="rounded-2xl border border-line bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-muted">{sheet.sheetNo}</span>
                      <Badge tone={sheet.status === "settled" ? "green" : "amber"}>
                        {sheet.status === "settled" ? "مصفّى" : "مفتوح بالخارج"}
                      </Badge>
                    </div>
                    <h3 className="mt-1 text-sm font-extrabold text-ink">{sheet.repName}</h3>
                    <p className="text-xs text-muted">{sheet.vehiclePlate} — من {sheet.warehouseName}</p>
                    {(() => {
                      const expectedName = buildVanWarehouseName(sheet.repName, sheet.vehiclePlate);
                      const linked = warehouses.some((w) => w.name === expectedName);
                      return linked ? (
                        <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                          <WarehouseIcon className="h-3 w-3" /> مرتبط كمستودع فعلي في التحويلات والكاشير
                        </div>
                      ) : addWarehouse ? (
                        <button
                          type="button"
                          onClick={() => handleCreateVanWarehouse(sheet.repName, sheet.vehiclePlate)}
                          className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-blue-300 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 hover:bg-blue-100"
                        >
                          <WarehouseIcon className="h-3 w-3" /> تحويل إلى مستودع فعلي
                        </button>
                      ) : null;
                    })()}
                  </div>
                  <div className="text-left text-xs">
                    <div className="font-bold text-ink">عمولة {sheet.commissionPct}%</div>
                    <div className="text-muted">على {sheet.commissionBase === "collected" ? "المحصل نقداً" : "إجمالي المبيعات"}</div>
                  </div>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="text-muted">
                      <tr className="border-b border-line">
                        <th className="py-1.5">الصنف</th>
                        <th className="py-1.5">محمّل</th>
                        <th className="py-1.5">نقدي</th>
                        <th className="py-1.5">آجل</th>
                        <th className="py-1.5">مرتجع</th>
                        <th className="py-1.5">متبقي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {sheet.lines.map((l) => {
                        const rem = l.qtyLoaded - l.qtyCashSold - l.qtyCreditSold - l.qtyReturned;
                        return (
                          <tr key={l.id}>
                            <td className="py-2 font-semibold text-ink">{l.itemName}</td>
                            <td className="py-2">{l.qtyLoaded}</td>
                            <td className="py-2 text-emerald-700 font-bold">{l.qtyCashSold}</td>
                            <td className="py-2 text-amber-700 font-bold">{l.qtyCreditSold}</td>
                            <td className="py-2 text-rose-700">{l.qtyReturned}</td>
                            <td className="py-2 font-bold">{rem}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-xl bg-white p-2.5 border border-line/70">
                    <div className="text-muted">نقدي</div>
                    <div className="font-extrabold text-emerald-700">{m.cashSales.toLocaleString("en-US")} {sheet.currency}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-line/70">
                    <div className="text-muted">آجل</div>
                    <div className="font-extrabold text-amber-700">{m.creditSales.toLocaleString("en-US")} {sheet.currency}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-line/70">
                    <div className="text-muted">مرتجع</div>
                    <div className="font-extrabold text-ink">{m.returnsValue.toLocaleString("en-US")} {sheet.currency}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-line/70">
                    <div className="text-muted">عمولة المندوب</div>
                    <div className="font-extrabold text-blue-700">{m.commissionAmount.toLocaleString("en-US")} {sheet.currency}</div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted">المتبقي في السيارة: <strong className="text-ink">{m.qtyRemaining} وحدة</strong></span>
                  {sheet.status === "open" ? (
                    <Btn size="sm" variant="primary" onClick={() => handleSettleSheet(sheet.id)}>
                      <CheckCircle2 className="h-4 w-4" />
                      تصفية وترحيل قيد {sheet.sheetNo}
                    </Btn>
                  ) : (
                    <Badge tone="green">تم ترحيل القيد المحاسبي</Badge>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`${CARD} p-5`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Gift className="h-5 w-5 text-emerald-600" />
              شرائح التسعير وبونص الجملة
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(PRICE_TIER_LABELS) as PriceTierKey[]).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setActiveTier(tier)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    activeTier === tier ? "bg-blue-600 text-white" : "border border-line bg-surface text-ink hover:border-blue-300"
                  }`}
                >
                  {PRICE_TIER_LABELS[tier]}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="bonus-qty" className="font-bold text-ink">كمية طلب العميل لاختبار البونص:</label>
            <input
              id="bonus-qty"
              type="number"
              min="1"
              value={bonusOrderQty}
              onChange={(e) => setBonusOrderQty(e.target.value)}
              className="h-9 w-24 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50/80 text-muted">
                <tr>
                  <th className="px-3 py-2">الصنف</th>
                  <th className="px-3 py-2">سعر ({PRICE_TIER_LABELS[activeTier]})</th>
                  <th className="px-3 py-2">قاعدة البونص</th>
                  <th className="px-3 py-2">الإجمالي مع المجاني</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.priceItems.map((item) => {
                  const b = computeWholesaleBonus(Number(bonusOrderQty) || 0, item.bonusRule.buyQty, item.bonusRule.freeQty);
                  return (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5 font-bold text-ink">{item.name}<div className="font-mono text-[11px] font-normal text-muted">{item.sku}</div></td>
                      <td className="px-3 py-2.5 font-extrabold text-blue-700 whitespace-nowrap">{item.prices[activeTier].toLocaleString("en-US")} {item.currency}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap"><Badge tone="green">{item.bonusRule.buyQty} + {item.bonusRule.freeQty} مجاناً</Badge></td>
                      <td className="px-3 py-2.5 font-semibold">{b.totalDelivered} {item.unit} <span className="text-emerald-700">(منها {b.freeUnits} مجاني)</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${CARD} p-5 space-y-5`}>
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
                <ArrowLeftRight className="h-5 w-5 text-indigo-600" />
                التحويلات المخزنية والبضاعة في الطريق (بالتكلفة الفعلية)
              </h2>
              <Link href="/transfers" className="text-xs font-bold text-blue-700 hover:underline">
                شاشة التحويلات الكاملة ←
              </Link>
            </div>

            {activeItems.length > 0 && (
              <div className="mb-3 grid grid-cols-1 gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <label className="mb-1 block font-bold text-muted">صنف من المخزون</label>
                  <select
                    value={newTrItemCode}
                    onChange={(e) => {
                      setNewTrItemCode(e.target.value);
                      const it = activeItems.find((x) => x.code === e.target.value);
                      if (it) setNewTrUnitCost(String(round2(it.cost || 0)));
                    }}
                    className="h-9 w-full rounded-xl border border-line bg-surface px-2 font-bold"
                  >
                    <option value="">اختر الصنف…</option>
                    {activeItems.map((it) => (
                      <option key={it.code} value={it.code}>{it.name} (تكلفة {round2(it.cost || 0)})</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-bold text-muted">العملية</label>
                  <select value={newTrDir} onChange={(e) => setNewTrDir(e.target.value as "load" | "return")} className="h-9 w-full rounded-xl border border-line bg-surface px-2 font-bold">
                    <option value="load">تحميل للسيارة</option>
                    <option value="return">إرجاع للرئيسي</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-bold text-muted">السيارة / المخزن</label>
                  <select value={newTrToWh} onChange={(e) => setNewTrToWh(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2 font-bold">
                    <option value="">سيارة التوزيع</option>
                    {warehouses.map((w) => <option key={w.id} value={w.name}>{w.name}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-bold text-muted">الكمية</label>
                  <input type="number" min="1" value={newTrQty} onChange={(e) => setNewTrQty(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2 font-bold" />
                </div>
                <div className="sm:col-span-2">
                  <Btn size="sm" variant="primary" className="w-full justify-center" onClick={handleCreateVanTransfer}>
                    <Plus className="h-3.5 w-3.5" /> ترحيل
                  </Btn>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {state.transfers.map((tr) => {
                const resolved = resolveRealItemCost(items, tr.itemName, Number(trCostInputs[tr.id]) || 0);
                const estTotal = round2(Math.max(0, Number(tr.qty) || 0) * resolved.unitCost);
                return (
                  <div key={tr.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-slate-50/70 p-3 text-xs">
                    <div>
                      <div className="font-bold text-ink">{tr.itemName} ({tr.qty} {tr.unit})</div>
                      <div className="text-muted">{tr.fromWarehouse} ← {tr.toWarehouse} • {tr.transferNo}</div>
                      {resolved.source === "item" && (
                        <div className="mt-0.5 text-[11px] font-bold text-emerald-700">
                          التكلفة الفعلية من الصنف: {resolved.unitCost.toLocaleString("en-US")} × {tr.qty} = {estTotal.toLocaleString("en-US")} {baseCurrency}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={tr.status === "received" ? "green" : "amber"}>
                        {tr.status === "received" ? "مُستلم" : "في الطريق"}
                      </Badge>
                      {tr.status === "in_transit" && (
                        <>
                          {resolved.source === "manual" && (
                            <input
                              type="number"
                              min="0"
                              placeholder="تكلفة الوحدة"
                              value={trCostInputs[tr.id] ?? ""}
                              onChange={(e) => setTrCostInputs((p) => ({ ...p, [tr.id]: e.target.value }))}
                              className="h-8 w-24 rounded-lg border border-line bg-surface px-2 text-[11px] font-bold"
                            />
                          )}
                          <Btn size="sm" variant="secondary" onClick={() => handleReceiveTransfer(tr.id)}>
                            تأكيد الاستلام
                          </Btn>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-ink">
              <Calculator className="h-4 w-4 text-blue-600" />
              حاسبة وترحيل فروق العملة (FX Diff)
            </h3>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label htmlFor="fx-amt" className="mb-1 block font-bold text-muted">المبلغ الأجنبي</label>
                <input id="fx-amt" type="number" value={fxAmount} onChange={(e) => setFxAmount(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2.5 font-bold" />
              </div>
              <div>
                <label htmlFor="fx-book" className="mb-1 block font-bold text-muted">سعر القيد</label>
                <input id="fx-book" type="number" value={bookedRate} onChange={(e) => setBookedRate(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2.5 font-bold" />
              </div>
              <div>
                <label htmlFor="fx-settle" className="mb-1 block font-bold text-muted">سعر التسوية</label>
                <input id="fx-settle" type="number" value={settledRate} onChange={(e) => setSettledRate(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2.5 font-bold" />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <Badge tone={fxResult.isGain ? "green" : fxResult.isLoss ? "red" : "gray"}>
                {fxResult.isGain
                  ? `ربح فرق عملة: ${fxResult.absAmount.toLocaleString("en-US")} YER`
                  : fxResult.isLoss
                    ? `خسارة فرق عملة: ${fxResult.absAmount.toLocaleString("en-US")} YER`
                    : "متطابق (0)"}
              </Badge>
              <Btn size="sm" variant="primary" onClick={handlePostFx}>ترحيل قيد فرق العملة</Btn>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
