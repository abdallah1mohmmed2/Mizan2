"use client";

import { useMemo, useState } from "react";
import { Coins, Flame, Gem, Plus, Printer, Scale, ShoppingBag, Trash2, Wrench } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  GOLD_KARATS,
  buildGoldSaleEntryInput,
  buildGoldScrapMeltEntryInput,
  buildGoldTradeInEntryInput,
  computeEquivalentGoldWeight,
  computeGoldPieceLivePrice,
  computeGoldScrapTradeIn,
  deriveKaratPricesFrom21k,
  getKaratUnitPrice,
  type FashionPaymentMethod,
  type GoldKarat,
  type GoldPieceRecord,
  type GoldRepairOrderRecord,
  type GoldScrapVaultRecord,
} from "@/lib/fashion-ops";
import type { FashionTabProps } from "./FashionOpsManager";
import { PaymentControls, makeFashionId } from "./FashionShared";

export function GoldTab({ state, persist, today, cur, rate, customers, companyName, money, submitEntry, toast }: FashionTabProps) {
  const [price21Draft, setPrice21Draft] = useState<string | null>(null);
  const [scrapPctDraft, setScrapPctDraft] = useState<string | null>(null);
  const [taxRate, setTaxRate] = useState("0");
  const [bullionExempt, setBullionExempt] = useState(true);

  const price21Input = price21Draft ?? (state.goldBoard.price21 ? String(state.goldBoard.price21) : "");
  const scrapPctInput = scrapPctDraft ?? String(state.goldBoard.scrapBuyPct ?? 96);

  // Add piece form
  const [tagNo, setTagNo] = useState("");
  const [pieceName, setPieceName] = useState("");
  const [category, setCategory] = useState<GoldPieceRecord["category"]>("خاتم");
  const [karat, setKarat] = useState<GoldKarat>(21);
  const [grossG, setGrossG] = useState("");
  const [stoneG, setStoneG] = useState("0");
  const [feeMode, setFeeMode] = useState<GoldPieceRecord["makingFeeMode"]>("per_gram");
  const [feeVal, setFeeVal] = useState("");
  const [wastagePct, setWastagePct] = useState("0");
  const [pieceCost, setPieceCost] = useState("");

  // Trade-in
  const [scrapCust, setScrapCust] = useState("");
  const [scrapKarat, setScrapKarat] = useState<GoldKarat>(21);
  const [scrapGross, setScrapGross] = useState("");
  const [scrapStones, setScrapStones] = useState("0");
  const [newPieceId, setNewPieceId] = useState("");
  const [tradeMethod, setTradeMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [tradePartyId, setTradePartyId] = useState("");

  // Direct sale modal
  const [sellingPiece, setSellingPiece] = useState<GoldPieceRecord | null>(null);
  const [sellMethod, setSellMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [sellPartyId, setSellPartyId] = useState("");
  const [printPiece, setPrintPiece] = useState<GoldPieceRecord | null>(null);

  // Karigar fine-metal ledger
  const [karigarName, setKarigarName] = useState("");
  const [karigarDir, setKarigarDir] = useState<"we_owe" | "they_owe">("we_owe");
  const [karigarKarat, setKarigarKarat] = useState<GoldKarat>(21);
  const [karigarWeight, setKarigarWeight] = useState("");
  const [karigarNote, setKarigarNote] = useState("");

  // Repairs
  const [repCust, setRepCust] = useState("");
  const [repPhone, setRepPhone] = useState("");
  const [repDesc, setRepDesc] = useState("");
  const [repWeight, setRepWeight] = useState("");
  const [repFee, setRepFee] = useState("");

  const inStockPieces = useMemo(() => state.goldPieces.filter((p) => p.inStock), [state.goldPieces]);
  const unmeltedScrap = useMemo(() => state.goldScrapVault.filter((s) => !s.melted), [state.goldScrapVault]);

  const eqReport = useMemo(
    () =>
      computeEquivalentGoldWeight([
        ...inStockPieces.map((p) => ({ weightGrams: p.weightGrams, karat: p.karat })),
        ...unmeltedScrap.map((s) => ({ weightGrams: s.netWeight, karat: s.karat })),
      ]),
    [inStockPieces, unmeltedScrap],
  );

  const selectedNewPiece = inStockPieces.find((p) => p.id === newPieceId) ?? inStockPieces[0];
  const priceOpts = { taxRate: Number(taxRate) || 0, bullionVatExempt: bullionExempt };
  const selectedNewLive = selectedNewPiece
    ? computeGoldPieceLivePrice(selectedNewPiece, state.goldBoard, priceOpts)
    : null;
  const selectedNewPrice = selectedNewLive?.totalPrice ?? 0;
  const scrapBuyPct = Math.max(50, Math.min(100, Number(scrapPctInput) || state.goldBoard.scrapBuyPct || 96));
  const scrapBuyRate = round2((getKaratUnitPrice(state.goldBoard, scrapKarat) * scrapBuyPct) / 100);

  const tradeInCalc = computeGoldScrapTradeIn({
    grossWeight: Number(scrapGross) || 0,
    stoneDeduction: Number(scrapStones) || 0,
    karat: scrapKarat,
    buyPricePerGram: scrapBuyRate,
    newPiecePrice: selectedNewPrice,
  });

  const handleUpdateGoldBoard = () => {
    const p21 = Number(price21Input) || 0;
    if (p21 <= 0) {
      toast("error", "أدخل سعر جرام عيار 21 صحيحاً.");
      return;
    }
    const derived = deriveKaratPricesFrom21k(p21);
    persist({ ...state, goldBoard: { updatedAt: today, ...derived, scrapBuyPct } });
    setPrice21Draft(null);
    setScrapPctDraft(null);
    toast("success", `تم تحديث تسعيرة العيارات 24/22/21/18/14 لحظياً (عيار 21: ${money(derived.price21)}/جم).`);
  };

  const handleAddPiece = () => {
    const gross = Number(grossG) || 0;
    const stone = Number(stoneG) || 0;
    const net = Math.round(Math.max(0, gross - stone) * 1000) / 1000;
    if (!pieceName.trim() || net <= 0) {
      toast("error", "أدخل وصف القطعة والوزن الصافي الصحيح.");
      return;
    }
    persist({
      ...state,
      goldPieces: [
        {
          id: makeFashionId("GP"),
          tagNo: tagNo.trim() || `GLD-${100 + state.goldPieces.length + 1}`,
          name: pieceName.trim(),
          category,
          karat,
          grossWeightGrams: gross,
          stoneWeightGrams: stone,
          weightGrams: net,
          makingFeeMode: feeMode,
          makingFeeValue: round2(Math.max(0, Number(feeVal) || 0)),
          wastagePct: round2(Math.max(0, Number(wastagePct) || 0)),
          costPrice: pieceCost.trim() ? round2(Math.max(0, Number(pieceCost) || 0)) : undefined,
          inStock: true,
        },
        ...state.goldPieces,
      ],
    });
    setTagNo("");
    setPieceName("");
    setGrossG("");
    setStoneG("0");
    setFeeVal("");
    setWastagePct("0");
    setPieceCost("");
    toast("success", "تمت إضافة قطعة الذهب لخزينة العرض.");
  };

  const handleDirectSale = () => {
    if (!sellingPiece) return;
    if (state.goldBoard.price21 <= 0) {
      toast("error", "حدّث سعر جرام الذهب اليوم أولاً.");
      return;
    }
    if (sellMethod === "credit" && !sellPartyId) {
      toast("error", "اختر العميل لبيع الآجل.");
      return;
    }
    const live = computeGoldPieceLivePrice(sellingPiece, state.goldBoard, priceOpts);
    const entry = buildGoldSaleEntryInput({
      date: today,
      desc: `بيع ${sellingPiece.name} (${sellingPiece.karat}K - ${live.netWeight} جم)`,
      totalPrice: live.totalPrice,
      vatAmount: live.vatAmount,
      costAmount: sellingPiece.costPrice ?? 0,
      paymentMethod: sellMethod,
      partyId: sellMethod === "credit" ? sellPartyId : undefined,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل فاتورة البيع.");
      return;
    }
    persist({
      ...state,
      goldPieces: state.goldPieces.map((p) =>
        p.id === sellingPiece.id ? { ...p, inStock: false, soldDate: today, soldEntryNo: res.entry?.no } : p,
      ),
    });
    setSellingPiece(null);
    toast("success", `تم بيع ${sellingPiece.name} وترحيل الفاتورة${res.entry?.no ? ` (${res.entry.no})` : ""}.`);
  };

  const handleExecuteTradeIn = () => {
    if (!selectedNewPiece || !selectedNewLive || state.goldBoard.price21 <= 0) {
      toast("error", "حدّث تسعيرة اليوم وأضف قطعة متوفرة في المخزون أولاً.");
      return;
    }
    if (tradeInCalc.netWeight <= 0) {
      toast("error", "أدخل وزناً صافياً صحيحاً للذهب الكسر.");
      return;
    }
    if (tradeMethod === "credit" && tradeInCalc.netPayableByCustomer > 0 && !tradePartyId) {
      toast("error", "اختر العميل لترحيل الفرق آجلاً.");
      return;
    }
    const entry = buildGoldTradeInEntryInput({
      date: today,
      desc: `استبدال ذهب كسر (${tradeInCalc.netWeight} جم عيار ${scrapKarat}) بـ ${selectedNewPiece.name}`,
      newPiecePrice: selectedNewLive.totalPrice,
      scrapValue: tradeInCalc.scrapValue,
      vatAmount: selectedNewLive.vatAmount,
      costAmount: selectedNewPiece.costPrice ?? 0,
      paymentMethod: tradeMethod,
      partyId: tradeMethod === "credit" ? tradePartyId : undefined,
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
      goldPieces: state.goldPieces.map((p) =>
        p.id === selectedNewPiece.id ? { ...p, inStock: false, soldDate: today, soldEntryNo: res.entry?.no } : p,
      ),
      goldScrapVault: [
        {
          id: makeFashionId("GS"),
          date: today,
          customerName: scrapCust.trim() || "زبون نقدي",
          karat: scrapKarat,
          grossWeight: Number(scrapGross) || 0,
          stoneDeduction: Number(scrapStones) || 0,
          netWeight: tradeInCalc.netWeight,
          buyPricePerGram: scrapBuyRate,
          scrapValue: tradeInCalc.scrapValue,
          newPiecePrice: selectedNewLive.totalPrice,
          netPayableByCustomer: tradeInCalc.netPayableByCustomer,
          paymentMethod: tradeMethod,
          entryNo: res.entry?.no,
          melted: false,
        },
        ...state.goldScrapVault,
      ],
    });
    setScrapGross("");
    setScrapStones("0");
    setScrapCust("");
    toast("success", `تم الاستبدال وإخراج القطعة الجديدة وإيداع الكسر بالخزنة${res.entry?.no ? ` (${res.entry.no})` : ""}.`);
  };

  const handleMeltScrap = (s: GoldScrapVaultRecord) => {
    const lossEst = round2(s.scrapValue * 0.02);
    const entry = buildGoldScrapMeltEntryInput({
      date: today,
      desc: `تذويب وتكرير ذهب كسر (${s.netWeight} جم عيار ${s.karat})`,
      meltingLossAmount: lossEst,
      cur,
      rate,
    });
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل قيد التذويب.");
        return;
      }
    }
    persist({
      ...state,
      goldScrapVault: state.goldScrapVault.map((x) => (x.id === s.id ? { ...x, melted: true, meltedDate: today } : x)),
    });
    toast("success", `تم تسجيل تذويب الكسر (${s.netWeight.toFixed(3)} جم).`);
  };

  const handleAddKarigar = () => {
    const w = Math.round(Math.max(0, Number(karigarWeight) || 0) * 1000) / 1000;
    if (!karigarName.trim() || w <= 0) {
      toast("error", "أدخل اسم الصائغ/المورد والوزن بالجرام.");
      return;
    }
    const { eq21g } = computeEquivalentGoldWeight([{ weightGrams: w, karat: karigarKarat }]);
    persist({
      ...state,
      goldKarigars: [
        { id: makeFashionId("GK"), date: today, partyName: karigarName.trim(), direction: karigarDir, karat: karigarKarat, weightGrams: w, eq21g, note: karigarNote.trim() },
        ...state.goldKarigars,
      ],
    });
    setKarigarName("");
    setKarigarWeight("");
    setKarigarNote("");
    toast("success", "تم تسجيل حركة ذمة الذهب بالجرام.");
  };

  const handleAddRepair = () => {
    if (!repCust.trim() || !repDesc.trim()) {
      toast("error", "أدخل اسم العميل ووصف الصيانة أو التفصيل.");
      return;
    }
    persist({
      ...state,
      goldRepairs: [
        {
          id: makeFashionId("GR"),
          date: today,
          customerName: repCust.trim(),
          phone: repPhone.trim(),
          description: repDesc.trim(),
          weightGrams: Number(repWeight) || 0,
          feeEstimate: Number(repFee) || 0,
          status: "received",
        },
        ...state.goldRepairs,
      ],
    });
    setRepCust("");
    setRepPhone("");
    setRepDesc("");
    setRepWeight("");
    setRepFee("");
    toast("success", "تم تسجيل أمر الصيانة/التفصيل.");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {GOLD_KARATS.map((k) => (
          <div key={k} className="surface-card p-3.5">
            <div className="text-[11px] font-semibold text-muted">عيار {k}</div>
            <div className="mt-1 text-base font-extrabold text-amber-700 num">{money(getKaratUnitPrice(state.goldBoard, k))}</div>
          </div>
        ))}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5">
          <div className="flex items-center gap-1 text-[11px] font-bold text-amber-800">
            <Scale className="h-3.5 w-3.5" /> مكافئ 21
          </div>
          <div className="mt-1 text-base font-extrabold text-amber-900 num">{eqReport.eq21g.toFixed(3)} جم</div>
          <div className="text-[10px] font-semibold text-amber-700 num">صافي 24: {eqReport.pure24g.toFixed(3)}</div>
        </div>
      </div>

      <section className="surface-card p-5 space-y-3">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
          <Coins className="h-5 w-5 text-amber-600" />
          لوحة سعر الذهب اليومي وإعدادات الضريبة والكسر
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <Field label="سعر جرام عيار 21 اليوم *">
            <input type="number" min="0" className={`${inputCls} num`} value={price21Input} onChange={(e) => setPrice21Draft(e.target.value)} placeholder="أدخل سعر اليوم" />
          </Field>
          <Field label="نسبة شراء الكسر %">
            <input type="number" min="50" max="100" className={`${inputCls} num`} value={scrapPctInput} onChange={(e) => setScrapPctDraft(e.target.value)} />
          </Field>
          <Field label="نسبة الضريبة (VAT %)">
            <input type="number" min="0" max="50" className={`${inputCls} num`} value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
          </Field>
          <label className="flex h-10 items-center gap-2 rounded-xl border border-line bg-slate-50 px-3 text-xs font-bold text-navy-900">
            <input type="checkbox" checked={bullionExempt} onChange={(e) => setBullionExempt(e.target.checked)} />
            إعفاء سبائك 24 من الضريبة
          </label>
          <Btn variant="primary" onClick={handleUpdateGoldBoard}>تحديث أسعار المحل فوراً</Btn>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
            <Plus className="h-5 w-5 text-emerald-600" />
            إضافة قطعة ذهب / مجوهرات
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="رقم البطاقة (Tag)"><input className={inputCls} value={tagNo} onChange={(e) => setTagNo(e.target.value)} placeholder="GLD-101" /></Field>
            <Field label="الوصف *" className="col-span-2 sm:col-span-2"><input className={inputCls} value={pieceName} onChange={(e) => setPieceName(e.target.value)} placeholder="طقم شبكة بحريني" /></Field>
            <Field label="الفئة">
              <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as GoldPieceRecord["category"])}>
                <option value="خاتم">خاتم</option>
                <option value="طقم">طقم</option>
                <option value="غويشة">غويشة</option>
                <option value="سبيكة">سبيكة</option>
                <option value="سلسال">سلسال</option>
                <option value="أخرى">أخرى</option>
              </select>
            </Field>
            <Field label="العيار">
              <select className={inputCls} value={karat} onChange={(e) => setKarat(Number(e.target.value) as GoldKarat)}>
                {GOLD_KARATS.map((k) => <option key={k} value={k}>عيار {k}</option>)}
              </select>
            </Field>
            <Field label="الوزن القائم (جم) *"><input type="number" step="0.001" min="0" className={`${inputCls} num`} value={grossG} onChange={(e) => setGrossG(e.target.value)} /></Field>
            <Field label="وزن الفصوص (جم)"><input type="number" step="0.001" min="0" className={`${inputCls} num`} value={stoneG} onChange={(e) => setStoneG(e.target.value)} /></Field>
            <Field label="نوع المصنعية">
              <select className={inputCls} value={feeMode} onChange={(e) => setFeeMode(e.target.value as GoldPieceRecord["makingFeeMode"])}>
                <option value="per_gram">لكل جرام</option>
                <option value="flat">مبلغ مقطوع</option>
                <option value="percent">نسبة مئوية %</option>
              </select>
            </Field>
            <Field label="قيمة المصنعية"><input type="number" min="0" className={`${inputCls} num`} value={feeVal} onChange={(e) => setFeeVal(e.target.value)} /></Field>
            <Field label="الجرتي / الهالك %"><input type="number" min="0" max="50" step="0.1" className={`${inputCls} num`} value={wastagePct} onChange={(e) => setWastagePct(e.target.value)} /></Field>
            <Field label="التكلفة (اختياري)" className="col-span-1 sm:col-span-2"><input type="number" min="0" className={`${inputCls} num`} value={pieceCost} onChange={(e) => setPieceCost(e.target.value)} /></Field>
          </div>
          <Btn variant="success" className="w-full justify-center" onClick={handleAddPiece}>حفظ القطعة بخزينة العرض</Btn>
        </section>

        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
            <Gem className="h-5 w-5 text-blue-600" />
            شراء الذهب المستعمل (الكسر) والاستبدال
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم العميل"><input className={inputCls} value={scrapCust} onChange={(e) => setScrapCust(e.target.value)} placeholder="العميل" /></Field>
            <Field label="عيار الذهب الكسر">
              <select className={inputCls} value={scrapKarat} onChange={(e) => setScrapKarat(Number(e.target.value) as GoldKarat)}>
                {GOLD_KARATS.map((k) => <option key={k} value={k}>عيار {k}</option>)}
              </select>
            </Field>
            <Field label="الوزن القائم (جم) *"><input type="number" step="0.001" className={`${inputCls} num`} value={scrapGross} onChange={(e) => setScrapGross(e.target.value)} /></Field>
            <Field label="خصم الفصوص والشوائب (جم)"><input type="number" step="0.001" className={`${inputCls} num`} value={scrapStones} onChange={(e) => setScrapStones(e.target.value)} /></Field>
            <Field label="القطعة الجديدة البديلة" className="sm:col-span-2">
              <select className={inputCls} value={selectedNewPiece?.id ?? ""} onChange={(e) => setNewPieceId(e.target.value)}>
                {inStockPieces.length === 0 && <option value="">لا توجد قطع متاحة بالمخزون</option>}
                {inStockPieces.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.karat}K - {p.weightGrams.toFixed(3)} جم) — {money(computeGoldPieceLivePrice(p, state.goldBoard, priceOpts).totalPrice)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <PaymentControls method={tradeMethod} setMethod={setTradeMethod} partyId={tradePartyId} setPartyId={setTradePartyId} customers={customers} cur={cur} />
          <div className="rounded-xl border border-line bg-slate-50/80 p-3 text-xs space-y-1 num">
            <div className="flex justify-between"><span>الوزن الصافي للكسر:</span><strong>{tradeInCalc.netWeight.toFixed(3)} جم</strong></div>
            <div className="flex justify-between"><span>قيمة الكسر ({money(scrapBuyRate)}/جم · {scrapBuyPct}%):</span><strong className="text-amber-700">{money(tradeInCalc.scrapValue)}</strong></div>
            <div className="flex justify-between border-t border-line pt-1 text-sm font-extrabold">
              <span>{tradeInCalc.netPayableByCustomer >= 0 ? "المستحق من الزبون:" : "المدفوع للزبون:"}</span>
              <span className={tradeInCalc.netPayableByCustomer >= 0 ? "text-emerald-700" : "text-rose-700"}>{money(Math.abs(tradeInCalc.netPayableByCustomer))}</span>
            </div>
          </div>
          <Btn variant="success" className="w-full justify-center" onClick={handleExecuteTradeIn} disabled={inStockPieces.length === 0}>
            تنفيذ الاستبدال وإيداع الكسر بخزنة التذويب
          </Btn>
        </section>
      </div>

      {/* Pieces table */}
      <section className="surface-card overflow-hidden">
        <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-navy-900">بطاقات المصوغات (أسعار متجددة لحظياً)</div>
        {state.goldPieces.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">لا توجد قطع ذهب مسجلة بعد — أضف قطعك من النموذج أعلاه.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-3">القطعة</th>
                  <th className="px-4 py-3">العيار</th>
                  <th className="px-4 py-3">القائم / الصافي</th>
                  <th className="px-4 py-3">المعدن / الجرتي</th>
                  <th className="px-4 py-3">المصنعية / الضريبة</th>
                  <th className="px-4 py-3">السعر اللحظي</th>
                  <th className="px-4 py-3">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.goldPieces.map((p) => {
                  const live = computeGoldPieceLivePrice(p, state.goldBoard, priceOpts);
                  return (
                    <tr key={p.id} className={p.inStock ? "" : "opacity-60 bg-slate-50"}>
                      <td className="px-4 py-3 font-bold text-navy-900">
                        {p.name}
                        <div className="text-[11px] font-normal text-muted">{p.tagNo} · {p.category}{!p.inStock ? ` · مُباعة ${p.soldDate ?? ""}` : ""}</div>
                      </td>
                      <td className="px-4 py-3"><Badge tone="amber">{p.karat}K</Badge></td>
                      <td className="px-4 py-3 font-mono text-xs num">
                        <div className="font-bold">{live.netWeight.toFixed(3)} جم</div>
                        {p.stoneWeightGrams ? <div className="text-[10px] text-muted">فصوص: {p.stoneWeightGrams.toFixed(3)}</div> : null}
                      </td>
                      <td className="px-4 py-3 text-xs num">
                        <div>{money(live.metalValue)}</div>
                        {live.wastageValue > 0 && <div className="text-[10px] text-muted">جرتي: {money(live.wastageValue)}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs num">
                        <div>{money(live.makingValue)} ({p.makingFeeMode === "per_gram" ? "/جم" : p.makingFeeMode === "percent" ? "%" : "مقطوعة"})</div>
                        {live.vatAmount > 0 && <div className="text-[10px] text-amber-700">ضريبة: {money(live.vatAmount)}</div>}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-blue-700 num">{money(live.totalPrice)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {p.inStock ? (
                            <Btn size="sm" variant="primary" onClick={() => setSellingPiece(p)} aria-label={`بيع ${p.name}`}>
                              <ShoppingBag className="h-3.5 w-3.5" />
                            </Btn>
                          ) : <Badge tone="gray">مباعة</Badge>}
                          <Btn size="sm" variant="secondary" onClick={() => setPrintPiece(p)} aria-label={`بطاقة ${p.name}`}><Printer className="h-3.5 w-3.5" /></Btn>
                          <Btn size="sm" variant="ghost" onClick={() => persist({ ...state, goldPieces: state.goldPieces.filter((x) => x.id !== p.id) })} aria-label={`حذف ${p.name}`}>
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Btn>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Scrap vault table */}
      {state.goldScrapVault.length > 0 && (
        <section className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-extrabold text-navy-900">خزنة الذهب الكسر والتذويب</div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50/80 font-bold text-muted">
                <tr>
                  <th className="px-4 py-2.5">التاريخ / العميل</th>
                  <th className="px-4 py-2.5">العيار / الصافي</th>
                  <th className="px-4 py-2.5">قيمة الكسر</th>
                  <th className="px-4 py-2.5">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.goldScrapVault.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-bold">{s.customerName} <span className="text-muted font-normal">· {s.date}</span></td>
                    <td className="px-4 py-2.5 num">{s.karat}K · {s.netWeight.toFixed(3)} جم</td>
                    <td className="px-4 py-2.5 font-bold text-amber-700 num">{money(s.scrapValue)}</td>
                    <td className="px-4 py-2.5">
                      {s.melted ? <Badge tone="gray">مُذوّب ({s.meltedDate})</Badge> : (
                        <Btn size="sm" variant="secondary" onClick={() => handleMeltScrap(s)}>
                          <Flame className="h-3.5 w-3.5 text-amber-600" /> تذويب وتكرير
                        </Btn>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Karigar metal khata & repairs */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Scale className="h-4 w-4 text-amber-600" /> ذمم الصاغة والموردين بالجرام (Fine Metal Khata)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input className={`${inputCls} h-9 text-xs`} placeholder="اسم الصائغ / المورد *" value={karigarName} onChange={(e) => setKarigarName(e.target.value)} />
            <select className={`${inputCls} h-9 text-xs`} value={karigarDir} onChange={(e) => setKarigarDir(e.target.value as "we_owe" | "they_owe")}>
              <option value="we_owe">لهم ذهب علينا</option>
              <option value="they_owe">لنا ذهب عندهم</option>
            </select>
            <select className={`${inputCls} h-9 text-xs`} value={karigarKarat} onChange={(e) => setKarigarKarat(Number(e.target.value) as GoldKarat)}>
              {GOLD_KARATS.map((k) => <option key={k} value={k}>عيار {k}</option>)}
            </select>
            <input type="number" step="0.001" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="الوزن بالجرام *" value={karigarWeight} onChange={(e) => setKarigarWeight(e.target.value)} />
            <input className={`${inputCls} col-span-2 h-9 text-xs`} placeholder="ملاحظة" value={karigarNote} onChange={(e) => setKarigarNote(e.target.value)} />
          </div>
          <Btn size="sm" variant="secondary" onClick={handleAddKarigar}>تسجيل حركة الجرامات</Btn>
          {state.goldKarigars.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {state.goldKarigars.map((g) => (
                <div key={g.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                  <span><strong>{g.partyName}</strong> · {g.weightGrams.toFixed(3)} جم ({g.karat}K)</span>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={g.direction === "we_owe" ? "red" : "green"}>{g.direction === "we_owe" ? "علينا" : "لنا"} {g.eq21g.toFixed(3)} جم (21K)</Badge>
                    <button type="button" onClick={() => persist({ ...state, goldKarigars: state.goldKarigars.filter((x) => x.id !== g.id) })} aria-label="حذف"><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="surface-card p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Wrench className="h-4 w-4 text-blue-600" /> أوامر الصيانة والتفصيل
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input className={`${inputCls} h-9 text-xs`} placeholder="اسم العميل *" value={repCust} onChange={(e) => setRepCust(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs`} placeholder="الهاتف" value={repPhone} onChange={(e) => setRepPhone(e.target.value)} />
            <input className={`${inputCls} col-span-2 h-9 text-xs`} placeholder="وصف الإصلاح / التفصيل *" value={repDesc} onChange={(e) => setRepDesc(e.target.value)} />
            <input type="number" step="0.001" className={`${inputCls} h-9 text-xs num`} placeholder="الوزن (جم)" value={repWeight} onChange={(e) => setRepWeight(e.target.value)} />
            <input type="number" className={`${inputCls} h-9 text-xs num`} placeholder="الأجرة التقديرية" value={repFee} onChange={(e) => setRepFee(e.target.value)} />
          </div>
          <Btn size="sm" variant="secondary" onClick={handleAddRepair}>إضافة أمر صيانة</Btn>
          {state.goldRepairs.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {state.goldRepairs.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                  <span><strong>{r.customerName}</strong> — {r.description}</span>
                  <div className="flex items-center gap-1.5">
                    <select
                      className="h-7 rounded-lg border border-line px-1.5 text-[11px] font-bold"
                      value={r.status}
                      onChange={(e) => persist({ ...state, goldRepairs: state.goldRepairs.map((x) => (x.id === r.id ? { ...x, status: e.target.value as GoldRepairOrderRecord["status"] } : x)) })}
                    >
                      <option value="received">مستلم</option>
                      <option value="in_workshop">بالورشة</option>
                      <option value="ready">جاهز</option>
                      <option value="delivered">مُسلّم</option>
                    </select>
                    <button type="button" onClick={() => persist({ ...state, goldRepairs: state.goldRepairs.filter((x) => x.id !== r.id) })} aria-label="حذف"><Trash2 className="h-3.5 w-3.5 text-rose-500" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {sellingPiece && (
        <Modal
          onClose={() => setSellingPiece(null)}
          title={`بيع مباشر — ${sellingPiece.name}`}
          size="sm"
          footer={<><Btn onClick={() => setSellingPiece(null)}>إلغاء</Btn><Btn variant="primary" onClick={handleDirectSale}>تأكيد البيع وترحيل القيد</Btn></>}
        >
          <div className="space-y-3 text-sm">
            {(() => {
              const live = computeGoldPieceLivePrice(sellingPiece, state.goldBoard, priceOpts);
              return (
                <div className="rounded-xl bg-slate-50 p-3 space-y-1 num">
                  <div className="flex justify-between"><span>قيمة المعدن ({live.netWeight.toFixed(3)} جم):</span><span>{money(live.metalValue)}</span></div>
                  {live.wastageValue > 0 && <div className="flex justify-between"><span>الجرتي:</span><span>{money(live.wastageValue)}</span></div>}
                  <div className="flex justify-between"><span>المصنعية:</span><span>{money(live.makingValue)}</span></div>
                  {live.vatAmount > 0 && <div className="flex justify-between"><span>الضريبة:</span><span>{money(live.vatAmount)}</span></div>}
                  <div className="flex justify-between border-t border-line pt-1 font-extrabold text-blue-700"><span>الإجمالي:</span><span>{money(live.totalPrice)}</span></div>
                </div>
              );
            })()}
            <PaymentControls method={sellMethod} setMethod={setSellMethod} partyId={sellPartyId} setPartyId={setSellPartyId} customers={customers} cur={cur} />
          </div>
        </Modal>
      )}

      {printPiece && (
        <Modal
          onClose={() => setPrintPiece(null)}
          title={`بطاقة قطعة ذهب — ${printPiece.tagNo}`}
          size="sm"
          footer={<><Btn onClick={() => setPrintPiece(null)}>إغلاق</Btn><Btn variant="primary" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة</Btn></>}
        >
          <div className="mx-auto max-w-[260px] space-y-2 rounded-xl border-2 border-dashed border-amber-700 bg-white p-4 text-center text-xs text-slate-900">
            <div className="font-black text-sm">{companyName}</div>
            <div className="font-mono font-bold text-amber-700">{printPiece.tagNo} · {printPiece.karat}K</div>
            <div className="text-sm font-black">{printPiece.name}</div>
            <div className="num">الصافي: <strong>{computeGoldPieceLivePrice(printPiece, state.goldBoard, priceOpts).netWeight.toFixed(3)} جم</strong></div>
            <div className="text-base font-black text-blue-700 num">{money(computeGoldPieceLivePrice(printPiece, state.goldBoard, priceOpts).totalPrice)}</div>
          </div>
        </Modal>
      )}
    </div>
  );
}
