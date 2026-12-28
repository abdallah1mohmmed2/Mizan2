"use client";

import { useState } from "react";
import { Car, Droplets, MessageCircle, Repeat, Shirt, Wallet } from "lucide-react";
import { Badge, Btn } from "@/components/ui/ui";
import type { EntryInput } from "@/lib/accounting";
import {
  LAUNDRY_SERVICE_LABELS,
  LAUNDRY_STAGE_LABELS,
  VEHICLE_SIZE_LABELS,
  WASH_TYPE_LABELS,
  buildCarWashEntryInput,
  buildLaundryExpenseEntryInput,
  buildWhatsAppReadyMessage,
  computeCarWashPricing,
  computeLaundryTicketTotal,
  getNextLaundryStage,
  type ServicesOpsState,
  type VehicleSize,
  type WashType,
} from "@/lib/services-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

interface Props {
  state: ServicesOpsState;
  persist: (next: ServicesOpsState) => void;
  today: string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function LaundryCarWashTab({ state, persist, today, submitEntry, toast }: Props) {
  const [size, setSize] = useState<VehicleSize>("suv");
  const [washType, setWashType] = useState<WashType>("underbody");
  const [plateNo, setPlateNo] = useState("1/55901");
  const [workerName, setWorkerName] = useState("أحمد علي");
  const [commissionPct, setCommissionPct] = useState("25");
  const [expDesc, setExpDesc] = useState("منظفات وشامبو غسيل");
  const [expAmt, setExpAmt] = useState("18000");
  const [expCat, setExpCat] = useState<"detergents" | "utilities">("detergents");

  const washPricing = computeCarWashPricing(size, washType, Number(commissionPct) || 0);

  const handleAdvanceStage = (ticketId: string) => {
    const ticket = state.laundryTickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const next = getNextLaundryStage(ticket.stage);
    if (!next) return;
    persist({
      ...state,
      laundryTickets: state.laundryTickets.map((t) => (t.id === ticketId ? { ...t, stage: next } : t)),
    });
    toast("success", `تم تحديث تذكرة ${ticket.ticketNo} إلى: ${LAUNDRY_STAGE_LABELS[next]}.`);
  };

  const handleUsePackagePiece = (pkgId: string) => {
    const pkg = state.laundryPackages.find((p) => p.id === pkgId);
    if (!pkg || pkg.usedPieces >= pkg.totalPieces) return;
    persist({
      ...state,
      laundryPackages: state.laundryPackages.map((p) =>
        p.id === pkgId ? { ...p, usedPieces: p.usedPieces + 1 } : p,
      ),
    });
    toast("info", `تم خصم قطعة من باقة ${pkg.customerName}.`);
  };

  const handleCreateCarWash = () => {
    if (!plateNo.trim() || !workerName.trim()) {
      toast("error", "أدخل رقم اللوحة واسم العامل.");
      return;
    }
    const ticketNo = `CW-${900 + state.carWashTickets.length + 1}`;
    const entry = buildCarWashEntryInput({
      date: today,
      ticketNo,
      workerName: workerName.trim(),
      price: washPricing.price,
      workerCommission: washPricing.workerCommission,
      cur: "YER",
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تذكرة غسيل السيارة.");
      return;
    }
    persist({
      ...state,
      carWashTickets: [
        {
          id: `${ticketNo}-${state.carWashTickets.length + 1}`,
          ticketNo,
          plateNo: plateNo.trim(),
          size,
          washType,
          workerName: workerName.trim(),
          price: washPricing.price,
          workerCommission: washPricing.workerCommission,
          currency: "YER",
          date: today,
        },
        ...state.carWashTickets,
      ],
    });
    toast("success", `تم تسجيل تذكرة ${ticketNo} وترحيل الإيراد وعمولة العامل.`);
  };

  const handlePostExpense = () => {
    const amt = Number(expAmt) || 0;
    if (amt <= 0 || !expDesc.trim()) {
      toast("error", "أدخل وصف المصروف ومبلغاً صحيحاً.");
      return;
    }
    const entry = buildLaundryExpenseEntryInput({
      date: today,
      category: expCat,
      desc: expDesc.trim(),
      amount: amt,
      cur: "YER",
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل المصروف.");
      return;
    }
    toast("success", `تم ترحيل مصروف تشغيلي بقيمة ${amt.toLocaleString("en-US")} YER.`);
  };

  return (
    <div className="space-y-6">
      <section className={`${CARD} p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Shirt className="h-5 w-5 text-blue-600" />
            تذاكر مغسلة الملابس ومراحل التنفيذ والرفوف
          </h2>
          <Badge tone="blue">{state.laundryTickets.filter((t) => t.stage === "ready").length} جاهز للاستلام</Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/80 text-muted">
              <tr>
                <th className="px-3 py-2.5">التذكرة / العميل</th>
                <th className="px-3 py-2.5">القطعة والخدمة</th>
                <th className="px-3 py-2.5">الرف وملاحظات البقع</th>
                <th className="px-3 py-2.5">الإجمالي</th>
                <th className="px-3 py-2.5">المرحلة</th>
                <th className="px-3 py-2.5">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {state.laundryTickets.map((t) => {
                const total = computeLaundryTicketTotal(t);
                const next = getNextLaundryStage(t.stage);
                const waUrl = `https://wa.me/967${t.phone.replace(/\D/g, "")}?text=${encodeURIComponent(buildWhatsAppReadyMessage(t))}`;
                return (
                  <tr key={t.id}>
                    <td className="px-3 py-3">
                      <div className="font-mono font-bold text-ink">{t.ticketNo}</div>
                      <div className="font-semibold text-ink">{t.customerName}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-bold text-ink">{t.garmentType} × {t.qty}</div>
                      <Badge tone={t.service === "express" ? "red" : "gray"}>{LAUNDRY_SERVICE_LABELS[t.service]}</Badge>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone="navy">رف {t.rackNo}</Badge>
                      <div className="mt-1 text-muted">{t.notes || "بدون ملاحظات"}</div>
                    </td>
                    <td className="px-3 py-3 font-extrabold text-blue-700">{total.toLocaleString("en-US")} {t.currency}</td>
                    <td className="px-3 py-3">
                      <Badge tone={t.stage === "delivered" ? "green" : t.stage === "ready" ? "blue" : "amber"}>
                        {LAUNDRY_STAGE_LABELS[t.stage]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {next && (
                          <Btn size="sm" variant="secondary" onClick={() => handleAdvanceStage(t.id)}>
                            ← {LAUNDRY_STAGE_LABELS[next]}
                          </Btn>
                        )}
                        {t.stage === "ready" && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            واتساب جاهز
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`${CARD} p-5 space-y-4`}>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Car className="h-5 w-5 text-cyan-600" />
            كاشير مغسلة السيارات باللمس السريع
          </h2>

          <div>
            <div className="mb-1.5 text-xs font-bold text-muted">حجم السيارة</div>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(VEHICLE_SIZE_LABELS) as VehicleSize[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSize(s)}
                  className={`rounded-2xl px-3 py-2.5 text-xs font-bold transition ${
                    size === s ? "bg-blue-600 text-white shadow-sm" : "border border-line bg-surface text-ink hover:border-blue-300"
                  }`}
                >
                  {VEHICLE_SIZE_LABELS[s]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-bold text-muted">نوع الغسيل</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(WASH_TYPE_LABELS) as WashType[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWashType(w)}
                  className={`rounded-2xl px-3 py-2 text-xs font-bold transition ${
                    washType === w ? "bg-cyan-600 text-white shadow-sm" : "border border-line bg-surface text-ink hover:border-cyan-300"
                  }`}
                >
                  {WASH_TYPE_LABELS[w]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div>
              <label htmlFor="cw-plate" className="mb-1 block font-bold text-muted">رقم اللوحة</label>
              <input id="cw-plate" value={plateNo} onChange={(e) => setPlateNo(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2.5 font-bold" />
            </div>
            <div>
              <label htmlFor="cw-worker" className="mb-1 block font-bold text-muted">العامل المنفذ</label>
              <input id="cw-worker" value={workerName} onChange={(e) => setWorkerName(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2.5 font-bold" />
            </div>
            <div>
              <label htmlFor="cw-pct" className="mb-1 block font-bold text-muted">نسبة العامل %</label>
              <input id="cw-pct" type="number" value={commissionPct} onChange={(e) => setCommissionPct(e.target.value)} className="h-9 w-full rounded-xl border border-line bg-surface px-2.5 font-bold" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-3 text-xs">
            <div>
              <div className="text-muted">السعر المحتسب</div>
              <div className="text-base font-extrabold text-blue-700">{washPricing.price.toLocaleString("en-US")} YER</div>
            </div>
            <div>
              <div className="text-muted">عمولة العامل</div>
              <div className="text-base font-extrabold text-emerald-700">{washPricing.workerCommission.toLocaleString("en-US")} YER</div>
            </div>
            <Btn variant="primary" size="sm" onClick={handleCreateCarWash}>
              <Droplets className="h-4 w-4" />
              إصدار وترحيل التذكرة
            </Btn>
          </div>

          <div className="space-y-2 text-xs">
            {state.carWashTickets.slice(0, 4).map((cw) => (
              <div key={cw.id} className="flex items-center justify-between rounded-xl border border-line bg-slate-50/70 px-3 py-2">
                <div>
                  <span className="font-mono font-bold text-muted">{cw.ticketNo}</span>{" "}
                  <strong className="text-ink">{cw.plateNo}</strong> — {VEHICLE_SIZE_LABELS[cw.size]} ({WASH_TYPE_LABELS[cw.washType]})
                </div>
                <div className="font-extrabold text-blue-700">{cw.price.toLocaleString("en-US")} {cw.currency}</div>
              </div>
            ))}
          </div>
        </section>

        <section className={`${CARD} p-5 space-y-5`}>
          <div>
            <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
              <Repeat className="h-5 w-5 text-emerald-600" />
              الباقات والاشتراكات الشهرية
            </h2>
            <div className="space-y-3">
              {state.laundryPackages.map((pkg) => {
                const remaining = pkg.totalPieces - pkg.usedPieces;
                const pct = Math.min(100, Math.round((pkg.usedPieces / pkg.totalPieces) * 100));
                return (
                  <div key={pkg.id} className="rounded-2xl border border-line bg-slate-50/70 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-ink">{pkg.customerName}</div>
                        <div className="text-muted">{pkg.planName} • تنتهي {pkg.expiryDate}</div>
                      </div>
                      <Btn size="sm" variant="secondary" disabled={remaining <= 0} onClick={() => handleUsePackagePiece(pkg.id)}>
                        خصم قطعة
                      </Btn>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] font-semibold text-muted">
                      <span>مستخدم: {pkg.usedPieces} / {pkg.totalPieces}</span>
                      <span>متبقي: {remaining} قطعة</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-ink">
              <Wallet className="h-4 w-4 text-rose-600" />
              مصروفات تشغيلية (منظفات / مياه وكهرباء)
            </h3>
            <div className="grid gap-2 text-xs sm:grid-cols-3">
              <select value={expCat} onChange={(e) => setExpCat(e.target.value as "detergents" | "utilities")} className="h-9 rounded-xl border border-line bg-surface px-2.5 font-bold">
                <option value="detergents">منظفات ومستهلكات</option>
                <option value="utilities">مياه وكهرباء</option>
              </select>
              <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} aria-label="وصف المصروف" className="h-9 rounded-xl border border-line bg-surface px-2.5 font-bold" />
              <input type="number" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} aria-label="مبلغ المصروف" className="h-9 rounded-xl border border-line bg-surface px-2.5 font-bold" />
            </div>
            <div className="mt-2.5 flex justify-end">
              <Btn size="sm" variant="primary" onClick={handlePostExpense}>ترحيل سند المصروف</Btn>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
