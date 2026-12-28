"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Egg,
  Plus,
  Scale,
  Sprout,
  Syringe,
  Trash2,
} from "lucide-react";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { round2, type CurCode } from "@/lib/format";
import type { EntryInput } from "@/lib/accounting";
import type { Party } from "@/lib/demo-data";
import {
  buildFlockFeedIssueEntryInput,
  buildFlockSettlementEntryInput,
  computeFlockMetrics,
  type AgriOpsState,
  type FeedStage,
  type PoultryDailyLog,
  type PoultryFlockRecord,
} from "@/lib/agri-ops";
import {
  addDaysToIso,
  buildFlockAlerts,
  computeBroilerEpef,
  computeLayerMetrics,
  computeNetPoultryWeight,
  diffDaysIso,
  generateStandardBroilerVaccines,
} from "@/lib/agri-pro-suite";

const CARD =
  "rounded-3xl border border-line/90 bg-white/95 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";
const makeId = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

interface Props {
  state: AgriOpsState;
  persist: (next: AgriOpsState) => void;
  today: string;
  cur: CurCode;
  rate: number;
  money: (n: number) => string;
  parties?: Party[];
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

const FEED_STAGES: FeedStage[] = ["بادي", "نامي", "ناهي", "بياض"];

export function PoultryTab({ state, persist, today, cur, rate, money, parties = [], submitEntry, toast }: Props) {
  const [showNewFlock, setShowNewFlock] = useState(false);
  const [targetFlockId, setTargetFlockId] = useState(state.flocks[0]?.id ?? "");

  // New Flock Form (strictly empty initial values)
  const [fName, setFName] = useState("");
  const [fHouse, setFHouse] = useState("");
  const [fBreed, setFBreed] = useState("");
  const [fKind, setFKind] = useState<"broiler" | "layer">("broiler");
  const [fStartDate, setFStartDate] = useState(today);
  const [fInitialChicks, setFInitialChicks] = useState("");
  const [fChicksCost, setFChicksCost] = useState("");
  const [fDefaultFeedCost, setFDefaultFeedCost] = useState("");
  const [fEggPrice, setFEggPrice] = useState("");

  // Daily Log Form (strictly empty numeric values — no hardcoded 12 / 240 / 235!)
  const [deadLog, setDeadLog] = useState("");
  const [feedLogKg, setFeedLogKg] = useState("");
  const [feedStage, setFeedStage] = useState<FeedStage>("بادي");
  const [feedUnitCost, setFeedUnitCost] = useState("");
  const [waterL, setWaterL] = useState("");
  const [sampleWt, setSampleWt] = useState("");
  const [tempC, setTempC] = useState("");
  const [humidityPct, setHumidityPct] = useState("");
  const [eggGood, setEggGood] = useState("");
  const [eggDmg, setEggDmg] = useState("");
  const [medNote, setMedNote] = useState("");
  const [withdrawDays, setWithdrawDays] = useState("");
  const [postFeedEntry, setPostFeedEntry] = useState(true);

  // Net Poultry Sale / Tare Weight Calculator
  const [showSaleCalc, setShowSaleCalc] = useState<string | null>(null);
  const [grossKg, setGrossKg] = useState("");
  const [cratesCnt, setCratesCnt] = useState("");
  const [crateTare, setCrateTare] = useState("2");
  const [pricePerKg, setPricePerKg] = useState("");
  const [manureRevInput, setManureRevInput] = useState("");
  const [salePartyId, setSalePartyId] = useState("");

  const customers = useMemo(() => parties.filter((p) => p.active !== false && p.kind === "customer"), [parties]);
  const selectedFlock = useMemo(
    () => state.flocks.find((f) => f.id === targetFlockId) ?? state.flocks[0],
    [state.flocks, targetFlockId],
  );

  const handleCreateFlock = () => {
    const chicks = Math.max(0, Math.round(Number(fInitialChicks) || 0));
    if (!fName.trim() || chicks <= 0) {
      toast("error", "أدخل اسم الدورة وعدد الطيور/الكتاكيت.");
      return;
    }
    const newFlock: PoultryFlockRecord = {
      id: makeId("FL"),
      cycleName: fName.trim(),
      houseName: fHouse.trim() || undefined,
      breed: fBreed.trim() || undefined,
      kind: fKind,
      startDate: fStartDate || today,
      initialChicks: chicks,
      mortalityTotal: 0,
      chicksCost: round2(Math.max(0, Number(fChicksCost) || 0)),
      feedCost: 0,
      vaccinesCost: 0,
      heatingGasCost: 0,
      litterAndLaborCost: 0,
      feedConsumedKg: 0,
      liveWeightSoldKg: 0,
      birdSalesRevenue: 0,
      manureRevenue: 0,
      eggTraysToday: 0,
      eggTraysDamaged: 0,
      eggTrayPrice: round2(Math.max(0, Number(fEggPrice) || 0)),
      dailyFeedCost: 0,
      defaultFeedUnitCost: round2(Math.max(0, Number(fDefaultFeedCost) || 0)) || undefined,
      closed: false,
      dailyLogs: [],
      vaccines: [],
    };
    persist({ ...state, flocks: [newFlock, ...state.flocks] });
    setTargetFlockId(newFlock.id);
    setFName("");
    setFHouse("");
    setFBreed("");
    setFInitialChicks("");
    setFChicksCost("");
    setFDefaultFeedCost("");
    setFEggPrice("");
    setShowNewFlock(false);
    toast("success", `تم فتح دورة جديدة: «${newFlock.cycleName}».`);
  };

  const handleLogDaily = () => {
    if (!selectedFlock || selectedFlock.closed) {
      toast("warn", "اختر دورة نشطة أولاً.");
      return;
    }
    const dead = Math.max(0, Math.round(Number(deadLog) || 0));
    const kg = round2(Math.max(0, Number(feedLogKg) || 0));
    const unitCost = round2(
      Math.max(0, Number(feedUnitCost) || selectedFlock.defaultFeedUnitCost || 0),
    );
    const eGood = Math.max(0, Math.round(Number(eggGood) || 0));
    const eDmg = Math.max(0, Math.round(Number(eggDmg) || 0));
    const wDays = Math.max(0, Math.round(Number(withdrawDays) || 0));

    if (dead === 0 && kg === 0 && eGood === 0 && eDmg === 0 && !medNote.trim() && !sampleWt && !tempC) {
      toast("error", "أدخل قراءة يومية واحدة على الأقل (نافق، علف، بيض، وزن، حرارة، أو علاج).");
      return;
    }

    if (postFeedEntry && kg > 0) {
      if (unitCost <= 0) {
        toast("error", "أدخل تكلفة كيلو العلف الفعلية لترحيل قيد الصرف من المخزون.");
        return;
      }
      const feedEntry = buildFlockFeedIssueEntryInput({
        date: today,
        cycleName: selectedFlock.cycleName,
        feedStage,
        kg,
        unitCost,
        cur,
        rate,
      });
      if (feedEntry) {
        const res = submitEntry(feedEntry, "post");
        if (!res.ok) {
          toast("error", res.errors[0] || "تعذر ترحيل قيد صرف العلف.");
          return;
        }
      }
    }

    const logFeedCost = round2(kg * unitCost);
    const ageDays = Math.max(1, diffDaysIso(selectedFlock.startDate, today) + 1);
    const newLog: PoultryDailyLog = {
      id: makeId("DL"),
      date: today,
      ageDays,
      mortality: dead,
      feedKg: kg,
      feedStage,
      feedUnitCost: unitCost,
      waterLiters: Number(waterL) || undefined,
      avgWeightKg: Number(sampleWt) || undefined,
      tempC: tempC !== "" ? Number(tempC) : undefined,
      humidityPct: humidityPct !== "" ? Number(humidityPct) : undefined,
      eggTraysGood: eGood || undefined,
      eggTraysDamaged: eDmg || undefined,
      medicationNote: medNote.trim() || undefined,
      withdrawalDays: wDays || undefined,
    };

    const nextWithdrawUntil =
      wDays > 0 ? addDaysToIso(today, wDays) : selectedFlock.withdrawalUntil;

    persist({
      ...state,
      flocks: state.flocks.map((f) =>
        f.id === selectedFlock.id
          ? {
              ...f,
              mortalityTotal: f.mortalityTotal + dead,
              feedConsumedKg: round2(f.feedConsumedKg + kg),
              feedCost: round2(f.feedCost + logFeedCost),
              dailyFeedCost: logFeedCost > 0 ? logFeedCost : f.dailyFeedCost,
              avgSampleWeightKg: Number(sampleWt) || f.avgSampleWeightKg,
              eggTraysToday: eGood > 0 ? eGood : f.eggTraysToday,
              eggTraysDamaged: eDmg > 0 ? eDmg : f.eggTraysDamaged,
              withdrawalUntil: nextWithdrawUntil,
              dailyLogs: [newLog, ...(f.dailyLogs ?? [])].slice(0, 120),
            }
          : f,
      ),
    });

    setDeadLog("");
    setFeedLogKg("");
    setWaterL("");
    setSampleWt("");
    setTempC("");
    setHumidityPct("");
    setEggGood("");
    setEggDmg("");
    setMedNote("");
    setWithdrawDays("");
    toast("success", `تم تسجيل القراءة اليومية (عمر ${ageDays} يوم) للدورة «${selectedFlock.cycleName}».`);
  };

  const handleGenerateVaccines = (flockId: string) => {
    persist({
      ...state,
      flocks: state.flocks.map((f) =>
        f.id === flockId ? { ...f, vaccines: generateStandardBroilerVaccines(f.startDate, f.id.slice(0, 4)) } : f,
      ),
    });
    toast("success", "تم توليد جدول التحصين القياسي للدورة.");
  };

  const toggleVaccineDone = (flockId: string, vacId: string) => {
    persist({
      ...state,
      flocks: state.flocks.map((f) => {
        if (f.id !== flockId) return f;
        const nextVaccines = (f.vaccines ?? []).map((v) =>
          v.id === vacId ? { ...v, done: !v.done } : v,
        );
        const marked = nextVaccines.find((v) => v.id === vacId);
        const withdrawalUntil =
          marked?.done && marked.withdrawalDays
            ? addDaysToIso(today, marked.withdrawalDays)
            : f.withdrawalUntil;
        return { ...f, vaccines: nextVaccines, withdrawalUntil };
      }),
    });
  };

  const handleRecordBirdSale = (flockId: string) => {
    const flock = state.flocks.find((f) => f.id === flockId);
    if (!flock) return;
    const netKg = computeNetPoultryWeight({
      grossWeightKg: Number(grossKg) || 0,
      cratesCount: Number(cratesCnt) || 0,
      crateTareKg: Number(crateTare) || 0,
    });
    const saleRev = round2(netKg * Math.max(0, Number(pricePerKg) || 0));
    const manure = round2(Math.max(0, Number(manureRevInput) || 0));
    if (netKg <= 0 && manure <= 0) {
      toast("error", "أدخل الوزن الصافي أو إيراد السماد.");
      return;
    }
    persist({
      ...state,
      flocks: state.flocks.map((f) =>
        f.id === flockId
          ? {
              ...f,
              liveWeightSoldKg: round2(f.liveWeightSoldKg + netKg),
              birdSalesRevenue: round2(f.birdSalesRevenue + saleRev),
              manureRevenue: round2(f.manureRevenue + manure),
            }
          : f,
      ),
    });
    setGrossKg("");
    setCratesCnt("");
    setPricePerKg("");
    setManureRevInput("");
    setShowSaleCalc(null);
    toast("success", `تم إضافة دفعة بيع صافي ${netKg} كجم (${money(saleRev + manure)}).`);
  };

  const handleCloseFlock = (flockId: string) => {
    const flock = state.flocks.find((f) => f.id === flockId);
    if (!flock || flock.closed) return;
    const m = computeFlockMetrics(flock);
    // Avoid double-crediting inventory 1131 for feed already expensed during daily logs.
    const alreadyExpensedFeed = (flock.dailyLogs ?? []).reduce(
      (s, l) => s + round2(l.feedKg * l.feedUnitCost),
      0,
    );
    const entry = buildFlockSettlementEntryInput({
      date: today,
      cycleName: flock.cycleName,
      totalRevenue: m.totalRevenue,
      totalCost: m.totalCost,
      alreadyExpensedCost: alreadyExpensedFeed,
      partyId: salePartyId || undefined,
      cur,
      rate,
    });
    if (entry.lines.length > 0) {
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل تصفية الدورة.");
        return;
      }
    }
    persist({
      ...state,
      flocks: state.flocks.map((f) =>
        f.id === flockId ? { ...f, closed: true, closedDate: today } : f,
      ),
    });
    toast("success", `تم إقفال وتصفية ${flock.cycleName} — صافي الربح: ${money(m.netProfit)}.`);
  };

