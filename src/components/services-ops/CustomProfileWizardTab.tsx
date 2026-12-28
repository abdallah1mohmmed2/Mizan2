"use client";

import { CheckCircle2, SlidersHorizontal, Tag } from "lucide-react";
import { Badge, Btn } from "@/components/ui/ui";
import {
  createStoredProfile,
  saveStoredBusinessProfile,
} from "@/lib/business-profiles";
import {
  CUSTOM_WIZARD_QUESTIONS,
  computeWizardFeatureOverrides,
  computeWizardLabelOverrides,
  type CustomWizardAnswers,
  type CustomWizardLabels,
  type ServicesOpsState,
} from "@/lib/services-ops";

const CARD = "rounded-3xl border border-line/90 bg-white/90 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md";

interface Props {
  companyId: string;
  state: ServicesOpsState;
  persist: (next: ServicesOpsState) => void;
  toast: (kind: "success" | "error" | "warn" | "info", msg: string) => void;
}

export function CustomProfileWizardTab({ companyId, state, persist, toast }: Props) {
  const answers = state.wizardAnswers;
  const labels = state.wizardLabels;

  const setAnswer = (key: keyof CustomWizardAnswers, value: boolean) => {
    persist({
      ...state,
      wizardAnswers: { ...answers, [key]: value },
    });
  };

  const setLabel = (key: keyof CustomWizardLabels, value: string) => {
    persist({
      ...state,
      wizardLabels: { ...labels, [key]: value },
    });
  };

  const handleApplyWizard = () => {
    const featureOverrides = computeWizardFeatureOverrides(answers);
    const labelOverrides = computeWizardLabelOverrides(labels);
    const stored = createStoredProfile("custom", {
      configured: true,
      featureOverrides,
      labelOverrides,
    });
    saveStoredBusinessProfile(companyId, stored);
    toast("success", "تم تطبيق إعدادات النشاط المخصص وتحديث مسميات وميزات النظام فوراً.");
  };

  const activeCount = Object.values(answers).filter(Boolean).length;

  return (
    <div className="space-y-6">
      <section className={`${CARD} p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <SlidersHorizontal className="h-5 w-5 text-blue-600" />
              معالج التهيئة الذكي للنشاط المخصص (6 أسئلة)
            </h2>
            <p className="mt-1 text-xs text-muted">
              أجب بنعم أو لا لتفعيل الأنماط التشغيلية المناسبة لعملك مباشرة داخل ميزان.
            </p>
          </div>
          <Badge tone="blue">{activeCount} / 6 خيارات مفعّلة</Badge>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {CUSTOM_WIZARD_QUESTIONS.map((q, idx) => {
            const val = answers[q.key];
            return (
              <div key={q.key} className="rounded-2xl border border-line bg-slate-50/70 p-4">
                <div className="text-xs font-extrabold text-ink">
                  {idx + 1}. {q.title}
                </div>
                <p className="mt-1 text-[11px] text-muted">{q.desc}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={val}
                    onClick={() => setAnswer(q.key, true)}
                    className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                      val ? "bg-blue-600 text-white shadow-sm" : "border border-line bg-white text-ink hover:border-blue-300"
                    }`}
                  >
                    {q.yesLabel}
                  </button>
                  <button
                    type="button"
                    aria-pressed={!val}
                    onClick={() => setAnswer(q.key, false)}
                    className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                      !val ? "bg-slate-800 text-white shadow-sm" : "border border-line bg-white text-ink hover:border-slate-400"
                    }`}
                  >
                    {q.noLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={`${CARD} p-5`}>
        <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
          <Tag className="h-5 w-5 text-emerald-600" />
          تخصيص مسميات النظام الرئيسية
        </h2>
        <div className="grid gap-4 sm:grid-cols-3 text-xs">
          <div>
            <label htmlFor="wiz-customer" className="mb-1.5 block font-bold text-ink">مسمى العميل</label>
            <input
              id="wiz-customer"
              value={labels.customer}
              onChange={(e) => setLabel("customer", e.target.value)}
              placeholder="مثال: عميل / متدرب / مستفيد"
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-bold text-ink"
            />
          </div>
          <div>
            <label htmlFor="wiz-item" className="mb-1.5 block font-bold text-ink">مسمى الصنف أو الخدمة</label>
            <input
              id="wiz-item"
              value={labels.item}
              onChange={(e) => setLabel("item", e.target.value)}
              placeholder="مثال: خدمة / عقد / منتج"
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-bold text-ink"
            />
          </div>
          <div>
            <label htmlFor="wiz-invoice" className="mb-1.5 block font-bold text-ink">مسمى الفاتورة</label>
            <input
              id="wiz-invoice"
              value={labels.saleInvoice}
              onChange={(e) => setLabel("saleInvoice", e.target.value)}
              placeholder="مثال: فاتورة / تذكرة / سند"
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-bold text-ink"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
          <div className="font-semibold text-emerald-900">
            عند التطبيق، سيتم حفظ ملف «نشاط مخصص» وتحديث القائمة الجانبية ومسميات الشاشات مباشرة دون حذف أي بيانات.
          </div>
          <Btn variant="primary" size="md" onClick={handleApplyWizard}>
            <CheckCircle2 className="h-4 w-4" />
            تطبيق الإعدادات على النظام
          </Btn>
        </div>
      </section>
    </div>
  );
}
