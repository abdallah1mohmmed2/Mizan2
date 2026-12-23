import { Suspense } from "react";
import { PartyStatement } from "@/components/parties/PartyStatement";

export default function PartyStatementPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted">جارٍ تحميل كشف الحساب…</div>}>
      <PartyStatement />
    </Suspense>
  );
}
