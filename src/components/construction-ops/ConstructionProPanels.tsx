"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ClipboardList,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Ruler,
  Scale,
  Scissors,
  Trash2,
  Truck,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import type { EntryInput } from "@/lib/accounting";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type {
  CeramicLotRecord,
  ConstructionOpsState,
  ContractingProjectRecord,
} from "@/lib/construction-ops";
import {
  PLUMBING_UNIT_PRESETS,
  PROCESSING_OP_LABELS,
  WEATHER_LABELS,
  buildCrusherPaymentEntry,
  buildCrusherPurchaseEntry,
  buildDispatchSlipHtml,
  buildDriverPayoutEntry,
  buildProcessingOrderHtml,
  buildTechCommissionPayoutEntry,
  computeBoqItemSummary,
  computeDriverAccountSummary,
  computeMultiRoomCartons,
  computeProjectBoqTotals,
  computeSubcontractorBalance,
  computeTechnicianTotals,
  computeUnitConversion,
  computeWeighbridgeNetKg,
  loadConstructionProState,
  optimizeLinearCuts,
  saveConstructionProState,
  type ConstructionProState,
  type ProcessingOrderRecord,
  type RoomMeasurement,
  type SiteDailyLogRecord,
} from "@/lib/construction-pro-suite";

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function openHtmlPrintPreview(html: string): void {
  if (typeof window === "undefined") return;
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "-9999px";
  iframe.style.width = "820px";
  iframe.style.height = "640px";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow?.focus();
  iframe.contentWindow?.print();
  window.setTimeout(() => {
    if (iframe.parentNode) document.body.removeChild(iframe);
  }, 1200);
}

type ToastFn = (k: "success" | "warn" | "error" | "info", t: string, s?: string) => void;
type SubmitFn = (entry: EntryInput, status: "draft" | "post") => { ok: boolean; entry?: { no: string }; errors: string[] };

