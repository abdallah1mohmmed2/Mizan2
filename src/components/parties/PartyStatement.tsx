"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eye,
  FilePlus2,
  FileText,
  Filter,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Phone,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Modal } from "@/components/ui/ui";
import { QrCodeImg } from "@/components/inventory/BarcodeTools";
import { accName } from "@/lib/accounting";
import {
  buildWhatsAppUrl,
  loadMessageTemplates,
  renderMessageTemplate,
} from "@/lib/app-prefs";
import { pushToTrash } from "@/lib/extra-modules-store";
import {
  CUR_CODES,
  CURRENCIES,
  fmtDate,
  fmtMoney,
  localISODate,
  type CurCode,
} from "@/lib/format";
import {
  buildPartyLedger,
  getPresetRange,
  type LedgerBalanceDir,
  type LedgerDatePreset,
  type LedgerRow,
} from "@/lib/party-ledger-utils";
import { loadPartyExtras } from "@/lib/quick-forms-store";
import type { JEntry, SourceDocument } from "@/lib/demo-data";

const PAGE_SIZE = 30;

function validDate(value: string) {
  return (
    !value ||
    (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
      new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value)
  );
}

function docKindTitle(kind: SourceDocument["kind"]): string {
  switch (kind) {
    case "sale":
      return "فاتورة بيع";
    case "purchase":
      return "فاتورة شراء";
    case "salesReturn":
      return "مرتجع مبيعات";
    case "purchaseReturn":
      return "مرتجع مشتريات";
    case "receipt":
      return "سند قبض";
    case "payment":
      return "سند صرف";
    default:
      return "مستند";
  }
}

function typeBadgeTone(
  typeKey: JEntry["type"],
): "green" | "red" | "amber" | "blue" | "navy" | "gray" {
  switch (typeKey) {
    case "sales":
      return "blue";
    case "purchase":
      return "navy";
    case "receipt":
      return "green";
    case "payment":
    case "expense":
      return "amber";
    case "return":
    case "reversal":
      return "red";
    case "opening":
    case "adjustment":
      return "gray";
    default:
      return "navy";
  }
}

function dirText(dir: LedgerBalanceDir): string {
  if (dir === "debit") return "عليه";
  if (dir === "credit") return "له";
  return "متوازن";
}

function dirBadgeTone(dir: LedgerBalanceDir): "red" | "green" | "gray" {
  if (dir === "debit") return "red";
  if (dir === "credit") return "green";
  return "gray";
}

