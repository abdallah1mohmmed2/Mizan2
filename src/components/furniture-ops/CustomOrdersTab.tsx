"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Ruler, Sofa, Trash2 } from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import type { EntryInput } from "@/lib/accounting";
import type { CurCode } from "@/lib/format";
import {
  buildCustomOrderDepositEntry,
  buildCustomOrderSettlementEntry,
  computeFurnitureOrderTotals,
  type CustomOrderCalcMode,
  type CustomOrderRecord,
  type CustomOrderStage,
  type FurnitureOpsState,
} from "@/lib/furniture-ops";

const STAGE_META: Record<CustomOrderStage, { label: string; tone: "amber" | "blue" | "navy" | "green" }> = {
  quoted: { label: "عرض سعر", tone: "amber" },
  in_production: { label: "قيد التفصيل", tone: "blue" },
  ready: { label: "جاهز للتركيب", tone: "navy" },
  delivered: { label: "تم التسليم", tone: "green" },
};

const NEXT_STAGE: Record<CustomOrderStage, CustomOrderStage> = {
  quoted: "in_production",
  in_production: "ready",
  ready: "delivered",
  delivered: "delivered",
};

const CALC_LABELS: Record<CustomOrderCalcMode, string> = {
  area: "مساحة (طول × عرض = م²)",
  linear: "طولي (متر طولي)",
  fixed: "مبلغ ثابت (طقم/قطعة)",
};

export interface FurnitureTabProps {
  state: FurnitureOpsState;
  persist: (next: FurnitureOpsState) => void;
  today: string;
  cur: CurCode;
  rate: number;
  money: (n: number) => string;
  submitEntry: (input: EntryInput, mode: "post" | "draft") => { ok: boolean; errors: string[]; entry?: { no: string } };
  toast: (kind: "success" | "error" | "warn" | "info", title: string, desc?: string) => void;
}

