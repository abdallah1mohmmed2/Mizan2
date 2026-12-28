"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Banknote,
  BatteryCharging,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  Flame,
  Fuel,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Truck,
  Wrench,
  Zap,
} from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { buildWhatsAppUrl } from "@/lib/app-prefs";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import {
  GAS_SIZE_LABELS,
  computeWaterMeterTieredBill,
  type FuelTankRecord,
  type GasCylinderSize,
  type GasStockRecord,
  type PowerSubscriberRecord,
  type SolarBundleLine,
  type SolarSerialWarrantyRecord,
  type StationsOpsState,
} from "@/lib/stations-ops";
import {
  GENERATOR_STATUS_LABELS,
  POWER_ANOMALY_LABELS,
  SHIFT_PERIOD_LABELS,
  SOLAR_CLAIM_LABELS,
  SOLAR_PRESET_TEMPLATES,
  WATER_MAINT_LABELS,
  buildGasManifestHtml,
  buildPartnerPayoutEntry,
  buildSolarWarrantyCertificateHtml,
  buildWorkerWageEntry,
  computeDaysHeld,
  computeFeederLossBreakdown,
  computeGasRefillConversion,
  computeGeneratorMetrics,
  computePrepaidTopUpSplit,
  computeSolarSystemSizing,
  computeTankerDeliveryVariance,
  loadStationsProState,
  repairDamagedCylinderStock,
  saveStationsProState,
  sumCashDenominations,
  type FuelShiftMetaRecord,
  type GeneratorRecord,
  type PowerAnomalyRecord,
  type SolarCommissioningChecklist,
  type SolarWarrantyClaim,
  type StationsProSuiteState,
  type WaterMaintenanceRecord,
} from "@/lib/stations-pro-suite";

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function openHtmlPrintPreview(html: string): void {
  if (typeof document === "undefined") return;
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "-9999px";
  iframe.style.width = "800px";
  iframe.style.height = "600px";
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
// 1. WATER STATION PRO PANEL
// =============================================================================
export function WaterProSuitePanel({
  companyId,
  companyName,
  today,
  state,
  money,
  toast,
  submitEntry,
  onUseTimerMinutes,
  onShareholderRateChange,
  onBillingEntry,
}: {
  companyId: string;
  companyName: string;
  today: string;
  state: StationsOpsState;
  money: (n: number) => string;
  toast: ToastFn;
  submitEntry: SubmitFn;
  onUseTimerMinutes: (minutes: number) => void;
  onShareholderRateChange: (rate: number) => void;
  onBillingEntry: (desc: string, amount: number, partyName: string) => void;
}) {
  const [pro, setPro] = useState<StationsProSuiteState>(() => loadStationsProState(companyId));
  const persist = (next: StationsProSuiteState) => {
    setPro(next);
    saveStationsProState(companyId, next);
  };

  // Live Pump Timer
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  const timerMins = Math.max(1, Math.round(elapsedSec / 60));
  const hh = String(Math.floor(elapsedSec / 3600)).padStart(2, "0");
  const mm = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, "0");
  const ss = String(elapsedSec % 60).padStart(2, "0");

  // Drinking water subscriber registry
  const [wsName, setWsName] = useState("");
  const [wsPhone, setWsPhone] = useState("");
  const [wsMeter, setWsMeter] = useState("");
  const [wsPrev, setWsPrev] = useState("0");
  const [wsCurr, setWsCurr] = useState("0");
  const [wsFixed, setWsFixed] = useState("1000");

  // Tanker dispatch
  const [tkDriver, setTkDriver] = useState("");
  const [tkArea, setTkArea] = useState("");
  const [tkCap, setTkCap] = useState("10");
  const [tkAmt, setTkAmt] = useState("15000");

  // Maintenance & quality
  const [wmKind, setWmKind] = useState<WaterMaintenanceRecord["kind"]>("filter");
  const [wmRead, setWmRead] = useState("");
  const [wmHours, setWmHours] = useState("0");
  const [wmNext, setWmNext] = useState("250");
  const [wmNotes, setWmNotes] = useState("");

  const addWaterSub = () => {
    if (!wsName.trim() || !wsMeter.trim()) {
      toast("warn", "أدخل اسم المشترك ورقم عداد المياه.");
      return;
    }
    const next = {
      id: makeId("WS"),
      name: wsName.trim(),
      phone: wsPhone.trim(),
      meterNo: wsMeter.trim(),
      previousReading: Number(wsPrev) || 0,
      currentReading: Number(wsCurr) || 0,
      fixedFee: Number(wsFixed) || 0,
      tier1LimitM3: 15,
      tier1Rate: 300,
      tier2Rate: 550,
      arrears: 0,
      lastBilledDate: today,
    };
    persist({ ...pro, waterSubscribers: [next, ...pro.waterSubscribers] });
    setWsName("");
    setWsPhone("");
    setWsMeter("");
    toast("success", "تم حفظ مشترك عداد مياه الشرب.");
  };

  const billWaterSub = (id: string) => {
    const sub = pro.waterSubscribers.find((x) => x.id === id);
    if (!sub) return;
    const calc = computeWaterMeterTieredBill({
      previousReading: sub.previousReading,
      currentReading: sub.currentReading,
      fixedFee: sub.fixedFee,
      tier1LimitM3: sub.tier1LimitM3,
      tier1Rate: sub.tier1Rate,
      tier2Rate: sub.tier2Rate,
    });
    if (!calc.valid || calc.totalDue <= 0) {
      toast("warn", "تأكد أن القراءة الحالية أعلى من السابقة.");
      return;
    }
    onBillingEntry(`فاتورة عداد مياه #${sub.meterNo} — ${sub.name} (${calc.consumedM3} م³)`, calc.totalDue, sub.name);
    persist({
      ...pro,
      waterSubscribers: pro.waterSubscribers.map((x) =>
        x.id === id ? { ...x, previousReading: x.currentReading, lastBilledDate: today } : x,
      ),
    });
  };

  const waterRev = round2(state.pumpSessions.reduce((s, r) => s + r.totalAmount, 0));
  const waterExp = round2(state.waterExpenses.reduce((s, r) => s + r.amount, 0));
  const netProfit = round2(waterRev - waterExp);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Live Pump Timer & Dual Rate */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Play size={15} className="text-sky-600" /> مؤقت الضخ الحي والتسعيرة المزدوجة
            </h3>
            <Badge tone={running ? "green" : "blue"}>{running ? "المضخة تعمل" : "متوقف"}</Badge>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-3">
            <div dir="ltr" className="font-mono text-2xl font-extrabold text-sky-900">{hh}:{mm}:{ss}</div>
            <div className="flex flex-wrap gap-1.5">
              <Btn size="sm" variant="primary" onClick={() => setRunning((r) => !r)}>
                {running ? <><Pause size={13} /> إيقاف مؤقت</> : <><Play size={13} /> تشغيل المؤقت</>}
              </Btn>
              <Btn
                size="sm"
                variant="secondary"
                onClick={() => {
                  onUseTimerMinutes(timerMins);
                  toast("success", `تم نقل ${timerMins} دقيقة إلى نموذج جلسة الضخ.`);
                }}
              >
                اعتماد {timerMins} د
              </Btn>
              <Btn size="sm" variant="ghost" onClick={() => { setRunning(false); setElapsedSec(0); }}>
                <RotateCcw size={13} /> تصفير
              </Btn>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="سعر الساعة المخفّض للمساهم / الشريك">
              <input
                type="number"
                className={inputCls}
                value={pro.waterShareholderRate || ""}
                placeholder="مثال: 3500"
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  persist({ ...pro, waterShareholderRate: val });
                  onShareholderRateChange(val);
                }}
              />
            </Field>
            <div className="flex flex-col justify-end gap-1.5">
              {state.waterPartners.length > 0 && netProfit > 0 && (
                <Btn
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const p = state.waterPartners[0];
                    const share = round2((netProfit * p.sharePct) / 100);
                    const res = submitEntry(buildPartnerPayoutEntry({ date: today, partnerName: p.name, amount: share }), "post");
                    if (res.ok) toast("success", `تم ترحيل صرف حصة الشريك ${p.name} (${money(share)}).`);
                    else toast("error", res.errors[0] || "تعذر الترحيل");
                  }}
                >
                  صرف حصة شريك (قيد)
                </Btn>
              )}
              {state.waterWorkers.length > 0 && (
                <Btn
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const w = state.waterWorkers[0];
                    const amt = w.mode === "fixed" ? w.value : w.mode === "hourly" ? w.value * w.hoursWorked : round2((waterRev * w.value) / 100);
                    if (amt <= 0) { toast("warn", "المبلغ المستحق للعامل صفر."); return; }
                    const res = submitEntry(buildWorkerWageEntry({ date: today, workerName: w.name, amount: amt }), "post");
                    if (res.ok) toast("success", `تم ترحيل صرف أجر ${w.name} (${money(amt)}).`);
                    else toast("error", res.errors[0] || "تعذر الترحيل");
                  }}
                >
                  صرف أجر عامل (قيد)
                </Btn>
              )}
            </div>
          </div>
        </div>

        {/* Water Tanker Dispatch */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Truck size={15} className="text-cyan-600" /> سجل توزيع الوايتات والصهاريج
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Field label="السائق"><input className={inputCls} value={tkDriver} onChange={(e) => setTkDriver(e.target.value)} /></Field>
            <Field label="المنطقة / الحي"><input className={inputCls} value={tkArea} onChange={(e) => setTkArea(e.target.value)} /></Field>
            <Field label="السعة م³"><input type="number" className={inputCls} value={tkCap} onChange={(e) => setTkCap(e.target.value)} /></Field>
            <Field label="المبلغ"><input type="number" className={inputCls} value={tkAmt} onChange={(e) => setTkAmt(e.target.value)} /></Field>
          </div>
          <Btn
            size="sm"
            variant="primary"
            onClick={() => {
              if (!tkDriver.trim()) { toast("warn", "أدخل اسم سائق الوايت."); return; }
              const amount = Math.max(0, Number(tkAmt) || 0);
              persist({
                ...pro,
                waterTankers: [
                  { id: makeId("TK"), date: today, driverName: tkDriver.trim(), area: tkArea.trim() || "—", capacityM3: Number(tkCap) || 0, amount, paid: true },
                  ...pro.waterTankers,
                ],
              });
              setTkDriver("");
              setTkArea("");
              toast("success", "تم تسجيل رحلة وايت المياه.");
            }}
          >
            <Plus size={13} /> تسجيل رحلة وايت
          </Btn>
          {pro.waterTankers.length > 0 && (
            <div className="max-h-36 overflow-y-auto divide-y divide-line border-t border-line text-xs">
              {pro.waterTankers.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span><strong>{t.driverName}</strong> — {t.area} ({t.capacityM3} م³)</span>
                  <div className="flex items-center gap-2">
                    <span className="num font-bold text-emerald-700">{money(t.amount)}</span>
                    <button type="button" onClick={() => persist({ ...pro, waterTankers: pro.waterTankers.filter((x) => x.id !== t.id) })} className="text-muted hover:text-bad"><Trash2 size={12} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Saved Drinking Water Subscribers */}
      <div className="surface-card space-y-3 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Droplets size={15} className="text-sky-600" /> سجل مشتركي عدادات مياه الشرب (قراءات + فوترة + واتساب)
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          <input className={inputCls} value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="اسم المشترك" />
          <input className={inputCls} value={wsPhone} onChange={(e) => setWsPhone(e.target.value)} placeholder="الهاتف" dir="ltr" />
          <input className={inputCls} value={wsMeter} onChange={(e) => setWsMeter(e.target.value)} placeholder="رقم العداد" />
          <input type="number" className={inputCls} value={wsPrev} onChange={(e) => setWsPrev(e.target.value)} placeholder="سابقة" />
          <input type="number" className={inputCls} value={wsCurr} onChange={(e) => setWsCurr(e.target.value)} placeholder="حالية" />
          <Btn variant="primary" onClick={addWaterSub}><Plus size={13} /> حفظ مشترك</Btn>
        </div>
        {pro.waterSubscribers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">لا يوجد مشتركو عدادات مياه محفوظون بعد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2">المشترك / العداد</th>
                  <th className="py-2">سابقة ← حالية</th>
                  <th className="py-2">المستحق</th>
                  <th className="py-2">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {pro.waterSubscribers.map((sub) => {
                  const bill = computeWaterMeterTieredBill({
                    previousReading: sub.previousReading,
                    currentReading: sub.currentReading,
                    fixedFee: sub.fixedFee,
                    tier1LimitM3: sub.tier1LimitM3,
                    tier1Rate: sub.tier1Rate,
                    tier2Rate: sub.tier2Rate,
                  });
                  const wa = sub.phone
                    ? buildWhatsAppUrl(sub.phone, `فاتورة مياه ${companyName}\nالمشترك: ${sub.name}\nعداد: ${sub.meterNo}\nالاستهلاك: ${bill.consumedM3} م³\nالمبلغ: ${money(bill.totalDue)}`)
                    : "";
                  return (
                    <tr key={sub.id} className="border-b border-line/60">
                      <td className="py-2 font-bold">{sub.name} <span className="text-[10px] text-muted">({sub.meterNo})</span></td>
                      <td className="py-2">
                        <div className="flex items-center gap-1">
                          <span className="num text-muted">{sub.previousReading} ←</span>
                          <input
                            type="number"
                            value={sub.currentReading}
                            onChange={(e) =>
                              persist({
                                ...pro,
                                waterSubscribers: pro.waterSubscribers.map((x) =>
                                  x.id === sub.id ? { ...x, currentReading: Number(e.target.value) || 0 } : x,
                                ),
                              })
                            }
                            className="h-7 w-20 rounded border border-line px-1.5 text-xs font-bold"
                          />
                        </div>
                      </td>
                      <td className="num py-2 font-extrabold text-emerald-700">{money(bill.totalDue)}</td>
                      <td className="py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={() => billWaterSub(sub.id)} className="rounded-md bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-800 hover:bg-sky-100">ترحيل قيد</button>
                          {wa && (
                            <a href={wa} target="_blank" rel="noreferrer" className="grid h-6 w-6 place-items-center rounded-full bg-emerald-50 text-emerald-700" aria-label="واتساب">
                              <MessageCircle size={12} />
                            </a>
                          )}
                          <button type="button" onClick={() => persist({ ...pro, waterSubscribers: pro.waterSubscribers.filter((x) => x.id !== sub.id) })} className="text-muted hover:text-bad"><Trash2 size={12} /></button>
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

      {/* Maintenance & Quality Log */}
      <div className="surface-card space-y-3 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Wrench size={15} className="text-amber-600" /> سجل جودة المياه وصيانة البئر والفلاتر
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          <select className={inputCls} value={wmKind} onChange={(e) => setWmKind(e.target.value as WaterMaintenanceRecord["kind"])}>
            {Object.entries(WATER_MAINT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className={inputCls} value={wmRead} onChange={(e) => setWmRead(e.target.value)} placeholder="القراءة (TDS 180 / pH 7.2)" />
          <input type="number" className={inputCls} value={wmHours} onChange={(e) => setWmHours(e.target.value)} placeholder="ساعات التشغيل" />
          <input type="number" className={inputCls} value={wmNext} onChange={(e) => setWmNext(e.target.value)} placeholder="موعد الصيانة (ساعة)" />
          <input className={inputCls} value={wmNotes} onChange={(e) => setWmNotes(e.target.value)} placeholder="ملاحظات" />
          <Btn
            variant="secondary"
            onClick={() => {
              persist({
                ...pro,
                waterMaintenance: [
                  { id: makeId("WM"), date: today, kind: wmKind, readingText: wmRead.trim() || "—", runtimeHours: Number(wmHours) || 0, nextDueHours: Number(wmNext) || 250, notes: wmNotes.trim() },
                  ...pro.waterMaintenance,
                ],
              });
              setWmRead("");
              setWmNotes("");
              toast("success", "تم توثيق سجل الصيانة / جودة المياه.");
            }}
          >
            تسجيل
          </Btn>
        </div>
        {pro.waterMaintenance.length > 0 && (
          <div className="max-h-36 overflow-y-auto divide-y divide-line text-xs">
            {pro.waterMaintenance.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span><strong>{WATER_MAINT_LABELS[m.kind]}</strong> • {m.readingText} • {m.date}</span>
                <Badge tone={m.runtimeHours >= m.nextDueHours ? "red" : "green"}>{m.runtimeHours} / {m.nextDueHours} ساعة</Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// 2. POWER STATION PRO PANEL
// =============================================================================
export function PowerProSuitePanel({
  companyId,
  today,
  subscribers,
  money,
  toast,
  onArrearsChange,
}: {
  companyId: string;
  today: string;
  subscribers: PowerSubscriberRecord[];
  money: (n: number) => string;
  toast: ToastFn;
  onArrearsChange: (subscriberId: string, newArrears: number) => void;
}) {
  const [pro, setPro] = useState<StationsProSuiteState>(() => loadStationsProState(companyId));
  const persist = (next: StationsProSuiteState) => {
    setPro(next);
    saveStationsProState(companyId, next);
  };

  // Generator form
  const [gName, setGName] = useState("");
  const [gKva, setGKva] = useState("500");
  const [gHours, setGHours] = useState("0");
  const [gOilEvery, setGOilEvery] = useState("250");
  const [gFuel, setGFuel] = useState("0");
  const [gKwh, setGKwh] = useState("0");

  // Prepaid recharge
  const [ppSubId, setPpSubId] = useState("");
  const [ppAmt, setPpAmt] = useState("10000");
  const [ppDeductPct, setPpDeductPct] = useState("30");

  // Anomaly log
  const [anFeeder, setAnFeeder] = useState("خط أ");
  const [anMeter, setAnMeter] = useState("");
  const [anKind, setAnKind] = useState<PowerAnomalyRecord["kind"]>("tamper");
  const [anNotes, setAnNotes] = useState("");

  const feederRows = useMemo(
    () => computeFeederLossBreakdown(subscribers, pro.feederInjectedKwhMap),
    [subscribers, pro.feederInjectedKwhMap],
  );

  const selectedSub = subscribers.find((s) => s.id === ppSubId);
  const splitPreview = useMemo(
    () =>
      computePrepaidTopUpSplit({
        amountPaid: Number(ppAmt) || 0,
        arrears: selectedSub?.arrears ?? 0,
        arrearsDeductPct: Number(ppDeductPct) || 0,
      }),
    [ppAmt, ppDeductPct, selectedSub],
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Generator Fleet & Efficiency */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Zap size={15} className="text-amber-600" /> أسطول المولدات وكفاءة الوقود (لتر / ك.و.س)
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Field label="اسم المولد"><input className={inputCls} value={gName} onChange={(e) => setGName(e.target.value)} placeholder="مولد 1 كتربلر" /></Field>
            <Field label="القدرة kVA"><input type="number" className={inputCls} value={gKva} onChange={(e) => setGKva(e.target.value)} /></Field>
            <Field label="ساعات التشغيل"><input type="number" className={inputCls} value={gHours} onChange={(e) => setGHours(e.target.value)} /></Field>
            <Field label="صيانة الزيت كل (ساعة)"><input type="number" className={inputCls} value={gOilEvery} onChange={(e) => setGOilEvery(e.target.value)} /></Field>
            <Field label="الديزل المستهلك (لتر)"><input type="number" className={inputCls} value={gFuel} onChange={(e) => setGFuel(e.target.value)} /></Field>
            <Field label="الطاقة المولّدة ك.و.س"><input type="number" className={inputCls} value={gKwh} onChange={(e) => setGKwh(e.target.value)} /></Field>
          </div>
          <Btn
            size="sm"
            variant="primary"
            onClick={() => {
              if (!gName.trim()) { toast("warn", "أدخل اسم المولد."); return; }
              const gen: GeneratorRecord = {
                id: makeId("GEN"),
                name: gName.trim(),
                capacityKva: Number(gKva) || 100,
                status: "active",
                runtimeHours: Number(gHours) || 0,
                oilServiceEveryHours: Number(gOilEvery) || 250,
                lastOilServiceHours: 0,
                fuelLitersUsed: Number(gFuel) || 0,
                kwhProduced: Number(gKwh) || 0,
              };
              persist({ ...pro, generators: [gen, ...pro.generators] });
              setGName("");
              toast("success", "تم تسجيل المولد.");
            }}
          >
            <Plus size={13} /> إضافة مولد
          </Btn>
          {pro.generators.length > 0 && (
            <div className="space-y-2 border-t border-line pt-2 text-xs">
              {pro.generators.map((g) => {
                const m = computeGeneratorMetrics(g);
                return (
                  <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5">
                    <div>
                      <div className="font-bold text-navy-900">{g.name} ({g.capacityKva} kVA)</div>
                      <div className="text-[11px] text-muted">
                        الكفاءة: <strong className="num">{m.litersPerKwh} لتر/ك.و.س</strong> • المتبقي للزيت: <strong className="num">{m.hoursUntilOilService} س</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {m.oilServiceDue && <Badge tone="red">موعد تغيير زيت!</Badge>}
                      <button
                        type="button"
                        onClick={() => {
                          const order: GeneratorRecord["status"][] = ["active", "standby", "maintenance"];
                          const next = order[(order.indexOf(g.status) + 1) % order.length];
                          persist({ ...pro, generators: pro.generators.map((x) => x.id === g.id ? { ...x, status: next } : x) });
                        }}
                      >
                        <Badge tone={g.status === "active" ? "green" : g.status === "maintenance" ? "red" : "blue"}>
                          {GENERATOR_STATUS_LABELS[g.status]}
                        </Badge>
                      </button>
                      <button type="button" onClick={() => persist({ ...pro, generators: pro.generators.filter((x) => x.id !== g.id) })} className="text-muted hover:text-bad"><Trash2 size={12} /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Feeder Loss Breakdown */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Activity size={15} className="text-sky-600" /> تحليل الفاقد الكهربائي حسب الخط / المغذي
          </h3>
          {feederRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">أضف مشتركين مع تحديد الخط ليظهر تحليل الفاقد لكل مغذي تلقائياً.</div>
          ) : (
            <div className="space-y-2 text-xs">
              {feederRows.map((row) => (
                <div key={row.feederLine} className="rounded-xl border border-line p-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{row.feederLine} <span className="text-[10px] text-muted">({row.subscribersCount} مشترك)</span></span>
                    <Badge tone={row.status === "critical" ? "red" : row.status === "warn" ? "amber" : "green"}>
                      فاقد {row.lossPct}% ({row.lossKwh} ك.و.س)
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <span>المفوتر: <strong className="num text-navy-900">{row.billedKwh} ك.و.س</strong></span>
                    <label className="flex items-center gap-1">
                      المحقون للخط:
                      <input
                        type="number"
                        value={pro.feederInjectedKwhMap[row.feederLine] ?? ""}
                        placeholder="ك.و.س"
                        onChange={(e) =>
                          persist({
                            ...pro,
                            feederInjectedKwhMap: { ...pro.feederInjectedKwhMap, [row.feederLine]: Number(e.target.value) || 0 },
                          })
                        }
                        className="h-6 w-20 rounded border border-line bg-white px-1.5 text-[11px] font-bold text-ink"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Prepaid Recharge with Arrears Split */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Banknote size={15} className="text-emerald-600" /> شحن الكروت مسبقة الدفع واستقطاع المتأخرات
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <select className={inputCls} value={ppSubId} onChange={(e) => setPpSubId(e.target.value)}>
              <option value="">اختر مشترك…</option>
              {subscribers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.meterNo})</option>)}
            </select>
            <input type="number" className={inputCls} value={ppAmt} onChange={(e) => setPpAmt(e.target.value)} placeholder="مبلغ الشحن" />
            <input type="number" className={inputCls} value={ppDeductPct} onChange={(e) => setPpDeductPct(e.target.value)} placeholder="نسبة خصم الدين %" />
          </div>
          {selectedSub && (
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-emerald-50/70 p-2.5 text-center text-xs">
              <div><div className="text-[10px] text-muted">استقطاع دين</div><strong className="num text-amber-700">{money(splitPreview.arrearsDeducted)}</strong></div>
              <div><div className="text-[10px] text-muted">صافي رصيد الكرت</div><strong className="num text-emerald-700">{money(splitPreview.netCreditAmount)}</strong></div>
              <div><div className="text-[10px] text-muted">متبقي دين</div><strong className="num text-navy-900">{money(splitPreview.remainingArrears)}</strong></div>
            </div>
          )}
          <Btn
            size="sm"
            variant="primary"
            onClick={() => {
              if (!selectedSub) { toast("warn", "اختر مشتركاً لشحن الكرت."); return; }
              const token = `${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`;
              persist({
                ...pro,
                prepaidRecharges: [
                  {
                    id: makeId("TK"),
                    date: today,
                    subscriberId: selectedSub.id,
                    subscriberName: selectedSub.name,
                    amountPaid: Number(ppAmt) || 0,
                    arrearsDeducted: splitPreview.arrearsDeducted,
                    netCreditAmount: splitPreview.netCreditAmount,
                    tokenCode: token,
                  },
                  ...pro.prepaidRecharges,
                ],
              });
              onArrearsChange(selectedSub.id, splitPreview.remainingArrears);
              toast("success", `تم توليد كرت الشحن: ${token}`);
            }}
          >
            شحن وتوليد كرت (Token)
          </Btn>
          {pro.prepaidRecharges.length > 0 && (
            <div className="max-h-32 overflow-y-auto divide-y divide-line text-xs">
              {pro.prepaidRecharges.slice(0, 6).map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span><strong>{r.subscriberName}</strong> • <span dir="ltr" className="font-mono text-[10px]">{r.tokenCode}</span></span>
                  <span className="num font-bold text-emerald-700">{money(r.netCreditAmount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Outages & Tamper Log */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <AlertTriangle size={15} className="text-red-600" /> سجل الأعطال والانقطاعات والتلاعب بالعدادات
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input className={inputCls} value={anFeeder} onChange={(e) => setAnFeeder(e.target.value)} placeholder="الخط" />
            <input className={inputCls} value={anMeter} onChange={(e) => setAnMeter(e.target.value)} placeholder="رقم العداد" />
            <select className={inputCls} value={anKind} onChange={(e) => setAnKind(e.target.value as PowerAnomalyRecord["kind"])}>
              {Object.entries(POWER_ANOMALY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => {
                persist({
                  ...pro,
                  powerAnomalies: [
                    { id: makeId("AN"), date: today, feederLine: anFeeder.trim() || "عام", meterNo: anMeter.trim() || "—", kind: anKind, notes: anNotes.trim(), resolved: false },
                    ...pro.powerAnomalies,
                  ],
                });
                setAnMeter("");
                setAnNotes("");
                toast("success", "تم توثيق البلاغ.");
              }}
            >
              تسجيل بلاغ
            </Btn>
          </div>
          <input className={inputCls} value={anNotes} onChange={(e) => setAnNotes(e.target.value)} placeholder="تفاصيل البلاغ / الإجراء المتخذ..." />
          {pro.powerAnomalies.length > 0 && (
            <div className="max-h-32 overflow-y-auto divide-y divide-line text-xs">
              {pro.powerAnomalies.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span><strong>{POWER_ANOMALY_LABELS[a.kind]}</strong> • {a.feederLine} ({a.meterNo})</span>
                  <button
                    type="button"
                    onClick={() =>
                      persist({ ...pro, powerAnomalies: pro.powerAnomalies.map((x) => x.id === a.id ? { ...x, resolved: !x.resolved } : x) })
                    }
                  >
                    <Badge tone={a.resolved ? "green" : "red"}>{a.resolved ? "تمت المعالجة" : "مفتوح"}</Badge>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 3. FUEL STATION PRO PANEL
// =============================================================================
export function FuelProSuitePanel({
  companyId,
  today,
  tanks,
  latestShiftId,
  toast,
  onAddTank,
  onRecordDelivery,
  onUpdateFuelPrice,
  onApplyDenomCash,
}: {
  companyId: string;
  today: string;
  tanks: FuelTankRecord[];
  latestShiftId?: string;
  toast: ToastFn;
  onAddTank: (tank: FuelTankRecord, capacityLiters: number) => void;
  onRecordDelivery: (tankId: string, litersReceived: number) => void;
  onUpdateFuelPrice: (fuelType: FuelTankRecord["fuelType"], newPrice: number) => void;
  onApplyDenomCash: (total: number) => void;
}) {
  const [pro, setPro] = useState<StationsProSuiteState>(() => loadStationsProState(companyId));
  const persist = (next: StationsProSuiteState) => {
    setPro(next);
    saveStationsProState(companyId, next);
  };

  // Add tank
  const [ntLabel, setNtLabel] = useState("");
  const [ntType, setNtType] = useState<FuelTankRecord["fuelType"]>("petrol");
  const [ntCap, setNtCap] = useState("30000");
  const [ntOpen, setNtOpen] = useState("0");
  const [ntPrice, setNtPrice] = useState("950");

  // Tanker Delivery Log
  const [dlTankId, setDlTankId] = useState("");
  const [dlInv, setDlInv] = useState("10000");
  const [dlPre, setDlPre] = useState("5000");
  const [dlPost, setDlPost] = useState("15000");
  const [dlWater, setDlWater] = useState("0");
  const [dlSupplier, setDlSupplier] = useState("");
  const dlPreview = useMemo(
    () => computeTankerDeliveryVariance({ invoiceLiters: Number(dlInv) || 0, preDipLiters: Number(dlPre) || 0, postDipLiters: Number(dlPost) || 0 }),
    [dlInv, dlPre, dlPost],
  );

  // Price change log
  const [prType, setPrType] = useState<FuelTankRecord["fuelType"]>("petrol");
  const [prNew, setPrNew] = useState("");
  const [prReason, setPrReason] = useState("");

  // Shift metadata + cash denominations
  const [attName, setAttName] = useState("");
  const [period, setPeriod] = useState<FuelShiftMetaRecord["period"]>("morning");
  const [calTest, setCalTest] = useState("0");
  const [mgrNote, setMgrNote] = useState("");
  const [denoms, setDenoms] = useState<Record<string, number>>({ "1000": 0, "500": 0, "200": 0, "100": 0, "50": 0 });
  const denomTotal = useMemo(() => sumCashDenominations(denoms), [denoms]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Add Tank */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Fuel size={15} className="text-amber-600" /> إضافة خزان وقود جديد وسعته الاستيعابية
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Field label="اسم الخزان"><input className={inputCls} value={ntLabel} onChange={(e) => setNtLabel(e.target.value)} placeholder="خزان بترول 1" /></Field>
            <Field label="نوع الوقود">
              <select className={inputCls} value={ntType} onChange={(e) => setNtType(e.target.value as FuelTankRecord["fuelType"])}>
                <option value="petrol">بترول</option>
                <option value="diesel">ديزل</option>
                <option value="kerosene">كيروسين</option>
              </select>
            </Field>
            <Field label="السعة (لتر)"><input type="number" className={inputCls} value={ntCap} onChange={(e) => setNtCap(e.target.value)} /></Field>
            <Field label="افتتاحي (لتر)"><input type="number" className={inputCls} value={ntOpen} onChange={(e) => setNtOpen(e.target.value)} /></Field>
            <Field label="سعر اللتر"><input type="number" className={inputCls} value={ntPrice} onChange={(e) => setNtPrice(e.target.value)} /></Field>
            <div className="flex items-end">
              <Btn
                variant="primary"
                className="w-full justify-center"
                onClick={() => {
                  if (!ntLabel.trim()) { toast("warn", "أدخل اسم الخزان."); return; }
                  const id = makeId("FT");
                  const cap = Math.max(100, Number(ntCap) || 30000);
                  const opening = Math.max(0, Number(ntOpen) || 0);
                  onAddTank(
                    { id, label: ntLabel.trim(), fuelType: ntType, openingLiters: opening, deliveriesLiters: 0, pumpSalesLiters: 0, measuredDipstickLiters: opening, unitPrice: Math.max(0, Number(ntPrice) || 0) },
                    cap,
                  );
                  persist({ ...pro, tankCapacities: { ...pro.tankCapacities, [id]: cap } });
                  setNtLabel("");
                  toast("success", "تم إضافة الخزان الأرضي.");
                }}
              >
                <Plus size={13} /> إضافة خزان
              </Btn>
            </div>
          </div>
        </div>

        {/* Tanker Delivery Drop Log */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Truck size={15} className="text-sky-600" /> سجل توريد الصهاريج وكشف المياه بالخزان
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Field label="الخزان">
              <select className={inputCls} value={dlTankId} onChange={(e) => setDlTankId(e.target.value)}>
                <option value="">اختر خزان…</option>
                {tanks.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="فاتورة الناقلة (لتر)"><input type="number" className={inputCls} value={dlInv} onChange={(e) => setDlInv(e.target.value)} /></Field>
            <Field label="عصا قبل التفريغ"><input type="number" className={inputCls} value={dlPre} onChange={(e) => setDlPre(e.target.value)} /></Field>
            <Field label="عصا بعد التفريغ"><input type="number" className={inputCls} value={dlPost} onChange={(e) => setDlPost(e.target.value)} /></Field>
            <Field label="مستوى الماء (مم)"><input type="number" className={inputCls} value={dlWater} onChange={(e) => setDlWater(e.target.value)} /></Field>
            <Field label="المورد / الناقلة"><input className={inputCls} value={dlSupplier} onChange={(e) => setDlSupplier(e.target.value)} /></Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <Badge tone={dlPreview.shortage ? "red" : "green"}>
              المستلم الفعلي: {dlPreview.measuredReceived} لتر | الفارق: {dlPreview.varianceLiters} لتر
            </Badge>
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                const tank = tanks.find((t) => t.id === dlTankId);
                if (!tank) { toast("warn", "اختر خزاناً لتسجيل التوريد."); return; }
                const waterMm = Number(dlWater) || 0;
                onRecordDelivery(tank.id, dlPreview.measuredReceived);
                persist({
                  ...pro,
                  tankWaterLevelsMm: { ...pro.tankWaterLevelsMm, [tank.id]: waterMm },
                  tankDeliveries: [
                    {
                      id: makeId("DL"),
                      date: today,
                      tankId: tank.id,
                      tankLabel: tank.label,
                      invoiceLiters: Number(dlInv) || 0,
                      preDipLiters: Number(dlPre) || 0,
                      postDipLiters: Number(dlPost) || 0,
                      measuredReceived: dlPreview.measuredReceived,
                      varianceLiters: dlPreview.varianceLiters,
                      waterLevelMm: waterMm,
                      supplier: dlSupplier.trim() || "—",
                    },
                    ...pro.tankDeliveries,
                  ],
                });
                toast("success", `تم تحديث رصيد التوريد لـ ${tank.label}.`);
              }}
            >
              اعتماد التوريد
            </Btn>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Cash Denomination Counter + Shift Handover Meta */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Banknote size={15} className="text-emerald-600" /> عدّاد فئات النقدية وبيانات اعتماد الوردية
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Field label="عامل الوردية"><input className={inputCls} value={attName} onChange={(e) => setAttName(e.target.value)} /></Field>
            <Field label="الفترة">
              <select className={inputCls} value={period} onChange={(e) => setPeriod(e.target.value as FuelShiftMetaRecord["period"])}>
                {Object.entries(SHIFT_PERIOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="لترات اختبار ومعايرة"><input type="number" className={inputCls} value={calTest} onChange={(e) => setCalTest(e.target.value)} /></Field>
            <Field label="اعتماد المدير"><input className={inputCls} value={mgrNote} onChange={(e) => setMgrNote(e.target.value)} placeholder="الاسم / PIN" /></Field>
          </div>
          <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
            {["1000", "500", "200", "100", "50"].map((d) => (
              <div key={d} className="rounded-lg border border-line bg-surface-2/40 p-1.5">
                <div className="text-[10px] font-bold text-muted">{d}</div>
                <input
                  type="number"
                  min="0"
                  value={denoms[d] ?? 0}
                  onChange={(e) => setDenoms({ ...denoms, [d]: Math.max(0, Number(e.target.value) || 0) })}
                  className="mt-1 h-7 w-full rounded border border-line bg-white text-center text-xs font-bold"
                />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-navy-900">إجمالي عدّ النقدية: <span className="num text-emerald-700">{denomTotal.toLocaleString("en-US")}</span></div>
            <div className="flex gap-1.5">
              <Btn size="sm" variant="primary" onClick={() => { onApplyDenomCash(denomTotal); toast("success", "تم نقل إجمالي النقد المعدود إلى إغلاق الوردية."); }}>
                نقل للنقد المحصّل
              </Btn>
              <Btn
                size="sm"
                variant="secondary"
                onClick={() => {
                  persist({
                    ...pro,
                    fuelShiftMeta: [
                      {
                        shiftId: latestShiftId || makeId("SM"),
                        attendantName: attName.trim() || "غير محدد",
                        period,
                        calibrationTestLiters: Number(calTest) || 0,
                        managerApproved: Boolean(mgrNote.trim()),
                        managerPinNote: mgrNote.trim(),
                      },
                      ...pro.fuelShiftMeta,
                    ],
                  });
                  toast("success", "تم توثيق بيانات العامل والمعايرة واعتماد الوردية.");
                }}
              >
                حفظ التوثيق
              </Btn>
            </div>
          </div>
        </div>

        {/* Fuel Price Change Log */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <CheckCircle2 size={15} className="text-indigo-600" /> تحديث أسعار الوقود وسجل التغييرات
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <select className={inputCls} value={prType} onChange={(e) => setPrType(e.target.value as FuelTankRecord["fuelType"])}>
              <option value="petrol">بترول</option>
              <option value="diesel">ديزل</option>
              <option value="kerosene">كيروسين</option>
            </select>
            <input type="number" className={inputCls} value={prNew} onChange={(e) => setPrNew(e.target.value)} placeholder="السعر الجديد" />
            <input className={inputCls} value={prReason} onChange={(e) => setPrReason(e.target.value)} placeholder="السبب / القرار" />
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                const np = Number(prNew) || 0;
                if (np <= 0) { toast("warn", "أدخل السعر الجديد."); return; }
                const old = tanks.find((t) => t.fuelType === prType)?.unitPrice ?? 0;
                onUpdateFuelPrice(prType, np);
                persist({
                  ...pro,
                  fuelPriceHistory: [
                    { id: makeId("PR"), timestamp: `${today} ${new Date().toTimeString().slice(0, 5)}`, fuelType: prType, oldPrice: old, newPrice: np, reason: prReason.trim() || "تحديث سعر" },
                    ...pro.fuelPriceHistory,
                  ],
                });
                setPrNew("");
                setPrReason("");
                toast("success", "تم تحديث السعر وتسجيل التاريخ.");
              }}
            >
              تحديث السعر
            </Btn>
          </div>
          {pro.fuelPriceHistory.length > 0 && (
            <div className="max-h-36 overflow-y-auto divide-y divide-line text-xs">
              {pro.fuelPriceHistory.map((h) => (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span>{h.fuelType} • <strong className="num">{h.oldPrice} ← {h.newPrice}</strong> ({h.reason})</span>
                  <span dir="ltr" className="text-[10px] text-muted">{h.timestamp}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 4. GAS STATION PRO PANEL
// =============================================================================
export function GasProSuitePanel({
  companyId,
  companyName,
  today,
  gasStock,
  toast,
  onUpdateGasStock,
}: {
  companyId: string;
  companyName: string;
  today: string;
  gasStock: GasStockRecord[];
  toast: ToastFn;
  onUpdateGasStock: (next: GasStockRecord[]) => void;
}) {
  const [pro, setPro] = useState<StationsProSuiteState>(() => loadStationsProState(companyId));
  const persist = (next: StationsProSuiteState) => {
    setPro(next);
    saveStationsProState(companyId, next);
  };

  // Refill conversion batch
  const [rfSize, setRfSize] = useState<GasCylinderSize>("domestic");
  const [rfCount, setRfCount] = useState("20");
  const [rfKg, setRfKg] = useState("245");
  const rfPreview = useMemo(
    () => computeGasRefillConversion({ size: rfSize, cylindersFilled: Number(rfCount) || 0, kgWithdrawn: Number(rfKg) || 0 }),
    [rfSize, rfCount, rfKg],
  );

  // Cylinder tag/serial
  const [tgCode, setTgCode] = useState("");
  const [tgSize, setTgSize] = useState<GasCylinderSize>("commercial");
  const [tgNotes, setTgNotes] = useState("");

  // Repair damaged
  const [rpSize, setRpSize] = useState<GasCylinderSize>("domestic");
  const [rpQty, setRpQty] = useState("1");

  return (
    <div className="space-y-4">
      {/* Editable Prices & Deposits */}
      <div className="surface-card space-y-3 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
          <Flame size={15} className="text-orange-600" /> تعديل أرصدة وأسعار التعبئة وتأمين الأسطوانات
        </h3>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          {gasStock.map((s) => (
            <div key={s.size} className="rounded-xl border border-line bg-surface-2/40 p-3 text-xs space-y-2">
              <div className="font-extrabold text-navy-900">{GAS_SIZE_LABELS[s.size]}</div>
              <div className="grid grid-cols-3 gap-1.5">
                <label className="text-[10px] text-muted">ممتلئ
                  <input type="number" min="0" value={s.full} onChange={(e) => onUpdateGasStock(gasStock.map((x) => x.size === s.size ? { ...x, full: Math.max(0, Number(e.target.value) || 0) } : x))} className="mt-0.5 h-7 w-full rounded border border-line bg-white px-1 text-center font-bold text-ink" />
                </label>
                <label className="text-[10px] text-muted">فارغ
                  <input type="number" min="0" value={s.empty} onChange={(e) => onUpdateGasStock(gasStock.map((x) => x.size === s.size ? { ...x, empty: Math.max(0, Number(e.target.value) || 0) } : x))} className="mt-0.5 h-7 w-full rounded border border-line bg-white px-1 text-center font-bold text-ink" />
                </label>
                <label className="text-[10px] text-muted">تالف
                  <input type="number" min="0" value={s.damaged} onChange={(e) => onUpdateGasStock(gasStock.map((x) => x.size === s.size ? { ...x, damaged: Math.max(0, Number(e.target.value) || 0) } : x))} className="mt-0.5 h-7 w-full rounded border border-line bg-white px-1 text-center font-bold text-ink" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="text-[10px] text-muted">سعر التعبئة
                  <input type="number" min="0" value={s.unitPrice} onChange={(e) => onUpdateGasStock(gasStock.map((x) => x.size === s.size ? { ...x, unitPrice: Math.max(0, Number(e.target.value) || 0) } : x))} className="mt-0.5 h-7 w-full rounded border border-line bg-white px-1 font-bold text-ink" />
                </label>
                <label className="text-[10px] text-muted">التأمين
                  <input type="number" min="0" value={s.depositValue} onChange={(e) => onUpdateGasStock(gasStock.map((x) => x.size === s.size ? { ...x, depositValue: Math.max(0, Number(e.target.value) || 0) } : x))} className="mt-0.5 h-7 w-full rounded border border-line bg-white px-1 font-bold text-ink" />
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Bulk Tank Refill Conversion */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Calculator size={15} className="text-sky-600" /> دفعة تعبئة من الخزان المركزي وحساب فاقد الغاز
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <Field label="الحجم">
              <select className={inputCls} value={rfSize} onChange={(e) => setRfSize(e.target.value as GasCylinderSize)}>
                {Object.entries(GAS_SIZE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="الأسطوانات المعبأة"><input type="number" className={inputCls} value={rfCount} onChange={(e) => setRfCount(e.target.value)} /></Field>
            <Field label="المسحوب (كجم)"><input type="number" className={inputCls} value={rfKg} onChange={(e) => setRfKg(e.target.value)} /></Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <Badge tone={rfPreview.lossPct > 2 ? "red" : "green"}>
              الوزن القياسي: {rfPreview.expectedKgUsed} كجم | فاقد: {rfPreview.lossKg} كجم ({rfPreview.lossPct}%)
            </Badge>
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                const count = Math.max(1, Math.floor(Number(rfCount) || 0));
                onUpdateGasStock(
                  gasStock.map((s) =>
                    s.size === rfSize ? { ...s, full: s.full + count, empty: Math.max(0, s.empty - count) } : s,
                  ),
                );
                persist({
                  ...pro,
                  gasRefillBatches: [
                    { id: makeId("RF"), date: today, size: rfSize, kgDelivered: Number(rfKg) || 0, cylindersFilled: count, expectedKgUsed: rfPreview.expectedKgUsed, lossKg: rfPreview.lossKg },
                    ...pro.gasRefillBatches,
                  ],
                });
                toast("success", `تم تسجيل تعبئة ${count} أسطوانة وتحديث المخزون.`);
              }}
            >
              ترحيل دفعة تعبئة
            </Btn>
          </div>
        </div>

        {/* Valve Safety & Damaged Repair Lifecycle + Commercial Serial Tags */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <Wrench size={15} className="text-emerald-600" /> صيانة التالفة وفحص الصمامات وترقيم الأسطوانات الكبيرة
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_84px_auto] sm:items-center">
            <select className={inputCls} value={rpSize} onChange={(e) => setRpSize(e.target.value as GasCylinderSize)}>
              {Object.entries(GAS_SIZE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input type="number" min="1" className={inputCls} value={rpQty} onChange={(e) => setRpQty(e.target.value)} />
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => {
                onUpdateGasStock(repairDamagedCylinderStock(gasStock, rpSize, Number(rpQty) || 1));
                toast("success", "تم نقل الأسطوانات المصلّحة من التالف إلى الفارغ.");
              }}
            >
              إصلاح ونقل للفارغ
            </Btn>
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-line pt-2.5">
            <input className={inputCls} value={tgCode} onChange={(e) => setTgCode(e.target.value)} placeholder="كود / QR الأسطوانة" dir="ltr" />
            <select className={inputCls} value={tgSize} onChange={(e) => setTgSize(e.target.value as GasCylinderSize)}>
              <option value="commercial">تجاري 25 كجم</option>
              <option value="large">كبير 45 كجم</option>
            </select>
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                if (!tgCode.trim()) return;
                persist({
                  ...pro,
                  gasCylinderTags: [
                    { id: makeId("TAG"), tagCode: tgCode.trim(), size: tgSize, status: "full", valveCheckedDate: today, notes: tgNotes.trim() },
                    ...pro.gasCylinderTags,
                  ],
                });
                setTgCode("");
                setTgNotes("");
                toast("success", "تم ترقيم الأسطوانة التجارية.");
              }}
            >
              ترقيم وفحص صمام
            </Btn>
          </div>
          {pro.gasCylinderTags.length > 0 && (
            <div className="max-h-28 overflow-y-auto divide-y divide-line text-xs">
              {pro.gasCylinderTags.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-1">
                  <span dir="ltr" className="font-mono font-bold">{t.tagCode}</span>
                  <span className="text-[11px] text-muted">صمام مفحوص: {t.valveCheckedDate}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Print manifest helper reference */}
      <div className="hidden">{companyName}</div>
    </div>
  );
}

export { buildGasManifestHtml, computeDaysHeld };

// =============================================================================
// 5. SOLAR ENERGY PRO PANEL
// =============================================================================
export function SolarProSuitePanel({
  companyId,
  companyName,
  today,
  devices,
  money,
  toast,
  onApplyPresetBundle,
}: {
  companyId: string;
  companyName: string;
  today: string;
  devices: SolarSerialWarrantyRecord[];
  money: (n: number) => string;
  toast: ToastFn;
  onApplyPresetBundle: (lines: SolarBundleLine[], installFee: number) => void;
}) {
  const [pro, setPro] = useState<StationsProSuiteState>(() => loadStationsProState(companyId));
  const persist = (next: StationsProSuiteState) => {
    setPro(next);
    saveStationsProState(companyId, next);
  };

  // System sizing calculator
  const [dailyWh, setDailyWh] = useState("8000");
  const [peakW, setPeakW] = useState("3000");
  const [autoHrs, setAutoHrs] = useState("12");
  const [batType, setBatType] = useState<"lifepo4" | "gel">("lifepo4");
  const sizing = useMemo(
    () =>
      computeSolarSystemSizing({
        dailyLoadWh: Number(dailyWh) || 0,
        peakLoadW: Number(peakW) || 0,
        autonomyHours: Number(autoHrs) || 8,
        batteryType: batType,
      }),
    [dailyWh, peakW, autoHrs, batType],
  );

  // Scrap log
  const [scCust, setScCust] = useState("");
  const [scType, setScType] = useState("جل 200Ah");
  const [scQty, setScQty] = useState("2");
  const [scWeight, setScWeight] = useState("110");
  const [scVal, setScVal] = useState("45000");

  // Warranty claims
  const [clSerial, setClSerial] = useState("");
  const [clCust, setClCust] = useState("");
  const [clIssue, setClIssue] = useState("");

  // Commissioning checklist
  const [cmCust, setCmCust] = useState("");
  const [cmVolt, setCmVolt] = useState("320V DC");
  const [cmEarth, setCmEarth] = useState(true);
  const [cmBrk, setCmBrk] = useState(true);
  const [cmPol, setCmPol] = useState(true);

  return (
    <div className="space-y-4">
      {/* Presets & Sizing Calculator */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Calculator size={15} className="text-amber-600" /> حاسبة تصميم وحجم المنظومة الشمسية
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Field label="الاستهلاك اليومي (Wh)"><input type="number" className={inputCls} value={dailyWh} onChange={(e) => setDailyWh(e.target.value)} /></Field>
            <Field label="ذروة الأحمال (W)"><input type="number" className={inputCls} value={peakW} onChange={(e) => setPeakW(e.target.value)} /></Field>
            <Field label="ساعات احتياط"><input type="number" className={inputCls} value={autoHrs} onChange={(e) => setAutoHrs(e.target.value)} /></Field>
            <Field label="نوع البطاريات">
              <select className={inputCls} value={batType} onChange={(e) => setBatType(e.target.value as "lifepo4" | "gel")}>
                <option value="lifepo4">ليثيوم LiFePO4</option>
                <option value="gel">جل / أسيد</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-amber-50/70 p-3 text-center text-xs">
            <div><div className="text-[10px] text-muted">إنفرتر مقترح</div><strong className="text-amber-900">{sizing.recommendedInverterKw} kW</strong></div>
            <div><div className="text-[10px] text-muted">عدد الألواح (550W)</div><strong className="text-sky-800">{sizing.recommendedPanelsCount} لوح</strong></div>
            <div><div className="text-[10px] text-muted">بنك البطاريات</div><strong className="text-emerald-800">{sizing.batteryKwh} kWh ({sizing.batteryAh}Ah)</strong></div>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(Object.keys(SOLAR_PRESET_TEMPLATES) as Array<keyof typeof SOLAR_PRESET_TEMPLATES>).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  const tpl = SOLAR_PRESET_TEMPLATES[k];
                  onApplyPresetBundle(tpl.lines, tpl.installFee);
                  toast("success", `تم تحميل قالب: ${tpl.label}`);
                }}
                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
              >
                {SOLAR_PRESET_TEMPLATES[k].label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrap Battery Detailed Ledger */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <BatteryCharging size={15} className="text-emerald-600" /> سجل البطاريات السكراب (الوزن والحالة والعميل)
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <input className={inputCls} value={scCust} onChange={(e) => setScCust(e.target.value)} placeholder="العميل" />
            <input className={inputCls} value={scType} onChange={(e) => setScType(e.target.value)} placeholder="النوع" />
            <input type="number" className={inputCls} value={scQty} onChange={(e) => setScQty(e.target.value)} placeholder="العدد" />
            <input type="number" className={inputCls} value={scWeight} onChange={(e) => setScWeight(e.target.value)} placeholder="الوزن كجم" />
            <input type="number" className={inputCls} value={scVal} onChange={(e) => setScVal(e.target.value)} placeholder="قيمة الخصم" />
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                persist({
                  ...pro,
                  solarScrapLog: [
                    { id: makeId("SCR"), date: today, customerName: scCust.trim() || "عميل مباشر", batteryType: scType.trim() || "بطارية", qty: Math.max(1, Number(scQty) || 1), weightKg: Number(scWeight) || 0, condition: "dead", deductionValue: Number(scVal) || 0 },
                    ...pro.solarScrapLog,
                  ],
                });
                setScCust("");
                toast("success", "تم توثيق دفعة البطاريات السكراب بالوزن.");
              }}
            >
              توثيق رجيع
            </Btn>
          </div>
          {pro.solarScrapLog.length > 0 && (
            <div className="max-h-32 overflow-y-auto divide-y divide-line text-xs">
              {pro.solarScrapLog.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-1.5">
                  <span><strong>{s.customerName}</strong> • {s.qty}× {s.batteryType} ({s.weightKg} كجم)</span>
                  <span className="num font-bold text-amber-700">{money(s.deductionValue)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Warranty Claims & Commissioning Checklist */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <ShieldCheck size={15} className="text-sky-600" /> مطالبات الضمان وشهادة الضمان الرسمية
            </h3>
            {devices.length > 0 && (
              <Btn
                size="sm"
                variant="secondary"
                onClick={() => {
                  const d = devices[0];
                  openHtmlPrintPreview(
                    buildSolarWarrantyCertificateHtml({
                      companyName,
                      serialNo: d.serialNo,
                      categoryLabel: d.category,
                      model: d.model,
                      customerName: d.customerName,
                      soldDate: d.soldDate,
                      expiryDate: d.soldDate,
                      warrantyMonths: d.warrantyMonths,
                    }),
                  );
                }}
              >
                <Printer size={12} /> طباعة شهادة ضمان
              </Btn>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input className={inputCls} value={clSerial} onChange={(e) => setClSerial(e.target.value)} placeholder="السيريال" dir="ltr" />
            <input className={inputCls} value={clCust} onChange={(e) => setClCust(e.target.value)} placeholder="العميل" />
            <input className={inputCls} value={clIssue} onChange={(e) => setClIssue(e.target.value)} placeholder="العطل" />
            <Btn
              size="sm"
              variant="primary"
              onClick={() => {
                if (!clSerial.trim()) { toast("warn", "أدخل رقم السيريال."); return; }
                persist({
                  ...pro,
                  solarClaims: [
                    { id: makeId("CLM"), date: today, serialNo: clSerial.trim(), customerName: clCust.trim() || "—", issue: clIssue.trim() || "فحص ضمان", status: "inspecting" },
                    ...pro.solarClaims,
                  ],
                });
                setClSerial("");
                setClIssue("");
                toast("success", "تم فتح مطالبة ضمان.");
              }}
            >
              فتح مطالبة
            </Btn>
          </div>
          {pro.solarClaims.length > 0 && (
            <div className="max-h-32 overflow-y-auto divide-y divide-line text-xs">
              {pro.solarClaims.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span><strong dir="ltr" className="font-mono">{c.serialNo}</strong> • {c.customerName} — {c.issue}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const order: SolarWarrantyClaim["status"][] = ["inspecting", "replaced", "rejected"];
                      const next = order[(order.indexOf(c.status) + 1) % order.length];
                      persist({ ...pro, solarClaims: pro.solarClaims.map((x) => x.id === c.id ? { ...x, status: next } : x) });
                    }}
                  >
                    <Badge tone={c.status === "replaced" ? "green" : c.status === "rejected" ? "red" : "amber"}>
                      {SOLAR_CLAIM_LABELS[c.status]}
                    </Badge>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Commissioning Checklist */}
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
            <ClipboardCheck size={15} className="text-indigo-600" /> قائمة فحص التركيب والتسليم (Commissioning)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} value={cmCust} onChange={(e) => setCmCust(e.target.value)} placeholder="العميل / الموقع" />
            <input className={inputCls} value={cmVolt} onChange={(e) => setCmVolt(e.target.value)} placeholder="فولتية السلاسل (مثال: 320V DC)" dir="ltr" />
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-bold">
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={cmEarth} onChange={(e) => setCmEarth(e.target.checked)} /> التأريض سليم</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={cmBrk} onChange={(e) => setCmBrk(e.target.checked)} /> القواطع والحماية</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={cmPol} onChange={(e) => setCmPol(e.target.checked)} /> فحص القطبية</label>
          </div>
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!cmCust.trim()) { toast("warn", "أدخل اسم العميل / الموقع."); return; }
              const rec: SolarCommissioningChecklist = { id: makeId("CM"), date: today, customerName: cmCust.trim(), earthingOk: cmEarth, breakersOk: cmBrk, polarityOk: cmPol, stringVoltage: cmVolt.trim() || "—", signedBy: cmCust.trim() };
              persist({ ...pro, solarChecklists: [rec, ...pro.solarChecklists] });
              setCmCust("");
              toast("success", "تم حفظ محضر فحص وتسليم المنظومة.");
            }}
          >
            <CheckCircle2 size={13} /> حفظ محضر التسليم
          </Btn>
          {pro.solarChecklists.length > 0 && (
            <div className="max-h-28 overflow-y-auto divide-y divide-line text-xs">
              {pro.solarChecklists.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-1">
                  <span><strong>{m.customerName}</strong> • <span dir="ltr">{m.stringVoltage}</span></span>
                  <Badge tone={m.earthingOk && m.breakersOk && m.polarityOk ? "green" : "amber"}>
                    {m.earthingOk && m.breakersOk && m.polarityOk ? "معتمد ومسلّم" : "ملاحظات"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
