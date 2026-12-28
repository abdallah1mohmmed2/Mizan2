"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowDownLeft, ArrowUpLeft, BarChart3, Boxes, FileSpreadsheet, HandCoins, Info, Landmark,
  LayoutGrid, Package, Printer, Ruler, ShoppingBag, ShoppingCart, TrendingUp, Truck, Users, Wallet, XCircle,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { Badge, Btn, Panel } from "../ui/ui";
import { DataTable, type Col } from "../ui/DataTable";
import { DailyChart, MonthlyChart } from "./Charts";
import { CosmicActionGrid } from "./CosmicActionGrid";
import type { JEntry } from "@/lib/demo-data";
import {
  accountBalance, accountOriginalBalance, creditStatus, dailySales, entryTotalBase, monthlySeries, partyBalances,
  pctChange, periodStats, rangeFor, TYPE_LABEL, type PeriodKey,
} from "@/lib/accounting";
import { CURRENCIES, fmtDate, fmtDateLong, fmtNum, localISODate } from "@/lib/format";
import { loadQuickActionIds, QUICK_ACTIONS_EVENT } from "@/lib/app-prefs";
import { BUSINESS_PROFILE_EVENT, CORE_ENGINES, getActiveCoreEngines } from "@/lib/business-profiles";
import { loadMeteringInvoices, loadQuotes } from "@/lib/extra-modules-store";

const PERIODS: { k: PeriodKey; l: string }[] = [
  { k: "month", l: "هذا الشهر" },
  { k: "lastMonth", l: "الشهر السابق" },
  { k: "ytd", l: "منذ بداية السنة" },
];

type DashboardTab = "stats" | "actions";
const DASHBOARD_TAB_KEY = "mizan-dashboard-tab";
const DASHBOARD_TAB_EVENT = "mizan-dashboard-tab-change";

function subscribeDashboardTab(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(DASHBOARD_TAB_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(DASHBOARD_TAB_EVENT, cb);
  };
}

function getDashboardTabSnapshot(): DashboardTab {
  try {
    return window.localStorage.getItem(DASHBOARD_TAB_KEY) === "actions" ? "actions" : "stats";
  } catch {
    return "stats";
  }
}

function getDashboardTabServerSnapshot(): DashboardTab {
  return "stats";
}

function PrimaryKpi({ title, value, icon, sub, change, goodWhenUp = true, tone = "neutral", iconTone = "blue", onClick }: {
  title: string; value: string; icon: ReactNode; sub?: string; change?: number | null; goodWhenUp?: boolean;
  tone?: "neutral" | "ok" | "bad"; iconTone?: "blue" | "green" | "violet" | "teal"; onClick: () => void;
}) {
  const up = (change ?? 0) >= 0;
  const good = change === null || change === undefined ? true : up === goodWhenUp;
  const valTone = tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : "text-ink";
  const iconPods = {
    blue: "from-[#3b82f6]/18 to-[#2563eb]/10 text-[#2563eb] border-[#3b82f6]/25",
    green: "from-[#10b981]/18 to-[#059669]/10 text-[#059669] border-[#10b981]/25",
    violet: "from-[#8b5cf6]/18 to-[#6366f1]/10 text-[#6366f1] border-[#8b5cf6]/25",
    teal: "from-[#14b8a6]/18 to-[#06b6d4]/10 text-[#0d9488] border-[#14b8a6]/25",
  }[iconTone];

  return (
    <button
      onClick={onClick}
      aria-label={`${title}: ${value}. انقر لعرض التفاصيل`}
      className="surface-card surface-card-interactive print-card group flex min-h-[126px] flex-col justify-between p-4 text-start sm:p-5"
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="truncate text-[12px] font-semibold text-muted sm:text-[12.5px]">{title}</span>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-2xl border bg-gradient-to-br transition-transform duration-200 group-hover:scale-105 ${iconPods}`}>
          {icon}
        </span>
      </div>
      <div className={`num mt-3 text-[20px] font-extrabold leading-none tracking-tight sm:text-[24px] md:text-[26px] ${valTone}`}>{value}</div>
      <div className="mt-3 flex min-h-4 w-full items-center gap-1.5 text-[11px] text-muted sm:text-[11.5px]">
        {change !== null && change !== undefined && (
          <>
            <span className={`glass-badge inline-flex items-center gap-0.5 px-1.5 py-0.5 font-bold ${good ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
              {up ? <ArrowUpLeft size={11} /> : <ArrowDownLeft size={11} />}
              <span className="num">{fmtNum(Math.abs(change), 1)}%</span>
            </span>
          </>
        )}
        {sub && <span className="truncate">{sub}</span>}
      </div>
    </button>
  );
}

