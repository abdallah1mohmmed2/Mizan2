"use client";

import { AlertTriangle, RefreshCw, Trash2 } from "lucide-react";
import { Btn } from "@/components/ui/ui";
import type { PendingOpRecord } from "@/lib/op-tx";

export function PendingOpsReconcileBar({
  pendingOps,
  onReconcile,
  onDismiss,
}: {
  pendingOps: PendingOpRecord[];
  onReconcile: (op: PendingOpRecord) => void;
  onDismiss: (op: PendingOpRecord) => void;
}) {
  if (pendingOps.length === 0) return null;

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-amber-950 shadow-sm dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="mb-2 flex items-center gap-2 text-xs font-extrabold">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>عمليات معلّقة بانتظار الاستكمال والمصالحة ({pendingOps.length})</span>
      </div>
      <div className="space-y-2">
        {pendingOps.map((op) => (
          <div
            key={op.opKey}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/85 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-slate-900/60"
          >
            <div className="min-w-0">
              <div className="font-bold text-slate-900 dark:text-slate-100">{op.label}</div>
              <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                {op.status === "journal_posted"
                  ? `تم ترحيل القيد ${op.entryNo ? `#${op.entryNo}` : ""} — اضغط «استكمال ومصالحة» لإتمام السجل دون إعادة الترحيل.`
                  : "العملية مسجّلة كحالة معلّقة قبل إغلاقها النهائي — اضغط «استكمال ومصالحة» للمطابقة مع القيود."}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Btn variant="primary" size="sm" onClick={() => onReconcile(op)}>
                <RefreshCw className="h-3.5 w-3.5" /> استكمال ومصالحة
              </Btn>
              <Btn variant="ghost" size="sm" onClick={() => onDismiss(op)}>
                <Trash2 className="h-3.5 w-3.5" /> تجاهل
              </Btn>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
