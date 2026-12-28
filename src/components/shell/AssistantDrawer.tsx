"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bot, Send, ShieldCheck, Sparkles, X } from "lucide-react";
import { useApp } from "../AppProvider";
import { answerQuestion, ASSISTANT_QUESTIONS, type AssistantAnswer } from "@/lib/accounting";
import { Badge } from "../ui/ui";
import { VoiceInputButton } from "../modals/quick/QuickWidgets";

interface Msg { q: string; a: AssistantAnswer }

export function AssistantDrawer() {
  const { assistant, setAssistant, entries, money } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  if (!assistant) return null;
  const ask = (q: string) => {
    if (!q.trim()) return;
    setMsgs((m) => [...m, { q, a: answerQuestion(q, entries, money) }]);
    setText("");
  };

  return (
    <div className="no-print fixed inset-0 z-[62]">
      <div className="anim-fade absolute inset-0 bg-navy-950/40" onClick={() => setAssistant(false)} />
      <aside role="dialog" aria-label="المساعد المحاسبي" className="anim-drawer-end absolute inset-y-0 end-0 flex w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-navy-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-blue-mid"><Bot size={20} /></span>
            <div className="leading-tight">
              <div className="text-sm font-extrabold">المساعد المحاسبي الذكي</div>
              <div className="text-[11px] text-navy-200">يجيب من دفتر الأستاذ الفعلي فقط</div>
            </div>
          </div>
          <button onClick={() => setAssistant(false)} aria-label="إغلاق" className="rounded p-1.5 hover:bg-white/10"><X size={19} /></button>
        </header>

        <div className="flex items-center justify-between gap-2 border-b border-line bg-blue-soft px-4 py-2 text-xs leading-relaxed text-navy-800">
          <div className="flex items-start gap-1.5">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-blue-mid" />
            <span>استعلامات محلية موثقة من القيود المرحّلة.</span>
          </div>
          <Link
            href="/assistant"
            onClick={() => setAssistant(false)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-navy-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-navy-700"
          >
            <Sparkles size={12} /> وكيل المبيعات
          </Link>
        </div>

        <div className="scroll-thin flex-1 space-y-4 overflow-y-auto bg-paper p-4">
          {!msgs.length && (
            <div>
              <p className="mb-2 text-sm font-bold text-navy-900">اسألني عن حساباتك:</p>
              <div className="flex flex-col gap-2">
                {ASSISTANT_QUESTIONS.map((q) => (
                  <button key={q} onClick={() => ask(q)} className="rounded-lg border border-line bg-white px-3 py-2.5 text-start text-sm font-semibold text-navy-800 hover:border-blue-mid hover:bg-blue-soft">{q}</button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className="space-y-2">
              <div className="ms-auto w-fit max-w-[85%] rounded-xl bg-navy-800 px-3.5 py-2 text-sm text-white">{m.q}</div>
              <div className="max-w-[95%] rounded-xl border border-line bg-white p-3.5 shadow-sm">
                <div className="mb-1.5 flex items-center gap-2"><h3 className="text-sm font-extrabold text-navy-900">{m.a.title}</h3><Badge tone="amber">بيانات عرض</Badge></div>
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
          <div ref={end} />
        </div>

        {!!msgs.length && (
          <div className="scroll-thin flex gap-1.5 overflow-x-auto border-t border-line bg-white px-3 py-2">
            {ASSISTANT_QUESTIONS.map((q) => (
              <button key={q} onClick={() => ask(q)} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-semibold text-navy-800 hover:bg-blue-soft">{q}</button>
            ))}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex items-center gap-2 border-t border-line bg-white p-3">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب سؤالك المحاسبي…" aria-label="سؤال للمساعد"
            className="h-10 flex-1 rounded-md border border-line px-3 text-sm" />
          <VoiceInputButton
            mode="append"
            title="اسأل المساعد بالصوت"
            onText={(t) => setText((v) => (v.trim() ? `${v.trim()} ${t}` : t))}
          />
          <button type="submit" aria-label="إرسال" className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-navy-800 text-white hover:bg-navy-700"><Send size={17} className="-scale-x-100" /></button>
        </form>
      </aside>
    </div>
  );
}
