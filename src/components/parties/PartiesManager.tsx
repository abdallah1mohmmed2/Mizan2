"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  Clock,
  FileText,
  MessageCircle,
  MoreVertical,
  Pencil,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { Party } from "@/lib/demo-data";
import { CURRENCIES, CUR_CODES, fmtDate, fmtMoney, localISODate, type CurCode } from "@/lib/format";
import {
  buildWhatsAppUrl,
  loadMessageTemplates,
  renderMessageTemplate,
} from "@/lib/app-prefs";
import {
  loadPartyExtras,
  savePartyExtra,
  type PartyExtraMeta,
} from "@/lib/quick-forms-store";
import { pushToTrash } from "@/lib/extra-modules-store";
import {
  computePartyMetrics,
  filterAndSortParties,
  summarizePartyTotals,
  type PartyDebtStatus,
  type PartySortMode,
} from "@/lib/party-entity-utils";

const PAGE_SIZE = 24;

type EditDraft = {
  name: string;
  city: string;
  phone: string;
  countryCode: string;
  limit: string;
  cur: CurCode;
  groupName: string;
  notes: string;
};

export function PartiesManager() {
  const {
    activeCompanyId,
    company,
    parties,
    entries,
    updateParty,
    setPartyActive,
    openModal,
    toast,
    storageReady,
    storageError,
    businessProfile,
  } = useApp();

  const [kind, setKind] = useState<"customer" | "supplier" | "all">("customer");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"all" | PartyDebtStatus>("all");
  const [selectedCur, setSelectedCur] = useState<"ALL" | CurCode>("ALL");
  const [groupFilter, setGroupFilter] = useState("");
  const [sortMode, setSortMode] = useState<PartySortMode>("debt-desc");
  const [hideZero, setHideZero] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Per-card popovers
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);
  const [moreMenuId, setMoreMenuId] = useState<string | null>(null);

  // Edit modal
  const [editing, setEditing] = useState<Party | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft>({
    name: "", city: "", phone: "", countryCode: "967", limit: "", cur: company.baseCurrency, groupName: "", notes: "",
  });

  // Extras (subgroup, country code, notes) synced from quick-forms-store
  const [extras, setExtras] = useState<Record<string, PartyExtraMeta>>(() => loadPartyExtras(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setExtras(loadPartyExtras(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId, parties.length]);

  // Close floating menus on outside click
  useEffect(() => {
    const onDoc = () => { setSortMenuOpen(false); setActionMenuId(null); setMoreMenuId(null); };
    window.addEventListener("click", onDoc);
    return () => window.removeEventListener("click", onDoc);
  }, []);

  const today = localISODate();
  const displayCurrency: CurCode = selectedCur === "ALL" ? company.baseCurrency : selectedCur;

  const metrics = useMemo(
    () => computePartyMetrics(parties, entries, today, selectedCur),
    [parties, entries, today, selectedCur],
  );

  const availableGroups = useMemo(() => {
    const set = new Set<string>();
    for (const p of parties) {
      if (kind !== "all" && p.kind !== kind) continue;
      const g = (extras[p.id]?.groupName ?? "").trim();
      if (g) set.add(g);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
  }, [parties, extras, kind]);

  const filtered = useMemo(
    () =>
      filterAndSortParties(parties, metrics, extras, {
        kind,
        query,
        status: statusFilter,
        group: groupFilter,
        hideZero,
        sort: sortMode,
        showInactive,
      }),
    [parties, metrics, extras, kind, query, statusFilter, groupFilter, hideZero, sortMode, showInactive],
  );

  const totals = useMemo(() => summarizePartyTotals(filtered, metrics), [filtered, metrics]);

  // Reset pagination whenever filters change
  useEffect(() => {
    const t = window.setTimeout(() => setVisibleCount(PAGE_SIZE), 0);
    return () => window.clearTimeout(t);
  }, [kind, query, statusFilter, selectedCur, groupFilter, sortMode, hideZero, showInactive]);

  // Lazy-loading sentinel
  const sentinelRef = useRef<HTMLDivElement>(null);
  const visibleItems = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  useEffect(() => {
    if (!hasMore || !sentinelRef.current) return;
    const el = sentinelRef.current;
    const observer = new IntersectionObserver(
      (entriesObs) => {
        if (entriesObs[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filtered.length));
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, filtered.length]);

  const beginEdit = (party: Party) => {
    const meta = extras[party.id] ?? {};
    setEditing(party);
    setEditDraft({
      name: party.name,
      city: party.city,
      phone: party.phone,
      countryCode: meta.countryCode ?? "967",
      limit: party.limit === undefined ? "" : String(party.limit),
      cur: party.cur ?? company.baseCurrency,
      groupName: meta.groupName ?? "",
      notes: meta.notes ?? "",
    });
    setMoreMenuId(null);
  };

  const saveEdit = () => {
    if (!editing) return;
    const res = updateParty(editing.id, {
      name: editDraft.name,
      city: editDraft.city || "—",
      phone: editDraft.phone,
      limit: editDraft.limit.trim() ? Number(editDraft.limit) : undefined,
      cur: editDraft.cur,
    });
    if (!res.ok) {
      toast("error", "تعذر حفظ التعديلات", res.error);
      return;
    }
    const nextMeta: PartyExtraMeta = {
      ...(extras[editing.id] ?? {}),
      groupName: editDraft.groupName.trim() || undefined,
      countryCode: editDraft.countryCode.trim() || "967",
      notes: editDraft.notes.trim() || undefined,
    };
    savePartyExtra(activeCompanyId, editing.id, nextMeta);
    setExtras((prev) => ({ ...prev, [editing.id]: nextMeta }));
    toast("success", "تم تحديث بيانات الحساب", editDraft.name.trim());
    setEditing(null);
  };

  const softDeleteParty = (party: Party) => {
    const res = setPartyActive(party.id, false);
    if (!res.ok) {
      toast("error", "تعذر نقل الحساب لسلة المحذوفات", res.error);
      return;
    }
    pushToTrash(activeCompanyId, {
      kind: "party",
      title: `${party.kind === "customer" ? "عميل" : "مورد"}: ${party.name} (${party.id})`,
      partyName: party.name,
      cur: party.cur,
      payload: party,
    });
    setMoreMenuId(null);
    toast("info", "نُقل الحساب لسلة المحذوفات", `يمكنك استعادته لاحقاً من سلة المحذوفات أو إظهار الموقوفين.`);
  };

  const restoreParty = (party: Party) => {
    const res = setPartyActive(party.id, true);
    if (!res.ok) toast("error", "تعذر إعادة التفعيل", res.error);
    else toast("success", "تمت استعادة الحساب", party.name);
    setMoreMenuId(null);
  };

  const buildWhatsAppLink = (party: Party, net: number) => {
    const templates = loadMessageTemplates();
    const tpl = templates.find((t) => t.docType === "statement" || t.docType === "receipt") ?? templates[0];
    const dirLabel = Math.abs(net) < 0.005 ? "متوازن" : net > 0 ? "عليه" : "له";
    const text = tpl
      ? renderMessageTemplate(tpl.whatsapp, {
          name: party.name,
          no: party.id,
          amount: fmtMoney(Math.abs(net), displayCurrency),
          balance: `${dirLabel} ${fmtMoney(Math.abs(net), displayCurrency)}`,
          date: fmtDate(today),
          company: company.name,
        })
      : `مرحباً ${party.name}، نود إشعاركم بأن رصيدكم الحالي لدى ${company.name} هو ${dirLabel} ${fmtMoney(Math.abs(net), displayCurrency)}.`;
    return buildWhatsAppUrl(party.phone, text, extras[party.id]?.countryCode ?? "967");
  };

  const headingTitle = kind === "customer"
    ? businessProfile.labels.customers
    : kind === "supplier"
      ? businessProfile.labels.suppliers
      : `${businessProfile.labels.customers} و${businessProfile.labels.suppliers}`;

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-24">
      {/* ترويسة الطباعة (تظهر فقط عند الطباعة / PDF) */}
      <div className="hidden print:block border-b border-line pb-3">
        <div className="text-xs text-muted">{company.name} · {company.branch}</div>
        <h1 className="text-xl font-extrabold text-navy-900">تقرير أرصدة {headingTitle} ({filtered.length})</h1>
        <div className="mt-1 text-xs text-muted">
          التاريخ: {fmtDate(today)} · العملة: {selectedCur === "ALL" ? `${CURRENCIES[company.baseCurrency].name} (مقوّم)` : CURRENCIES[selectedCur].name}
        </div>
      </div>

      {/* الشريط العلوي (AppBar) */}
      <header className="no-print rounded-xl border border-line bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-lg border border-line bg-slate-50 p-0.5 text-xs font-bold">
              {([
                ["customer", businessProfile.labels.customers],
                ["supplier", businessProfile.labels.suppliers],
                ["all", "الكل"],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => { setKind(val); setGroupFilter(""); }}
                  className={`rounded-md px-3 py-1.5 transition ${
                    kind === val ? "bg-navy-900 text-white shadow-sm" : "text-navy-800 hover:bg-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold text-navy-900 md:text-xl">{headingTitle}</h1>
              <span className="num inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-blue-soft px-2 text-xs font-extrabold text-blue-mid">
                {filtered.length}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              title="البحث الفوري"
              aria-label="البحث الفوري"
              className={`grid h-9 w-9 place-items-center rounded-lg border transition ${
                searchOpen ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800 hover:bg-navy-50"
              }`}
            >
              <Search size={16} />
            </button>

            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setSortMenuOpen((v) => !v)}
                title="الفرز والترتيب"
                aria-label="الفرز والترتيب"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-navy-50"
              >
                <ArrowUpDown size={15} />
                <span className="hidden sm:inline">فرز وترتيب</span>
              </button>
              {sortMenuOpen && (
                <div className="absolute end-0 top-11 z-40 w-56 rounded-xl border border-line bg-white p-1.5 text-xs shadow-xl">
                  {([
                    ["debt-desc", "الأعلى مديونية"],
                    ["recent", "الأحدث حركة"],
                    ["alpha", "أبجدياً (أ–ي)"],
                  ] as [PartySortMode, string][]).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => { setSortMode(mode); setSortMenuOpen(false); }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 font-bold ${
                        sortMode === mode ? "bg-blue-soft text-blue-mid" : "text-navy-900 hover:bg-slate-50"
                      }`}
                    >
                      <span>{label}</span>
                      {sortMode === mode && <span>✓</span>}
                    </button>
                  ))}
                  <div className="my-1 border-t border-line" />
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 font-bold text-navy-900 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={hideZero}
                      onChange={(e) => setHideZero(e.target.checked)}
                      className="accent-navy-900"
                    />
                    إخفاء الأرصدة الصفرية
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 font-bold text-navy-900 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={showInactive}
                      onChange={(e) => setShowInactive(e.target.checked)}
                      className="accent-navy-900"
                    />
                    إظهار المحذوفين / الموقوفين
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              title="طباعة / تصدير PDF"
              aria-label="طباعة أو تصدير PDF"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-navy-50"
            >
              <Printer size={15} />
              <span className="hidden sm:inline">طباعة / PDF</span>
            </button>
          </div>
        </div>

        {/* شريط البحث الفوري */}
        {searchOpen && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-slate-50 px-3">
            <Search size={16} className="shrink-0 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم، رقم الهاتف، الكود، أو المجموعة الفرعية…"
              className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="مسح البحث" className="text-muted hover:text-navy-900">
                <X size={15} />
              </button>
            )}
          </div>
        )}

        {/* شريط الفلترة السريع */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
          {/* شرائح حالة الرصيد */}
          <div className="flex flex-wrap items-center gap-1">
            {([
              ["all", "الكل", "bg-navy-900 text-white border-navy-900"],
              ["debit", "عليه", "bg-bad text-white border-bad"],
              ["credit", "له", "bg-ok text-white border-ok"],
              ["balanced", "متوازن", "bg-slate-600 text-white border-slate-600"],
            ] as const).map(([val, lbl, activeCls]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`h-8 rounded-full border px-3 font-bold transition ${
                  statusFilter === val ? activeCls : "border-line bg-white text-navy-800 hover:bg-slate-50"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
            {/* اختيار العملة */}
            <select
              aria-label="العملة"
              value={selectedCur}
              onChange={(e) => setSelectedCur(e.target.value as "ALL" | CurCode)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-bold text-navy-900"
            >
              <option value="ALL">كل العملات (مقوّم بـ {CURRENCIES[company.baseCurrency].symbol})</option>
              {CUR_CODES.map((c) => (
                <option key={c} value={c}>{CURRENCIES[c].name} ({CURRENCIES[c].symbol})</option>
              ))}
            </select>

            {/* فلتر المجموعة الفرعية */}
            <select
              aria-label="المجموعة الفرعية"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-bold text-navy-900"
            >
              <option value="">كل المجموعات</option>
              {availableGroups.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
        </div>
      </header>

      {storageError && <div className="rounded-lg border border-bad/30 bg-bad-soft p-3 text-sm text-bad">{storageError}</div>}
      {!storageReady && <div className="rounded-lg border border-line bg-white p-4 text-sm text-muted">جارٍ تحميل البيانات المحلية…</div>}

      {/* منطقة القائمة (Lazy Card List) */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {visibleItems.map((party) => {
          const snap = metrics.get(party.id);
          const net = snap?.displayNet ?? 0;
          const status = snap?.debtStatus ?? "balanced";
          const meta = extras[party.id] ?? {};
          const groupName = meta.groupName?.trim();
          const hasPhone = Boolean(party.phone?.trim());
          const telHref = hasPhone ? `tel:+${meta.countryCode ?? "967"}${party.phone.replace(/\D+/g, "")}` : "";
          const days = snap?.daysSinceLastMove ?? null;
          const overdue = status === "debit" && days !== null && days >= 30;
          const isInactive = party.active === false;

          return (
            <article
              key={party.id}
              className={`group relative flex flex-col justify-between rounded-xl border bg-white shadow-sm transition hover:border-blue-mid/50 hover:shadow-md print:break-inside-avoid print:shadow-none ${
                isInactive ? "border-dashed border-bad/40 opacity-75" : "border-line"
              }`}
            >
              {/* جسم البطاقة (النقر ينقل إلى كشف الحساب) */}
              <Link
                href={`/parties/statement?id=${encodeURIComponent(party.id)}`}
                className="block flex-1 p-4 focus:outline-none"
              >
                <div className="flex items-start justify-between gap-3">
                  {/* الترويسة والهوية */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                          party.kind === "customer" ? "bg-blue-soft text-blue-mid" : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {party.kind === "customer" ? <UserRound size={16} /> : <Truck size={16} />}
                      </span>
                      <h2 className="truncate text-[15px] font-extrabold text-navy-900 group-hover:text-blue-mid">
                        {party.name}
                      </h2>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted">
                      <span className="font-mono font-bold text-slate-500">{party.id}</span>
                      {hasPhone && (
                        <>
                          <span>·</span>
                          <span dir="ltr" className="num">{party.phone}</span>
                        </>
                      )}
                      {groupName && (
                        <span className="rounded bg-navy-50 px-1.5 py-0.5 text-[10.5px] font-bold text-navy-800">
                          {groupName}
                        </span>
                      )}
                      {isInactive && (
                        <span className="rounded bg-bad-soft px-1.5 py-0.5 text-[10.5px] font-bold text-bad">
                          موقوف / محذوف
                        </span>
                      )}
                    </div>
                  </div>

                  {/* الرصيد الفوري واتجاه المديونية */}
                  <div className="shrink-0 text-end">
                    <div
                      className={`num text-base font-extrabold leading-tight ${
                        status === "debit" ? "text-bad" : status === "credit" ? "text-ok" : "text-slate-600"
                      }`}
                    >
                      {fmtMoney(Math.abs(net), displayCurrency)}
                    </div>
                    <div className="mt-1 flex items-center justify-end gap-1">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
                          status === "debit"
                            ? "bg-bad-soft text-bad"
                            : status === "credit"
                              ? "bg-emerald-50 text-ok"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {status === "debit" ? "عليه" : status === "credit" ? "له" : "متوازن"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* مؤشرات المتابعة الذكية */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {snap?.lastMoveDate ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                        overdue ? "bg-amber-50 text-amber-800" : "bg-slate-50 text-muted"
                      }`}
                    >
                      <Clock size={11} />
                      آخر حركة: {fmtDate(snap.lastMoveDate)}
                      {days !== null && ` (${days === 0 ? "اليوم" : `منذ ${days} يوم`})`}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5 text-muted">
                      لا توجد حركات بعد
                    </span>
                  )}

                  {snap && snap.otherCurrencies.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-blue-soft px-2 py-0.5 font-bold text-blue-mid">
                      عملات أخرى: {snap.otherCurrencies.join("، ")}
                    </span>
                  )}

                  {snap?.creditAlert === "over" && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-bad-soft px-2 py-0.5 font-extrabold text-bad">
                      <AlertTriangle size={11} /> تجاوز سقف المديونية ({Math.round(snap.creditRatio * 100)}%)
                    </span>
                  )}
                  {snap?.creditAlert === "near" && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-extrabold text-amber-800">
                      <AlertTriangle size={11} /> اقترب من السقف ({Math.round(snap.creditRatio * 100)}%)
                    </span>
                  )}
                </div>
              </Link>

              {/* شريط الإجراءات السريعة على البطاقة */}
              <div className="no-print flex items-center justify-between gap-1 border-t border-line bg-slate-50/70 px-3 py-1.5 text-xs">
                <div className="flex items-center gap-1">
                  {hasPhone ? (
                    <>
                      <a
                        href={telHref}
                        title="اتصال مباشر"
                        aria-label={`اتصال بـ ${party.name}`}
                        className="inline-flex h-8 items-center gap-1 rounded-md px-2 font-bold text-navy-800 hover:bg-white hover:text-blue-mid"
                      >
                        <Phone size={14} />
                        <span className="hidden sm:inline">اتصال</span>
                      </a>
                      <a
                        href={buildWhatsAppLink(party, net)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="إرسال تذكير واتساب"
                        aria-label={`واتساب ${party.name}`}
                        className="inline-flex h-8 items-center gap-1 rounded-md px-2 font-bold text-ok hover:bg-white"
                      >
                        <MessageCircle size={14} />
                        <span className="hidden sm:inline">واتساب</span>
                      </a>
                    </>
                  ) : (
                    <span className="px-2 text-[11px] text-muted">بدون هاتف</span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {/* عملية سريعة (+ أو ⇄) */}
                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuId(null);
                        setActionMenuId((cur) => (cur === party.id ? null : party.id));
                      }}
                      title="عملية سريعة لهذا الحساب"
                      aria-label={`عملية سريعة لـ ${party.name}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-mid/25 bg-blue-soft px-2.5 font-bold text-navy-900 hover:bg-blue-mid hover:text-white"
                    >
                      <ArrowLeftRight size={13} />
                      <span>عملية</span>
                    </button>
                    {actionMenuId === party.id && (
                      <div className="absolute bottom-9 end-0 z-40 w-48 rounded-xl border border-line bg-white p-1.5 text-xs shadow-xl">
                        <button
                          type="button"
                          onClick={() => { setActionMenuId(null); openModal({ kind: "receipt", preset: { partyId: party.id } }); }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-ok hover:bg-emerald-50"
                        >
                          <Plus size={13} /> سند قبض
                        </button>
                        <button
                          type="button"
                          onClick={() => { setActionMenuId(null); openModal({ kind: "payment", preset: { partyId: party.id } }); }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-bad hover:bg-bad-soft"
                        >
                          <Plus size={13} /> سند صرف
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMenuId(null);
                            openModal({ kind: "invoice-pre", initialOp: party.kind === "customer" ? "sale" : "purchase", initialPartyId: party.id });
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-navy-900 hover:bg-slate-50"
                        >
                          <FileText size={13} /> {party.kind === "customer" ? "فاتورة بيع" : "فاتورة شراء"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMenuId(null);
                            openModal({ kind: "quote-pre", docKind: "quote", initialCustomerName: party.name, initialPartyId: party.id });
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-navy-900 hover:bg-slate-50"
                        >
                          <FileText size={13} /> عرض سعر جديد
                        </button>
                        <button
                          type="button"
                          onClick={() => { setActionMenuId(null); openModal({ kind: "simple-entry" }); }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-navy-900 hover:bg-slate-50"
                        >
                          <ArrowLeftRight size={13} /> قيد بسيط
                        </button>
                      </div>
                    )}
                  </div>

                  {/* القائمة السياقية (⋮) */}
                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        setActionMenuId(null);
                        setMoreMenuId((cur) => (cur === party.id ? null : party.id));
                      }}
                      title="خيارات الحساب"
                      aria-label={`خيارات ${party.name}`}
                      className="grid h-8 w-8 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-navy-50"
                    >
                      <MoreVertical size={15} />
                    </button>
                    {moreMenuId === party.id && (
                      <div className="absolute bottom-9 end-0 z-40 w-48 rounded-xl border border-line bg-white p-1.5 text-xs shadow-xl">
                        <button
                          type="button"
                          onClick={() => beginEdit(party)}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-navy-900 hover:bg-slate-50"
                        >
                          <Pencil size={13} /> تعديل بيانات الحساب
                        </button>
                        <Link
                          href={`/parties/statement?id=${encodeURIComponent(party.id)}`}
                          onClick={() => setMoreMenuId(null)}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-blue-mid hover:bg-blue-soft"
                        >
                          <Printer size={13} /> كشف حساب / PDF
                        </Link>
                        <div className="my-1 border-t border-line" />
                        {isInactive ? (
                          <button
                            type="button"
                            onClick={() => restoreParty(party)}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-ok hover:bg-emerald-50"
                          >
                            <RotateCcw size={13} /> استعادة الحساب
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => softDeleteParty(party)}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-bold text-bad hover:bg-bad-soft"
                          >
                            <Trash2 size={13} /> نقل لسلة المحذوفات
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {filtered.length === 0 && storageReady && (
        <div className="rounded-xl border border-dashed border-line bg-white p-10 text-center text-sm text-muted">
          لا توجد حسابات مطابقة للفلتر الحالي. اضغط زر <strong>+</strong> لإضافة حساب جديد.
        </div>
      )}

      {/* تحميل تدريجي (Lazy Load Sentinel + زر عرض المزيد) */}
      {hasMore && (
        <div ref={sentinelRef} className="no-print flex justify-center py-2">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filtered.length))}
            className="h-9 rounded-full border border-line bg-white px-5 text-xs font-bold text-navy-800 shadow-sm hover:bg-navy-50"
          >
            عرض المزيد ({filtered.length - visibleCount} متبقٍ)
          </button>
        </div>
      )}

      {/* الزر العائم (+) */}
      <button
        type="button"
        onClick={() => openModal({ kind: "quick-account", defaultKind: kind === "supplier" ? "supplier" : "customer" })}
        title={`إضافة ${kind === "supplier" ? "مورد" : "عميل"} جديد`}
        aria-label={`إضافة ${kind === "supplier" ? "مورد" : "عميل"} جديد`}
        className="no-print fixed bottom-20 end-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-navy-900 text-white shadow-xl transition hover:scale-105 hover:bg-blue-mid"
      >
        <Plus size={26} />
      </button>

      {/* شريط الإجماليات السفلي (Sticky Footer) */}
      <footer className="sticky bottom-2 z-20 rounded-xl border border-navy-900/15 bg-navy-900 px-4 py-3 text-white shadow-lg print:static print:border-line print:bg-navy-50 print:text-navy-900">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2 font-bold">
            <span className="text-white/75 print:text-muted">الإجمالي ({filtered.length} حساب · {CURRENCIES[displayCurrency].symbol}):</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="me-1.5 text-white/75 print:text-muted">عليه:</span>
              <span className="num font-extrabold text-rose-300 print:text-bad">{fmtMoney(totals.totalDebit, displayCurrency)}</span>
            </div>
            <div>
              <span className="me-1.5 text-white/75 print:text-muted">له:</span>
              <span className="num font-extrabold text-emerald-300 print:text-ok">{fmtMoney(totals.totalCredit, displayCurrency)}</span>
            </div>
            <div className="rounded-lg bg-white/15 px-3 py-1 print:bg-white">
              <span className="me-1.5 text-white/80 print:text-muted">صافي الرصيد:</span>
              <span className="num font-extrabold">
                {Math.abs(totals.netBalance) < 0.005
                  ? ""
                  : totals.netBalance > 0
                    ? "عليه "
                    : "له "}
                {Math.abs(totals.netBalance) < 0.005
                  ? `متوازن (${fmtMoney(0, displayCurrency)})`
                  : fmtMoney(Math.abs(totals.netBalance), displayCurrency)}
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* نافذة تعديل بيانات الحساب */}
      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-lg rounded-xl border border-line bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-navy-900">تعديل بيانات الحساب ({editing.id})</h2>
              <button type="button" onClick={() => setEditing(null)} aria-label="إغلاق" className="rounded p-1 hover:bg-slate-100">
                <X size={20} />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold sm:col-span-2">
                الاسم *
                <input value={editDraft.name} onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))} className="mt-1 h-10 w-full rounded-md border border-line px-3" />
              </label>
              <label className="text-sm font-semibold">
                مفتاح الدولة
                <input value={editDraft.countryCode} dir="ltr" onChange={(e) => setEditDraft((d) => ({ ...d, countryCode: e.target.value }))} className="mt-1 h-10 w-full rounded-md border border-line px-3 num" />
              </label>
              <label className="text-sm font-semibold">
                الهاتف / واتساب
                <input value={editDraft.phone} dir="ltr" onChange={(e) => setEditDraft((d) => ({ ...d, phone: e.target.value }))} className="mt-1 h-10 w-full rounded-md border border-line px-3 num" />
              </label>
              <label className="text-sm font-semibold">
                المدينة
                <input value={editDraft.city} onChange={(e) => setEditDraft((d) => ({ ...d, city: e.target.value }))} className="mt-1 h-10 w-full rounded-md border border-line px-3" />
              </label>
              <label className="text-sm font-semibold">
                المجموعة الفرعية
                <input value={editDraft.groupName} list="mizan-party-groups" onChange={(e) => setEditDraft((d) => ({ ...d, groupName: e.target.value }))} placeholder="مثال: عملاء آجل" className="mt-1 h-10 w-full rounded-md border border-line px-3" />
                <datalist id="mizan-party-groups">{availableGroups.map((g) => <option key={g} value={g} />)}</datalist>
              </label>
              <label className="text-sm font-semibold">
                سقف المديونية (اختياري)
                <input type="number" min="0" value={editDraft.limit} onChange={(e) => setEditDraft((d) => ({ ...d, limit: e.target.value }))} className="mt-1 h-10 w-full rounded-md border border-line px-3 num" />
              </label>
              <label className="text-sm font-semibold">
                عملة التعامل
                <select value={editDraft.cur} onChange={(e) => setEditDraft((d) => ({ ...d, cur: e.target.value as CurCode }))} className="mt-1 h-10 w-full rounded-md border border-line px-3">
                  {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
                </select>
              </label>
              <label className="text-sm font-semibold sm:col-span-2">
                ملاحظات
                <textarea rows={2} value={editDraft.notes} onChange={(e) => setEditDraft((d) => ({ ...d, notes: e.target.value }))} className="mt-1 w-full rounded-md border border-line p-2 text-sm" />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="h-10 rounded-md border border-line px-4 text-sm font-bold">إلغاء</button>
              <button type="button" onClick={saveEdit} className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-800 px-4 text-sm font-bold text-white">
                <Save size={15} /> حفظ التعديلات
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
