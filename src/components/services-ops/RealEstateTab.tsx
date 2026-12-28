"use client";

import { Building2, CheckCircle2, Handshake, ShieldAlert } from "lucide-react";
import { Badge, Btn } from "@/components/ui/ui";
import type { EntryInput } from "@/lib/accounting";
import {
  buildOwnerSettlementEntryInput,
  computeBrokerageSplit,
  computeOwnerSettlement,
  type ServicesOpsState,
} from "@/lib/services-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

interface Props {
  state: ServicesOpsState;
  persist: (next: ServicesOpsState) => void;
  today: string;
  defaultSupplierId?: string;
  submitEntry: (entry: EntryInput, action: "post") => { ok: boolean; errors: string[]; entry?: { no?: string } };
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function RealEstateTab({ state, persist, today, defaultSupplierId, submitEntry, toast }: Props) {
  const handleSettleOwner = (leaseId: string) => {
    const lease = state.leases.find((l) => l.id === leaseId);
    if (!lease || lease.status === "settled") return;
    const calc = computeOwnerSettlement({
      collectedRent: lease.rentAmount,
      sharedExpenses: lease.sharedExpenses,
      officeFeePct: lease.officeFeePct,
    });
    const entry = buildOwnerSettlementEntryInput({
      date: today,
      ownerName: lease.ownerName,
      unitName: lease.unitName,
      collectedRent: lease.rentAmount,
      sharedExpenses: lease.sharedExpenses,
      officeFee: calc.officeFee,
      netOwnerPayout: calc.netOwnerPayout,
      supplierPartyId: defaultSupplierId,
      cur: lease.currency,
      rate: 1,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تصفية المالك.");
      return;
    }
    persist({
      ...state,
      leases: state.leases.map((l) => (l.id === leaseId ? { ...l, status: "settled", monthsOverdue: 0 } : l)),
    });
    toast("success", `تمت تصفية إيجار ${lease.ownerName} (${calc.netOwnerPayout.toLocaleString("en-US")} ${lease.currency} صافي).`);
  };

  return (
    <div className="space-y-6">
      <section className={`${CARD} p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Building2 className="h-5 w-5 text-blue-600" />
            عقود الإيجار والمصاريف المشتركة وتصفية الملاك
          </h2>
          <Badge tone="red">{state.leases.filter((l) => l.status === "overdue").length} متأخرات سداد</Badge>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {state.leases.map((lease) => {
            const m = computeOwnerSettlement({
              collectedRent: lease.rentAmount,
              sharedExpenses: lease.sharedExpenses,
              officeFeePct: lease.officeFeePct,
            });
            return (
              <article key={lease.id} className="rounded-2xl border border-line bg-slate-50/70 p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-ink">{lease.unitName} — {lease.buildingName}</div>
                    <div className="text-muted">المستأجر: {lease.tenantName} | المالك: {lease.ownerName}</div>
                    <div className="text-muted">الاستحقاق: {lease.dueDate} • التأمين: {lease.depositAmount.toLocaleString("en-US")} {lease.currency}</div>
                  </div>
                  <Badge tone={lease.status === "settled" ? "green" : lease.status === "overdue" ? "red" : "blue"}>
                    {lease.status === "settled" ? "مصفّى للمالك" : lease.status === "overdue" ? (
                      <span className="inline-flex items-center gap-1"><ShieldAlert className="h-3 w-3" /> متأخر {lease.monthsOverdue} شهر</span>
                    ) : "ساري"}
                  </Badge>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl border border-line/70 bg-white p-2.5">
                    <div className="text-muted">الإيجار</div>
                    <div className="font-extrabold text-ink">{lease.rentAmount.toLocaleString("en-US")} {lease.currency}</div>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-white p-2.5">
                    <div className="text-muted">صيانة مشتركة</div>
                    <div className="font-extrabold text-rose-700">{lease.sharedExpenses.toLocaleString("en-US")} {lease.currency}</div>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-white p-2.5">
                    <div className="text-muted">عمولة المكتب ({lease.officeFeePct}%)</div>
                    <div className="font-extrabold text-blue-700">{m.officeFee.toLocaleString("en-US")} {lease.currency}</div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                    <div className="text-emerald-800">صافي المالك</div>
                    <div className="font-extrabold text-emerald-700">{m.netOwnerPayout.toLocaleString("en-US")} {lease.currency}</div>
                  </div>
                </div>

                <div className="mt-3 flex justify-end">
                  {lease.status !== "settled" ? (
                    <Btn size="sm" variant="primary" onClick={() => handleSettleOwner(lease.id)}>
                      <CheckCircle2 className="h-4 w-4" />
                      تصفية وترحيل للمالك ({m.netOwnerPayout.toLocaleString("en-US")} {lease.currency})
                    </Btn>
                  ) : (
                    <Badge tone="green">تم ترحيل قيد التصفية</Badge>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className={`${CARD} p-5`}>
        <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-ink">
          <Handshake className="h-5 w-5 text-emerald-600" />
          عروض الوساطة العقارية وتقاسم عمولة السمسرة
        </h2>
        <div className="space-y-4">
          {state.listings.map((item) => {
            const split = computeBrokerageSplit(item.askingPrice, item.commissionPct, item.brokers);
            return (
              <div key={item.id} className="rounded-2xl border border-line bg-slate-50/70 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-ink">{item.title}</h3>
                    <p className="text-muted">{item.location} • المساحة: {item.areaLabel} • المالك: {item.ownerName}</p>
                  </div>
                  <div className="text-left">
                    <div className="font-extrabold text-blue-700">{item.askingPrice.toLocaleString("en-US")} {item.currency}</div>
                    <div className="text-muted">إجمالي العمولة ({item.commissionPct}%): <strong>{split.totalCommission.toLocaleString("en-US")} {item.currency}</strong></div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {split.shares.map((s) => (
                    <div key={s.id} className="rounded-xl border border-line bg-white px-3 py-2">
                      <span className="font-bold text-ink">{s.name}</span>{" "}
                      <Badge tone="blue">{s.sharePct}%</Badge>{" "}
                      <span className="font-extrabold text-emerald-700">{s.amount.toLocaleString("en-US")} {item.currency}</span>
                    </div>
                  ))}
                  <Badge tone={split.isValidSplit ? "green" : "red"}>
                    {split.isValidSplit ? "توزيع متطابق (100%)" : `مجموع النسب ${split.totalSharePct}%`}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
