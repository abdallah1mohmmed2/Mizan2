"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  Router,
  Store,
  Ticket,
  Trash2,
  Wifi,
} from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  addMonthsIso,
  buildTechWhatsAppUrl,
  buildWifiExpenseEntryInput,
  buildWifiSettlementEntryInput,
  buildWifiSubscriptionEntryInput,
  computeWifiActualProfit,
  computeWifiBatchRemaining,
  computeWifiPosSettlement,
  hasWifiSerialOverlap,
  isWifiSubscriberOverdue,
  type TechPaymentMethod,
  type WifiSettlementLog,
  type WifiSubscriberRecord,
} from "@/lib/tech-ops";
import type { TechTabProps } from "./TechOpsManager";
import { PaymentControls, makeTechId } from "./TechShared";

export function WifiTab({ state, persist, today, cur, rate, customers, companyName, whatsappCountryCode, money, submitEntry, toast }: TechTabProps) {
  const defaultMethod: TechPaymentMethod = cur === "YER" ? "cash" : "bank";

  // Batch add
  const [bDenom, setBDenom] = useState("200");
  const [bFrom, setBFrom] = useState("");
  const [bTo, setBTo] = useState("");
  const [bCost, setBCost] = useState("");

  // POS distributor add & deliver
  const [posName, setPosName] = useState("");
  const [posPhone, setPosPhone] = useState("");
  const [posDenom, setPosDenom] = useState("200");
  const [posComm, setPosComm] = useState("10");
  const [deliverCounts, setDeliverCounts] = useState<Record<string, string>>({});
  const [returnEdits, setReturnEdits] = useState<Record<string, string>>({});
  const [settleMethod, setSettleMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [settlePartyId, setSettlePartyId] = useState("");
  const [printSlip, setPrintSlip] = useState<WifiSettlementLog | null>(null);

  // Subscriber add & renew
  const [subName, setSubName] = useState("");
  const [subPhone, setSubPhone] = useState("");
  const [subPlan, setSubPlan] = useState("");
  const [subFee, setSubFee] = useState("");
  const [subExp, setSubExp] = useState(() => addMonthsIso(today, 1));
  const [renewSub, setRenewSub] = useState<WifiSubscriberRecord | null>(null);
  const [renewMethod, setRenewMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [renewPartyId, setRenewPartyId] = useState("");

  // Expense add
  const [expCat, setExpCat] = useState("");
  const [expAmt, setExpAmt] = useState("");
  const [expMethod, setExpMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");

  const profit = computeWifiActualProfit(state.wifiSettlements, state.wifiSubscribers, state.wifiExpenses);
  const overdueCount = state.wifiSubscribers.filter((s) => s.active !== false && !s.paid && isWifiSubscriberOverdue(s.expiryDate, today)).length;

  const handleAddBatch = () => {
    const denom = Number(bDenom) || 0;
    const fromSerial = Math.floor(Number(bFrom) || 0);
    const toSerial = Math.floor(Number(bTo) || 0);
    if (denom <= 0 || fromSerial <= 0 || toSerial < fromSerial) {
      toast("error", "أدخل فئة ونطاق سيريال صحيحين (من ← إلى).");
      return;
    }
    if (hasWifiSerialOverlap(state.wifiBatches, { denom, fromSerial, toSerial })) {
      toast("error", "نطاق السيريال يتداخل مع دفعة موجودة لنفس الفئة!");
      return;
    }
    persist({
      ...state,
      wifiBatches: [
        {
          id: makeTechId("WB"),
          denom,
          fromSerial,
          toSerial,
          soldCount: 0,
          unitCost: bCost.trim() ? round2(Math.max(0, Number(bCost) || 0)) : undefined,
        },
        ...state.wifiBatches,
      ],
    });
    setBFrom("");
    setBTo("");
    setBCost("");
    toast("success", `تمت إضافة دفعة كروت فئة ${denom} (${toSerial - fromSerial + 1} كرت).`);
  };

  const handleAddPos = () => {
    if (!posName.trim()) {
      toast("error", "أدخل اسم البقالة / نقطة البيع.");
      return;
    }
    persist({
      ...state,
      wifiPosAccounts: [
        {
          id: makeTechId("WP"),
          shopName: posName.trim(),
          phone: posPhone.trim() || undefined,
          denom: Number(posDenom) || 200,
          deliveredCards: 0,
          returnedCards: 0,
          commissionPct: Math.min(50, Math.max(0, Number(posComm) || 0)),
        },
        ...state.wifiPosAccounts,
      ],
    });
    setPosName("");
    setPosPhone("");
    toast("success", "تمت إضافة نقطة البيع.");
  };

  const handleDeliverCards = (shopId: string) => {
    const qty = Math.floor(Number(deliverCounts[shopId]) || 0);
    const shop = state.wifiPosAccounts.find((a) => a.id === shopId);
    if (!shop || qty <= 0) {
      toast("error", "أدخل عدد الكروت المسلّمة.");
      return;
    }
    // Deduct from matching batch if available
    const batchIdx = state.wifiBatches.findIndex((b) => b.denom === shop.denom && computeWifiBatchRemaining(b).remaining >= qty);
    const nextBatches =
      batchIdx >= 0
        ? state.wifiBatches.map((b, i) => (i === batchIdx ? { ...b, soldCount: b.soldCount + qty } : b))
        : state.wifiBatches;
    persist({
      ...state,
      wifiBatches: nextBatches,
      wifiPosAccounts: state.wifiPosAccounts.map((a) =>
        a.id === shopId ? { ...a, deliveredCards: a.deliveredCards + qty } : a,
      ),
    });
    setDeliverCounts((p) => ({ ...p, [shopId]: "" }));
    toast("success", `تم تسليم ${qty} كرت إلى ${shop.shopName}${batchIdx >= 0 ? " وخصمها من الدفعة" : ""}.`);
  };

  const handleSettleShop = (shopId: string) => {
    const shop = state.wifiPosAccounts.find((a) => a.id === shopId);
    if (!shop || shop.deliveredCards <= 0) return;
    const rawReturned = returnEdits[shopId] !== undefined ? Number(returnEdits[shopId]) || 0 : shop.returnedCards;
    if (rawReturned < 0 || rawReturned > shop.deliveredCards) {
      toast("error", "عدد الكروت المرتجعة يجب أن يكون بين 0 وعدد الكروت المسلّمة.");
      return;
    }
    if (settleMethod === "credit" && !settlePartyId) {
      toast("error", "اختر العميل/الموزع للتصفية الآجلة.");
      return;
    }
    const calc = computeWifiPosSettlement({
      deliveredCards: shop.deliveredCards,
      returnedCards: rawReturned,
      denom: shop.denom,
      commissionPct: shop.commissionPct,
    });
    if (calc.grossAmount <= 0) {
      // All returned — restock batch if exists, no entry needed
      const batchIdx = state.wifiBatches.findIndex((b) => b.denom === shop.denom && b.soldCount >= rawReturned);
      persist({
        ...state,
        wifiBatches:
          batchIdx >= 0
            ? state.wifiBatches.map((b, i) => (i === batchIdx ? { ...b, soldCount: Math.max(0, b.soldCount - rawReturned) } : b))
            : state.wifiBatches,
        wifiPosAccounts: state.wifiPosAccounts.map((a) =>
          a.id === shopId ? { ...a, deliveredCards: 0, returnedCards: 0, lastSettledDate: today } : a,
        ),
      });
      toast("info", "تم إرجاع كامل الكروت دون مبيعات.");
      return;
    }
    const res = submitEntry(
      buildWifiSettlementEntryInput({
        date: today,
        shopName: shop.shopName,
        grossAmount: calc.grossAmount,
        shopCommission: calc.shopCommission,
        paymentMethod: settleMethod,
        partyId: settlePartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تصفية نقطة البيع.");
      return;
    }
    const log: WifiSettlementLog = {
      id: makeTechId("WS"),
      date: today,
      shopId: shop.id,
      shopName: shop.shopName,
      denom: shop.denom,
      deliveredCards: shop.deliveredCards,
      returnedCards: rawReturned,
      soldCards: calc.soldCards,
      grossAmount: calc.grossAmount,
      shopCommission: calc.shopCommission,
      netDue: calc.netDue,
      paymentMethod: settleMethod,
      entryNo: res.entry?.no,
    };
    const batchIdx = state.wifiBatches.findIndex((b) => b.denom === shop.denom && b.soldCount >= rawReturned);
    persist({
      ...state,
      wifiBatches:
        rawReturned > 0 && batchIdx >= 0
          ? state.wifiBatches.map((b, i) => (i === batchIdx ? { ...b, soldCount: Math.max(0, b.soldCount - rawReturned) } : b))
          : state.wifiBatches,
      wifiPosAccounts: state.wifiPosAccounts.map((a) =>
        a.id === shopId ? { ...a, returnedCards: 0, deliveredCards: 0, lastSettledDate: today } : a,
      ),
      wifiSettlements: [log, ...state.wifiSettlements],
    });
    setReturnEdits((p) => ({ ...p, [shopId]: "0" }));
    toast("success", `تمت تصفية ${shop.shopName} وتحصيل ${money(calc.netDue)} (عمولة: ${money(calc.shopCommission)}).`);
  };

  const handleAddSubscriber = () => {
    const fee = round2(Number(subFee) || 0);
    if (!subName.trim() || !subPlan.trim() || fee <= 0) {
      toast("error", "أدخل اسم المشترك والباقة والرسوم الشهرية.");
      return;
    }
    persist({
      ...state,
      wifiSubscribers: [
        {
          id: makeTechId("SUB"),
          name: subName.trim(),
          phone: subPhone.trim() || undefined,
          planSpeed: subPlan.trim(),
          monthlyFee: fee,
          expiryDate: subExp,
          paid: false,
          active: true,
        },
        ...state.wifiSubscribers,
      ],
    });
    setSubName("");
    setSubPhone("");
    setSubPlan("");
    setSubFee("");
    toast("success", "تمت إضافة المشترك الشهري.");
  };

  const handleConfirmRenew = () => {
    if (!renewSub) return;
    if (renewMethod === "credit" && !renewPartyId) {
      toast("error", "اختر العميل للتجديد الآجل.");
      return;
    }
    const res = submitEntry(
      buildWifiSubscriptionEntryInput({
        date: today,
        subscriberName: renewSub.name,
        planSpeed: renewSub.planSpeed,
        amount: renewSub.monthlyFee,
        paymentMethod: renewMethod,
        partyId: renewPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تجديد الاشتراك.");
      return;
    }
    const baseDate = renewSub.expiryDate > today ? renewSub.expiryDate : today;
    const nextExpiry = addMonthsIso(baseDate, 1);
    persist({
      ...state,
      wifiSubscribers: state.wifiSubscribers.map((s) =>
        s.id === renewSub.id ? { ...s, paid: true, active: true, expiryDate: nextExpiry, lastRenewedDate: today } : s,
      ),
    });
    setRenewSub(null);
    toast("success", `تم تجديد اشتراك ${renewSub.name} حتى ${nextExpiry}.`);
  };

  const handleAddExpense = () => {
    const amt = round2(Number(expAmt) || 0);
    if (!expCat.trim() || amt <= 0) {
      toast("error", "أدخل بند المصروف والمبلغ.");
      return;
    }
    const res = submitEntry(
      buildWifiExpenseEntryInput({ date: today, category: expCat.trim(), amount: amt, paymentMethod: expMethod, cur, rate }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل مصروف الشبكة.");
      return;
    }
    persist({
      ...state,
      wifiExpenses: [
        { id: makeTechId("WE"), date: today, category: expCat.trim(), amount: amt, paymentMethod: expMethod, entryNo: res.entry?.no },
        ...state.wifiExpenses,
      ],
    });
    setExpCat("");
    setExpAmt("");
    toast("success", `تم تسجيل المصروف وترحيله (${res.entry?.no ?? ""}).`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">صافي المحصّل الفعلي (كروت + اشتراكات)</div>
          <div className="mt-1 text-xl font-extrabold text-blue-700 num">{money(profit.totalRevenue)}</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">مصاريف الخط والأبراج</div>
          <div className="mt-1 text-xl font-extrabold text-rose-600 num">{money(profit.totalExpenses)}</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">صافي ربح الشبكة</div>
          <div className={`mt-1 text-xl font-extrabold num ${profit.netProfit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{money(profit.netProfit)}</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">اشتراكات متأخرة</div>
          <div className="mt-1 text-xl font-extrabold text-amber-600 num">{overdueCount}</div>
        </div>
      </div>

      {/* Batches & POS Distributors */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <Ticket className="h-4 w-4 text-blue-600" /> دفعات الكروت المسبقة الدفع (منع تداخل السيريال)
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Field label="الفئة"><input type="number" min="1" className={`${inputCls} h-9 text-xs num`} placeholder="200" value={bDenom} onChange={(e) => setBDenom(e.target.value)} /></Field>
            <Field label="من سيريال"><input type="number" min="1" className={`${inputCls} h-9 text-xs num`} placeholder="1001" value={bFrom} onChange={(e) => setBFrom(e.target.value)} /></Field>
            <Field label="إلى سيريال"><input type="number" min="1" className={`${inputCls} h-9 text-xs num`} placeholder="1500" value={bTo} onChange={(e) => setBTo(e.target.value)} /></Field>
            <Field label="تكلفة الكرت"><input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="0" value={bCost} onChange={(e) => setBCost(e.target.value)} /></Field>
            <div className="col-span-2 flex items-end sm:col-span-1">
              <Btn size="sm" variant="primary" className="h-9 w-full justify-center" onClick={handleAddBatch}><Plus className="h-3.5 w-3.5" /> إضافة</Btn>
            </div>
          </div>
          {state.wifiBatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">لا توجد دفعات كروت بعد.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 font-bold text-muted">
                  <tr>
                    <th className="px-3 py-2">الفئة</th>
                    <th className="px-3 py-2">نطاق السيريال</th>
                    <th className="px-3 py-2">المصروف / الإجمالي</th>
                    <th className="px-3 py-2">المتبقي</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {state.wifiBatches.map((b) => {
                    const r = computeWifiBatchRemaining(b);
                    return (
                      <tr key={b.id}>
                        <td className="px-3 py-2"><Badge tone="blue">{b.denom}</Badge></td>
                        <td className="px-3 py-2 font-mono">{b.fromSerial} — {b.toSerial}</td>
                        <td className="px-3 py-2 num">{b.soldCount} / {r.total}</td>
                        <td className="px-3 py-2 font-bold text-emerald-700 num">{r.remaining} كرت</td>
                        <td className="px-3 py-2">
                          <button type="button" onClick={() => persist({ ...state, wifiBatches: state.wifiBatches.filter((x) => x.id !== b.id) })}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <Store className="h-4 w-4 text-emerald-600" /> نقاط البيع والموزعون (تسليم وتصفية)
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Field label="اسم البقالة *"><input className={`${inputCls} h-9 text-xs`} placeholder="اسم النقطة" value={posName} onChange={(e) => setPosName(e.target.value)} /></Field>
            <Field label="الجوال"><input className={`${inputCls} h-9 text-xs`} placeholder="اختياري" value={posPhone} onChange={(e) => setPosPhone(e.target.value)} /></Field>
            <Field label="الفئة"><input type="number" min="1" className={`${inputCls} h-9 text-xs num`} placeholder="200" value={posDenom} onChange={(e) => setPosDenom(e.target.value)} /></Field>
            <Field label="عمولة %"><input type="number" min="0" max="50" className={`${inputCls} h-9 text-xs num`} placeholder="10" value={posComm} onChange={(e) => setPosComm(e.target.value)} /></Field>
            <div className="col-span-2 flex items-end sm:col-span-1">
              <Btn size="sm" variant="primary" className="h-9 w-full justify-center" onClick={handleAddPos}><Plus className="h-3.5 w-3.5" /> إضافة</Btn>
            </div>
          </div>
          <PaymentControls label="طريقة تحصيل التصفية" method={settleMethod} setMethod={setSettleMethod} partyId={settlePartyId} setPartyId={setSettlePartyId} customers={customers} cur={cur} />
          {state.wifiPosAccounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">لا توجد نقاط بيع مسجّلة.</div>
          ) : (
            <div className="divide-y divide-line">
              {state.wifiPosAccounts.map((a) => {
                const retVal = returnEdits[a.id] !== undefined ? Number(returnEdits[a.id]) || 0 : a.returnedCards;
                const calc = computeWifiPosSettlement({
                  deliveredCards: a.deliveredCards,
                  returnedCards: retVal,
                  denom: a.denom,
                  commissionPct: a.commissionPct,
                });
                return (
                  <div key={a.id} className="space-y-2 py-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-ink">{a.shopName} (فئة {a.denom} · عمولة {a.commissionPct}%)</span>
                      <button type="button" onClick={() => persist({ ...state, wifiPosAccounts: state.wifiPosAccounts.filter((x) => x.id !== a.id) })}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="number" min="1" className="h-8 w-24 rounded-lg border border-line bg-surface px-2 text-xs num" placeholder="تسليم كروت" value={deliverCounts[a.id] ?? ""} onChange={(e) => setDeliverCounts((p) => ({ ...p, [a.id]: e.target.value }))} />
                      <Btn size="sm" variant="secondary" onClick={() => handleDeliverCards(a.id)}>تسليم دفعة</Btn>
                      <span className="text-muted">المسلّم: <strong className="text-ink num">{a.deliveredCards}</strong></span>
                    </div>
                    {a.deliveredCards > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <span>مرتجع:</span>
                          <input type="number" min="0" max={a.deliveredCards} className="h-8 w-20 rounded-lg border border-line bg-white px-2 text-xs font-bold num" value={returnEdits[a.id] ?? String(a.returnedCards)} onChange={(e) => setReturnEdits((p) => ({ ...p, [a.id]: e.target.value }))} />
                        </div>
                        <span className="num">المباع: <strong>{calc.soldCards}</strong> · المطلوب: <strong className="text-emerald-700">{money(calc.netDue)}</strong></span>
                        <Btn variant="success" size="sm" onClick={() => handleSettleShop(a.id)}>تصفية وترحيل</Btn>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Historical Settlements Log */}
      {state.wifiSettlements.length > 0 && (
        <section className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-extrabold text-ink">سجل تصفيات نقاط البيع ({state.wifiSettlements.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 font-bold text-muted">
                <tr>
                  <th className="px-4 py-2">التاريخ</th>
                  <th className="px-4 py-2">نقطة البيع</th>
                  <th className="px-4 py-2">المباع / المرتجع</th>
                  <th className="px-4 py-2">العمولة</th>
                  <th className="px-4 py-2">الصافي</th>
                  <th className="px-4 py-2">سند</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.wifiSettlements.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2 num">{l.date}</td>
                    <td className="px-4 py-2 font-bold">{l.shopName}</td>
                    <td className="px-4 py-2 num">{l.soldCards} / {l.returnedCards}</td>
                    <td className="px-4 py-2 num">{money(l.shopCommission)}</td>
                    <td className="px-4 py-2 font-bold text-emerald-700 num">{money(l.netDue)}</td>
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => setPrintSlip(l)} className="text-blue-600 hover:underline"><Printer className="h-3.5 w-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Subscribers & Expenses */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <Wifi className="h-4 w-4 text-blue-600" /> المشتركون الشهريون (خطوط خاصة / نانو)
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <input className={`${inputCls} h-9 text-xs`} placeholder="اسم المشترك *" value={subName} onChange={(e) => setSubName(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs`} placeholder="الجوال (واتساب)" value={subPhone} onChange={(e) => setSubPhone(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs`} placeholder="الباقة / السرعة *" value={subPlan} onChange={(e) => setSubPlan(e.target.value)} />
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="الرسوم *" value={subFee} onChange={(e) => setSubFee(e.target.value)} />
            <input type="date" className={`${inputCls} h-9 text-xs`} value={subExp} onChange={(e) => setSubExp(e.target.value)} />
            <Btn size="sm" variant="primary" className="h-9 justify-center" onClick={handleAddSubscriber}><Plus className="h-3.5 w-3.5" /> إضافة</Btn>
          </div>
          {state.wifiSubscribers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">لا يوجد مشتركون شهريون بعد.</div>
          ) : (
            <div className="divide-y divide-line text-xs">
              {state.wifiSubscribers.map((sub) => {
                const overdue = sub.active !== false && !sub.paid && isWifiSubscriberOverdue(sub.expiryDate, today);
                const waUrl = sub.phone
                  ? buildTechWhatsAppUrl(
                      sub.phone,
                      `مرحباً ${sub.name}، نذكركم بتجديد اشتراك الإنترنت (${sub.planSpeed}) بمبلغ ${money(sub.monthlyFee)} — تاريخ الانتهاء: ${sub.expiryDate}.`,
                      whatsappCountryCode,
                    )
                  : null;
                return (
                  <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-bold text-ink">{sub.name}</div>
                      <div className="text-muted">{sub.planSpeed} · ينتهي: {sub.expiryDate}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-blue-700 num">{money(sub.monthlyFee)}</span>
                      {sub.active === false ? (
                        <Badge tone="gray">موقوف</Badge>
                      ) : overdue ? (
                        <Badge tone="red"><AlertCircle className="inline h-3 w-3" /> متأخر</Badge>
                      ) : (
                        <Badge tone="green"><CheckCircle2 className="inline h-3 w-3" /> نشط</Badge>
                      )}
                      <Btn size="sm" variant="success" onClick={() => setRenewSub(sub)}><RefreshCw className="h-3 w-3" /> تجديد</Btn>
                      {waUrl && (
                        <a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-emerald-700" aria-label={`واتساب ${sub.name}`}>
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button type="button" onClick={() => persist({ ...state, wifiSubscribers: state.wifiSubscribers.map((s) => (s.id === sub.id ? { ...s, active: s.active === false } : s)) })} className="text-[11px] font-bold text-muted underline">
                        {sub.active === false ? "تفعيل" : "إيقاف"}
                      </button>
                      <button type="button" onClick={() => persist({ ...state, wifiSubscribers: state.wifiSubscribers.filter((s) => s.id !== sub.id) })}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="surface-card p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <Router className="h-4 w-4 text-rose-500" /> مصاريف الخط الرئيسي والأبراج
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input className={`${inputCls} h-9 text-xs`} placeholder="بند المصروف *" value={expCat} onChange={(e) => setExpCat(e.target.value)} />
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="المبلغ *" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} />
            <select className={`${inputCls} h-9 text-xs`} value={expMethod} onChange={(e) => setExpMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
              {cur === "YER" && <option value="cash">نقدي</option>}
              <option value="bank">بنكي</option>
            </select>
          </div>
          <Btn size="sm" variant="primary" className="w-full justify-center" onClick={handleAddExpense}>تسجيل المصروف وترحيل القيد</Btn>
          {state.wifiExpenses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">لا توجد مصاريف مسجّلة.</div>
          ) : (
            <div className="space-y-1.5 text-xs">
              {state.wifiExpenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between rounded-xl border border-line bg-slate-50 px-3 py-2">
                  <span><strong>{e.category}</strong> · {e.date}</span>
                  <div className="flex items-center gap-2">
                    <Badge tone="red">{money(e.amount)}</Badge>
                    <button type="button" onClick={() => persist({ ...state, wifiExpenses: state.wifiExpenses.filter((x) => x.id !== e.id) })}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Renew subscriber modal */}
      {renewSub && (
        <Modal onClose={() => setRenewSub(null)} title={`تجديد اشتراك ${renewSub.name}`}>
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 text-xs num">الباقة: <strong>{renewSub.planSpeed}</strong> · المبلغ: <strong>{money(renewSub.monthlyFee)}</strong></div>
            <PaymentControls method={renewMethod} setMethod={setRenewMethod} partyId={renewPartyId} setPartyId={setRenewPartyId} customers={customers} cur={cur} />
            <Btn variant="success" className="w-full justify-center" onClick={handleConfirmRenew}>تأكيد التجديد وترحيل القيد</Btn>
          </div>
        </Modal>
      )}

      {/* Print settlement slip modal */}
      {printSlip && (
        <Modal onClose={() => setPrintSlip(null)} title="سند تصفية نقطة بيع كروت Wi-Fi">
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-xs">
              <div className="text-center text-base font-extrabold">{companyName || "شبكة Wi-Fi"}</div>
              <div className="text-center text-muted">سند تصفية كروت — {printSlip.date}</div>
              <hr className="border-line" />
              <div className="grid grid-cols-2 gap-2 num">
                <div><strong>نقطة البيع:</strong> {printSlip.shopName}</div>
                <div><strong>الفئة:</strong> {printSlip.denom}</div>
                <div><strong>المسلّم:</strong> {printSlip.deliveredCards}</div>
                <div><strong>المرتجع:</strong> {printSlip.returnedCards}</div>
                <div><strong>المباع:</strong> {printSlip.soldCards}</div>
                <div><strong>العمولة:</strong> {money(printSlip.shopCommission)}</div>
                <div className="col-span-2 font-extrabold text-emerald-700">الصافي المحصّل: {money(printSlip.netDue)}</div>
              </div>
              <div className="pt-4 text-[11px] text-muted">توقيع نقطة البيع: ______________</div>
            </div>
            <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة السند</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
