"use client";

import { useMemo, useState } from "react";
import { Cpu, FileSpreadsheet, Repeat, ShieldCheck, Smartphone, Wrench, Zap } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  REPAIR_STAGE_LABELS,
  buildMobileTradeInEntryInput,
  buildRepairEntryInput,
  computeAirtimeSale,
  computeMobileTradeIn,
  computePcBuildTotal,
  computeRepairBilling,
  validateImei,
  type RepairStage,
  type TechOpsState,
} from "@/lib/tech-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const KPI = "rounded-2xl border border-line/90 bg-white/90 p-4 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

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

export function MobileTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [tiNewPrice, setTiNewPrice] = useState("520000");
  const [tiUsedModel, setTiUsedModel] = useState("iPhone 12 Pro مستعمل");
  const [tiUsedImei, setTiUsedImei] = useState("352211009988776");
  const [tiUsedVal, setTiUsedVal] = useState("180000");
  const [tiSeller, setTiSeller] = useState("عبدالله القاسمي");
  const [tiSellerId, setTiSellerId] = useState("0101004422");
  const [tiSellerPhone, setTiSellerPhone] = useState("777332211");

  const [simId, setSimId] = useState(state.sims[0]?.id ?? "");
  const [topupAmt, setTopupAmt] = useState("5000");

  const selectedSim = state.sims.find((s) => s.id === simId) ?? state.sims[0];
  const tradeInPreview = useMemo(
    () =>
      computeMobileTradeIn({
        newDevicePrice: Number(tiNewPrice) || 0,
        usedDeviceValue: Number(tiUsedVal) || 0,
        sellerName: tiSeller,
        sellerIdNo: tiSellerId,
      }),
    [tiNewPrice, tiUsedVal, tiSeller, tiSellerId],
  );

  const handleTradeIn = () => {
    if (!validateImei(tiUsedImei)) {
      toast("error", "رقم الـ IMEI إلزامي ويجب أن يتكون من 8 إلى 17 رقماً.");
      return;
    }
    if (!tradeInPreview.ok) {
      toast("error", tradeInPreview.error || "بيانات البائع غير مكتملة.");
      return;
    }
    const entry = buildMobileTradeInEntryInput({
      date: today,
      desc: `استبدال جهاز (${tiUsedModel} — IMEI: ${tiUsedImei})`,
      newPrice: Number(tiNewPrice) || 0,
      usedValue: Number(tiUsedVal) || 0,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل القيد.");
      return;
    }
    persist({
      ...state,
      devices: [
        {
          id: makeId("MD"),
          kind: "device",
          model: tiUsedModel.trim() || "جهاز مستعمل",
          imeiOrBarcode: tiUsedImei.trim(),
          condition: "used",
          warrantyLabel: "3 أيام فحص",
          price: Number(tiUsedVal) || 0,
          qty: 1,
          sellerName: tiSeller.trim(),
          sellerIdNo: tiSellerId.trim(),
          sellerPhone: tiSellerPhone.trim(),
        },
        ...state.devices,
      ],
    });
    toast("success", `تم الاستبدال وحفظ بيانات بائع المستعمل قانونياً${res.entry?.no ? ` (قيد ${res.entry.no})` : ""}.`);
  };

  const handleTopup = () => {
    if (!selectedSim) return;
    const amt = Number(topupAmt) || 0;
    if (amt <= 0 || amt > selectedSim.balance) {
      toast("error", "المبلغ غير صالح أو أكبر من رصيد الشريحة.");
      return;
    }
    const calc = computeAirtimeSale(amt, selectedSim.commissionPct);
    persist({
      ...state,
      sims: state.sims.map((s) => (s.id === selectedSim.id ? { ...s, balance: round2(s.balance - calc.deductedFromSim) } : s)),
    });
    toast("success", `تم شحن ${money(amt)} عبر ${selectedSim.carrier} (عمولتك: ${money(calc.commissionEarned)}).`);
  };

  const handleSettleRepair = (id: string) => {
    const t = state.repairs.find((r) => r.id === id);
    if (!t) return;
    const bill = computeRepairBilling({ partsCost: t.partsCost, laborFee: t.laborFee, techCommissionPct: t.techCommissionPct });
    const entry = buildRepairEntryInput({ date: today, desc: `صيانة ${t.ticketNo} - ${t.deviceModel}`, total: bill.total, techShare: bill.techShare, cur, rate });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل فاتورة الصيانة.");
      return;
    }
    persist({
      ...state,
      repairs: state.repairs.map((r) => (r.id === id ? { ...r, stage: "delivered" } : r)),
    });
    toast("success", `تم تسليم الجهاز وترحيل ${money(bill.total)} (حصة الفني: ${money(bill.techShare)}).`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {state.sims.map((s) => (
          <div key={s.id} className={KPI}>
            <div className="flex items-center justify-between text-xs font-bold text-muted">
              <span>{s.carrier}</span>
              <Badge tone="blue">عمولة {s.commissionPct}%</Badge>
            </div>
            <div className="mt-1 text-xl font-extrabold text-ink">{money(s.balance)}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className={`${CARD} p-5 xl:col-span-2`}>
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Repeat className="h-5 w-5 text-blue-600" />
            استبدال الأجهزة المستعملة (Trade-in) وتوثيق بيانات البائع
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="سعر الجهاز الجديد"><input type="number" className={inputCls} value={tiNewPrice} onChange={(e) => setTiNewPrice(e.target.value)} /></Field>
            <Field label="الجهاز المستعمل"><input className={inputCls} value={tiUsedModel} onChange={(e) => setTiUsedModel(e.target.value)} /></Field>
            <Field label="رقم IMEI (إجباري)"><input className={inputCls} value={tiUsedImei} onChange={(e) => setTiUsedImei(e.target.value)} /></Field>
            <Field label="تقييم الجهاز المستعمل"><input type="number" className={inputCls} value={tiUsedVal} onChange={(e) => setTiUsedVal(e.target.value)} /></Field>
            <Field label="اسم البائع (قانوني)"><input className={inputCls} value={tiSeller} onChange={(e) => setTiSeller(e.target.value)} /></Field>
            <Field label="رقم الهوية الوطنية"><input className={inputCls} value={tiSellerId} onChange={(e) => setTiSellerId(e.target.value)} /></Field>
            <Field label="رقم جوال البائع"><input className={inputCls} value={tiSellerPhone} onChange={(e) => setTiSellerPhone(e.target.value)} /></Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-slate-50/80 p-3">
            <div className="text-sm font-extrabold text-ink">
              الفرق المستحق على العميل: <span className="text-emerald-700">{money(tradeInPreview.netPayable)}</span>
            </div>
            <Btn variant="success" size="sm" onClick={handleTradeIn}>
              <ShieldCheck className="h-4 w-4" /> إتمام الاستبدال وتوثيق السيريال
            </Btn>
          </div>
        </section>

        <section className={`${CARD} p-5`}>
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Zap className="h-5 w-5 text-amber-500" />
            شحن فوري وباقات (شرائح الرصيد)
          </h2>
          <div className="space-y-3">
            <Field label="الشبكة / الشريحة">
              <select className={inputCls} value={simId} onChange={(e) => setSimId(e.target.value)}>
                {state.sims.map((s) => (
                  <option key={s.id} value={s.id}>{s.carrier} — المتاح {money(s.balance)}</option>
                ))}
              </select>
            </Field>
            <Field label="مبلغ الشحن / الباقة">
              <input type="number" className={inputCls} value={topupAmt} onChange={(e) => setTopupAmt(e.target.value)} />
            </Field>
            {selectedSim && (
              <div className="rounded-xl bg-amber-50/80 px-3 py-2 text-xs font-bold text-amber-800">
                العمولة المكتسبة: {money(computeAirtimeSale(Number(topupAmt) || 0, selectedSim.commissionPct).commissionEarned)}
              </div>
            )}
            <Btn variant="primary" className="w-full" onClick={handleTopup}>تنفيذ الشحن وخصم الرصيد</Btn>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className={`${CARD} overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4 text-sm font-extrabold text-ink">
            <Smartphone className="h-4 w-4 text-blue-600" /> المخزون المفصول (أجهزة بالسيريال / إكسسوارات بالباركود)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50/80 text-xs font-bold text-muted">
                <tr>
                  <th className="px-4 py-2.5">الصنف</th>
                  <th className="px-4 py-2.5">IMEI / باركود</th>
                  <th className="px-4 py-2.5">الضمان</th>
                  <th className="px-4 py-2.5">السعر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.devices.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2.5 font-bold text-ink">
                      {d.model}
                      <div className="text-[11px] font-normal text-muted">
                        {d.kind === "device" ? (d.condition === "used" ? `مستعمل — بائع: ${d.sellerName ?? "—"}` : "جهاز جديد") : "إكسسوار"}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">{d.imeiOrBarcode}</td>
                    <td className="px-4 py-2.5"><Badge tone={d.condition === "used" ? "amber" : "green"}>{d.warrantyLabel}</Badge></td>
                    <td className="px-4 py-2.5 font-bold text-blue-700">{money(d.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${CARD} overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4 text-sm font-extrabold text-ink">
            <Wrench className="h-4 w-4 text-emerald-600" /> تذاكر الصيانة (سوفتوير وهاردوير) ونسب الفنيين
          </div>
          <div className="divide-y divide-line">
            {state.repairs.map((r) => {
              const bill = computeRepairBilling({ partsCost: r.partsCost, laborFee: r.laborFee, techCommissionPct: r.techCommissionPct });
              return (
                <div key={r.id} className="space-y-2 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-extrabold text-ink">{r.ticketNo} — {r.deviceModel} ({r.customerName})</div>
                    <Badge tone={r.stage === "delivered" ? "green" : "blue"}>{REPAIR_STAGE_LABELS[r.stage]}</Badge>
                  </div>
                  <div className="text-muted">العطل: {r.faultDesc} · قفل: {r.lockCode} · الفني: {r.techName} (نسبته {money(bill.techShare)})</div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">الإجمالي: {money(bill.total)} (قطع {money(r.partsCost)} + يد {money(r.laborFee)})</span>
                    <div className="flex items-center gap-2">
                      <select
                        className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                        value={r.stage}
                        onChange={(e) => persist({ ...state, repairs: state.repairs.map((x) => (x.id === r.id ? { ...x, stage: e.target.value as RepairStage } : x)) })}
                      >
                        {Object.entries(REPAIR_STAGE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                      {r.stage !== "delivered" && (
                        <Btn variant="success" size="sm" onClick={() => handleSettleRepair(r.id)}>تسليم وترحيل</Btn>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

export function PcTab({ state, persist, today, money, toast }: Props) {
  const [quoteCompany, setQuoteCompany] = useState("");
  const [quoteSpecs, setQuoteSpecs] = useState("Core i5-13400 / 16GB RAM / 512GB NVMe / شاشة 24");
  const [quoteQty, setQuoteQty] = useState("4");
  const [quoteUnit, setQuoteUnit] = useState("295000");

  const handleAddQuote = () => {
    if (!quoteCompany.trim()) {
      toast("error", "أدخل اسم الشركة أو المنظمة.");
      return;
    }
    const qty = Math.max(1, Number(quoteQty) || 1);
    const unitPrice = Math.max(0, Number(quoteUnit) || 0);
    persist({
      ...state,
      corporateQuotes: [
        {
          id: makeId("CQ"),
          quoteNo: `QT-${802 + state.corporateQuotes.length}`,
          date: today,
          companyName: quoteCompany.trim(),
          specsSummary: quoteSpecs.trim(),
          qty,
          unitPrice,
          total: round2(qty * unitPrice),
        },
        ...state.corporateQuotes,
      ],
    });
    setQuoteCompany("");
    toast("success", "تم إنشاء عرض السعر الرسمي للشركة بنجاح.");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {state.pcBuilds.map((b) => {
          const total = computePcBuildTotal(b.parts, b.assemblyFee);
          return (
            <section key={b.id} className={`${CARD} p-5`}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
                  <Cpu className="h-5 w-5 text-blue-600" /> {b.buildName}
                </h2>
                <Badge tone="blue">{money(total)}</Badge>
              </div>
              <div className="divide-y divide-line text-xs">
                {b.parts.map((pt) => (
                  <div key={pt.id} className="flex items-center justify-between py-2">
                    <div>
                      <span className="font-bold text-ink">{pt.partType}:</span> {pt.name}
                      <span className="mr-2 font-mono text-[11px] text-muted">({pt.serialNo})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="green">ضمان {pt.warrantyMonths} ش</Badge>
                      <span className="font-bold">{money(pt.price)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold">
                <span>أجور التجميع والاختبار</span>
                <span className="text-blue-700">{money(b.assemblyFee)}</span>
              </div>
            </section>
          );
        })}

        <section className={`${CARD} p-5`}>
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            عرض أسعار رسمي للشركات والمنظمات (PDF)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم الجهة / الشركة"><input className={inputCls} value={quoteCompany} onChange={(e) => setQuoteCompany(e.target.value)} placeholder="منظمة الإغاثة" /></Field>
            <Field label="الكمية"><input type="number" className={inputCls} value={quoteQty} onChange={(e) => setQuoteQty(e.target.value)} /></Field>
            <Field label="سعر الوحدة"><input type="number" className={inputCls} value={quoteUnit} onChange={(e) => setQuoteUnit(e.target.value)} /></Field>
            <div className="sm:col-span-2">
              <Field label="المواصفات الفنية (المعالج / الجيل / الرام / التخزين)">
                <input className={inputCls} value={quoteSpecs} onChange={(e) => setQuoteSpecs(e.target.value)} />
              </Field>
            </div>
          </div>
          <Btn variant="primary" className="mt-4 w-full" onClick={handleAddQuote}>إصدار عرض السعر الرسمي</Btn>
          <div className="mt-4 space-y-2 text-xs">
            {state.corporateQuotes.map((q) => (
              <div key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-slate-50/70 px-3 py-2">
                <div>
                  <div className="font-bold text-ink">{q.quoteNo} — {q.companyName}</div>
                  <div className="text-muted">{q.specsSummary} (×{q.qty})</div>
                </div>
                <Badge tone="blue">{money(q.total)}</Badge>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