  const handleDeleteFlock = (id: string) => {
    persist({ ...state, flocks: state.flocks.filter((f) => f.id !== id) });
    toast("info", "تم حذف الدورة.");
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-extrabold text-ink">
          الدورات والعنابر النشطة ({state.flocks.filter((f) => !f.closed).length})
        </div>
        <Btn variant="primary" size="sm" onClick={() => setShowNewFlock((v) => !v)}>
          <Plus className="h-4 w-4" /> فتح دورة / عنبر جديد
        </Btn>
      </div>

      {/* New Flock Form */}
      {showNewFlock && (
        <section className={`${CARD} space-y-3 border-emerald-200 bg-emerald-50/40 p-5`}>
          <h3 className="text-sm font-extrabold text-emerald-900">بيانات الدورة الجديدة</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="اسم الدورة *">
              <input className={inputCls} value={fName} onChange={(e) => setFName(e.target.value)} placeholder="مثال: دورة لاحم #1" />
            </Field>
            <Field label="العنبر / الحظيرة">
              <input className={inputCls} value={fHouse} onChange={(e) => setFHouse(e.target.value)} placeholder="عنبر 1" />
            </Field>
            <Field label="النوع">
              <select className={inputCls} value={fKind} onChange={(e) => setFKind(e.target.value as "broiler" | "layer")}>
                <option value="broiler">لاحم (تسمين)</option>
                <option value="layer">بيّاض (إنتاج بيض)</option>
              </select>
            </Field>
            <Field label="السلالة">
              <input className={inputCls} value={fBreed} onChange={(e) => setFBreed(e.target.value)} placeholder="كوب / روس / هاي لاين" />
            </Field>
            <Field label="تاريخ الإدخال">
              <input type="date" className={inputCls} value={fStartDate} onChange={(e) => setFStartDate(e.target.value)} />
            </Field>
            <Field label="عدد الكتاكيت / الطيور *">
              <input type="number" className={inputCls} value={fInitialChicks} onChange={(e) => setFInitialChicks(e.target.value)} placeholder="0" />
            </Field>
            <Field label="تكلفة الكتاكيت الإجمالية">
              <input type="number" className={inputCls} value={fChicksCost} onChange={(e) => setFChicksCost(e.target.value)} placeholder="0" />
            </Field>
            {fKind === "broiler" ? (
              <Field label="تكلفة كيلو العلف الافتراضية">
                <input type="number" className={inputCls} value={fDefaultFeedCost} onChange={(e) => setFDefaultFeedCost(e.target.value)} placeholder="من سعر الشراء الفعلي" />
              </Field>
            ) : (
              <Field label="سعر طبق البيض">
                <input type="number" className={inputCls} value={fEggPrice} onChange={(e) => setFEggPrice(e.target.value)} placeholder="0" />
              </Field>
            )}
          </div>
          <div className="flex gap-2">
            <Btn variant="success" size="sm" onClick={handleCreateFlock}>إنشاء الدورة</Btn>
            <Btn variant="ghost" size="sm" onClick={() => setShowNewFlock(false)}>إلغاء</Btn>
          </div>
        </section>
      )}

      {/* Daily Log Form */}
      {state.flocks.length > 0 && (
        <section className={`${CARD} p-5`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Activity className="h-5 w-5 text-blue-600" />
              تسجيل القراءة اليومية للدورة (مؤرخة ومرتبطة بالمخزون)
            </h2>
            <label className="flex items-center gap-2 text-xs font-bold text-ink">
              <input type="checkbox" checked={postFeedEntry} onChange={(e) => setPostFeedEntry(e.target.checked)} />
              ترحيل قيد صرف العلف من المخزون (1131 ← 5101)
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="الدورة / العنبر">
              <select className={inputCls} value={selectedFlock?.id ?? ""} onChange={(e) => setTargetFlockId(e.target.value)}>
                {state.flocks.map((f) => (
                  <option key={f.id} value={f.id}>{f.cycleName}{f.closed ? " (مقفلة)" : ""}</option>
                ))}
              </select>
            </Field>
            <Field label="النافق اليوم">
              <input type="number" className={inputCls} value={deadLog} onChange={(e) => setDeadLog(e.target.value)} placeholder="0" />
            </Field>
            <Field label="مرحلة العلف">
              <select className={inputCls} value={feedStage} onChange={(e) => setFeedStage(e.target.value as FeedStage)}>
                {FEED_STAGES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </Field>
            <Field label="العلف المستهلك (كجم)">
              <input type="number" className={inputCls} value={feedLogKg} onChange={(e) => setFeedLogKg(e.target.value)} placeholder="0" />
            </Field>
            <Field label="تكلفة الكيلو الفعلية">
              <input
                type="number"
                className={inputCls}
                value={feedUnitCost}
                onChange={(e) => setFeedUnitCost(e.target.value)}
                placeholder={selectedFlock?.defaultFeedUnitCost ? String(selectedFlock.defaultFeedUnitCost) : "أدخل التكلفة"}
              />
            </Field>
            <Field label="الماء المستهلك (لتر)">
              <input type="number" className={inputCls} value={waterL} onChange={(e) => setWaterL(e.target.value)} placeholder="اختياري" />
            </Field>
            <Field label="متوسط وزن العينة (كجم)">
              <input type="number" step="0.01" className={inputCls} value={sampleWt} onChange={(e) => setSampleWt(e.target.value)} placeholder="مثال: 1.65" />
            </Field>
            <Field label="حرارة / رطوبة العنبر">
              <div className="flex gap-2">
                <input type="number" className={inputCls} value={tempC} onChange={(e) => setTempC(e.target.value)} placeholder="°م" />
                <input type="number" className={inputCls} value={humidityPct} onChange={(e) => setHumidityPct(e.target.value)} placeholder="%" />
              </div>
            </Field>
            <Field label="أطباق بيض (سليم / كسر)">
              <div className="flex gap-2">
                <input type="number" className={inputCls} value={eggGood} onChange={(e) => setEggGood(e.target.value)} placeholder="سليم" />
                <input type="number" className={inputCls} value={eggDmg} onChange={(e) => setEggDmg(e.target.value)} placeholder="كسر" />
              </div>
            </Field>
            <Field label="دواء / فترة سحب (يوم)">
              <div className="flex gap-2">
                <input className={inputCls} value={medNote} onChange={(e) => setMedNote(e.target.value)} placeholder="ملاحظة علاج" />
                <input type="number" className="h-10 w-20 rounded-lg border border-line bg-surface px-2 text-xs font-bold" value={withdrawDays} onChange={(e) => setWithdrawDays(e.target.value)} placeholder="سحب" />
              </div>
            </Field>
          </div>
          <div className="mt-3">
            <Btn variant="primary" onClick={handleLogDaily}>تسجيل القراءة اليومية</Btn>
          </div>
        </section>
      )}

      {/* Empty State or Flock Cards */}
      {state.flocks.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line bg-white p-10 text-center">
          <Sprout className="mx-auto mb-2 h-9 w-9 text-emerald-500/70" />
          <div className="text-sm font-extrabold text-ink">لا توجد دورات دواجن مسجلة بعد</div>
          <p className="mt-1 text-xs text-muted">افتح دورة لاحم أو بيّاض للبدء بمتابعة النافق ومعامل FCR ومؤشر EPEF وجدول التحصينات.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {state.flocks.map((f) => {
            const m = computeFlockMetrics(f);
            const ageDays = Math.max(1, diffDaysIso(f.startDate, f.closedDate ?? today) + 1);
            const livabilityPct = round2(Math.max(0, 100 - m.mortalityPct));
            const epef = computeBroilerEpef({
              livabilityPct,
              avgWeightKg: f.avgSampleWeightKg ?? (f.liveWeightSoldKg > 0 && m.liveBirds > 0 ? round2(f.liveWeightSoldKg / m.liveBirds) : 0),
              ageDays,
              fcr: m.fcr,
            });
            const layerM = computeLayerMetrics({
              liveBirds: m.liveBirds,
              goodTraysToday: f.eggTraysToday,
              damagedTraysToday: f.eggTraysDamaged,
              trayPrice: f.eggTrayPrice,
              dailyFeedCost: f.dailyFeedCost,
            });
            const alerts = buildFlockAlerts(f, today);

            return (
              <section key={f.id} className={`${CARD} space-y-4 p-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-base font-extrabold text-ink">
                      {f.kind === "layer" ? <Egg className="h-5 w-5 text-amber-500" /> : <Sprout className="h-5 w-5 text-emerald-600" />}
                      {f.cycleName}
                    </h3>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {f.houseName ? `${f.houseName} · ` : ""}
                      {f.breed ? `${f.breed} · ` : ""}
                      العمر: {ageDays} يوم · تاريخ البدء: {f.startDate}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={f.closed ? "gray" : "green"}>{f.closed ? "مصفاة ومقفلة" : "دورة نشطة"}</Badge>
                    <button
                      type="button"
                      onClick={() => handleDeleteFlock(f.id)}
                      aria-label={`حذف ${f.cycleName}`}
                      className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Smart Alerts */}
                {alerts.length > 0 && (
                  <div className="space-y-1.5">
                    {alerts.map((a, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                          a.level === "critical"
                            ? "border-rose-200 bg-rose-50 text-rose-800"
                            : "border-amber-200 bg-amber-50 text-amber-900"
                        }`}
                      >
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        {a.message}
                      </div>
                    ))}
                  </div>
                )}

                {/* KPI Strip */}
                <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <div className="text-muted">الحي المتبقي</div>
                    <div className="num text-base font-extrabold text-ink">{m.liveBirds}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <div className="text-muted">نسبة النفوق</div>
                    <div className={`num text-base font-extrabold ${m.mortalityPct >= 5 ? "text-rose-600" : "text-ink"}`}>{m.mortalityPct}%</div>
                  </div>
                  {f.kind === "broiler" ? (
                    <>
                      <div className="rounded-xl bg-blue-50 p-2.5">
                        <div className="text-blue-700">معامل FCR</div>
                        <div className="num text-base font-extrabold text-blue-800">{m.fcr}</div>
                      </div>
                      <div className="rounded-xl bg-emerald-50 p-2.5">
                        <div className="text-emerald-700">مؤشر EPEF</div>
                        <div className="num text-base font-extrabold text-emerald-800">{epef}</div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="rounded-xl bg-amber-50 p-2.5">
                        <div className="text-amber-700">Hen-Day %</div>
                        <div className="num text-base font-extrabold text-amber-800">{layerM.henDayPct}%</div>
                      </div>
                      <div className="rounded-xl bg-emerald-50 p-2.5">
                        <div className="text-emerald-700">هامش البيض اليومي</div>
                        <div className="num text-base font-extrabold text-emerald-800">{money(layerM.dailyMargin)}</div>
                      </div>
                    </>
                  )}
                </div>

                {f.kind === "layer" && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge tone="amber">أطباق سليمة: {f.eggTraysToday}</Badge>
                    <Badge tone="red">كسر/تالف: {layerM.damagedPct}%</Badge>
                    <Badge tone="blue">تكلفة الطبق (علف): {money(layerM.costPerTray)}</Badge>
                  </div>
                )}

                {f.kind === "broiler" && (
                  <div className="space-y-1.5 rounded-2xl border border-line bg-slate-50/70 p-3 text-xs">
                    <div className="flex justify-between"><span>تكلفة الكيلو الحي:</span><strong>{money(m.costPerKg)}</strong></div>
                    <div className="flex justify-between"><span>إجمالي التكاليف:</span><strong>{money(m.totalCost)}</strong></div>
                    <div className="flex justify-between"><span>المبيعات ({f.liveWeightSoldKg} كجم + سماد):</span><strong>{money(m.totalRevenue)}</strong></div>
                    <div className="flex justify-between border-t border-line pt-1.5 text-sm font-extrabold">
                      <span>صافي ربح الدورة:</span>
                      <span className={m.netProfit >= 0 ? "text-emerald-700" : "text-rose-600"}>{money(m.netProfit)}</span>
                    </div>
                  </div>
                )}

                {/* Vaccination Schedule */}
                <div className="space-y-2 rounded-2xl border border-line p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-ink">
                    <span className="flex items-center gap-1.5"><Syringe className="h-4 w-4 text-blue-600" /> جدول التحصينات</span>
                    {(!f.vaccines || f.vaccines.length === 0) && f.kind === "broiler" && !f.closed && (
                      <Btn variant="outline" size="sm" onClick={() => handleGenerateVaccines(f.id)}>توليد الجدول القياسي</Btn>
                    )}
                  </div>
                  {(f.vaccines ?? []).length > 0 && (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {(f.vaccines ?? []).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => toggleVaccineDone(f.id, v.id)}
                          className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-right text-[11px] font-bold transition ${
                            v.done
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : v.dueDate < today
                                ? "border-amber-300 bg-amber-50 text-amber-900"
                                : "border-line bg-white text-ink hover:border-blue-300"
                          }`}
                        >
                          <span>{v.done && <CheckCircle2 className="ml-1 inline h-3.5 w-3.5" />}يوم {v.dayAge}: {v.name}</span>
                          <span className="font-mono text-[10px] opacity-80">{v.dueDate}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Broiler Sale with Crate Tare Weight & Settlement */}
                {f.kind === "broiler" && !f.closed && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <Btn variant="outline" size="sm" onClick={() => setShowSaleCalc(showSaleCalc === f.id ? null : f.id)}>
                        <Scale className="h-3.5 w-3.5" /> تسجيل بيع بالوزن الصافي (مع الأقفاص)
                      </Btn>
                      <Btn variant="success" size="sm" onClick={() => handleCloseFlock(f.id)}>
                        تصفية وإقفال الدورة
                      </Btn>
                    </div>
                    {showSaleCalc === f.id && (
                      <div className="space-y-2 rounded-2xl border border-blue-200 bg-blue-50/40 p-3 text-xs">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                          <Field label="الوزن القائم (كجم)"><input type="number" className={inputCls} value={grossKg} onChange={(e) => setGrossKg(e.target.value)} /></Field>
                          <Field label="عدد الأقفاص"><input type="number" className={inputCls} value={cratesCnt} onChange={(e) => setCratesCnt(e.target.value)} /></Field>
                          <Field label="وزن القفص الفارغ"><input type="number" className={inputCls} value={crateTare} onChange={(e) => setCrateTare(e.target.value)} /></Field>
                          <Field label="سعر الكيلو"><input type="number" className={inputCls} value={pricePerKg} onChange={(e) => setPricePerKg(e.target.value)} /></Field>
                          <Field label="إيراد السبلة/السماد"><input type="number" className={inputCls} value={manureRevInput} onChange={(e) => setManureRevInput(e.target.value)} /></Field>
                        </div>
                        {customers.length > 0 && (
                          <Field label="التاجر/العميل (اختياري للبيع الآجل عند التصفية)">
                            <select className={inputCls} value={salePartyId} onChange={(e) => setSalePartyId(e.target.value)}>
                              <option value="">نقدي (1101)</option>
                              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                          </Field>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-blue-900">
                            الصافي: {computeNetPoultryWeight({ grossWeightKg: Number(grossKg) || 0, cratesCount: Number(cratesCnt) || 0, crateTareKg: Number(crateTare) || 0 })} كجم
                          </span>
                          <Btn variant="primary" size="sm" onClick={() => handleRecordBirdSale(f.id)}>إضافة دفعة البيع</Btn>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Historical Daily Logs */}
                {(f.dailyLogs ?? []).length > 0 && (
                  <div className="overflow-x-auto rounded-2xl border border-line">
                    <table className="w-full text-right text-[11px]">
                      <thead className="bg-slate-50 font-bold text-muted">
                        <tr>
                          <th className="px-2 py-1.5">التاريخ/العمر</th>
                          <th className="px-2 py-1.5">نافق</th>
                          <th className="px-2 py-1.5">علف</th>
                          <th className="px-2 py-1.5">وزن/حرارة</th>
                          <th className="px-2 py-1.5">ملاحظات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {(f.dailyLogs ?? []).slice(0, 6).map((l) => (
                          <tr key={l.id}>
                            <td className="px-2 py-1.5 font-mono">{l.date} (ي{l.ageDays})</td>
                            <td className="px-2 py-1.5 font-bold text-rose-600">{l.mortality}</td>
                            <td className="px-2 py-1.5">{l.feedKg} كجم ({l.feedStage})</td>
                            <td className="px-2 py-1.5">{l.avgWeightKg ? `${l.avgWeightKg}ك` : "—"} {l.tempC !== undefined ? `· ${l.tempC}°` : ""}</td>
                            <td className="px-2 py-1.5 text-muted">{l.medicationNote || (l.eggTraysGood ? `${l.eggTraysGood} طبق` : "—")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
