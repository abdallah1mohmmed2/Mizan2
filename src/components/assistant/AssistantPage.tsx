"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { Bot, Send, ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { answerQuestion, ASSISTANT_QUESTIONS, type AssistantAnswer } from "@/lib/accounting";
import { buildBalanceSheet, buildIncomeStatement, buildVatReport } from "@/lib/reports";
import { Badge, Btn, Panel } from "@/components/ui/ui";
import { localISODate } from "@/lib/format";

interface Msg { q: string; a: AssistantAnswer }

export function AssistantPage() {
  const { entries, accounts, items, company, money } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  const today = localISODate();
  const pnl = useMemo(
    () => buildIncomeStatement(entries, accounts, { from: company.fiscalYearStart, to: today }),
    [entries, accounts, company.fiscalYearStart, today],
  );
  const cashTotal = useMemo(() => {
    const bs = buildBalanceSheet(entries, accounts, today);
    const cashCodes = new Set(accounts.filter((a) => a.role === "cash" || a.role === "bank").map((a) => a.code));
    return bs.assets.filter((a) => cashCodes.has(a.code)).reduce((s, a) => s + a.amount, 0);
  }, [entries, accounts, today]);
  const vat = useMemo(
    () => buildVatReport(entries, accounts, { from: company.fiscalYearStart, to: today }, company.defaultTaxRate ?? 0),
    [entries, accounts, company.fiscalYearStart, today, company.defaultTaxRate],
  );

  const ask = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (trimmed.includes("ضريبة") || trimmed.toLowerCase().includes("vat")) {
      setMsgs((m) => [
        ...m,
        {
          q: trimmed,
          a: {
            title: "ملخص ضريبة القيمة المضافة (حساب 2103)",
            lines: [
              `ضريبة المخرجات للفترة الحالية: ${money(vat.outputVat)}.`,
              `التسويات / المدفوع للضريبة: ${money(vat.inputOrAdjustment)}.`,
              `صافي الضريبة المستحقة للفترة: ${money(vat.netVatPayable)}.`,
              `الرصيد التراكمي الختامي لحساب 2103: ${money(vat.closingVatBalance)}.`,
            ],
            source: `حساب 2103 من بداية السنة المالية ${company.fiscalYearStart}`,
          },
        },
      ]);
    } else {
      setMsgs((m) => [...m, { q: trimmed, a: answerQuestion(trimmed, entries, money, items) }]);
    }
    setText("");
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">المساعد المحاسبي الذكي</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">المساعد المحاسبي المحلي</h1>
          <p className="text-xs text-muted">يجيب حصرياً من القيود المرحّلة داخل دفتر الأستاذ لشركة «{company.name}» دون اتصال خارجي أو أرقام تخمينية.</p>
        </div>
        {msgs.length > 0 && (
          <Btn onClick={() => setMsgs([])}><Trash2 size={15} /> مسح المحادثة</Btn>
        )}
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-line bg-white p-3">
          <div className="text-xs text-muted">صافي المبيعات (السنة)</div>
          <div className="num mt-1 text-base font-extrabold text-navy-900">{money(pnl.netSales)}</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3">
          <div className="text-xs text-muted">صافي الربح (السنة)</div>
          <div className={`num mt-1 text-base font-extrabold ${pnl.netProfit >= 0 ? "text-ok" : "text-bad"}`}>{money(pnl.netProfit)}</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3">
          <div className="text-xs text-muted">النقدية والبنوك</div>
          <div className="num mt-1 text-base font-extrabold text-navy-900">{money(cashTotal)}</div>
        </div>
        <div className="rounded-lg border border-line bg-white p-3">
          <div className="text-xs text-muted">الضريبة المستحقة (2103)</div>
          <div className="num mt-1 text-base font-extrabold text-blue-mid">{money(vat.closingVatBalance)}</div>
        </div>
      </div>

      <Panel bodyClass="flex h-[58dvh] flex-col p-0">
        <div className="flex items-start gap-2 border-b border-line bg-blue-soft px-4 py-2.5 text-xs text-navy-900">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-blue-mid" />
          كل إجابة محسوبة برمجياً ومباشرة من قيود الأستاذ المرحّلة ومرفقة بمصدرها. لا يتطلب المساعد اتصالاً بالإنترنت أو أي مفتاح API.
        </div>

        <div className="scroll-thin flex-1 space-y-4 overflow-y-auto bg-paper p-4">
          {!msgs.length && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-navy-900">
                <Bot size={18} className="text-blue-mid" /> اختر سؤالاً سريعاً أو اكتب سؤالك بالأسفل:
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[...ASSISTANT_QUESTIONS, "كم ضريبة القيمة المضافة المستحقة؟"].map((q) => (
                  <button key={q} onClick={() => ask(q)}
                    className="rounded-lg border border-line bg-white px-3.5 py-2.5 text-start text-sm font-semibold text-navy-800 hover:border-blue-mid hover:bg-blue-soft">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {msgs.map((m, i) => (
            <div key={i} className="space-y-2">
              <div className="ms-auto w-fit max-w-[85%] rounded-xl bg-accent px-3.5 py-2 text-sm text-accent-ink">{m.q}</div>
              <div className="max-w-[95%] rounded-xl border border-line bg-white p-4 shadow-sm">
                <div className="mb-1.5 flex items-center gap-2">
                  <h3 className="text-sm font-extrabold text-navy-900">{m.a.title}</h3>
                  <Badge tone="blue">محلي موثق</Badge>
                </div>
                {m.a.lines.map((l, j) => <p key={j} className="mb-1 text-[13px] leading-relaxed text-ink">{l}</p>)}
                {m.a.table && (
                  <div className="scroll-thin mt-2 overflow-x-auto rounded-md border border-line">
                    <table className="w-full text-xs">
                      <thead><tr className="bg-navy-50">{m.a.table.head.map((h) => <th key={h} className="px-2.5 py-1.5 text-start font-bold">{h}</th>)}</tr></thead>
                      <tbody>{m.a.table.rows.map((r, k) => (
                        <tr key={k} className="border-t border-line">{r.map((c, n) => <td key={n} className="px-2.5 py-1.5">{c}</td>)}</tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
                <p className="mt-2 border-t border-line pt-1.5 text-[11px] text-muted">المصدر: {m.a.source}</p>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex gap-2 border-t border-line bg-white p-3">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اسأل عن المبيعات، الأرباح، النقدية، الذمم، أو الضريبة…"
            className="h-10 flex-1 rounded-md border border-line px-3 text-sm" />
          <Btn type="submit" variant="primary"><Send size={16} className="-scale-x-100" /> إرسال</Btn>
        </form>
      </Panel>
    </div>
  );
}
