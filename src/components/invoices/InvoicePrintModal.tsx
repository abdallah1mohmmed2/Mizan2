"use client";

import { MessageCircle, Printer, ReceiptText } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { QrCodeImg } from "@/components/inventory/BarcodeTools";
import { Badge, Btn, Modal, printModal } from "@/components/ui/ui";
import {
  buildWhatsAppUrl,
  loadMessageTemplates,
  renderMessageTemplate,
} from "@/lib/app-prefs";
import { CURRENCIES, fmtDate, fmtMoney } from "@/lib/format";
import { getInvoiceDocTotal } from "@/lib/invoice-utils";
import { tafqeet } from "@/lib/tafqeet";
import type { JEntry } from "@/lib/demo-data";

export function InvoicePrintModal({
  entry,
  onClose,
}: {
  entry: JEntry;
  onClose: () => void;
}) {
  const { company, parties } = useApp();
  const doc = entry.document;
  if (!doc) return null;

  const isSale = doc.kind === "sale";
  const party = parties.find((p) => p.id === doc.partyId);
  const total = getInvoiceDocTotal(entry);
  const qrValue = `MIZAN-INV|CO:${company.name}|NO:${entry.no}|DT:${entry.date}|TY:${doc.kind}|CUR:${entry.cur}|TOT:${total.toFixed(2)}|DUE:${doc.dueAmount.toFixed(2)}`;

  const templates = loadMessageTemplates();
  const tpl = templates.find((t) => t.docType === (isSale ? "sale" : "purchase"));
  const waText = tpl
    ? renderMessageTemplate(tpl.whatsapp, {
        name: doc.partyName,
        no: entry.no,
        date: fmtDate(entry.date),
        amount: fmtMoney(total, entry.cur),
        balance: fmtMoney(doc.dueAmount, entry.cur),
        company: company.name,
      })
    : `${company.name}\n${isSale ? "فاتورة بيع" : "فاتورة شراء"} رقم ${entry.no}\nالإجمالي: ${fmtMoney(total, entry.cur)}\nالمتبقي: ${fmtMoney(doc.dueAmount, entry.cur)}`;

  const waUrl = party?.phone
    ? buildWhatsAppUrl(party.phone, waText)
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  const linesSubtotal = doc.subtotal ?? doc.lines.reduce((s, l) => s + l.lineTotal, 0);

  return (
    <Modal
      size="lg"
      onClose={onClose}
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span>
            {isSale ? "فاتورة بيع" : "فاتورة شراء"} ·{" "}
            <span className="num" dir="ltr">
              {entry.no}
            </span>
          </span>
          {entry.status === "draft" && <Badge tone="amber">مسودة</Badge>}
          {entry.reversedBy && <Badge tone="red">معكوسة</Badge>}
          {doc.invoiceMode === "free" && <Badge tone="blue">حرة / خدمات</Badge>}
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
      <div className="print-sheet space-y-4 rounded-lg p-4">
        {/* Invoice Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0f2f66] pb-3">
          <div>
            <div className="text-lg font-extrabold text-navy-900">
              {company.name}
            </div>
            <div className="text-xs text-muted">{company.branch}</div>
            <div className="mt-2 text-sm font-bold text-ink">
              {isSale ? "العميل: " : "المورد: "}
              {doc.partyName}
            </div>
            {party?.phone && (
              <div className="text-xs text-muted" dir="ltr">
                {party.phone}
              </div>
            )}
            <div className="mt-1 text-xs text-muted">
              التاريخ: {fmtDate(entry.date)}
              {doc.dueDate ? ` · الاستحقاق: ${fmtDate(doc.dueDate)}` : ""}
              {` · العملة: ${CURRENCIES[entry.cur].name}`}
            </div>
          </div>
          <div className="text-center">
            <QrCodeImg value={qrValue} size={86} alt="QR تحقق من الفاتورة" />
            <div className="mt-0.5 text-[10px] text-muted">تحقق رقمي</div>
          </div>
        </div>

        {/* Lines Table */}
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-right text-xs">
            <thead className="bg-navy-50 font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">الصنف / البيان</th>
                <th className="th-hide px-3 py-2">الوحدة</th>
                <th className="px-3 py-2">الكمية</th>
                <th className="px-3 py-2">السعر</th>
                {doc.lines.some((l) => (l.discount ?? 0) > 0) && (
                  <th className="th-hide px-3 py-2">الخصم</th>
                )}
                <th className="px-3 py-2 text-end">الصافي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doc.lines.map((l, i) => {
                const qty = l.displayQty ?? l.quantity;
                const unit = l.displayUnit ?? l.unit;
                const unitPrice =
                  l.unitFactor && l.unitFactor > 1
                    ? l.unitPrice * l.unitFactor
                    : l.unitPrice;
                return (
                  <tr key={i}>
                    <td className="px-3 py-2 text-muted">{i + 1}</td>
                    <td className="px-3 py-2 font-semibold text-ink">
                      {l.itemName}
                    </td>
                    <td className="th-hide px-3 py-2 text-muted">{unit}</td>
                    <td className="num px-3 py-2">{qty}</td>
                    <td className="num px-3 py-2">
                      {fmtMoney(unitPrice, entry.cur)}
                    </td>
                    {doc.lines.some((x) => (x.discount ?? 0) > 0) && (
                      <td className="th-hide num px-3 py-2 text-bad">
                        {l.discount ? fmtMoney(l.discount, entry.cur) : "—"}
                      </td>
                    )}
                    <td className="num px-3 py-2 text-end font-bold text-navy-900">
                      {fmtMoney(l.lineTotal, entry.cur)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Totals & Tafqeet */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-line bg-paper/60 p-3 text-xs">
            <div className="text-[11px] font-bold text-muted">الإجمالي كتابةً</div>
            <div className="mt-1 font-bold text-navy-900">
              {tafqeet(total, entry.cur)}
            </div>
            {doc.note && (
              <div className="mt-2 border-t border-line pt-2 text-muted">
                ملاحظات: <span className="text-ink">{doc.note}</span>
              </div>
            )}
          </div>
          <div className="space-y-1.5 rounded-lg border border-line bg-slate-50 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">المجموع قبل الخصم</span>
              <span className="num font-semibold">
                {fmtMoney(linesSubtotal, entry.cur)}
              </span>
            </div>
            {(doc.discountTotal ?? 0) > 0 && (
              <div className="flex justify-between text-bad">
                <span>إجمالي الخصم</span>
                <span className="num font-semibold">
                  − {fmtMoney(doc.discountTotal ?? 0, entry.cur)}
                </span>
              </div>
            )}
            {(doc.taxAmount ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-muted">
                  الضريبة ({doc.taxRate ?? 0}%)
                </span>
                <span className="num font-semibold">
                  {fmtMoney(doc.taxAmount ?? 0, entry.cur)}
                </span>
              </div>
            )}
            {(doc.extraCharges ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-muted">مصاريف إضافية / شحن</span>
                <span className="num font-semibold">
                  {fmtMoney(doc.extraCharges ?? 0, entry.cur)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-line pt-1.5 text-sm font-extrabold text-navy-900">
              <span>الإجمالي النهائي</span>
              <span className="num">{fmtMoney(total, entry.cur)}</span>
            </div>
            <div className="flex justify-between text-ok">
              <span>المدفوع</span>
              <span className="num font-bold">
                {fmtMoney(doc.paidAmount, entry.cur)}
              </span>
            </div>
            <div className="flex justify-between text-bad">
              <span>المتبقي</span>
              <span className="num font-bold">
                {fmtMoney(doc.dueAmount, entry.cur)}
              </span>
            </div>
          </div>
        </div>

        <div className="print-only mt-8 grid grid-cols-2 gap-8 text-center text-xs">
          <div className="border-t border-slate-400 pt-2">توقيع المستلم</div>
          <div className="border-t border-slate-400 pt-2">المحاسب / الإدارة</div>
        </div>
      </div>
    </Modal>
  );
}
