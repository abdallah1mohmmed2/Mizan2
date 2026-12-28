"use client";

import { useMemo, type ReactNode } from "react";
import { useApp } from "../AppProvider";
import { Badge, Btn, Modal, printModal } from "../ui/ui";
import { DataTable, type Col } from "../ui/DataTable";
import type { JEntry } from "@/lib/demo-data";
import {
  accountBalance, accountOriginalBalance, lineBase, net, partyBalances, partyName, periodStats, rangeFor,
  type PeriodKey, type Range,
} from "@/lib/accounting";
import { CURRENCIES, fmtDate, fmtNum, round2 } from "@/lib/format";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
} from "@/lib/activity-isolation";
import { itemTotalBalance } from "@/lib/inventory";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import { Printer } from "lucide-react";

export const KPI_TITLES: Record<string, string> = {
  sales: "إجمالي المبيعات", purchases: "إجمالي المشتريات", profit: "صافي الأرباح", expenses: "المصروفات التشغيلية",
  cash: "أرصدة الصناديق والبنوك", ar: "الديون المستحقة على العملاء", ap: "مستحقات الموردين", inventory: "قيمة المخزون",
};

function Summary({ items }: { items: { l: string; v: ReactNode; tone?: string }[] }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
      {items.map((s) => (
        <div key={s.l} className="rounded-lg border border-line bg-paper px-3 py-2">
          <div className="text-[11px] font-semibold text-muted">{s.l}</div>
          <div className={`text-[15px] font-extrabold ${s.tone ?? "text-navy-900"}`}>{s.v}</div>
        </div>
      ))}
    </div>
  );
}

function entryAmount(e: JEntry, pred: (c: string) => boolean, side: "dr" | "cr") {
  return round2(e.lines.reduce((s, l) => (pred(l.acc) ? s + lineBase(e, l)[side] : s), 0));
}
const partyOf = (e: JEntry) => partyName(e.lines.find((l) => l.party)?.party) || "—";

