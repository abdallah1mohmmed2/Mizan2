"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Layers, MessageCircle, Plus, Printer, Scissors, ShoppingBag, Trash2, UserCheck } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  TAILORING_STAGE_LABELS,
  TAILORING_STAGE_ORDER,
  buildFabricRemnantWriteDownEntryInput,
  buildFabricSaleEntryInput,
  buildTailorWageEntryInput,
  buildTailoringDeliveryEntryInput,
  buildTailoringDepositEntryInput,
  buildTailoringRefundEntryInput,
  buildTailoringWhatsAppUrl,
  computeTicketBalance,
  convertMetersToYards,
  convertRollTailToRemnant,
  convertYardsToMeters,
  cutFromFabricRoll,
  sumUnsettledTailorWages,
  type FabricRemnantRecord,
  type FashionPaymentMethod,
  type TailoringJobTicket,
  type TailoringMeasurementProfile,
  type TailoringStage,
} from "@/lib/fashion-ops";
import type { FashionTabProps } from "./FashionOpsManager";
import { PaymentControls, makeFashionId } from "./FashionShared";

export function FabricsTab({ state, persist, today, cur, rate, customers, money, submitEntry, toast }: FashionTabProps) {
  const [selectedRollId, setSelectedRollId] = useState("");
  const [cutMeters, setCutMeters] = useState("");
  const [cutMethod, setCutMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [cutPartyId, setCutPartyId] = useState("");
  const [taxRate, setTaxRate] = useState("0");
  const [remnantDiscount, setRemnantDiscount] = useState("35");
  const [thresholdDraft, setThresholdDraft] = useState(String(state.remnantThresholdMeters));

  const [newName, setNewName] = useState("");
  const [newLot, setNewLot] = useState("");
  const [newColor, setNewColor] = useState("");
  const [newOrigin, setNewOrigin] = useState("ياباني");
  const [newMaterial, setNewMaterial] = useState("قطن / بوليستر");
  const [newWidth, setNewWidth] = useState<"single" | "double">("double");
  const [newUnit, setNewUnit] = useState<"meter" | "yard">("meter");
  const [newLen, setNewLen] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newCost, setNewCost] = useState("");

  const [sellingRemnant, setSellingRemnant] = useState<FabricRemnantRecord | null>(null);
  const [remSalePrice, setRemSalePrice] = useState("");
  const [remMethod, setRemMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [remPartyId, setRemPartyId] = useState("");

  const selectedRoll = state.fabricRolls.find((r) => r.id === selectedRollId) ?? state.fabricRolls[0];
  const totalMeters = round2(
    state.fabricRolls.reduce(
      (s, r) => s + (r.unit === "yard" ? convertYardsToMeters(r.remainingLength) : r.remainingLength),
      0,
    ),
  );
  const cutNum = Number(cutMeters) || 0;
  const convertedHint = selectedRoll && cutNum > 0
    ? selectedRoll.unit === "meter"
      ? `≈ ${convertMetersToYards(cutNum)} ياردة`
      : `≈ ${convertYardsToMeters(cutNum)} متر`
    : "";

  const handleSaveThreshold = () => {
    const val = round2(Math.max(0.1, Number(thresholdDraft) || 2.5));
    persist({ ...state, remnantThresholdMeters: val });
    toast("success", `تم تحديث حد تحويل الفضلة إلى ${val}.`);
  };

  const handleCutSale = () => {
    if (!selectedRoll) return;
    const len = Number(cutMeters) || 0;
    const res = cutFromFabricRoll(selectedRoll, len);
    if (!res.ok) {
      toast("error", res.error || "خطأ في القص.");
      return;
    }
    if (cutMethod === "credit" && !cutPartyId) {
      toast("error", "اختر العميل لبيع الآجل.");
      return;
    }
    const costAmount = round2(len * selectedRoll.costPerUnit);
    const taxPct = Math.max(0, Number(taxRate) || 0);
    const entry = buildFabricSaleEntryInput({
      date: today,
      desc: `قص ${len} ${selectedRoll.unit === "meter" ? "متر" : "ياردة"} من ${selectedRoll.name} (${selectedRoll.lotNo})`,
      saleAmount: res.saleAmount,
      costAmount,
      taxRate: taxPct,
      paymentMethod: cutMethod,
      partyId: cutMethod === "credit" ? cutPartyId : undefined,
      cur,
      rate,
    });
    const posted = submitEntry(entry, "post");
    if (!posted.ok) {
      toast("error", posted.errors[0] || "تعذر ترحيل القيد.");
      return;
    }
    persist({
      ...state,
      fabricRolls: state.fabricRolls.map((r) => (r.id === selectedRoll.id ? { ...r, remainingLength: res.remaining } : r)),
      fabricCuts: [
        {
          id: makeFashionId("FC"),
          date: today,
          rollId: selectedRoll.id,
          fabricName: selectedRoll.name,
          lotNo: selectedRoll.lotNo,
          length: len,
          unit: selectedRoll.unit,
          saleAmount: res.saleAmount,
          paymentMethod: cutMethod,
          entryNo: posted.entry?.no,
        },
        ...state.fabricCuts,
      ],
    });
    setCutMeters("");
    toast("success", `تم خصم ${len} وترحيل البيع (${money(res.saleAmount)})${posted.entry?.no ? ` — قيد ${posted.entry.no}` : ""}.`);
  };

  const handleConvertRemnant = (rollId: string) => {
    const roll = state.fabricRolls.find((r) => r.id === rollId);
    if (!roll || roll.remainingLength <= 0) return;
    const rem = convertRollTailToRemnant(roll, Number(remnantDiscount) || 30, today);
    const writeDown = buildFabricRemnantWriteDownEntryInput({
      date: today,
      fabricName: roll.name,
      lotNo: roll.lotNo,
      lossValue: rem.lossValue,
      cur,
      rate,
    });
    let entryRef = "";
    if (writeDown) {
      const posted = submitEntry(writeDown, "post");
      if (!posted.ok) {
        toast("error", posted.errors[0] || "تعذر ترحيل قيد تخفيض الفضلة.");
        return;
      }
      entryRef = posted.entry?.no ? ` (قيد ${posted.entry.no})` : "";
    }
    persist({
      ...state,
      fabricRolls: state.fabricRolls.map((r) => (r.id === rollId ? { ...r, remainingLength: 0 } : r)),
      remnants: [rem, ...state.remnants],
    });
    toast("success", `تم تحويل المتبقي (${rem.length}) إلى فضلة بسعر ${money(rem.discountedPrice)}${entryRef}.`);
  };

  const handleSellRemnant = () => {
    if (!sellingRemnant) return;
    const saleAmount = round2(Number(remSalePrice) || 0);
    if (saleAmount <= 0) {
      toast("error", "أدخل سعر بيع الفضلة.");
      return;
    }
    if (remMethod === "credit" && !remPartyId) {
      toast("error", "اختر العميل لبيع الآجل.");
      return;
    }
    // Remnant cost already written down to at most discountedPrice if lossValue > 0.
    const costCarry = sellingRemnant.costValue !== undefined
      ? round2(Math.min(sellingRemnant.costValue, sellingRemnant.discountedPrice))
      : 0;
    const entry = buildFabricSaleEntryInput({
      date: today,
      desc: `بيع فضلة قماش: ${sellingRemnant.fabricName} (${sellingRemnant.lotNo}) — ${sellingRemnant.length} ${sellingRemnant.unit === "meter" ? "م" : "ي"}`,
      saleAmount,
      costAmount: costCarry,
      paymentMethod: remMethod,
      partyId: remMethod === "credit" ? remPartyId : undefined,
      cur,
      rate,
    });
    const posted = submitEntry(entry, "post");
    if (!posted.ok) {
      toast("error", posted.errors[0] || "تعذر ترحيل بيع الفضلة.");
      return;
    }
    persist({
      ...state,
      remnants: state.remnants.map((r) =>
        r.id === sellingRemnant.id ? { ...r, sold: true, soldDate: today, soldAmount: saleAmount } : r,
      ),
    });
    setSellingRemnant(null);
    toast("success", `تم بيع الفضلة وترحيل القيد${posted.entry?.no ? ` (${posted.entry.no})` : ""}.`);
  };

  const handleAddRoll = () => {
    const len = Number(newLen) || 0;
    const price = Number(newPrice) || 0;
    const cost = Number(newCost) || 0;
    if (!newName.trim() || len <= 0 || price <= 0) {
      toast("error", "أدخل اسم القماش والطول وسعر البيع.");
      return;
    }
    persist({
      ...state,
      fabricRolls: [
        {
          id: makeFashionId("FR"),
          name: newName.trim(),
          lotNo: newLot.trim() || `LOT-${today.slice(5)}`,
          color: newColor.trim() || "—",
          widthType: newWidth,
          origin: newOrigin,
          material: newMaterial.trim() || "—",
          unit: newUnit,
          initialLength: round2(len),
          remainingLength: round2(len),
          pricePerUnit: round2(price),
          costPerUnit: round2(cost),
        },
        ...state.fabricRolls,
      ],
    });
    setNewName("");
    setNewLot("");
    setNewColor("");
    setNewLen("");
    setNewPrice("");
    setNewCost("");
    toast("success", "تمت إضافة الطاقة الجديدة بنجاح.");
  };

  const activeRemnants = state.remnants.filter((r) => !r.sold);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">عدد الطاقات النشطة</div>
          <div className="mt-1 text-2xl font-extrabold text-navy-900 num">{state.fabricRolls.filter((r) => r.remainingLength > 0).length}</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">إجمالي المتوفر (مكافئ متر)</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700 num">{totalMeters} م</div>
          <div className="text-[11px] text-muted num">≈ {convertMetersToYards(totalMeters)} ياردة</div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs font-semibold text-muted">فضلات غير مباعة</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600 num">{activeRemnants.length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
            <Scissors className="h-5 w-5 text-blue-600" />
            البيع بالقص (الأمتار / الياردات)
          </h2>
          <Field label="اختر الطاقة / رقم اللوت">
            <select className={inputCls} value={selectedRoll?.id ?? ""} onChange={(e) => setSelectedRollId(e.target.value)}>
              {state.fabricRolls.length === 0 && <option value="">أضف طاقة أولاً</option>}
              {state.fabricRolls.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} — {r.lotNo} ({r.color}) | المتبقي: {r.remainingLength} {r.unit === "meter" ? "م" : "ياردة"}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label={`الطول (${selectedRoll?.unit === "yard" ? "ياردة" : "متر"})`}>
              <input type="number" step="0.05" min="0.1" className={`${inputCls} num`} value={cutMeters} onChange={(e) => setCutMeters(e.target.value)} placeholder="3.25" />
            </Field>
            <Field label="ضريبة % (اختياري)">
              <input type="number" min="0" max="50" className={`${inputCls} num`} value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
            </Field>
            <Field label="خصم الفضلة %">
              <input type="number" min={5} max={80} className={`${inputCls} num`} value={remnantDiscount} onChange={(e) => setRemnantDiscount(e.target.value)} />
            </Field>
          </div>
          <PaymentControls method={cutMethod} setMethod={setCutMethod} partyId={cutPartyId} setPartyId={setCutPartyId} customers={customers} cur={cur} />
          {selectedRoll && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-slate-50/80 p-3 text-sm font-bold">
              <span className="num">
                قيمة القص: {money(round2(cutNum * selectedRoll.pricePerUnit * (1 + (Number(taxRate) || 0) / 100)))}
                {convertedHint && <span className="mr-2 text-xs font-normal text-muted">({convertedHint})</span>}
              </span>
              <Badge tone="blue">{selectedRoll.widthType === "double" ? "عرضين" : "عرض واحد"} · {selectedRoll.origin}</Badge>
            </div>
          )}
          <Btn variant="primary" className="w-full justify-center" onClick={handleCutSale} disabled={!selectedRoll}>
            تنفيذ القص وترحيل فاتورة القماش
          </Btn>
        </section>

        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
            <Layers className="h-5 w-5 text-emerald-600" />
            إدخال طاقة / لفة جديدة
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم القماش *"><input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="لينن إندونيسي" /></Field>
            <Field label="رقم اللوت"><input className={inputCls} value={newLot} onChange={(e) => setNewLot(e.target.value)} placeholder="LOT-50B" /></Field>
            <Field label="اللون"><input className={inputCls} value={newColor} onChange={(e) => setNewColor(e.target.value)} placeholder="رمادي فاتح" /></Field>
            <Field label="الخامة / البلد">
              <div className="grid grid-cols-2 gap-1.5">
                <input className={inputCls} value={newMaterial} onChange={(e) => setNewMaterial(e.target.value)} placeholder="الخامة" />
                <select className={inputCls} value={newOrigin} onChange={(e) => setNewOrigin(e.target.value)} aria-label="بلد الصنع">
                  <option value="ياباني">ياباني</option>
                  <option value="كوري">كوري</option>
                  <option value="هندي">هندي</option>
                  <option value="إندونيسي">إندونيسي</option>
                  <option value="تركي">تركي</option>
                  <option value="صيني">صيني</option>
                </select>
              </div>
            </Field>
            <Field label="العرض">
              <select className={inputCls} value={newWidth} onChange={(e) => setNewWidth(e.target.value as "single" | "double")}>
                <option value="double">عرضين (150 سم)</option>
                <option value="single">عرض واحد (110 سم)</option>
              </select>
            </Field>
            <Field label="وحدة القياس">
              <select className={inputCls} value={newUnit} onChange={(e) => setNewUnit(e.target.value as "meter" | "yard")}>
                <option value="meter">متر</option>
                <option value="yard">ياردة</option>
              </select>
            </Field>
            <Field label="طول الطاقة *"><input type="number" min="0.1" step="0.1" className={`${inputCls} num`} value={newLen} onChange={(e) => setNewLen(e.target.value)} placeholder="30" /></Field>
            <div className="grid grid-cols-2 gap-1.5">
              <Field label="سعر البيع *"><input type="number" min="0" className={`${inputCls} num`} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="0" /></Field>
              <Field label="التكلفة"><input type="number" min="0" className={`${inputCls} num`} value={newCost} onChange={(e) => setNewCost(e.target.value)} placeholder="0" /></Field>
            </div>
          </div>
          <Btn variant="success" className="w-full justify-center" onClick={handleAddRoll}>حفظ الطاقة في المخزون</Btn>
        </section>
      </div>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
          <div className="text-sm font-extrabold text-navy-900">رصيد الطاقات وأرقام اللوت</div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted">حد اقتراح الفضلة:</span>
            <input type="number" step="0.25" min="0.25" className="h-8 w-20 rounded-lg border border-line px-2 text-xs font-bold num" value={thresholdDraft} onChange={(e) => setThresholdDraft(e.target.value)} aria-label="حد الفضلة" />
            <Btn size="sm" variant="secondary" onClick={handleSaveThreshold}>حفظ</Btn>
          </div>
        </div>
        {state.fabricRolls.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">لا توجد طاقات قماش مسجلة بعد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-3">القماش</th>
                  <th className="px-4 py-3">رقم اللوت</th>
                  <th className="px-4 py-3">اللون / المنشأ</th>
                  <th className="px-4 py-3">المتبقي</th>
                  <th className="px-4 py-3">التكلفة / البيع</th>
                  <th className="px-4 py-3">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.fabricRolls.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-bold text-navy-900">{r.name} <div className="text-[11px] font-normal text-muted">{r.material} · {r.widthType === "double" ? "عرضين" : "عرض واحد"}</div></td>
                    <td className="px-4 py-3 font-mono text-xs">{r.lotNo}</td>
                    <td className="px-4 py-3">{r.color} · {r.origin}</td>
                    <td className="px-4 py-3 font-bold text-blue-700 num">{r.remainingLength} / {r.initialLength} {r.unit === "meter" ? "م" : "ي"}</td>
                    <td className="px-4 py-3 num">
                      <div className="font-bold">{money(r.pricePerUnit)}</div>
                      <div className="text-[10px] text-muted">تكلفة: {money(r.costPerUnit)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {r.remainingLength > 0 && r.remainingLength <= state.remnantThresholdMeters ? (
                          <Btn variant="secondary" size="sm" onClick={() => handleConvertRemnant(r.id)}>تحويل لفضلة</Btn>
                        ) : r.remainingLength === 0 ? (
                          <Badge tone="gray">منتهية</Badge>
                        ) : (
                          <Badge tone="green">صالحة للقص</Badge>
                        )}
                        <Btn variant="ghost" size="sm" onClick={() => persist({ ...state, fabricRolls: state.fabricRolls.filter((x) => x.id !== r.id) })} aria-label={`حذف ${r.name}`}>
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Btn>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {state.remnants.length > 0 && (
        <section className="surface-card p-5">
          <h3 className="mb-3 text-sm font-extrabold text-navy-900">قسم الفضلات (القصاصات المخفّضة)</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {state.remnants.map((rem) => (
              <div key={rem.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs ${rem.sold ? "border-line bg-slate-50 opacity-75" : "border-amber-200 bg-amber-50/70"}`}>
                <div>
                  <div className="font-bold text-navy-900">{rem.fabricName} ({rem.lotNo})</div>
                  <div className="text-muted num">الطول: {rem.length} {rem.unit === "meter" ? "م" : "ي"} · خسارة تسوية: {money(rem.lossValue)}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  {rem.sold ? (
                    <Badge tone="green">مباعة ({money(rem.soldAmount ?? rem.discountedPrice)})</Badge>
                  ) : (
                    <Btn size="sm" variant="primary" onClick={() => { setSellingRemnant(rem); setRemSalePrice(String(rem.discountedPrice)); }}>
                      <ShoppingBag className="h-3.5 w-3.5" /> بيع ({money(rem.discountedPrice)})
                    </Btn>
                  )}
                  <Btn size="sm" variant="ghost" onClick={() => persist({ ...state, remnants: state.remnants.filter((x) => x.id !== rem.id) })} aria-label={`حذف فضلة ${rem.fabricName}`}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </Btn>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {state.fabricCuts.length > 0 && (
        <section className="surface-card p-5">
          <h3 className="mb-3 text-sm font-extrabold text-navy-900">سجل عمليات القص الأخيرة</h3>
          <div className="space-y-1.5 text-xs">
            {state.fabricCuts.slice(0, 12).map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                <span><strong>{c.fabricName}</strong> ({c.lotNo}) — {c.length} {c.unit === "meter" ? "م" : "ي"} {c.entryNo ? `· ${c.entryNo}` : ""}</span>
                <span className="font-bold text-blue-700 num">{money(c.saleAmount)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {sellingRemnant && (
        <Modal
          onClose={() => setSellingRemnant(null)}
          title={`بيع فضلة — ${sellingRemnant.fabricName}`}
          size="sm"
          footer={<><Btn onClick={() => setSellingRemnant(null)}>إلغاء</Btn><Btn variant="primary" onClick={handleSellRemnant}>تأكيد البيع</Btn></>}
        >
          <div className="space-y-3">
            <Field label="سعر بيع الفضلة">
              <input type="number" min="0" className={`${inputCls} num`} value={remSalePrice} onChange={(e) => setRemSalePrice(e.target.value)} />
            </Field>
            <PaymentControls method={remMethod} setMethod={setRemMethod} partyId={remPartyId} setPartyId={setRemPartyId} customers={customers} cur={cur} />
          </div>
        </Modal>
      )}
    </div>
  );
}

export function TailoringTab({ state, persist, today, cur, rate, customers, whatsappCountryCode, companyName, money, submitEntry, toast }: FashionTabProps) {
  const [ticketKind, setTicketKind] = useState<"bespoke" | "alteration">("bespoke");
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [garment, setGarment] = useState<TailoringMeasurementProfile["garmentType"]>("ثوب رجالي");
  const [dueDate, setDueDate] = useState(today);
  const [lengthCm, setLengthCm] = useState("");
  const [shoulderCm, setShoulderCm] = useState("");
  const [sleeveCm, setSleeveCm] = useState("");
  const [chestCm, setChestCm] = useState("");
  const [neckCm, setNeckCm] = useState("");
  const [collarType, setCollarType] = useState("قلاب وسط");
  const [pocketStyle, setPocketStyle] = useState("مخفي");
  const [cuffType, setCuffType] = useState("عادي");
  const [embroideryNotes, setEmbroideryNotes] = useState("");
  const [tailorName, setTailorName] = useState("");
  const [pieceWage, setPieceWage] = useState("");
  const [totalPrice, setTotalPrice] = useState("");
  const [depositPaid, setDepositPaid] = useState("");
  const [depositMethod, setDepositMethod] = useState<"cash" | "bank">(cur === "YER" ? "cash" : "bank");
  const [fabricLot, setFabricLot] = useState("");
  const [linkedRollId, setLinkedRollId] = useState("");
  const [metersUsed, setMetersUsed] = useState("");

  const [profileSearch, setProfileSearch] = useState("");
  const [wageMethod, setWageMethod] = useState<"cash" | "bank">(cur === "YER" ? "cash" : "bank");
  const [delivering, setDelivering] = useState<TailoringJobTicket | null>(null);
  const [deliverMethod, setDeliverMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [deliverPartyId, setDeliverPartyId] = useState("");
  const [printTicket, setPrintTicket] = useState<TailoringJobTicket | null>(null);

  const wageSummaries = useMemo(() => sumUnsettledTailorWages(state.tailoringTickets), [state.tailoringTickets]);
  const filteredProfiles = useMemo(() => {
    const q = profileSearch.trim().toLowerCase();
    if (!q) return state.measurements;
    return state.measurements.filter((m) => `${m.customerName} ${m.phone} ${m.garmentType}`.toLowerCase().includes(q));
  }, [state.measurements, profileSearch]);

  const applySavedProfile = (m: TailoringMeasurementProfile) => {
    setCustName(m.customerName);
    setCustPhone(m.phone);
    setGarment(m.garmentType);
    setLengthCm(String(m.lengthCm || ""));
    setShoulderCm(String(m.shoulderCm || ""));
    setSleeveCm(String(m.sleeveCm || ""));
    setChestCm(String(m.chestCm || ""));
    setNeckCm(String(m.neckCm || ""));
    setCollarType(m.collarType);
    setPocketStyle(m.pocketStyle);
    setCuffType(m.cuffType);
    setEmbroideryNotes(m.embroideryNotes);
    toast("info", `تم تحميل قياسات «${m.customerName}».`);
  };

  const handleCreateTicketAndProfile = () => {
    if (!custName.trim() || !tailorName.trim()) {
      toast("error", "أدخل اسم الزبون واسم الخياط.");
      return;
    }
    const total = round2(Math.max(0, Number(totalPrice) || 0));
    const deposit = round2(Math.max(0, Number(depositPaid) || 0));
    if (total <= 0) {
      toast("error", "أدخل إجمالي سعر الطلب.");
      return;
    }
    if (deposit > total) {
      toast("error", "العربون لا يمكن أن يتجاوز إجمالي الطلب.");
      return;
    }
    const usedMeters = round2(Math.max(0, Number(metersUsed) || 0));
    const linkedRoll = linkedRollId ? state.fabricRolls.find((r) => r.id === linkedRollId) : undefined;
    if (linkedRoll && usedMeters > linkedRoll.remainingLength) {
      toast("error", "الأمتار المطلوبة أكبر من رصيد الطاقة المحددة.");
      return;
    }

    const ticketNo = `TL-${401 + state.tailoringTickets.length + Math.floor(Math.random() * 9)}`;
    let depositEntryNo = "";
    if (deposit > 0) {
      const depEntry = buildTailoringDepositEntryInput({
        date: today,
        ticketNo,
        customerName: custName.trim(),
        depositAmount: deposit,
        paymentMethod: depositMethod,
        cur,
        rate,
      });
      if (depEntry) {
        const posted = submitEntry(depEntry, "post");
        if (!posted.ok) {
          toast("error", posted.errors[0] || "تعذر ترحيل سند العربون.");
          return;
        }
        depositEntryNo = posted.entry?.no ?? "";
      }
    }

    const profileId = makeFashionId("TM");
    const nextRolls = linkedRoll && usedMeters > 0
      ? state.fabricRolls.map((r) =>
          r.id === linkedRoll.id ? { ...r, remainingLength: round2(r.remainingLength - usedMeters) } : r,
        )
      : state.fabricRolls;

    persist({
      ...state,
      fabricRolls: nextRolls,
      measurements:
        ticketKind === "bespoke"
          ? [
              {
                id: profileId,
                customerName: custName.trim(),
                phone: custPhone.trim(),
                garmentType: garment,
                lengthCm: Number(lengthCm) || 0,
                shoulderCm: Number(shoulderCm) || 0,
                sleeveCm: Number(sleeveCm) || 0,
                chestCm: Number(chestCm) || 0,
                neckCm: Number(neckCm) || 0,
                collarType,
                pocketStyle,
                cuffType,
                embroideryNotes: embroideryNotes.trim(),
              },
              ...state.measurements,
            ]
          : state.measurements,
      tailoringTickets: [
        {
          id: makeFashionId("TT"),
          ticketNo,
          ticketKind,
          date: today,
          dueDate: dueDate || today,
          customerName: custName.trim(),
          phone: custPhone.trim(),
          fabricLot: linkedRoll ? `${linkedRoll.name} (${linkedRoll.lotNo})` : (fabricLot.trim() || "—"),
          fabricRollId: linkedRoll?.id,
          fabricMetersUsed: usedMeters > 0 ? usedMeters : undefined,
          garmentType: ticketKind === "alteration" ? `تعديل: ${garment}` : garment,
          tailorName: tailorName.trim(),
          pieceWage: round2(Math.max(0, Number(pieceWage) || 0)),
          totalPrice: total,
          depositPaid: deposit,
          depositEntryNo: depositEntryNo || undefined,
          measurementId: ticketKind === "bespoke" ? profileId : undefined,
          notes: embroideryNotes.trim() || undefined,
          stage: "cut",
          wageSettled: false,
        },
        ...state.tailoringTickets,
      ],
    });
    setCustName("");
    setCustPhone("");
    setTotalPrice("");
    setDepositPaid("");
    setMetersUsed("");
    setEmbroideryNotes("");
    toast("success", `تم إصدار التذكرة ${ticketNo}${depositEntryNo ? ` وترحيل العربون (${depositEntryNo})` : ""}.`);
  };

  const handleStageChange = (t: TailoringJobTicket, stage: TailoringStage) => {
    if (stage === "delivered" && !t.deliveryEntryNo) {
      setDelivering(t);
      return;
    }
    if (stage === "cancelled" && t.depositPaid > 0 && t.stage !== "cancelled") {
      const refund = buildTailoringRefundEntryInput({
        date: today,
        ticketNo: t.ticketNo,
        customerName: t.customerName,
        depositAmount: t.depositPaid,
        paymentMethod: depositMethod,
        cur,
        rate,
      });
      if (refund) {
        const res = submitEntry(refund, "post");
        if (!res.ok) {
          toast("error", res.errors[0] || "تعذر ترحيل رد العربون.");
          return;
        }
        toast("info", `تم إلغاء التذكرة ورد العربون (${res.entry?.no ?? ""}).`);
      }
    }
    persist({
      ...state,
      tailoringTickets: state.tailoringTickets.map((x) => (x.id === t.id ? { ...x, stage } : x)),
    });
  };

  const handleConfirmDelivery = () => {
    if (!delivering) return;
    const balance = computeTicketBalance(delivering.totalPrice, delivering.depositPaid);
    if (deliverMethod === "credit" && balance > 0 && !deliverPartyId) {
      toast("error", "اختر العميل لترحيل المتبقي آجلاً.");
      return;
    }
    const entry = buildTailoringDeliveryEntryInput({
      date: today,
      ticketNo: delivering.ticketNo,
      customerName: delivering.customerName,
      totalPrice: delivering.totalPrice,
      depositPaid: delivering.depositPaid,
      paymentMethod: deliverMethod,
      partyId: deliverMethod === "credit" ? deliverPartyId : undefined,
      cur,
      rate,
    });
    let entryNo = "";
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل قيد التسليم.");
        return;
      }
      entryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      tailoringTickets: state.tailoringTickets.map((x) =>
        x.id === delivering.id ? { ...x, stage: "delivered", deliveryEntryNo: entryNo || undefined } : x,
      ),
    });
    setDelivering(null);
    toast("success", `تم تسليم التذكرة ${delivering.ticketNo} وترحيل الإيراد وتسوية العربون${entryNo ? ` (${entryNo})` : ""}.`);
  };

  const handleSettleTailor = (name: string, count: number, totalWage: number) => {
    const entry = buildTailorWageEntryInput({
      date: today,
      tailorName: name,
      count,
      totalWage,
      paymentMethod: wageMethod,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تصفية الأجور.");
      return;
    }
    persist({
      ...state,
      tailoringTickets: state.tailoringTickets.map((t) =>
        t.tailorName === name && (t.stage === "ready" || t.stage === "delivered") && !t.wageSettled
          ? { ...t, wageSettled: true }
          : t,
      ),
    });
    toast("success", `تم صرف أجور ${name} (${money(totalWage)})${res.entry?.no ? ` — قيد ${res.entry.no}` : ""}.`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="surface-card p-5 xl:col-span-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
              <UserCheck className="h-5 w-5 text-blue-600" />
              إصدار تذكرة عمل وملف قياسات
            </h2>
            <div className="flex rounded-xl border border-line bg-slate-50 p-1 text-xs font-bold">
              <button type="button" onClick={() => setTicketKind("bespoke")} className={`rounded-lg px-3 py-1 ${ticketKind === "bespoke" ? "bg-blue-600 text-white" : "text-muted"}`}>تفصيل جديد</button>
              <button type="button" onClick={() => setTicketKind("alteration")} className={`rounded-lg px-3 py-1 ${ticketKind === "alteration" ? "bg-blue-600 text-white" : "text-muted"}`}>تعديل سريع</button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="اسم الزبون *"><input className={inputCls} value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="الاسم" /></Field>
            <Field label="الجوال"><input className={inputCls} value={custPhone} onChange={(e) => setCustPhone(e.target.value)} placeholder="77..." /></Field>
            <Field label="نوع القطعة">
              <select className={inputCls} value={garment} onChange={(e) => setGarment(e.target.value as TailoringMeasurementProfile["garmentType"])}>
                <option value="ثوب رجالي">ثوب رجالي</option>
                <option value="بدلة">بدلة</option>
                <option value="عباية">عباية</option>
                <option value="فستان">فستان</option>
                <option value="تعديل">تعديل</option>
              </select>
            </Field>
            <Field label="موعد التسليم"><input type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>

            {ticketKind === "bespoke" && (
              <>
                <Field label="الطول (سم)"><input type="number" className={`${inputCls} num`} value={lengthCm} onChange={(e) => setLengthCm(e.target.value)} /></Field>
                <Field label="الكتف (سم)"><input type="number" className={`${inputCls} num`} value={shoulderCm} onChange={(e) => setShoulderCm(e.target.value)} /></Field>
                <Field label="الكم (سم)"><input type="number" className={`${inputCls} num`} value={sleeveCm} onChange={(e) => setSleeveCm(e.target.value)} /></Field>
                <Field label="الصدر (سم)"><input type="number" className={`${inputCls} num`} value={chestCm} onChange={(e) => setChestCm(e.target.value)} /></Field>
                <Field label="الرقبة (سم)"><input type="number" className={`${inputCls} num`} value={neckCm} onChange={(e) => setNeckCm(e.target.value)} /></Field>
                <Field label="الياقة"><input className={inputCls} value={collarType} onChange={(e) => setCollarType(e.target.value)} /></Field>
                <Field label="الجيب"><input className={inputCls} value={pocketStyle} onChange={(e) => setPocketStyle(e.target.value)} /></Field>
                <Field label="الكم / الكبك"><input className={inputCls} value={cuffType} onChange={(e) => setCuffType(e.target.value)} /></Field>
              </>
            )}

            <Field label="ربط بطاقة قماش (اختياري)">
              <select className={inputCls} value={linkedRollId} onChange={(e) => setLinkedRollId(e.target.value)}>
                <option value="">قماش خارجي / حر</option>
                {state.fabricRolls.filter((r) => r.remainingLength > 0).map((r) => (
                  <option key={r.id} value={r.id}>{r.name} ({r.lotNo}) — {r.remainingLength}</option>
                ))}
              </select>
            </Field>
            {linkedRollId ? (
              <Field label="الأمتار المسحوبة"><input type="number" step="0.1" className={`${inputCls} num`} value={metersUsed} onChange={(e) => setMetersUsed(e.target.value)} /></Field>
            ) : (
              <Field label="وصف / لوت القماش"><input className={inputCls} value={fabricLot} onChange={(e) => setFabricLot(e.target.value)} placeholder="قماش العميل" /></Field>
            )}
            <Field label="اسم الخياط *"><input className={inputCls} value={tailorName} onChange={(e) => setTailorName(e.target.value)} placeholder="الخياط المسؤول" /></Field>
            <Field label="أجر القطعة للخياط"><input type="number" min="0" className={`${inputCls} num`} value={pieceWage} onChange={(e) => setPieceWage(e.target.value)} /></Field>
            <Field label="إجمالي الطلب *"><input type="number" min="0" className={`${inputCls} num`} value={totalPrice} onChange={(e) => setTotalPrice(e.target.value)} /></Field>
            <Field label="العربون المدفوع"><input type="number" min="0" className={`${inputCls} num`} value={depositPaid} onChange={(e) => setDepositPaid(e.target.value)} /></Field>
            <Field label="طريقة تحصيل العربون">
              <select className={inputCls} value={depositMethod} onChange={(e) => setDepositMethod(e.target.value as "cash" | "bank")}>
                {cur === "YER" && <option value="cash">نقدي</option>}
                <option value="bank">بنكي / تحويل</option>
              </select>
            </Field>
            <Field label="ملاحظات التطريز / التعديل">
              <input className={inputCls} value={embroideryNotes} onChange={(e) => setEmbroideryNotes(e.target.value)} placeholder="تفاصيل إضافية" />
            </Field>
          </div>
          <Btn variant="primary" onClick={handleCreateTicketAndProfile}>
            <Plus className="h-4 w-4" /> حفظ التذكرة وترحيل العربون
          </Btn>
        </section>

        <section className="surface-card p-5 space-y-3">
          <h2 className="text-base font-extrabold text-navy-900">أجور الخياطين الجاهزة للتصفية</h2>
          <Field label="طريقة صرف الأجر">
            <select className={inputCls} value={wageMethod} onChange={(e) => setWageMethod(e.target.value as "cash" | "bank")}>
              {cur === "YER" && <option value="cash">نقدي (الصندوق)</option>}
              <option value="bank">بنكي / تحويل</option>
            </select>
          </Field>
          {wageSummaries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
              لا توجد قطع جاهزة أو مسلّمة غير مصفاة حالياً.
            </div>
          ) : (
            <div className="space-y-2.5">
              {wageSummaries.map((w) => (
                <div key={w.tailorName} className="rounded-xl border border-line bg-slate-50/80 p-3">
                  <div className="flex items-center justify-between text-sm font-bold text-navy-900">
                    <span>{w.tailorName}</span>
                    <span className="text-emerald-700 num">{money(w.totalWage)}</span>
                  </div>
                  <div className="mt-1 text-xs text-muted">{w.count} قطع مكتملة</div>
                  <Btn variant="success" size="sm" className="mt-2 w-full justify-center" onClick={() => handleSettleTailor(w.tailorName, w.count, w.totalWage)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> تصفية الأجر وترحيل القيد
                  </Btn>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Saved measurements lookup */}
      <section className="surface-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-navy-900">دليل قياسات العملاء الدائم ({state.measurements.length})</h3>
          <input className={`${inputCls} h-9 w-56 text-xs`} placeholder="بحث بالاسم أو الجوال…" value={profileSearch} onChange={(e) => setProfileSearch(e.target.value)} />
        </div>
        {filteredProfiles.length === 0 ? (
          <div className="text-xs text-muted">لا توجد ملفات قياس محفوظة بعد.</div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProfiles.slice(0, 9).map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-navy-900 truncate">{m.customerName}</div>
                  <div className="text-muted num">{m.garmentType} · ط {m.lengthCm} / ك {m.shoulderCm} / كم {m.sleeveCm}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Btn size="sm" variant="secondary" onClick={() => applySavedProfile(m)}>استخدام</Btn>
                  <button type="button" onClick={() => persist({ ...state, measurements: state.measurements.filter((x) => x.id !== m.id) })} aria-label={`حذف قياس ${m.customerName}`}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="surface-card overflow-hidden">
        <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-navy-900">تذاكر العمل ومراحل التفصيل</div>
        {state.tailoringTickets.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">لا توجد تذاكر تفصيل مسجلة بعد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-3">التذكرة</th>
                  <th className="px-4 py-3">الزبون والتسليم</th>
                  <th className="px-4 py-3">الخياط</th>
                  <th className="px-4 py-3">العربون / المتبقي</th>
                  <th className="px-4 py-3">المرحلة</th>
                  <th className="px-4 py-3">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.tailoringTickets.map((t) => {
                  const balance = computeTicketBalance(t.totalPrice, t.depositPaid);
                  return (
                    <tr key={t.id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold">{t.ticketNo}</td>
                      <td className="px-4 py-3 font-bold text-navy-900">
                        {t.customerName}
                        <div className="text-[11px] font-normal text-muted">{t.garmentType} · {t.fabricLot} · تسليم {t.dueDate}</div>
                      </td>
                      <td className="px-4 py-3">{t.tailorName} <div className="text-[11px] text-muted num">أجر: {money(t.pieceWage)}</div></td>
                      <td className="px-4 py-3 text-xs font-bold num">
                        <span className="text-emerald-700">{money(t.depositPaid)}</span> / <span className="text-rose-600">{money(balance)}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="w-36 shrink-0">
                          <select
                            className={`${inputCls} h-9 text-xs font-bold`}
                            value={t.stage}
                            onChange={(e) => handleStageChange(t, e.target.value as TailoringStage)}
                          >
                            {TAILORING_STAGE_ORDER.map((st) => (
                              <option key={st} value={st}>{TAILORING_STAGE_LABELS[st]}</option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <a
                            href={buildTailoringWhatsAppUrl(t, whatsappCountryCode)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                            aria-label={`إشعار واتساب ${t.ticketNo}`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" /> واتساب
                          </a>
                          <Btn size="sm" variant="secondary" onClick={() => setPrintTicket(t)} aria-label={`طباعة تذكرة ${t.ticketNo}`}>
                            <Printer className="h-3.5 w-3.5" />
                          </Btn>
                          <Btn size="sm" variant="ghost" onClick={() => persist({ ...state, tailoringTickets: state.tailoringTickets.filter((x) => x.id !== t.id) })} aria-label={`حذف تذكرة ${t.ticketNo}`}>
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

      {delivering && (
        <Modal
          onClose={() => setDelivering(null)}
          title={`تسليم وتصفية تذكرة ${delivering.ticketNo}`}
          size="sm"
          footer={<><Btn onClick={() => setDelivering(null)}>إلغاء</Btn><Btn variant="success" onClick={handleConfirmDelivery}>تأكيد التسليم وترحيل القيد</Btn></>}
        >
          <div className="space-y-3 text-sm">
            <div className="rounded-xl bg-slate-50 p-3 space-y-1 num">
              <div className="flex justify-between"><span>الإجمالي:</span><strong>{money(delivering.totalPrice)}</strong></div>
              <div className="flex justify-between"><span>العربون المخصوم (2102):</span><strong className="text-emerald-700">{money(delivering.depositPaid)}</strong></div>
              <div className="flex justify-between border-t border-line pt-1 font-extrabold">
                <span>المتبقي للتحصيل:</span>
                <span className="text-blue-700">{money(computeTicketBalance(delivering.totalPrice, delivering.depositPaid))}</span>
              </div>
            </div>
            <PaymentControls method={deliverMethod} setMethod={setDeliverMethod} partyId={deliverPartyId} setPartyId={setDeliverPartyId} customers={customers} cur={cur} />
          </div>
        </Modal>
      )}

      {printTicket && (
        <Modal
          onClose={() => setPrintTicket(null)}
          title={`بطاقة تفصيل — ${printTicket.ticketNo}`}
          size="sm"
          footer={<><Btn onClick={() => setPrintTicket(null)}>إغلاق</Btn><Btn variant="primary" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة</Btn></>}
        >
          <div className="mx-auto max-w-[260px] space-y-2 rounded-xl border-2 border-dashed border-slate-800 bg-white p-4 text-xs text-slate-900">
            <div className="text-center border-b border-slate-300 pb-2">
              <div className="font-black text-sm">{companyName}</div>
              <div className="font-mono font-bold">{printTicket.ticketNo}</div>
            </div>
            <div>العميل: <strong>{printTicket.customerName}</strong> ({printTicket.phone || "—"})</div>
            <div>القطعة: <strong>{printTicket.garmentType}</strong></div>
            <div>القماش: {printTicket.fabricLot}</div>
            <div>الخياط: {printTicket.tailorName} · التسليم: {printTicket.dueDate}</div>
            {printTicket.notes && <div className="rounded bg-amber-50 p-1.5">{printTicket.notes}</div>}
            <div className="border-t border-slate-300 pt-2 space-y-1 num">
              <div className="flex justify-between"><span>الإجمالي:</span><strong>{money(printTicket.totalPrice)}</strong></div>
              <div className="flex justify-between"><span>العربون:</span><span>{money(printTicket.depositPaid)}</span></div>
              <div className="flex justify-between font-black"><span>المتبقي:</span><span>{money(computeTicketBalance(printTicket.totalPrice, printTicket.depositPaid))}</span></div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