// =============================================================================
// 1. BUILDING MATERIALS PRO PANEL
// =============================================================================
export function BuildingMaterialsProPanel({
  companyId,
  companyName,
  today,
  state,
  money,
  toast,
  submitEntry,
  onDeleteExpense,
  baseCurrency = "YER",
  supplierParties = [],
  onProUpdated,
}: {
  companyId: string;
  companyName: string;
  today: string;
  state: ConstructionOpsState;
  money: (v: number) => string;
  toast: ToastFn;
  submitEntry: SubmitFn;
  onDeleteExpense: (expenseId: string) => void;
  baseCurrency?: CurCode;
  supplierParties?: { id: string; name: string }[];
  onProUpdated?: () => void;
}) {
  const [pro, setPro] = useState<ConstructionProState>(() => loadConstructionProState(companyId));
  useEffect(() => {
    const t = window.setTimeout(() => setPro(loadConstructionProState(companyId)), 0);
    return () => window.clearTimeout(t);
  }, [companyId]);
  const save = (next: ConstructionProState) => {
    setPro(next);
    saveConstructionProState(companyId, next);
    onProUpdated?.();
  };

  // Weighbridge
  const [wbPlate, setWbPlate] = useState("");
  const [wbDriver, setWbDriver] = useState("");
  const [wbMaterial, setWbMaterial] = useState("كري 3/4");
  const [wbSupplier, setWbSupplier] = useState("");
  const [wbGross, setWbGross] = useState("32000");
  const [wbTare, setWbTare] = useState("12000");
  const [wbDest, setWbDest] = useState("");
  const wbNet = computeWeighbridgeNetKg(Number(wbGross) || 0, Number(wbTare) || 0);

  // Driver payout
  const driverRows = useMemo(
    () => computeDriverAccountSummary(state.trips, pro.driverPayouts),
    [state.trips, pro.driverPayouts],
  );
  const [dpAmtMap, setDpAmtMap] = useState<Record<string, string>>({});

  // Crusher / Supplier accounts
  const [crPartyId, setCrPartyId] = useState("");
  const [crSup, setCrSup] = useState("");
  const [crMat, setCrMat] = useState("رمل ناعم");
  const [crQty, setCrQty] = useState("");
  const [crAmt, setCrAmt] = useState("");
  const [crPaid, setCrPaid] = useState("0");
  const [crPayAmtMap, setCrPayAmtMap] = useState<Record<string, string>>({});

  const addCrusherMovement = (postEntry: boolean) => {
    const amt = Number(crAmt) || 0;
    const paid = round2(Math.min(amt, Math.max(0, Number(crPaid) || 0)));
    const supName = crSup.trim() || supplierParties.find((s) => s.id === crPartyId)?.name || "";
    if (!supName || amt <= 0) {
      toast("warn", "أدخل اسم الكسارة/المصنع والمبلغ الإجمالي.");
      return;
    }
    if (postEntry) {
      const res = submitEntry(
        buildCrusherPurchaseEntry({
          date: today,
          supplierName: supName,
          supplierPartyId: crPartyId || undefined,
          material: crMat.trim() || "مواد",
          qtyText: crQty.trim() || undefined,
          amount: amt,
          paidAmount: paid,
          cur: baseCurrency,
        }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل قيد توريد الكسارة.");
        return;
      }
      toast("success", `تم تسجيل حركة الكسارة وترحيل القيد #${res.entry?.no ?? ""}`);
    } else {
      toast("success", "تم تسجيل حركة الكسارة/المصنع بالسجل.");
    }
    save({
      ...pro,
      crusherAccounts: [
        {
          id: makeId("CR"),
          date: today,
          supplierName: supName,
          supplierPartyId: crPartyId || undefined,
          material: crMat.trim() || "مواد",
          qtyText: crQty.trim() || "—",
          amount: amt,
          paidAmount: paid,
        },
        ...pro.crusherAccounts,
      ],
    });
    setCrSup("");
    setCrPartyId("");
    setCrQty("");
    setCrAmt("");
    setCrPaid("0");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Weighbridge + Dispatch Slip */}
        <div className="surface-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Scale size={16} className="text-warn" /> تذكرة ميزان بسكول وبوليصة تحميل القلاب
          </h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <Field label="رقم اللوحة"><input className={inputCls} value={wbPlate} onChange={(e) => setWbPlate(e.target.value)} placeholder="مثال: أ 4512" /></Field>
            <Field label="السائق"><input className={inputCls} value={wbDriver} onChange={(e) => setWbDriver(e.target.value)} /></Field>
            <Field label="المادة"><input className={inputCls} value={wbMaterial} onChange={(e) => setWbMaterial(e.target.value)} /></Field>
            <Field label="الكسارة / المورد"><input className={inputCls} value={wbSupplier} onChange={(e) => setWbSupplier(e.target.value)} /></Field>
            <Field label="وجهة التفريغ"><input className={inputCls} value={wbDest} onChange={(e) => setWbDest(e.target.value)} /></Field>
            <div className="flex items-end pb-1">
              <div className="w-full rounded-xl bg-warn-soft px-3 py-2 text-center text-xs font-extrabold text-warn">
                الصافي: {wbNet.toLocaleString("en-US")} كجم
              </div>
            </div>
            <Field label="الوزن القائم (كجم)"><input type="number" className={inputCls} value={wbGross} onChange={(e) => setWbGross(e.target.value)} /></Field>
            <Field label="الوزن الفارغ (كجم)"><input type="number" className={inputCls} value={wbTare} onChange={(e) => setWbTare(e.target.value)} /></Field>
            <div className="flex items-end">
              <Btn
                variant="primary"
                className="w-full justify-center"
                onClick={() => {
                  if (!wbPlate.trim() || wbNet <= 0) {
                    toast("warn", "أدخل رقم اللوحة ووزناً قائماً أكبر من الفارغ.");
                    return;
                  }
                  const rec = {
                    id: makeId("WB"),
                    date: today,
                    plateNo: wbPlate.trim(),
                    driverName: wbDriver.trim() || "غير محدد",
                    material: wbMaterial.trim() || "مواد بناء",
                    supplierOrCrusher: wbSupplier.trim() || "—",
                    grossKg: Number(wbGross) || 0,
                    tareKg: Number(wbTare) || 0,
                    netKg: wbNet,
                    note: wbDest.trim() || undefined,
                  };
                  save({ ...pro, weighTickets: [rec, ...pro.weighTickets] });
                  toast("success", `تم حفظ تذكرة الوزن بصافي ${wbNet.toLocaleString("en-US")} كجم.`);
                }}
              >
                <Plus size={14} /> حفظ التذكرة
              </Btn>
            </div>
          </div>

          <div className="max-h-52 space-y-2 overflow-y-auto border-t border-line pt-2.5 text-xs">
            {pro.weighTickets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line py-3 text-center text-muted">لا توجد تذاكر ميزان مسجلة بعد.</div>
            ) : (
              pro.weighTickets.map((w) => (
                <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2">
                  <div>
                    <strong className="text-navy-900">{w.plateNo}</strong> — {w.material} ({w.netKg.toLocaleString("en-US")} كجم)
                    <div className="text-[10px] text-muted">{w.date} • السائق: {w.driverName} • المورد: {w.supplierOrCrusher}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Btn
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        openHtmlPrintPreview(
                          buildDispatchSlipHtml({
                            companyName,
                            slipNo: w.id,
                            date: w.date,
                            plateNo: w.plateNo,
                            driverName: w.driverName,
                            material: w.material,
                            qtyText: `${w.netKg.toLocaleString("en-US")} كجم`,
                            destination: w.note || "موقع العميل",
                            netKg: w.netKg,
                          }),
                        )
                      }
                    >
                      <Printer size={12} /> بوليصة
                    </Btn>
                    <button
                      type="button"
                      aria-label="حذف"
                      onClick={() => save({ ...pro, weighTickets: pro.weighTickets.filter((x) => x.id !== w.id) })}
                      className="rounded-lg p-1.5 text-muted hover:bg-bad-soft hover:text-bad"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Driver Account Statement & Payout */}
        <div className="surface-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Users size={16} className="text-accent" /> كشف حساب السائقين وتصفية الأجور
          </h3>
          {driverRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface-2 py-5 text-center text-xs text-muted">
              ستظهر حسابات السائقين وأجورهم تلقائياً فور تسجيل نقلات القلابات.
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {driverRows.map((d) => (
                <div key={d.driverName} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="text-navy-900">{d.driverName}</strong>
                      <span className="mr-2 text-[10px] text-muted">({d.tripsCount} نقلات)</span>
                    </div>
                    <Badge tone={d.balance > 0 ? "amber" : "green"}>
                      {d.balance > 0 ? `مستحق له ${money(d.balance)}` : "مصفّى"}
                    </Badge>
                  </div>
                  <div className="mt-1 text-[11px] text-sub">
                    إجمالي الأجر: {money(d.earned)} • المصروف: {money(d.paid)}
                  </div>
                  <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                    <input
                      type="number"
                      className={inputCls}
                      placeholder="مبلغ الصرف..."
                      value={dpAmtMap[d.driverName] || ""}
                      onChange={(e) => setDpAmtMap((p) => ({ ...p, [d.driverName]: e.target.value }))}
                    />
                    <Btn
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const amt = Number(dpAmtMap[d.driverName]) || d.balance;
                        if (amt <= 0) return;
                        const res = submitEntry(
                          buildDriverPayoutEntry({ date: today, driverName: d.driverName, amount: amt, cur: baseCurrency }),
                          "post",
                        );
                        if (!res.ok) {
                          toast("error", res.errors[0] || "تعذر ترحيل قيد الصرف");
                          return;
                        }
                        save({
                          ...pro,
                          driverPayouts: [
                            { id: makeId("DP"), date: today, driverName: d.driverName, amount: amt },
                            ...pro.driverPayouts,
                          ],
                        });
                        setDpAmtMap((p) => ({ ...p, [d.driverName]: "" }));
                        toast("success", `تم صرف ${money(amt)} للسائق ${d.driverName} وترحيل القيد.`);
                      }}
                    >
                      <Wallet size={12} /> صرف وترحيل
                    </Btn>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Detailed Vehicle Expenses Log */}
        <div className="surface-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Truck size={16} className="text-bad" /> سجل مصاريف القلابات التفصيلي (الديزل / الزيت / الصيانة)
          </h3>
          {state.vehicleExpenses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface-2 py-4 text-center text-xs text-muted">
              لا توجد مصاريف آليات مسجلة بعد.
            </div>
          ) : (
            <div className="max-h-52 space-y-1.5 overflow-y-auto text-xs">
              {state.vehicleExpenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
                  <div>
                    <strong className="text-navy-900">{e.plateNo}</strong> — {e.desc}
                    <div className="text-[10px] text-muted">{e.date}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <strong className="num text-bad">{money(e.amount)}</strong>
                    <button
                      type="button"
                      aria-label="حذف"
                      onClick={() => onDeleteExpense(e.id)}
                      className="rounded p-1 text-muted hover:bg-bad-soft hover:text-bad"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Crushers & Factory Accounts */}
        <div className="surface-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <ClipboardList size={16} className="text-ok" /> حسابات الكسارات والمصانع والموردين
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {supplierParties.length > 0 && (
              <Field label="مورد مسجل">
                <select
                  className={inputCls}
                  value={crPartyId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCrPartyId(id);
                    const found = supplierParties.find((s) => s.id === id);
                    if (found) setCrSup(found.name);
                  }}
                >
                  <option value="">اختر مورداً...</option>
                  {supplierParties.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="اسم الكسارة / المصنع">
              <input className={inputCls} value={crSup} onChange={(e) => setCrSup(e.target.value)} placeholder="مثال: كسارة بني حشيش" />
            </Field>
            <Field label="المادة">
              <input className={inputCls} value={crMat} onChange={(e) => setCrMat(e.target.value)} placeholder="كري / رمل / إسمنت" />
            </Field>
            <Field label="الكمية">
              <input className={inputCls} value={crQty} onChange={(e) => setCrQty(e.target.value)} placeholder="مثال: 10 ردود" />
            </Field>
            <Field label="الإجمالي">
              <input type="number" className={inputCls} value={crAmt} onChange={(e) => setCrAmt(e.target.value)} placeholder="0" />
            </Field>
            <Field label="المدفوع">
              <input type="number" className={inputCls} value={crPaid} onChange={(e) => setCrPaid(e.target.value)} placeholder="0" />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn variant="primary" size="sm" onClick={() => addCrusherMovement(true)}>
              <Plus size={13} /> تسجيل وترحيل
            </Btn>
            <Btn variant="secondary" size="sm" onClick={() => addCrusherMovement(false)}>
              حفظ فقط
            </Btn>
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
            {pro.crusherAccounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-surface-2 py-4 text-center text-muted">
                لا توجد حركات كسارات أو مصانع مسجلة بعد.
              </div>
            ) : (
              pro.crusherAccounts.map((c) => {
                const rem = round2(Math.max(0, c.amount - c.paidAmount));
                return (
                  <div key={c.id} className="space-y-2 rounded-lg border border-line bg-surface-2 px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-navy-900">{c.supplierName}</strong> — {c.material} ({c.qtyText})
                        <div className="text-[10px] text-muted">{c.date} • الإجمالي {money(c.amount)} • مدفوع {money(c.paidAmount)}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={rem > 0 ? "amber" : "green"}>{rem > 0 ? `متبقي ${money(rem)}` : "مسدد"}</Badge>
                        <button
                          type="button"
                          aria-label="حذف"
                          onClick={() => save({ ...pro, crusherAccounts: pro.crusherAccounts.filter((x) => x.id !== c.id) })}
                          className="rounded p-1 text-muted hover:bg-bad-soft hover:text-bad"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    {rem > 0 && (
                      <div className="grid grid-cols-[1fr_auto] gap-2">
                        <input
                          type="number"
                          className={inputCls}
                          placeholder={`دفعة سداد (حتى ${rem})`}
                          value={crPayAmtMap[c.id] || ""}
                          onChange={(e) => setCrPayAmtMap((p) => ({ ...p, [c.id]: e.target.value }))}
                        />
                        <Btn
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const pay = round2(Math.min(rem, Number(crPayAmtMap[c.id]) || rem));
                            if (pay <= 0) return;
                            const res = submitEntry(
                              buildCrusherPaymentEntry({
                                date: today,
                                supplierName: c.supplierName,
                                supplierPartyId: c.supplierPartyId,
                                amount: pay,
                                note: `${c.material} (${c.qtyText})`,
                                cur: baseCurrency,
                              }),
                              "post",
                            );
                            if (!res.ok) {
                              toast("error", res.errors[0] || "تعذر ترحيل قيد السداد.");
                              return;
                            }
                            save({
                              ...pro,
                              crusherAccounts: pro.crusherAccounts.map((x) =>
                                x.id === c.id ? { ...x, paidAmount: round2(x.paidAmount + pay) } : x,
                              ),
                            });
                            setCrPayAmtMap((p) => ({ ...p, [c.id]: "" }));
                            toast("success", `تم سداد ${money(pay)} للمورد ${c.supplierName} وترحيل القيد.`);
                          }}
                        >
                          <Wallet size={12} /> تسديد دفعة
                        </Btn>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 2. PLUMBING, ELECTRICAL & PAINT PRO PANEL
// =============================================================================
export function PlumbingPaintProPanel({
  companyId,
  today,
  state,
  money,
  toast,
  submitEntry,
}: {
  companyId: string;
  today: string;
  state: ConstructionOpsState;
  money: (v: number) => string;
  toast: ToastFn;
  submitEntry: SubmitFn;
}) {
  const [pro, setPro] = useState<ConstructionProState>(() => loadConstructionProState(companyId));
  useEffect(() => {
    const t = window.setTimeout(() => setPro(loadConstructionProState(companyId)), 0);
    return () => window.clearTimeout(t);
  }, [companyId]);
  const save = (next: ConstructionProState) => {
    setPro(next);
    saveConstructionProState(companyId, next);
  };

  const techRows = useMemo(
    () => computeTechnicianTotals(state.techInvoices, pro.techPayouts),
    [state.techInvoices, pro.techPayouts],
  );
  const [tpAmtMap, setTpAmtMap] = useState<Record<string, string>>({});

  const [presetId, setPresetId] = useState(PLUMBING_UNIT_PRESETS[0].id);
  const [convQty, setConvQty] = useState("2");
  const activePreset = PLUMBING_UNIT_PRESETS.find((p) => p.id === presetId) ?? PLUMBING_UNIT_PRESETS[0];
  const convResult = computeUnitConversion(Number(convQty) || 0, activePreset.factor);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {/* Technician Commissions Aggregated & Payout */}
      <div className="surface-card space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Wrench size={16} className="text-sky-600" /> كشف عمولات ونقاط الفنيين وصرف المستحقات
        </h3>
        {techRows.length === 0 ? (
          <div className="rounded-xl bg-slate-50 py-5 text-center text-xs text-slate-400">
            لا توجد فواتير فنيين مسجلة بعد.
          </div>
        ) : (
          <div className="space-y-2 text-xs">
            {techRows.map((t) => (
              <div key={t.technicianName} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="text-slate-900">{t.technicianName}</strong>
                    <span className="mr-2 text-[10px] text-slate-500">({t.invoicesCount} فواتير • {t.points} نقطة)</span>
                  </div>
                  <Badge tone={t.balance > 0 ? "amber" : "green"}>
                    {t.balance > 0 ? `مستحق ${money(t.balance)}` : "مصفّى"}
                  </Badge>
                </div>
                <div className="mt-1 text-[11px] text-slate-600">
                  صافي المبيعات: {money(t.netSales)} • عمولة مستحقة: {money(t.earned)} • مصروف: {money(t.paid)}
                </div>
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                  <input
                    type="number"
                    className={inputCls}
                    placeholder="مبلغ صرف العمولة..."
                    value={tpAmtMap[t.technicianName] || ""}
                    onChange={(e) => setTpAmtMap((p) => ({ ...p, [t.technicianName]: e.target.value }))}
                  />
                  <Btn
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const amt = Number(tpAmtMap[t.technicianName]) || t.balance;
                      if (amt <= 0) return;
                      const res = submitEntry(
                        buildTechCommissionPayoutEntry({ date: today, technicianName: t.technicianName, amount: amt }),
                        "post",
                      );
                      if (!res.ok) {
                        toast("error", res.errors[0] || "تعذر ترحيل قيد العمولة");
                        return;
                      }
                      save({
                        ...pro,
                        techPayouts: [
                          { id: makeId("TP"), date: today, technicianName: t.technicianName, amount: amt },
                          ...pro.techPayouts,
                        ],
                      });
                      setTpAmtMap((p) => ({ ...p, [t.technicianName]: "" }));
                      toast("success", `تم صرف عمولة ${t.technicianName} بقيمة ${money(amt)}.`);
                    }}
                  >
                    صرف وترحيل
                  </Btn>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fast Unit Converter */}
      <div className="surface-card space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Ruler size={16} className="text-violet-600" /> محوّل وحدات السباكة والكهرباء والدهانات
        </h3>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_110px]">
          <Field label="نوع التحويل">
            <select className={inputCls} value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              {PLUMBING_UNIT_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </Field>
          <Field label={`الكمية (${activePreset.fromUnit})`}>
            <input type="number" step="0.5" className={inputCls} value={convQty} onChange={(e) => setConvQty(e.target.value)} />
          </Field>
        </div>
        <div className="rounded-2xl border border-violet-100 bg-violet-50/70 p-4 text-center">
          <div className="text-[11px] text-slate-600">
            {convQty || 0} {activePreset.fromUnit} × {activePreset.factor}
          </div>
          <div className="mt-1 text-2xl font-black text-violet-800">
            {convResult.toLocaleString("en-US")} {activePreset.toUnit}
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 3. ALUMINUM, WELDING & CARPENTRY PRO PANEL
// =============================================================================
export function WorkshopProPanel({
  companyId,
  today,
  toast,
}: {
  companyId: string;
  today: string;
  toast: ToastFn;
}) {
  const [pro, setPro] = useState<ConstructionProState>(() => loadConstructionProState(companyId));
  useEffect(() => {
    const t = window.setTimeout(() => setPro(loadConstructionProState(companyId)), 0);
    return () => window.clearTimeout(t);
  }, [companyId]);
  const save = (next: ConstructionProState) => {
    setPro(next);
    saveConstructionProState(companyId, next);
  };

  // 1D Linear Cut Optimizer
  const [stockLen, setStockLen] = useState("6000");
  const [kerfMm, setKerfMm] = useState("4");
  const [pieceText, setPieceText] = useState("1800x4, 1500x4, 1200x2, 950x3");
  const optResult = useMemo(() => {
    const pieces = pieceText
      .split(/[,،\n]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [lenStr, qtyStr] = part.toLowerCase().split(/[x×*]/);
        return { lengthMm: Number(lenStr) || 0, qty: Number(qtyStr) || 1 };
      })
      .filter((p) => p.lengthMm > 0);
    return optimizeLinearCuts({
      stockLengthMm: Number(stockLen) || 6000,
      kerfMm: Number(kerfMm) || 0,
      pieces,
    });
  }, [stockLen, kerfMm, pieceText]);

  // Offcuts / Scrap Ledger
  const [offProfile, setOffProfile] = useState("");
  const [offLen, setOffLen] = useState("1200");
  const [offColor, setOffColor] = useState("أبيض");

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {/* 1D Bar Cut Optimizer */}
      <div className="surface-card space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Scissors size={16} className="text-sky-600" /> محسّن قص الأعواد الطولي (1D Cutting Optimizer)
        </h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <Field label="طول العود (مم)"><input type="number" className={inputCls} value={stockLen} onChange={(e) => setStockLen(e.target.value)} /></Field>
          <Field label="سماكة المنشار (مم)"><input type="number" className={inputCls} value={kerfMm} onChange={(e) => setKerfMm(e.target.value)} /></Field>
          <div className="col-span-2 sm:col-span-1 flex items-end pb-1">
            <div className="w-full rounded-xl bg-sky-50 px-2 py-2 text-center text-xs font-extrabold text-sky-800">
              {optResult.barsCount} أعواد • كفاءة {optResult.efficiencyPct}%
            </div>
          </div>
        </div>
        <Field label="القطع المطلوبة (الطول_مم × العدد، مفصولة بفاصلة)">
          <input className={inputCls} dir="ltr" value={pieceText} onChange={(e) => setPieceText(e.target.value)} placeholder="1800x4, 1500x2, 900x5" />
        </Field>
        <div className="max-h-56 space-y-2 overflow-y-auto pt-1 text-[11px]">
          {optResult.bars.map((bar) => (
            <div key={bar.barIndex} className="space-y-1 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
              <div className="flex justify-between font-bold text-slate-700">
                <span>عود #{bar.barIndex}</span>
                <span>متبقي (هالك/فضلة): {bar.wasteMm} مم</span>
              </div>
              <div className="flex h-6 w-full overflow-hidden rounded-lg bg-slate-200">
                {bar.cutsMm.map((c, idx) => (
                  <div
                    key={`${bar.barIndex}-${idx}`}
                    style={{ width: `${(c / optResult.stockLengthMm) * 100}%` }}
                    className="flex items-center justify-center border-l border-white/60 bg-sky-600 text-[9px] font-bold text-white"
                    title={`${c} مم`}
                  >
                    {c}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Offcuts / Scrap Inventory */}
      <div className="surface-card space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Layers size={16} className="text-emerald-600" /> سجل الفضلات والسكراب القابل لإعادة الاستخدام (Offcuts)
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_92px_100px_auto] sm:items-center">
          <input className={inputCls} value={offProfile} onChange={(e) => setOffProfile(e.target.value)} placeholder="المقطع / الخشب / الصاج" />
          <input type="number" className={inputCls} value={offLen} onChange={(e) => setOffLen(e.target.value)} placeholder="الطول مم" />
          <input className={inputCls} value={offColor} onChange={(e) => setOffColor(e.target.value)} placeholder="اللون" />
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!offProfile.trim()) return;
              save({
                ...pro,
                workshopOffcuts: [
                  {
                    id: makeId("OF"),
                    date: today,
                    profileSpec: offProfile.trim(),
                    lengthMm: Number(offLen) || 0,
                    colorFinish: offColor.trim() || "—",
                    status: "usable",
                  },
                  ...pro.workshopOffcuts,
                ],
              });
              setOffProfile("");
              toast("success", "تم تسجيل الفضلة بمخزون إعادة الاستخدام.");
            }}
          >
            إضافة فضلة
          </Btn>
        </div>
        <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
          {pro.workshopOffcuts.length === 0 ? (
            <div className="py-4 text-center text-slate-400">لا توجد فضلات مسجلة بعد.</div>
          ) : (
            pro.workshopOffcuts.map((of) => (
              <div key={of.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2">
                <div>
                  <strong>{of.profileSpec}</strong> — {of.lengthMm} مم ({of.colorFinish})
                  <div className="text-[10px] text-slate-500">{of.date}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      save({
                        ...pro,
                        workshopOffcuts: pro.workshopOffcuts.map((x) =>
                          x.id === of.id ? { ...x, status: x.status === "usable" ? "sold_scrap" : "usable" } : x,
                        ),
                      })
                    }
                  >
                    <Badge tone={of.status === "usable" ? "green" : "amber"}>
                      {of.status === "usable" ? "صالحة للاستخدام" : "بيع خردة"}
                    </Badge>
                  </button>
                  <button
                    type="button"
                    aria-label="حذف"
                    onClick={() => save({ ...pro, workshopOffcuts: pro.workshopOffcuts.filter((x) => x.id !== of.id) })}
                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 4. MARBLE, CERAMIC & GLASS PRO PANEL
// =============================================================================
export function CeramicProPanel({
  companyId,
  companyName,
  today,
  activeLot,
  money,
  toast,
}: {
  companyId: string;
  companyName: string;
  today: string;
  activeLot?: CeramicLotRecord;
  money: (v: number) => string;
  toast: ToastFn;
}) {
  const [pro, setPro] = useState<ConstructionProState>(() => loadConstructionProState(companyId));
  useEffect(() => {
    const t = window.setTimeout(() => setPro(loadConstructionProState(companyId)), 0);
    return () => window.clearTimeout(t);
  }, [companyId]);
  const save = (next: ConstructionProState) => {
    setPro(next);
    saveConstructionProState(companyId, next);
  };

  // Multi-room calculator
  const [rooms, setRooms] = useState<RoomMeasurement[]>([
    { id: "R1", name: "الصالة", lengthM: 6, widthM: 4.5, deductAreaM2: 0 },
  ]);
  const [mrWaste, setMrWaste] = useState("7");
  const mrResult = useMemo(
    () =>
      computeMultiRoomCartons({
        rooms,
        m2PerCarton: activeLot?.m2PerCarton ?? 1.44,
        wastePct: Number(mrWaste) || 0,
        pricePerM2: activeLot?.pricePerM2 ?? 0,
      }),
    [rooms, activeLot, mrWaste],
  );

  // Samples
  const [spCust, setSpCust] = useState("");
  const [spPhone, setSpPhone] = useState("");
  const [spSku, setSpSku] = useState("");
  const [spShade, setSpShade] = useState("");

  // Processing Orders
  const [poCust, setPoCust] = useState("");
  const [poSku, setPoSku] = useState("");
  const [poOp, setPoOp] = useState<ProcessingOrderRecord["operation"]>("cut");
  const [poMeters, setPoMeters] = useState("10");
  const [poRate, setPoRate] = useState("1500");

  return (
    <div className="space-y-5">
      {/* Multi-Room Area Calculator */}
      <div className="surface-card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Ruler size={16} className="text-sky-600" /> حاسبة غرف متعددة ← كراتين كاملة (مع خصم الفتحات والهالك)
          </h3>
          <Btn
            size="sm"
            variant="secondary"
            onClick={() =>
              setRooms((p) => [...p, { id: makeId("R"), name: `غرفة ${p.length + 1}`, lengthM: 4, widthM: 4, deductAreaM2: 0 }])
            }
          >
            <Plus size={13} /> إضافة غرفة
          </Btn>
        </div>
        <div className="space-y-2">
          {rooms.map((r) => (
            <div key={r.id} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_92px_92px_104px_auto] sm:items-center">
              <input
                className={inputCls}
                value={r.name}
                onChange={(e) => setRooms((p) => p.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)))}
                placeholder="اسم الغرفة"
              />
              <input
                type="number"
                step="0.1"
                className={inputCls}
                value={r.lengthM}
                onChange={(e) => setRooms((p) => p.map((x) => (x.id === r.id ? { ...x, lengthM: Number(e.target.value) || 0 } : x)))}
                placeholder="الطول م"
              />
              <input
                type="number"
                step="0.1"
                className={inputCls}
                value={r.widthM}
                onChange={(e) => setRooms((p) => p.map((x) => (x.id === r.id ? { ...x, widthM: Number(e.target.value) || 0 } : x)))}
                placeholder="العرض م"
              />
              <input
                type="number"
                step="0.1"
                className={inputCls}
                value={r.deductAreaM2}
                onChange={(e) => setRooms((p) => p.map((x) => (x.id === r.id ? { ...x, deductAreaM2: Number(e.target.value) || 0 } : x)))}
                placeholder="خصم م²"
              />
              <button
                type="button"
                aria-label="حذف الغرفة"
                onClick={() => setRooms((p) => (p.length > 1 ? p.filter((x) => x.id !== r.id) : p))}
                className="justify-self-end rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-sky-100 bg-sky-50/70 p-3 text-center text-xs sm:grid-cols-5">
          <div>
            <span className="block text-[10px] text-slate-500">نسبة الهالك (%)</span>
            <input type="number" className="mt-0.5 w-16 rounded border border-sky-200 bg-white px-1.5 py-0.5 text-center font-bold" value={mrWaste} onChange={(e) => setMrWaste(e.target.value)} />
          </div>
          <div><span className="block text-[10px] text-slate-500">صافي المساحة</span><strong>{mrResult.netAreaM2} م²</strong></div>
          <div><span className="block text-[10px] text-slate-500">مع الهالك</span><strong>{mrResult.areaWithWasteM2} م²</strong></div>
          <div><span className="block text-[10px] text-slate-500">الكراتين المطلوبة</span><strong className="text-sky-700">{mrResult.cartonsRequired} كرتون</strong></div>
          <div><span className="block text-[10px] text-slate-500">التكلفة التقديرية</span><strong className="text-emerald-700">{money(mrResult.totalPrice)}</strong></div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Showroom Samples */}
        <div className="surface-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <RotateCcw size={16} className="text-amber-600" /> سجل العينات المعارة للعملاء (Showroom Samples)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} value={spCust} onChange={(e) => setSpCust(e.target.value)} placeholder="اسم العميل" />
            <input className={inputCls} value={spPhone} onChange={(e) => setSpPhone(e.target.value)} placeholder="الهاتف" />
            <input className={inputCls} value={spSku} onChange={(e) => setSpSku(e.target.value)} placeholder={activeLot?.skuName || "اسم العينة / الصنف"} />
            <input className={inputCls} value={spShade} onChange={(e) => setSpShade(e.target.value)} placeholder={activeLot?.shadeCode || "الطبعة"} />
          </div>
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!spCust.trim()) return;
              save({
                ...pro,
                samples: [
                  {
                    id: makeId("SM"),
                    date: today,
                    dueDate: today,
                    customerName: spCust.trim(),
                    phone: spPhone.trim(),
                    skuName: spSku.trim() || activeLot?.skuName || "عينة",
                    shadeCode: spShade.trim() || activeLot?.shadeCode || "—",
                    depositAmount: 0,
                    returned: false,
                  },
                  ...pro.samples,
                ],
              });
              setSpCust("");
              toast("success", "تم تسجيل إعارة العينة.");
            }}
          >
            تسجيل إعارة عينة
          </Btn>
          <div className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
            {pro.samples.map((sm) => (
              <div key={sm.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2">
                <div>
                  <strong>{sm.customerName}</strong> — {sm.skuName} ({sm.shadeCode})
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      save({
                        ...pro,
                        samples: pro.samples.map((x) => (x.id === sm.id ? { ...x, returned: !x.returned } : x)),
                      })
                    }
                  >
                    <Badge tone={sm.returned ? "green" : "amber"}>{sm.returned ? "مُرتجعة" : "مع العميل"}</Badge>
                  </button>
                  <button type="button" aria-label="حذف" onClick={() => save({ ...pro, samples: pro.samples.filter((x) => x.id !== sm.id) })} className="text-slate-400 hover:text-rose-600">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Cutting / Beveling / Polishing Shop Orders */}
        <div className="surface-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Scissors size={16} className="text-violet-600" /> أوامر القص والشطف والجلي والتخريم
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} value={poCust} onChange={(e) => setPoCust(e.target.value)} placeholder="العميل" />
            <input className={inputCls} value={poSku} onChange={(e) => setPoSku(e.target.value)} placeholder={activeLot?.skuName || "الرخام / الزجاج"} />
            <select className={inputCls} value={poOp} onChange={(e) => setPoOp(e.target.value as ProcessingOrderRecord["operation"])}>
              {Object.entries(PROCESSING_OP_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" className={inputCls} value={poMeters} onChange={(e) => setPoMeters(e.target.value)} placeholder="م.ط" />
              <input type="number" className={inputCls} value={poRate} onChange={(e) => setPoRate(e.target.value)} placeholder="السعر" />
            </div>
          </div>
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!poCust.trim()) return;
              const m = Number(poMeters) || 0;
              const r = Number(poRate) || 0;
              save({
                ...pro,
                processingOrders: [
                  {
                    id: makeId("PR"),
                    date: today,
                    customerName: poCust.trim(),
                    skuName: poSku.trim() || activeLot?.skuName || "رخام/زجاج",
                    operation: poOp,
                    linearMeters: m,
                    ratePerMeter: r,
                    totalAmount: round2(m * r),
                    status: "pending",
                  },
                  ...pro.processingOrders,
                ],
              });
              setPoCust("");
              toast("success", "تم فتح أمر القص والتجهيز.");
            }}
          >
            إضافة أمر معالجة
          </Btn>
          <div className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
            {pro.processingOrders.map((ord) => (
              <div key={ord.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2">
                <div>
                  <strong>{ord.customerName}</strong> — {PROCESSING_OP_LABELS[ord.operation]} ({ord.linearMeters} م.ط)
                </div>
                <div className="flex items-center gap-1.5">
                  <strong className="text-emerald-700">{money(ord.totalAmount)}</strong>
                  <Btn size="sm" variant="secondary" onClick={() => openHtmlPrintPreview(buildProcessingOrderHtml(companyName, ord))}>
                    <Printer size={12} />
                  </Btn>
                  <button type="button" aria-label="حذف" onClick={() => save({ ...pro, processingOrders: pro.processingOrders.filter((x) => x.id !== ord.id) })} className="text-slate-400 hover:text-rose-600">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 5. CONTRACTING & ENGINEERING PRO PANEL
// =============================================================================
export function ContractingProPanel({
  companyId,
  today,
  projects,
  money,
  toast,
  onApproveChangeOrder,
}: {
  companyId: string;
  today: string;
  projects: ContractingProjectRecord[];
  money: (v: number) => string;
  toast: ToastFn;
  onApproveChangeOrder: (projectId: string, deltaAmount: number) => void;
}) {
  const [pro, setPro] = useState<ConstructionProState>(() => loadConstructionProState(companyId));
  useEffect(() => {
    const t = window.setTimeout(() => setPro(loadConstructionProState(companyId)), 0);
    return () => window.clearTimeout(t);
  }, [companyId]);
  const save = (next: ConstructionProState) => {
    setPro(next);
    saveConstructionProState(companyId, next);
  };

  const [selectedProjId, setSelectedProjId] = useState(() => projects[0]?.id ?? "");
  const activeProjId = projects.some((p) => p.id === selectedProjId) ? selectedProjId : (projects[0]?.id ?? "");

  // BOQ
  const [bCode, setBCode] = useState("");
  const [bDesc, setBDesc] = useState("");
  const [bUnit, setBUnit] = useState("م³");
  const [bQty, setBQty] = useState("100");
  const [bRate, setBRate] = useState("0");
  const [bCurr, setBCurr] = useState("0");
  const projBoq = useMemo(() => pro.boqItems.filter((x) => !activeProjId || x.projectId === activeProjId), [pro.boqItems, activeProjId]);
  const boqTotals = useMemo(() => computeProjectBoqTotals(projBoq), [projBoq]);

  // Change Orders
  const [coDesc, setCoDesc] = useState("");
  const [coDelta, setCoDelta] = useState("");

  // Subcontractors
  const [sbName, setSbName] = useState("");
  const [sbScope, setSbScope] = useState("");
  const [sbContract, setSbContract] = useState("");
  const [sbCert, setSbCert] = useState("0");
  const [sbPaid, setSbPaid] = useState("0");
  const [sbRet, setSbRet] = useState("5");

  // Retention Release
  const [rrAmt, setRrAmt] = useState("");
  const [rrNote, setRrNote] = useState("");

  // Daily Site Log
  const [dlWeather, setDlWeather] = useState<SiteDailyLogRecord["weather"]>("sunny");
  const [dlWorkers, setDlWorkers] = useState("12");
  const [dlEquip, setDlEquip] = useState("");
  const [dlProgress, setDlProgress] = useState("");

  return (
    <div className="space-y-5">
      {/* Active Project Filter */}
      {projects.length > 0 && (
        <div className="surface-card flex flex-wrap items-center gap-3 p-4">
          <span className="text-xs font-extrabold text-slate-700">المشروع النشط في الجداول الهندسية:</span>
          <select className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold" value={activeProjId} onChange={(e) => setSelectedProjId(e.target.value)}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.clientName})</option>
            ))}
          </select>
        </div>
      )}

      {/* BOQ Table */}
      <div className="surface-card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <ClipboardList size={16} className="text-sky-600" /> جدول الكميات (BOQ) ومتابعة الإنجاز الكمي
          </h3>
          <Badge tone="blue">
            الإنجاز: {boqTotals.completionPct}% • قيمة العقد: {money(boqTotals.contractTotal)}
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          <input className={inputCls} value={bCode} onChange={(e) => setBCode(e.target.value)} placeholder="كود البند" />
          <input className={inputCls} value={bDesc} onChange={(e) => setBDesc(e.target.value)} placeholder="وصف البند" />
          <input className={inputCls} value={bUnit} onChange={(e) => setBUnit(e.target.value)} placeholder="الوحدة" />
          <input type="number" className={inputCls} value={bQty} onChange={(e) => setBQty(e.target.value)} placeholder="الكمية التعاقدية" />
          <input type="number" className={inputCls} value={bRate} onChange={(e) => setBRate(e.target.value)} placeholder="سعر الوحدة" />
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!activeProjId) { toast("warn", "أضف مشروعاً أولاً في أعلى الشاشة."); return; }
              if (!bDesc.trim()) return;
              save({
                ...pro,
                boqItems: [
                  {
                    id: makeId("BQ"),
                    projectId: activeProjId,
                    code: bCode.trim() || `BOQ-${pro.boqItems.length + 1}`,
                    description: bDesc.trim(),
                    unit: bUnit.trim() || "بند",
                    contractQty: Number(bQty) || 0,
                    unitRate: Number(bRate) || 0,
                    prevExecutedQty: 0,
                    currExecutedQty: Number(bCurr) || 0,
                  },
                  ...pro.boqItems,
                ],
              });
              setBCode("");
              setBDesc("");
              setBCurr("0");
              toast("success", "تمت إضافة بند BOQ.");
            }}
          >
            + إضافة بند
          </Btn>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500">
                <th className="py-1.5">الكود</th>
                <th className="py-1.5">البند</th>
                <th className="py-1.5">التعاقدي</th>
                <th className="py-1.5">سعر الوحدة</th>
                <th className="py-1.5">المنفذ حالياً</th>
                <th className="py-1.5">الإجمالي</th>
                <th className="py-1.5">النسبة</th>
                <th className="py-1.5" />
              </tr>
            </thead>
            <tbody>
              {projBoq.length === 0 ? (
                <tr><td colSpan={8} className="py-4 text-center text-slate-400">لا توجد بنود BOQ لهذا المشروع بعد.</td></tr>
              ) : (
                projBoq.map((it) => {
                  const s = computeBoqItemSummary(it);
                  return (
                    <tr key={it.id} className="border-b border-slate-50">
                      <td className="py-2 font-bold">{it.code}</td>
                      <td className="py-2">{it.description} ({it.unit})</td>
                      <td className="py-2">{it.contractQty}</td>
                      <td className="py-2">{money(it.unitRate)}</td>
                      <td className="py-2">
                        <input
                          type="number"
                          className="w-20 rounded border border-slate-200 px-1.5 py-0.5 text-xs"
                          value={it.currExecutedQty}
                          onChange={(e) =>
                            save({
                              ...pro,
                              boqItems: pro.boqItems.map((x) =>
                                x.id === it.id ? { ...x, currExecutedQty: Number(e.target.value) || 0 } : x,
                              ),
                            })
                          }
                        />
                      </td>
                      <td className="py-2 font-bold">{money(s.contractTotal)}</td>
                      <td className="py-2"><Badge tone={s.pct >= 100 ? "green" : "blue"}>{s.pct}%</Badge></td>
                      <td className="py-2">
                        <button type="button" aria-label="حذف" onClick={() => save({ ...pro, boqItems: pro.boqItems.filter((x) => x.id !== it.id) })} className="text-slate-400 hover:text-rose-600">
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Change Orders & Retention Release */}
        <div className="surface-card space-y-4 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Layers size={16} className="text-amber-600" /> أوامر التغيير (Change Orders) وتحرير ضمان الأعمال
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px_auto] sm:items-center">
            <input className={inputCls} value={coDesc} onChange={(e) => setCoDesc(e.target.value)} placeholder="وصف أمر التغيير (إضافة / حذف)" />
            <input type="number" className={inputCls} value={coDelta} onChange={(e) => setCoDelta(e.target.value)} placeholder="+/- المبلغ" />
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!activeProjId || !coDesc.trim()) return;
                save({
                  ...pro,
                  changeOrders: [
                    {
                      id: makeId("CO"),
                      projectId: activeProjId,
                      coNo: `CO-${pro.changeOrders.length + 1}`,
                      date: today,
                      description: coDesc.trim(),
                      amountDelta: Number(coDelta) || 0,
                      status: "pending",
                    },
                    ...pro.changeOrders,
                  ],
                });
                setCoDesc("");
                setCoDelta("");
                toast("success", "تم تسجيل أمر التغيير كمسودة بانتظار الاعتماد.");
              }}
            >
              إضافة أمر
            </Btn>
          </div>
          <div className="space-y-1.5 text-xs">
            {pro.changeOrders.filter((c) => !activeProjId || c.projectId === activeProjId).map((co) => (
              <div key={co.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2">
                <span><strong>{co.coNo}</strong> — {co.description} ({co.amountDelta >= 0 ? "+" : ""}{money(co.amountDelta)})</span>
                <div className="flex items-center gap-1.5">
                  {co.status === "approved" ? (
                    <Badge tone="green">معتمد</Badge>
                  ) : (
                    <Btn
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        onApproveChangeOrder(co.projectId, co.amountDelta);
                        save({
                          ...pro,
                          changeOrders: pro.changeOrders.map((x) => (x.id === co.id ? { ...x, status: "approved" } : x)),
                        });
                        toast("success", `تم اعتماد ${co.coNo} وتحديث ميزانية المشروع.`);
                      }}
                    >
                      اعتماد وتعديل الميزانية
                    </Btn>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-100 pt-3">
            <div className="mb-2 text-xs font-extrabold text-slate-800">تحرير ضمان الأعمال (Retention Release)</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_1fr_auto] sm:items-center">
              <input type="number" className={inputCls} value={rrAmt} onChange={(e) => setRrAmt(e.target.value)} placeholder="المبلغ" />
              <input className={inputCls} value={rrNote} onChange={(e) => setRrNote(e.target.value)} placeholder="مرجع الاستلام الابتدائي/النهائي" />
              <Btn
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (!activeProjId || (Number(rrAmt) || 0) <= 0) return;
                  save({
                    ...pro,
                    retentionReleases: [
                      { id: makeId("RR"), projectId: activeProjId, date: today, amount: Number(rrAmt) || 0, note: rrNote.trim() || undefined },
                      ...pro.retentionReleases,
                    ],
                  });
                  setRrAmt("");
                  setRrNote("");
                  toast("success", "تم توثيق تحرير ضمان الأعمال.");
                }}
              >
                تحرير الضمان
              </Btn>
            </div>
          </div>
        </div>

        {/* Subcontractors & Site Daily Log */}
        <div className="surface-card space-y-4 p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Users size={16} className="text-emerald-600" /> مقاولو الباطن ومستخلصاتهم وضماناتهم
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <input className={inputCls} value={sbName} onChange={(e) => setSbName(e.target.value)} placeholder="مقاول الباطن" />
            <input className={inputCls} value={sbScope} onChange={(e) => setSbScope(e.target.value)} placeholder="نطاق العمل (مثال: كهرباء)" />
            <input type="number" className={inputCls} value={sbContract} onChange={(e) => setSbContract(e.target.value)} placeholder="قيمة العقد" />
            <input type="number" className={inputCls} value={sbCert} onChange={(e) => setSbCert(e.target.value)} placeholder="المعتمد حتى الآن" />
            <input type="number" className={inputCls} value={sbPaid} onChange={(e) => setSbPaid(e.target.value)} placeholder="المدفوع" />
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => {
                if (!activeProjId || !sbName.trim()) return;
                save({
                  ...pro,
                  subcontractors: [
                    {
                      id: makeId("SB"),
                      projectId: activeProjId,
                      name: sbName.trim(),
                      scope: sbScope.trim() || "تنفيذ",
                      contractValue: Number(sbContract) || 0,
                      certifiedAmount: Number(sbCert) || 0,
                      paidAmount: Number(sbPaid) || 0,
                      retentionPct: Number(sbRet) || 5,
                    },
                    ...pro.subcontractors,
                  ],
                });
                setSbName("");
                toast("success", "تمت إضافة مقاول الباطن.");
              }}
            >
              + إضافة مقاول
            </Btn>
          </div>
          <input type="number" className="hidden" value={sbRet} onChange={(e) => setSbRet(e.target.value)} />
          <div className="space-y-1.5 text-xs">
            {pro.subcontractors.filter((s) => !activeProjId || s.projectId === activeProjId).map((sb) => {
              const bal = computeSubcontractorBalance(sb);
              return (
                <div key={sb.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2">
                  <div>
                    <strong>{sb.name}</strong> — {sb.scope}
                    <div className="text-[10px] text-slate-500">ضمان محجوز: {money(bal.retentionHeld)} • متبقي العقد: {money(bal.remainingContract)}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={bal.netPayable > 0 ? "amber" : "green"}>مستحق {money(bal.netPayable)}</Badge>
                    <button type="button" aria-label="حذف" onClick={() => save({ ...pro, subcontractors: pro.subcontractors.filter((x) => x.id !== sb.id) })} className="text-slate-400 hover:text-rose-600">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Site Daily Log */}
      <div className="surface-card space-y-3 p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <ClipboardList size={16} className="text-indigo-600" /> يومية الموقع (Site Daily Log)
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <select className={inputCls} value={dlWeather} onChange={(e) => setDlWeather(e.target.value as SiteDailyLogRecord["weather"])}>
            {Object.entries(WEATHER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input type="number" className={inputCls} value={dlWorkers} onChange={(e) => setDlWorkers(e.target.value)} placeholder="عدد العمالة" />
          <input className={inputCls} value={dlEquip} onChange={(e) => setDlEquip(e.target.value)} placeholder="المعدات العاملة" />
          <input className={inputCls} value={dlProgress} onChange={(e) => setDlProgress(e.target.value)} placeholder="ملخص إنجاز اليوم" />
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!activeProjId || !dlProgress.trim()) return;
              save({
                ...pro,
                dailyLogs: [
                  {
                    id: makeId("DL"),
                    projectId: activeProjId,
                    date: today,
                    weather: dlWeather,
                    workersCount: Number(dlWorkers) || 0,
                    equipment: dlEquip.trim() || "—",
                    progressSummary: dlProgress.trim(),
                  },
                  ...pro.dailyLogs,
                ],
              });
              setDlProgress("");
              toast("success", "تم حفظ يومية الموقع.");
            }}
          >
            توثيق اليومية
          </Btn>
        </div>
        <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
          {pro.dailyLogs.filter((l) => !activeProjId || l.projectId === activeProjId).map((log) => (
            <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2">
              <div>
                <strong>{log.date}</strong> • {WEATHER_LABELS[log.weather]} • {log.workersCount} عامل • {log.progressSummary}
              </div>
              <button type="button" aria-label="حذف" onClick={() => save({ ...pro, dailyLogs: pro.dailyLogs.filter((x) => x.id !== log.id) })} className="text-slate-400 hover:text-rose-600">
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