export function KpiDetailModal({ kpi, period }: { kpi: string; period: string }) {
  const { activeCompanyId, businessProfile, entries, closeModal, openModal, money, accounts, items, parties, warehouses, company } = useApp();
  const pk = period as PeriodKey;
  const { cur, prev, label } = rangeFor(pk, company.fiscalYearStart);
  const open = (id: string) => openModal({ kind: "entry", id });
  const inR = (e: JEntry, r: Range) => e.status === "posted" && e.date >= r.from && e.date <= r.to;
  const st = useMemo(() => periodStats(entries, cur), [entries, cur]);
  const pst = useMemo(() => (prev ? periodStats(entries, prev) : null), [entries, prev]);

  const dateCol = <T extends { date: string }>(): Col<T> => ({ key: "date", header: "التاريخ", render: (r) => <span className="num">{fmtDate(r.date)}</span>, sort: (r) => r.date, csv: (r) => r.date });
  let body: ReactNode = null;

  if (kpi === "sales" || kpi === "purchases") {
    const isSales = kpi === "sales";
    const rows = entries
      .filter((e) => inR(e, cur) && (isSales ? e.type === "sales" || e.type === "return" : e.type === "purchase"))
      .map((e) => {
        const amount = isSales ? entryAmount(e, (c) => c === "4101", "cr") - entryAmount(e, (c) => c === "4102", "dr") : entryAmount(e, (c) => c === "1131", "dr");
        const credit = e.lines.some((l) => l.party);
        return { e, amount, credit, id: e.id, date: e.date };
      })
      .sort((a, b) => (b.date + b.e.id).localeCompare(a.date + a.e.id));
    const cols: Col<(typeof rows)[number]>[] = [
      dateCol(),
      { key: "no", header: "رقم المستند", render: (r) => <span className="num font-bold text-blue-mid" dir="ltr">{r.e.no}</span>, sort: (r) => r.e.no, csv: (r) => r.e.no },
      { key: "party", header: "العميل/المورد", render: (r) => r.credit ? partyOf(r.e) : <span className="text-muted">نقدي</span>, sort: (r) => partyOf(r.e), csv: (r) => partyOf(r.e), hideMobile: true },
      { key: "kind", header: "النوع", render: (r) => r.e.type === "return" ? <Badge tone="red">مرتجع</Badge> : <Badge tone={r.credit ? "amber" : "green"}>{r.credit ? "آجل" : "نقدي"}</Badge>, sort: (r) => (r.e.type === "return" ? "مرتجع" : r.credit ? "آجل" : "نقدي"), csv: (r) => (r.e.type === "return" ? "مرتجع" : r.credit ? "آجل" : "نقدي") },
      { key: "amount", header: "المبلغ", align: "end", render: (r) => <span className={`num font-bold ${r.amount < 0 ? "text-bad" : ""}`}>{money(r.amount)}</span>, sort: (r) => r.amount, csv: (r) => r.amount },
    ];
    const total = rows.reduce((s, r) => s + r.amount, 0);
    body = (
      <>
        <Summary items={isSales
          ? [{ l: "صافي المبيعات", v: money(st.netSales) }, { l: "المرتجعات", v: money(st.returns), tone: "text-bad" }, { l: "عدد المستندات", v: rows.length }, { l: "مجمل الربح", v: money(st.gross), tone: "text-ok" }]
          : [{ l: "إجمالي المشتريات", v: money(st.purchases) }, { l: "عدد الفواتير", v: rows.length }, { l: "متوسط الفاتورة", v: money(rows.length ? total / rows.length : 0) }, { l: "الفترة السابقة", v: pst ? money(pst.purchases) : "—" }]} />
        <div className="overflow-hidden rounded-lg border border-line">
          <DataTable rows={rows} cols={cols} rowKey={(r) => r.id} pageSize={10} onRowClick={(r) => open(r.e.id)} exportName={isSales ? "sales" : "purchases"}
            searchText={(r) => `${r.e.no} ${r.e.desc} ${partyOf(r.e)}`}
            filters={isSales ? [{ label: "النوع", options: [{ value: "cash", label: "نقدي" }, { value: "credit", label: "آجل" }, { value: "return", label: "مرتجع" }], test: (r, v) => (v === "return" ? r.e.type === "return" : v === "credit" ? r.credit && r.e.type !== "return" : !r.credit && r.e.type !== "return") }] : undefined}
            footer={<tr><td className="px-3 py-2" colSpan={4}>الإجمالي (قبل التصفية)</td><td className="num px-3 py-2 text-end">{money(total)}</td></tr>} />
        </div>
      </>
    );
  } else if (kpi === "profit" || kpi === "expenses") {
    const accs = accounts.filter((a) => a.leaf && a.code.startsWith("52"));
    const val = (code: string, r: Range) => net(entries, (c) => c === code, r);
    const lineRows: { n: string; cur: number; prev: number | null; bold?: boolean; tone?: string }[] = [];
    if (kpi === "profit") {
      lineRows.push({ n: "صافي المبيعات", cur: st.netSales, prev: pst?.netSales ?? null, bold: true });
      lineRows.push({ n: "(−) تكلفة البضاعة المباعة", cur: -st.cogs, prev: pst ? -pst.cogs : null });
      lineRows.push({ n: "مجمل الربح", cur: st.gross, prev: pst?.gross ?? null, bold: true, tone: "text-ok" });
    }
    accs.forEach((a) => lineRows.push({ n: `(−) ${a.name}`, cur: kpi === "profit" ? -val(a.code, cur) : val(a.code, cur), prev: prev ? (kpi === "profit" ? -val(a.code, prev) : val(a.code, prev)) : null }));
    if (kpi === "profit") {
      lineRows.push({ n: "(+) إيرادات أخرى (فروق عملة)", cur: st.otherIncome, prev: pst?.otherIncome ?? null });
      lineRows.push({ n: "صافي الربح", cur: st.netProfit, prev: pst?.netProfit ?? null, bold: true, tone: st.netProfit >= 0 ? "text-ok" : "text-bad" });
    }
    const totalRow = kpi === "expenses" ? { cur: st.opex, prev: pst?.opex ?? null } : null;
    body = (
      <>
        <Summary items={kpi === "profit"
          ? [{ l: "صافي الربح", v: money(st.netProfit), tone: st.netProfit >= 0 ? "text-ok" : "text-bad" }, { l: "هامش صافي الربح", v: `${fmtNum(st.netSales ? (st.netProfit / st.netSales) * 100 : 0, 1)}%` }, { l: "مجمل الربح", v: money(st.gross) }, { l: "المصروفات التشغيلية", v: money(st.opex) }]
          : [{ l: "إجمالي المصروفات", v: money(st.opex) }, { l: "الفترة السابقة", v: pst ? money(pst.opex) : "—" }, { l: "نسبتها من المبيعات", v: `${fmtNum(st.netSales ? (st.opex / st.netSales) * 100 : 0, 1)}%` }, { l: "الفترة", v: label }]} />
        <div className="scroll-thin overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-navy-50 text-xs font-bold text-navy-900"><th className="px-3 py-2 text-start">{kpi === "profit" ? "قائمة الدخل المختصرة" : "الحساب"}</th><th className="px-3 py-2 text-end">الفترة الحالية</th>{prev && <th className="px-3 py-2 text-end">الفترة السابقة</th>}{prev && <th className="px-3 py-2 text-end">التغيّر</th>}</tr></thead>
            <tbody>
              {lineRows.map((r) => {
                const ch = r.prev !== null && Math.abs(r.prev) > 1 ? ((r.cur - r.prev) / Math.abs(r.prev)) * 100 : null;
                const bad = kpi === "expenses" && ch !== null && ch > 0;
                return (
                  <tr key={r.n} className={`border-t border-line ${r.bold ? "bg-navy-50/70 font-extrabold" : ""}`}>
                    <td className="px-3 py-2">{r.n}</td>
                    <td className={`num px-3 py-2 text-end ${r.tone ?? ""}`}>{money(r.cur)}</td>
                    {prev && <td className="num px-3 py-2 text-end text-muted">{r.prev === null ? "—" : money(r.prev)}</td>}
                    {prev && <td className={`num px-3 py-2 text-end text-xs font-bold ${bad ? "text-bad" : ch !== null && ch < 0 && kpi === "expenses" ? "text-ok" : "text-muted"}`}>{ch === null ? "—" : `${ch > 0 ? "+" : ""}${fmtNum(ch, 1)}%`}</td>}
                  </tr>
                );
              })}
            </tbody>
            {totalRow && <tfoot><tr className="border-t-2 border-navy-200 bg-navy-50 font-extrabold"><td className="px-3 py-2">الإجمالي</td><td className="num px-3 py-2 text-end">{money(totalRow.cur)}</td>{prev && <td className="num px-3 py-2 text-end">{money(totalRow.prev ?? 0)}</td>}{prev && <td />}</tr></tfoot>}
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">مقارنة الشهر الحالي تتم مع نفس عدد الأيام من الشهر السابق.</p>
      </>
    );
  } else if (kpi === "cash") {
    const rows = accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")).map((a) => ({
      code: a.code, name: a.name, cur: a.cur ?? company.baseCurrency, orig: accountOriginalBalance(entries, a.code, company.baseCurrency), base: accountBalance(entries, a.code), type: a.role === "bank" ? "بنك" : "صندوق",
    }));
    const total = rows.reduce((s, r) => s + r.base, 0);
    const cols: Col<(typeof rows)[number]>[] = [
      { key: "name", header: "الحساب", render: (r) => <span><b>{r.name}</b> <span className="num text-xs text-muted">{r.code}</span></span>, sort: (r) => r.name },
      { key: "type", header: "النوع", render: (r) => <Badge tone={r.type === "بنك" ? "blue" : "navy"}>{r.type}</Badge>, sort: (r) => r.type, hideMobile: true },
      { key: "orig", header: "الرصيد بالعملة الأصلية", align: "end", render: (r) => <span className="num">{fmtNum(r.orig, CURRENCIES[r.cur].dec)} {CURRENCIES[r.cur].symbol}</span>, sort: (r) => r.orig * 1 },
      { key: "base", header: "المكافئ بالعملة الأساسية", align: "end", render: (r) => <span className="num font-bold">{fmtNum(r.base)} {CURRENCIES[company.baseCurrency].symbol}</span>, sort: (r) => r.base },
    ];
    body = (
      <>
        <Summary items={[{ l: "إجمالي النقد والبنوك", v: money(total) }, { l: "الصناديق", v: money(rows.filter((r) => r.type === "صندوق").reduce((s, r) => s + r.base, 0)) }, { l: "البنوك", v: money(rows.filter((r) => r.type === "بنك").reduce((s, r) => s + r.base, 0)) }, { l: "عدد الحسابات", v: rows.length }]} />
        <div className="overflow-hidden rounded-lg border border-line">
          <DataTable rows={rows} cols={cols} rowKey={(r) => r.code} toolbar={false} footer={<tr><td className="px-3 py-2" colSpan={3}>الإجمالي بالعملة الأساسية ({CURRENCIES[company.baseCurrency].name})</td><td className="num px-3 py-2 text-end">{fmtNum(total)} {CURRENCIES[company.baseCurrency].symbol}</td></tr>} />
        </div>
        <p className="mt-2 text-xs text-muted">الرصيد الأساسي = مجموع القيود المسجلة بسعر الصرف المحفوظ لكل قيد، وليس بسعر اليوم، لذلك لا تتغير الأرصدة التاريخية بتعديل أسعار الصرف.</p>
      </>
    );
  } else if (kpi === "ar" || kpi === "ap") {
    const isAR = kpi === "ar";
    const bal = partyBalances(entries, isAR ? "customer" : "supplier");
    const rows = parties.filter((p) => p.kind === (isAR ? "customer" : "supplier")).map((p) => ({ ...p, bal: bal.get(p.id) ?? 0, usage: p.limit ? (bal.get(p.id) ?? 0) / p.limit : 0 }));
    const total = rows.reduce((s, r) => s + r.bal, 0);
    const cols: Col<(typeof rows)[number]>[] = [
      { key: "name", header: isAR ? "العميل" : "المورد", render: (r) => <b>{r.name}</b>, sort: (r) => r.name },
      { key: "city", header: "المدينة", render: (r) => r.city, sort: (r) => r.city, hideMobile: true },
      { key: "bal", header: "الرصيد", align: "end", render: (r) => <span className="num font-bold">{money(r.bal)}</span>, sort: (r) => r.bal },
      ...(isAR ? [
        { key: "limit", header: "حد الائتمان", align: "end" as const, render: (r: (typeof rows)[number]) => <span className="num text-muted">{fmtNum(r.limit ?? 0)}</span>, sort: (r: (typeof rows)[number]) => r.limit ?? 0, hideMobile: true },
        { key: "usage", header: "الاستخدام", render: (r: (typeof rows)[number]) => (
          <div className="flex min-w-[110px] items-center gap-2">
            <div className="h-1.5 flex-1 rounded bg-slate-200"><div className={`h-full rounded ${r.usage > 1 ? "bg-bad" : r.usage > 0.8 ? "bg-amber-500" : "bg-blue-mid"}`} style={{ width: `${Math.min(100, r.usage * 100)}%` }} /></div>
            <span className={`num text-xs font-bold ${r.usage > 1 ? "text-bad" : ""}`}>{Math.round(r.usage * 100)}%</span>
          </div>), sort: (r: (typeof rows)[number]) => r.usage, csv: (r: (typeof rows)[number]) => Math.round(r.usage * 100) },
      ] : []),
    ];
    const over = rows.filter((r) => r.usage > 1).length;
    body = (
      <>
        <Summary items={isAR
          ? [{ l: "إجمالي الديون", v: money(total) }, { l: "عدد العملاء المدينين", v: rows.filter((r) => r.bal > 0).length }, { l: "تجاوزوا حد الائتمان", v: over, tone: over ? "text-bad" : "text-ok" }, { l: "أعلى مديونية", v: money(Math.max(...rows.map((r) => r.bal))) }]
          : [{ l: "إجمالي المستحقات", v: money(total) }, { l: "عدد الموردين", v: rows.length }, { l: "أكبر مستحق", v: money(Math.max(...rows.map((r) => r.bal))) }, { l: "موردون بالدولار", v: parties.filter((party) => party.kind === "supplier" && party.cur === "USD").length }]} />
        <div className="overflow-hidden rounded-lg border border-line">
          <DataTable rows={rows} cols={cols} rowKey={(r) => r.id} initialSort={{ key: "bal", dir: "desc" }} exportName={isAR ? "receivables" : "payables"} searchText={(r) => r.name + r.city}
            footer={<tr><td className="px-3 py-2" colSpan={2}>الإجمالي</td><td className="num px-3 py-2 text-end">{money(total)}</td>{isAR && <td className="hidden md:table-cell" />}{isAR && <td />}</tr>} />
        </div>
      </>
    );
  } else if (kpi === "inventory") {
    const ledger = accountBalance(entries, "1131");
    const itemMeta = loadAllItemMeta(activeCompanyId);
    const scopedItems = filterItemsByActivity(items, itemMeta, businessProfile.id);
    const hiddenOtherCount = countHiddenOtherActivityItems(items, itemMeta, businessProfile.id);
    const rows = scopedItems.map((i) => { const stock = itemTotalBalance(entries, items, warehouses, i.code); return { ...i, stock, value: stock * i.cost, low: stock <= i.reorder }; });
    const lowCount = rows.filter((r) => r.low).length;
    const cols: Col<(typeof rows)[number]>[] = [
      { key: "name", header: "الصنف", render: (r) => <span><b>{r.name}</b> <span className="num text-xs text-muted">{r.code}</span></span>, sort: (r) => r.name },
      { key: "stock", header: "المتوفر", align: "end", render: (r) => <span className="num">{fmtNum(r.stock)} {r.unit}</span>, sort: (r) => r.stock },
      { key: "re", header: "حد الطلب", align: "end", render: (r) => <span className="num text-muted">{fmtNum(r.reorder)}</span>, sort: (r) => r.reorder, hideMobile: true },
      { key: "cost", header: "التكلفة", align: "end", render: (r) => <span className="num">{fmtNum(r.cost)}</span>, sort: (r) => r.cost, hideMobile: true },
      { key: "st", header: "الحالة", render: (r) => (r.low ? <Badge tone="red">تحت حد الطلب</Badge> : <Badge tone="green">كافٍ</Badge>), sort: (r) => (r.low ? 0 : 1), csv: (r) => (r.low ? "تحت حد الطلب" : "كافٍ") },
    ];
    body = (
      <>
        <Summary items={[{ l: hiddenOtherCount > 0 ? "قيمة المخزون الدفترية (الكل)" : "قيمة المخزون الدفترية", v: money(ledger) }, { l: hiddenOtherCount > 0 ? `أصناف النشاط (${hiddenOtherCount} مخفي)` : "عدد الأصناف", v: scopedItems.length }, { l: "تحت حد الطلب", v: lowCount, tone: lowCount ? "text-bad" : "text-ok" }, { l: "مشتريات الفترة", v: money(st.purchases) }]} />
        <div className="overflow-hidden rounded-lg border border-line">
          <DataTable rows={rows} cols={cols} rowKey={(r) => r.code} exportName="inventory" searchText={(r) => r.name + r.code + r.barcode} filters={[{ label: "الحالة", options: [{ value: "low", label: "تحت حد الطلب" }], test: (r) => r.low }]} />
        </div>
        <p className="mt-2 text-xs text-muted">
          الكميات محسوبة من حركات المستودعات المسجلة ومُصفّاة للنشاط الحالي ({businessProfile.name})، والقيمة الدفترية مأخوذة من إجمالي حساب المخزون 1131 في دفتر الأستاذ.
        </p>
      </>
    );
  }

  return (
    <Modal size="lg" title={KPI_TITLES[kpi] ?? "تفاصيل"} subtitle={`${label} • المبالغ بعملة العرض المختارة`} onClose={closeModal}
      headerExtra={<Btn size="sm" onClick={() => printModal(false)}><Printer size={14} /> طباعة</Btn>}
      footer={<><span className="text-xs text-muted">انقر على أي صف مستند لعرض القيد المحاسبي</span><Btn onClick={closeModal}>إغلاق</Btn></>}>
      {body}
    </Modal>
  );
}
