"use client";

import { useState } from "react";
import { CheckCircle2, Lock, Printer, ReceiptText, Undo2 } from "lucide-react";
import { useApp } from "../AppProvider";
import { Badge, Btn, Modal, inputCls, printModal } from "../ui/ui";
import { accName, entryTotals, lineBase, partyName, TYPE_LABEL } from "@/lib/accounting";
import { CURRENCIES, fmtDate, fmtNum } from "@/lib/format";

export function EntryDetailModal({ id }: { id: string }) {
  const { entries, closeModal, openModal, reverseEntry, postDraft, company } = useApp();
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const e = entries.find((x) => x.id === id);
  if (!e) return <Modal title="القيد غير موجود" onClose={closeModal}>تعذّر العثور على القيد.</Modal>;

  const t = entryTotals(e.lines);
  const foreign = e.cur !== company.baseCurrency;
  const rev = e.reversedBy ? entries.find((x) => x.id === e.reversedBy) : undefined;
  const orig = e.reverses ? entries.find((x) => x.id === e.reverses) : undefined;
  const canReverse = e.status === "posted" && !e.reversedBy && e.type !== "reversal" && e.type !== "opening";

  const doReverse = () => {
    if (reason.trim().length < 5) { setErr("اكتب سبب العكس (5 أحرف على الأقل) ليُوثَّق في سجل التدقيق."); return; }
    if (reverseEntry(e.id, reason.trim())) { setReasonOpen(false); }
  };

  return (
    <Modal size="lg" onClose={closeModal}
      title={<span className="flex flex-wrap items-center gap-2">قيد رقم <span className="num" dir="ltr">{e.no}</span>
        {e.status === "posted" ? <Badge tone="green">مرحّل</Badge> : <Badge tone="amber">مسودة</Badge>}
        {e.reversedBy && <Badge tone="red">معكوس</Badge>}
        {e.auto && <Badge tone="blue">آلي</Badge>}</span>}
      subtitle={`${TYPE_LABEL[e.type]} • ${company.name}`}
      headerExtra={<>
        <Btn size="sm" onClick={() => printModal(false)}><Printer size={14} /> طباعة A4</Btn>
        <Btn size="sm" className="hidden sm:inline-flex" onClick={() => printModal(true)}><ReceiptText size={14} /> حرارية</Btn>
      </>}
      footer={<>
        <div className="flex items-center gap-1.5 text-xs text-muted">
          {e.status === "posted" ? <><Lock size={13} /> قيد مرحّل: لا يمكن تعديله. التصحيح يتم بقيد عكسي موثّق.</> : "المسودة لا تؤثر على الأرصدة حتى ترحيلها."}
        </div>
        <div className="flex gap-2">
          {e.status === "draft" && <Btn variant="success" onClick={() => postDraft(e.id)}><CheckCircle2 size={15} /> ترحيل المسودة</Btn>}
          {canReverse && !reasonOpen && <Btn variant="outline" onClick={() => setReasonOpen(true)}><Undo2 size={15} /> إنشاء قيد عكسي</Btn>}
          <Btn onClick={closeModal}>إغلاق</Btn>
        </div>
      </>}>
      <div className="print-only mb-3 border-b-2 border-navy-900 pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name}</div>
        <div className="text-xs">سند قيد يومية – ميزان الذكي</div>
      </div>

      <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-4">
        <div><dt className="text-xs text-muted">التاريخ</dt><dd className="font-bold">{fmtDate(e.date)}</dd></div>
        <div><dt className="text-xs text-muted">العملة</dt><dd className="font-bold">{CURRENCIES[e.cur].name}</dd></div>
        <div><dt className="text-xs text-muted">سعر الصرف المحفوظ</dt><dd className="num font-bold">{foreign ? fmtNum(e.rate, 2) : "—"}</dd></div>
        <div><dt className="text-xs text-muted">المستخدم</dt><dd className="font-bold">{e.user}</dd></div>
        <div className="col-span-2 md:col-span-4"><dt className="text-xs text-muted">البيان</dt><dd className="font-bold">{e.desc}</dd></div>
      </dl>

      {(rev || orig) && (
        <div className="no-print mb-4 rounded-md border border-amber-300 bg-warn-soft px-3 py-2 text-xs font-semibold text-warn">
          {rev && <>هذا القيد تم عكسه بالقيد <button className="font-extrabold underline" onClick={() => openModal({ kind: "entry", id: rev.id })}>{rev.no}</button>.</>}
          {orig && <>هذا قيد عكسي للقيد <button className="font-extrabold underline" onClick={() => openModal({ kind: "entry", id: orig.id })}>{orig.no}</button>.</>}
        </div>
      )}

      <div className="scroll-thin overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="bg-navy-50 text-xs font-bold text-navy-900">
              <th className="px-3 py-2 text-start">الحساب</th>
              <th className="px-3 py-2 text-start">الطرف</th>
              <th className="px-3 py-2 text-end">مدين</th>
              <th className="px-3 py-2 text-end">دائن</th>
              {foreign && <th className="px-3 py-2 text-end">مدين ({CURRENCIES[company.baseCurrency].symbol})</th>}
              {foreign && <th className="px-3 py-2 text-end">دائن ({CURRENCIES[company.baseCurrency].symbol})</th>}
            </tr>
          </thead>
          <tbody>
            {e.lines.map((l, i) => {
              const b = lineBase(e, l);
              return (
                <tr key={i} className="border-t border-line">
                  <td className="px-3 py-2"><span className="num text-xs text-muted">{l.acc}</span> <b>{accName(l.acc)}</b></td>
                  <td className="px-3 py-2 text-xs">{partyName(l.party) || "—"}</td>
                  <td className="num px-3 py-2 text-end">{l.dr ? fmtNum(l.dr, foreign ? 2 : 0) : ""}</td>
                  <td className="num px-3 py-2 text-end">{l.cr ? fmtNum(l.cr, foreign ? 2 : 0) : ""}</td>
                  {foreign && <td className="num px-3 py-2 text-end">{b.dr ? fmtNum(b.dr) : ""}</td>}
                  {foreign && <td className="num px-3 py-2 text-end">{b.cr ? fmtNum(b.cr) : ""}</td>}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-navy-200 bg-navy-50 font-extrabold">
              <td className="px-3 py-2" colSpan={2}>الإجمالي</td>
              <td className="num px-3 py-2 text-end">{fmtNum(t.dr, foreign ? 2 : 0)}</td>
              <td className="num px-3 py-2 text-end">{fmtNum(t.cr, foreign ? 2 : 0)}</td>
              {foreign && <td className="num px-3 py-2 text-end">{fmtNum(t.dr * e.rate)}</td>}
              {foreign && <td className="num px-3 py-2 text-end">{fmtNum(t.cr * e.rate)}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={`mt-2 text-xs font-bold ${Math.abs(t.diff) < 0.005 ? "text-ok" : "text-bad"}`}>
        {Math.abs(t.diff) < 0.005 ? "✓ القيد متوازن: مجموع المدين = مجموع الدائن" : `✗ القيد غير متوازن – الفرق ${fmtNum(Math.abs(t.diff), 2)}`}
      </p>

      <div className="print-only mt-10 grid grid-cols-3 gap-6 text-center text-xs">
        <div className="border-t border-black pt-1">المحاسب</div><div className="border-t border-black pt-1">المراجع</div><div className="border-t border-black pt-1">المدير المالي</div>
      </div>

      {reasonOpen && (
        <div className="no-print mt-4 rounded-lg border border-amber-300 bg-warn-soft p-3">
          <div className="mb-2 text-sm font-bold text-warn">إجراء تصحيح محاسبي موثّق</div>
          <p className="mb-2 text-xs text-ink/80">سيُنشأ قيد عكسي بتاريخ اليوم يعكس هذا القيد، ويبقى القيد الأصلي كما هو دون تعديل. يُسجَّل السبب والمستخدم والوقت.</p>
          <input value={reason} onChange={(x) => { setReason(x.target.value); setErr(""); }} placeholder="سبب العكس (مطلوب)" aria-label="سبب العكس" className={inputCls} />
          {err && <p className="mt-1 text-xs font-semibold text-bad">{err}</p>}
          <div className="mt-2 flex gap-2"><Btn variant="danger" size="sm" onClick={doReverse}>تأكيد إنشاء القيد العكسي</Btn><Btn size="sm" onClick={() => setReasonOpen(false)}>تراجع</Btn></div>
        </div>
      )}
    </Modal>
  );
}
