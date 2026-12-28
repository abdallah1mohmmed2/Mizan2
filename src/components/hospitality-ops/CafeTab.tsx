"use client";

import { useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Coffee,
  Gift,
  Plus,
  Search,
  Settings2,
  Share2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Btn, Field, Modal, inputCls } from "@/components/ui/ui";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import {
  SETTLEMENT_METHOD_LABELS,
  buildCafeSaleEntryInput,
  buildLoyaltyRedemptionEntryInput,
  buildStarterCafeCatalog,
  computeCafeCustomPrice,
  computeStampLoyalty,
  isValidPhoneBasic,
  type BaristaOrderRecord,
  type CafeComboRecord,
  type HospitalityOpsState,
  type LoyaltyCardRecord,
  type SettlementMethod,
} from "@/lib/hospitality-ops";
import { SummaryTile, WasteLoggerPanel, currentHHMM, makeId } from "./shared";

const BARISTA_STATUS: Record<BaristaOrderRecord["status"], { label: string; cls: string }> = {
  queued: { label: "في الطابور", cls: "text-amber-700" },
  preparing: { label: "قيد التحضير", cls: "text-blue-700" },
  ready: { label: "جاهز للاستلام", cls: "text-emerald-700" },
  served: { label: "تم التسليم", cls: "text-slate-500" },
  cancelled: { label: "ملغى", cls: "text-rose-700" },
};

