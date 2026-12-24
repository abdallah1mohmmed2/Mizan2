"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Bookmark,
  CheckCheck,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Filter,
  Paperclip,
  Play,
  Plus,
  Printer,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { Badge, Btn, Modal, inputCls } from "../ui/ui";
import { entryTotalBase, TYPE_LABEL } from "@/lib/accounting";
import {
  CUR_CODES,
  CURRENCIES,
  fmtDate,
  localISODate,
  type CurCode,
} from "@/lib/format";
import {
  ALL_MONTHS,
  advanceNextRunDate,
  filterJournalEntries,
  getDueRecurringRules,
  loadJournalTemplates,
  loadRecurringRules,
  parseJournalCsv,
  saveJournalTemplates,
  saveRecurringRules,
  summarizeJournalEntries,
  type JournalTemplate,
  type RecurringJournalRule,
} from "@/lib/journal-utils";
import type { EntryType, JEntry } from "@/lib/demo-data";

const PAGE_SIZE = 20;

export function JournalList() {
  const {
    entries,
    accounts,
    rates,
    money,
    openModal,
    submitEntry,
    deleteDraft,
    postDraftsBatch,
    company,
    activeCompanyId,
    toast,
  } = useApp();

  const today = useMemo(() => localISODate(), []);
  const isViewer = company.role === "مراقب";

  // Filters
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | EntryType>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "posted" | "draft" | "reversed">("ALL");
  const [curFilter, setCurFilter] = useState<"ALL" | CurCode>("ALL");
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(true);

  // Pagination & Bulk Draft Selection
  const filterKey = `${search}|${typeFilter}|${statusFilter}|${curFilter}|${monthFilter}|${from}|${to}`;
  const [pageState, setPageState] = useState<{ key: string; count: number }>({
    key: filterKey,
    count: PAGE_SIZE,
  });
  const visibleCount = pageState.key === filterKey ? pageState.count : PAGE_SIZE;
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);

  // Tool Modals
  const [deleteTarget, setDeleteTarget] = useState<JEntry | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templates, setTemplates] = useState<JournalTemplate[]>(() =>
    loadJournalTemplates(activeCompanyId),
  );
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [recurringRules, setRecurringRules] = useState<RecurringJournalRule[]>(() =>
    loadRecurringRules(activeCompanyId),
  );
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvMode, setCsvMode] = useState<"draft" | "post">("draft");
  const csvFileRef = useRef<HTMLInputElement>(null);

  const dueRules = useMemo(
    () => getDueRecurringRules(recurringRules, today),
    [recurringRules, today],
  );

  const entryTypes = useMemo(() => {
    const set = new Set<EntryType>(entries.map((e) => e.type));
    return Array.from(set).map((t) => ({ value: t, label: TYPE_LABEL[t] ?? t }));
  }, [entries]);

  const filtered = useMemo(
    () =>
      filterJournalEntries(entries, {
        search,
        type: typeFilter,
        status: statusFilter,
        currency: curFilter,
        month: monthFilter,
        from,
        to,
      }),
    [entries, search, typeFilter, statusFilter, curFilter, monthFilter, from, to],
  );

  const summary = useMemo(() => summarizeJournalEntries(filtered), [filtered]);
  const visibleRows = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );
  const hasMore = visibleRows.length < filtered.length;

  const visibleDraftIds = useMemo(
    () => visibleRows.filter((e) => e.status === "draft").map((e) => e.id),
    [visibleRows],
  );
  const activeSelectedIds = useMemo(
    () =>
      selectedDraftIds.filter((id) =>
        entries.some((e) => e.id === id && e.status === "draft"),
      ),
    [selectedDraftIds, entries],
  );

  const parsedCsv = useMemo(
    () =>
      csvText.trim()
        ? parseJournalCsv(csvText, accounts, company.baseCurrency, rates)
        : null,
    [csvText, accounts, company.baseCurrency, rates],
  );

  const clearFilters = () => {
    setSearch("");
    setTypeFilter("ALL");
    setStatusFilter("ALL");
    setCurFilter("ALL");
    setMonthFilter("ALL");
    setFrom("");
    setTo("");
  };

  const toggleDraftSelect = (id: string) => {
    setSelectedDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllDrafts = () => {
    if (visibleDraftIds.length === 0) return;
    const allChecked = visibleDraftIds.every((id) => activeSelectedIds.includes(id));
    if (allChecked) {
      setSelectedDraftIds((prev) => prev.filter((id) => !visibleDraftIds.includes(id)));
    } else {
      setSelectedDraftIds((prev) => Array.from(new Set([...prev, ...visibleDraftIds])));
    }
  };

  const handleBulkPost = () => {
    if (isViewer) {
      toast("warn", "صلاحية غير كافية", "دور «مراقب» لا يسمح بالترحيل المباشر.");
      return;
    }
    const res = postDraftsBatch(activeSelectedIds);
    setSelectedDraftIds([]);
    if (res.posted > 0) {
      toast(
        "success",
        `تم ترحيل ${res.posted} مسودة بنجاح`,
        res.failed > 0 ? `تعذر ترحيل ${res.failed} مسودة (تحقق من التوازن أو إغلاق الفترة).` : undefined,
      );
    } else {
      toast("error", "تعذر ترحيل المسودات المحددة");
    }
  };

  const handleDeleteDraft = () => {
    if (!deleteTarget) return;
    const res = deleteDraft(deleteTarget.id);
    if (res.ok) {
      toast("success", "تم حذف المسودة", `تم حذف ${deleteTarget.no}.`);
      setSelectedDraftIds((prev) => prev.filter((id) => id !== deleteTarget.id));
    } else {
      toast("error", "تعذر حذف المسودة", res.error);
    }
    setDeleteTarget(null);
  };

  const handleExportCsv = () => {
    const header = ["التاريخ", "رقم القيد", "النوع", "البيان", "المرجع", "العملة", "المبلغ (أساس)", "الحالة", "المستخدم"];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const body = filtered.map((e) =>
      [
        e.date,
        e.no,
        TYPE_LABEL[e.type] ?? e.type,
        e.desc,
        e.refNo ?? "",
        e.cur,
        entryTotalBase(e),
        e.reversedBy ? "معكوس" : e.status === "posted" ? "مرحّل" : "مسودة",
        e.user,
      ]
        .map(esc)
        .join(","),
    );
    const csv = "\uFEFF" + [header.map(esc).join(","), ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `journal-entries-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsvSample = () => {
    const sample = [
      "date,ref,desc,acc,dr,cr,memo,cur,rate",
      `${today},IMP-01,سداد إيجار المقر,5201,100000,0,إيجار الشهر,${company.baseCurrency},1`,
      `${today},IMP-01,سداد إيجار المقر,1111,0,100000,نقداً من الصندوق,${company.baseCurrency},1`,
    ].join("\n");
    const blob = new Blob(["\uFEFF" + sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "journal-import-sample.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = () => {
    if (!parsedCsv || parsedCsv.groups.length === 0) {
      toast("warn", "لا توجد قيود صالحة للاستيراد");
      return;
    }
    const mode = isViewer ? "draft" : csvMode;
    let okCount = 0;
    let failCount = 0;
    for (const g of parsedCsv.groups) {
      const r = submitEntry(
        {
          date: g.date,
          desc: g.desc,
          type: "manual",
          cur: g.cur,
          rate: g.rate,
          lines: g.lines,
          auto: false,
          refNo: g.refNo,
        },
        mode,
      );
      if (r.ok) okCount++;
      else failCount++;
    }
    toast(
      okCount > 0 ? "success" : "error",
      `تم استيراد ${okCount} قيد (${mode === "post" ? "مرحّل" : "مسودة"})`,
      failCount > 0 ? `فشل استيراد ${failCount} قيد.` : undefined,
    );
    if (okCount > 0) {
      setCsvText("");
      setCsvOpen(false);
    }
  };

  const handleRunDueRecurring = (ruleId?: string) => {
    const targets = ruleId
      ? recurringRules.filter((r) => r.id === ruleId)
      : dueRules;
    let created = 0;
    const updatedRules = [...recurringRules];
    for (const r of targets) {
      const res = submitEntry(
        {
          date: r.nextRunDate <= today ? r.nextRunDate : today,
          desc: `${r.desc} (قيد متكرر)`,
          type: "manual",
          cur: r.cur,
          rate: r.rate,
          lines: r.lines,
          auto: true,
        },
        isViewer ? "draft" : "post",
      );
      if (res.ok) {
        created++;
        const idx = updatedRules.findIndex((x) => x.id === r.id);
        if (idx >= 0) {
          updatedRules[idx] = {
            ...updatedRules[idx],
            lastRunDate: today,
            nextRunDate: advanceNextRunDate(updatedRules[idx].nextRunDate, updatedRules[idx].frequency),
          };
        }
      }
    }
    saveRecurringRules(activeCompanyId, updatedRules);
    setRecurringRules(updatedRules);
    toast(
      created > 0 ? "success" : "warn",
      created > 0 ? `تم توليد ${created} قيد متكرر بنجاح` : "لم يتم توليد أي قيد",
    );
  };

  const deleteTemplate = (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    saveJournalTemplates(activeCompanyId, next);
  };

  const deleteRecurringRule = (id: string) => {
    const next = recurringRules.filter((r) => r.id !== id);
    setRecurringRules(next);
    saveRecurringRules(activeCompanyId, next);
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-3 pb-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — سجل القيود اليومية والمركبة</div>
        <div className="text-xs">
          عدد القيود: {summary.count} • إجمالي الفترة: {money(summary.totalBase)} • {from || to ? `${from ? fmtDate(from) : "البداية"} ← ${to ? fmtDate(to) : "اليوم"}` : "جميع الفترات"}
        </div>
      </div>

      {/* Header & Action Toolbar */}
      <header className="no-print rounded-xl border border-line bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <nav className="mb-0.5 text-xs text-muted">
              المحاسبة العامة / <span className="font-bold text-navy-800">القيود اليومية</span>
            </nav>
            <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">
              القيود اليومية والمركبة
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Btn
              size="sm"
              onClick={() => {
                setTemplates(loadJournalTemplates(activeCompanyId));
                setTemplatesOpen(true);
              }}
            >
              <Bookmark size={14} /> القوالب
            </Btn>
            <Btn
              size="sm"
              onClick={() => {
                setRecurringRules(loadRecurringRules(activeCompanyId));
                setRecurringOpen(true);
              }}
            >
              <Repeat size={14} /> المتكررة
              {dueRules.length > 0 && (
                <span className="rounded-full bg-bad-btn px-1.5 text-[10px] font-bold text-white">
                  {dueRules.length}
                </span>
              )}
            </Btn>
            <Btn size="sm" onClick={() => setCsvOpen(true)}>
              <Upload size={14} /> استيراد CSV
            </Btn>
            <Btn size="sm" onClick={handleExportCsv}>
              <Download size={14} /> تصدير
            </Btn>
            <Btn size="sm" onClick={() => window.print()}>
              <Printer size={14} /> طباعة
            </Btn>
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => openModal({ kind: "simple-entry" })}
            >
              <ArrowLeftRight size={14} /> قيد بسيط
            </Btn>
            <Btn
              size="sm"
              variant="primary"
              onClick={() => openModal({ kind: "journal" })}
            >
              <Plus size={15} /> قيد مركب جديد
            </Btn>
          </div>
        </div>
      </header>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">عدد القيود</div>
          <div className="num mt-0.5 text-base font-extrabold text-navy-900">
            {summary.count}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">مرحّلة</div>
          <div className="num mt-0.5 text-base font-extrabold text-ok">
            {summary.postedCount}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">مسودات معلّقة</div>
          <div className="num mt-0.5 text-base font-extrabold text-warn">
            {summary.draftCount}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">معكوسة</div>
          <div className="num mt-0.5 text-base font-extrabold text-bad">
            {summary.reversedCount}
          </div>
        </div>
      </div>

      {/* Filters Panel */}
      <section className="no-print rounded-xl border border-line bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث برقم القيد، البيان، المرجع، الحساب، أو شرح السطر…"
              className="h-9 w-full rounded-lg border border-line bg-paper pe-8 ps-9 text-xs text-ink outline-none focus:border-blue-mid focus:bg-white sm:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute end-2 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <Btn
            size="sm"
            variant={filtersOpen ? "primary" : "secondary"}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <Filter size={14} /> الفلاتر
          </Btn>
          {(typeFilter !== "ALL" ||
            statusFilter !== "ALL" ||
            curFilter !== "ALL" ||
            monthFilter !== "ALL" ||
            from ||
            to ||
            search) && (
            <Btn size="sm" variant="ghost" onClick={clearFilters}>
              مسح الكل
            </Btn>
          )}
        </div>

        {filtersOpen && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-line pt-3 sm:grid-cols-3 lg:grid-cols-6">
            <label className="text-[11px] font-bold text-muted">
              النوع
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as "ALL" | EntryType)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              >
                <option value="ALL">كل الأنواع</option>
                {entryTypes.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-bold text-muted">
              الحالة
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "ALL" | "posted" | "draft" | "reversed")
                }
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              >
                <option value="ALL">الكل</option>
                <option value="posted">مرحّل</option>
                <option value="draft">مسودة</option>
                <option value="reversed">معكوس</option>
              </select>
            </label>
            <label className="text-[11px] font-bold text-muted">
              العملة
              <select
                value={curFilter}
                onChange={(e) => setCurFilter(e.target.value as "ALL" | CurCode)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              >
                <option value="ALL">كل العملات</option>
                {CUR_CODES.map((c) => (
                  <option key={c} value={c}>
                    {CURRENCIES[c].name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-bold text-muted">
              الشهر
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              >
                <option value="ALL">كل الشهور (1–12)</option>
                {ALL_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-bold text-muted">
              من تاريخ
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              />
            </label>
            <label className="text-[11px] font-bold text-muted">
              إلى تاريخ
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              />
            </label>
          </div>
        )}
      </section>

      {/* Bulk Draft Posting Bar */}
      {activeSelectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ok/30 bg-ok-soft px-4 py-2.5 text-xs">
          <span className="font-bold text-ok">
            تم تحديد {activeSelectedIds.length} مسودة للترحيل الجماعي
          </span>
          <div className="flex items-center gap-2">
            <Btn size="sm" variant="secondary" onClick={() => setSelectedDraftIds([])}>
              إلغاء التحديد
            </Btn>
            <Btn size="sm" variant="success" disabled={isViewer} onClick={handleBulkPost}>
              <CheckCheck size={14} /> ترحيل المحدد الآن
            </Btn>
          </div>
        </div>
      )}

      {/* Main Table & Mobile Cards */}
      <section className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        {/* Mobile stacked cards */}
        <div className="divide-y divide-line md:hidden">
          {visibleRows.map((e) => {
            const isDraft = e.status === "draft";
            const canReverse =
              e.status === "posted" && !e.reversedBy && e.type !== "reversal" && e.type !== "opening";
            return (
              <div
                key={e.id}
                onClick={() => openModal({ kind: "entry", id: e.id })}
                className="space-y-2 p-3.5 text-xs active:bg-navy-50/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2" onClick={(ev) => ev.stopPropagation()}>
                    {isDraft && (
                      <input
                        type="checkbox"
                        aria-label={`تحديد المسودة ${e.no}`}
                        checked={activeSelectedIds.includes(e.id)}
                        onChange={() => toggleDraftSelect(e.id)}
                        className="h-4 w-4 accent-navy-800"
                      />
                    )}
                    <span className="font-mono font-bold text-blue-mid" dir="ltr">{e.no}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge tone="navy">{TYPE_LABEL[e.type]}</Badge>
                    {e.reversedBy ? (
                      <Badge tone="red">معكوس</Badge>
                    ) : isDraft ? (
                      <Badge tone="amber">مسودة</Badge>
                    ) : (
                      <Badge tone="green">مرحّل</Badge>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-1.5 font-semibold text-navy-900">
                  <span className="flex-1">{e.desc}</span>
                  {e.attachment && <Paperclip size={13} className="mt-0.5 shrink-0 text-blue-mid" />}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                  <span>{fmtDate(e.date)} • {e.user}{e.refNo ? ` • مرجع: ${e.refNo}` : ""}</span>
                  <span className="num text-xs font-extrabold text-navy-900">{money(entryTotalBase(e))}</span>
                </div>
                <div className="flex items-center justify-end gap-1 pt-1" onClick={(ev) => ev.stopPropagation()}>
                  <button type="button" onClick={() => openModal({ kind: "entry", id: e.id })} aria-label="عرض القيد" className="rounded border border-line p-1.5 text-navy-800"><Eye size={14} /></button>
                  <button type="button" onClick={() => openModal({ kind: "journal", duplicateFromId: e.id })} aria-label="تكرار القيد" className="rounded border border-line p-1.5 text-navy-800"><Copy size={14} /></button>
                  {isDraft && (
                    <>
                      <button type="button" onClick={() => openModal({ kind: "journal", editId: e.id })} aria-label="تعديل المسودة" className="rounded border border-line p-1.5 text-warn"><Edit3 size={14} /></button>
                      <button type="button" onClick={() => setDeleteTarget(e)} aria-label="حذف المسودة" className="rounded border border-line p-1.5 text-bad"><Trash2 size={14} /></button>
                    </>
                  )}
                  {canReverse && (
                    <button type="button" onClick={() => openModal({ kind: "entry", id: e.id })} aria-label="عكس القيد" className="rounded border border-line p-1.5 text-bad"><RotateCcw size={14} /></button>
                  )}
                </div>
              </div>
            );
          })}
          {visibleRows.length === 0 && (
            <div className="px-4 py-12 text-center text-sm text-muted">لا توجد قيود مطابقة للبحث أو الفلتر الحالي.</div>
          )}
        </div>

        <div className="hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[780px] text-right text-sm">
            <thead className="bg-navy-50 text-xs font-bold text-navy-800">
              <tr>
                <th className="w-9 px-3 py-2.5 text-center">
                  <input
                    type="checkbox"
                    aria-label="تحديد كل المسودات الظاهرة"
                    disabled={visibleDraftIds.length === 0}
                    checked={
                      visibleDraftIds.length > 0 &&
                      visibleDraftIds.every((id) => activeSelectedIds.includes(id))
                    }
                    onChange={toggleSelectAllDrafts}
                    className="h-4 w-4 accent-navy-800 disabled:opacity-30"
                  />
                </th>
                <th className="px-3 py-2.5">التاريخ</th>
                <th className="px-3 py-2.5">الرقم</th>
                <th className="px-3 py-2.5">النوع</th>
                <th className="px-3 py-2.5">البيان والمرجع</th>
                <th className="px-3 py-2.5 text-end">
                  المبلغ ({CURRENCIES[company.baseCurrency].symbol})
                </th>
                <th className="px-3 py-2.5 text-center">الحالة</th>
                <th className="px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleRows.map((e) => {
                const isDraft = e.status === "draft";
                const canReverse =
                  e.status === "posted" && !e.reversedBy && e.type !== "reversal" && e.type !== "opening";
                return (
                  <tr
                    key={e.id}
                    onClick={() => openModal({ kind: "entry", id: e.id })}
                    className="cursor-pointer transition-colors hover:bg-surface-2/50"
                  >
                    <td
                      className="px-3 py-2.5 text-center"
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      {isDraft ? (
                        <input
                          type="checkbox"
                          aria-label={`تحديد المسودة ${e.no}`}
                          checked={activeSelectedIds.includes(e.id)}
                          onChange={() => toggleDraftSelect(e.id)}
                          className="h-4 w-4 accent-navy-800"
                        />
                      ) : (
                        <span className="text-muted/30">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                      {fmtDate(e.date)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-bold text-blue-mid" dir="ltr">
                      {e.no}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Badge tone="navy">{TYPE_LABEL[e.type]}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-ink">{e.desc}</span>
                        {e.attachment && (
                          <Paperclip size={13} className="shrink-0 text-blue-mid" aria-label="يوجد مرفق" />
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-2 text-[10px] text-muted">
                        <span>{e.user}</span>
                        {e.refNo && <span className="font-mono">مرجع: {e.refNo}</span>}
                        {e.cur !== company.baseCurrency && (
                          <Badge tone="gray">{CURRENCIES[e.cur].symbol}</Badge>
                        )}
                      </div>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end text-xs font-bold text-navy-900">
                      {money(entryTotalBase(e))}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-center">
                      {e.reversedBy ? (
                        <Badge tone="red">معكوس</Badge>
                      ) : isDraft ? (
                        <Badge tone="amber">مسودة</Badge>
                      ) : (
                        <Badge tone="green">مرحّل</Badge>
                      )}
                    </td>
                    <td
                      className="whitespace-nowrap px-2 py-2"
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          title="عرض / طباعة"
                          aria-label="عرض القيد"
                          onClick={() => openModal({ kind: "entry", id: e.id })}
                          className="rounded-md p-1.5 text-navy-800 hover:bg-blue-soft hover:text-blue-mid"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          title="تكرار القيد"
                          aria-label="تكرار القيد"
                          onClick={() => openModal({ kind: "journal", duplicateFromId: e.id })}
                          className="rounded-md p-1.5 text-navy-800 hover:bg-surface-3"
                        >
                          <Copy size={14} />
                        </button>
                        {isDraft && (
                          <>
                            <button
                              type="button"
                              title="تعديل المسودة"
                              aria-label="تعديل المسودة"
                              onClick={() => openModal({ kind: "journal", editId: e.id })}
                              className="rounded-md p-1.5 text-warn hover:bg-warn-soft"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              title="حذف المسودة"
                              aria-label="حذف المسودة"
                              onClick={() => setDeleteTarget(e)}
                              className="rounded-md p-1.5 text-bad hover:bg-bad-soft"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                        {canReverse && (
                          <button
                            type="button"
                            title="إنشاء قيد عكسي"
                            aria-label="عكس القيد"
                            onClick={() => openModal({ kind: "entry", id: e.id })}
                            className="rounded-md p-1.5 text-bad hover:bg-bad-soft"
                          >
                            <RotateCcw size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-muted">
                    لا توجد قيود مطابقة للبحث أو الفلتر الحالي.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {hasMore && (
          <div className="flex justify-center border-t border-line bg-paper/40 p-3">
            <Btn
              size="sm"
              onClick={() =>
                setPageState({
                  key: filterKey,
                  count: visibleCount + PAGE_SIZE,
                })
              }
            >
              عرض المزيد ({filtered.length - visibleRows.length} قيد متبقٍ)
            </Btn>
          </div>
        )}
      </section>

      {/* Totals Footer (sticky on desktop, clean block below table on mobile) */}
      <footer className="rounded-xl border border-line bg-white/95 px-4 py-2.5 shadow-sm lg:sticky lg:bottom-2 lg:z-20 lg:shadow-lg lg:backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-bold text-navy-900">
              إجمالي الفترة ({summary.count} قيد):{" "}
              <b className="num text-blue-mid">{money(summary.totalBase)}</b>
            </span>
            <span className="text-muted">
              مرحّلة: <b className="text-ok">{summary.postedCount}</b> · مسودات:{" "}
              <b className="text-warn">{summary.draftCount}</b> · معكوسة:{" "}
              <b className="text-bad">{summary.reversedCount}</b>
            </span>
          </div>
          <span className="text-[11px] text-muted">
            مقوّم بـ {CURRENCIES[company.baseCurrency].name}
          </span>
        </div>
      </footer>

      {/* Confirm Delete Draft Modal */}
      {deleteTarget && (
        <Modal
          title="تأكيد حذف المسودة"
          subtitle={`سيتم حذف المسودة ${deleteTarget.no} نهائياً قبل الترحيل.`}
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Btn size="sm" onClick={() => setDeleteTarget(null)}>
                إلغاء
              </Btn>
              <Btn size="sm" variant="danger" onClick={handleDeleteDraft}>
                <Trash2 size={14} /> حذف المسودة
              </Btn>
            </>
          }
        >
          <div className="rounded-lg bg-bad-soft p-3 text-xs font-semibold text-bad">
            {deleteTarget.desc} — {fmtDate(deleteTarget.date)}
          </div>
        </Modal>
      )}

      {/* Journal Templates Modal */}
      {templatesOpen && (
        <Modal
          title="قوالب القيود الجاهزة"
          subtitle="اختر قالباً لتعبئة القيد المركب بسرعة أو أضف قوالب من داخل شاشة القيد الجديد."
          size="md"
          onClose={() => setTemplatesOpen(false)}
        >
          <div className="space-y-2">
            {templates.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper/40 p-3"
              >
                <div>
                  <div className="text-sm font-bold text-navy-900">{t.name}</div>
                  <div className="text-xs text-muted">
                    {t.desc} · {t.lines.length} أسطر · {CURRENCIES[t.cur].name}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Btn
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setTemplatesOpen(false);
                      openModal({ kind: "journal", templateId: t.id });
                    }}
                  >
                    استخدام القالب
                  </Btn>
                  {!t.id.startsWith("JT-RENT") &&
                    !t.id.startsWith("JT-UTIL") &&
                    !t.id.startsWith("JT-HOSP") && (
                      <button
                        type="button"
                        onClick={() => deleteTemplate(t.id)}
                        className="rounded-md p-1.5 text-bad hover:bg-bad-soft"
                        aria-label="حذف القالب"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {/* Recurring Journal Rules Modal */}
      {recurringOpen && (
        <Modal
          title="القيود المتكررة والمجدولة"
          subtitle="قم بتوليد القيود المستحقة تلقائياً أو أضف قاعدة جديدة بتفعيل «جدولة كقيد متكرر» عند إنشاء قيد."
          size="md"
          onClose={() => setRecurringOpen(false)}
          footer={
            dueRules.length > 0 ? (
              <Btn variant="primary" size="sm" onClick={() => handleRunDueRecurring()}>
                <Play size={14} /> توليد كل المستحقة ({dueRules.length})
              </Btn>
            ) : undefined
          }
        >
          <div className="space-y-2">
            {recurringRules.length === 0 && (
              <div className="rounded-lg border border-dashed border-line p-6 text-center text-xs text-muted">
                لا توجد قواعد قيود متكررة بعد.
              </div>
            )}
            {recurringRules.map((r) => {
              const isDue = r.active && r.nextRunDate <= today;
              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper/40 p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 font-bold text-navy-900">
                      <span>{r.name}</span>
                      <Badge tone={isDue ? "red" : "blue"}>
                        {isDue ? "مستحق الآن" : `التالي: ${fmtDate(r.nextRunDate)}`}
                      </Badge>
                    </div>
                    <div className="mt-0.5 text-muted">
                      التكرار:{" "}
                      {r.frequency === "weekly"
                        ? "أسبوعي"
                        : r.frequency === "monthly"
                          ? "شهري"
                          : "ربع سنوي"}{" "}
                      · {CURRENCIES[r.cur].name}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Btn
                      size="sm"
                      variant={isDue ? "primary" : "secondary"}
                      onClick={() => handleRunDueRecurring(r.id)}
                    >
                      <Play size={13} /> تشغيل الآن
                    </Btn>
                    <button
                      type="button"
                      onClick={() => deleteRecurringRule(r.id)}
                      className="rounded-md p-1.5 text-bad hover:bg-bad-soft"
                      aria-label="حذف القاعدة"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Modal>
      )}

      {/* CSV Batch Import Modal */}
      {csvOpen && (
        <Modal
          title="استيراد قيود يومية من ملف CSV"
          subtitle="الأعمدة المطلوبة: date,ref,desc,acc,dr,cr,memo,cur,rate"
          size="lg"
          onClose={() => setCsvOpen(false)}
          footer={
            <>
              <Btn size="sm" variant="secondary" onClick={handleDownloadCsvSample}>
                <FileSpreadsheet size={14} /> تحميل نموذج CSV
              </Btn>
              <div className="flex items-center gap-2">
                <select
                  value={isViewer ? "draft" : csvMode}
                  disabled={isViewer}
                  onChange={(e) => setCsvMode(e.target.value as "draft" | "post")}
                  className="h-8 rounded-md border border-line bg-white px-2 text-xs font-bold"
                >
                  <option value="draft">حفظ كمسودات</option>
                  <option value="post">ترحيل مباشر</option>
                </select>
                <Btn
                  size="sm"
                  variant="primary"
                  disabled={!parsedCsv || parsedCsv.groups.length === 0}
                  onClick={handleImportCsv}
                >
                  استيراد ({parsedCsv?.groups.length ?? 0} قيد)
                </Btn>
              </div>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={csvFileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  f.text().then(setCsvText).catch(() => {});
                }}
              />
              <Btn size="sm" onClick={() => csvFileRef.current?.click()}>
                <Upload size={14} /> اختيار ملف CSV من الجهاز
              </Btn>
              <span className="text-muted">أو الصق محتوى CSV مباشرة أدناه:</span>
            </div>
            <textarea
              rows={6}
              dir="ltr"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={`date,ref,desc,acc,dr,cr,memo,cur,rate\n${today},IMP-01,مصاريف مكتبية,5205,5000,0,قرطاسية,${company.baseCurrency},1\n${today},IMP-01,مصاريف مكتبية,1111,0,5000,نقداً,${company.baseCurrency},1`}
              className={`${inputCls} font-mono text-xs`}
            />
            {parsedCsv && (
              <div className="space-y-2">
                <div className="rounded-lg bg-ok-soft px-3 py-2 font-bold text-ok">
                  قيود صالحة ومتوازنة جاهزة للاستيراد: {parsedCsv.groups.length}
                </div>
                {parsedCsv.errors.length > 0 && (
                  <div className="rounded-lg bg-bad-soft p-3 text-bad">
                    <div className="mb-1 font-bold">ملاحظات وأخطاء ({parsedCsv.errors.length}):</div>
                    <ul className="list-disc space-y-0.5 pe-4">
                      {parsedCsv.errors.slice(0, 8).map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
