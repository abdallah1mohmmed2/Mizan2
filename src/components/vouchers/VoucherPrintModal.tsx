"use client";

import { MessageCircle, Paperclip, Printer, ReceiptText } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { QrCodeImg } from "@/components/inventory/BarcodeTools";
import { Badge, Btn, Modal, printModal } from "@/components/ui/ui";
import {
  buildWhatsAppUrl,
  loadMessageTemplates,
  renderMessageTemplate,
} from "@/lib/app-prefs";
import { CURRENCIES, fmtDate, fmtMoney } from "@/lib/format";
import { tafqeet } from "@/lib/tafqeet";
import { getVoucherAmount, PAYMENT_METHOD_LABELS } from "@/lib/voucher-utils";
import type { JEntry } from "@/lib/demo-data";

export function VoucherPrintModal({
  entry,
  onClose,
}: {
  entry: JEntry;
  onClose: () => void;
}) {
  const { company, parties, accounts } = useApp();
  const isReceipt = entry.type === "receipt";
  const doc = entry.document;
  const amount = getVoucherAmount(entry);
  const party = doc?.partyId ? parties.find((p) => p.id === doc.partyId) : undefined;
  const targetName =
    doc?.partyName ||
    doc?.targetAccountName ||
    (doc?.targetAccountCode
      ? accounts.find((a) => a.code === doc.targetAccountCode)?.name
      : undefined) ||
    "—";
  const settlementCode =
    doc?.settlementAccount ??
    entry.lines.find((l) => {
      const a = accounts.find((x) => x.code === l.acc);
      return a?.role === "cash" || a?.role === "bank";
    })?.acc;
  const settlementName = settlementCode
    ? accounts.find((a) => a.code === settlementCode)?.name ?? settlementCode
    : "—";
  const methodLabel = PAYMENT_METHOD_LABELS[doc?.paymentMethod ?? "cash"];
  const allocations = doc?.allocations ?? [];

  const qrValue = `MIZAN-VCH|CO:${company.name}|NO:${entry.no}|DT:${entry.date}|TY:${entry.type}|CUR:${entry.cur}|AMT:${amount.toFixed(2)}|PM:${doc?.paymentMethod ?? "cash"}`;

  const templates = loadMessageTemplates();
  const tpl = templates.find((t) => t.docType === (isReceipt ? "receipt" : "payment"));
  const waText = tpl
    ? renderMessageTemplate(tpl.whatsapp, {
        name: targetName,
        no: entry.no,
        date: fmtDate(entry.date),
        amount: fmtMoney(amount, entry.cur),
        balance: fmtMoney(doc?.dueAmount ?? 0, entry.cur),
        company: company.name,
      })
    : `${company.name}\n${isReceipt ? "سند قبض" : "سند صرف"} رقم ${entry.no}\nالتاريخ: ${fmtDate(entry.date)}\nالطرف: ${targetName}\nالمبلغ: ${fmtMoney(amount, entry.cur)}\nالبيان: ${entry.desc}`;

  const waUrl = party?.phone
    ? buildWhatsAppUrl(party.phone, waText)
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  return (
    <Modal
      size="md"
      onClose={onClose}
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span>
            {isReceipt ? "سند قبض" : "سند صرف"} ·{" "}
            <span className="num" dir="ltr">
              {entry.no}
            </span>
          </span>
          {entry.status === "draft" && <Badge tone="amber">مسودة</Badge>}
          {entry.reversedBy && <Badge tone="red">معكوس</Badge>}
        </span>
      }
      subtitle={`${company.name} · ${fmtDate(entry.date)}`}
      headerExtra={
        <>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-md bg-ok-soft px-2.5 text-xs font-bold text-ok hover:opacity-90"
          >
            <MessageCircle size={14} /> واتساب
          </a>
          <Btn size="sm" onClick={() => printModal(false)}>
            <Printer size={14} /> A4
          </Btn>
          <Btn size="sm" onClick={() => printModal(true)}>
            <ReceiptText size={14} /> 80mm
          </Btn>
        </>
      }
      footer={<Btn onClick={onClose}>إغلاق</Btn>}
    >
      <div className="print-sheet space-y-4 rounded-lg p-4 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0f2f66] pb-3">
          <div>
            <div className="text-base font-extrabold text-navy-900">{company.name}</div>
            <div className="text-muted">{company.branch}</div>
            <div className="mt-2 inline-flex items-center gap-2">
              <Badge tone={isReceipt ? "green" : "red"}>
                {isReceipt ? "قبض نقدي / مالي" : "صرف نقدي / مالي"}
              </Badge>
              <Badge tone="navy">{methodLabel}</Badge>
            </div>
          </div>
          <div className="text-center">
            <QrCodeImg value={qrValue} size={78} alt="QR تحقق من السند" />
            <div className="mt-0.5 text-[10px] text-muted">تحقق رقمي</div>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-navy-50/70 p-3 text-center">
          <div className="text-[11px] font-bold text-muted">المبلغ</div>
          <div className={`num mt-0.5 text-2xl font-extrabold ${isReceipt ? "text-ok" : "text-bad"}`}>
            {fmtMoney(amount, entry.cur)}
          </div>
          <div className="mt-1 font-bold text-navy-900">{tafqeet(amount, entry.cur)}</div>
        </div>

        <div className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-white p-3 sm:grid-cols-2">
          <div>
            <span className="text-muted">{isReceipt ? "استلمنا من:" : "صرفنا إلى:"} </span>
            <b className="text-ink">{targetName}</b>
          </div>
          <div>
            <span className="text-muted">{isReceipt ? "إيداع في:" : "صرف من:"} </span>
            <b className="text-ink">{settlementName}</b>
          </div>
          <div>
            <span className="text-muted">العملة: </span>
            <b className="text-ink">{CURRENCIES[entry.cur].name}</b>
            {entry.cur !== company.baseCurrency && (
              <span className="num ms-1 text-muted">(سعر الصرف: {entry.rate})</span>
            )}
          </div>
          <div>
            <span className="text-muted">التاريخ: </span>
            <b className="text-ink">{fmtDate(entry.date)}</b>
          </div>
          {entry.refNo && (
            <div>
              <span className="text-muted">رقم المرجع / الشيك: </span>
              <b className="num font-mono text-ink" dir="ltr">
                {entry.refNo}
              </b>
            </div>
          )}
          {entry.attachment && (
            <div className="flex items-center gap-1 text-ok">
              <Paperclip size={13} />
              <span className="truncate font-semibold">{entry.attachment}</span>
            </div>
          )}
          <div className="sm:col-span-2">
            <span className="text-muted">البيان: </span>
            <b className="text-ink">{entry.desc}</b>
          </div>
        </div>

        {allocations.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-line">
            <div className="bg-navy-50 px-3 py-1.5 font-bold text-navy-900">
              الفواتير المسوّاة بهذا السند
            </div>
            <table className="w-full text-right text-xs">
              <tbody className="divide-y divide-line">
                {allocations.map((a) => (
                  <tr key={a.entryId}>
                    <td className="px-3 py-2 font-mono font-bold text-blue-mid" dir="ltr">
                      {a.entryNo}
                    </td>
                    <td className="num px-3 py-2 text-end font-bold text-navy-900">
                      {fmtMoney(a.amount, entry.cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="print-only mt-8 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="border-t border-slate-400 pt-2">
            {isReceipt ? "توقيع المسلّم" : "توقيع المستلم"}
          </div>
          <div className="border-t border-slate-400 pt-2">أمين الصندوق</div>
          <div className="border-t border-slate-400 pt-2">المحاسب / المدير</div>
        </div>
      </div>
    </Modal>
  );
}
