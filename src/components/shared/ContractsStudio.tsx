"use client";

import { useMemo, useState } from "react";
import {
  Copy,
  FilePlus2,
  FileSignature,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { buildWhatsAppUrl } from "@/lib/app-prefs";
import {
  CONTRACT_SECTOR_LABELS,
  buildContractArchivePayload,
  formatContractWhatsAppText,
  getAllContractTemplates,
  loadCustomContractTemplates,
  saveCustomContractTemplates,
  type ContractTemplateDef,
} from "@/lib/contract-templates";
import { localISODate } from "@/lib/format";
import {
  archiveSectorDoc,
  type ArchiveSectorKey,
  type ArchivedPrintDocument,
} from "@/lib/print-archive";
import { ArchivedDocPreviewBody, PrintArchiveSection } from "./PrintArchiveSection";

interface ContractsStudioProps {
  /** Lock to a specific sector (when embedded inside a sector ops page) or allow browsing all sectors (in Settings). */
  sectorFilter?: ArchiveSectorKey;
  compact?: boolean;
}

const ALL_SECTORS: ArchiveSectorKey[] = [
  "auto",
  "furniture",
  "tech",
  "fashion",
  "services",
  "stations",
  "agri",
  "retail",
  "construction",
  "health",
];

export function ContractsStudio({ sectorFilter, compact = false }: ContractsStudioProps) {
  const { activeCompanyId, company, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [tplTick, setTplTick] = useState(0);
  const allTemplates = useMemo(() => {
    void tplTick;
    return getAllContractTemplates(activeCompanyId);
  }, [activeCompanyId, tplTick]);

  const [activeSector, setActiveSector] = useState<ArchiveSectorKey | "all">(
    sectorFilter ?? "all",
  );
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>(() => {
    const initial = sectorFilter
      ? allTemplates.find((t) => t.sector === sectorFilter)
      : allTemplates[0];
    return initial?.id ?? "";
  });

  // Form state for filling out selected contract
  const [subjectName, setSubjectName] = useState("");
  const [subjectPhone, setSubjectPhone] = useState("");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [extraClause, setExtraClause] = useState("");
  const [previewDoc, setPreviewDoc] = useState<ArchivedPrintDocument | null>(null);

  // Create custom template modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newSector, setNewSector] = useState<ArchiveSectorKey>(sectorFilter ?? "services");
  const [newFieldsText, setNewFieldsText] = useState("وصف البند\nالمدة أو الكمية\nطريقة السداد");
  const [newClausesText, setNewClausesText] = useState(
    "يقر الطرفان بصحة البيانات الواردة في هذا المستند.\nتُعتمد النسخة الموقعة والمختومة كمرجع رسمي.",
  );

  const visibleTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTemplates.filter((t) => {
      if (sectorFilter && t.sector !== sectorFilter) return false;
      if (!sectorFilter && activeSector !== "all" && t.sector !== activeSector) return false;
      if (!q) return true;
      return `${t.title} ${t.subtitle} ${t.sectorLabel} ${t.category}`.toLowerCase().includes(q);
    });
  }, [allTemplates, sectorFilter, activeSector, search]);

  const selectedTpl: ContractTemplateDef | null =
    visibleTemplates.find((t) => t.id === selectedId) ?? visibleTemplates[0] ?? null;

  const handleSelectTemplate = (tpl: ContractTemplateDef) => {
    setSelectedId(tpl.id);
    setFieldValues({});
    setExtraClause("");
  };

  const handleIssueAndArchive = () => {
    if (!selectedTpl) return;
    if (!subjectName.trim()) {
      toast("warn", "أدخل اسم العميل أو الطرف الثاني أولاً.");
      return;
    }
    const amtNum = Number(amount) || 0;
    const payload = buildContractArchivePayload(selectedTpl, fieldValues, {
      totalFormatted: amtNum > 0 ? money(amtNum) : undefined,
      notes,
      extraClauses: extraClause.trim() ? [extraClause.trim()] : [],
    });
    const doc = archiveSectorDoc(activeCompanyId, {
      companyName: company.name,
      date: today,
      subjectName: subjectName.trim(),
      data: payload,
    });
    setPreviewDoc(doc);
    toast("success", `تم إصدار وحفظ «${selectedTpl.title}» برقم ${doc.refNo}.`);
  };

  const handleCopyWhatsApp = async (doc: ArchivedPrintDocument) => {
    if (doc.payload.kind !== "sector_doc") return;
    const text = formatContractWhatsAppText({
      companyName: doc.companyName,
      refNo: doc.refNo,
      date: doc.date,
      subjectName: doc.subjectName,
      payload: doc.payload.data,
    });
    try {
      await navigator.clipboard.writeText(text);
      toast("success", "تم نسخ نص المستند لواتساب.");
    } catch {
      toast("warn", "تعذّر النسخ التلقائي — يمكنك استخدام زر إرسال واتساب.");
    }
  };

  const handleSendWhatsApp = (doc: ArchivedPrintDocument) => {
    if (doc.payload.kind !== "sector_doc") return;
    const text = formatContractWhatsAppText({
      companyName: doc.companyName,
      refNo: doc.refNo,
      date: doc.date,
      subjectName: doc.subjectName,
      payload: doc.payload.data,
    });
    const url = buildWhatsAppUrl(subjectPhone, text);
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
  };

  const handleSaveCustomTemplate = () => {
    if (!newTitle.trim()) {
      toast("warn", "أدخل عنوان القالب الجديد.");
      return;
    }
    const fields = newFieldsText
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 8)
      .map((label, idx) => ({
        key: `custom_${idx + 1}`,
        label,
        placeholder: `أدخل ${label}...`,
      }));
    const clauses = newClausesText
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 10);

    const created: ContractTemplateDef = {
      id: `custom_tpl_${Date.now().toString(36)}`,
      sector: newSector,
      sectorLabel: CONTRACT_SECTOR_LABELS[newSector],
      title: newTitle.trim(),
      subtitle: newSubtitle.trim() || "قالب رسمي مخصص للمنشأة",
      category: "عقد رسمي",
      partyRightLabel: "الطرف الأول (المنشأة)",
      partyLeftLabel: "الطرف الثاني (العميل)",
      fields: fields.length > 0 ? fields : [{ key: "desc", label: "التفاصيل", placeholder: "أدخل التفاصيل..." }],
      clauses,
      totalLabel: "القيمة المعتمدة",
      signatureRight: "توقيع وختم المنشأة",
      signatureLeft: "توقيع العميل / الطرف الثاني",
      isCustom: true,
    };

    const existing = loadCustomContractTemplates(activeCompanyId);
    saveCustomContractTemplates(activeCompanyId, [created, ...existing]);
    setTplTick((n) => n + 1);
    setSelectedId(created.id);
    if (!sectorFilter) setActiveSector(newSector);
    setCreateOpen(false);
    setNewTitle("");
    setNewSubtitle("");
    toast("success", `تم إنشاء وحفظ القالب المخصص «${created.title}».`);
  };

  const handleDeleteCustomTemplate = (id: string) => {
    const next = loadCustomContractTemplates(activeCompanyId).filter((t) => t.id !== id);
    saveCustomContractTemplates(activeCompanyId, next);
    setTplTick((n) => n + 1);
    toast("info", "تم حذف القالب المخصص.");
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <FileSignature size={18} className="text-accent" />
            {sectorFilter
              ? `العقود والشهادات التخصصية — ${CONTRACT_SECTOR_LABELS[sectorFilter]}`
              : "استوديو العقود والشهادات الرسمية القابلة للطباعة"}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {visibleTemplates.length} قالب جاهز ببنود قانونية وتوقيعين · حفظ تلقائي في الأرشيف · طباعة A4 ومشاركة واتساب
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث عن عقد أو شهادة..."
              className={`${inputCls} h-9 pr-8 text-xs`}
            />
          </div>
          <Btn size="sm" variant="primary" onClick={() => setCreateOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus size={14} /> قالب مخصص جديد
          </Btn>
        </div>
      </div>

      {/* Sector Filter Bar (when showing all sectors) */}
      {!sectorFilter && (
        <div className="flex flex-wrap gap-1.5 border-b border-line pb-3">
          <button
            type="button"
            onClick={() => setActiveSector("all")}
            className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              activeSector === "all"
                ? "bg-accent text-white"
                : "text-sub hover:bg-surface-2 hover:text-ink"
            }`}
          >
            كل القطاعات ({allTemplates.length})
          </button>
          {ALL_SECTORS.map((key) => {
            const count = allTemplates.filter((t) => t.sector === key).length;
            if (count === 0) return null;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveSector(key)}
                className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  activeSector === key
                    ? "bg-accent text-white"
                    : "text-sub hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {CONTRACT_SECTOR_LABELS[key]} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Main Split: Template List | Fill & Issue Form */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left / Start: Template Catalog */}
        <div className="space-y-2 lg:col-span-5">
          {visibleTemplates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
              لا توجد قوالب مطابقة لبحثك. يمكنك إنشاء قالب جديد بالزر أعلاه.
            </div>
          ) : (
            <div className="max-h-[460px] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface">
              {visibleTemplates.map((tpl) => {
                const isSelected = selectedTpl?.id === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`flex items-start justify-between gap-2 p-3 transition-colors ${
                      isSelected ? "bg-blue-soft/65" : "hover:bg-surface-2/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectTemplate(tpl)}
                      className="min-w-0 flex-1 text-start"
                    >
                      <div className="text-xs font-extrabold text-ink">{tpl.title}</div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {tpl.category} · {tpl.sectorLabel} · {tpl.clauses.length} بنود
                        {tpl.isCustom ? " · مخصص" : ""}
                      </div>
                    </button>
                    {tpl.isCustom && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomTemplate(tpl.id)}
                        title="حذف القالب المخصص"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-bad-soft hover:text-bad"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right / End: Active Contract Form */}
        <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 lg:col-span-7">
          {!selectedTpl ? (
            <div className="py-12 text-center text-xs text-muted">اختر قالباً من القائمة لبدء تعبئته وطباعته.</div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-ink">{selectedTpl.title}</h3>
                  <p className="mt-0.5 text-xs text-muted">
                    {selectedTpl.subtitle} · {selectedTpl.category}
                  </p>
                </div>
                <div className="text-left text-[11px] text-muted tabular-nums">
                  {today}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={`${selectedTpl.partyLeftLabel} *`}>
                  <input
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    placeholder="الاسم الكامل أو اسم الشركة..."
                    className={inputCls}
                  />
                </Field>
                <Field label="رقم الهاتف (لواتساب)">
                  <input
                    value={subjectPhone}
                    onChange={(e) => setSubjectPhone(e.target.value)}
                    placeholder="777XXXXXX"
                    dir="ltr"
                    className={`${inputCls} text-right`}
                  />
                </Field>

                {selectedTpl.fields.map((f) => (
                  <Field key={f.key} label={f.label}>
                    <input
                      value={fieldValues[f.key] ?? ""}
                      onChange={(e) =>
                        setFieldValues((cur) => ({ ...cur, [f.key]: e.target.value }))
                      }
                      placeholder={f.placeholder}
                      className={inputCls}
                    />
                  </Field>
                ))}

                {selectedTpl.totalLabel && (
                  <Field label={selectedTpl.totalLabel}>
                    <input
                      type="number"
                      min="0"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0"
                      className={`${inputCls} num tabular-nums font-bold`}
                    />
                  </Field>
                )}

                <Field label="بند شرط إضافي (اختياري)" className="sm:col-span-2">
                  <input
                    value={extraClause}
                    onChange={(e) => setExtraClause(e.target.value)}
                    placeholder="يُضاف تلقائياً لقائمة البنود والشروط في النسخة المطبوعة..."
                    className={inputCls}
                  />
                </Field>

                <Field label="ملاحظات إضافية" className="sm:col-span-2">
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="أي إيضاحات أو تفاصيل تسليم..."
                    className={inputCls}
                  />
                </Field>
              </div>

              {/* Clauses preview */}
              {selectedTpl.clauses.length > 0 && (
                <div className="border-t border-line pt-3">
                  <div className="mb-1.5 text-[11px] font-extrabold text-ink">
                    البنود القانونية المضمنة تلقائياً ({selectedTpl.clauses.length})
                  </div>
                  <ol className="list-decimal space-y-1 pr-4 text-[11px] leading-relaxed text-sub">
                    {selectedTpl.clauses.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ol>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
                <Btn variant="primary" onClick={handleIssueAndArchive} className="whitespace-nowrap shrink-0">
                  <FilePlus2 size={15} /> إصدار وأرشفة ومعاينة الطباعة
                </Btn>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Unified Print Archive when rendered standalone in Settings */}
      {!compact && (
        <PrintArchiveSection
          companyId={activeCompanyId}
          allowedKinds={["sector_doc"]}
          sectorFilter={sectorFilter}
          title="أرشيف العقود والشهادات المصدرة (إعادة طباعة)"
          emptyHint="لا توجد عقود أو شهادات مصدرة بعد — اختر قالباً وأصدر أول مستند رسمي ليُحفظ هنا."
        />
      )}

      {/* Preview / Print / WhatsApp Modal */}
      {previewDoc && (
        <Modal
          onClose={() => setPreviewDoc(null)}
          size="lg"
          title={`${previewDoc.payload.kind === "sector_doc" ? previewDoc.payload.data.docTitle : "مستند رسمي"} — ${previewDoc.refNo}`}
          footer={
            <>
              <Btn onClick={() => setPreviewDoc(null)}>إغلاق</Btn>
              <Btn onClick={() => handleCopyWhatsApp(previewDoc)}>
                <Copy size={14} /> نسخ النص
              </Btn>
              <Btn onClick={() => handleSendWhatsApp(previewDoc)}>
                <Send size={14} /> واتساب
              </Btn>
              <Btn variant="primary" onClick={() => printModal(false)}>
                <Printer size={14} /> طباعة A4 / PDF
              </Btn>
            </>
          }
        >
          <ArchivedDocPreviewBody doc={previewDoc} />
        </Modal>
      )}

      {/* Create Custom Contract Template Modal */}
      {createOpen && (
        <Modal
          onClose={() => setCreateOpen(false)}
          size="md"
          title="إنشاء قالب عقد أو شهادة مخصصة"
          footer={
            <>
              <Btn onClick={() => setCreateOpen(false)}>إلغاء</Btn>
              <Btn variant="primary" onClick={handleSaveCustomTemplate}>
                <Plus size={14} /> حفظ القالب
              </Btn>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="عنوان المستند *" className="sm:col-span-2">
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثال: عقد صيانة دورية لمصاعد..."
                  className={inputCls}
                />
              </Field>
              <Field label="القطاع المرتبط">
                <select
                  value={newSector}
                  onChange={(e) => setNewSector(e.target.value as ArchiveSectorKey)}
                  className={inputCls}
                >
                  {ALL_SECTORS.map((s) => (
                    <option key={s} value={s}>{CONTRACT_SECTOR_LABELS[s]}</option>
                  ))}
                </select>
              </Field>
              <Field label="وصف مختصر">
                <input
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="مستند معتمد..."
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="الحقول المطلوبة (حقل في كل سطر)">
              <textarea
                rows={4}
                value={newFieldsText}
                onChange={(e) => setNewFieldsText(e.target.value)}
                className={`${inputCls} min-h-[88px] py-2`}
              />
            </Field>
            <Field label="البنود والشروط القانونية (بند في كل سطر)">
              <textarea
                rows={4}
                value={newClausesText}
                onChange={(e) => setNewClausesText(e.target.value)}
                className={`${inputCls} min-h-[96px] py-2`}
              />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
