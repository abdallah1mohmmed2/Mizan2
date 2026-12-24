"use client";

import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowDownLeft, ArrowUpLeft, BarChart3, Boxes, FileSpreadsheet, Grid3X3, HandCoins, Info, Landmark,
  LayoutGrid, Package, Printer, Ruler, ShoppingBag, ShoppingCart, TrendingUp, Truck, Users, Wallet, XCircle,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { Badge, Btn, Panel } from "../ui/ui";
import { DataTable, type Col } from "../ui/DataTable";
import { DailyChart, MonthlyChart } from "./Charts";
import type { JEntry } from "@/lib/demo-data";
import {
  accountBalance, accountOriginalBalance, creditStatus, dailySales, entryTotalBase, monthlySeries, partyBalances,
  pctChange, periodStats, rangeFor, TYPE_LABEL, type PeriodKey,
} from "@/lib/accounting";
import { CURRENCIES, fmtDate, fmtDateLong, fmtNum, localISODate } from "@/lib/format";
import { loadQuickActionIds, QUICK_ACTION_CATALOG } from "@/lib/app-prefs";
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

function Kpi({ title, value, icon, sub, change, goodWhenUp = true, tone = "accent", onClick }: {
  title: string; value: string; icon: ReactNode; sub?: string; change?: number | null; goodWhenUp?: boolean;
  tone?: "accent" | "ok" | "bad" | "warn"; onClick: () => void;
}) {
  const up = (change ?? 0) >= 0;
  const good = change === null || change === undefined ? true : up === goodWhenUp;
  const iconTone = {
    accent: "bg-blue-soft text-accent border-accent/20",
    ok: "bg-ok-soft text-ok border-ok-border",
    bad: "bg-bad-soft text-bad border-bad-border",
    warn: "bg-warn-soft text-warn border-warn-border",
  }[tone];
  const valTone = tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : "text-ink";

  return (
    <button
      onClick={onClick}
      aria-label={`${title}: ${value}. انقر لعرض التفاصيل`}
      className="print-card group flex min-h-[116px] flex-col justify-between rounded-xl border border-line bg-surface p-4 text-start transition-colors hover:border-line-strong hover:bg-surface-2/60"
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="truncate text-[12.5px] font-bold text-muted">{title}</span>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${iconTone}`}>{icon}</span>
      </div>
      <div className={`num mt-2 text-[20px] font-extrabold leading-tight md:text-[22px] ${valTone}`}>{value}</div>
      <div className="mt-1.5 flex min-h-5 w-full items-center gap-2 text-[11px]">
        {change !== null && change !== undefined && (
          <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-bold ${good ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
            {up ? <ArrowUpLeft size={12} /> : <ArrowDownLeft size={12} />}
            <span className="num">{fmtNum(Math.abs(change), 1)}%</span>
          </span>
        )}
        {sub && <span className="truncate text-muted">{sub}</span>}
      </div>
    </button>
  );
}

export function Dashboard() {
  const { entries, money, openModal, alerts, displayCur, company, accounts, activeCompanyId, parties, employees } = useApp();
  const [period, setPeriod] = useState<PeriodKey>("month");
  const tab = useSyncExternalStore(subscribeDashboardTab, getDashboardTabSnapshot, getDashboardTabServerSnapshot);
  const [quickIds] = useState<string[]>(() => loadQuickActionIds());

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
    { key: "no", header: "الرقم", render: (e) => <span className="num font-bold text-accent" dir="ltr">{e.no}</span>, sort: (e) => e.no, csv: (e) => e.no },
    { key: "desc", header: "البيان", render: (e) => <span className="line-clamp-1 max-w-[260px] text-ink">{e.desc}</span>, sort: (e) => e.desc, csv: (e) => e.desc, hideMobile: true },
    { key: "type", header: "النوع", render: (e) => <Badge tone="navy">{TYPE_LABEL[e.type]}</Badge>, sort: (e) => TYPE_LABEL[e.type], csv: (e) => TYPE_LABEL[e.type] },
    { key: "amt", header: "المبلغ", align: "end", render: (e) => <span className="num font-bold text-ink">{money(entryTotalBase(e))}</span>, sort: (e) => entryTotalBase(e), csv: (e) => entryTotalBase(e) },
    { key: "st", header: "الحالة", align: "center", render: (e) => e.reversedBy ? <Badge tone="red">معكوس</Badge> : e.status === "posted" ? <Badge tone="green">مرحّل</Badge> : <Badge tone="amber">مسودة</Badge>, sort: (e) => e.status, csv: (e) => (e.status === "posted" ? "مرحّل" : "مسودة") },
  ];
  const typeOpts = Array.from(new Set(recent.map((e) => e.type))).map((t) => ({ value: t, label: TYPE_LABEL[t] }));

  const alertIcon = {
    danger: <XCircle size={17} className="text-bad" />,
    warn: <AlertTriangle size={17} className="text-warn" />,
    info: <Info size={17} className="text-accent" />,
  };
  const shownAlerts = alerts.filter((a) => !a.id.startsWith("cr-")).slice(0, 7);

  return (
    <div className="mx-auto max-w-[1520px] space-y-5">
      <div className="print-only mb-3 border-b-2 border-line-strong pb-2 text-center">
        <div className="text-lg font-extrabold text-ink">{company.name} – لوحة التحكم المالية</div>
        <div className="text-xs text-muted">{R.label} · طُبع بتاريخ {fmtDateLong(localISODate())}</div>
      </div>

      {/* العنوان وأدوات الفترة */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav aria-label="مسار التنقل" className="no-print mb-1 text-xs text-muted">
            الرئيسية <span aria-hidden="true">/</span> <span className="font-bold text-ink">لوحة التحكم</span>
          </nav>
          <h1 className="text-xl font-extrabold text-ink md:text-2xl">لوحة التحكم المالية</h1>
          <p className="mt-0.5 text-xs text-muted">
            {company.name} · {company.branch} · {fmtDateLong(localISODate())} · العرض بـ{CURRENCIES[displayCur].name}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          {tab === "stats" && (
            <>
              <div role="tablist" aria-label="الفترة" className="flex rounded-lg border border-line bg-surface p-0.5">
                {PERIODS.map((p) => (
                  <button
                    key={p.k}
                    role="tab"
                    aria-selected={period === p.k}
                    onClick={() => setPeriod(p.k)}
                    className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                      period === p.k ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"
                    }`}
                  >
                    {p.l}
                  </button>
                ))}
              </div>
              <Btn onClick={() => window.print()}><Printer size={15} /> طباعة</Btn>
            </>
          )}
        </div>
      </header>

      {/* التبويبان الرئيسيان للوحة القيادة: الإحصائيات / الأزرار السريعة */}
      <div
        role="tablist"
        aria-label="أقسام لوحة القيادة"
        className="no-print grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface p-1.5 sm:inline-grid sm:w-auto sm:min-w-[340px]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "stats"}
          aria-controls="dashboard-panel-stats"
          id="dashboard-tab-stats"
          onClick={() => switchTab("stats")}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors sm:text-[13px] ${
            tab === "stats"
              ? "bg-accent text-accent-ink shadow-sm"
              : "text-muted hover:bg-surface-2 hover:text-ink"
          }`}
        >
          <BarChart3 size={16} />
          <span>الإحصائيات</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "actions"}
          aria-controls="dashboard-panel-actions"
          id="dashboard-tab-actions"
          onClick={() => switchTab("actions")}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors sm:text-[13px] ${
            tab === "actions"
              ? "bg-accent text-accent-ink shadow-sm"
              : "text-muted hover:bg-surface-2 hover:text-ink"
          }`}
        >
          <LayoutGrid size={16} />
          <span>الأزرار السريعة</span>
        </button>
      </div>

      {/* تبويب الإحصائيات (يُعرض دائماً عند الطباعة) */}
      <div
        id="dashboard-panel-stats"
        role="tabpanel"
        aria-labelledby="dashboard-tab-stats"
        className={tab === "stats" ? "space-y-5" : "hidden print:block print:space-y-5"}
      >

      {/* المؤشرات الرئيسية (الأولوية الأولى في لوحة القيادة المالية) */}
      <section aria-label="المؤشرات الرئيسية" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title="إجمالي المبيعات (الإيرادات)" value={money(st.netSales)} icon={<ShoppingCart size={16} />} tone="accent" change={pctChange(st.netSales, pst?.netSales)} sub={R.prev ? "عن الفترة السابقة" : "صافي بعد المرتجعات"} onClick={k("sales")} />
        <Kpi title="صافي الأرباح" value={money(st.netProfit)} icon={<TrendingUp size={16} />} tone={st.netProfit >= 0 ? "ok" : "bad"} change={pctChange(st.netProfit, pst?.netProfit)} sub={R.prev ? "عن الفترة السابقة" : `هامش ${fmtNum(st.netSales ? (st.netProfit / st.netSales) * 100 : 0, 1)}%`} onClick={k("profit")} />
        <Kpi title="المصروفات التشغيلية" value={money(st.opex)} icon={<Wallet size={16} />} tone="warn" change={pctChange(st.opex, pst?.opex)} goodWhenUp={false} sub={R.prev ? "عن الفترة السابقة" : "دون تكلفة المبيعات"} onClick={k("expenses")} />
        <Kpi title="إجمالي المشتريات" value={money(st.purchases)} icon={<ShoppingBag size={16} />} tone="accent" change={pctChange(st.purchases, pst?.purchases)} goodWhenUp sub={R.prev ? "عن الفترة السابقة" : "فواتير الشراء"} onClick={k("purchases")} />
        <Kpi title="أرصدة الصناديق والبنوك" value={money(cashTotal)} icon={<Landmark size={16} />} tone="ok" sub={`${cashAccs.length} حسابات – حتى اليوم`} onClick={k("cash")} />
        <Kpi title="الديون المستحقة (العملاء)" value={money(ar)} icon={<HandCoins size={16} />} tone={over.length ? "bad" : "accent"} sub={over.length ? `${over.length} عملاء تجاوزوا الحد` : "ضمن حدود الائتمان"} onClick={k("ar")} />
        <Kpi title="مستحقات الموردين" value={money(ap)} icon={<Truck size={16} />} tone="warn" sub={`${apCount} موردين لهم أرصدة`} onClick={k("ap")} />
        <Kpi title="قيمة المخزون" value={money(inv)} icon={<Package size={16} />} tone={lowItems ? "warn" : "accent"} sub={lowItems ? lowItems.title : "حسب دفتر الأستاذ"} onClick={k("inventory")} />
      </section>

      {/* ملخص حركة الأموال والرسوم البيانية */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="مقارنة الإيرادات والمصروفات الشهرية"
          bodyClass="p-4"
          actions={
            <div className="flex items-center gap-3 text-[11px] font-semibold text-muted">
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[var(--c-chart-rev)]" />الإيرادات</span>
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[var(--c-chart-exp)]" />المصروفات والتكاليف</span>
            </div>
          }
        >
          <MonthlyChart data={monthly} fmt={money} onSelect={() => openModal({ kind: "kpi", key: "profit", period: "ytd" })} />
          <p className="mt-2 text-[11px] text-muted">الرقم الأخضر/الأحمر أسفل كل شهر يمثل صافي الربح أو الخسارة. الشهر الحالي محسوب حتى {localISODate().slice(8, 10)} منه فقط.</p>
        </Panel>
        <Panel title="المبيعات اليومية – آخر 14 يوماً" bodyClass="flex flex-col justify-between p-4">
          <DailyChart data={daily} fmt={money} />
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs">
            <div>
              <div className="text-[11px] text-muted">صافي حركة الفترة</div>
              <div className={`num mt-0.5 font-extrabold ${cashflowNet >= 0 ? "text-ok" : "text-bad"}`}>{cashflowNet >= 0 ? "+" : ""}{money(cashflowNet)}</div>
            </div>
            <div className="text-end">
              <div className="text-[11px] text-muted">نقدية جاهزة</div>
              <div className="num mt-0.5 font-extrabold text-ink">{money(cashTotal)}</div>
            </div>
          </div>
        </Panel>
      </div>

      {/* آخر العمليات + التنبيهات */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="أحدث العمليات المحاسبية"
          actions={<Link href="/journal" className="no-print text-xs font-bold text-accent hover:underline">عرض كل القيود ←</Link>}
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
          title="التنبيهات المالية والإدارية"
          actions={<Badge tone={alerts.some((a) => a.level === "danger") ? "red" : "green"}>{alerts.filter((a) => a.level !== "info").length} تنبيهات</Badge>}
          className="print-flat"
        >
          <ul className="scroll-thin max-h-[480px] divide-y divide-line overflow-y-auto">
            {shownAlerts.length === 0 && (
              <li className="px-4 py-10 text-center text-xs text-muted">لا توجد تنبيهات نشطة حالياً.</li>
            )}
            {shownAlerts.map((a) => (
              <li key={a.id}>
                <button
                  onClick={() => a.target?.kind === "entry" ? openModal({ kind: "entry", id: a.target.id }) : a.target?.kind === "kpi" ? openModal({ kind: "kpi", key: a.target.key, period }) : undefined}
                  disabled={!a.target}
                  className="flex w-full items-start gap-2.5 px-4 py-3 text-start transition-colors enabled:hover:bg-surface-2"
                >
                  <span className="mt-0.5 shrink-0">{alertIcon[a.level]}</span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold text-ink">{a.title}</span>
                    <span className="block text-xs leading-relaxed text-muted">{a.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* الصناديق والبنوك + حدود الائتمان */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="أرصدة الصناديق والبنوك" actions={<Btn size="sm" className="no-print" onClick={k("cash")}>التفاصيل</Btn>}>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line bg-surface-2 text-xs font-bold text-sub">
                  <th className="px-4 py-2.5 text-start">الحساب</th>
                  <th className="px-3 py-2.5 text-end">بالعملة الأصلية</th>
                  <th className="px-4 py-2.5 text-end">بعملة العرض</th>
                </tr>
              </thead>
              <tbody>
                {cashAccs.map((a) => {
                  const c = a.cur ?? company.baseCurrency;
                  return (
                    <tr key={a.code} className="border-b border-line/70 transition-colors hover:bg-surface-2/60">
                      <td className="px-4 py-2.5 font-bold text-ink">{a.name}</td>
                      <td className="num px-3 py-2.5 text-end text-muted">
                        {fmtNum(accountOriginalBalance(entries, a.code, company.baseCurrency), CURRENCIES[c].dec)} {CURRENCIES[c].symbol}
                      </td>
                      <td className="num px-4 py-2.5 text-end font-bold text-ink">{money(accountBalance(entries, a.code))}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line-strong bg-surface-2 font-extrabold text-ink">
                  <td className="px-4 py-2.5" colSpan={2}>الإجمالي</td>
                  <td className="num px-4 py-2.5 text-end text-ok">{money(cashTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>

        <Panel
          title="حدود الائتمان للعملاء"
          icon={over.length ? <AlertTriangle size={16} className="text-bad" /> : undefined}
          actions={<Badge tone={over.length ? "red" : "green"}>{over.length ? `${over.length} تجاوزوا الحد` : "لا تجاوزات"}</Badge>}
        >
          <ul className="divide-y divide-line">
            {credit.length === 0 && (
              <li className="px-4 py-10 text-center text-xs text-muted">لا توجد أرصدة ائتمانية مسجلة.</li>
            )}
            {credit.slice(0, 6).map((c) => (
              <li key={c.party}>
                <button onClick={k("ar")} className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-bold text-ink">{c.name}</span>
                      <span className="num text-xs font-bold text-ink">{money(c.balance)}</span>
                    </span>
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                        <span
                          className={`block h-full rounded-full ${c.usage > 1 ? "bg-bad" : c.usage > 0.8 ? "bg-warn" : "bg-accent"}`}
                          style={{ width: `${Math.min(100, c.usage * 100)}%` }}
                        />
                      </span>
                      <span className={`num w-10 text-end text-[11px] font-bold ${c.usage > 1 ? "text-bad" : "text-muted"}`}>
                        {Math.round(c.usage * 100)}%
                      </span>
                    </span>
                    <span className="mt-1 block text-[11px] text-muted">
                      الحد: <span className="num">{money(c.limit)}</span>
                      {c.over > 0 && <b className="text-bad"> · تجاوز بمقدار <span className="num">{money(c.over)}</span></b>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

        <p className="no-print flex items-center justify-center gap-1.5 pt-2 text-center text-[11px] text-muted">
          <Boxes size={13} /> جميع الأرقام محسوبة مباشرة من القيود المحاسبية المرحّلة في دفتر الأستاذ.
        </p>
      </div>

      {/* تبويب الأزرار السريعة والأقسام */}
      <div
        id="dashboard-panel-actions"
        role="tabpanel"
        aria-labelledby="dashboard-tab-actions"
        className={tab === "actions" ? "no-print space-y-5" : "hidden"}
      >
        <Panel
          title="إجراءات سريعة (قابلة للتخصيص)"
          icon={<Grid3X3 size={16} className="text-accent" />}
          bodyClass="p-4"
          actions={<Link href="/settings" className="text-xs font-bold text-accent hover:underline">تخصيص الأزرار ←</Link>}
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {quickIds.slice(0, 9).map((id, i) => {
              const def = QUICK_ACTION_CATALOG.find((a) => a.id === id) ?? QUICK_ACTION_CATALOG[0];
              const cls = `flex min-h-[68px] items-center justify-center rounded-xl px-3 py-3 text-center text-sm font-bold transition-all active:scale-[0.98] md:min-h-[78px] ${def.color}`;
              return def.href ? (
                <Link key={`${id}-${i}`} href={def.href} className={cls}>{def.label}</Link>
              ) : (
                <button key={`${id}-${i}`} onClick={() => def.modal && openModal({ kind: def.modal })} className={cls}>{def.label}</button>
              );
            })}
          </div>
        </Panel>

        <Panel
          title="الأقسام الرئيسية والانتقال السريع"
          icon={<LayoutGrid size={16} className="text-accent" />}
          bodyClass="p-4"
        >
          <section aria-label="الأقسام الرئيسية" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link href="/parties" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-accent/50 hover:bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blue-soft text-accent"><Users size={18} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-muted">العملاء ({custCount})</span><span className="num block truncate text-sm font-extrabold text-ink">{money(ar)}</span></span>
            </Link>
            <Link href="/parties" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-accent/50 hover:bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-warn-soft text-warn"><Truck size={18} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-muted">الموردون ({apCount})</span><span className="num block truncate text-sm font-extrabold text-ink">{money(ap)}</span></span>
            </Link>
            <Link href="/payroll" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-accent/50 hover:bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-3 text-sub"><Users size={18} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-muted">الموظفون</span><span className="num block truncate text-sm font-extrabold text-ink">{empCount} موظف</span></span>
            </Link>
            <Link href="/quotes" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-accent/50 hover:bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blue-soft text-accent"><FileSpreadsheet size={18} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-muted">عروض مفتوحة</span><span className="num block truncate text-sm font-extrabold text-ink">{quotesCount} عرض</span></span>
            </Link>
            <Link href="/metering" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-accent/50 hover:bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ok-soft text-ok"><Ruler size={18} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-muted">التمتير والمقاسات</span><span className="num block truncate text-sm font-extrabold text-ink">{money(meteringTotal)}</span></span>
            </Link>
            <Link href="/reports" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-accent/50 hover:bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-bad-soft text-bad"><Wallet size={18} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-muted">الصرفيات (الفترة)</span><span className="num block truncate text-sm font-extrabold text-ink">{money(st.opex)}</span></span>
            </Link>
            <Link href="/cash-banks" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3.5 transition-colors hover:border-accent/50 hover:bg-surface-2">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ok-soft text-ok"><Landmark size={18} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-muted">النقدية والبنوك</span><span className="num block truncate text-sm font-extrabold text-ink">{money(cashTotal)}</span></span>
            </Link>
            <Link href="/metering" className="flex items-center gap-3 rounded-xl border border-accent/40 bg-accent p-3.5 text-accent-ink transition-colors hover:bg-accent-hover">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-black/15"><Ruler size={18} /></span>
              <span className="min-w-0"><span className="block text-sm font-extrabold">مقاس جديد</span><span className="block text-[11px] opacity-85">حساب الأمتار والترحيل</span></span>
            </Link>
          </section>
        </Panel>
      </div>
    </div>
  );
}
