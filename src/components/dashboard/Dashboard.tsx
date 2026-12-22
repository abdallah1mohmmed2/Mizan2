"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowDownLeft, ArrowUpLeft, BookOpen, Boxes, HandCoins, Info, Landmark, Package,
  Printer, Receipt, ShoppingBag, ShoppingCart, TrendingUp, Truck, Wallet, WalletCards, XCircle,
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

const PERIODS: { k: PeriodKey; l: string }[] = [
  { k: "month", l: "هذا الشهر" }, { k: "lastMonth", l: "الشهر السابق" }, { k: "ytd", l: "منذ بداية السنة" },
];

function Kpi({ title, value, icon, sub, change, goodWhenUp = true, accent, onClick }: {
  title: string; value: string; icon: ReactNode; sub?: string; change?: number | null; goodWhenUp?: boolean; accent: string; onClick: () => void;
}) {
  const up = (change ?? 0) >= 0;
  const good = change === null || change === undefined ? true : up === goodWhenUp;
  return (
    <button onClick={onClick} aria-label={`${title}: ${value}. انقر لعرض التفاصيل`}
      className={`print-card group relative flex min-h-[104px] flex-col justify-between overflow-hidden rounded-lg border border-line border-s-4 bg-white p-3.5 text-start shadow-[0_1px_2px_rgba(15,47,102,.05)] transition hover:-translate-y-0.5 hover:shadow-md ${accent}`}>
      <div className="flex items-center justify-between gap-2 text-muted">
        <span className="text-[12.5px] font-bold">{title}</span>
        <span className="rounded-md bg-navy-50 p-1.5 text-navy-700 group-hover:bg-blue-soft group-hover:text-blue-mid">{icon}</span>
      </div>
      <div className="num mt-1.5 text-[17px] font-extrabold leading-tight text-navy-900 md:text-[19px]">{value}</div>
      <div className="mt-1 flex min-h-5 items-center gap-1.5 text-[11px]">
        {change !== null && change !== undefined && (
          <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-bold ${good ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
            {up ? <ArrowUpLeft size={12} /> : <ArrowDownLeft size={12} />}<span className="num">{fmtNum(Math.abs(change), 1)}%</span>
          </span>
        )}
        {sub && <span className="truncate text-muted">{sub}</span>}
      </div>
    </button>
  );
}

export function Dashboard() {
  const { entries, money, openModal, alerts, displayCur, company, accounts } = useApp();
  const [period, setPeriod] = useState<PeriodKey>("month");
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
  const apCount = [...partyBalances(entries, "supplier").values()].filter((v) => v > 0).length;
  const over = credit.filter((c) => c.over > 0);
  const lowItems = alerts.find((a) => a.id === "low-stock");
  const k = (key: string) => () => openModal({ kind: "kpi", key, period });

  const recent = useMemo(() => [...entries].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 40), [entries]);
  const entryCols: Col<JEntry>[] = [
    { key: "date", header: "التاريخ", render: (e) => <span className="num text-xs">{fmtDate(e.date)}</span>, sort: (e) => e.date + e.id, csv: (e) => e.date },
    { key: "no", header: "الرقم", render: (e) => <span className="num font-bold text-blue-mid" dir="ltr">{e.no}</span>, sort: (e) => e.no, csv: (e) => e.no },
    { key: "desc", header: "البيان", render: (e) => <span className="line-clamp-1 max-w-[260px]">{e.desc}</span>, sort: (e) => e.desc, csv: (e) => e.desc, hideMobile: true },
    { key: "type", header: "النوع", render: (e) => <Badge tone="navy">{TYPE_LABEL[e.type]}</Badge>, sort: (e) => TYPE_LABEL[e.type], csv: (e) => TYPE_LABEL[e.type] },
    { key: "amt", header: "المبلغ", align: "end", render: (e) => <span className="num font-bold">{money(entryTotalBase(e))}</span>, sort: (e) => entryTotalBase(e), csv: (e) => entryTotalBase(e) },
    { key: "st", header: "الحالة", align: "center", render: (e) => e.reversedBy ? <Badge tone="red">معكوس</Badge> : e.status === "posted" ? <Badge tone="green">مرحّل</Badge> : <Badge tone="amber">مسودة</Badge>, sort: (e) => e.status, csv: (e) => (e.status === "posted" ? "مرحّل" : "مسودة") },
  ];
  const typeOpts = Array.from(new Set(recent.map((e) => e.type))).map((t) => ({ value: t, label: TYPE_LABEL[t] }));

  const alertIcon = { danger: <XCircle size={17} className="text-bad" />, warn: <AlertTriangle size={17} className="text-warn" />, info: <Info size={17} className="text-blue-mid" /> };
  const shownAlerts = alerts.filter((a) => !a.id.startsWith("cr-")).slice(0, 7);

  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="print-only mb-3 border-b-2 border-navy-900 pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} – لوحة التحكم المالية</div>
        <div className="text-xs">{R.label} • طُبع بتاريخ {fmtDateLong(localISODate())}</div>
      </div>

      {/* العنوان والأدوات */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav aria-label="مسار التنقل" className="no-print mb-0.5 text-xs text-muted">الرئيسية / <span className="font-bold text-navy-800">لوحة التحكم</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">لوحة التحكم المالية</h1>
          <p className="text-xs text-muted">{company.name} • {company.branch} • اليوم {fmtDateLong(localISODate())} • العرض بـ{CURRENCIES[displayCur].name}</p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="الفترة" className="flex rounded-md border border-line bg-white p-0.5">
            {PERIODS.map((p) => (
              <button key={p.k} role="tab" aria-selected={period === p.k} onClick={() => setPeriod(p.k)}
                className={`rounded px-3 py-1.5 text-xs font-bold ${period === p.k ? "bg-navy-800 text-white" : "text-navy-800 hover:bg-navy-50"}`}>{p.l}</button>
            ))}
          </div>
          <Btn onClick={() => window.print()}><Printer size={15} /> طباعة</Btn>
        </div>
      </div>

      {/* إجراءات سريعة */}
      <div className="no-print scroll-thin mb-4 flex gap-2 overflow-x-auto pb-1">
        {([
          ["journal", "قيد يومية", "Alt+N", <BookOpen key="a" size={15} />],
          ["sale", "فاتورة بيع", "Alt+S", <ShoppingCart key="b" size={15} />],
          ["purchase", "فاتورة شراء", "Alt+P", <ShoppingBag key="c" size={15} />],
          ["receipt", "سند قبض", "Alt+R", <Receipt key="d" size={15} />],
          ["payment", "سند صرف", "Alt+V", <WalletCards key="e" size={15} />],
        ] as const).map(([kind, label, sc, ic]) => (
          <button key={kind} onClick={() => openModal({ kind })}
            className="flex shrink-0 items-center gap-2 rounded-md border border-line bg-white px-3.5 py-2 text-[13px] font-bold text-navy-800 shadow-sm hover:border-blue-mid hover:bg-blue-soft">
            <span className="text-blue-mid">{ic}</span>{label}
            <kbd dir="ltr" className="hidden rounded border border-line bg-slate-50 px-1.5 text-[10px] font-semibold text-muted lg:block">{sc}</kbd>
          </button>
        ))}
      </div>

      {/* المؤشرات الرئيسية */}
      <section aria-label="المؤشرات الرئيسية" className="mb-4 grid grid-cols-2 gap-2.5 md:gap-3 lg:grid-cols-4">
        <Kpi title="إجمالي المبيعات" value={money(st.netSales)} icon={<ShoppingCart size={16} />} accent="border-s-navy-700" change={pctChange(st.netSales, pst?.netSales)} sub={R.prev ? "عن الفترة السابقة" : "صافي بعد المرتجعات"} onClick={k("sales")} />
        <Kpi title="إجمالي المشتريات" value={money(st.purchases)} icon={<ShoppingBag size={16} />} accent="border-s-blue-mid" change={pctChange(st.purchases, pst?.purchases)} goodWhenUp sub={R.prev ? "عن الفترة السابقة" : "فواتير الشراء"} onClick={k("purchases")} />
        <Kpi title="صافي الأرباح" value={money(st.netProfit)} icon={<TrendingUp size={16} />} accent={st.netProfit >= 0 ? "border-s-ok" : "border-s-bad"} change={pctChange(st.netProfit, pst?.netProfit)} sub={R.prev ? "عن الفترة السابقة" : `هامش ${fmtNum(st.netSales ? (st.netProfit / st.netSales) * 100 : 0, 1)}%`} onClick={k("profit")} />
        <Kpi title="المصروفات التشغيلية" value={money(st.opex)} icon={<Wallet size={16} />} accent="border-s-amber-500" change={pctChange(st.opex, pst?.opex)} goodWhenUp={false} sub={R.prev ? "عن الفترة السابقة" : "دون تكلفة المبيعات"} onClick={k("expenses")} />
        <Kpi title="أرصدة الصناديق والبنوك" value={money(cashTotal)} icon={<Landmark size={16} />} accent="border-s-navy-700" sub={`${cashAccs.length} حسابات – حتى اليوم`} onClick={k("cash")} />
        <Kpi title="الديون المستحقة (العملاء)" value={money(ar)} icon={<HandCoins size={16} />} accent={over.length ? "border-s-bad" : "border-s-blue-mid"} sub={over.length ? `${over.length} عملاء تجاوزوا الحد` : "ضمن حدود الائتمان"} onClick={k("ar")} />
        <Kpi title="مستحقات الموردين" value={money(ap)} icon={<Truck size={16} />} accent="border-s-amber-500" sub={`${apCount} موردين لهم أرصدة`} onClick={k("ap")} />
        <Kpi title="قيمة المخزون" value={money(inv)} icon={<Package size={16} />} accent="border-s-navy-700" sub={lowItems ? lowItems.title : "حسب دفتر الأستاذ"} onClick={k("inventory")} />
      </section>

      {/* الرسوم */}
      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="مقارنة الإيرادات والمصروفات الشهرية" bodyClass="p-3 md:p-4"
          actions={<div className="flex items-center gap-3 text-[11px] font-semibold text-muted"><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-navy-600" />الإيرادات</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-[#7ea6dc]" />المصروفات والتكاليف</span></div>}>
          <MonthlyChart data={monthly} fmt={money} onSelect={() => openModal({ kind: "kpi", key: "profit", period: "ytd" })} />
          <p className="mt-1 text-[11px] text-muted">الرقم الأخضر أسفل كل شهر هو صافي الربح. الشهر الحالي حتى {localISODate().slice(8, 10)} منه فقط.</p>
        </Panel>
        <Panel title="المبيعات اليومية – آخر 14 يوماً" bodyClass="p-3 md:p-4">
          <DailyChart data={daily} fmt={money} />
          <p className="mt-1 text-[11px] text-muted">أيام الجمعة عطلة (أعمدة باهتة). الخط الأخضر المتقطع متوسط المبيعات.</p>
        </Panel>
      </div>

      {/* آخر العمليات + التنبيهات */}
      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="آخر العمليات المحاسبية" actions={<Link href="/journal" className="no-print text-xs font-bold text-blue-mid hover:underline">عرض كل القيود ←</Link>}>
          <DataTable rows={recent} cols={entryCols} rowKey={(e) => e.id} pageSize={8} dense exportName="recent-entries" onRowClick={(e) => openModal({ kind: "entry", id: e.id })}
            searchText={(e) => `${e.no} ${e.desc}`} filters={[{ label: "النوع", options: typeOpts, test: (e, v) => e.type === v }, { label: "الحالة", options: [{ value: "posted", label: "مرحّل" }, { value: "draft", label: "مسودة" }], test: (e, v) => e.status === v }]} />
        </Panel>
        <Panel title="التنبيهات المالية" actions={<Badge tone={alerts.some((a) => a.level === "danger") ? "red" : "green"}>{alerts.filter((a) => a.level !== "info").length} تنبيهات</Badge>} className="print-flat">
          <ul className="scroll-thin max-h-[480px] divide-y divide-line overflow-y-auto">
            {shownAlerts.map((a) => (
              <li key={a.id}>
                <button onClick={() => a.target?.kind === "entry" ? openModal({ kind: "entry", id: a.target.id }) : a.target?.kind === "kpi" ? openModal({ kind: "kpi", key: a.target.key, period }) : undefined}
                  disabled={!a.target} className="flex w-full items-start gap-2.5 px-4 py-3 text-start enabled:hover:bg-slate-50">
                  <span className="mt-0.5 shrink-0">{alertIcon[a.level]}</span>
                  <span className="min-w-0"><span className="block text-[13px] font-bold text-navy-900">{a.title}</span><span className="block text-xs leading-relaxed text-muted">{a.detail}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* الصناديق والبنوك + حدود الائتمان */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="أرصدة الصناديق والبنوك" actions={<Btn size="sm" className="no-print" onClick={k("cash")}>التفاصيل</Btn>}>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr className="bg-navy-50 text-xs font-bold text-navy-900"><th className="px-3 py-2 text-start">الحساب</th><th className="px-3 py-2 text-end">بالعملة الأصلية</th><th className="px-3 py-2 text-end">بعملة العرض</th></tr></thead>
              <tbody>
                {cashAccs.map((a) => {
                  const c = a.cur ?? "YER";
                  return (
                    <tr key={a.code} className="border-t border-line">
                      <td className="px-3 py-2"><span className="font-bold">{a.name}</span></td>
                      <td className="num px-3 py-2 text-end text-muted">{fmtNum(accountOriginalBalance(entries, a.code), CURRENCIES[c].dec)} {CURRENCIES[c].symbol}</td>
                      <td className="num px-3 py-2 text-end font-bold">{money(accountBalance(entries, a.code))}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr className="border-t-2 border-navy-200 bg-navy-50 font-extrabold"><td className="px-3 py-2" colSpan={2}>الإجمالي</td><td className="num px-3 py-2 text-end">{money(cashTotal)}</td></tr></tfoot>
            </table>
          </div>
        </Panel>

        <Panel title="حدود الائتمان للعملاء" icon={over.length ? <AlertTriangle size={16} className="text-bad" /> : undefined}
          actions={<Badge tone={over.length ? "red" : "green"}>{over.length ? `${over.length} تجاوزوا الحد` : "لا تجاوزات"}</Badge>}>
          <ul className="divide-y divide-line">
            {credit.slice(0, 6).map((c) => (
              <li key={c.party}>
                <button onClick={k("ar")} className="flex w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-bold text-navy-900">{c.name}</span>
                      <span className="num text-xs font-bold">{money(c.balance)}</span>
                    </span>
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded bg-slate-200"><span className={`block h-full rounded ${c.usage > 1 ? "bg-bad" : c.usage > 0.8 ? "bg-amber-500" : "bg-blue-mid"}`} style={{ width: `${Math.min(100, c.usage * 100)}%` }} /></span>
                      <span className={`num w-10 text-end text-[11px] font-bold ${c.usage > 1 ? "text-bad" : "text-muted"}`}>{Math.round(c.usage * 100)}%</span>
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted">الحد: <span className="num">{money(c.limit)}</span>{c.over > 0 && <b className="text-bad"> • تجاوز بمقدار <span className="num">{money(c.over)}</span></b>}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <p className="no-print mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted"><Boxes size={13} /> جميع الأرقام محسوبة من القيود المحاسبية المرحّلة في دفتر الأستاذ (بيانات عرض).</p>
    </div>
  );
}
