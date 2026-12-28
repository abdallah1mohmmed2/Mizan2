"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Layers, MessageCircle, Scissors, UserCheck } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  TAILORING_STAGE_LABELS,
  TAILORING_STAGE_ORDER,
  buildFabricSaleEntryInput,
  buildTailorWageEntryInput,
  buildTailoringWhatsAppMessage,
  computeTicketBalance,
  convertRollTailToRemnant,
  cutFromFabricRoll,
  sumUnsettledTailorWages,
  type FashionOpsState,
  type TailoringStage,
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

export function FabricsTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [selectedRollId, setSelectedRollId] = useState(state.fabricRolls[0]?.id ?? "");
  const [cutMeters, setCutMeters] = useState("3.25");
  const [remnantDiscount, setRemnantDiscount] = useState("35");

  const [newName, setNewName] = useState("");
  const [newLot, setNewLot] = useState("LOT-50B");
  const [newColor, setNewColor] = useState("رمادي فاتح");
  const [newOrigin, setNewOrigin] = useState("ياباني");
  const [newLen, setNewLen] = useState("30");
  const [newPrice, setNewPrice] = useState("3800");

  const selectedRoll = state.fabricRolls.find((r) => r.id === selectedRollId) ?? state.fabricRolls[0];
  const totalMeters = round2(state.fabricRolls.reduce((s, r) => s + r.remainingLength, 0));

  const handleCutSale = () => {
    if (!selectedRoll) return;
    const len = Number(cutMeters) || 0;
    const res = cutFromFabricRoll(selectedRoll, len);
    if (!res.ok) {
      toast("error", res.error || "خطأ في القص.");
      return;
    }
    const costAmount = round2(len * selectedRoll.costPerUnit);
    const entry = buildFabricSaleEntryInput({
      date: today,
      desc: `قص ${len} ${selectedRoll.unit === "meter" ? "متر" : "ياردة"} من ${selectedRoll.name} (${selectedRoll.lotNo})`,
      saleAmount: res.saleAmount,
      costAmount,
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
    });
    toast("success", `تم خصم ${len} من الطاقة وترحيل المبيعات (${money(res.saleAmount)})${posted.entry?.no ? ` — قيد ${posted.entry.no}` : ""}.`);
  };

  const handleConvertRemnant = (rollId: string) => {
    const roll = state.fabricRolls.find((r) => r.id === rollId);
    if (!roll || roll.remainingLength <= 0) return;
    const rem = convertRollTailToRemnant(roll, Number(remnantDiscount) || 30, today);
    persist({
      ...state,
      fabricRolls: state.fabricRolls.map((r) => (r.id === rollId ? { ...r, remainingLength: 0 } : r)),
      remnants: [rem, ...state.remnants],
    });
    toast("success", `تم تحويل المتبقي (${rem.length}) إلى قسم الفضلات بسعر ${money(rem.discountedPrice)}.`);
  };

  const handleAddRoll = () => {
    if (!newName.trim()) {
      toast("error", "أدخل اسم القماش.");
      return;
    }
    const len = Number(newLen) || 30;
    const price = Number(newPrice) || 3500;
    persist({
      ...state,
      fabricRolls: [
        {
          id: makeId("FR"),
          name: newName.trim(),
          lotNo: newLot.trim() || "LOT-NEW",
          color: newColor.trim() || "أبيض",
          widthType: "double",
          origin: newOrigin,
          material: "قطن / بوليستر",
          unit: "meter",
          initialLength: len,
          remainingLength: len,
          pricePerUnit: price,
          costPerUnit: round2(price * 0.68),
        },
        ...state.fabricRolls,
      ],
    });
    setNewName("");
    toast("success", "تمت إضافة الطاقة الجديدة برقم لوت مستقل.");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">عدد الطاقات النشطة</div>
          <div className="mt-1 text-2xl font-extrabold text-ink">{state.fabricRolls.filter((r) => r.remainingLength > 0).length}</div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">إجمالي الأمتار المتوفرة</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700">{totalMeters} م</div>
        </div>
        <div className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-2xl p-4">
          <div className="text-xs font-semibold text-muted">قطع الفضلات (القصاصات)</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600">{state.remnants.length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Scissors className="h-5 w-5 text-blue-600" />
            البيع بالقص (الأمتار والكسور العشرية)
          </h2>
          <div className="space-y-3">
            <Field label="اختر الطاقة / رقم اللوت">
              <select className={inputCls} value={selectedRollId} onChange={(e) => setSelectedRollId(e.target.value)}>
                {state.fabricRolls.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} — {r.lotNo} ({r.color}) | المتبقي: {r.remainingLength} {r.unit === "meter" ? "م" : "ياردة"}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الطول المطلوب (مثلاً 3.25)">
                <input type="number" step="0.05" min="0.1" className={inputCls} value={cutMeters} onChange={(e) => setCutMeters(e.target.value)} />
              </Field>
              <Field label="خصم تحويل الفضلة %">
                <input type="number" min={5} max={80} className={inputCls} value={remnantDiscount} onChange={(e) => setRemnantDiscount(e.target.value)} />
              </Field>
            </div>
            {selectedRoll && (
              <div className="flex items-center justify-between rounded-2xl border border-line bg-slate-50/80 p-3 text-sm font-bold">
                <span>قيمة القص: {money(round2((Number(cutMeters) || 0) * selectedRoll.pricePerUnit))}</span>
                <Badge tone="blue">{selectedRoll.widthType === "double" ? "عرضين" : "عرض واحد"} · {selectedRoll.origin}</Badge>
              </div>
            )}
            <Btn variant="primary" className="w-full" onClick={handleCutSale}>
              تنفيذ القص وترحيل فاتورة القماش
            </Btn>
          </div>
        </section>

        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <Layers className="h-5 w-5 text-emerald-600" />
            إدخال طاقة / لفة جديدة
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="اسم القماش"><input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="لينن إندونيسي" /></Field>
            <Field label="رقم الطاقة / اللوت"><input className={inputCls} value={newLot} onChange={(e) => setNewLot(e.target.value)} /></Field>
            <Field label="اللون"><input className={inputCls} value={newColor} onChange={(e) => setNewColor(e.target.value)} /></Field>
            <Field label="بلد الصنع">
              <select className={inputCls} value={newOrigin} onChange={(e) => setNewOrigin(e.target.value)}>
                <option value="ياباني">ياباني</option>
                <option value="كوري">كوري</option>
                <option value="هندي">هندي</option>
                <option value="إندونيسي">إندونيسي</option>
              </select>
            </Field>
            <Field label="طول الطاقة (متر)"><input type="number" className={inputCls} value={newLen} onChange={(e) => setNewLen(e.target.value)} /></Field>
            <Field label="سعر المتر"><input type="number" className={inputCls} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} /></Field>
          </div>
          <Btn variant="success" className="mt-4 w-full" onClick={handleAddRoll}>حفظ الطاقة في المخزون</Btn>
        </section>
      </div>

      <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md overflow-hidden rounded-3xl">
        <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-ink">رصيد الطاقات وأرقام اللوت</div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50/80 text-xs font-bold text-muted">
              <tr>
                <th className="px-4 py-3">القماش</th>
                <th className="px-4 py-3">رقم اللوت</th>
                <th className="px-4 py-3">اللون / المنشأ</th>
                <th className="px-4 py-3">المتبقي</th>
                <th className="px-4 py-3">سعر المتر</th>
                <th className="px-4 py-3">الفضلات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {state.fabricRolls.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-bold text-ink">{r.name} <div className="text-[11px] font-normal text-muted">{r.material} · {r.widthType === "double" ? "عرضين" : "عرض واحد"}</div></td>
                  <td className="px-4 py-3 font-mono text-xs">{r.lotNo}</td>
                  <td className="px-4 py-3">{r.color} · {r.origin}</td>
                  <td className="px-4 py-3 font-bold text-blue-700">{r.remainingLength} / {r.initialLength} {r.unit === "meter" ? "م" : "ي"}</td>
                  <td className="px-4 py-3 font-bold">{money(r.pricePerUnit)}</td>
                  <td className="px-4 py-3">
                    {r.remainingLength > 0 && r.remainingLength <= 2.5 ? (
                      <Btn variant="secondary" size="sm" onClick={() => handleConvertRemnant(r.id)}>تحويل لفضلة</Btn>
                    ) : r.remainingLength === 0 ? (
                      <Badge tone="gray">منتهية</Badge>
                    ) : (
                      <Badge tone="green">صالحة للقص</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {state.remnants.length > 0 && (
        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h3 className="mb-3 text-sm font-extrabold text-ink">قسم الفضلات (القصاصات المخفّضة)</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {state.remnants.map((rem) => (
              <div key={rem.id} className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                <div>
                  <div className="font-bold text-ink">{rem.fabricName} ({rem.lotNo})</div>
                  <div className="text-muted">الطول: {rem.length} {rem.unit === "meter" ? "متر" : "ياردة"} · قبل الخصم {money(rem.normalValue)}</div>
                </div>
                <Badge tone="amber">سعر الفضلة {money(rem.discountedPrice)}</Badge>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function TailoringTab({ state, persist, today, cur, rate, money, submitEntry, toast }: Props) {
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("777000111");
  const [garment, setGarment] = useState<"ثوب رجالي" | "بدلة" | "عباية" | "فستان">("ثوب رجالي");
  const [lengthCm, setLengthCm] = useState("150");
  const [shoulderCm, setShoulderCm] = useState("47");
  const [sleeveCm, setSleeveCm] = useState("63");
  const [chestCm, setChestCm] = useState("56");
  const [tailorName, setTailorName] = useState("أحمد المقصدار");
  const [pieceWage, setPieceWage] = useState("4000");
  const [totalPrice, setTotalPrice] = useState("26000");
  const [depositPaid, setDepositPaid] = useState("10000");
  const [fabricLot, setFabricLot] = useState("LOT-26A");

  const wageSummaries = useMemo(() => sumUnsettledTailorWages(state.tailoringTickets), [state.tailoringTickets]);

  const handleCreateTicketAndProfile = () => {
    if (!custName.trim()) {
      toast("error", "أدخل اسم الزبون أولاً.");
      return;
    }
    const profileId = makeId("TM");
    const ticketNo = `TL-${403 + state.tailoringTickets.length}`;
    persist({
      ...state,
      measurements: [
        {
          id: profileId,
          customerName: custName.trim(),
          phone: custPhone.trim(),
          garmentType: garment,
          lengthCm: Number(lengthCm) || 0,
          shoulderCm: Number(shoulderCm) || 0,
          sleeveCm: Number(sleeveCm) || 0,
          chestCm: Number(chestCm) || 0,
          neckCm: 40,
          collarType: "قلاب وسط",
          pocketStyle: "مخفي",
          cuffType: "عادي",
          embroideryNotes: "بدون تطريز",
        },
        ...state.measurements,
      ],
      tailoringTickets: [
        {
          id: makeId("TT"),
          ticketNo,
          date: today,
          dueDate: today,
          customerName: custName.trim(),
          phone: custPhone.trim(),
          fabricLot: fabricLot.trim() || "—",
          garmentType: garment,
          tailorName: tailorName.trim() || "أحمد المقصدار",
          pieceWage: Number(pieceWage) || 0,
          totalPrice: Number(totalPrice) || 0,
          depositPaid: Number(depositPaid) || 0,
          stage: "cut",
          wageSettled: false,
        },
        ...state.tailoringTickets,
      ],
    });
    setCustName("");
    toast("success", `تم حفظ قياسات الزبون وإصدار تذكرة العميل والورشة (${ticketNo}).`);
  };

  const handleAdvanceStage = (id: string, stage: TailoringStage) => {
    persist({
      ...state,
      tailoringTickets: state.tailoringTickets.map((t) => (t.id === id ? { ...t, stage } : t)),
    });
  };

  const handleSettleTailor = (name: string, count: number, totalWage: number) => {
    const entry = buildTailorWageEntryInput({ date: today, tailorName: name, count, totalWage, cur, rate });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تصفية الأجور.");
      return;
    }
    persist({
      ...state,
      tailoringTickets: state.tailoringTickets.map((t) =>
        t.tailorName === name && t.stage === "ready" && !t.wageSettled ? { ...t, wageSettled: true } : t,
      ),
    });
    toast("success", `تم صرف أجور ${name} (${money(totalWage)})${res.entry?.no ? ` — قيد ${res.entry.no}` : ""}.`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5 xl:col-span-2">
          <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
            <UserCheck className="h-5 w-5 text-blue-600" />
            ملف قياسات جديد + إصدار تذكرة عمل (Job Ticket)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="اسم الزبون"><input className={inputCls} value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="محمد الحاج" /></Field>
            <Field label="الجوال"><input className={inputCls} value={custPhone} onChange={(e) => setCustPhone(e.target.value)} /></Field>
            <Field label="نوع التفصيل">
              <select className={inputCls} value={garment} onChange={(e) => setGarment(e.target.value as "ثوب رجالي" | "بدلة" | "عباية" | "فستان")}>
                <option value="ثوب رجالي">ثوب رجالي</option>
                <option value="بدلة">بدلة</option>
                <option value="عباية">عباية</option>
                <option value="فستان">فستان</option>
              </select>
            </Field>
            <Field label="رقم / عينة القماش"><input className={inputCls} value={fabricLot} onChange={(e) => setFabricLot(e.target.value)} /></Field>
            <Field label="الطول (سم)"><input type="number" className={inputCls} value={lengthCm} onChange={(e) => setLengthCm(e.target.value)} /></Field>
            <Field label="الكتف (سم)"><input type="number" className={inputCls} value={shoulderCm} onChange={(e) => setShoulderCm(e.target.value)} /></Field>
            <Field label="الكم (سم)"><input type="number" className={inputCls} value={sleeveCm} onChange={(e) => setSleeveCm(e.target.value)} /></Field>
            <Field label="الصدر (سم)"><input type="number" className={inputCls} value={chestCm} onChange={(e) => setChestCm(e.target.value)} /></Field>
            <Field label="اسم الخياط"><input className={inputCls} value={tailorName} onChange={(e) => setTailorName(e.target.value)} /></Field>
            <Field label="أجر القطعة للخياط"><input type="number" className={inputCls} value={pieceWage} onChange={(e) => setPieceWage(e.target.value)} /></Field>
            <Field label="إجمالي الطلب"><input type="number" className={inputCls} value={totalPrice} onChange={(e) => setTotalPrice(e.target.value)} /></Field>
            <Field label="العربون المدفوع"><input type="number" className={inputCls} value={depositPaid} onChange={(e) => setDepositPaid(e.target.value)} /></Field>
          </div>
          <Btn variant="primary" className="mt-4" onClick={handleCreateTicketAndProfile}>
            حفظ القياس وإصدار تذكرة العميل والورشة
          </Btn>
        </section>

        <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md rounded-3xl p-5">
          <h2 className="mb-4 text-base font-extrabold text-ink">أجور الخياطين الجاهزة للتصفية</h2>
          {wageSummaries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line p-4 text-center text-xs text-muted">
              لا توجد قطع جاهزة غير مصفاة حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {wageSummaries.map((w) => (
                <div key={w.tailorName} className="rounded-2xl border border-line bg-slate-50/80 p-3">
                  <div className="flex items-center justify-between text-sm font-bold text-ink">
                    <span>{w.tailorName}</span>
                    <span className="text-emerald-700">{money(w.totalWage)}</span>
                  </div>
                  <div className="mt-1 text-xs text-muted">{w.count} قطع مكتملة</div>
                  <Btn variant="success" size="sm" className="mt-2 w-full" onClick={() => handleSettleTailor(w.tailorName, w.count, w.totalWage)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> تصفية الأجر وترحيل القيد
                  </Btn>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md overflow-hidden rounded-3xl">
        <div className="border-b border-line px-5 py-4 text-sm font-extrabold text-ink">تذاكر العمل ومراحل التفصيل</div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50/80 text-xs font-bold text-muted">
              <tr>
                <th className="px-4 py-3">التذكرة</th>
                <th className="px-4 py-3">الزبون والقماش</th>
                <th className="px-4 py-3">الخياط</th>
                <th className="px-4 py-3">العربون / المتبقي</th>
                <th className="px-4 py-3">المرحلة</th>
                <th className="px-4 py-3">واتساب</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {state.tailoringTickets.map((t) => {
                const balance = computeTicketBalance(t.totalPrice, t.depositPaid);
                return (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono text-xs font-bold">{t.ticketNo}</td>
                    <td className="px-4 py-3 font-bold text-ink">{t.customerName} <div className="text-[11px] font-normal text-muted">{t.garmentType} · {t.fabricLot}</div></td>
                    <td className="px-4 py-3">{t.tailorName} <div className="text-[11px] text-muted">أجر: {money(t.pieceWage)}</div></td>
                    <td className="px-4 py-3 text-xs font-bold">
                      <span className="text-emerald-700">{money(t.depositPaid)}</span> / <span className="text-rose-600">{money(balance)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="h-9 rounded-xl border border-line bg-surface px-2 text-xs font-bold text-ink"
                        value={t.stage}
                        onChange={(e) => handleAdvanceStage(t.id, e.target.value as TailoringStage)}
                      >
                        {TAILORING_STAGE_ORDER.map((st) => (
                          <option key={st} value={st}>{TAILORING_STAGE_LABELS[st]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <Btn
                        variant="secondary"
                        size="sm"
                        onClick={() => toast("info", buildTailoringWhatsAppMessage(t))}
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> إشعار جاهزية
                      </Btn>
                    </td>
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
