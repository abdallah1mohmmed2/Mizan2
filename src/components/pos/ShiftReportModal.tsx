"use client";

import { Printer, ReceiptText } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { QrCodeImg } from "@/components/inventory/BarcodeTools";
import { Badge, Btn, Modal, printModal } from "@/components/ui/ui";
import { fmtDate, round2 } from "@/lib/format";
import { buildShiftCloseSummary } from "@/lib/batch3-erp";
import type { PosShift } from "@/lib/demo-data";

export function ShiftReportModal({
  shift,
  onClose,
}: {
  shift: PosShift;
  onClose: () => void;
}) {
  const { company, entries, warehouses, accounts, money, openModal } = useApp();
  const isClosed = shift.status === "closed";
  const whName = warehouses.find((w) => w.id === shift.warehouseId)?.name ?? shift.warehouseId;
  const cashName = accounts.find((a) => a.code === shift.cashAccount)?.name ?? shift.cashAccount;
  const shiftEntries = shift.entryIds
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const summary = buildShiftCloseSummary(shift, shift.countedCash ?? 0);
  const expected = isClosed ? (shift.expectedCash ?? summary.expected) : summary.expected;
  const variance = shift.variance ?? 0;
  const totalSales = round2(shift.cashSales + (shift.bankSales ?? 0) + shift.creditSales);
  const movements = shift.movements ?? [];

  const qrValue = `MIZAN-SHIFT|ID:${shift.id}|BY:${shift.openedBy}|ST:${shift.status}|TOT:${totalSales.toFixed(2)}|EXP:${expected.toFixed(2)}|VAR:${variance.toFixed(2)}`;

  return (
    <Modal
      size="lg"
      onClose={onClose}
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span>
            {isClosed ? "تقرير إغلاق وردية (Z-Report)" : "تقرير وردية جاري (X-Report)"} ·{" "}
            <span className="num font-mono" dir="ltr">
              {shift.id}
            </span>
          </span>
          <Badge tone={isClosed ? "gray" : "green"}>{isClosed ? "مغلقة" : "مفتوحة"}</Badge>
        </span>
      }
      subtitle={`${company.name} · المسؤول: ${shift.openedBy}`}
      headerExtra={
        <>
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
          <div className="space-y-1">
            <div className="text-base font-extrabold text-navy-900">{company.name}</div>
            <div className="text-muted">المستودع: <b className="text-ink">{whName}</b> · الصندوق: <b className="text-ink">{cashName}</b></div>
            <div className="text-muted">
              الفتح: <b className="text-ink">{fmtDate(shift.openedAt.slice(0, 10))}</b>
              {shift.closedAt && <> · الإغلاق: <b className="text-ink">{fmtDate(shift.closedAt.slice(0, 10))}</b></>}
            </div>
            {shift.note && <div className="text-muted">ملاحظة الإغلاق: <b className="text-ink">{shift.note}</b></div>}
          </div>
          <div className="text-center">
            <QrCodeImg value={qrValue} size={78} alt="QR تقرير الوردية" />
            <div className="mt-0.5 text-[10px] text-muted">تحقق رقمي</div>
          </div>
        </div>

        {/* Totals Grid */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border border-line bg-slate-50 p-2.5">
            <div className="text-[11px] text-muted">إجمالي المبيعات</div>
            <div className="num mt-0.5 text-sm font-extrabold text-navy-900">{money(totalSales)}</div>
          </div>
          <div className="rounded-lg border border-line bg-ok-soft/40 p-2.5">
            <div className="text-[11px] text-muted">مبيعات نقدية</div>
            <div className="num mt-0.5 text-sm font-extrabold text-ok">{money(shift.cashSales)}</div>
          </div>
          <div className="rounded-lg border border-line bg-blue-soft/40 p-2.5">
            <div className="text-[11px] text-muted">بنك / شبكة</div>
            <div className="num mt-0.5 text-sm font-extrabold text-blue-mid">{money(shift.bankSales ?? 0)}</div>
          </div>
          <div className="rounded-lg border border-line bg-paper p-2.5">
            <div className="text-[11px] text-muted">مبيعات آجلة</div>
            <div className="num mt-0.5 text-sm font-extrabold text-navy-900">{money(shift.creditSales)}</div>
          </div>
        </div>

        {/* Cash Reconciliation */}
        <div className="space-y-1.5 rounded-lg border border-line bg-navy-50/50 p-3">
          <div className="font-bold text-navy-900">تسوية صندوق الوردية</div>
          <div className="flex justify-between"><span>عهدة بداية الوردية</span><b className="num">{money(shift.openingCash)}</b></div>
          <div className="flex justify-between"><span>+ مبيعات نقدية</span><b className="num text-ok">{money(shift.cashSales)}</b></div>
          {(shift.cashIns ?? 0) > 0 && <div className="flex justify-between"><span>+ تغذية نقدية</span><b className="num text-ok">{money(shift.cashIns ?? 0)}</b></div>}
          {(shift.cashOuts ?? 0) > 0 && <div className="flex justify-between"><span>− سحوبات نقدية</span><b className="num text-bad">{money(shift.cashOuts ?? 0)}</b></div>}
          {(shift.cashReturns ?? 0) > 0 && <div className="flex justify-between"><span>− مرتجعات نقدية</span><b className="num text-bad">{money(shift.cashReturns ?? 0)}</b></div>}
          {(shift.totalDiscount ?? 0) > 0 && <div className="flex justify-between text-muted"><span>إجمالي الخصومات الممنوحة</span><b className="num">{money(shift.totalDiscount ?? 0)}</b></div>}
          <div className="flex justify-between text-muted"><span>الضريبة المحصّلة</span><b className="num">{money(shift.taxCollected)}</b></div>
          <div className="flex justify-between border-t border-line pt-1.5 text-sm font-extrabold text-navy-900">
            <span>النقدية المتوقعة</span><span className="num">{money(expected)}</span>
          </div>
          {isClosed && (
            <>
              <div className="flex justify-between"><span>النقدية المعدودة فعلياً</span><b className="num">{money(shift.countedCash ?? 0)}</b></div>
              <div className={`flex justify-between font-extrabold ${Math.abs(variance) < 0.005 ? "text-ok" : variance > 0 ? "text-blue-mid" : "text-bad"}`}>
                <span>{Math.abs(variance) < 0.005 ? "الصندوق مطابق" : variance > 0 ? "زيادة نقدية" : "عجز نقدي"}</span>
                <span className="num">{money(variance)}</span>
              </div>
            </>
          )}
        </div>

        {/* Cash Movements */}
        {movements.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-line">
            <div className="bg-navy-50 px-3 py-1.5 font-bold text-navy-900">حركات التغذية والسحب النقدي ({movements.length})</div>
            <div className="divide-y divide-line">
              {movements.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <Badge tone={m.kind === "in" ? "green" : "red"}>{m.kind === "in" ? "تغذية" : "سحب"}</Badge>
                    <span className="ms-2 font-semibold text-ink">{m.reason}</span>
                    {m.entryNo && <span className="num ms-2 font-mono text-[10px] text-muted" dir="ltr">{m.entryNo}</span>}
                  </div>
                  <b className={`num ${m.kind === "in" ? "text-ok" : "text-bad"}`}>{money(m.amount)}</b>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Shift Invoices */}
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="bg-navy-50 px-3 py-1.5 font-bold text-navy-900">فواتير الوردية ({shiftEntries.length})</div>
          {shiftEntries.length === 0 ? (
            <div className="p-4 text-center text-muted">لا توجد فواتير مرتبطة بهذه الوردية.</div>
          ) : (
            <table className="w-full text-right text-xs">
              <tbody className="divide-y divide-line">
                {shiftEntries.map((e) => (
                  <tr key={e.id}>
                    <td className="px-3 py-2 font-mono font-bold text-blue-mid" dir="ltr">{e.no}</td>
                    <td className="px-3 py-2 font-semibold text-ink">{e.document?.partyName ?? e.desc}</td>
                    <td className="num px-3 py-2 font-bold">{money((e.document?.paidAmount ?? 0) + (e.document?.dueAmount ?? 0))}</td>
                    <td className="no-print px-3 py-2 text-end">
                      <button type="button" onClick={() => openModal({ kind: "entry", id: e.id })} className="font-bold text-blue-mid hover:underline">
                        عرض القيد
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Modal>
  );
}