export function CafeTab({
  state,
  persist,
  today,
}: {
  state: HospitalityOpsState;
  persist: (next: HospitalityOpsState) => void;
  today: string;
}) {
  const { company, items, submitEntry, money, toast } = useApp();
  const printPrefs = useMemo(() => loadPrintSettings(), []);
  const [subView, setSubView] = useState<"builder" | "combos_queue" | "loyalty" | "waste">("builder");

  // Drink builder state (NO hardcoded drink name/price!)
  const [pickedItemCode, setPickedItemCode] = useState("");
  const [drinkName, setDrinkName] = useState("");
  const [drinkBasePrice, setDrinkBasePrice] = useState("");
  const [sizeId, setSizeId] = useState(state.cafeSizes[0]?.id ?? "small");
  const [milkId, setMilkId] = useState(state.cafeMilks[0]?.id ?? "whole");
  const [sugarLabel, setSugarLabel] = useState(state.cafeSugars[0] ?? "بدون سكر");
  const [pickedExtras, setPickedExtras] = useState<string[]>([]);
  const [drinkQty, setDrinkQty] = useState("1");
  const [discountPct, setDiscountPct] = useState("");
  const [payMethod, setPayMethod] = useState<SettlementMethod>("cash");

  // Catalog config modal (CRUD sizes, milks, extras)
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [newSizeLabel, setNewSizeLabel] = useState("");
  const [newSizeDelta, setNewSizeDelta] = useState("");
  const [newMilkLabel, setNewMilkLabel] = useState("");
  const [newMilkSurcharge, setNewMilkSurcharge] = useState("");
  const [newExtraLabel, setNewExtraLabel] = useState("");
  const [newExtraPrice, setNewExtraPrice] = useState("");

  // Combo CRUD state
  const [comboName, setComboName] = useState("");
  const [comboDesc, setComboDesc] = useState("");
  const [comboPrice, setComboPrice] = useState("");
  const [comboHappyPrice, setComboHappyPrice] = useState("");
  const [happyHourActive, setHappyHourActive] = useState(false);

  // Loyalty state
  const [lySearch, setLySearch] = useState("");
  const [lyName, setLyName] = useState("");
  const [lyPhone, setLyPhone] = useState("");
  const [lyGoal, setLyGoal] = useState("5");
  const [lyExpires, setLyExpires] = useState("");
  const [redeemTarget, setRedeemTarget] = useState<LoyaltyCardRecord | null>(null);
  const [redeemValue, setRedeemValue] = useState("");

  const activeItems = useMemo(() => items.filter((i) => i.active !== false), [items]);
  const selectedSize = state.cafeSizes.find((s) => s.id === sizeId) ?? state.cafeSizes[0];
  const selectedMilk = state.cafeMilks.find((m) => m.id === milkId) ?? state.cafeMilks[0];
  const selectedExtrasObjs = useMemo(
    () => state.cafeExtras.filter((e) => pickedExtras.includes(e.label)),
    [state.cafeExtras, pickedExtras],
  );

  const priceCalc = useMemo(
    () =>
      computeCafeCustomPrice({
        basePrice: Number(drinkBasePrice) || 0,
        sizeDelta: selectedSize?.delta ?? 0,
        milkSurcharge: selectedMilk?.surcharge ?? 0,
        extras: selectedExtrasObjs,
        quantity: Number(drinkQty) || 1,
        discountPct: Number(discountPct) || 0,
      }),
    [drinkBasePrice, selectedSize, selectedMilk, selectedExtrasObjs, drinkQty, discountPct],
  );

  const activeQueueCount = state.baristaQueue.filter((b) => b.status !== "served" && b.status !== "cancelled").length;
  const filteredLoyalty = useMemo(() => {
    const q = lySearch.trim().toLowerCase();
    if (!q) return state.loyaltyCards;
    return state.loyaltyCards.filter((c) => c.customerName.toLowerCase().includes(q) || c.phone.includes(q));
  }, [state.loyaltyCards, lySearch]);

  const queueDrinkAndPostSale = () => {
    if (!drinkName.trim()) {
      toast("warn", "اختر مشروباً من القائمة أو أدخل اسمه.");
      return;
    }
    if (priceCalc.lineTotal <= 0) {
      toast("warn", "أدخل سعراً أكبر من صفر لتسجيل الطلب.");
      return;
    }
    const orderNo = `C${String(state.baristaQueue.length + 1).padStart(3, "0")}`;
    const desc = `${drinkName.trim()} (${selectedSize?.label || ""} · ${selectedMilk?.label || ""} · ${sugarLabel})`;
    const entryInp = buildCafeSaleEntryInput({
      date: today,
      orderNo,
      description: desc,
      totalAmount: priceCalc.lineTotal,
      paymentMethod: payMethod,
      baseCurrency: company.baseCurrency,
    });
    let entryNo: string | undefined;
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل مبيعات الكافيه", res.errors.join(" — "));
        return;
      }
      entryNo = res.entry?.no;
    }
    const rec: BaristaOrderRecord = {
      id: makeId("BAR"),
      orderNo,
      drinkName: drinkName.trim(),
      sizeLabel: selectedSize?.label || "عادي",
      milkLabel: selectedMilk?.label,
      sugarLabel,
      extrasLabels: selectedExtrasObjs.map((e) => e.label),
      quantity: Math.max(1, Number(drinkQty) || 1),
      unitTotal: priceCalc.unitTotal,
      lineTotal: priceCalc.lineTotal,
      paymentMethod: payMethod,
      status: "queued",
      createdAtTime: currentHHMM(),
      createdAtIso: new Date().toISOString(),
      entryNo,
    };
    persist({ ...state, baristaQueue: [rec, ...state.baristaQueue] });
    setPickedExtras([]);
    setDiscountPct("");
    toast("success", `أُضيف الطلب #${orderNo} لطابور الباريستا${entryNo ? ` (قيد #${entryNo})` : ""}`);
  };

  const sellCombo = (c: CafeComboRecord) => {
    const price = happyHourActive && c.happyHourPrice && c.happyHourPrice > 0 ? c.happyHourPrice : c.price;
    const orderNo = `C${String(state.baristaQueue.length + 1).padStart(3, "0")}`;
    const entryInp = buildCafeSaleEntryInput({
      date: today,
      orderNo,
      description: `كومبو: ${c.name}`,
      totalAmount: price,
      paymentMethod: payMethod,
      baseCurrency: company.baseCurrency,
    });
    let entryNo: string | undefined;
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل الكومبو", res.errors.join(" — "));
        return;
      }
      entryNo = res.entry?.no;
    }
    const rec: BaristaOrderRecord = {
      id: makeId("BAR"),
      orderNo,
      drinkName: `كومبو: ${c.name}`,
      sizeLabel: happyHourActive ? "Happy Hour" : "عرض",
      extrasLabels: c.description ? [c.description] : [],
      quantity: 1,
      unitTotal: price,
      lineTotal: price,
      paymentMethod: payMethod,
      status: "queued",
      createdAtTime: currentHHMM(),
      createdAtIso: new Date().toISOString(),
      entryNo,
    };
    persist({ ...state, baristaQueue: [rec, ...state.baristaQueue] });
    toast("success", `تم بيع كومبو «${c.name}» (#${orderNo})`);
  };

  const advanceBarista = (id: string) => {
    const map: Record<BaristaOrderRecord["status"], BaristaOrderRecord["status"]> = {
      queued: "preparing",
      preparing: "ready",
      ready: "served",
      served: "served",
      cancelled: "cancelled",
    };
    persist({ ...state, baristaQueue: state.baristaQueue.map((b) => (b.id === id ? { ...b, status: map[b.status] } : b)) });
  };

  const addLoyaltyCard = () => {
    if (!lyName.trim() || !isValidPhoneBasic(lyPhone)) {
      toast("warn", "أدخل اسم العميل ورقم جوال صحيح (7 أرقام على الأقل).");
      return;
    }
    if (state.loyaltyCards.some((c) => c.phone.replace(/[^\d]/g, "") === lyPhone.replace(/[^\d]/g, ""))) {
      toast("warn", "هذا الرقم مسجل مسبقاً في بطاقات الولاء.");
      return;
    }
    persist({
      ...state,
      loyaltyCards: [
        {
          id: makeId("LY"),
          customerName: lyName.trim(),
          phone: lyPhone.trim(),
          stamps: 1,
          goal: Math.max(1, Math.floor(Number(lyGoal) || 5)),
          redeemedCount: 0,
          expiresAt: lyExpires || undefined,
          lastStampAt: today,
        },
        ...state.loyaltyCards,
      ],
    });
    setLyName("");
    setLyPhone("");
    setLyExpires("");
    toast("success", "تم إصدار بطاقة الولاء");
  };

  const confirmRedeemLoyalty = () => {
    if (!redeemTarget) return;
    const val = Number(redeemValue) || 0;
    let entryNo: string | undefined;
    if (val > 0) {
      const entryInp = buildLoyaltyRedemptionEntryInput({
        date: today,
        customerName: redeemTarget.customerName,
        freeCupValue: val,
        baseCurrency: company.baseCurrency,
      });
      if (entryInp) {
        const res = submitEntry(entryInp, "post");
        if (!res.ok) {
          toast("error", "تعذر ترحيل قيد خصم الولاء", res.errors.join(" — "));
          return;
        }
        entryNo = res.entry?.no;
      }
    }
    persist({
      ...state,
      loyaltyCards: state.loyaltyCards.map((c) =>
        c.id === redeemTarget.id
          ? { ...c, stamps: 0, redeemedCount: c.redeemedCount + 1, lastStampAt: today }
          : c,
      ),
    });
    setRedeemTarget(null);
    setRedeemValue("");
    toast("success", entryNo ? `تم استبدال الكوب المجاني (قيد #${entryNo})` : "تم استبدال الكوب المجاني");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface-2/60 p-1">
          {([
            { id: "builder", label: "تحضير وبيع مشروب" },
            { id: "combos_queue", label: `الكومبو وطابور الباريستا (${activeQueueCount})` },
            { id: "loyalty", label: `بطاقات الولاء (${state.loyaltyCards.length})` },
            { id: "waste", label: "تالف الحليب والفواكه" },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                subView === tab.id ? "bg-surface text-navy-900 shadow-xs" : "text-sub hover:text-navy-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Btn size="sm" onClick={() => setCatalogOpen(true)} className="whitespace-nowrap">
          <Settings2 size={14} /> تخصيص الأحجام والإضافات
        </Btn>
      </div>

      {/* VIEW 1: DRINK BUILDER + DIRECT SALE & BARISTA QUEUE */}
      {subView === "builder" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Coffee size={16} className="text-amber-700" /> تخصيص المشروب والترحيل للطابور
              </h2>
              {state.cafeExtras.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const cat = buildStarterCafeCatalog(company.baseCurrency);
                    persist({ ...state, cafeSizes: cat.sizes, cafeMilks: cat.milks, cafeSugars: cat.sugars, cafeExtras: cat.extras });
                    toast("success", "تم تحميل قائمة مقاسات وإضافات متناسبة مع عملتك");
                  }}
                  className="text-xs font-bold text-accent underline"
                >
                  تحميل قالب إضافات سريع
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {activeItems.length > 0 && (
                <Field label="من القائمة (اختياري)">
                  <select
                    value={pickedItemCode}
                    onChange={(e) => {
                      setPickedItemCode(e.target.value);
                      const it = activeItems.find((x) => x.code === e.target.value);
                      if (it) {
                        setDrinkName(it.name);
                        setDrinkBasePrice(String(it.price || 0));
                      }
                    }}
                    className={`${inputCls} h-9 text-xs`}
                  >
                    <option value="">اختر مشروب...</option>
                    {activeItems.map((it) => <option key={it.code} value={it.code}>{it.name} — {money(it.price || 0)}</option>)}
                  </select>
                </Field>
              )}
              <Field label="اسم المشروب">
                <input value={drinkName} onChange={(e) => setDrinkName(e.target.value)} placeholder="مثال: لاتيه مثلج" className={`${inputCls} h-9 text-xs`} />
              </Field>
              <Field label="السعر الأساسي">
                <input type="number" min="0" value={drinkBasePrice} onChange={(e) => setDrinkBasePrice(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <Field label="الحجم">
                <select value={sizeId} onChange={(e) => setSizeId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                  {state.cafeSizes.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}{s.delta > 0 ? ` (+${money(s.delta)})` : ""}</option>
                  ))}
                </select>
              </Field>
              <Field label="نوع الحليب">
                <select value={milkId} onChange={(e) => setMilkId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                  {state.cafeMilks.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}{m.surcharge > 0 ? ` (+${money(m.surcharge)})` : ""}</option>
                  ))}
                </select>
              </Field>
              <Field label="السكر">
                <select value={sugarLabel} onChange={(e) => setSugarLabel(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                  {state.cafeSugars.map((sg) => <option key={sg} value={sg}>{sg}</option>)}
                </select>
              </Field>
              <Field label="العدد">
                <input type="number" min="1" value={drinkQty} onChange={(e) => setDrinkQty(e.target.value)} className={`${inputCls} num h-9 text-xs`} />
              </Field>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-sub">الإضافات (تعديلها من زر تخصيص الأحجام والإضافات)</div>
              {state.cafeExtras.length === 0 ? (
                <p className="text-xs text-muted">لا توجد إضافات مخصصة بعد. يمكنك إضافتها من «تخصيص الأحجام والإضافات».</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {state.cafeExtras.map((ex) => {
                    const active = pickedExtras.includes(ex.label);
                    return (
                      <button
                        key={ex.id || ex.label}
                        type="button"
                        onClick={() => setPickedExtras((p) => (p.includes(ex.label) ? p.filter((x) => x !== ex.label) : [...p, ex.label]))}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-bold transition ${
                          active ? "border-amber-600 bg-amber-600 text-white" : "border-line bg-surface-2/50 text-sub"
                        }`}
                      >
                        {ex.label} (+{money(ex.price)})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-line pt-3">
              <Field label="طريقة الدفع">
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as SettlementMethod)} className={`${inputCls} h-9 text-xs`}>
                  <option value="cash">{SETTLEMENT_METHOD_LABELS.cash}</option>
                  <option value="bank">{SETTLEMENT_METHOD_LABELS.bank}</option>
                </select>
              </Field>
              <Field label="خصم % (ساعات سعيدة)">
                <input type="number" min="0" max="100" value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} />
              </Field>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <SummaryTile label="سعر الكوب" value={money(priceCalc.unitTotal)} tone="blue" />
              <SummaryTile label="الخصم" value={money(priceCalc.discountAmount)} tone="amber" />
              <SummaryTile label="الإجمالي" value={money(priceCalc.lineTotal)} tone="ok" />
            </div>

            <Btn variant="primary" onClick={queueDrinkAndPostSale} className="w-full justify-center">
              <Plus size={15} /> تسجيل بيع وإرسال لطابور الباريستا
            </Btn>
          </div>

          {/* Live compact queue preview */}
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <h3 className="text-sm font-extrabold text-navy-900">طلبات الباريستا النشطة ({activeQueueCount})</h3>
            {state.baristaQueue.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">لا توجد طلبات في الطابور حالياً.</p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {state.baristaQueue.slice(0, 8).map((b) => {
                  const st = BARISTA_STATUS[b.status];
                  return (
                    <div key={b.id} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-navy-900">
                          <span className="num text-accent">#{b.orderNo}</span> · {b.quantity}× {b.drinkName}
                        </span>
                        <span className={`font-bold ${st.cls}`}>{st.label}</span>
                      </div>
                      <div className="text-[11px] text-muted">
                        {b.sizeLabel}{b.milkLabel ? ` · ${b.milkLabel}` : ""}{b.sugarLabel ? ` · ${b.sugarLabel}` : ""}
                        {b.extrasLabels.length > 0 ? ` · ${b.extrasLabels.join(" + ")}` : ""}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="num text-[11px] text-muted">{b.createdAtTime} · {money(b.lineTotal)}</span>
                        {b.status !== "served" && b.status !== "cancelled" && (
                          <button type="button" onClick={() => advanceBarista(b.id)} className="text-[11px] font-bold text-accent underline">
                            {b.status === "queued" ? "بدء التحضير" : b.status === "preparing" ? "جاهز" : "تسليم"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: COMBOS, HAPPY HOUR & FULL BARISTA QUEUE */}
      {subView === "combos_queue" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Sparkles size={16} className="text-indigo-600" /> عروض الكومبو و Happy Hour
              </h3>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-800 cursor-pointer">
                <input type="checkbox" checked={happyHourActive} onChange={(e) => setHappyHourActive(e.target.checked)} />
                تفعيل Happy Hour
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="اسم الكومبو" className="col-span-2">
                <input value={comboName} onChange={(e) => setComboName(e.target.value)} placeholder="مثال: قهوة + كرواسون" className={`${inputCls} h-9 text-xs`} />
              </Field>
              <Field label="الوصف" className="col-span-2">
                <input value={comboDesc} onChange={(e) => setComboDesc(e.target.value)} placeholder="أمريكانو وسط + كرواسون زبدة" className={`${inputCls} h-9 text-xs`} />
              </Field>
              <Field label="السعر العادي"><input type="number" min="0" value={comboPrice} onChange={(e) => setComboPrice(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="سعر Happy Hour"><input type="number" min="0" value={comboHappyPrice} onChange={(e) => setComboHappyPrice(e.target.value)} placeholder="اختياري" className={`${inputCls} num h-9 text-xs`} /></Field>
            </div>
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                if (!comboName.trim() || (Number(comboPrice) || 0) <= 0) {
                  toast("warn", "أدخل اسم الكومبو وسعره.");
                  return;
                }
                const next: CafeComboRecord = {
                  id: makeId("CMB"),
                  name: comboName.trim(),
                  description: comboDesc.trim(),
                  price: Number(comboPrice) || 0,
                  happyHourPrice: Number(comboHappyPrice) || undefined,
                };
                persist({ ...state, cafeCombos: [next, ...state.cafeCombos] });
                setComboName("");
                setComboDesc("");
                setComboPrice("");
                setComboHappyPrice("");
              }}
            >
              + إضافة كومبو
            </Btn>
            <div className="divide-y divide-line border-t border-line pt-2 text-xs">
              {state.cafeCombos.length === 0 ? (
                <p className="py-4 text-center text-muted">لا توجد باقات كومبو مضافة بعد.</p>
              ) : state.cafeCombos.map((c) => {
                const eff = happyHourActive && c.happyHourPrice ? c.happyHourPrice : c.price;
                return (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <div className="font-bold text-navy-900">{c.name}</div>
                      <div className="text-[11px] text-muted">{c.description} · <span className="num font-bold text-emerald-700">{money(eff)}</span></div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Btn size="sm" variant="primary" onClick={() => sellCombo(c)}>بيع سريع</Btn>
                      <button type="button" aria-label={`حذف ${c.name}`} onClick={() => persist({ ...state, cafeCombos: state.cafeCombos.filter((x) => x.id !== c.id) })} className="text-bad"><Trash2 size={13} /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">كل طلبات الباريستا ({state.baristaQueue.length})</h3>
            {state.baristaQueue.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">لم تُسجّل طلبات بعد.</p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {state.baristaQueue.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-bold text-navy-900"><span className="num text-accent">#{b.orderNo}</span> · {b.quantity}× {b.drinkName} ({b.sizeLabel})</div>
                      <div className="text-[11px] text-muted">{b.createdAtTime} · {money(b.lineTotal)}{b.entryNo ? ` · قيد #${b.entryNo}` : ""}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`font-bold ${BARISTA_STATUS[b.status].cls}`}>{BARISTA_STATUS[b.status].label}</span>
                      {b.status !== "served" && b.status !== "cancelled" && (
                        <Btn size="sm" onClick={() => advanceBarista(b.id)}>تحديث</Btn>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 3: LOYALTY CARDS (search, validation, expiry, WhatsApp, accounting redemption) */}
      {subView === "loyalty" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Award size={16} className="text-emerald-600" /> إصدار بطاقة ولاء جديدة
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="اسم العميل"><input value={lyName} onChange={(e) => setLyName(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="رقم الجوال"><input value={lyPhone} onChange={(e) => setLyPhone(e.target.value)} placeholder="77xxxxxxx" className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="الأكواب للهدية"><input type="number" min="1" value={lyGoal} onChange={(e) => setLyGoal(e.target.value)} className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="تاريخ الصلاحية (اختياري)"><input type="date" value={lyExpires} onChange={(e) => setLyExpires(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
            </div>
            <Btn variant="primary" onClick={addLoyaltyCard} className="w-full justify-center">
              <Plus size={15} /> إصدار البطاقة
            </Btn>
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={lySearch} onChange={(e) => setLySearch(e.target.value)} placeholder="ابحث بالاسم أو رقم الجوال..." className={`${inputCls} h-9 pr-9 text-xs`} />
            </div>
            {filteredLoyalty.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">لا توجد بطاقات ولاء مطابقة.</p>
            ) : (
              <div className="space-y-2.5">
                {filteredLoyalty.map((c) => {
                  const info = computeStampLoyalty(c.stamps, c.goal);
                  const expired = c.expiresAt && c.expiresAt < today;
                  const waUrl = buildWhatsAppUrl(
                    c.phone,
                    `مرحباً ${c.customerName}، رصيدك الحالي في بطاقة الولاء لدى ${company.name}: ${info.currentStamps} من ${info.goal}.${info.freeReady ? " كوبك المجاني جاهز للاستبدال!" : ` متبقي ${info.remainingToFree} أكواب.`}`,
                    printPrefs.whatsappCountryCode,
                  );
                  return (
                    <div key={c.id} className="rounded-xl border border-line bg-surface-2/30 p-3 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-navy-900">{c.customerName} · <span className="num text-muted">{c.phone}</span></div>
                          <div className="text-[11px] text-muted">
                            مكافآت مستبدلة: <span className="num">{c.redeemedCount}</span>
                            {c.expiresAt && <> · صالح حتى <span className={`num ${expired ? "text-rose-700 font-bold" : ""}`}>{c.expiresAt}</span></>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <a href={waUrl} target="_blank" rel="noopener noreferrer" aria-label={`مشاركة واتساب لـ ${c.customerName}`} className="text-emerald-700 hover:opacity-80">
                            <Share2 size={14} />
                          </a>
                          <button type="button" aria-label={`حذف بطاقة ${c.customerName}`} onClick={() => persist({ ...state, loyaltyCards: state.loyaltyCards.filter((x) => x.id !== c.id) })} className="text-muted hover:text-bad">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                        <span className="num font-bold text-navy-900">
                          الأختام: {info.currentStamps} / {info.goal}
                          {info.freeReady && <span className="mr-2 text-emerald-700">· كوب مجاني جاهز</span>}
                        </span>
                        {info.freeReady ? (
                          <Btn size="sm" variant="primary" onClick={() => { setRedeemTarget(c); setRedeemValue(""); }} className="whitespace-nowrap">
                            <Gift size={13} /> استبدال (قيد خصم)
                          </Btn>
                        ) : (
                          <Btn
                            size="sm"
                            disabled={Boolean(expired)}
                            onClick={() =>
                              persist({
                                ...state,
                                loyaltyCards: state.loyaltyCards.map((x) => (x.id === c.id ? { ...x, stamps: x.stamps + 1, lastStampAt: today } : x)),
                              })
                            }
                            className="whitespace-nowrap"
                          >
                            <CheckCircle2 size={13} /> +1 ختم
                          </Btn>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 4: BUILT-IN MILK & FRUIT WASTE LOGGER (replaces wrong /retail-ops link!) */}
      {subView === "waste" && (
        <WasteLoggerPanel
          scope="cafe"
          title="تسجيل تالف الحليب والفواكه اليومي"
          today={today}
          baseCurrency={company.baseCurrency}
          state={state}
          persist={persist}
          submitEntry={submitEntry}
          money={money}
          toast={toast}
        />
      )}

      {/* Loyalty Redemption Accounting Modal */}
      {redeemTarget && (
        <Modal
          title="استبدال كوب مجاني (ولاء)"
          subtitle={redeemTarget.customerName}
          onClose={() => setRedeemTarget(null)}
          size="sm"
          footer={
            <>
              <Btn onClick={() => setRedeemTarget(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={confirmRedeemLoyalty}>تأكيد الاستبدال</Btn>
            </>
          }
        >
          <div className="space-y-2.5 text-xs">
            <p className="text-muted">أدخل قيمة المشروب المجاني لترحيل قيد تسويقي متوازن (5205 دعاية وتسويق مدين / 4101 مبيعات دائن)، أو اتركه صفراً للتصفير فقط.</p>
            <Field label="قيمة الكوب المجاني">
              <input type="number" min="0" value={redeemValue} onChange={(e) => setRedeemValue(e.target.value)} placeholder="0" className={`${inputCls} num`} />
            </Field>
          </div>
        </Modal>
      )}

      {/* Dynamic Sizes / Milk / Extras CRUD Modal */}
      {catalogOpen && (
        <Modal title="تخصيص الأحجام والحليب والإضافات" onClose={() => setCatalogOpen(false)} size="md" footer={<Btn variant="primary" onClick={() => setCatalogOpen(false)}>تم</Btn>}>
          <div className="space-y-4 text-xs">
            {/* Sizes */}
            <div className="space-y-2">
              <div className="font-extrabold text-navy-900">الأحجام وفرق السعر</div>
              <div className="flex gap-2">
                <input value={newSizeLabel} onChange={(e) => setNewSizeLabel(e.target.value)} placeholder="اسم الحجم" className={`${inputCls} h-8 flex-1 text-xs`} />
                <input type="number" min="0" value={newSizeDelta} onChange={(e) => setNewSizeDelta(e.target.value)} placeholder="فرق السعر" className={`${inputCls} num h-8 w-28 text-xs`} />
                <Btn size="sm" onClick={() => {
                  if (!newSizeLabel.trim()) return;
                  persist({ ...state, cafeSizes: [...state.cafeSizes, { id: makeId("SZ"), label: newSizeLabel.trim(), delta: Number(newSizeDelta) || 0 }] });
                  setNewSizeLabel(""); setNewSizeDelta("");
                }}>+</Btn>
              </div>
              <div className="divide-y divide-line">
                {state.cafeSizes.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-1.5">
                    <span>{s.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="num">+{money(s.delta)}</span>
                      {state.cafeSizes.length > 1 && <button type="button" onClick={() => persist({ ...state, cafeSizes: state.cafeSizes.filter((x) => x.id !== s.id) })} className="text-bad"><Trash2 size={12} /></button>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Milks */}
            <div className="space-y-2 border-t border-line pt-3">
              <div className="font-extrabold text-navy-900">أنواع الحليب</div>
              <div className="flex gap-2">
                <input value={newMilkLabel} onChange={(e) => setNewMilkLabel(e.target.value)} placeholder="مثال: حليب شوفان" className={`${inputCls} h-8 flex-1 text-xs`} />
                <input type="number" min="0" value={newMilkSurcharge} onChange={(e) => setNewMilkSurcharge(e.target.value)} placeholder="زيادة السعر" className={`${inputCls} num h-8 w-28 text-xs`} />
                <Btn size="sm" onClick={() => {
                  if (!newMilkLabel.trim()) return;
                  persist({ ...state, cafeMilks: [...state.cafeMilks, { id: makeId("MK"), label: newMilkLabel.trim(), surcharge: Number(newMilkSurcharge) || 0 }] });
                  setNewMilkLabel(""); setNewMilkSurcharge("");
                }}>+</Btn>
              </div>
              <div className="divide-y divide-line">
                {state.cafeMilks.map((m) => (
                  <div key={m.id} className="flex items-center justify-between py-1.5">
                    <span>{m.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="num">+{money(m.surcharge)}</span>
                      {state.cafeMilks.length > 1 && <button type="button" onClick={() => persist({ ...state, cafeMilks: state.cafeMilks.filter((x) => x.id !== m.id) })} className="text-bad"><Trash2 size={12} /></button>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Extras */}
            <div className="space-y-2 border-t border-line pt-3">
              <div className="font-extrabold text-navy-900">الإضافات (Syrups / Shots)</div>
              <div className="flex gap-2">
                <input value={newExtraLabel} onChange={(e) => setNewExtraLabel(e.target.value)} placeholder="مثال: شوت إسبريسو" className={`${inputCls} h-8 flex-1 text-xs`} />
                <input type="number" min="0" value={newExtraPrice} onChange={(e) => setNewExtraPrice(e.target.value)} placeholder="السعر" className={`${inputCls} num h-8 w-28 text-xs`} />
                <Btn size="sm" onClick={() => {
                  if (!newExtraLabel.trim()) return;
                  persist({ ...state, cafeExtras: [...state.cafeExtras, { id: makeId("EX"), label: newExtraLabel.trim(), price: Number(newExtraPrice) || 0 }] });
                  setNewExtraLabel(""); setNewExtraPrice("");
                }}>+</Btn>
              </div>
              <div className="divide-y divide-line">
                {state.cafeExtras.map((ex) => (
                  <div key={ex.id || ex.label} className="flex items-center justify-between py-1.5">
                    <span>{ex.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="num">+{money(ex.price)}</span>
                      <button type="button" onClick={() => persist({ ...state, cafeExtras: state.cafeExtras.filter((x) => x.label !== ex.label) })} className="text-bad"><Trash2 size={12} /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
