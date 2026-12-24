"use client";

import { useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  Paperclip,
  Plus,
  Repeat,
  Scale,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import type { Account } from "@/lib/demo-data";
import { accMap, entryTotals } from "@/lib/accounting";
import {
  CURRENCIES,
  CUR_CODES,
  fmtNum,
  localISODate,
  type CurCode,
} from "@/lib/format";
import {
  advanceNextRunDate,
  loadJournalTemplates,
  loadRecurringRules,
  saveJournalTemplates,
  saveRecurringRules,
  type RecurringFrequency,
} from "@/lib/journal-utils";
import { safeCalcEval } from "@/lib/quick-forms-store";
import { tafqeet } from "@/lib/tafqeet";

interface L {
  acc: string;
  dr: string;
  cr: string;
  party: string;
  costCenter: string;
  memo: string;
}

const blank = (): L => ({
  acc: "",
  dr: "",
  cr: "",
  party: "",
  costCenter: "",
  memo: "",
});

const TYPE_GROUPS = [
  ["asset", "الأصول"],
  ["liability", "الخصوم"],
  ["equity", "حقوق الملكية"],
  ["revenue", "الإيرادات"],
  ["expense", "المصروفات"],
] as const;

export function AccountSelect({
  accounts,
  value,
  onChange,
  className = "",
}: {
  accounts: Account[];
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="الحساب"
      className={`${inputCls} ${className}`}
    >
      <option value="">اختر الحساب…</option>
      {TYPE_GROUPS.map(([t, label]) => (
        <optgroup key={t} label={label}>
          {accounts
            .filter((a) => a.leaf && a.type === t)
            .map((a) => (
              <option key={a.code} value={a.code}>
                {a.code} – {a.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

function SearchableAccountInput({
  accounts,
  value,
  onChange,
}: {
  accounts: Account[];
  value: string;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const leafAccounts = useMemo(() => accounts.filter((a) => a.leaf), [accounts]);
  const selected = leafAccounts.find((a) => a.code === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return leafAccounts.slice(0, 25);
    return leafAccounts
      .filter(
        (a) =>
          a.code.toLowerCase().includes(q) || a.name.toLowerCase().includes(q),
      )
      .slice(0, 25);
  }, [leafAccounts, query]);

  return (
    <div className="relative">
      <input
        type="text"
        value={open ? query : selected ? `${selected.code} – ${selected.name}` : ""}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 140)}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث بالكود أو اسم الحساب…"
        aria-label="الحساب"
        className={inputCls}
      />
      {open && (
        <div className="absolute inset-x-0 top-10 z-50 max-h-56 overflow-y-auto rounded-lg border border-line bg-white shadow-xl">
          {filtered.map((a) => (
            <button
              key={a.code}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(a.code);
                setOpen(false);
                setQuery("");
              }}
              className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-right text-xs hover:bg-blue-soft ${
                a.code === value ? "bg-navy-50 font-bold text-navy-900" : "text-ink"
              }`}
            >
              <span className="truncate">{a.name}</span>
              <span className="font-mono text-[11px] text-muted">{a.code}</span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-3 py-2 text-center text-xs text-muted">
              لا توجد حسابات مطابقة
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function JournalEntryModal({
  editId,
  duplicateFromId,
  templateId,
}: {
  editId?: string;
  duplicateFromId?: string;
  templateId?: string;
}) {
  const {
    entries,
    submitEntry,
    updateDraft,
    deleteDraft,
    closeModal,
    toast,
    rates,
    accounts,
    parties,
    employees,
    costCenters,
    company,
    activeCompanyId,
  } = useApp();

  const editingDraft = useMemo(
    () => (editId ? entries.find((e) => e.id === editId && e.status === "draft") : undefined),
    [editId, entries],
  );
  const dupSource = useMemo(
    () => (duplicateFromId ? entries.find((e) => e.id === duplicateFromId) : undefined),
    [duplicateFromId, entries],
  );
  const templates = useMemo(
    () => loadJournalTemplates(activeCompanyId),
    [activeCompanyId],
  );
  const initialTemplate = useMemo(
    () => (templateId ? templates.find((t) => t.id === templateId) : undefined),
    [templateId, templates],
  );

  const seed = editingDraft ?? dupSource;
  const [date, setDate] = useState(
    editingDraft ? editingDraft.date : localISODate(),
  );
  const [desc, setDesc] = useState(
    seed ? (dupSource ? `${seed.desc} (نسخة)` : seed.desc) : initialTemplate?.desc ?? "",
  );
  const [refNo, setRefNo] = useState(editingDraft?.refNo ?? "");
  const [cur, setCur] = useState<CurCode>(
    seed?.cur ?? initialTemplate?.cur ?? company.baseCurrency,
  );
  const [rate, setRate] = useState(
    String(
      seed
        ? seed.cur === company.baseCurrency
          ? 1
          : seed.rate
        : initialTemplate && initialTemplate.cur !== company.baseCurrency
          ? rates[initialTemplate.cur]
          : 1,
    ),
  );
  const [attachment, setAttachment] = useState(editingDraft?.attachment ?? "");
  const [lines, setLines] = useState<L[]>(() => {
    if (seed?.lines.length) {
      return seed.lines.map((l) => ({
        acc: l.acc,
        dr: l.dr ? String(l.dr) : "",
        cr: l.cr ? String(l.cr) : "",
        party: l.party ?? "",
        costCenter: l.costCenter ?? "",
        memo: l.memo ?? "",
      }));
    }
    if (initialTemplate?.lines.length) {
      return initialTemplate.lines.map((l) => ({
        acc: l.acc,
        dr: l.dr ? String(l.dr) : "",
        cr: l.cr ? String(l.cr) : "",
        party: "",
        costCenter: l.costCenter ?? "",
        memo: l.memo ?? "",
      }));
    }
    return [blank(), blank()];
  });

  const [errors, setErrors] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Built-in Calculator popover
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcExpr, setCalcExpr] = useState("");
  const calcValue = safeCalcEval(calcExpr);

  // Recurring & Template Save controls
  const [saveAsTemplateOpen, setSaveAsTemplateOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [asRecurring, setAsRecurring] = useState(false);
  const [recFreq, setRecFreq] = useState<RecurringFrequency>("monthly");
  const fileRef = useRef<HTMLInputElement>(null);

  const isViewer = company.role === "مراقب";
  const activeCostCenters = useMemo(
    () => costCenters.filter((c) => c.active),
    [costCenters],
  );
  const parsed = useMemo(
    () =>
      lines.map((l) => ({
        acc: l.acc,
        dr: Number(l.dr) || 0,
        cr: Number(l.cr) || 0,
        party: l.party || undefined,
        costCenter: l.costCenter || undefined,
        memo: l.memo.trim() || undefined,
      })),
    [lines],
  );

  const tot = entryTotals(parsed.filter((l) => l.acc || l.dr || l.cr));
  const rateNum = Number(rate) || 0;
  const badRate = cur !== company.baseCurrency && rateNum <= 0;
  const balanced = Math.abs(tot.diff) < 0.005 && tot.dr > 0 && !badRate;
  const upd = (i: number, p: Partial<L>) =>
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));

  const balance = () => {
    if (Math.abs(tot.diff) < 0.005) return;
    const side = tot.diff > 0 ? "cr" : "dr";
    const amt = String(Math.abs(tot.diff));
    const idx = lines.findIndex((l) => !l.dr && !l.cr);
    if (idx >= 0) upd(idx, { [side]: amt } as Partial<L>);
    else setLines((ls) => [...ls, { ...blank(), [side]: amt }]);
  };

  const applyTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setDesc(t.desc);
    setCur(t.cur);
    setRate(String(t.cur === company.baseCurrency ? 1 : rates[t.cur]));
    setLines(
      t.lines.map((l) => ({
        acc: l.acc,
        dr: l.dr ? String(l.dr) : "",
        cr: l.cr ? String(l.cr) : "",
        party: "",
        costCenter: l.costCenter ?? "",
        memo: l.memo ?? "",
      })),
    );
    toast("info", `تم تحميل القالب «${t.name}»`, "أدخل المبالغ ثم رحّل القيد.");
  };

  const handleSaveTemplate = () => {
    const name = templateName.trim() || desc.trim();
    if (!name) {
      toast("warn", "أدخل اسماً للقالب أولاً");
      return;
    }
    const next = [
      {
        id: `JT-${Date.now()}`,
        name,
        desc: desc.trim() || name,
        cur,
        lines: parsed
          .filter((l) => l.acc)
          .map((l) => ({
            acc: l.acc,
            dr: l.dr,
            cr: l.cr,
            ...(l.memo ? { memo: l.memo } : {}),
            ...(l.costCenter ? { costCenter: l.costCenter } : {}),
          })),
      },
      ...templates,
    ];
    saveJournalTemplates(activeCompanyId, next);
    setTemplateName("");
    setSaveAsTemplateOpen(false);
    toast("success", "تم حفظ قالب القيد", `يمكنك إعادة استخدام «${name}» في أي وقت.`);
  };

  const handleFile = (file?: File) => {
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      toast("warn", "حجم المرفق كبير", "اختر صورة أو ملفاً أصغر من 1.5 ميجابايت.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAttachment(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const submit = (mode: "post" | "draft") => {
    if (mode === "post" && isViewer) {
      setErrors(["دور «مراقب» لا يسمح بالترحيل المباشر؛ احفظ القيد كمسودة للمراجعة."]);
      return;
    }
    const payload = {
      date,
      desc,
      type: "manual" as const,
      cur,
      rate: cur === company.baseCurrency ? 1 : rateNum,
      lines: parsed,
      auto: false,
      refNo: refNo.trim() || undefined,
      attachment: attachment || undefined,
    };
    const r = editingDraft
      ? updateDraft(editingDraft.id, payload, mode)
      : submitEntry(payload, mode);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }

    if (asRecurring && r.entry && !editingDraft) {
      const existingRules = loadRecurringRules(activeCompanyId);
      saveRecurringRules(activeCompanyId, [
        {
          id: `REC-${Date.now()}`,
          name: desc.trim() || r.entry.no,
          desc: desc.trim(),
          cur,
          rate: payload.rate,
          frequency: recFreq,
          nextRunDate: advanceNextRunDate(date, recFreq),
          lastRunDate: date,
          active: true,
          lines: r.entry.lines,
        },
        ...existingRules,
      ]);
    }

    toast(
      "success",
      editingDraft
        ? mode === "post"
          ? "تم تعديل وترحيل المسودة"
          : "تم تحديث المسودة"
        : mode === "post"
          ? "تم ترحيل القيد بنجاح"
          : "تم حفظ القيد كمسودة",
      `رقم القيد ${r.entry!.no}${asRecurring && !editingDraft ? " · وتمت جدولة التكرار" : ""}`,
    );
    closeModal();
  };

  const handleDeleteDraft = () => {
    if (!editingDraft) return;
    const res = deleteDraft(editingDraft.id);
    if (res.ok) {
      toast("success", "تم حذف المسودة", `تم حذف المسودة ${editingDraft.no}.`);
      closeModal();
    } else {
      toast("error", "تعذر حذف المسودة", res.error);
    }
  };

  const modalTitle = editingDraft
    ? `تعديل مسودة قيد · ${editingDraft.no}`
    : dupSource
      ? `تكرار قيد · ${dupSource.no}`
      : "قيد يومية جديد";

  return (
    <Modal
      title={modalTitle}
      subtitle="قيد مزدوج متكامل مع البحث السريع، بيان كل سطر، المرفقات، القوالب، والقيود المتكررة"
      size="xl"
      onClose={closeModal}
      headerExtra={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCalcOpen((v) => !v)}
            title="حاسبة سريعة"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-line bg-paper px-2 text-xs font-bold text-navy-900 hover:bg-surface-2"
          >
            <Calculator size={14} /> حاسبة
          </button>
          <button
            type="button"
            onClick={() => setSaveAsTemplateOpen((v) => !v)}
            title="حفظ كقالب جاهز"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-line bg-paper px-2 text-xs font-bold text-navy-900 hover:bg-surface-2"
          >
            <BookmarkPlus size={14} /> قالب
          </button>
        </div>
      }
      footer={
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-bold text-navy-900">
              مدين: <b className="num">{fmtNum(tot.dr, 2)}</b>
            </span>
            <span className="font-bold text-navy-900">
              دائن: <b className="num">{fmtNum(tot.cr, 2)}</b>
            </span>
            {balanced ? (
              <span className="inline-flex items-center gap-1 rounded bg-ok-soft px-2 py-1 text-xs font-bold text-ok">
                <CheckCircle2 size={14} /> متوازن
              </span>
            ) : badRate ? (
              <span className="inline-flex items-center gap-1 rounded bg-bad-soft px-2 py-1 text-xs font-bold text-bad">
                <XCircle size={14} /> سعر الصرف غير صالح
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-bad-soft px-2 py-1 text-xs font-bold text-bad">
                <XCircle size={14} /> الفرق{" "}
                <b className="num">{fmtNum(Math.abs(tot.diff), 2)}</b>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editingDraft && !confirmDelete && (
              <Btn
                variant="danger"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> حذف المسودة
              </Btn>
            )}
            {editingDraft && confirmDelete && (
              <div className="flex items-center gap-1.5 rounded-lg bg-bad-soft px-2 py-1">
                <span className="text-xs font-bold text-bad">تأكيد الحذف؟</span>
                <Btn variant="danger" size="sm" onClick={handleDeleteDraft}>
                  نعم
                </Btn>
                <Btn size="sm" onClick={() => setConfirmDelete(false)}>
                  لا
                </Btn>
              </div>
            )}
            <Btn onClick={closeModal}>إلغاء</Btn>
            <Btn onClick={() => submit("draft")}>
              {editingDraft ? "حفظ تعديل المسودة" : "حفظ كمسودة"}
            </Btn>
            <Btn
              variant="primary"
              disabled={!balanced || isViewer}
              onClick={() => submit("post")}
              title={
                isViewer
                  ? "صلاحية مراقب تسمح بالمسودة فقط"
                  : balanced
                    ? "ترحيل القيد"
                    : "يجب أن يكون القيد متوازناً بسعر صرف صالح"
              }
            >
              ترحيل القيد
            </Btn>
          </div>
        </>
      }
    >
      <ErrorList errors={errors} />

      {isViewer && (
        <div className="mb-3 rounded-lg border border-warn-border bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
          أنت تعمل بدور «مراقب»؛ يمكنك حفظ القيد كمسودة ليراجعه المحاسب أو المدير قبل الترحيل.
        </div>
      )}

      {/* Quick Calculator Drawer */}
      {calcOpen && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-blue-mid/30 bg-blue-soft/60 p-2.5 text-xs">
          <Calculator size={15} className="text-blue-mid" />
          <input
            type="text"
            value={calcExpr}
            onChange={(e) => setCalcExpr(e.target.value)}
            placeholder="مثال: 15000 * 3 + 2500"
            className="h-8 min-w-44 flex-1 rounded-md border border-line bg-white px-2.5 text-xs"
            dir="ltr"
          />
          <span className="font-bold text-navy-900">
            النتيجة:{" "}
            <span className="num text-blue-mid">
              {calcValue !== null ? fmtNum(calcValue, 2) : "—"}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setCalcOpen(false)}
            className="rounded p-1 text-muted hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Save Template Drawer */}
      {saveAsTemplateOpen && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-navy-200 bg-navy-50 p-2.5 text-xs">
          <input
            type="text"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            placeholder="اسم القالب الجاهز (مثال: تسوية كهرباء الفرع)"
            className="h-8 min-w-48 flex-1 rounded-md border border-line bg-white px-2.5 text-xs"
          />
          <Btn size="sm" variant="primary" onClick={handleSaveTemplate}>
            حفظ القالب
          </Btn>
          <Btn size="sm" onClick={() => setSaveAsTemplateOpen(false)}>
            إغلاق
          </Btn>
        </div>
      )}

      {/* Templates & Header Grid */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Field label="تاريخ القيد">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field label="العملة">
          <select
            value={cur}
            onChange={(e) => {
              const c = e.target.value as CurCode;
              setCur(c);
              setRate(String(c === company.baseCurrency ? 1 : rates[c]));
            }}
            className={inputCls}
          >
            {CUR_CODES.map((c) => (
              <option key={c} value={c}>
                {CURRENCIES[c].name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="سعر الصرف"
          hint={cur === company.baseCurrency ? "العملة الأساسية" : "يُحفظ مع القيد"}
        >
          <input
            type="number"
            min={0}
            step="any"
            value={rate}
            disabled={cur === company.baseCurrency}
            onChange={(e) => setRate(e.target.value)}
            className={`${inputCls} num disabled:bg-slate-100 ${badRate ? "border-bad" : ""}`}
          />
        </Field>
        <Field label="رقم مرجعي (اختياري)">
          <input
            type="text"
            value={refNo}
            onChange={(e) => setRefNo(e.target.value)}
            placeholder="مثال: JV-PAPER-42"
            className={inputCls}
          />
        </Field>
        <Field label="تحميل قالب جاهز" className="col-span-2 md:col-span-1">
          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) applyTemplate(e.target.value);
              e.target.value = "";
            }}
            className={inputCls}
          >
            <option value="">اختر قالباً…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="البيان العام للقيد *" className="col-span-2 md:col-span-5">
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="مثال: تسوية مصروفات الضيافة لشهر ديسمبر"
            className={inputCls}
          />
        </Field>
      </div>

      {/* Entry Lines */}
      <div className="rounded-lg border border-line">
        <div className="hidden grid-cols-[1.6fr_1.2fr_1.2fr_0.9fr_0.9fr_36px] gap-2 rounded-t-lg bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900 md:grid">
          <span>الحساب (بحث فوري)</span>
          <span>الطرف / مركز التكلفة</span>
          <span>بيان السطر (اختياري)</span>
          <span>مدين</span>
          <span>دائن</span>
          <span />
        </div>
        <div className="divide-y divide-line">
          {lines.map((l, i) => {
            const acc = accMap.get(l.acc);
            const role = acc?.role;
            const needParty = role === "ar" || role === "ap";
            const empHint = acc?.name.includes("رواتب") || acc?.name.includes("سلف");
            return (
              <div
                key={i}
                className="grid grid-cols-2 items-end gap-2 p-2.5 md:grid-cols-[1.6fr_1.2fr_1.2fr_0.9fr_0.9fr_36px] md:items-center"
              >
                <div className="col-span-2 md:col-span-1">
                  <SearchableAccountInput
                    accounts={accounts}
                    value={l.acc}
                    onChange={(v) => upd(i, { acc: v, party: "" })}
                  />
                </div>
                <div className="col-span-2 md:col-span-1">
                  {needParty ? (
                    <select
                      value={l.party}
                      onChange={(e) => upd(i, { party: e.target.value })}
                      aria-label="الطرف"
                      className={`${inputCls} ${l.party ? "" : "border-warn-border"}`}
                    >
                      <option value="">
                        {role === "ar" ? "اختر العميل (مطلوب)…" : "اختر المورد (مطلوب)…"}
                      </option>
                      {parties
                        .filter(
                          (p) =>
                            p.active !== false &&
                            p.kind === (role === "ar" ? "customer" : "supplier"),
                        )
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  ) : activeCostCenters.length > 0 ? (
                    <select
                      value={l.costCenter}
                      onChange={(e) => upd(i, { costCenter: e.target.value })}
                      aria-label="مركز التكلفة"
                      className={inputCls}
                    >
                      <option value="">بدون مركز تكلفة</option>
                      {activeCostCenters.map((cc) => (
                        <option key={cc.id} value={cc.id}>
                          {cc.code} – {cc.name}
                        </option>
                      ))}
                    </select>
                  ) : empHint && employees.length > 0 ? (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          upd(i, {
                            memo: l.memo ? l.memo : `موظف: ${e.target.value}`,
                          });
                        }
                      }}
                      className={inputCls}
                      aria-label="إشارة لموظف"
                    >
                      <option value="">ربط ملاحظة بموظف…</option>
                      {employees
                        .filter((em) => em.active)
                        .map((em) => (
                          <option key={em.id} value={em.name}>
                            {em.name}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <span className="hidden text-xs text-muted md:inline">—</span>
                  )}
                </div>
                <div className="col-span-2 md:col-span-1">
                  <input
                    type="text"
                    value={l.memo}
                    onChange={(e) => upd(i, { memo: e.target.value })}
                    placeholder="شرح السطر…"
                    aria-label="بيان السطر"
                    className={inputCls}
                  />
                </div>
                <input
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  placeholder="مدين"
                  aria-label="مدين"
                  value={l.dr}
                  onChange={(e) =>
                    upd(i, { dr: e.target.value, cr: e.target.value ? "" : l.cr })
                  }
                  className={`${inputCls} num`}
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  placeholder="دائن"
                  aria-label="دائن"
                  value={l.cr}
                  onChange={(e) =>
                    upd(i, { cr: e.target.value, dr: e.target.value ? "" : l.dr })
                  }
                  className={`${inputCls} num`}
                />
                <button
                  type="button"
                  onClick={() =>
                    lines.length > 2 &&
                    setLines((ls) => ls.filter((_, k) => k !== i))
                  }
                  disabled={lines.length <= 2}
                  aria-label="حذف السطر"
                  className="col-span-2 grid h-9 place-items-center rounded-md text-bad hover:bg-bad-soft disabled:opacity-30 md:col-span-1"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-slate-50 px-3 py-2 md:rounded-b-lg">
          <div className="flex flex-wrap gap-2">
            <Btn size="sm" onClick={() => setLines((ls) => [...ls, blank()])}>
              <Plus size={14} /> إضافة سطر
            </Btn>
            <Btn size="sm" onClick={balance} disabled={balanced}>
              <Scale size={14} /> ترصيد الفرق تلقائياً
            </Btn>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <Btn
              size="sm"
              variant={attachment ? "success" : "secondary"}
              onClick={() => fileRef.current?.click()}
            >
              <Paperclip size={13} /> {attachment ? "تم إرفاق مستند" : "إرفاق صورة/سند"}
            </Btn>
            {attachment && (
              <button
                type="button"
                onClick={() => setAttachment("")}
                className="text-xs font-bold text-bad hover:underline"
              >
                إزالة
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Tafqeet, FX Equivalent & Recurring Option */}
      <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-paper/60 px-3 py-2 text-xs">
          <div className="text-[11px] font-bold text-muted">التفقيط النصي لإجمالي القيد</div>
          <div className="mt-0.5 font-semibold text-navy-900">
            {tot.dr > 0 ? tafqeet(tot.dr, cur) : "أدخل مبالغ القيد ليظهر التفقيط تلقائياً"}
          </div>
          {cur !== company.baseCurrency && (
            <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted">
              <span>
                مدين بالأساس:{" "}
                <b className="num text-navy-900">
                  {fmtNum(tot.dr * rateNum, CURRENCIES[company.baseCurrency].dec)}
                </b>
              </span>
              <span>
                دائن بالأساس:{" "}
                <b className="num text-navy-900">
                  {fmtNum(tot.cr * rateNum, CURRENCIES[company.baseCurrency].dec)}
                </b>
              </span>
              <span>
                الفرق بالأساس:{" "}
                <b className="num text-bad">
                  {fmtNum(Math.abs(tot.diff) * rateNum, CURRENCIES[company.baseCurrency].dec)}{" "}
                  {CURRENCIES[company.baseCurrency].symbol}
                </b>
              </span>
            </div>
          )}
        </div>

        {!editingDraft && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper/60 px-3 py-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 font-bold text-navy-900">
              <input
                type="checkbox"
                checked={asRecurring}
                onChange={(e) => setAsRecurring(e.target.checked)}
                className="h-4 w-4 accent-navy-800"
              />
              <Repeat size={14} className="text-blue-mid" />
              <span>جدولة كقيد متكرر</span>
            </label>
            {asRecurring && (
              <select
                value={recFreq}
                onChange={(e) => setRecFreq(e.target.value as RecurringFrequency)}
                className="h-8 rounded-md border border-line bg-white px-2 text-xs font-bold text-navy-900"
              >
                <option value="weekly">أسبوعي</option>
                <option value="monthly">شهري</option>
                <option value="quarterly">ربع سنوي</option>
              </select>
            )}
            {asRecurring && <Badge tone="blue">التشغيل التالي: {advanceNextRunDate(date, recFreq)}</Badge>}
          </div>
        )}
      </div>
    </Modal>
  );
}
