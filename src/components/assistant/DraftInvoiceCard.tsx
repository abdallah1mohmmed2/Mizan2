"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileText, Minus, Plus, Trash2, UserCheck, XCircle } from "lucide-react";
import type { DraftInvoiceData } from "@/services/ai/agentTools";
import { Badge, Btn } from "@/components/ui/ui";

export type DraftInvoiceStatus = "draft" | "posted" | "cancelled";

export interface DraftInvoiceCardProps {
  draft: DraftInvoiceData;
  status: DraftInvoiceStatus;
  postedEntryNo?: string;
  posting?: boolean;
  error?: string | null;
  money: (base: number) => string;
  onUpdateQuantity: (productCode: string, nextQty: number) => void;
  onRemoveItem: (productCode: string) => void;
  onChangePaymentType: (paymentType: "cash" | "credit") => void;
  onChangePaidAmount: (paidAmount: number) => void;
  onApprove: () => void;
  onCancel: () => void;
}

export function DraftInvoiceCard({
  draft,
  status,
  postedEntryNo,
  posting = false,
  error,
  money,
  onUpdateQuantity,
  onRemoveItem,
  onChangePaymentType,
  onChangePaidAmount,
  onApprove,
  onCancel,
}: DraftInvoiceCardProps) {
  const isDraft = status === "draft";
  const hasStockError = draft.lines.some((l) => Boolean(l.stockWarning));
  const canApprove =
    isDraft &&
    !posting &&
    draft.lines.length > 0 &&
    draft.lines.every((l) => l.quantity > 0) &&
    (draft.paymentType === "cash" || Boolean(draft.customerId));

  return (
    <div
      data-testid="agent-draft-invoice-card"
      className={`overflow-hidden rounded-xl border bg-surface shadow-sm ${
        status === "posted"
          ? "border-ok-border"
          : status === "cancelled"
            ? "border-line opacity-75"
            : "border-accent/40"
      }`}
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent">
            <FileText size={16} />
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
              <span>مسودة فاتورة بيع</span>
              {status === "draft" && <Badge tone="blue">للمراجعة</Badge>}
              {status === "posted" && <Badge tone="green">تم الترحيل</Badge>}
              {status === "cancelled" && <Badge tone="gray">ملغاة</Badge>}
            </div>
            <div className="text-[11px] text-muted">
              المستودع: {draft.warehouseName}
              {postedEntryNo ? ` · رقم القيد: ${postedEntryNo}` : ""}
            </div>
          </div>
        </div>

        {/* Payment mode toggle: ONLY cash or credit (no split/mixed mode) */}
        <div
          role="group"
          aria-label="نوع الدفع"
          className="inline-flex rounded-lg border border-line bg-surface p-0.5"
        >
          <button
            type="button"
            disabled={!isDraft || posting}
            aria-pressed={draft.paymentType === "cash"}
            onClick={() => onChangePaymentType("cash")}
            className={`rounded-md px-3 py-1 text-xs font-bold transition-colors ${
              draft.paymentType === "cash"
                ? "bg-accent text-accent-ink"
                : "text-ink-2 hover:bg-surface-2"
            } disabled:cursor-not-allowed`}
          >
            نقدي
          </button>
          <button
            type="button"
            disabled={!isDraft || posting}
            aria-pressed={draft.paymentType === "credit"}
            onClick={() => onChangePaymentType("credit")}
            className={`rounded-md px-3 py-1 text-xs font-bold transition-colors ${
              draft.paymentType === "credit"
                ? "bg-accent text-accent-ink"
                : "text-ink-2 hover:bg-surface-2"
            } disabled:cursor-not-allowed`}
          >
            آجل
          </button>
        </div>
      </div>

      {/* Customer Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-ink">
          <UserCheck size={14} className="text-accent" />
          <span>العميل: {draft.customerName}</span>
        </div>
        {draft.customerId && (
          <div className="flex flex-wrap items-center gap-3 text-muted">
            <span>
              الرصيد الحالي:{" "}
              <strong className="num text-ink">{money(draft.customerBalance)}</strong>
            </span>
            {draft.customerLimit > 0 && (
              <span>
                حد الائتمان:{" "}
                <strong className="num text-ink">{money(draft.customerLimit)}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Items Table */}
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[440px] text-right text-xs">
          <thead className="bg-surface-2/60 text-muted">
            <tr>
              <th className="px-3 py-2 font-bold">الصنف</th>
              <th className="px-2 py-2 text-center font-bold">الكمية</th>
              <th className="px-2 py-2 text-end font-bold">السعر</th>
              <th className="px-3 py-2 text-end font-bold">الإجمالي</th>
              {isDraft && <th className="w-9 px-2 py-2" aria-label="حذف" />}
            </tr>
          </thead>
          <tbody>
            {draft.lines.length === 0 ? (
              <tr>
                <td colSpan={isDraft ? 5 : 4} className="px-3 py-4 text-center text-muted">
                  لا توجد أصناف في المسودة.
                </td>
              </tr>
            ) : (
              draft.lines.map((line) => (
                <tr key={line.productCode} className="border-t border-line">
                  <td className="px-3 py-2">
                    <div className="font-bold text-ink">{line.productName}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] text-muted">
                      <span>{line.unit}</span>
                      <span>· المتاح: {line.availableStock}</span>
                    </div>
                    {line.stockWarning && (
                      <div className="mt-1 flex items-center gap-1 text-[10.5px] font-bold text-bad">
                        <AlertTriangle size={11} className="shrink-0" />
                        <span>{line.stockWarning}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {isDraft ? (
                      <div className="mx-auto flex w-fit items-center gap-1 rounded-md border border-line bg-surface-2 p-0.5">
                        <button
                          type="button"
                          disabled={posting}
                          aria-label={`إنقاص كمية ${line.productName}`}
                          onClick={() =>
                            onUpdateQuantity(
                              line.productCode,
                              Math.max(1, Number((line.quantity - 1).toFixed(2))),
                            )
                          }
                          className="grid h-6 w-6 place-items-center rounded bg-surface text-ink hover:bg-surface-2 disabled:opacity-50"
                        >
                          <Minus size={12} />
                        </button>
                        <input
                          type="number"
                          min="0.01"
                          step="1"
                          disabled={posting}
                          aria-label={`كمية ${line.productName}`}
                          value={line.quantity}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val) && val >= 0) {
                              onUpdateQuantity(line.productCode, val);
                            }
                          }}
                          className="num h-6 w-14 rounded bg-surface text-center text-xs font-bold text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                        />
                        <button
                          type="button"
                          disabled={posting}
                          aria-label={`زيادة كمية ${line.productName}`}
                          onClick={() =>
                            onUpdateQuantity(
                              line.productCode,
                              Number((line.quantity + 1).toFixed(2)),
                            )
                          }
                          className="grid h-6 w-6 place-items-center rounded bg-surface text-ink hover:bg-surface-2 disabled:opacity-50"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    ) : (
                      <div className="num text-center font-bold text-ink">{line.quantity}</div>
                    )}
                  </td>
                  <td className="num px-2 py-2 text-end text-ink-2">{money(line.unitPrice)}</td>
                  <td className="num px-3 py-2 text-end font-extrabold text-ink">
                    {money(line.lineTotal)}
                  </td>
                  {isDraft && (
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        disabled={posting}
                        aria-label={`إزالة ${line.productName}`}
                        onClick={() => onRemoveItem(line.productCode)}
                        className="grid h-7 w-7 place-items-center rounded text-muted hover:bg-bad-soft hover:text-bad"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Warnings */}
      {(draft.warnings.length > 0 || error) && (
        <div className="space-y-1 border-t border-line bg-bad-soft/70 px-3.5 py-2 text-[11.5px] font-bold text-bad">
          {error && (
            <div className="flex items-start gap-1.5">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {draft.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Totals & Credit Paid/Remaining */}
      <div className="space-y-2 border-t border-line bg-surface-2/50 px-3.5 py-3 text-xs">
        <div className="flex items-center justify-between text-muted">
          <span>المجموع قبل الضريبة</span>
          <span className="num font-bold text-ink">{money(draft.subtotal)}</span>
        </div>
        {draft.taxRate > 0 && (
          <div className="flex items-center justify-between text-muted">
            <span>الضريبة ({draft.taxRate}%)</span>
            <span className="num font-bold text-ink">{money(draft.taxAmount)}</span>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line pt-2 text-sm font-extrabold text-ink">
          <span>الإجمالي النهائي (محسوب برمجياً)</span>
          <span className="num text-base text-accent">{money(draft.total)}</span>
        </div>

        {/* Paid / Remaining fields appear ONLY in credit mode */}
        {draft.paymentType === "credit" && (
          <div className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-surface p-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-muted">المدفوع</span>
              {isDraft ? (
                <input
                  type="number"
                  min="0"
                  max={draft.total}
                  step="any"
                  disabled={posting}
                  value={draft.paidAmount === 0 ? "" : draft.paidAmount}
                  placeholder="0"
                  onChange={(e) => {
                    const v = e.target.value === "" ? 0 : parseFloat(e.target.value);
                    if (Number.isFinite(v) && v >= 0) {
                      onChangePaidAmount(v);
                    }
                  }}
                  className="num h-8 rounded-md border border-line bg-surface-2 px-2.5 text-xs font-bold text-ink focus:border-accent focus:outline-none"
                />
              ) : (
                <span className="num text-sm font-extrabold text-ok">{money(draft.paidAmount)}</span>
              )}
            </label>
            <div className="flex flex-col justify-between gap-1">
              <span className="text-[11px] font-bold text-muted">المتبقي على العميل</span>
              <span className="num flex h-8 items-center rounded-md border border-line bg-surface-2 px-2.5 text-sm font-extrabold text-bad">
                {money(draft.dueAmount)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-3.5 py-2.5">
        {status === "draft" && (
          <>
            <Btn
              variant="ghost"
              size="sm"
              disabled={posting}
              onClick={onCancel}
            >
              <XCircle size={14} /> إلغاء
            </Btn>
            <Btn
              variant="primary"
              size="sm"
              disabled={!canApprove}
              onClick={onApprove}
            >
              <CheckCircle2 size={15} />
              {posting
                ? "جارٍ الترحيل…"
                : hasStockError
                  ? "اعتماد (تحقق من الرصيد)"
                  : "اعتماد وترحيل"}
            </Btn>
          </>
        )}

        {status === "posted" && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs font-bold text-ok">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 size={15} />
              تم اعتماد الفاتورة وترحيل القيد {postedEntryNo ? `رقم ${postedEntryNo}` : ""} بنجاح.
            </span>
            <Link
              href={draft.customerId ? `/parties/statement?id=${encodeURIComponent(draft.customerId)}` : "/sales"}
              className="rounded-md border border-ok-border bg-ok-soft px-2.5 py-1 text-[11.5px] font-bold text-ok hover:underline"
            >
              {draft.customerId ? "عرض كشف العميل" : "عرض المبيعات"}
            </Link>
          </div>
        )}

        {status === "cancelled" && (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
            <XCircle size={14} /> تم إلغاء هذه المسودة ولم يُرحّل أي قيد.
          </span>
        )}
      </div>
    </div>
  );
}
