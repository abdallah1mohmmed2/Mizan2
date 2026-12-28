"use client";

import { useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, Coins, Gem, Scale, Scissors, Trash2, Users } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  aggregateSalonStaffDues,
  buildGoldTradeInEntryInput,
  buildSalonConsumableEntryInput,
  buildSalonInvoiceEntryInput,
  computeEquivalentGoldWeight,
  computeGoldPieceLivePrice,
  computeGoldScrapTradeIn,
  computeSalonCommissionSplit,
  deriveKaratPricesFrom21k,
  getKaratUnitPrice,
  type FashionOpsState,
  type GoldKarat,
} from "@/lib/fashion-ops";

interface Props {
  state: FashionOpsState;
  persist: (next: FashionOpsState) => void;
  today: string;
  cur: CurCode;
  rate: number;
  money: (n: number) => string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function GoldTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [price21Input, setPrice21Input] = useState(String(state.goldBoard.price21));
  const [scrapCust, setScrapCust] = useState("أم محمد الصبري");
  const [scrapKarat, setScrapKarat] = useState<GoldKarat>(21);
  const [scrapGross, setScrapGross] = useState("15.400");
  const [scrapStones, setScrapStones] = useState("0.650");
  const [newPieceId, setNewPieceId] = useState(state.goldPieces[0]?.id ?? "");

  const eqReport = useMemo(
    () =>
      computeEquivalentGoldWeight([
        ...state.goldPieces.filter((p) => p.inStock).map((p) => ({ weightGrams: p.weightGrams, karat: p.karat })),
        ...state.goldScrapVault.map((s) => ({ weightGrams: s.netWeight, karat: s.karat })),
      ]),
    [state.goldPieces, state.goldScrapVault],
  );

  const selectedNewPiece = state.goldPieces.find((p) => p.id === newPieceId) ?? state.goldPieces[0];
  const selectedNewPrice = selectedNewPiece ? computeGoldPieceLivePrice(selectedNewPiece, state.goldBoard).totalPrice : 0;
  const scrapBuyRate = round2(getKaratUnitPrice(state.goldBoard, scrapKarat) * 0.96);

  const tradeInCalc = useMemo(
    () =>
      computeGoldScrapTradeIn({
        grossWeight: Number(scrapGross) || 0,
        stoneDeduction: Number(scrapStones) || 0,
        karat: scrapKarat,
        buyPricePerGram: scrapBuyRate,
        newPiecePrice: selectedNewPrice,
      }),
    [scrapGross, scrapStones, scrapKarat, scrapBuyRate, selectedNewPrice],
  );

  const handleUpdateGoldBoard = () => {
    const p21 = Number(price21Input) || 0;
    if (p21 <= 0) {
      toast("error", "أدخل سعر جرام عيار 21 صحيحاً.");
      return;
    }
    const derived = deriveKaratPricesFrom21k(p21);
    persist({ ...state, goldBoard: { updatedAt: today, ...derived } });
    toast("success", `تم تحديث تسعيرة جميع القطع لحظياً (عيار 21: ${money(derived.price21)} / جرام).`);
  };