function SecondaryMetric({ title, value, sub, icon, alert = false, onClick }: {
  title: string; value: string; sub: string; icon: ReactNode; alert?: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={`${title}: ${value}. انقر لعرض التفاصيل`}
      className="group flex flex-col justify-between gap-1.5 px-4 py-4 text-start transition-colors hover:bg-blue-soft/40 sm:px-5"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
        <span className="truncate">{title}</span>
        <span className={alert ? "text-bad" : "text-muted/75 group-hover:text-accent"}>{icon}</span>
      </div>
      <div className={`num text-[16px] font-bold leading-tight sm:text-[18px] ${alert ? "text-bad" : "text-ink"}`}>{value}</div>
      <div className="truncate text-[11px] text-muted">{sub}</div>
    </button>
  );
}

export function Dashboard() {
  const { entries, money, openModal, alerts, displayCur, company, accounts, activeCompanyId, parties, employees, businessProfile, openOnboardingWizard } = useApp();
  const [period, setPeriod] = useState<PeriodKey>("month");
  const tab = useSyncExternalStore(subscribeDashboardTab, getDashboardTabSnapshot, getDashboardTabServerSnapshot);
  const [quickIds, setQuickIds] = useState<string[]>(() => loadQuickActionIds());

  useEffect(() => {
    const syncQuick = () => setQuickIds(loadQuickActionIds());
    window.addEventListener(QUICK_ACTIONS_EVENT, syncQuick);
    window.addEventListener(BUSINESS_PROFILE_EVENT, syncQuick);
    window.addEventListener("storage", syncQuick);
    return () => {
      window.removeEventListener(QUICK_ACTIONS_EVENT, syncQuick);
      window.removeEventListener(BUSINESS_PROFILE_EVENT, syncQuick);
      window.removeEventListener("storage", syncQuick);
    };
  }, []);

  const quickLabelOverrides = useMemo<Partial<Record<string, string>>>(() => ({
    "sale-modal": businessProfile.labels.saleInvoice,
    "purchase-modal": businessProfile.labels.purchaseInvoice,
    pos: businessProfile.labels.pos,
    inventory: businessProfile.labels.inventory,
    metering: businessProfile.labels.metering,
    parties: `${businessProfile.labels.customers} و${businessProfile.labels.suppliers}`,
  }), [businessProfile.labels]);

  const activeEngineBadges = useMemo(() => getActiveCoreEngines(businessProfile.features).map((id) => CORE_ENGINES[id]), [businessProfile.features]);

  const switchTab = (next: DashboardTab) => {
    try { window.localStorage.setItem(DASHBOARD_TAB_KEY, next); } catch { /* ignore */ }
    window.dispatchEvent(new Event(DASHBOARD_TAB_EVENT));
  };
  const quotesCount = useMemo(() => loadQuotes(activeCompanyId).filter((q) => q.status === "open").length, [activeCompanyId]);
  const meteringTotal = useMemo(() => loadMeteringInvoices(activeCompanyId).reduce((s, m) => s + m.totalAmount, 0), [activeCompanyId]);
  const R = useMemo(() => rangeFor(period, company.fiscalYearStart), [period, company.fiscalYearStart]);
  const st = useMemo(() => periodStats(entries, R.cur), [entries, R]);
  const pst = useMemo(() => (R.prev ? periodStats(entries, R.prev) : null), [entries, R]);
  const monthly = useMemo(() => monthlySeries(entries), [entries]);
  const daily = useMemo(() => dailySales(entries), [entries]);
  const credit = useMemo(() => creditStatus(entries), [entries]);

  const cashAccs = accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank"));
  const cashTotal = cashAccs.reduce((s, a) => s + accountBalance(entries, a.code), 0);
  const ar = accountBalance(entries, "1121");
  const ap = accountBalance(entries, "2101");
  const inv = accountBalance(entries, "1131");
  const custCount = parties.filter((p) => p.kind === "customer" && p.active !== false).length;
  const apCount = [...partyBalances(entries, "supplier").values()].filter((v) => v > 0).length;
  const empCount = employees.filter((e) => e.active).length;
  const over = credit.filter((c) => c.over > 0);
  const lowItems = alerts.find((a) => a.id === "low-stock");
  const k = (key: string) => () => openModal({ kind: "kpi", key, period });
  const cashflowNet = st.netSales - st.purchases - st.opex;

  const recent = useMemo(() => [...entries].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 40), [entries]);
  const entryCols: Col<JEntry>[] = [
    { key: "date", header: "التاريخ", render: (e) => <span className="num text-xs text-muted">{fmtDate(e.date)}</span>, sort: (e) => e.date + e.id, csv: (e) => e.date },
    { key: "no", header: "المرجع", render: (e) => <span className="num font-semibold text-accent" dir="ltr">{e.no}</span>, sort: (e) => e.no, csv: (e) => e.no },
    { key: "desc", header: "البيان", render: (e) => <span className="line-clamp-1 max-w-[260px] text-ink">{e.desc}</span>, sort: (e) => e.desc, csv: (e) => e.desc, hideMobile: true },
    { key: "type", header: "النوع", render: (e) => <span className="text-xs text-sub">{TYPE_LABEL[e.type]}</span>, sort: (e) => TYPE_LABEL[e.type], csv: (e) => TYPE_LABEL[e.type] },
    { key: "amt", header: "المبلغ", align: "end", render: (e) => <span className="num font-semibold text-ink">{money(entryTotalBase(e))}</span>, sort: (e) => entryTotalBase(e), csv: (e) => entryTotalBase(e) },
    { key: "st", header: "الحالة", align: "center", render: (e) => e.reversedBy ? <Badge tone="red">معكوس</Badge> : e.status === "posted" ? <Badge tone="green">مرحّل</Badge> : <Badge tone="amber">مسودة</Badge>, sort: (e) => e.status, csv: (e) => (e.status === "posted" ? "مرحّل" : "مسودة") },
  ];
  const typeOpts = Array.from(new Set(recent.map((e) => e.type))).map((t) => ({ value: t, label: TYPE_LABEL[t] }));

  const alertIcon = {
    danger: <XCircle size={16} className="text-bad" />,
    warn: <AlertTriangle size={16} className="text-warn" />,
    info: <Info size={16} className="text-accent" />,
  };
  const shownAlerts = alerts.filter((a) => !a.id.startsWith("cr-")).slice(0, 7);
  const netProfitMargin = st.netSales ? (st.netProfit / st.netSales) * 100 : 0;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="print-only mb-3 border-b-2 border-line-strong pb-2 text-center">
        <div className="text-lg font-extrabold text-ink">{company.name} – لوحة التحكم المالية</div>
        <div className="text-xs text-muted">{R.label} · طُبع بتاريخ {fmtDateLong(localISODate())}</div>
      </div>

      {/* العنوان وشريط الأدوات الموحد */}
      <header className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-extrabold tracking-tight text-ink md:text-[25px]">لوحة التحكم المالية</h1>
            <button
              type="button"
              onClick={openOnboardingWizard}
              className="no-print glass-badge border border-accent/25 bg-blue-soft/85 px-2.5 py-0.5 text-[11px] font-bold text-accent transition-colors hover:bg-blue-soft"
              title="اضغط لتغيير قالب النشاط"
            >
              {businessProfile.name}
            </button>
          </div>
          <p className="mt-1 text-xs text-muted">
            {company.name} <span aria-hidden="true">·</span> {company.branch} <span aria-hidden="true">·</span> {fmtDateLong(localISODate())} <span aria-hidden="true">·</span> العملة: {CURRENCIES[displayCur].name}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="أقسام لوحة القيادة"
            className="pill-tabs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "stats"}
              aria-controls="dashboard-panel-stats"
              id="dashboard-tab-stats"
              onClick={() => switchTab("stats")}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-bold transition-all ${
                tab === "stats" ? "pill-tab-active" : "text-sub hover:text-ink"
              }`}
            >
              <BarChart3 size={14} />
              <span>الإحصائيات</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "actions"}
              aria-controls="dashboard-panel-actions"
              id="dashboard-tab-actions"
              onClick={() => switchTab("actions")}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-bold transition-all ${
                tab === "actions" ? "pill-tab-active" : "text-sub hover:text-ink"
              }`}
            >
              <LayoutGrid size={14} />
              <span>الأزرار السريعة</span>
            </button>
          </div>

          {tab === "stats" && (
            <>
              <div role="tablist" aria-label="الفترة" className="pill-tabs">
                {PERIODS.map((p) => (
                  <button
                    key={p.k}
                    role="tab"
                    aria-selected={period === p.k}
                    onClick={() => setPeriod(p.k)}
                    className={`h-8 whitespace-nowrap rounded-full px-3 text-xs font-bold transition-all ${
                      period === p.k ? "pill-tab-active" : "text-sub hover:text-ink"
                    }`}
                  >
                    {p.l}
                  </button>
                ))}
              </div>
              <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
            </>
          )}
        </div>
      </header>

      {/* تبويب الإحصائيات (يُعرض دائماً عند الطباعة) */}
      <div
        id="dashboard-panel-stats"
        role="tabpanel"
        aria-labelledby="dashboard-tab-stats"
        className={tab === "stats" ? "space-y-6" : "hidden print:block print:space-y-6"}
      >
        {/* الطبقة الأولى: المؤشرات التنفيذية الأربعة الرئيسية */}
        <section aria-label="المؤشرات الرئيسية" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <PrimaryKpi
            title="صافي المبيعات"
            value={money(st.netSales)}
            icon={<ShoppingCart size={17} />}
            iconTone="blue"
            change={pctChange(st.netSales, pst?.netSales)}
            sub={R.prev ? "عن الفترة السابقة" : "بعد خصم المرتجعات"}
            onClick={k("sales")}
          />
          <PrimaryKpi
            title="صافي الربح"
            value={money(st.netProfit)}
            icon={<TrendingUp size={17} />}
            iconTone="green"
            tone={st.netProfit > 0 ? "ok" : st.netProfit < 0 ? "bad" : "neutral"}
            change={pctChange(st.netProfit, pst?.netProfit)}
            sub={R.prev ? "عن الفترة السابقة" : `هامش ${fmtNum(netProfitMargin, 1)}%`}
            onClick={k("profit")}
          />
          <PrimaryKpi
            title="النقدية والبنوك"
            value={money(cashTotal)}
            icon={<Landmark size={17} />}
            iconTone="teal"
            sub={`${cashAccs.length} حسابات نقدية وبنكية`}
            onClick={k("cash")}
          />
          <PrimaryKpi
            title={`قيمة ${businessProfile.labels.inventory}`}
            value={money(inv)}
            icon={<Package size={17} />}
            iconTone="violet"
            sub={lowItems ? lowItems.title : "حسب رصيد دفتر الأستاذ"}
            onClick={k("inventory")}
          />
        </section>

        {/* الطبقة الثانية: شريط المؤشرات التشغيلية الموحد */}
        <section
          aria-label="ملخص العمليات والذمم"
          className="surface-card print-card grid grid-cols-2 divide-y divide-line overflow-hidden lg:grid-cols-4 lg:divide-x lg:divide-x-reverse lg:divide-y-0"
        >
          <SecondaryMetric
            title="المصروفات"
            value={money(st.opex)}
            sub="مصروفات تشغيلية للفترة"
            icon={<Wallet size={15} />}
            onClick={k("expenses")}
          />
          <SecondaryMetric
            title="المشتريات"
            value={money(st.purchases)}
            sub="إجمالي فواتير الشراء"
            icon={<ShoppingBag size={15} />}
            onClick={k("purchases")}
          />
          <SecondaryMetric
            title={`ذمم ${businessProfile.labels.customers}`}
            value={money(ar)}
            sub={over.length ? `${over.length} تجاوزوا الحد الائتماني` : "ضمن حدود الائتمان"}
            icon={<HandCoins size={15} />}
            alert={over.length > 0}
            onClick={k("ar")}
          />
          <SecondaryMetric
            title={`ذمم ${businessProfile.labels.suppliers}`}
            value={money(ap)}
            sub={`${apCount} ${businessProfile.labels.suppliers} لهم أرصدة`}
            icon={<Truck size={15} />}
            onClick={k("ap")}
          />
        </section>

        {/* الرسوم البيانية */}
        <div className="grid gap-5 lg:grid-cols-3">
          <Panel
            className="lg:col-span-2"
            title="الإيرادات والمصروفات الشهرية"
            bodyClass="p-5"
            actions={
              <div className="flex items-center gap-4 text-[11.5px] text-muted">
                <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-xs bg-[var(--c-chart-rev)]" />الإيرادات</span>
                <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-xs bg-[var(--c-chart-exp)]" />المصروفات</span>
              </div>
            }
          >
            <MonthlyChart data={monthly} fmt={money} onSelect={() => openModal({ kind: "kpi", key: "profit", period: "ytd" })} />
            <p className="mt-3 text-[11px] text-muted">الرقم أسفل كل شهر يوضح صافي الربح أو الخسارة. الشهر الجاري محسوب حتى اليوم {localISODate().slice(8, 10)}.</p>
          </Panel>

          <Panel title="المبيعات اليومية (آخر 14 يوماً)" bodyClass="flex flex-col justify-between p-5">
            <DailyChart data={daily} fmt={money} />
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-xs">
              <div>
                <div className="text-[11px] text-muted">صافي حركة الفترة</div>
                <div className={`num mt-1 text-sm font-semibold ${cashflowNet >= 0 ? "text-ok" : "text-bad"}`}>
                  {cashflowNet >= 0 ? "+" : ""}{money(cashflowNet)}
                </div>
              </div>
              <div className="text-end">
                <div className="text-[11px] text-muted">سيولة جاهزة</div>
                <div className="num mt-1 text-sm font-semibold text-ink">{money(cashTotal)}</div>
              </div>
            </div>
          </Panel>
        </div>

        {/* آخر القيود + التنبيهات */}
        <div className="grid gap-5 lg:grid-cols-3">
          <Panel
            className="lg:col-span-2"
            title="أحدث القيود والعمليات"
            actions={<Link href="/journal" className="no-print text-xs font-semibold text-accent hover:underline">عرض الكل ←</Link>}
          >
            <DataTable
              rows={recent}
              cols={entryCols}
              rowKey={(e) => e.id}
              pageSize={8}
              dense
              exportName="recent-entries"
              onRowClick={(e) => openModal({ kind: "entry", id: e.id })}
              searchText={(e) => `${e.no} ${e.desc}`}
              filters={[
                { label: "النوع", options: typeOpts, test: (e, v) => e.type === v },
                { label: "الحالة", options: [{ value: "posted", label: "مرحّل" }, { value: "draft", label: "مسودة" }], test: (e, v) => e.status === v },
              ]}
            />
          </Panel>

          <Panel
            title="التنبيهات المالية"
            actions={
              <span className={`text-xs font-semibold ${alerts.some((a) => a.level === "danger") ? "text-bad" : "text-muted"}`}>
                {alerts.filter((a) => a.level !== "info").length} نشط
              </span>
            }
            className="print-flat"
          >
            <ul className="scroll-thin max-h-[460px] divide-y divide-line overflow-y-auto">
              {shownAlerts.length === 0 && (
                <li className="px-5 py-12 text-center text-xs text-muted">لا توجد تنبيهات نشطة حالياً.</li>
              )}
              {shownAlerts.map((a) => (
                <li key={a.id}>
                  <button
                    onClick={() => a.target?.kind === "entry" ? openModal({ kind: "entry", id: a.target.id }) : a.target?.kind === "kpi" ? openModal({ kind: "kpi", key: a.target.key, period }) : undefined}
                    disabled={!a.target}
                    className="flex w-full items-start gap-3 px-5 py-3.5 text-start transition-colors enabled:hover:bg-surface-2/60"
                  >
                    <span className="mt-0.5 shrink-0">{alertIcon[a.level]}</span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-ink">{a.title}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted">{a.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        {/* الصناديق والبنوك + حدود الائتمان */}
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="أرصدة الصناديق والبنوك" actions={<Btn size="sm" variant="ghost" className="no-print" onClick={k("cash")}>التفاصيل</Btn>}>
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-line bg-surface-2/60 text-[11.5px] font-semibold text-muted">
                    <th className="px-5 py-2.5 text-start">الحساب</th>
                    <th className="px-3 py-2.5 text-end">بالعملة الأصلية</th>
                    <th className="px-5 py-2.5 text-end">بعملة العرض</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {cashAccs.map((a) => {
                    const c = a.cur ?? company.baseCurrency;
                    return (
                      <tr key={a.code} className="transition-colors hover:bg-surface-2/40">
                        <td className="px-5 py-3 font-medium text-ink">{a.name}</td>
                        <td className="num px-3 py-3 text-end text-muted">
                          {fmtNum(accountOriginalBalance(entries, a.code, company.baseCurrency), CURRENCIES[c].dec)} {CURRENCIES[c].symbol}
                        </td>
                        <td className="num px-5 py-3 text-end font-semibold text-ink">{money(accountBalance(entries, a.code))}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line-strong bg-surface-2/50 font-semibold text-ink">
                    <td className="px-5 py-3" colSpan={2}>الإجمالي</td>
                    <td className="num px-5 py-3 text-end text-ok">{money(cashTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Panel>

          <Panel
            title="حدود الائتمان للعملاء"
            actions={
              <span className={`text-xs font-semibold ${over.length ? "text-bad" : "text-ok"}`}>
                {over.length ? `${over.length} تجاوزوا الحد` : "لا تجاوزات"}
              </span>
            }
          >
            <ul className="divide-y divide-line/80">
              {credit.length === 0 && (
                <li className="px-5 py-12 text-center text-xs text-muted">لا توجد أرصدة ائتمانية مسجّلة.</li>
              )}
              {credit.slice(0, 6).map((c) => (
                <li key={c.party}>
                  <button onClick={k("ar")} className="flex w-full items-center gap-3 px-5 py-3.5 text-start transition-colors hover:bg-surface-2/50">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-ink">{c.name}</span>
                        <span className="num text-xs font-semibold text-ink">{money(c.balance)}</span>
                      </span>
                      <span className="mt-2 flex items-center gap-2.5">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                          <span
                            className={`block h-full rounded-full ${c.usage > 1 ? "bg-bad" : c.usage > 0.8 ? "bg-warn" : "bg-accent"}`}
                            style={{ width: `${Math.min(100, c.usage * 100)}%` }}
                          />
                        </span>
                        <span className={`num w-10 text-end text-[11px] font-semibold ${c.usage > 1 ? "text-bad" : "text-muted"}`}>
                          {Math.round(c.usage * 100)}%
                        </span>
                      </span>
                      <span className="mt-1 block text-[11px] text-muted">
                        الحد الائتماني: <span className="num">{money(c.limit)}</span>
                        {c.over > 0 && <span className="font-semibold text-bad"> · تجاوز بمقدار <span className="num">{money(c.over)}</span></span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <p className="no-print flex items-center justify-center gap-1.5 pt-1 text-center text-[11px] text-muted">
          <Boxes size={13} /> تُحتسب جميع الأرقام مباشرة من القيود المرحّلة في دفتر الأستاذ.
        </p>
      </div>

      {/* تبويب الأزرار السريعة والأقسام */}
      <div
        id="dashboard-panel-actions"
        role="tabpanel"
        aria-labelledby="dashboard-tab-actions"
        className={tab === "actions" ? "no-print space-y-8" : "hidden"}
      >
        <section aria-labelledby="quick-actions-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-1">
              <h2 id="quick-actions-heading" className="text-[16px] font-extrabold text-ink">إجراءات سريعة</h2>
              {activeEngineBadges.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeEngineBadges.map((eng) => (
                    <span
                      key={eng.id}
                      className="rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[#ffffff]"
                      style={{ backgroundColor: eng.badgeColor }}
                    >
                      {eng.shortLabel}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <Link href="/settings" className="glass-badge border border-accent/25 bg-blue-soft/80 px-3 py-1 text-xs font-bold text-accent transition-colors hover:bg-blue-soft">تخصيص ←</Link>
          </div>
          <CosmicActionGrid
            ids={quickIds}
            labelOverrides={quickLabelOverrides}
            onOpenModal={(modal) => openModal({ kind: modal })}
          />
        </section>

        <section aria-labelledby="modules-summary-heading" className="space-y-4">
          <h2 id="modules-summary-heading" className="text-[15.5px] font-extrabold text-ink">ملخص الأقسام</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[
              { href: "/parties", label: `${businessProfile.labels.customers} · ${custCount}`, val: money(ar), icon: Users, tint: "from-[#3b82f6]/15 to-[#2563eb]/8 text-[#2563eb] border-[#3b82f6]/20", show: true },
              { href: "/parties", label: `${businessProfile.labels.suppliers} · ${apCount}`, val: money(ap), icon: Truck, tint: "from-[#6366f1]/15 to-[#4f46e5]/8 text-[#4f46e5] border-[#6366f1]/20", show: true },
              { href: "/payroll", label: "الموظفون", val: `${empCount} موظف`, icon: Users, tint: "from-[#8b5cf6]/15 to-[#7c3aed]/8 text-[#7c3aed] border-[#8b5cf6]/20", show: businessProfile.features.payroll },
              { href: "/quotes", label: "عروض الأسعار", val: `${quotesCount} عرض`, icon: FileSpreadsheet, tint: "from-[#f59e0b]/18 to-[#d97706]/8 text-[#d97706] border-[#f59e0b]/25", show: businessProfile.features.quotes },
              { href: "/metering", label: businessProfile.labels.metering, val: money(meteringTotal), icon: Ruler, tint: "from-[#06b6d4]/16 to-[#0891b2]/8 text-[#0891b2] border-[#06b6d4]/22", show: businessProfile.features.meteringDimensions || businessProfile.features.meterReadings },
              { href: "/reports", label: "المصروفات", val: money(st.opex), icon: Wallet, tint: "from-[#f43f5e]/15 to-[#e11d48]/8 text-[#e11d48] border-[#f43f5e]/20", show: true },
              { href: "/cash-banks", label: "النقدية والبنوك", val: money(cashTotal), icon: Landmark, tint: "from-[#10b981]/16 to-[#059669]/8 text-[#059669] border-[#10b981]/22", show: true },
              { href: "/inventory", label: businessProfile.labels.inventory, val: money(inv), icon: Package, tint: "from-[#14b8a6]/16 to-[#0d9488]/8 text-[#0d9488] border-[#14b8a6]/22", show: businessProfile.features.inventory },
            ].filter((m) => m.show).map((m, idx) => {
              const Icon = m.icon;
              return (
                <Link
                  key={`${m.href}-${idx}`}
                  href={m.href}
                  className="surface-card surface-card-interactive group flex items-start justify-between gap-2 p-3.5 sm:p-4"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-muted sm:text-xs">{m.label}</div>
                    <div className="num mt-1.5 truncate text-[15px] font-extrabold text-ink sm:text-[17px]">{m.val}</div>
                  </div>
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-2xl border bg-gradient-to-br transition-transform duration-200 group-hover:scale-105 ${m.tint}`}>
                    <Icon size={16} />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
