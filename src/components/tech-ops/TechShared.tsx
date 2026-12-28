"use client";

import { Field, inputCls } from "@/components/ui/ui";
import type { Party } from "@/lib/demo-data";
import type { CurCode } from "@/lib/format";
import type { TechPaymentMethod } from "@/lib/tech-ops";

export const makeTechId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function PaymentControls({
  method,
  setMethod,
  partyId,
  setPartyId,
  customers,
  cur,
  allowCredit = true,
  label = "طريقة الدفع",
}: {
  method: TechPaymentMethod;
  setMethod: (m: TechPaymentMethod) => void;
  partyId?: string;
  setPartyId?: (id: string) => void;
  customers?: Party[];
  cur: CurCode;
  allowCredit?: boolean;
  label?: string;
}) {
  const isForeignBase = cur === "SAR" || cur === "USD";
  return (
    <div className={`grid grid-cols-1 gap-2 ${allowCredit && method === "credit" ? "sm:grid-cols-2" : ""}`}>
      <Field label={label}>
        <select
          className={inputCls}
          value={method}
          onChange={(e) => setMethod(e.target.value as TechPaymentMethod)}
        >
          {!isForeignBase && <option value="cash">نقدي (الصندوق)</option>}
          <option value="bank">{isForeignBase ? `حساب بنكي (${cur})` : "بنكي / تحويل / بطاقة"}</option>
          {allowCredit && <option value="credit">آجل (ذمة عميل)</option>}
        </select>
      </Field>
      {allowCredit && method === "credit" && setPartyId && (
        <Field label="العميل (مطلوب للآجل)">
          <select className={inputCls} value={partyId ?? ""} onChange={(e) => setPartyId(e.target.value)}>
            <option value="">اختر العميل…</option>
            {(customers ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
      )}
    </div>
  );
}
