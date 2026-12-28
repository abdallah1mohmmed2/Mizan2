"use client";

import { useMemo, useState } from "react";
import { Beaker, FlaskConical, PackageMinus, Plus, Printer, ShoppingBag, Sparkles, Trash2 } from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  PERFUME_SIZE_PRESETS,
  buildCosmeticSaleEntryInput,
  buildPerfumeBlendSaleEntryInput,
  buildTesterExpenseEntryInput,
  computePerfumeCompoundCost,
  getCosmeticExpiryStatus,
  sortBatchesFEFO,
  type CosmeticBatchItem,
  type FashionPaymentMethod,
  type PerfumeBlendProfile,
  type PerfumeRawMaterial,
} from "@/lib/fashion-ops";
import type { FashionTabProps } from "./FashionOpsManager";
import { PaymentControls, makeFashionId } from "./FashionShared";

export function PerfumesTab({ state, persist, today, cur, rate, customers, companyName, money, submitEntry, toast }: FashionTabProps) {
  const oils = state.perfumeMaterials.filter((m) => m.kind === "oil");
  const alcohols = state.perfumeMaterials.filter((m) => m.kind === "alcohol");
  const bottles = state.perfumeMaterials.filter((m) => m.kind === "bottle");
  const boxes = state.perfumeMaterials.filter((m) => m.kind === "box");

  const [oilId, setOilId] = useState("");
  const [alcoholId, setAlcoholId] = useState("");
  const [bottleId, setBottleId] = useState("");
  const [boxId, setBoxId] = useState("");
  const [sizeMl, setSizeMl] = useState("50");
  const [oilPct, setOilPct] = useState("30");
  const [customerName, setCustomerName] = useState("");
  const [blendName, setBlendName] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [blendMethod, setBlendMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [blendPartyId, setBlendPartyId] = useState("");

  // Raw material add form
  const [matName, setMatName] = useState("");
  const [matKind, setMatKind] = useState<PerfumeRawMaterial["kind"]>("oil");
  const [matQty, setMatQty] = useState("");
  const [matCost, setMatCost] = useState("");

  // Cosmetic batch add & sale
  const [batchName, setBatchName] = useState("");
  const [batchBrand, setBatchBrand] = useState("");
  const [batchShade, setBatchShade] = useState("");
  const [batchCode, setBatchCode] = useState("");
  const [batchExpiry, setBatchExpiry] = useState("");
  const [batchQty, setBatchQty] = useState("");
  const [batchCost, setBatchCost] = useState("");
  const [batchPrice, setBatchPrice] = useState("");

  const [sellBatch, setSellBatch] = useState<CosmeticBatchItem | null>(null);
  const [sellQty, setSellQty] = useState("1");
  const [sellMethod, setSellMethod] = useState<FashionPaymentMethod>(cur === "YER" ? "cash" : "bank");
  const [sellPartyId, setSellPartyId] = useState("");

  const [testerItemId, setTesterItemId] = useState("");
  const [testerNote, setTesterNote] = useState("");
  const [printBlend, setPrintBlend] = useState<PerfumeBlendProfile | null>(null);

  const oil = oils.find((m) => m.id === oilId) ?? oils[0];
  const alcohol = alcohols.find((m) => m.id === alcoholId) ?? alcohols[0];
  const bottle = bottles.find((m) => m.id === bottleId) ?? bottles[0];
  const box = boxes.find((m) => m.id === boxId) ?? boxes[0];

  const oilCostPerMl = oil?.unitCost ?? 0;
  const alcoholCostPerMl = alcohol?.unitCost ?? 0;
  const bottleCost = bottle?.unitCost ?? 0;
  const boxCost = box?.unitCost ?? 0;

  const calc = computePerfumeCompoundCost({
    sizeMl: Number(sizeMl) || 0,
    oilPct: Number(oilPct) || 0,
    oilCostPerMl,
    alcoholCostPerMl,
    bottleCost,
    boxCost,
  });

  const fefoBatches = useMemo(() => sortBatchesFEFO(state.cosmeticBatches), [state.cosmeticBatches]);

  const handleAddMaterial = () => {
    const qty = Number(matQty) || 0;
    const cost = Number(matCost) || 0;
    if (!matName.trim() || qty <= 0) {
      toast("error", "أدخل اسم المادة الخام والكمية.");
      return;
    }
    const unit: "ml" | "pcs" = matKind === "oil" || matKind === "alcohol" ? "ml" : "pcs";
    persist({
      ...state,
      perfumeMaterials: [
        { id: makeFashionId("PM"), name: matName.trim(), kind: matKind, unit, qtyOnHand: round2(qty), unitCost: round2(cost) },
        ...state.perfumeMaterials,
      ],
    });
    setMatName("");
    setMatQty("");
    setMatCost("");
    toast("success", "تمت إضافة المادة الخام.");
  };

  const handleAddBatch = () => {
    const qty = Math.max(0, Math.floor(Number(batchQty) || 0));
    const cost = Number(batchCost) || 0;
    const price = Number(batchPrice) || 0;
    if (!batchName.trim() || !batchExpiry || qty <= 0 || price <= 0) {
      toast("error", "أدخل اسم المنتج وتاريخ الانتهاء والكمية وسعر البيع.");
      return;
    }
    persist({
      ...state,
      cosmeticBatches: [
        {
          id: makeFashionId("CB"),
          name: batchName.trim(),
          brand: batchBrand.trim() || "—",
          shade: batchShade.trim() || "قياسي",
          batchCode: batchCode.trim() || `B-${today.replaceAll("-", "")}`,
          expiryDate: batchExpiry,
          qty,
          unitCost: round2(cost),
          unitPrice: round2(price),
        },
        ...state.cosmeticBatches,
      ],
    });
    setBatchName("");
    setBatchBrand("");
    setBatchShade("");
    setBatchCode("");
    setBatchQty("");
    setBatchCost("");
    setBatchPrice("");
    toast("success", "تمت إضافة دفعة مستحضر التجميل.");
  };

  const handleCompoundAndSave = () => {
    if (!oil || !alcohol || !bottle || !box) {
      toast("error", "أضف زيتاً وكحولاً وزجاجة وعلبة واحدة على الأقل في مخزون المواد الخام أولاً.");
      return;
    }
    if (calc.oilMl <= 0 || (Number(sizeMl) || 0) <= 0) {
      toast("error", "أدخل حجماً ونسبة زيت صحيحة.");
      return;
    }
    if (oil.qtyOnHand < calc.oilMl || alcohol.qtyOnHand < calc.alcoholMl || bottle.qtyOnHand < 1 || box.qtyOnHand < 1) {
      toast("error", "رصيد المواد الخام المختارة غير كافٍ لإتمام التعبئة.");
      return;
    }
    const price = round2(Number(salePrice) || 0);
    if (price <= 0) {
      toast("error", "أدخل سعر بيع التوليفة للزبون.");
      return;
    }
    if (blendMethod === "credit" && !blendPartyId) {
      toast("error", "اختر العميل لبيع الآجل.");
      return;
    }

    const entry = buildPerfumeBlendSaleEntryInput({
      date: today,
      desc: `تركيب وبيع عطر: ${blendName.trim() || "توليفة خاصة"} (${sizeMl} مل) — ${customerName.trim() || "زبون نقدي"}`,
      salePrice: price,
      totalCost: calc.totalCost,
      paymentMethod: blendMethod,
      partyId: blendMethod === "credit" ? blendPartyId : undefined,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل قيد بيع العطر.");
      return;
    }

    const nextMaterials = state.perfumeMaterials.map((m) => {
      if (m.id === oil.id) return { ...m, qtyOnHand: round2(m.qtyOnHand - calc.oilMl) };
      if (m.id === alcohol.id) return { ...m, qtyOnHand: round2(m.qtyOnHand - calc.alcoholMl) };
      if (m.id === bottle.id || m.id === box.id) return { ...m, qtyOnHand: Math.max(0, m.qtyOnHand - 1) };
      return m;
    });
    const created: PerfumeBlendProfile = {
      id: makeFashionId("PB"),
      date: today,
      customerName: customerName.trim() || "زبون نقدي",
      blendName: blendName.trim() || "توليفة خاصة",
      sizeMl: Number(sizeMl) || 50,
      oilPct: Number(oilPct) || 30,
      oilName: oil.name,
      totalCost: calc.totalCost,
      salePrice: price,
      paymentMethod: blendMethod,
      entryNo: res.entry?.no,
    };
    persist({
      ...state,
      perfumeMaterials: nextMaterials,
      perfumeBlends: [created, ...state.perfumeBlends],
    });
    setBlendName("");
    setCustomerName("");
    setSalePrice("");
    toast("success", `تم خصم المكونات وترحيل البيع والتكلفة (${money(price)})${res.entry?.no ? ` — قيد ${res.entry.no}` : ""}.`);
  };

  const handleConfirmSellBatch = () => {
    if (!sellBatch) return;
    const qty = Math.max(1, Math.floor(Number(sellQty) || 1));
    if (qty > sellBatch.qty) {
      toast("error", "الكمية المطلوبة أكبر من الرصيد المتاح.");
      return;
    }
    if (sellMethod === "credit" && !sellPartyId) {
      toast("error", "اختر العميل لبيع الآجل.");
      return;
    }
    const saleAmount = round2(qty * sellBatch.unitPrice);
    const costAmount = round2(qty * sellBatch.unitCost);
    const entry = buildCosmeticSaleEntryInput({
      date: today,
      desc: `بيع مستحضر: ${sellBatch.name} (${sellBatch.shade}) × ${qty}`,
      saleAmount,
      costAmount,
      paymentMethod: sellMethod,
      partyId: sellMethod === "credit" ? sellPartyId : undefined,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل قيد البيع.");
      return;
    }
    persist({
      ...state,
      cosmeticBatches: state.cosmeticBatches.map((b) =>
        b.id === sellBatch.id ? { ...b, qty: Math.max(0, b.qty - qty) } : b,
      ),
    });
    setSellBatch(null);
    toast("success", `تم بيع ${qty} من ${sellBatch.name}${res.entry?.no ? ` (قيد ${res.entry.no})` : ""}.`);
  };

  const handleIssueTester = () => {
    const item = state.cosmeticBatches.find((b) => b.id === (testerItemId || state.cosmeticBatches[0]?.id));
    if (!item || item.qty <= 0) {
      toast("error", "المنتج غير متوفر في المخزون.");
      return;
    }
    const entry = buildTesterExpenseEntryInput({
      date: today,
      itemName: `${item.name} (${item.shade})`,
      costAmount: item.unitCost,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل سند التستر.");
      return;
    }
    persist({
      ...state,
      cosmeticBatches: state.cosmeticBatches.map((b) => (b.id === item.id ? { ...b, qty: b.qty - 1 } : b)),
      testers: [
        {
          id: makeFashionId("TS"),
          date: today,
          itemName: `${item.name} - ${item.shade}`,
          qty: 1,
          costAmount: item.unitCost,
          note: testerNote.trim(),
          entryNo: res.entry?.no,
        },
        ...state.testers,
      ],
    });
    setTesterNote("");
    toast("success", `تم إصدار سند التستر وتحميل ${money(item.unitCost)} كمصروف تسويقي${res.entry?.no ? ` (قيد ${res.entry.no})` : ""}.`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
            <FlaskConical className="h-5 w-5 text-blue-600" />
            تعبئة وتركيب وبيع العطور (بالمل والتولة)
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {PERFUME_SIZE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setSizeMl(String(p.ml))}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                  Number(sizeMl) === p.ml ? "border-blue-600 bg-blue-600 text-white" : "border-line bg-surface text-navy-900 hover:border-blue-300"
                }`}
              >
                {p.label} ({p.ml} مل)
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="الزيت العطري">
              <select className={inputCls} value={oil?.id ?? ""} onChange={(e) => setOilId(e.target.value)}>
                {oils.length === 0 && <option value="">أضف زيتاً أولاً</option>}
                {oils.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.qtyOnHand} مل)</option>)}
              </select>
            </Field>
            <Field label="الكحول">
              <select className={inputCls} value={alcohol?.id ?? ""} onChange={(e) => setAlcoholId(e.target.value)}>
                {alcohols.length === 0 && <option value="">أضف كحولاً أولاً</option>}
                {alcohols.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.qtyOnHand} مل)</option>)}
              </select>
            </Field>
            <Field label="الزجاجة">
              <select className={inputCls} value={bottle?.id ?? ""} onChange={(e) => setBottleId(e.target.value)}>
                {bottles.length === 0 && <option value="">أضف زجاجة أولاً</option>}
                {bottles.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.qtyOnHand})</option>)}
              </select>
            </Field>
            <Field label="علبة التغليف">
              <select className={inputCls} value={box?.id ?? ""} onChange={(e) => setBoxId(e.target.value)}>
                {boxes.length === 0 && <option value="">أضف علبة أولاً</option>}
                {boxes.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.qtyOnHand})</option>)}
              </select>
            </Field>
            <Field label="الحجم (مل)"><input type="number" min="1" className={`${inputCls} num`} value={sizeMl} onChange={(e) => setSizeMl(e.target.value)} /></Field>
            <Field label="نسبة الزيت العطري %"><input type="number" min="1" max="100" className={`${inputCls} num`} value={oilPct} onChange={(e) => setOilPct(e.target.value)} /></Field>
            <Field label="اسم الزبون"><input className={inputCls} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="اختياري" /></Field>
            <Field label="اسم التوليفة"><input className={inputCls} value={blendName} onChange={(e) => setBlendName(e.target.value)} placeholder="مثال: مسك وعود ملكي" /></Field>
            <Field label="سعر البيع للزبون *"><input type="number" min="0" className={`${inputCls} num`} value={salePrice} onChange={(e) => setSalePrice(e.target.value)} placeholder="0" /></Field>
          </div>
          <PaymentControls
            method={blendMethod}
            setMethod={setBlendMethod}
            partyId={blendPartyId}
            setPartyId={setBlendPartyId}
            customers={customers}
            cur={cur}
          />
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-slate-50/80 p-3 text-center text-xs">
            <div><div className="text-muted">الزيت العطري</div><div className="text-sm font-extrabold text-navy-900 num">{calc.oilMl} مل</div></div>
            <div><div className="text-muted">الكحول</div><div className="text-sm font-extrabold text-navy-900 num">{calc.alcoholMl} مل</div></div>
            <div><div className="text-muted">التكلفة الفعلية</div><div className="text-sm font-extrabold text-blue-700 num">{money(calc.totalCost)}</div></div>
          </div>
          <Btn variant="primary" className="w-full justify-center" onClick={handleCompoundAndSave}>
            <Beaker className="h-4 w-4" /> خصم المكونات وترحيل بيع التوليفة
          </Btn>
        </section>

        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-900">
            <PackageMinus className="h-5 w-5 text-amber-600" />
            سند التستر (عينات التجربة — مصروف تسويقي)
          </h2>
          <Field label="العبوة المسحوبة للتجربة">
            <select className={inputCls} value={testerItemId || state.cosmeticBatches[0]?.id || ""} onChange={(e) => setTesterItemId(e.target.value)}>
              {state.cosmeticBatches.length === 0 && <option value="">لا توجد دفعات تجميل</option>}
              {state.cosmeticBatches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.shade}) — تكلفة {money(b.unitCost)} [رصيد {b.qty}]</option>
              ))}
            </select>
          </Field>
          <Field label="ملاحظة">
            <input className={inputCls} value={testerNote} onChange={(e) => setTesterNote(e.target.value)} placeholder="عينة تجربة للزبائن على الكاونتر" />
          </Field>
          <Btn variant="secondary" className="w-full justify-center" onClick={handleIssueTester} disabled={state.cosmeticBatches.length === 0}>
            <Sparkles className="h-4 w-4 text-amber-600" /> تحويل إلى تستر وترحيل قيد التسويق (5205)
          </Btn>
          {state.testers.length > 0 && (
            <div className="space-y-2 border-t border-line pt-3 text-xs">
              {state.testers.map((ts) => (
                <div key={ts.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                  <div>
                    <span className="font-bold text-navy-900">{ts.itemName}</span>
                    {ts.entryNo && <span className="mr-1.5 font-mono text-[10px] text-muted">({ts.entryNo})</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone="amber">{money(ts.costAmount)}</Badge>
                    <button type="button" onClick={() => persist({ ...state, testers: state.testers.filter((x) => x.id !== ts.id) })} aria-label={`حذف تستر ${ts.itemName}`}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Saved customer blends list */}
      <section className="surface-card overflow-hidden">
        <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-navy-900">توليفات العملاء المحفوظة (للتكرار السريع)</div>
        {state.perfumeBlends.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted">لا توجد توليفات محفوظة بعد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-2.5">العميل / التوليفة</th>
                  <th className="px-4 py-2.5">الزيت</th>
                  <th className="px-4 py-2.5">الحجم / التركيز</th>
                  <th className="px-4 py-2.5">التكلفة / البيع</th>
                  <th className="px-4 py-2.5">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.perfumeBlends.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5 font-bold text-navy-900">
                      {b.blendName}
                      <div className="text-[11px] font-normal text-muted">{b.customerName}{b.date ? ` · ${b.date}` : ""}{b.entryNo ? ` · ${b.entryNo}` : ""}</div>
                    </td>
                    <td className="px-4 py-2.5">{b.oilName}</td>
                    <td className="px-4 py-2.5 num">{b.sizeMl} مل ({b.oilPct}%)</td>
                    <td className="px-4 py-2.5 num">
                      <span className="font-bold text-blue-700">{money(b.salePrice)}</span>
                      {b.totalCost !== undefined && <div className="text-[10px] text-muted">تكلفة: {money(b.totalCost)}</div>}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1">
                        <Btn variant="secondary" size="sm" onClick={() => setPrintBlend(b)} aria-label={`طباعة بطاقة ${b.blendName}`}><Printer className="h-3.5 w-3.5" /></Btn>
                        <Btn variant="ghost" size="sm" onClick={() => persist({ ...state, perfumeBlends: state.perfumeBlends.filter((x) => x.id !== b.id) })} aria-label={`حذف ${b.blendName}`}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></Btn>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-navy-900">مخزون الزيوت والكحول والزجاجات</div>
          <div className="grid grid-cols-2 gap-2 border-b border-line bg-slate-50/70 p-3">
            <input className={`${inputCls} h-9 text-xs`} placeholder="اسم المادة *" value={matName} onChange={(e) => setMatName(e.target.value)} />
            <select className={`${inputCls} h-9 text-xs`} value={matKind} onChange={(e) => setMatKind(e.target.value as PerfumeRawMaterial["kind"])}>
              <option value="oil">زيت عطري (مل)</option>
              <option value="alcohol">كحول (مل)</option>
              <option value="bottle">زجاجة (قطعة)</option>
              <option value="box">علبة تغليف (قطعة)</option>
            </select>
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="الكمية *" value={matQty} onChange={(e) => setMatQty(e.target.value)} />
            <div className="flex gap-1.5">
              <input type="number" min="0" className={`${inputCls} h-9 flex-1 text-xs num`} placeholder="تكلفة الوحدة" value={matCost} onChange={(e) => setMatCost(e.target.value)} />
              <Btn variant="success" size="sm" onClick={handleAddMaterial} aria-label="إضافة مادة خام"><Plus className="h-4 w-4" /></Btn>
            </div>
          </div>
          {state.perfumeMaterials.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted">لا توجد مواد خام مضافة بعد.</div>
          ) : (
            <div className="divide-y divide-line">
              {state.perfumeMaterials.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <div className="font-bold text-navy-900">{m.name}</div>
                    <div className="text-[11px] text-muted num">تكلفة الوحدة: {money(m.unitCost)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-blue-700 num">{m.qtyOnHand} {m.unit === "ml" ? "مل" : "قطعة"}</span>
                    <button type="button" onClick={() => persist({ ...state, perfumeMaterials: state.perfumeMaterials.filter((x) => x.id !== m.id) })} aria-label={`حذف ${m.name}`}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-navy-900">مستحضرات التجميل (ترتيب FEFO حسب الانتهاء)</div>
          <div className="grid grid-cols-2 gap-2 border-b border-line bg-slate-50/70 p-3 sm:grid-cols-3">
            <input className={`${inputCls} h-9 text-xs`} placeholder="اسم المنتج *" value={batchName} onChange={(e) => setBatchName(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs`} placeholder="الماركة" value={batchBrand} onChange={(e) => setBatchBrand(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs`} placeholder="الدرجة / Shade" value={batchShade} onChange={(e) => setBatchShade(e.target.value)} />
            <input className={`${inputCls} h-9 text-xs`} placeholder="رقم الدفعة" value={batchCode} onChange={(e) => setBatchCode(e.target.value)} />
            <input type="date" className={`${inputCls} h-9 text-xs`} value={batchExpiry} onChange={(e) => setBatchExpiry(e.target.value)} aria-label="تاريخ انتهاء الدفعة" />
            <input type="number" min="1" className={`${inputCls} h-9 text-xs num`} placeholder="الكمية *" value={batchQty} onChange={(e) => setBatchQty(e.target.value)} />
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="التكلفة" value={batchCost} onChange={(e) => setBatchCost(e.target.value)} />
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="سعر البيع *" value={batchPrice} onChange={(e) => setBatchPrice(e.target.value)} />
            <Btn variant="success" size="sm" onClick={handleAddBatch}><Plus className="h-4 w-4" /> إضافة دفعة</Btn>
          </div>
          {fefoBatches.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted">لا توجد دفعات مستحضرات تجميل مضافة بعد.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                  <tr>
                    <th className="px-4 py-2.5">المنتج / الدرجة</th>
                    <th className="px-4 py-2.5">الانتهاء</th>
                    <th className="px-4 py-2.5">الرصيد</th>
                    <th className="px-4 py-2.5">السعر</th>
                    <th className="px-4 py-2.5">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {fefoBatches.map((b) => {
                    const exp = getCosmeticExpiryStatus(b.expiryDate, today);
                    return (
                      <tr key={b.id}>
                        <td className="px-4 py-2.5 font-bold text-navy-900">
                          {b.name}
                          <div className="text-[11px] font-normal text-muted">{b.brand} · {b.shade} · {b.batchCode}</div>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge tone={exp.status === "expired" ? "red" : exp.status === "soon" ? "amber" : "green"}>
                            {exp.status === "expired" ? `منتهي (${b.expiryDate})` : exp.status === "soon" ? `قريب (${exp.daysLeft} ي)` : b.expiryDate}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 font-bold num">{b.qty}</td>
                        <td className="px-4 py-2.5 font-bold text-blue-700 num">{money(b.unitPrice)}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1">
                            <Btn variant="secondary" size="sm" disabled={b.qty <= 0 || exp.status === "expired"} onClick={() => { setSellBatch(b); setSellQty("1"); }} aria-label={`بيع ${b.name}`}>
                              <ShoppingBag className="h-3.5 w-3.5" />
                            </Btn>
                            <Btn variant="ghost" size="sm" onClick={() => persist({ ...state, cosmeticBatches: state.cosmeticBatches.filter((x) => x.id !== b.id) })} aria-label={`حذف ${b.name}`}>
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
        </div>
      </section>

      {sellBatch && (
        <Modal
          onClose={() => setSellBatch(null)}
          title={`بيع مستحضر — ${sellBatch.name}`}
          size="sm"
          footer={
            <>
              <Btn onClick={() => setSellBatch(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={handleConfirmSellBatch}>تأكيد البيع وترحيل القيد</Btn>
            </>
          }
        >
          <div className="space-y-3">
            <Field label={`الكمية (المتاح ${sellBatch.qty})`}>
              <input type="number" min="1" max={sellBatch.qty} className={`${inputCls} num`} value={sellQty} onChange={(e) => setSellQty(e.target.value)} />
            </Field>
            <PaymentControls method={sellMethod} setMethod={setSellMethod} partyId={sellPartyId} setPartyId={setSellPartyId} customers={customers} cur={cur} />
            <div className="rounded-xl bg-slate-50 p-3 text-sm font-bold text-navy-900 flex justify-between">
              <span>الإجمالي</span>
              <span className="num text-blue-700">{money(round2((Number(sellQty) || 0) * sellBatch.unitPrice))}</span>
            </div>
          </div>
        </Modal>
      )}

      {printBlend && (
        <Modal
          onClose={() => setPrintBlend(null)}
          title="بطاقة توليفة عطر خاصة"
          size="sm"
          footer={<><Btn onClick={() => setPrintBlend(null)}>إغلاق</Btn><Btn variant="primary" onClick={() => printModal(true)}><Printer className="h-4 w-4" /> طباعة</Btn></>}
        >
          <div className="mx-auto max-w-[260px] space-y-2 rounded-xl border-2 border-dashed border-slate-800 bg-white p-4 text-center text-xs text-slate-900">
            <div className="font-black text-sm">{companyName}</div>
            <div className="border-y border-slate-300 py-2">
              <div className="text-sm font-black">{printBlend.blendName}</div>
              <div className="mt-1 text-slate-600">العميل: {printBlend.customerName}</div>
              <div className="text-slate-600">الزيت: {printBlend.oilName}</div>
              <div className="mt-1 font-bold num">{printBlend.sizeMl} مل · تركيز {printBlend.oilPct}%</div>
            </div>
            <div className="text-base font-black text-blue-700 num">{money(printBlend.salePrice)}</div>
          </div>
        </Modal>
      )}
    </div>
  );
}
