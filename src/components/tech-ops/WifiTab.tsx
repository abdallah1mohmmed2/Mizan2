"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Router, Store, Ticket, Wifi } from "lucide-react";
import { Badge, Btn } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  buildWifiSettlementEntryInput,
  computeWifiBatchRemaining,
  computeWifiPosSettlement,
  isWifiSubscriberOverdue,
  type TechOpsState,
} from "@/lib/tech-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const KPI = "rounded-2xl border border-line/90 bg-white/90 p-4 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

interface Props {
  state: TechOpsState;
  persist: (next: TechOpsState) => void;
  today: string;
  cur: CurCode;
  rate: number;
  money: (n: number) => string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function WifiTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [returnEdits, setReturnEdits] = useState<Record<string, string>>({});

  const totalWifiRev = round2(
    state.wifiPosAccounts.reduce(
      (s, a) => s + computeWifiPosSettlement(a).netDue,
      0,
    ) + state.wifiSubscribers.filter((sub) => sub.paid).reduce((s, sub) => s + sub.monthlyFee, 0),
  );
  const totalWifiExp = round2(state.wifiExpenses.reduce((s, e) => s + e.amount, 0));
  const overdueCount = state.wifiSubscribers.filter((s) => !s.paid && isWifiSubscriberOverdue(s.expiryDate, today)).length;

  const handleSettleShop = (shopId: string) => {
    const shop = state.wifiPosAccounts.find((a) => a.id === shopId);
    if (!shop) return;
    const returned = returnEdits[shopId] !== undefined ? Number(returnEdits[shopId]) || 0 : shop.returnedCards;
    const calc = computeWifiPosSettlement({
      deliveredCards: shop.deliveredCards,
      returnedCards: returned,
      denom: shop.denom,
      commissionPct: shop.commissionPct,
    });
    const entry = buildWifiSettlementEntryInput({
      date: today,
      shopName: shop.shopName,
      grossAmount: calc.grossAmount,
      shopCommission: calc.shopCommission,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تصفية نقطة البيع.");
      return;
    }
    persist({
      ...state,
      wifiPosAccounts: state.wifiPosAccounts.map((a) => (a.id === shopId ? { ...a, returnedCards: returned, deliveredCards: 0 } : a)),
    });
    toast("success", `تمت تصفية ${shop.shopName} وتحصيل ${money(calc.netDue)} (عمولة البقالة: ${money(calc.shopCommission)}).`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className={KPI}>
          <div className="text-xs font-semibold text-muted">صافي تحصيلات الكروت والمشتركين</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700">{money(totalWifiRev)}</div>
        </div>
        <div className={KPI}>
          <div className="text-xs font-semibold text-muted">مصاريف الخط الرئيسي والأبراج</div>
          <div className="mt-1 text-2xl font-extrabold text-rose-600">{money(totalWifiExp)}</div>
        </div>
        <div className={KPI}>
          <div className="text-xs font-semibold text-muted">اشتراكات متأخرة عن التجديد</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600">{overdueCount}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className={`${CARD} overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4 text-sm font-extrabold text-ink">
            <Ticket className="h-4 w-4 text-blue-600" /> دفعات الكروت المسبقة الدفع (بالسيريال)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-2.5">الفئة</th>
                  <th className="px-4 py-2.5">من / إلى سيريال</th>
                  <th className="px-4 py-2.5">المباع</th>
                  <th className="px-4 py-2.5">المتبقي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.wifiBatches.map((b) => {
                  const r = computeWifiBatchRemaining(b);
                  return (
                    <tr key={b.id}>
                      <td className="px-4 py-2.5"><Badge tone="blue">{b.denom} ريال</Badge></td>
                      <td className="px-4 py-2.5 font-mono text-xs">{b.fromSerial} — {b.toSerial}</td>
                      <td className="px-4 py-2.5">{b.soldCount} / {r.total}</td>
                      <td className="px-4 py-2.5 font-extrabold text-emerald-700">{r.remaining} كرت</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${CARD} overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4 text-sm font-extrabold text-ink">
            <Store className="h-4 w-4 text-emerald-600" /> تصفية نقاط البيع والموزعين (البقالات والأكشاك)
          </div>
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
                <div key={a.id} className="space-y-2 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-ink">{a.shopName} (فئة {a.denom})</span>
                    <Badge tone="amber">عمولة {a.commissionPct}%</Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>المسلم: <strong>{a.deliveredCards}</strong> · المرتجع:</span>
                    <input
                      type="number"
                      className="h-8 w-20 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                      value={returnEdits[a.id] ?? String(a.returnedCards)}
                      onChange={(e) => setReturnEdits((p) => ({ ...p, [a.id]: e.target.value }))}
                      aria-label={`مرتجع ${a.shopName}`}
                    />
                    <span>المباع: <strong>{calc.soldCards}</strong> · المطلوب: <strong className="text-emerald-700">{money(calc.netDue)}</strong></span>
                    <Btn variant="success" size="sm" onClick={() => handleSettleShop(a.id)} disabled={a.deliveredCards === 0}>
                      تصفية وترحيل
                    </Btn>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className={`${CARD} overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4 text-sm font-extrabold text-ink">
            <Wifi className="h-4 w-4 text-blue-600" /> المشتركون الشهريون (خطوط خاصة / نانو)
          </div>
          <div className="divide-y divide-line text-xs">
            {state.wifiSubscribers.map((sub) => {
              const overdue = !sub.paid && isWifiSubscriberOverdue(sub.expiryDate, today);
              return (
                <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <div>
                    <div className="text-sm font-bold text-ink">{sub.name}</div>
                    <div className="text-muted">{sub.planSpeed} · ينتهي: {sub.expiryDate}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-blue-700">{money(sub.monthlyFee)}</span>
                    {overdue ? (
                      <Badge tone="red"><AlertCircle className="inline h-3 w-3" /> متأخر</Badge>
                    ) : (
                      <Badge tone="green"><CheckCircle2 className="inline h-3 w-3" /> نشط</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className={`${CARD} p-5`}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-ink">
            <Router className="h-4 w-4 text-rose-500" /> مصاريف التشغيل والأبراج
          </h3>
          <div className="space-y-2 text-xs">
            {state.wifiExpenses.map((e) => (
              <div key={e.id} className="flex items-center justify-between rounded-xl border border-line bg-slate-50 px-3 py-2">
                <span className="font-bold text-ink">{e.category}</span>
                <Badge tone="red">{money(e.amount)}</Badge>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
