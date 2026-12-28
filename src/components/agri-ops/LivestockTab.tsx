"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Gavel,
  MessageCircle,
  Package,
  Plus,
  Printer,
  Scale,
  Tag,
  Trash2,
} from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { CUR_CODES, round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import type { Party } from "@/lib/demo-data";
import {
  buildAuctionSettlementEntryInput,
  buildLivestockLossEntryInput,
  buildLivestockSaleEntryInput,
  computeAuctionSettlement,
  computeCrateCustodyBalance,
  computeLivestockBatchMetrics,
  type AgriAuctionSettlement,
  type AgriOpsState,
  type AnimalTagRecord,
  type CrateCustodyRecord,
  type LivestockBatchRecord,
} from "@/lib/agri-ops";
import { computeAnimalAdg, isWithdrawalActive } from "@/lib/agri-pro-suite";
import { buildWhatsAppUrl } from "@/lib/app-prefs";

const CARD =
  "rounded-3xl border border-line/90 bg-white/95 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

interface Props {
  state: AgriOpsState;
  persist: (next: AgriOpsState) => void;
  today: string;
  companyName?: string;
  cur: CurCode;
  rate: number;
  money: (n: number) => string;
  parties?: Party[];
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function LivestockTab({
  state,
  persist,
  today,
  companyName = "سوق المواشي والدلالة",
  cur,
  rate,
  money,
  parties = [],
  submitEntry,
  toast,
}: Props) {
  // Separate Livestock Trading vs Wholesale Auction & Crate Custody cleanly.
  const [subMode, setSubMode] = useState<"herds" | "auction">("herds");

  // ---------- Batch CRUD ----------
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [bName, setBName] = useState("");
  const [bSpecies, setBSpecies] = useState<LivestockBatchRecord["species"]>("أغنام");
  const [bHeads, setBHeads] = useState("");
  const [bAvgWt, setBAvgWt] = useState("");
  const [bCost, setBCost] = useState("");
  const [bFeed, setBFeed] = useState("");
  const [bVet, setBVet] = useState("");

  // Sale modal-inline state
  const [saleBatchId, setSaleBatchId] = useState<string | null>(null);
  const [saleHeads, setSaleHeads] = useState("1");
  const [saleTotal, setSaleTotal] = useState("");
  const [saleCustomerId, setSaleCustomerId] = useState("");

  // ---------- Ear Tag CRUD ----------
  const [showAddTag, setShowAddTag] = useState(false);
  const [tNo, setTNo] = useState("");
  const [tBatchId, setTBatchId] = useState(state.livestockBatches[0]?.id ?? "");
  const [tBreed, setTBreed] = useState("");
  const [tSex, setTSex] = useState<"ذكر" | "أنثى">("ذكر");
  const [tAge, setTAge] = useState("");
  const [tStartWt, setTStartWt] = useState("");
  const [tCurWt, setTCurWt] = useState("");
  const [tWithdraw, setTWithdraw] = useState("");
  const [tVaccinated, setTVaccinated] = useState(false);

  // ---------- Auction Form (strictly empty initial values — zero fake defaults!) ----------
  const [farmer, setFarmer] = useState("");
  const [supplierPartyId, setSupplierPartyId] = useState("");
  const [crop, setCrop] = useState("");
  const [aucCur, setAucCur] = useState<CurCode>(cur);
  const [gross, setGross] = useState("");
  const [commPct, setCommPct] = useState("");
  const [brokerPct, setBrokerPct] = useState("");
  const [trans, setTrans] = useState("");
  const [fees, setFees] = useState("");
  const [workerTips, setWorkerTips] = useState("");
  const [seasonalOffset, setSeasonalOffset] = useState("");
  const [offsetCustomerId, setOffsetCustomerId] = useState("");

  // ---------- Crate Custody CRUD ----------
  const [showAddCrate, setShowAddCrate] = useState(false);
  const [cParty, setCParty] = useState("");
  const [cType, setCType] = useState<CrateCustodyRecord["crateType"]>("صندوق بلاستيك");
  const [cDelivered, setCDelivered] = useState("");
  const [cDeposit, setCDeposit] = useState("");
  const [crateQtyInputs, setCrateQtyInputs] = useState<Record<string, string>>({});

  const suppliers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "supplier"), [parties]);
  const customers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);

  const auctionPreview = useMemo(
    () =>
      computeAuctionSettlement({
        grossSales: Number(gross) || 0,
        commissionPct: Number(commPct) || 0,
        brokerSharePct: Number(brokerPct) || 0,
        transportAndLoading: Number(trans) || 0,
        marketFees: Number(fees) || 0,
        workerTips: Number(workerTips) || 0,
        seasonalOffset: Number(seasonalOffset) || 0,
      }),
    [gross, commPct, brokerPct, trans, fees, workerTips, seasonalOffset],
  );

  // ---------- Batch Handlers ----------
  const handleAddBatch = () => {
    const heads = Math.max(1, Math.round(Number(bHeads) || 0));
    if (!bName.trim()) {
      toast("error", "أدخل اسم دفعة المواشي.");
      return;
    }
    const nextBatch: LivestockBatchRecord = {
      id: makeId("LV"),
      batchName: bName.trim(),
      species: bSpecies,
      startDate: today,
      headCount: heads,
      birthsCount: 0,
      deathsCount: 0,
      soldCount: 0,
      avgWeightKg: round2(Math.max(0, Number(bAvgWt) || 0)),
      purchaseCostTotal: round2(Math.max(0, Number(bCost) || 0)),
      feedAndGrazingCost: round2(Math.max(0, Number(bFeed) || 0)),
      vetCost: round2(Math.max(0, Number(bVet) || 0)),
    };
    persist({ ...state, livestockBatches: [nextBatch, ...state.livestockBatches] });
    setTBatchId(nextBatch.id);
    setBName("");
    setBHeads("");
    setBAvgWt("");
    setBCost("");
    setBFeed("");
    setBVet("");
    setShowAddBatch(false);
    toast("success", `تم إضافة الدفعة «${nextBatch.batchName}».`);
  };

  const handleBatchBirth = (id: string) => {
    const batch = state.livestockBatches.find((b) => b.id === id);
    if (!batch) return;
    persist({
      ...state,
      livestockBatches: state.livestockBatches.map((b) =>
        b.id === id ? { ...b, birthsCount: b.birthsCount + 1 } : b,
      ),
      livestockEvents: [
        {
          id: makeId("EV"),
          batchId: id,
          date: today,
          kind: "birth" as const,
          qty: 1,
          amount: 0,
          note: `تسجيل مولود جديد في ${batch.batchName}`,
        },
        ...(state.livestockEvents ?? []),
      ].slice(0, 100),
    });
    toast("success", `تم تسجيل مولود جديد في «${batch.batchName}».`);
  };

  const handleBatchDeath = (id: string) => {
    const batch = state.livestockBatches.find((b) => b.id === id);
    if (!batch) return;
    const m = computeLivestockBatchMetrics(batch);
    if (m.actualHeads <= 0) return;
    let entryNo: string | undefined;
    if (m.costPerHead > 0) {
      const lossEntry = buildLivestockLossEntryInput({
        date: today,
        batchName: batch.batchName,
        heads: 1,
        lossAmount: m.costPerHead,
        cur,
        rate,
      });
      if (lossEntry) {
        const res = submitEntry(lossEntry, "post");
        if (!res.ok) {
          toast("error", res.errors[0] || "تعذر ترحيل قيد خسارة النافق.");
          return;
        }
        entryNo = res.entry?.no;
      }
    }
    persist({
      ...state,
      livestockBatches: state.livestockBatches.map((b) =>
        b.id === id ? { ...b, deathsCount: b.deathsCount + 1 } : b,
      ),
      livestockEvents: [
        {
          id: makeId("EV"),
          batchId: id,
          date: today,
          kind: "death" as const,
          qty: 1,
          amount: m.costPerHead,
          note: `تسجيل نافق في ${batch.batchName}`,
          entryNo,
        },
        ...(state.livestockEvents ?? []),
      ].slice(0, 100),
    });
    toast("warn", `تم تسجيل نافق رأس واحد وترحيل قيد الخسارة (${money(m.costPerHead)}).`);
  };

  const handleBatchSale = (id: string) => {
    const batch = state.livestockBatches.find((b) => b.id === id);
    if (!batch) return;
    const m = computeLivestockBatchMetrics(batch);
    const qty = Math.max(1, Math.round(Number(saleHeads) || 1));
    const total = round2(Math.max(0, Number(saleTotal) || 0));
    if (qty > m.actualHeads || total <= 0) {
      toast("error", "تحقق من عدد الرؤوس المتاحة وإجمالي مبلغ البيع.");
      return;
    }
    const costTotal = round2(qty * m.costPerHead);
    const entry = buildLivestockSaleEntryInput({
      date: today,
      batchName: batch.batchName,
      heads: qty,
      saleTotal: total,
      costTotal,
      partyId: saleCustomerId || undefined,
      cur,
      rate,
    });
    let entryNo: string | undefined;
    if (entry) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل قيد بيع المواشي.");
        return;
      }
      entryNo = res.entry?.no;
    }
    persist({
      ...state,
      livestockBatches: state.livestockBatches.map((b) =>
        b.id === id ? { ...b, soldCount: (b.soldCount ?? 0) + qty } : b,
      ),
      livestockEvents: [
        {
          id: makeId("EV"),
          batchId: id,
          date: today,
          kind: "sale" as const,
          qty,
          amount: total,
          note: `بيع ${qty} رأس من ${batch.batchName}`,
          entryNo,
        },
        ...(state.livestockEvents ?? []),
      ].slice(0, 100),
    });
    setSaleBatchId(null);
    setSaleTotal("");
    setSaleHeads("1");
    toast("success", `تم بيع ${qty} رأس من «${batch.batchName}» بمبلغ ${money(total)}.`);
  };

  // ---------- Ear Tag Handlers ----------
  const handleAddTag = () => {
    const batch = state.livestockBatches.find((b) => b.id === tBatchId) ?? state.livestockBatches[0];
    if (!tNo.trim()) {
      toast("error", "أدخل رقم وسم الأذن (Ear Tag).");
      return;
    }
    const tag: AnimalTagRecord = {
      id: makeId("TG"),
      tagNo: tNo.trim().toUpperCase(),
      batchId: batch?.id ?? "",
      species: batch?.species ?? "أبقار",
      breed: tBreed.trim() || "محلي",
      sex: tSex,
      ageMonths: Math.max(0, Number(tAge) || 0),
      startDate: today,
      purchaseWeightKg: round2(Math.max(0, Number(tStartWt) || 0)),
      currentWeightKg: round2(Math.max(0, Number(tCurWt) || Number(tStartWt) || 0)),
      vaccinated: tVaccinated,
      withdrawalUntil: tWithdraw || undefined,
      status: "active",
    };
    persist({ ...state, animalTags: [tag, ...(state.animalTags ?? [])] });
    setTNo("");
    setTBreed("");
    setTAge("");
    setTStartWt("");
    setTCurWt("");
    setTWithdraw("");
    setTVaccinated(false);
    setShowAddTag(false);
    toast("success", `تم تسجيل الرأس رقم الوسم ${tag.tagNo}.`);
  };

  // ---------- Auction Handlers ----------
  const handleSettleAuction = () => {
    const linkedSup = suppliers.find((s) => s.id === supplierPartyId);
    const cleanFarmer = farmer.trim() || linkedSup?.name || "";
    const grossVal = round2(Math.max(0, Number(gross) || 0));
    if (!cleanFarmer || grossVal <= 0) {
      toast("error", "أدخل اسم المزارع وإجمالي مبيعات الحراج.");
      return;
    }
    const transAndMarket =
      round2(Math.max(0, Number(trans) || 0) + Math.max(0, Number(fees) || 0) + Math.max(0, Number(workerTips) || 0));
    const offsetVal = round2(Math.max(0, Number(seasonalOffset) || 0));
    if (offsetVal > 0 && !offsetCustomerId) {
      toast("error", "حدد حساب العميل للمقاصة الموسمية قبل ترحيل القيد.");
      return;
    }

    const entry = buildAuctionSettlementEntryInput({
      date: today,
      farmerName: cleanFarmer,
      grossSales: grossVal,
      commissionAmount: auctionPreview.commissionAmount,
      transportAndMarket: transAndMarket,
      seasonalOffset: offsetVal,
      netFarmerPayout: auctionPreview.netFarmerPayout,
      supplierPartyId: supplierPartyId || undefined,
      customerOffsetPartyId: offsetCustomerId || undefined,
      cur: aucCur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تصفية الحراج.");
      return;
    }
    const rec: AgriAuctionSettlement = {
      id: makeId("AU"),
      date: today,
      farmerName: cleanFarmer,
      supplierPartyId: supplierPartyId || undefined,
      cropDesc: crop.trim() || "مبيعات حراج",
      currency: aucCur,
      grossSales: grossVal,
      commissionPct: Number(commPct) || 0,
      brokerSharePct: Number(brokerPct) || 0,
      transportAndLoading: Number(trans) || 0,
      marketFees: Number(fees) || 0,
      workerTips: Number(workerTips) || 0,
      seasonalOffset: offsetVal,
      commissionAmount: auctionPreview.commissionAmount,
      brokerShareAmount: auctionPreview.brokerShareAmount,
      netFarmerPayout: auctionPreview.netFarmerPayout,
      entryNo: res.entry?.no,
    };
    persist({
      ...state,
      auctionSettlements: [rec, ...state.auctionSettlements],
    });
    setFarmer("");
    setCrop("");
    setGross("");
    setTrans("");
    setFees("");
    setWorkerTips("");
    setSeasonalOffset("");
    toast(
      "success",
      supplierPartyId
        ? `تم إصدار كشف تصفية المزارع ${cleanFarmer} (الصافي: ${money(rec.netFarmerPayout)} على ذمة المورد 2101).`
        : `تم إصدار كشف تصفية المزارع ${cleanFarmer} (صرف نقدي فوري: ${money(rec.netFarmerPayout)}).`,
    );
  };

  // ---------- Crate Custody Handlers ----------
  const handleAddCrateParty = () => {
    const qty = Math.max(0, Math.round(Number(cDelivered) || 0));
    if (!cParty.trim() || qty <= 0) {
      toast("error", "أدخل اسم الطرف وعدد الصناديق المسلمة.");
      return;
    }
    const rec: CrateCustodyRecord = {
      id: makeId("CC"),
      partyName: cParty.trim(),
      crateType: cType,
      delivered: qty,
      returned: 0,
      damaged: 0,
      depositPerCrate: round2(Math.max(0, Number(cDeposit) || 0)),
    };
    persist({
      ...state,
      crateCustody: [rec, ...state.crateCustody],
      crateMovements: [
        {
          id: makeId("CM"),
          custodyId: rec.id,
          date: today,
          kind: "deliver" as const,
          qty,
          depositDelta: round2(qty * rec.depositPerCrate),
          note: `تسليم ${qty} ${rec.crateType} إلى ${rec.partyName}`,
        },
        ...(state.crateMovements ?? []),
      ].slice(0, 100),
    });
    setCParty("");
    setCDelivered("");
    setCDeposit("");
    setShowAddCrate(false);
    toast("success", `تم تسجيل عهدة ${qty} ${rec.crateType} للطرف ${rec.partyName}.`);
  };

  const handleCrateMove = (id: string, kind: "deliver" | "return" | "damage") => {
    const rec = state.crateCustody.find((c) => c.id === id);
    if (!rec) return;
    const qty = Math.max(1, Math.round(Number(crateQtyInputs[id] ?? 1) || 1));
    const bal = computeCrateCustodyBalance(rec);
    if ((kind === "return" || kind === "damage") && qty > bal.outstanding) {
      toast("error", `الكمية (${qty}) تتجاوز العهدة المتبقية (${bal.outstanding}).`);
      return;
    }
    persist({
      ...state,
      crateCustody: state.crateCustody.map((c) => {
        if (c.id !== id) return c;
        if (kind === "deliver") return { ...c, delivered: c.delivered + qty };
        if (kind === "return") return { ...c, returned: c.returned + qty };
        return { ...c, damaged: (c.damaged ?? 0) + qty };
      }),
      crateMovements: [
        {
          id: makeId("CM"),
          custodyId: id,
          date: today,
          kind,
          qty,
          depositDelta: kind === "deliver" ? round2(qty * rec.depositPerCrate) : -round2(qty * rec.depositPerCrate),
          note: `${kind === "deliver" ? "تسليم إضافي" : kind === "return" ? "استرجاع" : "تالف/مفقود"} ${qty} ${rec.crateType}`,
        },
        ...(state.crateMovements ?? []),
      ].slice(0, 100),
    });
    setCrateQtyInputs((p) => ({ ...p, [id]: "" }));
    toast("success", `تم تحديث عهدة ${rec.partyName}.`);
  };

  return (
    <div className="space-y-6">
      {/* Clean separation between Livestock Trading and Wholesale Auction Market */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubMode("herds")}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition ${
            subMode === "herds"
              ? "bg-emerald-600 text-white shadow-sm"
              : "border border-line bg-white text-ink hover:border-emerald-300"
          }`}
        >
          <Scale className="h-4 w-4" /> تجارة المواشي والقطعان ووسوم الأذن
        </button>
        <button
          type="button"
          onClick={() => setSubMode("auction")}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition ${
            subMode === "auction"
              ? "bg-blue-600 text-white shadow-sm"
              : "border border-line bg-white text-ink hover:border-blue-300"
          }`}
        >
          <Gavel className="h-4 w-4" /> سوق الحراج والدلالة وعهدة الصناديق
        </button>
      </div>

      {/* Mode 1: Herds & Ear Tags */}
      {subMode === "herds" && (
        <div className="space-y-6">
          <section className={`${CARD} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                <Scale className="h-4 w-4 text-emerald-600" /> دفعات وتسمين المواشي (التكلفة الفعلية للرأس)
              </div>
              <Btn variant="primary" size="sm" onClick={() => setShowAddBatch((v) => !v)}>
                <Plus className="h-3.5 w-3.5" /> إضافة دفعة
              </Btn>
            </div>

            {showAddBatch && (
              <div className="space-y-3 border-b border-line bg-emerald-50/40 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="اسم الدفعة *"><input className={inputCls} value={bName} onChange={(e) => setBName(e.target.value)} placeholder="مثال: دفعة عجول تسمين #1" /></Field>
                  <Field label="النوع">
                    <select className={inputCls} value={bSpecies} onChange={(e) => setBSpecies(e.target.value as LivestockBatchRecord["species"])}>
                      <option value="أغنام">أغنام</option>
                      <option value="أبقار">أبقار</option>
                      <option value="إبل">إبل</option>
                    </select>
                  </Field>
                  <Field label="عدد الرؤوس *"><input type="number" className={inputCls} value={bHeads} onChange={(e) => setBHeads(e.target.value)} /></Field>
                  <Field label="متوسط الوزن (كجم)"><input type="number" className={inputCls} value={bAvgWt} onChange={(e) => setBAvgWt(e.target.value)} /></Field>
                  <Field label="تكلفة الشراء الإجمالية"><input type="number" className={inputCls} value={bCost} onChange={(e) => setBCost(e.target.value)} /></Field>
                  <Field label="تكلفة العلف والرعاية"><input type="number" className={inputCls} value={bFeed} onChange={(e) => setBFeed(e.target.value)} /></Field>
                  <Field label="تكلفة البيطري والتحصين"><input type="number" className={inputCls} value={bVet} onChange={(e) => setBVet(e.target.value)} /></Field>
                </div>
                <div className="flex gap-2">
                  <Btn variant="success" size="sm" onClick={handleAddBatch}>حفظ الدفعة</Btn>
                  <Btn variant="ghost" size="sm" onClick={() => setShowAddBatch(false)}>إلغاء</Btn>
                </div>
              </div>
            )}

            {state.livestockBatches.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted">
                لا توجد دفعات مواشي مسجلة. اضغط «إضافة دفعة» لتتبع تكلفة الرأس والمواليد والنافق والمبيعات.
              </div>
            ) : (
              <div className="divide-y divide-line">
                {state.livestockBatches.map((b) => {
                  const m = computeLivestockBatchMetrics(b);
                  return (
                    <div key={b.id} className="space-y-2.5 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-extrabold text-ink">{b.batchName} ({b.species})</div>
                        <Badge tone="blue">{m.actualHeads} رأس فعلي · متوسط {b.avgWeightKg} كجم</Badge>
                      </div>
                      <div className="text-muted">
                        مواليد: {b.birthsCount} · نافق: {b.deathsCount} · مباع: {b.soldCount ?? 0} · التكلفة الإجمالية: {money(m.totalCost)}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-emerald-700">تكلفة الرأس الواحد: {money(m.costPerHead)}</span>
                        <div className="flex flex-wrap gap-1.5">
                          <Btn variant="secondary" size="sm" onClick={() => handleBatchBirth(b.id)}>+ مولود</Btn>
                          <Btn variant="ghost" size="sm" onClick={() => handleBatchDeath(b.id)}>+ نافق (بقيد خسارة)</Btn>
                          <Btn variant="outline" size="sm" onClick={() => setSaleBatchId(saleBatchId === b.id ? null : b.id)}>بيع رؤوس</Btn>
                        </div>
                      </div>
                      {saleBatchId === b.id && (
                        <div className="grid grid-cols-1 gap-2 rounded-xl border border-blue-200 bg-blue-50/40 p-3 sm:grid-cols-4">
                          <Field label="عدد الرؤوس المباعة"><input type="number" className={inputCls} value={saleHeads} onChange={(e) => setSaleHeads(e.target.value)} /></Field>
                          <Field label="إجمالي البيع"><input type="number" className={inputCls} value={saleTotal} onChange={(e) => setSaleTotal(e.target.value)} /></Field>
                          <Field label="العميل (آجل اختياري)">
                            <select className={inputCls} value={saleCustomerId} onChange={(e) => setSaleCustomerId(e.target.value)}>
                              <option value="">نقدي (1101)</option>
                              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                          </Field>
                          <div className="flex items-end">
                            <Btn variant="primary" size="sm" className="w-full" onClick={() => handleBatchSale(b.id)}>ترحيل البيع</Btn>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Individual Ear Tag Tracking */}
          <section className={`${CARD} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                <Tag className="h-4 w-4 text-blue-600" /> سجل الرؤوس الفردي (وسم الأذن Ear Tag ومعدل النمو ADG)
              </div>
              <Btn variant="outline" size="sm" onClick={() => setShowAddTag((v) => !v)}>
                <Plus className="h-3.5 w-3.5" /> إضافة وسم أذن
              </Btn>
            </div>
            {showAddTag && (
              <div className="space-y-3 border-b border-line bg-blue-50/40 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="رقم الوسم (Ear Tag) *"><input className={inputCls} value={tNo} onChange={(e) => setTNo(e.target.value)} placeholder="TAG-001" /></Field>
                  <Field label="الدفعة">
                    <select className={inputCls} value={tBatchId} onChange={(e) => setTBatchId(e.target.value)}>
                      <option value="">مستقل</option>
                      {state.livestockBatches.map((b) => <option key={b.id} value={b.id}>{b.batchName}</option>)}
                    </select>
                  </Field>
                  <Field label="السلالة"><input className={inputCls} value={tBreed} onChange={(e) => setTBreed(e.target.value)} placeholder="نجدي / نعيمي / هولشتاين" /></Field>
                  <Field label="الجنس / العمر (شهور)">
                    <div className="flex gap-2">
                      <select className={inputCls} value={tSex} onChange={(e) => setTSex(e.target.value as "ذكر" | "أنثى")}>
                        <option value="ذكر">ذكر</option>
                        <option value="أنثى">أنثى</option>
                      </select>
                      <input type="number" className="h-10 w-20 rounded-lg border border-line bg-surface px-2 text-xs font-bold" value={tAge} onChange={(e) => setTAge(e.target.value)} placeholder="شهر" />
                    </div>
                  </Field>
                  <Field label="وزن الشراء (كجم)"><input type="number" className={inputCls} value={tStartWt} onChange={(e) => setTStartWt(e.target.value)} /></Field>
                  <Field label="الوزن الحالي (كجم)"><input type="number" className={inputCls} value={tCurWt} onChange={(e) => setTCurWt(e.target.value)} /></Field>
                  <Field label="فترة سحب العلاج حتى"><input type="date" className={inputCls} value={tWithdraw} onChange={(e) => setTWithdraw(e.target.value)} /></Field>
                  <label className="mt-6 flex items-center gap-2 text-xs font-bold text-ink">
                    <input type="checkbox" checked={tVaccinated} onChange={(e) => setTVaccinated(e.target.checked)} />
                    محصّن
                  </label>
                </div>
                <Btn variant="success" size="sm" onClick={handleAddTag}>حفظ الوسم</Btn>
              </div>
            )}
            {(state.animalTags ?? []).length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">لا توجد وسوم أذن فردية مسجلة.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 font-bold text-muted">
                    <tr>
                      <th className="px-3 py-2">الوسم</th>
                      <th className="px-3 py-2">النوع / السلالة</th>
                      <th className="px-3 py-2">الشراء ← الحالي</th>
                      <th className="px-3 py-2">الزيادة ADG</th>
                      <th className="px-3 py-2">الصحة والسحب</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {(state.animalTags ?? []).map((t) => {
                      const adg = computeAnimalAdg({
                        startDate: t.startDate,
                        asOfDate: today,
                        purchaseWeightKg: t.purchaseWeightKg,
                        currentWeightKg: t.currentWeightKg,
                      });
                      const blocked = isWithdrawalActive(t.withdrawalUntil, today);
                      return (
                        <tr key={t.id}>
                          <td className="px-3 py-2 font-mono font-extrabold text-blue-700">{t.tagNo}</td>
                          <td className="px-3 py-2">{t.species} · {t.breed} ({t.sex}, {t.ageMonths}ش)</td>
                          <td className="px-3 py-2">{t.purchaseWeightKg} ← <strong>{t.currentWeightKg} كجم</strong></td>
                          <td className="px-3 py-2 font-bold text-emerald-700">{adg.adgKgPerDay} كجم/يوم</td>
                          <td className="px-3 py-2">
                            {blocked ? (
                              <Badge tone="red"><AlertTriangle className="inline h-3 w-3" /> سحب حتى {t.withdrawalUntil}</Badge>
                            ) : t.vaccinated ? (
                              <Badge tone="green">محصّن</Badge>
                            ) : (
                              <Badge tone="gray">عادي</Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Mode 2: Auction Settlements & Crate Custody */}
      {subMode === "auction" && (
        <div className="space-y-6">
          <section className={`${CARD} p-5`}>
            <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
              <Gavel className="h-5 w-5 text-blue-600" />
              تصفية الحراج والدلالة اليومية للمزارعين (آجل على المورد 2101 أو صرف نقدي فوري)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="طريقة صرف صافي المزارع">
                <select className={inputCls} value={supplierPartyId} onChange={(e) => setSupplierPartyId(e.target.value)}>
                  <option value="">صرف نقدي فوري للمزارع (1101)</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} (آجل 2101)</option>)}
                </select>
              </Field>
              <Field label="اسم المزارع *"><input className={inputCls} value={farmer} onChange={(e) => setFarmer(e.target.value)} placeholder="الاسم" /></Field>
              <Field label="وصف المحصول / البيعة"><input className={inputCls} value={crop} onChange={(e) => setCrop(e.target.value)} placeholder="مثال: سلال خضار أو رؤوس" /></Field>
              <Field label="العملة">
                <select className={inputCls} value={aucCur} onChange={(e) => setAucCur(e.target.value as CurCode)}>
                  {CUR_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="إجمالي مبيعات الحراج *"><input type="number" className={inputCls} value={gross} onChange={(e) => setGross(e.target.value)} placeholder="0" /></Field>
              <Field label="نسبة الدلالة %"><input type="number" className={inputCls} value={commPct} onChange={(e) => setCommPct(e.target.value)} placeholder="0" /></Field>
              <Field label="حصة الدلال من العمولة %"><input type="number" className={inputCls} value={brokerPct} onChange={(e) => setBrokerPct(e.target.value)} placeholder="اختياري" /></Field>
              <Field label="أجور النقل والتحميلة"><input type="number" className={inputCls} value={trans} onChange={(e) => setTrans(e.target.value)} placeholder="0" /></Field>
              <Field label="رسوم السوق"><input type="number" className={inputCls} value={fees} onChange={(e) => setFees(e.target.value)} placeholder="0" /></Field>
              <Field label="أجور الشيالين والحراس"><input type="number" className={inputCls} value={workerTips} onChange={(e) => setWorkerTips(e.target.value)} placeholder="0" /></Field>
              <Field label="مقاصة دين موسمي / سلفة"><input type="number" className={inputCls} value={seasonalOffset} onChange={(e) => setSeasonalOffset(e.target.value)} placeholder="0" /></Field>
              <Field label="حساب العميل للمقاصة (1121)">
                <select className={inputCls} value={offsetCustomerId} onChange={(e) => setOffsetCustomerId(e.target.value)}>
                  <option value="">بدون ربط عميل محدد</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-line bg-slate-50/80 p-3 text-xs sm:grid-cols-4">
              <div><span className="text-muted">عمولة الدلالة:</span><div className="num font-extrabold">{money(auctionPreview.commissionAmount)}</div></div>
              <div><span className="text-muted">حصة الدلال / المحل:</span><div className="num font-bold">{money(auctionPreview.brokerShareAmount)} / {money(auctionPreview.houseCommissionAmount)}</div></div>
              <div><span className="text-muted">إجمالي الاستقطاعات:</span><div className="num font-bold text-rose-700">{money(auctionPreview.totalDeductions)}</div></div>
              <div><span className="text-muted">صافي مستحق المزارع:</span><div className="num text-sm font-extrabold text-emerald-700">{money(auctionPreview.netFarmerPayout)}</div></div>
            </div>
            <Btn variant="success" className="mt-3" onClick={handleSettleAuction}>إصدار كشف التصفية وترحيل القيد</Btn>
          </section>

          {/* Settlement History with Print & WhatsApp */}
          {state.auctionSettlements.length > 0 && (
            <section className={`${CARD} overflow-hidden`}>
              <div className="flex items-center justify-between border-b border-line px-5 py-3 text-sm font-extrabold text-ink">
                <span>سجل تصفيات الحراج ({state.auctionSettlements.length})</span>
                <Btn variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> طباعة</Btn>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 font-bold text-muted">
                    <tr>
                      <th className="px-3 py-2">التاريخ</th>
                      <th className="px-3 py-2">المزارع</th>
                      <th className="px-3 py-2">المحصول</th>
                      <th className="px-3 py-2">الإجمالي</th>
                      <th className="px-3 py-2">العمولة</th>
                      <th className="px-3 py-2">المقاصة</th>
                      <th className="px-3 py-2">الصافي</th>
                      <th className="px-3 py-2">واتساب</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {state.auctionSettlements.map((s) => {
                      const waMsg = `كشف تصفية حراج — ${companyName}\nالمزارع: ${s.farmerName}\nالتاريخ: ${s.date}\nالإجمالي: ${s.grossSales} ${s.currency ?? cur}\nالعمولة: ${s.commissionAmount}\nالمقاصة: ${s.seasonalOffset ?? 0}\nالصافي المستحق: ${s.netFarmerPayout} ${s.currency ?? cur}`;
                      return (
                        <tr key={s.id}>
                          <td className="px-3 py-2 font-mono">{s.date}</td>
                          <td className="px-3 py-2 font-bold">{s.farmerName}</td>
                          <td className="px-3 py-2">{s.cropDesc}</td>
                          <td className="px-3 py-2 num">{money(s.grossSales)}</td>
                          <td className="px-3 py-2 num">{money(s.commissionAmount)}</td>
                          <td className="px-3 py-2 num">{money(s.seasonalOffset ?? 0)}</td>
                          <td className="px-3 py-2 num font-extrabold text-emerald-700">{money(s.netFarmerPayout)}</td>
                          <td className="px-3 py-2">
                            <a href={buildWhatsAppUrl("", waMsg)} target="_blank" rel="noreferrer" className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700">
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Crate Custody Management */}
          <section className={`${CARD} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                <Package className="h-4 w-4 text-amber-600" /> عهدة الصناديق والسلال الفارغة والتأمين المالي
              </div>
              <Btn variant="primary" size="sm" onClick={() => setShowAddCrate((v) => !v)}>
                <Plus className="h-3.5 w-3.5" /> تسجيل عهدة جديدة
              </Btn>
            </div>
            {showAddCrate && (
              <div className="grid grid-cols-1 gap-3 border-b border-line bg-amber-50/40 p-4 sm:grid-cols-5">
                <Field label="اسم الطرف *"><input className={inputCls} value={cParty} onChange={(e) => setCParty(e.target.value)} /></Field>
                <Field label="نوع العبوة">
                  <select className={inputCls} value={cType} onChange={(e) => setCType(e.target.value as CrateCustodyRecord["crateType"])}>
                    <option value="صندوق بلاستيك">صندوق بلاستيك</option>
                    <option value="صندوق خشبي">صندوق خشبي</option>
                    <option value="سلة">سلة</option>
                  </select>
                </Field>
                <Field label="العدد المسلّم *"><input type="number" className={inputCls} value={cDelivered} onChange={(e) => setCDelivered(e.target.value)} /></Field>
                <Field label="تأمين الصندوق الواحد"><input type="number" className={inputCls} value={cDeposit} onChange={(e) => setCDeposit(e.target.value)} /></Field>
                <div className="flex items-end"><Btn variant="success" size="sm" className="w-full" onClick={handleAddCrateParty}>حفظ العهدة</Btn></div>
              </div>
            )}
            {state.crateCustody.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">لا توجد عهد صناديق مسجلة.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50/80 font-bold text-muted">
                    <tr>
                      <th className="px-3 py-2.5">الطرف</th>
                      <th className="px-3 py-2.5">النوع</th>
                      <th className="px-3 py-2.5">المسلم / المرتجع / التالف</th>
                      <th className="px-3 py-2.5">المتبقي</th>
                      <th className="px-3 py-2.5">التأمين المحتجز</th>
                      <th className="px-3 py-2.5">حركة جديدة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {state.crateCustody.map((c) => {
                      const bal = computeCrateCustodyBalance(c);
                      return (
                        <tr key={c.id}>
                          <td className="px-3 py-2.5 font-bold text-ink">{c.partyName}</td>
                          <td className="px-3 py-2.5">{c.crateType}</td>
                          <td className="px-3 py-2.5">{c.delivered} / {c.returned} / {c.damaged ?? 0}</td>
                          <td className="px-3 py-2.5"><Badge tone={bal.outstanding > 0 ? "amber" : "green"}>{bal.outstanding} صندوق</Badge></td>
                          <td className="px-3 py-2.5 font-bold text-blue-700">{money(bal.depositHeld)}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <input
                                type="number"
                                className="h-7 w-14 rounded border border-line px-1.5 text-xs"
                                placeholder="1"
                                value={crateQtyInputs[c.id] ?? ""}
                                onChange={(e) => setCrateQtyInputs((p) => ({ ...p, [c.id]: e.target.value }))}
                              />
                              <Btn variant="outline" size="sm" onClick={() => handleCrateMove(c.id, "deliver")}>تسليم</Btn>
                              <Btn variant="success" size="sm" onClick={() => handleCrateMove(c.id, "return")}>رجوع</Btn>
                              <Btn variant="danger" size="sm" onClick={() => handleCrateMove(c.id, "damage")}>تالف</Btn>
                              <button
                                type="button"
                                onClick={() => persist({ ...state, crateCustody: state.crateCustody.filter((x) => x.id !== c.id) })}
                                aria-label={`حذف عهدة ${c.partyName}`}
                                className="rounded p-1 text-muted hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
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
        </div>
      )}
    </div>
  );
}
