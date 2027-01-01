"use client";

import { useState } from "react";
import { AlertTriangle, Lock, RefreshCw, XCircle } from "lucide-react";
import { Btn, inputCls } from "@/components/ui/ui";
import type { JEntry } from "@/lib/demo-data";
import { canCancelPendingOp, findMatchingEntry, type PendingOpRecord } from "@/lib/op-tx";

export function PendingOpsReconcileBar({
  pendingOps,
  entries,
  onReconcile,
  onCancel,
}: {
  pendingOps: PendingOpRecord[];
  entries: JEntry[];
  onReconcile: (op: PendingOpRecord) => void;
  onCancel: (op: PendingOpRecord, reason: string) => void;
}) {
  const [cancelTargetKey, setCancelTargetKey] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  if (pendingOps.length === 0) return null;

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-amber-950 shadow-sm dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="mb-2 flex items-center gap-2 text-xs font-extrabold">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>عمليات معلّقة بانتظار الاستكمال والمصالحة ({pendingOps.length})</span>
      </div>
      <div className="space-y-2">
        {pendingOps.map((op) => {
          const matched = findMatchingEntry(entries, op);
          const cancelGuard = canCancelPendingOp(op, entries);
          const isCancelling = cancelTargetKey === op.opKey;

          return (
            <div
              key={op.opKey}
              className="space-y-2 rounded-lg border border-amber-200 bg-white/90 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-slate-900/70"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-slate-100">{op.label}</div>
                  <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {matched
                      ? `القيد المحاسبي موجود (#${matched.no}) — اضغط «استكمال ومصالحة» لإتمام السجل دون إعادة الترحيل.`
                      : op.status === "journal_posted"
                        ? `تحذير: العملية تشير إلى القيد ${op.entryNo ? `#${op.entryNo} ` : ""}لكنه غير موجود بالدفتر الحالي — راجع القيود قبل أي إجراء.`
                        : op.entryInput
                          ? "لم يُرحّل القيد بعد — اضغط «استكمال ومصالحة» لإعادة محاولة الترحيل الآمن واستكمال السجل."
                          : "لم يُعثر على قيد مطابق ولا تتوفر بيانات إعادة الترحيل — يلزم مراجعتها أو الإلغاء الموثّق."}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Btn variant="primary" size="sm" onClick={() => onReconcile(op)}>
                    <RefreshCw className="h-3.5 w-3.5" /> استكمال ومصالحة
                  </Btn>
                  {cancelGuard.allowed ? (
                    <Btn
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCancelTargetKey(isCancelling ? null : op.opKey);
                        setCancelReason("");
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5" /> إلغاء موثّق
                    </Btn>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-200"
                      title={cancelGuard.reason}
                    >
                      <Lock className="h-3 w-3" /> محمي — لا يُتجاهل
                    </span>
                  )}
                </div>
              </div>

              {isCancelling && cancelGuard.allowed && (
                <div className="flex flex-wrap items-center gap-2 border-t border-amber-200/70 pt-2 dark:border-amber-800/50">
                  <input
                    className={`${inputCls} min-w-[200px] flex-1 py-1.5 text-xs`}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="اكتب سبب الإلغاء لتوثيقه في سجل التدقيق..."
                  />
                  <Btn
                    variant="secondary"
                    size="sm"
                    disabled={!cancelReason.trim()}
                    onClick={() => {
                      onCancel(op, cancelReason.trim());
                      setCancelTargetKey(null);
                      setCancelReason("");
                    }}
                  >
                    تأكيد الإلغاء الموثّق
                  </Btn>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