export function PartyStatement() {
  const params = useParams<{ id?: string }>();
  const searchParams = useSearchParams();
  const rawId = params?.id ?? searchParams.get("id") ?? "";
  const partyId = rawId ? decodeURIComponent(rawId) : "";
  const {
    parties,
    entries,
    company,
    activeCompanyId,
    storageReady,
    storageError,
    openModal,
    reverseEntry,
    toast,
  } = useApp();

  const party = parties.find((item) => item.id === partyId);
  const today = useMemo(() => localISODate(), []);

  // Filters & UI state
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [currency, setCurrency] = useState<"ALL" | CurCode>("ALL");
  const [preset, setPreset] = useState<LedgerDatePreset>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [includeOpening, setIncludeOpening] = useState(true);
  const filterKey = `${currency}|${from}|${to}|${includeOpening}|${search}`;
  const [pageState, setPageState] = useState<{ key: string; count: number }>({
    key: filterKey,
    count: PAGE_SIZE,
  });
  const visibleCount = pageState.key === filterKey ? pageState.count : PAGE_SIZE;

  // Menus & Modals
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const [printMode, setPrintMode] = useState<"a4" | "thermal">("a4");
  const [opsMenuOpen, setOpsMenuOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<LedgerRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LedgerRow | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  const searchInputRef = useRef<HTMLInputElement>(null);
  const printMenuRef = useRef<HTMLDivElement>(null);
  const opsMenuRef = useRef<HTMLDivElement>(null);

  const partyExtra = useMemo(() => {
    if (!party || typeof window === "undefined") return undefined;
    return loadPartyExtras(activeCompanyId)[party.id];
  }, [activeCompanyId, party]);

  const templates = useMemo(() => loadMessageTemplates(), []);

  const invalidRange =
    !validDate(from) || !validDate(to) || (!!from && !!to && from > to);

  const displayCur: CurCode =
    currency === "ALL" ? company.baseCurrency : currency;

  const ledger = useMemo(
    () =>
      buildPartyLedger(party, entries, {
        currency,
        from: invalidRange ? "" : from,
        to: invalidRange ? "" : to,
        includeOpening,
        search,
      }),
    [party, entries, currency, from, to, invalidRange, includeOpening, search],
  );

  const currencyOptions = useMemo(() => {
    const merged = new Set<CurCode>([
      company.baseCurrency,
      ...(party?.cur ? [party.cur] : []),
      ...ledger.availableCurrencies,
      ...CUR_CODES,
    ]);
    return Array.from(merged);
  }, [company.baseCurrency, party, ledger.availableCurrencies]);

  const visibleRows = useMemo(
    () => ledger.rows.slice(0, visibleCount),
    [ledger.rows, visibleCount],
  );

  const hasMore = visibleRows.length < ledger.rows.length;

  const formatBalanceText = useCallback(
    (amount: number, cur: CurCode = displayCur) => {
      if (Math.abs(amount) < 0.005) return `متوازن (${fmtMoney(0, cur)})`;
      return `${amount > 0 ? "عليه" : "له"} ${fmtMoney(Math.abs(amount), cur)}`;
    },
    [displayCur],
  );

  const triggerPrint = useCallback(
    (mode: "a4" | "thermal") => {
      if (invalidRange) return;
      setPrintMenuOpen(false);
      setPrintMode(mode);
      window.setTimeout(() => {
        window.print();
      }, 180);
    },
    [invalidRange],
  );

  // Reset print mode after print dialog closes
  useEffect(() => {
    const onAfterPrint = () => setPrintMode("a4");
    window.addEventListener("afterprint", onAfterPrint);
    return () => window.removeEventListener("afterprint", onAfterPrint);
  }, []);

  // Keyboard shortcuts: Ctrl+P (print A4), Ctrl+F (focus instant search)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 30);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        e.preventDefault();
        triggerPrint("a4");
      } else if (e.key === "Escape") {
        setPrintMenuOpen(false);
        setOpsMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triggerPrint]);

  // Click outside to close popovers
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        printMenuRef.current &&
        !printMenuRef.current.contains(target)
      ) {
        setPrintMenuOpen(false);
      }
      if (opsMenuRef.current && !opsMenuRef.current.contains(target)) {
        setOpsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const applyPreset = (p: LedgerDatePreset) => {
    setPreset(p);
    if (p === "custom") return;
    const range = getPresetRange(p, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const statementWaUrl = useMemo(() => {
    if (!party?.phone) return "";
    const tpl =
      templates.find((t) => t.docType === "statement") ?? templates[0];
    const body = tpl
      ? renderMessageTemplate(tpl.whatsapp, {
          name: party.name,
          no: party.id,
          amount: fmtMoney(Math.abs(ledger.closing), displayCur),
          balance: formatBalanceText(ledger.closing, displayCur),
          date: fmtDate(today),
          company: company.name,
        })
      : `كشف حساب ${party.name}: ${formatBalanceText(ledger.closing, displayCur)}`;
    return buildWhatsAppUrl(
      party.phone,
      body,
      partyExtra?.countryCode || "967",
    );
  }, [
    party,
    templates,
    ledger.closing,
    displayCur,
    formatBalanceText,
    today,
    company.name,
    partyExtra?.countryCode,
  ]);

  const buildRowWaUrl = useCallback(
    (row: LedgerRow) => {
      if (!party?.phone) return "";
      const moveAmount = row.debit > 0 ? row.debit : row.credit;
      const moveDir =
        row.debit > 0 ? "عليه" : row.credit > 0 ? "له" : "متوازن";
      const msg = [
        `${company.name}`,
        `السيد/ ${party.name}`,
        `${row.typeLabel} رقم: ${row.no}`,
        `التاريخ: ${fmtDate(row.date)}`,
        `المبلغ: ${fmtMoney(moveAmount, displayCur)} (${moveDir})`,
        `البيان: ${row.description}`,
        `الرصيد بعد الحركة: ${formatBalanceText(row.runningBalance, displayCur)}`,
      ].join("\n");
      return buildWhatsAppUrl(
        party.phone,
        msg,
        partyExtra?.countryCode || "967",
      );
    },
    [party, company.name, displayCur, formatBalanceText, partyExtra?.countryCode],
  );

  const handleConfirmSoftDelete = () => {
    if (!deleteTarget || !party) return;
    if (deleteTarget.isReversed) {
      toast("warn", "هذه الحركة معكوسة مسبقاً");
      setDeleteTarget(null);
      return;
    }
    const reason = deleteReason.trim() || "حذف ناعم من كشف الحساب";
    const ok = reverseEntry(deleteTarget.entryId, reason);
    if (ok) {
      pushToTrash(activeCompanyId, {
        kind: "note",
        title: `${deleteTarget.typeLabel} #${deleteTarget.no} (عكس قيد)`,
        partyName: party.name,
        amount: deleteTarget.debit > 0 ? deleteTarget.debit : deleteTarget.credit,
        cur: deleteTarget.entryCur,
        payload: {
          entryId: deleteTarget.entryId,
          no: deleteTarget.no,
          date: deleteTarget.date,
          description: deleteTarget.description,
          reason,
        },
      });
      toast(
        "success",
        "تم عكس الحركة وحفظها في سلة المحذوفات",
        `تم تسجيل قيد عكسي للمستند ${deleteTarget.no} وتوثيقه في سجل التدقيق.`,
      );
      setSelectedRow(null);
    } else {
      toast("error", "تعذر عكس الحركة", "قد تكون الحركة مسودة أو معكوسة بالفعل.");
    }
    setDeleteTarget(null);
    setDeleteReason("");
  };

  const qrPayload = useMemo(() => {
    if (!party) return "";
    return [
      `MIZAN-STMT`,
      `CO:${company.name}`,
      `ID:${party.id}`,
      `NM:${party.name}`,
      `CUR:${displayCur}`,
      `FROM:${from || "START"}`,
      `TO:${to || today}`,
      `BAL:${ledger.closing.toFixed(2)}`,
      `DIR:${ledger.closingDir}`,
    ].join("|");
  }, [party, company.name, displayCur, from, to, today, ledger.closing, ledger.closingDir]);

  if (!storageReady) {
    return (
      <div className="p-6 text-sm text-muted">جارٍ تحميل السجل المحلي…</div>
    );
  }
  if (storageError) {
    return (
      <div className="rounded-xl border border-bad/30 bg-bad-soft p-5 text-sm text-bad">
        {storageError}
      </div>
    );
  }
  if (!party) {
    return (
      <div className="mx-auto max-w-2xl space-y-3 rounded-xl border border-line bg-white p-6">
        <h1 className="text-lg font-bold text-navy-900">الطرف غير موجود</h1>
        <p className="text-sm text-muted">
          قد يكون رمز الطرف غير صحيح أو أن سجل الأطراف لم يُستعد بعد.
        </p>
        <Link
          href="/parties"
          className="inline-flex items-center gap-1 text-sm font-bold text-blue-mid hover:underline"
        >
          <ArrowRight size={15} /> العودة إلى العملاء والموردين
        </Link>
      </div>
    );
  }

  const accountCode = party.kind === "customer" ? "1121" : "2101";
  const periodLabel =
    from || to
      ? `${from ? fmtDate(from) : "بداية السجل"} — ${to ? fmtDate(to) : "آخر حركة"}`
      : "كامل السجل";

  const openReceiptOrPayment = () => {
    openModal({
      kind: party.kind === "customer" ? "receipt" : "payment",
      preset: { partyId: party.id },
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-3 pb-4">
      {/* ======================= 1. APPBAR (NO-PRINT) ======================= */}
      <header className="no-print sticky top-0 z-20 rounded-xl border border-line bg-white/95 px-3 py-2.5 shadow-sm backdrop-blur sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Identity */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/parties"
              aria-label="العودة للعملاء والموردين"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-navy-800 hover:bg-surface-2"
            >
              <ArrowRight size={18} />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="truncate text-base font-extrabold text-navy-900 sm:text-lg">
                  {party.name}
                </h1>
                <Badge tone={party.kind === "customer" ? "blue" : "navy"}>
                  {party.kind === "customer" ? "عميل" : "مورد"}
                </Badge>
                {partyExtra?.groupName && (
                  <Badge tone="gray">{partyExtra.groupName}</Badge>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                <span className="font-mono">{party.id}</span>
                {party.phone && (
                  <span dir="ltr" className="font-mono">
                    {party.phone}
                  </span>
                )}
                {party.phone && (
                  <span className="inline-flex items-center gap-1">
                    <a
                      href={`tel:${party.phone}`}
                      title="اتصال مباشر"
                      aria-label="اتصال مباشر"
                      className="inline-flex h-6 items-center gap-1 rounded bg-blue-soft px-1.5 text-[11px] font-bold text-blue-mid hover:bg-surface-3"
                    >
                      <Phone size={12} /> اتصال
                    </a>
                    <a
                      href={statementWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="إرسال كشف حساب واتساب"
                      aria-label="مراسلة واتساب"
                      className="inline-flex h-6 items-center gap-1 rounded bg-ok-soft px-1.5 text-[11px] font-bold text-ok hover:opacity-90"
                    >
                      <MessageCircle size={12} /> واتساب
                    </a>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (!searchOpen) {
                  window.setTimeout(() => searchInputRef.current?.focus(), 40);
                }
              }}
              aria-label="بحث داخل الكشف"
              title="بحث فوري (Ctrl+F)"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                searchOpen || search
                  ? "border-blue-mid bg-blue-soft text-blue-mid"
                  : "border-line bg-white text-navy-800 hover:bg-surface-2"
              }`}
            >
              <Search size={16} />
              <span className="hidden sm:inline">بحث</span>
            </button>

            {/* Print / PDF Dropdown */}
            <div className="relative" ref={printMenuRef}>
              <button
                type="button"
                disabled={invalidRange}
                onClick={() => setPrintMenuOpen((v) => !v)}
                aria-label="طباعة وتصدير PDF"
                title="طباعة / PDF (Ctrl+P)"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-50"
              >
                <Printer size={16} />
                <span className="hidden sm:inline">طباعة / PDF</span>
                <ChevronDown size={14} />
              </button>
              {printMenuOpen && (
                <div className="anim-pop absolute end-0 top-11 z-40 w-56 rounded-xl border border-line bg-white p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => triggerPrint("a4")}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs font-bold text-navy-900 hover:bg-surface-2"
                  >
                    <FileText size={15} className="text-blue-mid" />
                    <span>طباعة رسمية A4 (PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPrint("thermal")}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs font-bold text-navy-900 hover:bg-surface-2"
                  >
                    <Receipt size={15} className="text-ok" />
                    <span>طابعة حرارية 80mm + QR</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-label={filtersOpen ? "طي لوحة الفلترة" : "توسيع لوحة الفلترة"}
              title={filtersOpen ? "طي الفلترة" : "إظهار الفلترة"}
              className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                filtersOpen
                  ? "border-navy-200 bg-navy-50 text-navy-900"
                  : "border-line bg-white text-navy-800 hover:bg-surface-2"
              }`}
            >
              <Filter size={15} />
              {filtersOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </div>

        {/* Instant Search Input */}
        {(searchOpen || search) && (
          <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2.5">
            <div className="relative flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالبيان، رقم المستند، نوع العملية، أو المبلغ…"
                className="h-9 w-full rounded-lg border border-line bg-paper pe-9 ps-9 text-xs text-ink outline-none focus:border-blue-mid focus:bg-white sm:text-sm"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="مسح البحث"
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <span className="shrink-0 text-[11px] font-bold text-muted">
              {ledger.rows.length} / {ledger.rawCount}
            </span>
          </div>
        )}
      </header>

      {/* ======================= 2. COLLAPSIBLE FILTER BAR ======================= */}
      {filtersOpen && (
        <section className="no-print rounded-xl border border-line bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            {/* Quick Date Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="me-1 text-xs font-bold text-muted">الفترة:</span>
              {(
                [
                  ["all", "الكل"],
                  ["month", "هذا الشهر"],
                  ["year", "هذه السنة"],
                  ["custom", "مخصص"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(key)}
                  className={`h-8 rounded-full px-3 text-xs font-bold transition-colors ${
                    preset === key
                      ? "bg-accent text-accent-ink"
                      : "border border-line bg-paper text-navy-800 hover:bg-surface-2"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Currency selector */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-muted">
                العملة:
                <select
                  value={currency}
                  onChange={(e) =>
                    setCurrency(e.target.value as "ALL" | CurCode)
                  }
                  className="h-8 rounded-lg border border-line bg-white px-2 text-xs font-bold text-navy-900"
                >
                  <option value="ALL">
                    ملخص بعملة الأساس ({CURRENCIES[company.baseCurrency].name})
                  </option>
                  {currencyOptions.map((c) => (
                    <option key={c} value={c}>
                      {CURRENCIES[c].name} ({CURRENCIES[c].symbol})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-line pt-3 sm:grid-cols-3 sm:items-end">
            <label className="text-[11px] font-bold text-muted">
              من تاريخ
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setPreset("custom");
                  setFrom(e.target.value);
                }}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              />
            </label>
            <label className="text-[11px] font-bold text-muted">
              إلى تاريخ
              <input
                type="date"
                value={to}
                onChange={(e) => {
                  setPreset("custom");
                  setTo(e.target.value);
                }}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"
              />
            </label>
            <label className="col-span-2 flex h-9 cursor-pointer items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3 text-xs font-bold text-navy-900 sm:col-span-1">
              <span>إظهار الرصيد السابق</span>
              <input
                type="checkbox"
                checked={includeOpening}
                onChange={(e) => setIncludeOpening(e.target.checked)}
                className="h-4 w-4 accent-navy-800"
              />
            </label>
          </div>
          {invalidRange && (
            <p className="mt-2 text-xs font-semibold text-bad">
              تحقق من التاريخين؛ يجب أن يكون تاريخ البداية قبل تاريخ النهاية.
            </p>
          )}
        </section>
      )}

      {/* Compact Desktop Summary Strip */}
      <div className="no-print grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">
            رصيد سابق
          </div>
          <div className="num mt-0.5 text-sm font-extrabold text-navy-900">
            {includeOpening && from
              ? formatBalanceText(ledger.opening)
              : "غير مفعّل"}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">
            إجمالي عليه (مدين)
          </div>
          <div className="num mt-0.5 text-sm font-extrabold text-bad">
            {fmtMoney(ledger.totalDebit, displayCur)}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">
            إجمالي له (دائن)
          </div>
          <div className="num mt-0.5 text-sm font-extrabold text-ok">
            {fmtMoney(ledger.totalCredit, displayCur)}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-muted">
            الرصيد الختامي
          </div>
          <div
            className={`num mt-0.5 text-sm font-extrabold ${
              ledger.closingDir === "debit"
                ? "text-bad"
                : ledger.closingDir === "credit"
                  ? "text-ok"
                  : "text-navy-800"
            }`}
          >
            {formatBalanceText(ledger.closing)}
          </div>
        </div>
      </div>

      {/* ======================= 3. STATEMENT TABLE (NO-PRINT INTERACTIVE) ======================= */}
      <section className="no-print overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <div className="flex items-center gap-2">
            <FileText size={16} className="text-blue-mid" />
            <h2 className="text-sm font-bold text-navy-900">
              كشف الحركات التراكمي
            </h2>
            <Badge tone="gray">{periodLabel}</Badge>
          </div>
          <span className="text-xs font-semibold text-muted">
            {ledger.rows.length} حركة
          </span>
        </div>

        {/* ---- Desktop Wide Table (md+) ---- */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] text-right text-sm">
            <thead className="bg-navy-50 text-xs font-bold text-navy-800">
              <tr>
                <th className="px-3 py-2.5">التاريخ</th>
                <th className="px-3 py-2.5">رقم المستند</th>
                <th className="px-3 py-2.5">النوع</th>
                <th className="px-3 py-2.5">البيان والتفاصيل</th>
                <th className="px-3 py-2.5 text-bad">عليه</th>
                <th className="px-3 py-2.5 text-ok">له</th>
                <th className="px-3 py-2.5">الرصيد التراكمي</th>
                <th className="px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {includeOpening && from && (
                <tr className="bg-slate-50/80 font-semibold">
                  <td colSpan={4} className="px-3 py-2.5 text-xs text-navy-800">
                    رصيد سابق (مرحّل قبل {fmtDate(from)})
                  </td>
                  <td className="px-3 py-2.5 text-muted">—</td>
                  <td className="px-3 py-2.5 text-muted">—</td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="num text-xs font-extrabold text-navy-900">
                        {fmtMoney(Math.abs(ledger.opening), displayCur)}
                      </span>
                      <Badge
                        tone={dirBadgeTone(
                          ledger.opening > 0.005
                            ? "debit"
                            : ledger.opening < -0.005
                              ? "credit"
                              : "balanced",
                        )}
                      >
                        {ledger.opening > 0.005
                          ? "عليه"
                          : ledger.opening < -0.005
                            ? "له"
                            : "متوازن"}
                      </Badge>
                    </span>
                  </td>
                  <td />
                </tr>
              )}

              {visibleRows.map((row) => (
                <tr
                  key={row.key}
                  onClick={() => setSelectedRow(row)}
                  className={`cursor-pointer transition-colors hover:bg-surface-2/50 ${
                    row.isReversed ? "opacity-60" : ""
                  }`}
                >
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink">
                    {fmtDate(row.date)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-semibold text-navy-800">
                    {row.no}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <Badge tone={typeBadgeTone(row.typeKey)}>
                      {row.typeLabel}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5 text-xs leading-relaxed text-ink">
                    <div className="flex items-start gap-1.5">
                      <span className="font-medium">{row.description}</span>
                      {row.hasAttachment && (
                        <Paperclip
                          size={13}
                          className="mt-0.5 shrink-0 text-blue-mid"
                          aria-label="يوجد مرفق أو مستند"
                        />
                      )}
                      {row.isReversed && (
                        <Badge tone="gray">معكوس</Badge>
                      )}
                    </div>
                    {row.document && (row.document.kind === "sale" || row.document.kind === "purchase") && (
                      <div className="mt-0.5 text-[11px] font-semibold text-muted">
                        المدفوع: <span className="num text-ok">{fmtMoney(row.document.paidAmount, row.entryCur)}</span>
                        {" · "}
                        المتبقي: <span className={`num ${row.document.dueAmount > 0 ? "text-bad" : "text-ok"}`}>{fmtMoney(row.document.dueAmount, row.entryCur)}</span>
                      </div>
                    )}
                    {currency === "ALL" &&
                      row.entryCur !== company.baseCurrency && (
                        <span className="mt-0.5 block text-[10px] text-muted">
                          العملة الأصلية: {CURRENCIES[row.entryCur].name}
                        </span>
                      )}
                  </td>
                  <td className="num whitespace-nowrap px-3 py-2.5 text-xs font-bold text-bad">
                    {row.debit > 0 ? fmtMoney(row.debit, displayCur) : "—"}
                  </td>
                  <td className="num whitespace-nowrap px-3 py-2.5 text-xs font-bold text-ok">
                    {row.credit > 0 ? fmtMoney(row.credit, displayCur) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="num text-xs font-extrabold text-navy-900">
                        {fmtMoney(Math.abs(row.runningBalance), displayCur)}
                      </span>
                      <Badge tone={dirBadgeTone(row.balanceDir)}>
                        {dirText(row.balanceDir)}
                      </Badge>
                    </div>
                  </td>
                  <td
                    className="whitespace-nowrap px-2 py-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          openModal({ kind: "entry", id: row.entryId })
                        }
                        title="عرض / تفاصيل القيد"
                        aria-label="عرض التفاصيل"
                        className="rounded-md p-1.5 text-navy-800 hover:bg-blue-soft hover:text-blue-mid"
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openModal({ kind: "entry", id: row.entryId })
                        }
                        title="طباعة المستند PDF"
                        aria-label="طباعة المستند"
                        className="rounded-md p-1.5 text-navy-800 hover:bg-surface-3"
                      >
                        <Printer size={14} />
                      </button>
                      {party.phone && (
                        <a
                          href={buildRowWaUrl(row)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="مشاركة واتساب"
                          aria-label="مشاركة واتساب"
                          className="rounded-md p-1.5 text-ok hover:bg-ok-soft"
                        >
                          <MessageCircle size={14} />
                        </a>
                      )}
                      {!row.isReversed && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(row);
                            setDeleteReason("");
                          }}
                          title="حذف ناعم (قيد عكسي لسلة المحذوفات)"
                          aria-label="حذف ناعم"
                          className="rounded-md p-1.5 text-bad hover:bg-bad-soft"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {visibleRows.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-12 text-center text-sm text-muted"
                  >
                    لا توجد حركات مرحّلة مطابقة للفلتر أو البحث الحالي.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* ---- Mobile Compact 4-Column Table (< md) ---- */}
        <div className="md:hidden">
          <table className="w-full text-right text-xs">
            <thead className="bg-navy-50 text-[11px] font-bold text-navy-800">
              <tr>
                <th className="px-2 py-2.5">النوع والتاريخ</th>
                <th className="px-2 py-2.5">المبلغ</th>
                <th className="px-2 py-2.5">التفاصيل</th>
                <th className="px-2 py-2.5">الرصيد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {includeOpening && from && (
                <tr className="bg-slate-50 font-semibold">
                  <td colSpan={3} className="px-2 py-2.5 text-[11px] text-navy-800">
                    رصيد سابق قبل {fmtDate(from)}
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="num block text-[11px] font-extrabold text-navy-900">
                      {fmtMoney(Math.abs(ledger.opening), displayCur)}
                    </span>
                    <span className="text-[10px] font-bold text-muted">
                      {ledger.opening > 0.005
                        ? "عليه"
                        : ledger.opening < -0.005
                          ? "له"
                          : "متوازن"}
                    </span>
                  </td>
                </tr>
              )}

              {visibleRows.map((row) => {
                const amt = row.debit > 0 ? row.debit : row.credit;
                const isDebit = row.debit > 0;
                const isZero = amt < 0.005;
                return (
                  <tr
                    key={row.key}
                    onClick={() => setSelectedRow(row)}
                    className={`cursor-pointer active:bg-navy-50 ${
                      row.isReversed ? "opacity-60" : ""
                    }`}
                  >
                    <td className="px-2 py-2.5 align-top">
                      <Badge
                        tone={typeBadgeTone(row.typeKey)}
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {row.typeLabel}
                      </Badge>
                      <div className="mt-1 text-[10px] text-muted">
                        {fmtDate(row.date)}
                      </div>
                      <div className="font-mono text-[10px] text-navy-700">
                        {row.no}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 align-top whitespace-nowrap">
                      {isZero ? (
                        <span className="text-muted">—</span>
                      ) : (
                        <>
                          <div
                            className={`num text-[11px] font-extrabold ${
                              isDebit ? "text-bad" : "text-ok"
                            }`}
                          >
                            {fmtMoney(amt, displayCur)}
                          </div>
                          <span
                            className={`text-[10px] font-bold ${
                              isDebit ? "text-bad" : "text-ok"
                            }`}
                          >
                            {isDebit ? "عليه" : "له"}
                          </span>
                        </>
                      )}
                    </td>
                    <td className="px-2 py-2.5 align-top">
                      <div className="line-clamp-2 text-[11px] leading-snug text-ink">
                        {row.description}
                      </div>
                      {row.document && (row.document.kind === "sale" || row.document.kind === "purchase") && (
                        <div className="mt-0.5 text-[10px] font-semibold text-muted">
                          المدفوع: <span className="num text-ok">{fmtMoney(row.document.paidAmount, row.entryCur)}</span>
                          {" · "}
                          المتبقي: <span className={`num ${row.document.dueAmount > 0 ? "text-bad" : "text-ok"}`}>{fmtMoney(row.document.dueAmount, row.entryCur)}</span>
                        </div>
                      )}
                      {row.hasAttachment && (
                        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-blue-mid">
                          <Paperclip size={11} /> مرفق
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 align-top whitespace-nowrap">
                      <div className="num text-[11px] font-extrabold text-navy-900">
                        {fmtMoney(Math.abs(row.runningBalance), displayCur)}
                      </div>
                      <span
                        className={`text-[10px] font-bold ${
                          row.balanceDir === "debit"
                            ? "text-bad"
                            : row.balanceDir === "credit"
                              ? "text-ok"
                              : "text-muted"
                        }`}
                      >
                        {dirText(row.balanceDir)}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {visibleRows.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-10 text-center text-xs text-muted"
                  >
                    لا توجد حركات مطابقة.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {hasMore && (
          <div className="flex items-center justify-center border-t border-line bg-paper/50 p-3">
            <Btn
              variant="secondary"
              size="sm"
              onClick={() =>
                setPageState({
                  key: filterKey,
                  count: visibleCount + PAGE_SIZE,
                })
              }
            >
              عرض المزيد ({ledger.rows.length - visibleRows.length} متبقية)
            </Btn>
          </div>
        )}
      </section>

      {/* ======================= 4. STICKY TOTALS FOOTER & QUICK ACTIONS ======================= */}
      <footer className="no-print sticky bottom-24 z-20 rounded-xl border border-line bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur lg:bottom-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Totals */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <div>
              <span className="text-muted">عليه: </span>
              <span className="num font-extrabold text-bad">
                {fmtMoney(ledger.totalDebit, displayCur)}
              </span>
            </div>
            <div>
              <span className="text-muted">له: </span>
              <span className="num font-extrabold text-ok">
                {fmtMoney(ledger.totalCredit, displayCur)}
              </span>
            </div>
            <div className="border-s border-line ps-3">
              <span className="text-muted">الصافي: </span>
              <span
                className={`num font-extrabold ${
                  ledger.closingDir === "debit"
                    ? "text-bad"
                    : ledger.closingDir === "credit"
                      ? "text-ok"
                      : "text-navy-900"
                }`}
              >
                {formatBalanceText(ledger.closing)}
              </span>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-1.5">
            {/* Context Operations Menu */}
            <div className="relative" ref={opsMenuRef}>
              <button
                type="button"
                onClick={() => setOpsMenuOpen((v) => !v)}
                aria-label="عمليات إضافية للحساب"
                title="عمليات مرتبطة بهذا الحساب"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-line bg-paper px-2.5 text-xs font-bold text-navy-900 hover:bg-surface-2"
              >
                <MoreHorizontal size={16} />
                <span className="hidden sm:inline">عمليات</span>
              </button>
              {opsMenuOpen && (
                <div className="anim-pop absolute bottom-11 end-0 z-40 w-56 rounded-xl border border-line bg-white p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setOpsMenuOpen(false);
                      openModal({
                        kind: "invoice-pre",
                        initialOp:
                          party.kind === "customer" ? "sale" : "purchase",
                        initialPartyId: party.id,
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs font-bold text-navy-900 hover:bg-surface-2"
                  >
                    <FilePlus2 size={15} className="text-blue-mid" />
                    <span>
                      {party.kind === "customer"
                        ? "فاتورة بيع جديدة"
                        : "فاتورة شراء جديدة"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpsMenuOpen(false);
                      openModal({
                        kind: "return-pre",
                        initialOp:
                          party.kind === "customer"
                            ? "salesReturn"
                            : "purchaseReturn",
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs font-bold text-navy-900 hover:bg-surface-2"
                  >
                    <RotateCcw size={15} className="text-bad" />
                    <span>
                      {party.kind === "customer"
                        ? "مردود مبيعات"
                        : "مردود مشتريات"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpsMenuOpen(false);
                      openModal({
                        kind: "quote-pre",
                        docKind: "quote",
                        initialCustomerName: party.name,
                        initialPartyId: party.id,
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs font-bold text-navy-900 hover:bg-surface-2"
                  >
                    <FileText size={15} className="text-navy-700" />
                    <span>عرض سعر جديد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpsMenuOpen(false);
                      openModal({ kind: "remittance" });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs font-bold text-navy-900 hover:bg-surface-2"
                  >
                    <Send size={15} className="text-warn" />
                    <span>حوالة مالية</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpsMenuOpen(false);
                      openModal({ kind: "fx-exchange" });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs font-bold text-navy-900 hover:bg-surface-2"
                  >
                    <RefreshCw size={15} className="text-ok" />
                    <span>صرف عملات</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quick Simple Entry */}
            <button
              type="button"
              onClick={() => openModal({ kind: "simple-entry" })}
              title="قيد بسيط سريع"
              aria-label="قيد بسيط سريع"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-navy-200 bg-navy-50 px-2.5 text-xs font-bold text-navy-900 hover:bg-surface-3"
            >
              <ArrowLeftRight size={15} />
              <span className="hidden sm:inline">قيد سريع</span>
            </button>

            {/* Primary Floating-style + (Receipt / Payment) */}
            <button
              type="button"
              onClick={openReceiptOrPayment}
              aria-label={
                party.kind === "customer" ? "سند قبض جديد" : "سند صرف جديد"
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-bold text-accent-ink shadow-sm hover:bg-accent-hover"
            >
              <Plus size={16} />
              <span>
                {party.kind === "customer" ? "سند قبض" : "سند صرف"}
              </span>
            </button>
          </div>
        </div>
      </footer>

      {/* ======================= 5. PRINT VIEW: A4 OFFICIAL ======================= */}
      {printMode === "a4" && (
        <div className="print-only space-y-4 bg-white p-2 text-ink">
          <div className="flex items-start justify-between border-b-2 border-accent pb-3">
            <div>
              <div className="text-xs font-bold text-muted">
                {company.name} · {company.branch}
              </div>
              <h1 className="mt-1 text-xl font-extrabold text-navy-900">
                كشف حساب {party.kind === "customer" ? "عميل" : "مورد"}
              </h1>
              <div className="mt-1 text-sm font-bold">{party.name}</div>
              <div className="text-xs text-muted">
                {party.id} · {accountCode} {accName(accountCode)} ·{" "}
                {party.phone || "بدون هاتف"}
              </div>
              <div className="mt-1 text-xs">
                الفترة: {periodLabel} · العملة:{" "}
                {CURRENCIES[displayCur].name}
              </div>
            </div>
            <div className="text-center">
              <QrCodeImg value={qrPayload} size={84} alt="QR تحقق من الكشف" />
              <div className="mt-0.5 text-[9px] text-muted">كود التحقق</div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-xs">
            <div className="rounded border border-line-strong p-2">
              <div className="text-muted">رصيد سابق</div>
              <div className="font-bold">
                {includeOpening && from ? formatBalanceText(ledger.opening) : "0"}
              </div>
            </div>
            <div className="rounded border border-line-strong p-2">
              <div className="text-muted">إجمالي عليه</div>
              <div className="font-bold">
                {fmtMoney(ledger.totalDebit, displayCur)}
              </div>
            </div>
            <div className="rounded border border-line-strong p-2">
              <div className="text-muted">إجمالي له</div>
              <div className="font-bold">
                {fmtMoney(ledger.totalCredit, displayCur)}
              </div>
            </div>
            <div className="rounded border border-line-strong bg-slate-50 p-2">
              <div className="text-muted">الرصيد الختامي</div>
              <div className="font-extrabold">
                {formatBalanceText(ledger.closing)}
              </div>
            </div>
          </div>

          <table className="statement-table w-full border-collapse text-right">
            <thead>
              <tr className="border-y border-accent bg-slate-100">
                <th className="border border-line-strong px-2 py-1.5">التاريخ</th>
                <th className="border border-line-strong px-2 py-1.5">المستند</th>
                <th className="border border-line-strong px-2 py-1.5">النوع</th>
                <th className="border border-line-strong px-2 py-1.5">البيان</th>
                <th className="border border-line-strong px-2 py-1.5">عليه</th>
                <th className="border border-line-strong px-2 py-1.5">له</th>
                <th className="border border-line-strong px-2 py-1.5">الرصيد</th>
              </tr>
            </thead>
            <tbody>
              {includeOpening && from && (
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={4} className="border border-line-strong px-2 py-1">
                    رصيد سابق مرحّل قبل {fmtDate(from)}
                  </td>
                  <td className="border border-line-strong px-2 py-1">—</td>
                  <td className="border border-line-strong px-2 py-1">—</td>
                  <td className="border border-line-strong px-2 py-1">
                    {formatBalanceText(ledger.opening)}
                  </td>
                </tr>
              )}
              {ledger.rows.map((row) => (
                <tr key={`p-${row.key}`}>
                  <td className="border border-line-strong px-2 py-1 whitespace-nowrap">
                    {fmtDate(row.date)}
                  </td>
                  <td className="border border-line-strong px-2 py-1 font-mono">
                    {row.no}
                  </td>
                  <td className="border border-line-strong px-2 py-1">
                    {row.typeLabel}
                  </td>
                  <td className="border border-line-strong px-2 py-1">
                    <div>{row.description}</div>
                    {row.document && (row.document.kind === "sale" || row.document.kind === "purchase") && (
                      <div className="text-[10px] text-muted">
                        المدفوع: {fmtMoney(row.document.paidAmount, row.entryCur)} · المتبقي: {fmtMoney(row.document.dueAmount, row.entryCur)}
                      </div>
                    )}
                  </td>
                  <td className="border border-line-strong px-2 py-1">
                    {row.debit > 0 ? fmtMoney(row.debit, displayCur) : "—"}
                  </td>
                  <td className="border border-line-strong px-2 py-1">
                    {row.credit > 0 ? fmtMoney(row.credit, displayCur) : "—"}
                  </td>
                  <td className="border border-line-strong px-2 py-1 font-bold">
                    {formatBalanceText(row.runningBalance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-8 grid grid-cols-2 gap-10 pt-4 text-center text-xs">
            <div className="border-t border-line-strong pt-2">توقيع المحاسب</div>
            <div className="border-t border-line-strong pt-2">
              مصادقة العميل / الإدارة
            </div>
          </div>
        </div>
      )}

      {/* ======================= 6. PRINT VIEW: 80MM THERMAL + QR ======================= */}
      {printMode === "thermal" && (
        <div className="print-only mx-auto w-[76mm] bg-white p-2 text-[10px] text-black">
          <div className="border-b border-dashed border-black pb-2 text-center">
            <div className="text-xs font-extrabold">{company.name}</div>
            <div>{company.branch}</div>
            <div className="mt-1 font-bold">
              كشف حساب {party.kind === "customer" ? "عميل" : "مورد"}
            </div>
            <div className="font-bold">{party.name}</div>
            <div>{periodLabel}</div>
          </div>

          <div className="space-y-1 border-b border-dashed border-black py-2">
            {includeOpening && from && (
              <div className="flex justify-between font-bold">
                <span>رصيد سابق</span>
                <span>{formatBalanceText(ledger.opening)}</span>
              </div>
            )}
            {ledger.rows.map((row) => (
              <div key={`t-${row.key}`} className="border-b border-dotted border-line-strong pb-1">
                <div className="flex justify-between font-bold">
                  <span>
                    {row.typeLabel} #{row.no}
                  </span>
                  <span>{fmtDate(row.date)}</span>
                </div>
                <div className="truncate">{row.description}</div>
                {row.document && (row.document.kind === "sale" || row.document.kind === "purchase") && (
                  <div className="text-[9.5px]">
                    المدفوع: {fmtMoney(row.document.paidAmount, row.entryCur)} · المتبقي: {fmtMoney(row.document.dueAmount, row.entryCur)}
                  </div>
                )}
                <div className="flex justify-between">
                  <span>
                    {row.debit > 0
                      ? `عليه ${fmtMoney(row.debit, displayCur)}`
                      : row.credit > 0
                        ? `له ${fmtMoney(row.credit, displayCur)}`
                        : "—"}
                  </span>
                  <span className="font-bold">
                    {formatBalanceText(row.runningBalance)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-0.5 py-2 text-[11px] font-bold">
            <div className="flex justify-between">
              <span>إجمالي عليه</span>
              <span>{fmtMoney(ledger.totalDebit, displayCur)}</span>
            </div>
            <div className="flex justify-between">
              <span>إجمالي له</span>
              <span>{fmtMoney(ledger.totalCredit, displayCur)}</span>
            </div>
            <div className="flex justify-between border-t border-black pt-1 text-xs font-extrabold">
              <span>الرصيد النهائي</span>
              <span>{formatBalanceText(ledger.closing)}</span>
            </div>
          </div>

          <div className="mt-2 text-center">
            <QrCodeImg value={qrPayload} size={96} alt="QR تحقق حراري" />
            <div className="mt-1 text-[9px]">تاريخ الطباعة: {fmtDate(today)}</div>
          </div>
        </div>
      )}

      {/* ======================= 7. MOVEMENT DETAILS BOTTOM SHEET / MODAL ======================= */}
      {selectedRow && (
        <Modal
          title={`${selectedRow.typeLabel} · ${selectedRow.no}`}
          subtitle={`${fmtDate(selectedRow.date)} — ${party.name}`}
          size="sm"
          onClose={() => setSelectedRow(null)}
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Btn
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    const id = selectedRow.entryId;
                    setSelectedRow(null);
                    openModal({ kind: "entry", id });
                  }}
                >
                  <Eye size={14} /> عرض / طباعة
                </Btn>
                {party.phone && (
                  <a
                    href={buildRowWaUrl(selectedRow)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ok-btn px-2.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <MessageCircle size={14} /> واتساب
                  </a>
                )}
              </div>
              {!selectedRow.isReversed && (
                <Btn
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setDeleteTarget(selectedRow);
                    setDeleteReason("");
                  }}
                >
                  <Trash2 size={14} /> حذف ناعم
                </Btn>
              )}
            </div>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-paper p-2.5">
                <div className="text-muted">قيمة الحركة</div>
                <div className="num mt-0.5 text-sm font-extrabold text-navy-900">
                  {selectedRow.debit > 0
                    ? `عليه ${fmtMoney(selectedRow.debit, displayCur)}`
                    : selectedRow.credit > 0
                      ? `له ${fmtMoney(selectedRow.credit, displayCur)}`
                      : "متوازن"}
                </div>
              </div>
              <div className="rounded-lg bg-paper p-2.5">
                <div className="text-muted">الرصيد بعد الحركة</div>
                <div className="num mt-0.5 text-sm font-extrabold text-navy-900">
                  {formatBalanceText(selectedRow.runningBalance)}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-line p-3">
              <div className="font-bold text-navy-800">البيان</div>
              <p className="mt-1 leading-relaxed text-ink">
                {selectedRow.description}
              </p>
              {selectedRow.isReversed && (
                <div className="mt-2">
                  <Badge tone="gray">هذه الحركة تم عكسها مسبقاً</Badge>
                </div>
              )}
            </div>

            {selectedRow.document && (
              <div className="rounded-lg border border-line bg-slate-50 p-3">
                <div className="flex items-center gap-1.5 font-bold text-navy-900">
                  <Paperclip size={13} className="text-blue-mid" />
                  <span>
                    مستند مرفق: {docKindTitle(selectedRow.document.kind)}
                  </span>
                </div>
                <div className="mt-1.5 text-muted">
                  {selectedRow.document.kind === "receipt" ||
                  selectedRow.document.kind === "payment" ? (
                    <span>
                      مبلغ السند:{" "}
                      <strong className="text-ink">
                        {fmtMoney(
                          selectedRow.document.allocatedAmount ??
                            selectedRow.document.paidAmount,
                          selectedRow.entryCur,
                        )}
                      </strong>
                    </span>
                  ) : (
                    <span>
                      المدفوع:{" "}
                      <strong className="text-ink">
                        {fmtMoney(
                          selectedRow.document.paidAmount,
                          selectedRow.entryCur,
                        )}
                      </strong>{" "}
                      · المتبقي:{" "}
                      <strong className="text-bad">
                        {fmtMoney(
                          selectedRow.document.dueAmount,
                          selectedRow.entryCur,
                        )}
                      </strong>
                    </span>
                  )}
                </div>
                {selectedRow.document.lines.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-line pt-2">
                    {selectedRow.document.lines.map((line, i) => (
                      <li key={i} className="flex justify-between gap-2">
                        <span className="truncate font-medium text-ink">
                          {line.itemName} ({line.quantity} {line.unit})
                        </span>
                        <span className="num shrink-0 font-bold text-navy-900">
                          {fmtMoney(line.lineTotal, selectedRow.entryCur)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* ======================= 8. SOFT DELETE / REVERSAL CONFIRM MODAL ======================= */}
      {deleteTarget && (
        <Modal
          title="تأكيد الحذف الناعم (عكس الحركة)"
          subtitle={`سيتم إنشاء قيد عكسي للمستند ${deleteTarget.no} وحفظ نسخة في سلة المحذوفات وسجل التدقيق.`}
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Btn variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
                إلغاء
              </Btn>
              <Btn variant="danger" size="sm" onClick={handleConfirmSoftDelete}>
                <Trash2 size={14} /> تأكيد العكس والحذف
              </Btn>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-lg bg-bad-soft p-3 text-bad">
              <div className="font-bold">
                {deleteTarget.typeLabel} — {fmtDate(deleteTarget.date)}
              </div>
              <div className="mt-0.5">{deleteTarget.description}</div>
            </div>
            <label className="block">
              <span className="mb-1 block font-bold text-navy-800">
                سبب الحذف / العكس (اختياري)
              </span>
              <input
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="مثال: إدخال خاطئ أو إلغاء العملية باتفاق العميل"
                className="h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"
              />
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
