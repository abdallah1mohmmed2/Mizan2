"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Save, Trash2, Wand2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Btn, Field, inputCls } from "@/components/ui/ui";
import { CONTRACT_SECTOR_LABELS } from "@/lib/contract-templates";
import {
  DEFAULT_CUSTOM_WIZARD_ANSWERS,
  deleteCustomActivityPreset,
  loadSavedCustomPresets,
  saveCustomActivityPreset,
  synthesizeCustomActivityProfile,
  type CustomWizardAnswers,
  type SavedCustomActivityPreset,
  type WizardFulfillment,
  type WizardNature,
  type WizardScale,
  type WizardSalesStyle,
  type WizardTracking,
} from "@/lib/custom-activity-wizard";

interface Props {
  onApplied?: () => void;
  onCancel?: () => void;
}

const STEPS = [
  "طبيعة النشاط",
  "طريقة البيع",
  "تتبع الأصناف",
  "التسليم والتنفيذ",
  "حجم الفريق",
  "الاسم والمسميات",
];

function ChoiceCard({
  active,
  title,
  desc,
  onClick,
}: {
  active: boolean;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-start rounded-xl border p-3.5 text-start transition-colors ${
        active
          ? "border-accent bg-blue-soft/65 text-ink"
          : "border-line bg-surface text-sub hover:border-line-strong hover:bg-surface-2/60"
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-ink">{title}</span>
        {active && <Check size={15} className="shrink-0 text-accent" />}
      </div>
      <span className="mt-1 text-[11px] leading-relaxed text-muted">{desc}</span>
    </button>
  );
}

export function CustomActivityWizard({ onApplied, onCancel }: Props) {
  const { activeCompanyId, selectBusinessProfile, updateBusinessLabels, toast } = useApp();
  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<CustomWizardAnswers>(() => ({
    ...DEFAULT_CUSTOM_WIZARD_ANSWERS,
  }));
  const [presets, setPresets] = useState<SavedCustomActivityPreset[]>(() =>
    loadSavedCustomPresets(activeCompanyId),
  );

  const preview = useMemo(() => synthesizeCustomActivityProfile(answers), [answers]);

  const toggleTracking = (val: WizardTracking) => {
    setAnswers((cur) => {
      if (val === "standard") return { ...cur, tracking: ["standard"] };
      const withoutStd = cur.tracking.filter((t) => t !== "standard");
      const exists = withoutStd.includes(val);
      const next = exists ? withoutStd.filter((t) => t !== val) : [...withoutStd, val];
      return { ...cur, tracking: next.length > 0 ? next : ["standard"] };
    });
  };

  const handleApplyAndSave = (savePreset: boolean) => {
    if (savePreset) {
      saveCustomActivityPreset(activeCompanyId, answers, preview);
      setPresets(loadSavedCustomPresets(activeCompanyId));
    }
    selectBusinessProfile("custom", preview.features);
    updateBusinessLabels(preview.labels);
    toast(
      "success",
      `تم تفعيل النشاط المخصص: ${preview.activityName}`,
      savePreset ? "تم حفظه أيضاً كقالب جاهز لإعادة التبديل لاحقاً." : undefined,
    );
    onApplied?.();
  };

  const handleApplyPreset = (preset: SavedCustomActivityPreset) => {
    selectBusinessProfile("custom", preset.synthesized.features);
    updateBusinessLabels(preset.synthesized.labels);
    toast("success", `تم تفعيل القالب المحفوظ: ${preset.name}`);
    onApplied?.();
  };

  const handleDeletePreset = (id: string) => {
    setPresets(deleteCustomActivityPreset(activeCompanyId, id));
    toast("info", "تم حذف القالب المحفوظ.");
  };

  return (
    <div className="space-y-5">
      {/* Saved presets strip */}
      {presets.length > 0 && (
        <div className="space-y-2 border-b border-line pb-4">
          <div className="text-xs font-extrabold text-ink">
            أنشطتك المخصصة المحفوظة ({presets.length})
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {presets.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-extrabold text-ink">{p.name}</div>
                  <div className="truncate text-[10.5px] text-muted">
                    {p.synthesized.engines.length} أنماط · {p.synthesized.defaultUnits.slice(0, 2).join("، ")}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Btn size="sm" onClick={() => handleApplyPreset(p)} className="whitespace-nowrap shrink-0">
                    تفعيل
                  </Btn>
                  <button
                    type="button"
                    onClick={() => handleDeletePreset(p.id)}
                    title="حذف"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-bad-soft hover:text-bad"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step progress tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-3">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStepIdx(idx)}
            className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors tabular-nums ${
              stepIdx === idx
                ? "bg-accent text-white"
                : idx < stepIdx
                  ? "bg-surface-2 text-ink"
                  : "text-muted hover:bg-surface-2/60 hover:text-ink"
            }`}
          >
            {idx + 1}. {label}
          </button>
        ))}
      </div>

      {/* Main split: Current Question | Live Profile Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {stepIdx === 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">1. ما طبيعة ما تقدمه منشأتك للعملاء؟</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ["products", "منتجات وبضائع مادية", "تجارة، توزيع، مخزون ومستودعات وباركود."],
                    ["services", "خدمات ومواعيد واستشارات", "حجوزات، مواعيد، وعقود خدمات بدون مخزون."],
                    ["food", "وجبات ومشروبات ومخابز", "مطبخ، طاولات صالة، وصفات ومكونات (BOM)."],
                    ["utilities", "اشتراكات وعدادات وطاقة", "مياه، كهرباء، شبكات، قراءات شهرية."],
                    ["mixed", "مزيج (منتجات + خدمات)", "مثل مراكز الصيانة أو العيادات التي تبيع مستلزمات."],
                  ] as [WizardNature, string, string][]
                ).map(([val, t, d]) => (
                  <ChoiceCard
                    key={val}
                    active={answers.nature === val}
                    title={t}
                    desc={d}
                    onClick={() => setAnswers((c) => ({ ...c, nature: val }))}
                  />
                ))}
              </div>
            </div>
          )}

          {stepIdx === 1 && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">2. كيف تتم أغلب عمليات البيع والتحصيل؟</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ["pos_fast", "كاشير سريع وورديات (POS)", "بيع يومي متكرر بالباركود أو الإيصال الحراري."],
                    ["invoices_quotes", "فواتير رسمية وعروض أسعار", "بيع جملة أو مشاريع مع عروض أسعار قبل الفوترة."],
                    ["contracts_installments", "عقود رسمية وأقساط ودفعات", "معارض، عقارات، معاهد، أو تفصيل بعربون."],
                    ["internal_only", "قيود وسندات داخلية فقط", "إدارة محاسبية ومصروفات دون شاشة بيع سريعة."],
                  ] as [WizardSalesStyle, string, string][]
                ).map(([val, t, d]) => (
                  <ChoiceCard
                    key={val}
                    active={answers.salesStyle === val}
                    title={t}
                    desc={d}
                    onClick={() => setAnswers((c) => ({ ...c, salesStyle: val }))}
                  />
                ))}
              </div>
            </div>
          )}

          {stepIdx === 2 && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">3. هل تحتاج تتبعاً خاصاً لأصنافك؟ (يمكن اختيار أكثر من خيار)</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ["standard", "تتبع مخزني عادي", "كمية وسعر وتكلفة فقط بدون حقول إضافية."],
                    ["expiry", "تواريخ الصلاحية والتشغيلة", "أدوية، أغذية، مبيدات، وتنبيهات قرب الانتهاء."],
                    ["variants", "الألوان والمقاسات والعيارات", "ملابس، أحذية، عطور، أو مجوهرات."],
                    ["serials", "الأرقام التسلسلية والضمان", "جوالات (IMEI)، أجهزة كهربائية، أو معدات."],
                    ["metering", "المقاسات والتمتير (م²)", "زجاج، ألمنيوم، رخام، سجاد، أو ستائر."],
                  ] as [WizardTracking, string, string][]
                ).map(([val, t, d]) => (
                  <ChoiceCard
                    key={val}
                    active={answers.tracking.includes(val)}
                    title={t}
                    desc={d}
                    onClick={() => toggleTracking(val)}
                  />
                ))}
              </div>
            </div>
          )}

          {stepIdx === 3 && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">4. كيف تدير التنفيذ والتسليم بعد الطلب؟</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ["instant", "تسليم فوري من المحل", "يُخصم المخزون ويسلّم الصنف فوراً."],
                    ["kitchen", "تحضير عبر تذاكر مطبخ / صالة", "طاولات، سفري، توصيل، وإشعارات تحضير."],
                    ["appointments", "مواعيد وجلسات وحجوزات", "عيادات، صالونات، ورش، أو استشارات."],
                    ["manufacturing", "تصنيع وتجميع بوصفات (BOM)", "خلطات، مخابز، ورش إنتاج أو تجميع قطع."],
                    ["partial_delivery", "تسليم جزئي على دفعات", "مواد بناء، أثاث، أو طلبيات مؤجلة التسليم."],
                  ] as [WizardFulfillment, string, string][]
                ).map(([val, t, d]) => (
                  <ChoiceCard
                    key={val}
                    active={answers.fulfillment === val}
                    title={t}
                    desc={d}
                    onClick={() => setAnswers((c) => ({ ...c, fulfillment: val }))}
                  />
                ))}
              </div>
            </div>
          )}

          {stepIdx === 4 && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">5. ما حجم الفريق والفروع لديك؟</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(
                  [
                    ["solo", "عمل فردي", "واجهة مبسطة بدون رواتب أو فروع متعددة."],
                    ["team", "فريق وموظفون", "تفعيل كشوف الرواتب والسلف والمستحقات."],
                    ["multi_branch", "فروع متعددة", "تفعيل الفروع المعزولة والتقارير الموحدة والرواتب."],
                  ] as [WizardScale, string, string][]
                ).map(([val, t, d]) => (
                  <ChoiceCard
                    key={val}
                    active={answers.scale === val}
                    title={t}
                    desc={d}
                    onClick={() => setAnswers((c) => ({ ...c, scale: val }))}
                  />
                ))}
              </div>
            </div>
          )}

          {stepIdx === 5 && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-ink">6. سمّ نشاطك واضبط المصطلحات الظاهرة في النظام</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="اسم النشاط المخصص *" className="sm:col-span-2">
                  <input
                    value={answers.activityName}
                    onChange={(e) => setAnswers((c) => ({ ...c, activityName: e.target.value }))}
                    placeholder="مثال: ورشة مطابخ وألمنيوم / عيادة بيطرية / متجر عطارة..."
                    className={inputCls}
                  />
                </Field>
                <Field label="مسمى العميل">
                  <input
                    value={answers.customerLabel}
                    onChange={(e) => setAnswers((c) => ({ ...c, customerLabel: e.target.value }))}
                    placeholder="العميل / المريض / الطالب / المشترك"
                    className={inputCls}
                  />
                </Field>
                <Field label="مسمى الصنف">
                  <input
                    value={answers.itemLabel}
                    onChange={(e) => setAnswers((c) => ({ ...c, itemLabel: e.target.value }))}
                    placeholder="الصنف / الخدمة / الوجبة / الجهاز"
                    className={inputCls}
                  />
                </Field>
                <Field label="مسمى مستند البيع">
                  <input
                    value={answers.invoiceLabel}
                    onChange={(e) => setAnswers((c) => ({ ...c, invoiceLabel: e.target.value }))}
                    placeholder="فاتورة بيع / عقد / أمر عمل / إيصال"
                    className={inputCls}
                  />
                </Field>
                <Field label="الوحدات الافتراضية (مفصولة بفاصلة)">
                  <input
                    value={answers.unitsText}
                    onChange={(e) => setAnswers((c) => ({ ...c, unitsText: e.target.value }))}
                    placeholder="قطعة، متر، كرتون"
                    className={inputCls}
                  />
                </Field>
              </div>
            </div>
          )}

          {/* Nav footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <div className="flex items-center gap-2">
              {stepIdx > 0 ? (
                <Btn onClick={() => setStepIdx((i) => i - 1)} className="whitespace-nowrap shrink-0">
                  <ArrowRight size={14} /> السابق
                </Btn>
              ) : onCancel ? (
                <Btn onClick={onCancel} className="whitespace-nowrap shrink-0">
                  <ArrowRight size={14} /> رجوع
                </Btn>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {stepIdx < STEPS.length - 1 ? (
                <Btn variant="primary" onClick={() => setStepIdx((i) => i + 1)} className="whitespace-nowrap shrink-0">
                  التالي <ArrowLeft size={14} />
                </Btn>
              ) : (
                <>
                  <Btn onClick={() => handleApplyAndSave(true)} className="whitespace-nowrap shrink-0">
                    <Save size={14} /> حفظ كقالب وتفعيل
                  </Btn>
                  <Btn variant="primary" onClick={() => handleApplyAndSave(false)} className="whitespace-nowrap shrink-0">
                    <Wand2 size={14} /> تفعيل النشاط الآن
                  </Btn>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Live Synthesis Preview */}
        <aside className="space-y-3 rounded-xl border border-line bg-surface-2/50 p-4 lg:col-span-4">
          <div className="text-xs font-extrabold text-ink">معاينة التهيئة التلقائية</div>
          <div className="text-sm font-black text-accent">{preview.activityName}</div>
          <div className="text-[11px] text-muted tabular-nums">
            {preview.engines.length} أنماط مفعّلة · {preview.quickActionIds.length} أزرار رئيسية · قالب عقود:{" "}
            {CONTRACT_SECTOR_LABELS[preview.recommendedSector]}
          </div>

          <div className="border-t border-line pt-2.5">
            <div className="mb-1.5 text-[11px] font-bold text-ink">الوحدات التي ستُفعّل:</div>
            {preview.capabilitySummary.length === 0 ? (
              <div className="text-[11px] text-muted">النواة المحاسبية والقيود الأساسية فقط.</div>
            ) : (
              <ul className="space-y-1 text-[11px] text-sub">
                {preview.capabilitySummary.map((line) => (
                  <li key={line} className="flex items-start gap-1.5">
                    <Check size={12} className="mt-0.5 shrink-0 text-ok" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-line pt-2.5 text-[11px] text-sub">
            <div>الطرف: <strong className="text-ink">{preview.labels.customer}</strong> / {preview.labels.customers}</div>
            <div>العنصر: <strong className="text-ink">{preview.labels.item}</strong> / {preview.labels.items}</div>
            <div>المستند: <strong className="text-ink">{preview.labels.saleInvoice}</strong></div>
            <div>الوحدات: <strong className="text-ink">{preview.defaultUnits.join(" · ")}</strong></div>
          </div>
        </aside>
      </div>
    </div>
  );
}
