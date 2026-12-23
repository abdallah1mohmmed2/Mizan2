"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Printer, CalendarDays, FileText } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { accName, lineBase, TYPE_LABEL } from "@/lib/accounting";
import { fmtDate, fmtMoney, localISODate, round2 } from "@/lib/format";
import type { SourceDocument } from "@/lib/demo-data";
import type { CurCode } from "@/lib/format";

type StatementRow = {
  key: string; date: string; no: string; description: string; type: string;
  debit: number; credit: number; balance: number; document?: SourceDocument; documentCurrency?: CurCode;
};

function validDate(value: string) {
  return !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value);
}

export function PartyStatement() {
  const searchParams = useSearchParams();
  const partyId = searchParams.get("id") ?? "";
  const { parties, entries, company, storageReady, storageError } = useApp();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const party = parties.find((item) => item.id === partyId);

  const statement = useMemo(() => {
    if (!party) return { rows: [] as StatementRow[], opening: 0, totalDebit: 0, totalCredit: 0, closing: 0 };
    const account = party.kind === "customer" ? "1121" : "2101";
    const movements = entries
      .filter((entry) => entry.status === "posted")
      .flatMap((entry) => {
        const matchingLines = entry.lines.filter((line) => line.acc === account && line.party === party.id);
        if (matchingLines.length) return matchingLines.map((line, index) => {
          const base = lineBase(entry, line);
          const signed = party.kind === "customer" ? base.dr - base.cr : base.cr - base.dr;
          return { entry, index, debit: base.dr, credit: base.cr, signed };
        });
        // Include fully-paid invoices in the party statement even when no receivable/payable remains.
        if (entry.document?.partyId === party.id) return [{
          entry, index: 0, debit: 0, credit: 0, signed: 0,
        }];
        return [];
      })
      .sort((a, b) => a.entry.date.localeCompare(b.entry.date) ||
        a.entry.no.localeCompare(b.entry.no) || a.index - b.index);

    const opening = from
      ? round2(movements.filter((m) => m.entry.date < from).reduce((sum, m) => sum + m.signed, 0))
      : 0;
    let running = opening;
    const period = movements.filter((m) => (!from || m.entry.date >= from) && (!to || m.entry.date <= to));
    const rows = period.map((m, index) => {
      running = round2(running + m.signed);
      return {
        key: m.entry.id + "-" + m.index + "-" + index,
        date: m.entry.date, no: m.entry.no, description: m.entry.desc,
        type: TYPE_LABEL[m.entry.type], debit: m.debit, credit: m.credit, balance: running, document: m.entry.document, documentCurrency: m.entry.cur,
      };
    });
    return {
      rows, opening,
      totalDebit: round2(period.reduce((sum, m) => sum + m.debit, 0)),
      totalCredit: round2(period.reduce((sum, m) => sum + m.credit, 0)),
      closing: running,
    };
  }, [party, entries, from, to]);

  const balanceLabel = (balance: number) => {
    if (Math.abs(balance) < 0.005) return "متزن";
    const isPositive = balance > 0;
    const label = party?.kind === "customer"
      ? (isPositive ? "عليه" : "له")
      : (isPositive ? "له" : "عليه");
    return label + " " + fmtMoney(Math.abs(balance), "YER");
  };

  if (!storageReady) return <div className="p-6 text-sm text-muted">جارٍ تحميل السجل المحلي…</div>;
  if (storageError) return <div className="rounded-xl border border-bad/30 bg-bad-soft p-5 text-sm text-bad">{storageError}</div>;
  if (!party) return <div className="space-y-3 rounded-xl border border-line bg-white p-6"><h1 className="text-lg font-bold text-navy-900">الطرف غير موجود</h1><p className="text-sm text-muted">قد يكون رمز الطرف غير صحيح أو أن سجل الأطراف لم يُستعد بعد.</p><Link href="/parties" className="text-sm font-bold text-blue-mid">العودة إلى العملاء والموردين</Link></div>;

  const account = party.kind === "customer" ? "1121" : "2101";
  const invalidRange = !validDate(from) || !validDate(to) || (!!from && !!to && from > to);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href="/parties" className="inline-flex items-center gap-2 text-sm font-bold text-muted hover:text-navy-900"><ArrowRight size={17}/> العملاء والموردون</Link>
        <button onClick={() => window.print()} disabled={invalidRange} className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-800 px-4 text-sm font-bold text-white disabled:opacity-50"><Printer size={17}/> طباعة / حفظ PDF</button>
      </div>

      <header className="rounded-xl border border-line bg-white p-5 print-flat">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-muted">{company.name} · {company.branch}</div>
            <h1 className="mt-2 text-2xl font-extrabold text-navy-900">كشف حساب {party.kind === "customer" ? "عميل" : "مورد"}</h1>
            <div className="mt-2 text-lg font-bold text-ink">{party.name}</div>
            <div className="mt-1 text-sm text-muted">{party.id} · {party.city} · {party.phone || "بدون هاتف"}</div>
          </div>
          <div className="min-w-44 rounded-lg bg-navy-50 p-3">
            <div className="text-xs text-muted">الرصيد الختامي</div>
            <div className="mt-1 text-lg font-extrabold text-navy-900">{balanceLabel(statement.closing)}</div>
            <div className="mt-2 text-[11px] text-muted">الحساب: {account} · {accName(account)}</div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-3">
          <div><div className="text-xs text-muted">تاريخ التقرير</div><div className="mt-1 text-sm font-semibold">{fmtDate(localISODate())}</div></div>
          <div><div className="text-xs text-muted">من تاريخ</div><div className="mt-1 text-sm font-semibold">{from ? fmtDate(from) : "بداية السجل"}</div></div>
          <div><div className="text-xs text-muted">إلى تاريخ</div><div className="mt-1 text-sm font-semibold">{to ? fmtDate(to) : "حتى آخر حركة"}</div></div>
        </div>
      </header>

      <section className="no-print rounded-xl border border-line bg-white p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-navy-900"><CalendarDays size={17}/> تحديد فترة الكشف</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-muted">من تاريخ<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"/></label>
          <label className="text-xs font-semibold text-muted">إلى تاريخ<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"/></label>
        </div>
        {invalidRange && <p className="mt-2 text-xs text-bad">تحقق من التاريخين؛ يجب أن يكون تاريخ البداية قبل تاريخ النهاية.</p>}
        <p className="mt-2 text-xs text-muted">عند اختيار تاريخ بداية، يظهر الرصيد المرحّل من جميع الحركات السابقة له.</p>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">الرصيد المرحّل قبل الفترة</div><div className="mt-1 font-bold text-navy-900">{balanceLabel(statement.opening)}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">إجمالي المدين خلال الفترة</div><div className="mt-1 font-bold text-navy-900">{fmtMoney(statement.totalDebit, "YER")}</div></div>
        <div className="rounded-xl border border-line bg-white p-4"><div className="text-xs text-muted">إجمالي الدائن خلال الفترة</div><div className="mt-1 font-bold text-navy-900">{fmtMoney(statement.totalCredit, "YER")}</div></div>
      </div>

      <section className="overflow-hidden rounded-xl border border-line bg-white print-flat">
        <div className="flex items-center gap-2 border-b border-line p-4"><FileText size={17} className="text-blue-mid"/><h2 className="font-bold text-navy-900">تفاصيل الحركات</h2><span className="ms-auto text-xs text-muted">{statement.rows.length} حركة</span></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-right text-sm">
            <thead className="bg-navy-50 text-xs text-navy-800"><tr><th className="px-3 py-3">التاريخ</th><th className="px-3 py-3">رقم القيد</th><th className="px-3 py-3">البيان</th><th className="px-3 py-3">النوع</th><th className="px-3 py-3">مدين</th><th className="px-3 py-3">دائن</th><th className="px-3 py-3">الرصيد الجاري</th></tr></thead>
            <tbody>
              <tr className="border-t border-line bg-slate-50 font-semibold"><td colSpan={4} className="px-3 py-3">رصيد مرحّل قبل الفترة</td><td colSpan={3} className="px-3 py-3">{balanceLabel(statement.opening)}</td></tr>
              {statement.rows.map((row) => <tr key={row.key} className="border-t border-line">
                <td className="whitespace-nowrap px-3 py-3">{fmtDate(row.date)}</td><td className="px-3 py-3 font-mono text-xs">{row.no}</td><td className="px-3 py-3">{row.description}{row.document && <div className="mt-1 rounded bg-slate-50 p-2 text-[11px] leading-relaxed text-muted"><div className="font-bold text-navy-800">تفاصيل المستند الأصلي · {row.document.kind === "sale" ? "فاتورة بيع" : row.document.kind === "purchase" ? "فاتورة شراء" : row.document.kind === "salesReturn" ? "مرتجع مبيعات" : row.document.kind === "purchaseReturn" ? "مرتجع مشتريات" : row.document.kind === "receipt" ? "سند قبض" : "سند صرف"}</div><div>{row.document.kind === "receipt" || row.document.kind === "payment" ? "مبلغ السند: " + fmtMoney(row.document.allocatedAmount ?? row.document.paidAmount, row.documentCurrency ?? "YER") : "الإجمالي: " + fmtMoney(row.document.lines.reduce((sum, line) => sum + line.lineTotal, 0), row.documentCurrency ?? "YER") + " · المدفوع: " + fmtMoney(row.document.paidAmount, row.documentCurrency ?? "YER") + " · المتبقي: " + fmtMoney(row.document.dueAmount, row.documentCurrency ?? "YER")}</div>{row.document.lines.length > 0 && <ul className="mt-1 list-disc pe-4">{row.document.lines.map((line, lineIndex) => <li key={lineIndex}>{line.itemName} — {line.quantity} {line.unit} × {fmtMoney(line.unitPrice, row.documentCurrency ?? "YER")}</li>)}</ul>}</div>}</td><td className="px-3 py-3 text-xs">{row.type}</td>
                <td className="whitespace-nowrap px-3 py-3 tabular-nums">{row.debit ? fmtMoney(row.debit, "YER") : "—"}</td><td className="whitespace-nowrap px-3 py-3 tabular-nums">{row.credit ? fmtMoney(row.credit, "YER") : "—"}</td><td className="whitespace-nowrap px-3 py-3 font-bold">{balanceLabel(row.balance)}</td>
              </tr>)}
              {statement.rows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted">لا توجد حركات مرحّلة لهذا الطرف ضمن الفترة المحددة.</td></tr>}
            </tbody>
            <tfoot className="border-t-2 border-navy-200 bg-navy-50 font-bold"><tr><td colSpan={4} className="px-3 py-3">إجمالي الفترة</td><td className="px-3 py-3">{fmtMoney(statement.totalDebit, "YER")}</td><td className="px-3 py-3">{fmtMoney(statement.totalCredit, "YER")}</td><td className="px-3 py-3">{balanceLabel(statement.closing)}</td></tr></tfoot>
          </table>
        </div>
        <div className="border-t border-line px-4 py-3 text-[11px] text-muted">جميع المبالغ محوّلة بسعر الصرف المحفوظ في كل قيد إلى العملة الأساسية الحالية للمحرك (الريال اليمني). المسودات غير مدرجة.</div>
      </section>
      <footer className="print-only mt-8 grid grid-cols-2 gap-8 text-center text-sm"><div className="border-t border-slate-400 pt-2">توقيع المحاسب</div><div className="border-t border-slate-400 pt-2">اعتماد الإدارة</div></footer>
    </div>
  );
}