export function CustomOrdersTab({ state, persist, today, cur, rate, money, submitEntry, toast }: FurnitureTabProps) {
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [fabricOrFinish, setFabricOrFinish] = useState("");
  const [calcMode, setCalcMode] = useState<CustomOrderCalcMode>("area");
  const [lengthM, setLengthM] = useState("4");
  const [widthM, setWidthM] = useState("3");
  const [heightM, setHeightM] = useState("");
  const [unitPrice, setUnitPrice] = useState("8500");
  const [deposit, setDeposit] = useState("30000");
  const [deliveryDate, setDeliveryDate] = useState(today);
  const [installerName, setInstallerName] = useState("");
  const [notes, setNotes] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | CustomOrderStage>("all");
  const [postDepositNow, setPostDepositNow] = useState(false);

  const preview = useMemo(
    () =>
      computeFurnitureOrderTotals({
        calcMode,
        lengthM: Number(lengthM) || 0,
        widthM: Number(widthM) || 0,
        unitPrice: Number(unitPrice) || 0,
        deposit: Number(deposit) || 0,
      }),
    [calcMode, lengthM, widthM, unitPrice, deposit],
  );

  const filtered = useMemo(
    () => state.customOrders.filter((o) => stageFilter === "all" || o.stage === stageFilter),
    [state.customOrders, stageFilter],
  );

  const totalPendingBalance = useMemo(
    () => state.customOrders.filter((o) => o.stage !== "delivered").reduce((s, o) => s + o.remaining, 0),
    [state.customOrders],
  );

  const handleAddOrder = () => {
    if (!customerName.trim() || !itemDesc.trim()) {
      toast("warn", "أدخل اسم العميل ووصف طلبية التفصيل.");
      return;
    }
    if (!preview.ok) {
      toast("warn", preview.error ?? "تحقق من الأبعاد والأسعار.");
      return;
    }
    const orderNo = `CF-${1001 + state.customOrders.length}`;
    let depositPosted = false;
    if (postDepositNow && preview.deposit > 0) {
      const res = submitEntry(
        buildCustomOrderDepositEntry({ date: today, orderNo, customerName: customerName.trim(), amount: preview.deposit, cur, rate }),
        "post",
      );
      if (!res.ok) {
        toast("error", "تعذر ترحيل قيد العربون", res.errors.join(" — "));
        return;
      }
      depositPosted = true;
    }
    const rec: CustomOrderRecord = {
      id: `FO-${Date.now().toString(36).toUpperCase()}`,
      orderNo,
      customerName: customerName.trim(),
      phone: phone.trim(),
      itemDesc: itemDesc.trim(),
      fabricOrFinish: fabricOrFinish.trim() || "حسب العينة",
      calcMode,
      lengthM: Number(lengthM) || 0,
      widthM: calcMode === "area" ? Number(widthM) || 0 : 0,
      ...(heightM.trim() ? { heightM: Number(heightM) || 0 } : {}),
      quantity: preview.quantity,
      unitPrice: Number(unitPrice) || 0,
      total: preview.total,
      deposit: preview.deposit,
      remaining: preview.remaining,
      deliveryDate,
      installerName: installerName.trim(),
      stage: preview.deposit > 0 ? "in_production" : "quoted",
      notes: notes.trim(),
      currency: cur,
      date: today,
      depositPosted,
      settledPosted: false,
    };
    persist({ ...state, customOrders: [rec, ...state.customOrders] });
    setCustomerName("");
    setPhone("");
    setItemDesc("");
    setFabricOrFinish("");
    setNotes("");
    toast("success", `تم تسجيل طلبية التفصيل ${orderNo}`, depositPosted ? "تم ترحيل قيد العربون تلقائياً." : undefined);
  };

  const handleAdvanceStage = (order: CustomOrderRecord) => {
    const next = NEXT_STAGE[order.stage];
    persist({
      ...state,
      customOrders: state.customOrders.map((o) => (o.id === order.id ? { ...o, stage: next } : o)),
    });
    toast("info", `تم تحديث حالة ${order.orderNo}`, STAGE_META[next].label);
  };

  const handlePostDeposit = (order: CustomOrderRecord) => {
    if (order.depositPosted || order.deposit <= 0) return;
    const res = submitEntry(
      buildCustomOrderDepositEntry({ date: today, orderNo: order.orderNo, customerName: order.customerName, amount: order.deposit, cur, rate }),
      "post",
    );
    if (!res.ok) {
      toast("error", "تعذر ترحيل العربون", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      customOrders: state.customOrders.map((o) => (o.id === order.id ? { ...o, depositPosted: true } : o)),
    });
    toast("success", `تم ترحيل عربون ${order.orderNo}`, res.entry?.no ? `قيد رقم ${res.entry.no}` : undefined);
  };

  const handleSettleOrder = (order: CustomOrderRecord) => {
    if (order.settledPosted) return;
    if (order.remaining > 0) {
      const res = submitEntry(
        buildCustomOrderSettlementEntry({
          date: today,
          orderNo: order.orderNo,
          customerName: order.customerName,
          remainingAmount: order.remaining,
          cur,
          rate,
        }),
        "post",
      );
      if (!res.ok) {
        toast("error", "تعذر تصفية المتبقي", res.errors.join(" — "));
        return;
      }
    }
    persist({
      ...state,
      customOrders: state.customOrders.map((o) =>
        o.id === order.id ? { ...o, stage: "delivered", remaining: 0, deposit: o.total, settledPosted: true } : o,
      ),
    });
    toast("success", `تم تسليم وتصفية ${order.orderNo}`);
  };

  const handleDelete = (id: string) => {
    persist({ ...state, customOrders: state.customOrders.filter((o) => o.id !== id) });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">طلبيات التفصيل المفتوحة</div>
          <div className="num mt-1 text-xl font-extrabold text-navy-900">
            {state.customOrders.filter((o) => o.stage !== "delivered").length}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">جاهزة للتركيب والتسليم</div>
          <div className="num mt-1 text-xl font-extrabold text-blue-700">
            {state.customOrders.filter((o) => o.stage === "ready").length}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">المتبقي قيد التحصيل</div>
          <div className="num mt-1 text-xl font-extrabold text-amber-700">{money(totalPendingBalance)}</div>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-sm">
          <div className="text-[11px] font-bold text-muted">تم التسليم</div>
          <div className="num mt-1 text-xl font-extrabold text-ok">
            {state.customOrders.filter((o) => o.stage === "delivered").length}
          </div>
        </div>
      </div>

      <section className="rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Sofa size={16} className="text-blue-mid" /> تسجيل طلبية تفصيل / تمتير سجاد ومجالس
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="اسم العميل">
            <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={inputCls} placeholder="العميل / الفيلا / المكتب" />
          </Field>
          <Field label="رقم الجوال">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputCls} num`} dir="ltr" placeholder="777000111" />
          </Field>
          <Field label="وصف الأثاث / السجاد">
            <input value={itemDesc} onChange={(e) => setItemDesc(e.target.value)} className={inputCls} placeholder="مجلس عربي / موكيت صالة" />
          </Field>
          <Field label="القماش / اللون / الخامة">
            <input value={fabricOrFinish} onChange={(e) => setFabricOrFinish(e.target.value)} className={inputCls} placeholder="مخمل بيج / تركي 14 ملم" />
          </Field>

          <Field label="طريقة الحساب">
            <select value={calcMode} onChange={(e) => setCalcMode(e.target.value as CustomOrderCalcMode)} className={inputCls}>
              {(Object.keys(CALC_LABELS) as CustomOrderCalcMode[]).map((k) => (
                <option key={k} value={k}>{CALC_LABELS[k]}</option>
              ))}
            </select>
          </Field>
          {calcMode !== "fixed" && (
            <Field label={calcMode === "area" ? "الطول (م)" : "الطول الكلي (م)"}>
              <input type="number" min="0.1" step="0.1" value={lengthM} onChange={(e) => setLengthM(e.target.value)} className={`${inputCls} num`} />
            </Field>
          )}
          {calcMode === "area" && (
            <Field label="العرض (م)">
              <input type="number" min="0.1" step="0.1" value={widthM} onChange={(e) => setWidthM(e.target.value)} className={`${inputCls} num`} />
            </Field>
          )}
          <Field label="الارتفاع / السُمك (اختياري)">
            <input type="number" min="0" step="0.05" value={heightM} onChange={(e) => setHeightM(e.target.value)} className={`${inputCls} num`} placeholder="0.85" />
          </Field>

          <Field label={calcMode === "fixed" ? "سعر الطقم/القطعة" : calcMode === "area" ? "سعر المتر المربع" : "سعر المتر الطولي"}>
            <input type="number" min="0" step="any" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className={`${inputCls} num`} />
          </Field>
          <Field label="العربون / الدفعة المقدمة">
            <input type="number" min="0" step="any" value={deposit} onChange={(e) => setDeposit(e.target.value)} className={`${inputCls} num`} />
          </Field>
          <Field label="موعد التسليم / التركيب">
            <input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className={inputCls} />
          </Field>
          <Field label="فريق / فني التركيب">
            <input value={installerName} onChange={(e) => setInstallerName(e.target.value)} className={inputCls} placeholder="النجار فهد / فريق المفروشات" />
          </Field>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="ملاحظات المقاس والتركيب">
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} placeholder="الدور، القص بالموقع، شكل الخداديات..." />
          </Field>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2 text-xs font-bold text-navy-800">
            <input type="checkbox" checked={postDepositNow} onChange={(e) => setPostDepositNow(e.target.checked)} />
            ترحيل قيد العربون فوراً
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-slate-50 px-4 py-3 text-xs">
          {preview.ok ? (
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1 font-bold text-navy-900">
                <Ruler size={14} className="text-blue-mid" />
                الكمية: <b className="num">{preview.quantity}</b> {calcMode === "area" ? "م²" : calcMode === "linear" ? "م طولي" : "طقم"}
              </span>
              <span>الإجمالي: <b className="num text-navy-900">{money(preview.total)}</b></span>
              <span>العربون: <b className="num text-ok">{money(preview.deposit)} ({preview.depositPct}%)</b></span>
              <span>المتبقي: <b className="num text-amber-700">{money(preview.remaining)}</b></span>
            </div>
          ) : (
            <span className="font-bold text-warn">{preview.error}</span>
          )}
          <Btn variant="primary" onClick={handleAddOrder} disabled={!preview.ok}>
            <CheckCircle2 size={15} /> حفظ طلبية التفصيل
          </Btn>
        </div>
      </section>

      <section className="space-y-3 rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-navy-900">سجل طلبيات التفصيل ({filtered.length})</h3>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "quoted", "in_production", "ready", "delivered"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  stageFilter === st ? "bg-blue-600 text-white" : "border border-line bg-paper text-navy-800 hover:bg-surface-2"
                }`}
              >
                {st === "all" ? "الكل" : STAGE_META[st].label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          {filtered.map((o) => {
            const st = STAGE_META[o.stage];
            return (
              <div key={o.id} className="rounded-2xl border border-line bg-paper/60 p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="num font-extrabold text-blue-mid" dir="ltr">{o.orderNo}</span>
                      <span className="font-extrabold text-navy-900">{o.customerName}</span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {o.depositPosted && <Badge tone="green">عربون مرحّل</Badge>}
                    </div>
                    <div className="mt-1 text-sub">{o.itemDesc} — {o.fabricOrFinish}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
                      <span>
                        الأبعاد:{" "}
                        <b className="num">
                          {o.calcMode === "area" ? `${o.lengthM}×${o.widthM} م (${o.quantity} م²)` : o.calcMode === "linear" ? `${o.lengthM} م طولي` : "طقم ثابت"}
                        </b>
                      </span>
                      <span>التسليم: <b className="num">{o.deliveryDate}</b></span>
                      {o.installerName && <span>الفني: <b>{o.installerName}</b></span>}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="num text-sm font-extrabold text-navy-900">{money(o.total)}</div>
                    <div className="num text-[11px] text-ok">مدفوع: {money(o.deposit)}</div>
                    <div className="num text-[11px] font-bold text-amber-700">متبقي: {money(o.remaining)}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-line pt-2.5">
                  {o.deposit > 0 && !o.depositPosted && (
                    <Btn size="sm" variant="outline" onClick={() => handlePostDeposit(o)}>ترحيل العربون</Btn>
                  )}
                  {o.stage !== "delivered" && (
                    <Btn size="sm" variant="outline" onClick={() => handleAdvanceStage(o)}>
                      نقل إلى: {STAGE_META[NEXT_STAGE[o.stage]].label}
                    </Btn>
                  )}
                  {!o.settledPosted && (
                    <Btn size="sm" variant="primary" onClick={() => handleSettleOrder(o)}>
                      تسليم وتصفية المتبقي
                    </Btn>
                  )}
                  <button type="button" onClick={() => handleDelete(o.id)} className="rounded-lg p-1.5 text-bad hover:bg-bad-soft" aria-label="حذف">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="rounded-2xl border border-dashed border-line p-8 text-center text-xs text-muted">
              لا توجد طلبيات تفصيل في هذه المرحلة.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