  const handleExecuteTradeIn = () => {
    if (!selectedNewPiece || tradeInCalc.netWeight <= 0) {
      toast("error", "تحقق من وزن الذهب الكسر والقطعة الجديدة.");
      return;
    }
    const entry = buildGoldTradeInEntryInput({
      date: today,
      desc: `استبدال ذهب كسر (${tradeInCalc.netWeight} جم عيار ${scrapKarat}) بـ ${selectedNewPiece.name}`,
      newPiecePrice: selectedNewPrice,
      scrapValue: tradeInCalc.scrapValue,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل قيد الاستبدال.");
      return;
    }
    persist({
      ...state,
      goldScrapVault: [
        {
          id: makeId("GS"),
          date: today,
          customerName: scrapCust.trim() || "زبون نقدي",
          karat: scrapKarat,
          grossWeight: Number(scrapGross) || 0,
          stoneDeduction: Number(scrapStones) || 0,
          netWeight: tradeInCalc.netWeight,
          buyPricePerGram: scrapBuyRate,
          scrapValue: tradeInCalc.scrapValue,
          newPiecePrice: selectedNewPrice,
          netPayableByCustomer: tradeInCalc.netPayableByCustomer,
        },
        ...state.goldScrapVault,
      ],
    });
    toast("success", `تم تسجيل الاستبدال وإيداع الكسر في خزنة التذويب${res.entry?.no ? ` (قيد ${res.entry.no})` : ""}.`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">سعر جرام عيار 24</div>
          <div className="mt-1 text-xl font-extrabold text-amber-700">{money(state.goldBoard.price24)}</div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">سعر جرام عيار 21</div>
          <div className="mt-1 text-xl font-extrabold text-amber-600">{money(state.goldBoard.price21)}</div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">سعر جرام عيار 18</div>
          <div className="mt-1 text-xl font-extrabold text-ink">{money(state.goldBoard.price18)}</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/85 p-4 shadow-[0_10px_28px_-14px_rgba(180,83,9,0.18)] backdrop-blur-md">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
            <Scale className="h-3.5 w-3.5" /> الجرد الموحّد (مكافئ عيار 21)
          </div>
          <div className="mt-1 text-xl font-extrabold text-amber-900">{eqReport.eq21g.toFixed(3)} جم</div>
          <div className="text-[11px] font-semibold text-amber-700">صافي عيار 24: {eqReport.pure24g.toFixed(3)} جم</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
            <Coins className="h-5 w-5 text-amber-600" />
            تحديث سعر الذهب اليومي (تسعير ديناميكي فوري)
          </h2>
          <p className="mb-4 text-xs text-muted">أدخل سعر جرام عيار 21 اليوم ليقوم النظام تلقائياً بإعادة تسعير عيار 24 و18 وكافة القطع المعروضة دون تعديل يدوي.</p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <Field label="سعر جرام الذهب عيار 21 اليوم">
                <input type="number" className={inputCls} value={price21Input} onChange={(e) => setPrice21Input(e.target.value)} />
              </Field>
            </div>
            <Btn variant="primary" className="shrink-0" onClick={handleUpdateGoldBoard}>تحديث أسعار المحل فوراً</Btn>
          </div>
        </section>

        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Gem className="h-5 w-5 text-blue-600" />
            شراء الذهب المستعمل (الكسر) والاستبدال
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم العميل"><input className={inputCls} value={scrapCust} onChange={(e) => setScrapCust(e.target.value)} /></Field>
            <Field label="عيار الذهب الكسر">
              <select className={inputCls} value={scrapKarat} onChange={(e) => setScrapKarat(Number(e.target.value) as GoldKarat)}>
                <option value={24}>عيار 24</option>
                <option value={21}>عيار 21</option>
                <option value={18}>عيار 18</option>
              </select>
            </Field>
            <Field label="الوزن القائم (جم)"><input type="number" step="0.001" className={inputCls} value={scrapGross} onChange={(e) => setScrapGross(e.target.value)} /></Field>
            <Field label="خصم الفصوص والشوائب (جم)"><input type="number" step="0.001" className={inputCls} value={scrapStones} onChange={(e) => setScrapStones(e.target.value)} /></Field>
            <div className="sm:col-span-2">
              <Field label="القطعة الجديدة البديلة">
                <select className={inputCls} value={newPieceId} onChange={(e) => setNewPieceId(e.target.value)}>
                  {state.goldPieces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.karat}K - {p.weightGrams.toFixed(3)} جم) — {money(computeGoldPieceLivePrice(p, state.goldBoard).totalPrice)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
          <div className="mt-3 rounded-2xl border border-line bg-slate-50/80 p-3 text-xs">
            <div className="flex justify-between"><span>الوزن الصافي للكسر:</span><strong className="text-ink">{tradeInCalc.netWeight.toFixed(3)} جم</strong></div>
            <div className="mt-1 flex justify-between"><span>قيمة الذهب الكسر (سعر شراء {money(scrapBuyRate)}/جم):</span><strong className="text-amber-700">{money(tradeInCalc.scrapValue)}</strong></div>
            <div className="mt-1 flex justify-between border-t border-line pt-1 text-sm font-extrabold">
              <span>{tradeInCalc.netPayableByCustomer >= 0 ? "الفرق المستحق من الزبون:" : "الفرق المدفوع للزبون:"}</span>
              <span className={tradeInCalc.netPayableByCustomer >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(Math.abs(tradeInCalc.netPayableByCustomer))}</span>
            </div>
          </div>
          <Btn variant="success" className="mt-3 w-full" onClick={handleExecuteTradeIn}>تنفيذ الاستبدال وإيداع الكسر بخزنة التذويب</Btn>
        </section>
      </div>

      <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md overflow-hidden rounded-3xl">
        <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-ink">بطاقات المصوغات (أسعار متجددة تلقائياً حسب العيار)</div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50/80 text-xs font-bold text-muted">
              <tr>
                <th className="px-4 py-3">القطعة</th>
                <th className="px-4 py-3">العيار</th>
                <th className="px-4 py-3">الوزن (جم)</th>
                <th className="px-4 py-3">قيمة المعدن</th>
                <th className="px-4 py-3">المصنعية</th>
                <th className="px-4 py-3">سعر البيع اللحظي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {state.goldPieces.map((p) => {
                const live = computeGoldPieceLivePrice(p, state.goldBoard);
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-bold text-ink">{p.name} <div className="text-[11px] font-normal text-muted">{p.tagNo} · {p.category}</div></td>
                    <td className="px-4 py-3"><Badge tone="amber">{p.karat}K</Badge></td>
                    <td className="px-4 py-3 font-mono font-bold">{p.weightGrams.toFixed(3)}</td>
                    <td className="px-4 py-3">{money(live.metalValue)}</td>
                    <td className="px-4 py-3 text-xs">{money(live.makingValue)} ({p.makingFeeMode === "per_gram" ? "للجرام" : "مقطوعة"})</td>
                    <td className="px-4 py-3 font-extrabold text-blue-700">{money(live.totalPrice)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function SalonTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [selectedStaff, setSelectedStaff] = useState("سامي الحلاق");
  const [cartLines, setCartLines] = useState<{ serviceId: string; name: string; staffName: string; price: number; pct: number }[]>([]);

  const [apptCust, setApptCust] = useState("");
  const [apptTime, setApptTime] = useState("18:00");
  const [apptService, setApptService] = useState("تجهيز عريس / عروسة");
  const [apptDeposit, setApptDeposit] = useState("5000");

  const [consName, setConsName] = useState("شفرات + صبغة + مناشف");
  const [consCost, setConsCost] = useState("6500");

  const staffDues = useMemo(() => aggregateSalonStaffDues(state.salonInvoices), [state.salonInvoices]);
  const cartTotal = round2(cartLines.reduce((s, c) => s + c.price, 0));

  const addServiceToCart = (id: string) => {
    const svc = state.salonServices.find((x) => x.id === id);
    if (!svc) return;
    setCartLines((prev) => [...prev, { serviceId: svc.id, name: svc.name, staffName: selectedStaff, price: svc.price, pct: svc.defaultCommissionPct }]);
  };

  const handleCheckoutSalon = () => {
    if (cartLines.length === 0) {
      toast("error", "أضف خدمة واحدة على الأقل إلى الفاتورة.");
      return;
    }
    const created = cartLines.map((line) => {
      const split = computeSalonCommissionSplit(line.price, line.pct);
      return {
        id: makeId("SI"),
        date: today,
        serviceName: line.name,
        staffName: line.staffName,
        price: line.price,
        commissionPct: line.pct,
        staffShare: split.staffShare,
        salonShare: split.salonShare,
        settled: false,
      };
    });
    const staffShareTotal = round2(created.reduce((s, x) => s + x.staffShare, 0));
    const entry = buildSalonInvoiceEntryInput({
      date: today,
      desc: `فاتورة صالون (${created.map((x) => x.serviceName).join("، ")})`,
      totalRevenue: cartTotal,
      staffShareTotal,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل فاتورة الصالون.");
      return;
    }
    persist({ ...state, salonInvoices: [...created, ...state.salonInvoices] });
    setCartLines([]);
    toast("success", `تم إصدار الفاتورة وتوزيع النسب على الكادر (${money(cartTotal)})${res.entry?.no ? ` — قيد ${res.entry.no}` : ""}.`);
  };

  const handleAddAppointment = () => {
    if (!apptCust.trim()) {
      toast("error", "أدخل اسم العميل للحجز.");
      return;
    }
    persist({
      ...state,
      salonAppointments: [
        {
          id: makeId("SA"),
          date: today,
          time: apptTime,
          customerName: apptCust.trim(),
          serviceLabel: apptService,
          staffName: selectedStaff,
          depositAmount: Number(apptDeposit) || 0,
          totalEstimate: Math.max(Number(apptDeposit) || 0, 15000),
          status: "booked",
        },
        ...state.salonAppointments,
      ],
    });
    setApptCust("");
    toast("success", "تم تثبيت الموعد وتسجيل العربون.");
  };

  const handleRecordConsumable = () => {
    const cost = Number(consCost) || 0;
    if (!consName.trim() || cost <= 0) {
      toast("error", "أدخل اسم المادة والتكلفة.");
      return;
    }
    const entry = buildSalonConsumableEntryInput({ date: today, itemName: consName.trim(), cost, cur, rate });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل مصروف المستهلكات.");
      return;
    }
    persist({
      ...state,
      salonConsumables: [{ id: makeId("SC"), date: today, itemName: consName.trim(), cost }, ...state.salonConsumables],
    });
    toast("success", `تم تسجيل استهلاك المواد التشغيلية (${money(cost)}).`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Scissors className="h-5 w-5 text-blue-600" />
              كاشير الصالون السريع (خدمات + باقات + منتجات)
            </h2>
            <select
              className="h-9 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink"
              value={selectedStaff}
              onChange={(e) => setSelectedStaff(e.target.value)}
              aria-label="الموظف المنفذ للخدمة"
            >
              <option value="سامي الحلاق">سامي الحلاق</option>
              <option value="كريم المختص">كريم المختص</option>
              <option value="ياسر الكوافير">ياسر الكوافير</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {state.salonServices.map((svc) => (
              <button
                key={svc.id}
                type="button"
                onClick={() => addServiceToCart(svc.id)}
                className="flex flex-col items-start rounded-2xl border border-line bg-surface p-3 text-right shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300"
              >
                <Badge tone={svc.kind === "package" ? "blue" : svc.kind === "product" ? "green" : "gray"}>
                  {svc.kind === "package" ? "باقة" : svc.kind === "product" ? "منتج" : "خدمة"}
                </Badge>
                <div className="mt-2 text-sm font-extrabold text-ink">{svc.name}</div>
                <div className="mt-1 text-xs font-bold text-blue-700">{money(svc.price)} · نسبة {svc.defaultCommissionPct}%</div>
              </button>
            ))}
          </div>
          {cartLines.length > 0 && (
            <div className="mt-4 space-y-2 rounded-2xl border border-blue-200 bg-blue-50/50 p-3">
              {cartLines.map((c, idx) => (
                <div key={`${c.serviceId}-${idx}`} className="flex items-center justify-between text-xs">
                  <span className="font-bold text-ink">{c.name} — <span className="text-muted">{c.staffName} ({c.pct}%)</span></span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-blue-700">{money(c.price)}</span>
                    <button type="button" onClick={() => setCartLines((p) => p.filter((_, i) => i !== idx))} aria-label={`إزالة ${c.name}`}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-blue-200 pt-2">
                <span className="text-sm font-extrabold text-ink">الإجمالي: {money(cartTotal)}</span>
                <Btn variant="primary" size="sm" onClick={handleCheckoutSalon}>إصدار الفاتورة وتوزيع النسب</Btn>
              </div>
            </div>
          )}
        </section>

        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
            <Users className="h-5 w-5 text-emerald-600" />
            مستحقات الكادر اليومية
          </h2>
          {staffDues.length === 0 ? (
            <div className="text-xs text-muted">لا توجد مستحقات معلقة.</div>
          ) : (
            <div className="space-y-2.5">
              {staffDues.map((d) => (
                <div key={d.staffName} className="rounded-2xl border border-line bg-slate-50/80 p-3">
                  <div className="flex items-center justify-between text-sm font-bold text-ink">
                    <span>{d.staffName}</span>
                    <span className="text-emerald-700">{money(d.staffTotal)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted">
                    <span>{d.services} خدمات منفذة</span>
                    <span>حصة الصالون: {money(d.salonTotal)}</span>
                  </div>
                  <Btn
                    variant="secondary"
                    size="sm"
                    className="mt-2 w-full"
                    onClick={() => {
                      persist({
                        ...state,
                        salonInvoices: state.salonInvoices.map((l) => (l.staffName === d.staffName ? { ...l, settled: true } : l)),
                      });
                      toast("success", `تم اعتماد تصفية ${d.staffName} (${money(d.staffTotal)}).`);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> تسوية اليوم
                  </Btn>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-3xl border border-line/90 bg-white/90 p-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-ink">
            <CalendarClock className="h-4 w-4 text-blue-600" /> حجوزات المناسبات والعربون
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="اسم العميل"><input className={inputCls} value={apptCust} onChange={(e) => setApptCust(e.target.value)} placeholder="زياد المنصوري" /></Field>
            <Field label="الوقت"><input type="time" className={inputCls} value={apptTime} onChange={(e) => setApptTime(e.target.value)} /></Field>
            <Field label="الخدمة / المناسبة"><input className={inputCls} value={apptService} onChange={(e) => setApptService(e.target.value)} /></Field>
            <Field label="العربون"><input type="number" className={inputCls} value={apptDeposit} onChange={(e) => setApptDeposit(e.target.value)} /></Field>
          </div>
          <Btn variant="primary" size="sm" className="mt-3" onClick={handleAddAppointment}>تثبيت الموعد</Btn>
          <div className="mt-3 space-y-2 text-xs">
            {state.salonAppointments.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2">
                <span><strong>{a.customerName}</strong> — {a.serviceLabel} ({a.time})</span>
                <Badge tone="blue">عربون {money(a.depositAmount)}</Badge>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-line/90 bg-white/90 p-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
          <h3 className="mb-3 text-sm font-extrabold text-ink">استهلاك المواد التشغيلية للصالون</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="المستهلكات (شفرات/صبغات/كريمات)"><input className={inputCls} value={consName} onChange={(e) => setConsName(e.target.value)} /></Field>
            <Field label="التكلفة"><input type="number" className={inputCls} value={consCost} onChange={(e) => setConsCost(e.target.value)} /></Field>
          </div>
          <Btn variant="secondary" size="sm" className="mt-3" onClick={handleRecordConsumable}>ترحيل مصروف مستهلكات (5208)</Btn>
          {state.salonConsumables.length > 0 && (
            <div className="mt-3 space-y-2 text-xs">
              {state.salonConsumables.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                  <span className="font-bold text-ink">{c.itemName}</span>
                  <Badge tone="gray">{money(c.cost)}</Badge>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
