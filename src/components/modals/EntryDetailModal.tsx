"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Edit3,
  Lock,
  MessageCircle,
  Paperclip,
  Printer,
  ReceiptText,
  Trash2,
  Undo2,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { Badge, Btn, Modal, inputCls, printModal } from "../ui/ui";
import { QrCodeImg } from "../inventory/BarcodeTools";
import {
  accName,
  entryTotals,
  lineBase,
  partyName,
  TYPE_LABEL,
} from "@/lib/accounting";
import { CURRENCIES, fmtDate, fmtNum } from "@/lib/format";

export function EntryDetailModal({ id }: { id: string }) {
  const {
    entries,
    costCenters,
    closeModal,
    openModal,
    reverseEntry,
    postDraft,
    deleteDraft,
    company,
    toast,
  } = useApp();
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const e = entries.find((x) => x.id === id);

  const ccMap = useMemo(
    () => new Map(costCenters.map((c) => [c.id, `${c.code} – ${c.name}`])),
    [costCenters],
  );

  if (!e) {
    return (
      <Modal title="القيد غير موجود" onClose={closeModal}>
        تعذّر العثور على القيد.
      </Modal>
    );
  }

  const t = entryTotals(e.lines);
  const effRate = e.baseRate ?? e.rate;
  const foreign = e.cur !== company.baseCurrency;
  const origDec = CURRENCIES[e.cur].dec;
  const baseDec = CURRENCIES[company.baseCurrency].dec;
  const rev = e.reversedBy ? entries.find((x) => x.id === e.reversedBy) : undefined;
  const orig = e.reverses ? entries.find((x) => x.id === e.reverses) : undefined;
  const canReverse =
    e.status === "posted" && !e.reversedBy && e.type !== "reversal" && e.type !== "opening";
  const isViewer = company.role === "مراقب";

  const qrValue = `MIZAN-JV|CO:${company.name}|NO:${e.no}|DT:${e.date}|CUR:${e.cur}|TOT:${t.dr.toFixed(2)}|ST:${e.status}`;

  const waShareUrl = `https://wa.me/?text=${encodeURIComponent(
    [
      `${company.name}`,
      `سند قيد يومية رقم: ${e.no}`,
      `التاريخ: ${fmtDate(e.date)}`,
      `النوع: ${TYPE_LABEL[e.type]}`,
      `الإجمالي: ${fmtNum(t.dr, origDec)} ${CURRENCIES[e.cur].symbol}`,
      `البيان: ${e.desc}`,
    ].join("\n"),
  )}`;

  const doReverse = () => {
    if (reason.trim().length < 5) {
      setErr("اكتب سبب العكس (5 أحرف على الأقل) ليُوثَّق في سجل التدقيق.");
      return;
    }
    if (reverseEntry(e.id, reason.trim())) {
      setReasonOpen(false);
      setReason("");
    }
  };

  const doDeleteDraft = () => {
    const res = deleteDraft(e.id);
    if (res.ok) {
      toast("success", "تم حذف المسودة", `تم حذف المسودة ${e.no}.`);
      closeModal();
    } else {
      toast("error", "تعذر حذف المسودة", res.error);
    }
  };

  const hasMemosOrCC = e.lines.some((l) => Boolean(l.memo || l.costCenter));

  return (
    <Modal
      size="lg"
      onClose={closeModal}
      title={
        <span className="flex flex-wrap items-center gap-2">
          قيد رقم{" "}
          <span className="num" dir="ltr">
            {e.no}
          </span>
          {e.status === "posted" ? (
            <Badge tone="green">مرحّل</Badge>
          ) : (
            <Badge tone="amber">مسودة</Badge>
          )}
          {e.reversedBy && <Badge tone="red">معكوس</Badge>}
          {e.auto && <Badge tone="blue">آلي</Badge>}
        </span>
      }
      subtitle={`${TYPE_LABEL[e.type]} • ${company.name}`}
      headerExtra={
        <>
          <a
            href={waShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden h-8 items-center gap-1 rounded-md bg-ok-soft px-2.5 text-xs font-bold text-ok hover:opacity-90 sm:inline-flex"
            title="مشاركة واتساب"
          >
            <MessageCircle size={14} /> واتساب
          </a>
          <Btn
            size="sm"
            onClick={() => {
              closeModal();
              openModal({ kind: "journal", duplicateFromId: e.id });
            }}
            title="تكرار القيد لإنشاء قيد مشابه"
          >
            <Copy size={14} /> تكرار
          </Btn>
          <Btn size="sm" onClick={() => printModal(false)}>
            <Printer size={14} /> A4
          </Btn>
          <Btn
            size="sm"
            className="hidden sm:inline-flex"
            onClick={() => printModal(true)}
          >
            <ReceiptText size={14} /> 80mm
          </Btn>
        </>
      }
      footer={
        <>
          <div className="flex items-center gap-1.5 text-xs text-muted">
            {e.status === "posted" ? (
              <>
                <Lock size={13} /> قيد مرحّل: التصحيح يتم بقيد عكسي موثّق فقط.
              </>
            ) : (
              "المسودة لا تؤثر على الأرصدة حتى ترحيلها."
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {e.status === "draft" && (
              <>
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    closeModal();
                    openModal({ kind: "journal", editId: e.id });
                  }}
                >
                  <Edit3 size={14} /> تعديل المسودة
                </Btn>
                {!confirmDelete ? (
                  <Btn
                    variant="danger"
                    size="sm"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={14} /> حذف
                  </Btn>
                ) : (
                  <Btn variant="danger" size="sm" onClick={doDeleteDraft}>
                    تأكيد الحذف؟
                  </Btn>
                )}
                <Btn
                  variant="success"
                  disabled={isViewer}
                  onClick={() => postDraft(e.id)}
                >
                  <CheckCircle2 size={15} /> ترحيل المسودة
                </Btn>
              </>
            )}
            {canReverse && !reasonOpen && (
              <Btn variant="outline" onClick={() => setReasonOpen(true)}>
                <Undo2 size={15} /> إنشاء قيد عكسي
              </Btn>
            )}
            <Btn onClick={closeModal}>إغلاق</Btn>
          </div>
        </>
      }
    >
      {/* Print Header with QR */}
      <div className="print-only mb-3 flex items-center justify-between border-b-2 border-accent pb-2">
        <div>
          <div className="text-lg font-extrabold">{company.name}</div>
          <div className="text-xs">سند قيد يومية — {e.no}</div>
        </div>
        <QrCodeImg value={qrValue} size={74} alt="QR تحقق القيد" />
      </div>

      <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">التاريخ</dt>
          <dd className="font-bold">{fmtDate(e.date)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">العملة</dt>
          <dd className="font-bold">{CURRENCIES[e.cur].name}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">سعر الصرف المحفوظ</dt>
          <dd className="num font-bold">
            {foreign ? fmtNum(effRate, 4) : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">المستخدم</dt>
          <dd className="font-bold">{e.user}</dd>
        </div>
        {e.refNo && (
          <div className="col-span-2 md:col-span-4">
            <dt className="text-xs text-muted">الرقم المرجعي</dt>
            <dd className="font-mono text-xs font-bold text-navy-900">{e.refNo}</dd>
          </div>
        )}
        <div className="col-span-2 md:col-span-4">
          <dt className="text-xs text-muted">البيان</dt>
          <dd className="font-bold">{e.desc}</dd>
        </div>
      </dl>

      {/* Reversal Audit Info */}
      {(rev || orig) && (
        <div className="mb-4 space-y-1 rounded-md border border-warn-border bg-warn-soft px-3 py-2 text-xs font-semibold text-warn">
          {rev && (
            <div>
              هذا القيد تم عكسه بالقيد{" "}
              <button
                className="font-extrabold underline"
                onClick={() => openModal({ kind: "entry", id: rev.id })}
              >
                {rev.no}
              </button>
              {rev.reversalReason && <span> — السبب: {rev.reversalReason}</span>}
              {rev.reversedByUser && <span> · بواسطة: {rev.reversedByUser}</span>}
            </div>
          )}
          {orig && (
            <div>
              هذا قيد عكسي للقيد{" "}
              <button
                className="font-extrabold underline"
                onClick={() => openModal({ kind: "entry", id: orig.id })}
              >
                {orig.no}
              </button>
              {e.reversalReason && <span> — السبب: {e.reversalReason}</span>}
              {e.reversedAt && (
                <span> · {e.reversedAt.slice(0, 16).replace("T", " ")}</span>
              )}
            </div>
          )}
        </div>
      )}

      <div className="scroll-thin overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="bg-navy-50 text-xs font-bold text-navy-900">
              <th className="px-3 py-2 text-start">الحساب</th>
              <th className="px-3 py-2 text-start">الطرف</th>
              {hasMemosOrCC && (
                <th className="px-3 py-2 text-start">البيان / مركز التكلفة</th>
              )}
              <th className="px-3 py-2 text-end">مدين</th>
              <th className="px-3 py-2 text-end">دائن</th>
              {foreign && (
                <th className="px-3 py-2 text-end">
                  مدين ({CURRENCIES[company.baseCurrency].symbol})
                </th>
              )}
              {foreign && (
                <th className="px-3 py-2 text-end">
                  دائن ({CURRENCIES[company.baseCurrency].symbol})
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {e.lines.map((l, i) => {
              const b = lineBase(e, l);
              return (
                <tr key={i} className="border-t border-line">
                  <td className="px-3 py-2">
                    <span className="num text-xs text-muted">{l.acc}</span>{" "}
                    <b>{accName(l.acc)}</b>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {partyName(l.party) || "—"}
                  </td>
                  {hasMemosOrCC && (
                    <td className="px-3 py-2 text-xs text-muted">
                      {l.memo && <div className="text-ink">{l.memo}</div>}
                      {l.costCenter && (
                        <div className="text-[11px]">
                          مركز: {ccMap.get(l.costCenter) ?? l.costCenter}
                        </div>
                      )}
                      {!l.memo && !l.costCenter && "—"}
                    </td>
                  )}
                  <td className="num px-3 py-2 text-end">
                    {l.dr ? fmtNum(l.dr, origDec) : ""}
                  </td>
                  <td className="num px-3 py-2 text-end">
                    {l.cr ? fmtNum(l.cr, origDec) : ""}
                  </td>
                  {foreign && (
                    <td className="num px-3 py-2 text-end">
                      {b.dr ? fmtNum(b.dr, baseDec) : ""}
                    </td>
                  )}
                  {foreign && (
                    <td className="num px-3 py-2 text-end">
                      {b.cr ? fmtNum(b.cr, baseDec) : ""}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-navy-200 bg-navy-50 font-extrabold">
              <td className="px-3 py-2" colSpan={hasMemosOrCC ? 3 : 2}>
                الإجمالي
              </td>
              <td className="num px-3 py-2 text-end">{fmtNum(t.dr, origDec)}</td>
              <td className="num px-3 py-2 text-end">{fmtNum(t.cr, origDec)}</td>
              {foreign && (
                <td className="num px-3 py-2 text-end">
                  {fmtNum(t.dr * effRate, baseDec)}
                </td>
              )}
              {foreign && (
                <td className="num px-3 py-2 text-end">
                  {fmtNum(t.cr * effRate, baseDec)}
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Attachment preview if present */}
      {e.attachment && (
        <div className="mt-3 rounded-lg border border-line bg-paper p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-navy-900">
            <Paperclip size={13} className="text-blue-mid" /> المرفق المؤيد للقيد
          </div>
          {e.attachment.startsWith("data:image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={e.attachment}
              alt="مرفق القيد"
              className="max-h-60 rounded border border-line object-contain"
            />
          ) : (
            <a
              href={e.attachment}
              download={`attachment-${e.no}.pdf`}
              className="text-xs font-bold text-blue-mid underline"
            >
              تحميل المستند المرفق
            </a>
          )}
        </div>
      )}

      <p
        className={`mt-2 text-xs font-bold ${
          Math.abs(t.diff) < 0.005 ? "text-ok" : "text-bad"
        }`}
      >
        {Math.abs(t.diff) < 0.005
          ? "✓ القيد متوازن: مجموع المدين = مجموع الدائن"
          : `✗ القيد غير متوازن – الفرق ${fmtNum(Math.abs(t.diff), 2)}`}
      </p>

      <div className="print-only mt-10 grid grid-cols-3 gap-6 text-center text-xs">
        <div className="border-t border-black pt-1">المحاسب</div>
        <div className="border-t border-black pt-1">المراجع</div>
        <div className="border-t border-black pt-1">المدير المالي</div>
      </div>

      {reasonOpen && (
        <div className="no-print mt-4 rounded-lg border border-warn-border bg-warn-soft p-3">
          <div className="mb-2 text-sm font-bold text-warn">
            إجراء تصحيح محاسبي موثّق
          </div>
          <p className="mb-2 text-xs text-ink/80">
            سيُنشأ قيد عكسي بتاريخ اليوم يعكس هذا القيد، ويبقى القيد الأصلي كما هو دون تعديل. يُسجَّل السبب والمستخدم والوقت.
          </p>
          <input
            value={reason}
            onChange={(x) => {
              setReason(x.target.value);
              setErr("");
            }}
            placeholder="سبب العكس (مطلوب)"
            aria-label="سبب العكس"
            className={inputCls}
          />
          {err && <p className="mt-1 text-xs font-semibold text-bad">{err}</p>}
          <div className="mt-2 flex gap-2">
            <Btn variant="danger" size="sm" onClick={doReverse}>
              تأكيد إنشاء القيد العكسي
            </Btn>
            <Btn size="sm" onClick={() => setReasonOpen(false)}>
              تراجع
            </Btn>
          </div>
        </div>
      )}
    </Modal>
  );
}
