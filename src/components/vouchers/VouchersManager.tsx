"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Filter,
  MessageCircle,
  Paperclip,
  Plus,
  Printer,
  Save,
  Search,
  Send,
  Trash2,
  Undo2,
  Wand2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { ReceiptCameraButton } from "@/components/modals/quick/QuickWidgets";
import { Badge, Btn, ErrorList, Modal, inputCls } from "@/components/ui/ui";
import { VoucherPrintModal } from "./VoucherPrintModal";
import {
  CURRENCIES,
  CUR_CODES,
  fmtDate,
  fmtMoney,
  localISODate,
  round2,
  type CurCode,
} from "@/lib/format";
import { tafqeet } from "@/lib/tafqeet";
import {
  allocateFifo,
  buildVoucherJournalLines,
  computeCashBalanceInCur,
  computePartyBalanceByCurrency,
  filterVouchers,
  getOpenInvoices,
  getVoucherAmount,
  PAYMENT_METHOD_LABELS,
  summarizeVouchers,
  type PaymentMethod,
  type VoucherKind,
  type VoucherTargetMode,
} from "@/lib/voucher-utils";
import type { JEntry } from "@/lib/demo-data";

const PAGE_SIZE = 20;

export function VouchersManager() {
  const {
    entries,
    accounts,
    parties,
    submitEntry,
    updateDraft,
    deleteDraft,
    postDraft,
    reverseEntry,
    openModal,
    toast,
    rates,
    money,
    storageReady,
    storageError,
    company,
  } = useApp();

  // Form state
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [kind, setKind] = useState<VoucherKind>("receipt");
  const [targetMode, setTargetMode] = useState<VoucherTargetMode>("invoice");
  const [date, setDate] = useState(localISODate);
  const [partyId, setPartyId] = useState("");
  const [counterAcc, setCounterAcc] = useState(() =>
    accounts.find((a) => a.leaf && a.code === "5208")?.code ?? "",
  );
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [cashCode, setCashCode] = useState(() => {
    const match = accounts.find(
      (a) => a.leaf && (a.role === "cash" || a.role === "bank") && (a.cur ?? company.baseCurrency) === company.baseCurrency,
    );
    return match?.code ?? accounts.find((a) => a.leaf && (a.role === "cash" || a.role === "bank"))?.code ?? "";
  });
  const [rateStr, setRateStr] = useState("1");
  const [amount, setAmount] = useState("");
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [refNo, setRefNo] = useState("");
  const [attachment, setAttachment] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  // Register filters
  const [showFilters, setShowFilters] = useState(false);
  const [fKind, setFKind] = useState<"all" | VoucherKind>("all");
  const [fStatus, setFStatus] = useState<"all" | "posted" | "draft" | "reversed">("all");
  const [fCur, setFCur] = useState<"all" | CurCode>("all");
  const [fMethod, setFMethod] = useState<"all" | PaymentMethod>("all");
  const [fFrom, setFFrom] = useState("");
  const [fTo, setFTo] = useState("");
  const [search, setSearch] = useState("");
  const [pageState, setPageState] = useState({ key: "", count: PAGE_SIZE });

  // Modals
  const [printEntry, setPrintEntry] = useState<JEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<JEntry | null>(null);
  const [reverseTarget, setReverseTarget] = useState<JEntry | null>(null);
  const [reverseReason, setReverseReason] = useState("");

  const isReceipt = kind === "receipt";
  const cashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")),
    [accounts],
  );
  const counterAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.leaf &&
          a.role !== "cash" &&
          a.role !== "bank" &&
          a.role !== "ar" &&
          a.role !== "ap",
      ),
    [accounts],
  );
  const availableParties = useMemo(
    () =>
      parties.filter(
        (p) => p.kind === (isReceipt ? "customer" : "supplier") && p.active !== false,
      ),
    [parties, isReceipt],
  );

  const selectedParty = availableParties.find((p) => p.id === partyId);
  const selectedCounter = counterAccounts.find((a) => a.code === counterAcc);
  const selectedCash = cashAccounts.find((a) => a.code === cashCode);
  const rateNum = cur === company.baseCurrency ? 1 : Number(rateStr) || 1;
  const parsedAmount = round2(Number(amount) || 0);

  // Only open (unpaid / partially paid) invoices!
  const openInvoices = useMemo(
    () =>
      getOpenInvoices(entries, {
        voucherKind: kind,
        partyId: partyId || undefined,
        cur,
      }),
    [entries, kind, partyId, cur],
  );

  const cashBal = selectedCash
    ? computeCashBalanceInCur(entries, selectedCash.code, company.baseCurrency)
    : 0;
  const partyBal = useMemo(
    () =>
      partyId
        ? computePartyBalanceByCurrency(
            entries,
            partyId,
            isReceipt ? "customer" : "supplier",
          )
        : null,
    [entries, partyId, isReceipt],
  );

  const allocatedEntries = useMemo(() => {
    if (targetMode !== "invoice") return [];
    return openInvoices
      .map((inv) => {
        const val = round2(Math.max(0, Number(allocMap[inv.entry.id] ?? "0") || 0));
        return { inv, val };
      })
      .filter((x) => x.val > 0);
  }, [targetMode, openInvoices, allocMap]);

  const allocatedSum = round2(allocatedEntries.reduce((s, x) => s + x.val, 0));

  const handleKindChange = (next: VoucherKind) => {
    setKind(next);
    setPartyId("");
    setAllocMap({});
    setErrors([]);
  };

  const handleCashChange = (code: string) => {
    setCashCode(code);
    const acc = cashAccounts.find((a) => a.code === code);
    const nextCur: CurCode = acc?.cur ?? cur;
    setCur(nextCur);
    setRateStr(String(nextCur === company.baseCurrency ? 1 : rates[nextCur] ?? 1));
    setAllocMap({});
  };

  const handleAutoFifo = () => {
    if (!openInvoices.length) {
      toast("info", "لا توجد فواتير مفتوحة لهذا الطرف وهذه العملة");
      return;
    }
    const targetAmt =
      parsedAmount > 0
        ? parsedAmount
        : round2(openInvoices.reduce((s, i) => s + i.remaining, 0));
    const { allocations } = allocateFifo(openInvoices, targetAmt);
    const nextMap: Record<string, string> = {};
    for (const a of allocations) nextMap[a.entryId] = String(a.amount);
    setAllocMap(nextMap);
    if (parsedAmount <= 0) setAmount(String(targetAmt));
  };

  const resetForm = () => {
    setEditingDraftId(null);
    setAmount("");
    setAllocMap({});
    setRefNo("");
    setAttachment(null);
    setNote("");
    setErrors([]);
  };

  const loadIntoForm = (entry: JEntry, asEditDraft: boolean) => {
    const doc = entry.document;
    const k: VoucherKind = entry.type === "payment" ? "payment" : "receipt";
    setEditingDraftId(asEditDraft ? entry.id : null);
    setKind(k);
    setDate(asEditDraft ? entry.date : localISODate());
    setCur(entry.cur);
    setRateStr(String(entry.rate));
    if (doc?.settlementAccount) setCashCode(doc.settlementAccount);
    setPaymentMethod(doc?.paymentMethod ?? "cash");
    setRefNo(asEditDraft ? entry.refNo ?? "" : "");
    setAttachment(asEditDraft ? entry.attachment ?? null : null);
    setNote(doc?.note ?? entry.desc);
    setAmount(String(getVoucherAmount(entry)));
    if (doc?.targetMode === "account") {
      setTargetMode("account");
      setCounterAcc(doc.targetAccountCode ?? "");
      setPartyId("");
    } else if (doc?.allocations?.length && asEditDraft) {
      setTargetMode("invoice");
      setPartyId(doc.partyId);
      const m: Record<string, string> = {};
      for (const a of doc.allocations) m[a.entryId] = String(a.amount);
      setAllocMap(m);
    } else {
      setTargetMode("party");
      setPartyId(doc?.partyId ?? "");
      setAllocMap({});
    }
    setErrors([]);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSave = (mode: "post" | "draft") => {
    const errs: string[] = [];
    const validDate =
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(`${date}T00:00:00Z`)) &&
      new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
    if (!validDate) errs.push("تاريخ السند غير صالح.");
    if (!selectedCash) errs.push("اختر صندوقاً أو بنكاً صالحاً.");
    if (selectedCash?.cur && selectedCash.cur !== cur) {
      errs.push(`الحساب «${selectedCash.name}» مخصص لعملة ${selectedCash.cur}.`);
    }
    if (!Number.isFinite(rateNum) || rateNum <= 0) errs.push("سعر الصرف يجب أن يكون رقماً موجباً.");
    if (targetMode === "account" && !selectedCounter) errs.push("اختر الحساب المقابل.");
    if ((targetMode === "party" || targetMode === "invoice") && !selectedParty) {
      errs.push(`اختر ${isReceipt ? "عميل" : "مورد"} نشط.`);
    }
    if (targetMode === "invoice") {
      if (allocatedEntries.length === 0) errs.push("اختر فاتورة واحدة على الأقل أو اضغط توزيع تلقائي (FIFO).");
      for (const { inv, val } of allocatedEntries) {
        if (val > inv.remaining + 0.005) {
          errs.push(`المبلغ المخصص للفاتورة ${inv.entry.no} يتجاوز المتبقي (${fmtMoney(inv.remaining, cur)}).`);
        }
      }
    }

    const finalAmount =
      targetMode === "invoice" ? allocatedSum : parsedAmount;

    if (finalAmount <= 0) errs.push("أدخل مبلغاً أكبر من صفر.");
    if (
      mode === "post" &&
      !isReceipt &&
      selectedCash &&
      finalAmount > cashBal + 0.000001
    ) {
      errs.push(
        `رصيد «${selectedCash.name}» (${fmtMoney(cashBal, cur)}) غير كافٍ لإتمام سند الصرف.`,
      );
    }

    if (errs.length) {
      setErrors(errs);
      return;
    }

    const effectivePartyMode: "party" | "account" =
      targetMode === "account" ? "account" : "party";
    const targetName =
      effectivePartyMode === "party" ? selectedParty!.name : selectedCounter!.name;
    const allocs =
      targetMode === "invoice"
        ? allocatedEntries.map(({ inv, val }) => ({
            entryId: inv.entry.id,
            entryNo: inv.entry.no,
            amount: val,
          }))
        : undefined;
    const invSummary = allocs?.length
      ? ` لتسوية ${allocs.map((a) => a.entryNo).join("، ")}`
      : "";
    const descText =
      note.trim() ||
      `${isReceipt ? "سند قبض من" : "سند صرف إلى"} ${targetName}${invSummary}`;

    const lines = buildVoucherJournalLines({
      kind,
      targetMode: effectivePartyMode,
      settlementAccount: selectedCash!.code,
      partyId: effectivePartyMode === "party" ? partyId : undefined,
      counterAccount: effectivePartyMode === "account" ? counterAcc : undefined,
      amount: finalAmount,
      memo: descText,
    });

    const payload = {
      date,
      desc: descText,
      type: kind,
      cur,
      rate: rateNum,
      auto: !!allocs?.length,
      refNo: refNo.trim() || undefined,
      attachment: attachment ?? undefined,
      lines,
      document: {
        kind,
        partyId: effectivePartyMode === "party" ? partyId : "",
        partyName: targetName,
        targetMode: effectivePartyMode,
        targetAccountCode: effectivePartyMode === "account" ? counterAcc : undefined,
        targetAccountName: effectivePartyMode === "account" ? selectedCounter!.name : undefined,
        paymentMethod,
        paidAmount: finalAmount,
        dueAmount:
          targetMode === "invoice"
            ? round2(
                allocatedEntries.reduce((s, x) => s + Math.max(0, x.inv.remaining - x.val), 0),
              )
            : 0,
        settlementAccount: selectedCash!.code,
        originalEntryId: allocs?.length === 1 ? allocs[0].entryId : undefined,
        allocatedAmount: allocs?.length ? allocatedSum : undefined,
        allocations: allocs,
        note: note.trim() || undefined,
        lines: [],
      },
    };

    const res = editingDraftId
      ? updateDraft(editingDraftId, payload, mode)
      : submitEntry(payload, mode);

    if (!res.ok) {
      setErrors(res.errors);
      return;
    }

    toast(
      "success",
      mode === "draft" ? "تم حفظ السند كمسودة" : "تم ترحيل السند بنجاح",
      res.entry!.no,
    );
    resetForm();
    setPrintEntry(res.entry!);
  };

  // Register filtering & pagination
  const filterKey = `${fKind}|${fStatus}|${fCur}|${fMethod}|${fFrom}|${fTo}|${search}`;
  const visibleCount = pageState.key === filterKey ? pageState.count : PAGE_SIZE;
  const filteredVouchers = useMemo(
    () =>
      filterVouchers(entries, {
        kind: fKind,
        status: fStatus,
        cur: fCur,
        paymentMethod: fMethod,
        from: fFrom,
        to: fTo,
        search,
      }),
    [entries, fKind, fStatus, fCur, fMethod, fFrom, fTo, search],
  );
  const summary = useMemo(() => summarizeVouchers(filteredVouchers), [filteredVouchers]);
  const visibleVouchers = filteredVouchers.slice(0, visibleCount);

  const handleConfirmReverse = () => {
    if (!reverseTarget) return;
    if (reverseEntry(reverseTarget.id, reverseReason.trim() || "عكس سند من السجل")) {
      toast("success", "تم عكس السند", reverseTarget.no);
    }
    setReverseTarget(null);
    setReverseReason("");
  };

  if (!storageReady) return <div className="p-6 text-sm text-muted">جارٍ تحميل البيانات المحلية…</div>;
  if (storageError) {
    return (
      <div className="rounded-xl border border-bad/30 bg-bad-soft p-5 text-sm text-bad">
        {storageError}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-6">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted">العمليات المالية / سندات القبض والصرف</p>
          <h1 className="text-2xl font-extrabold text-navy-900">سندات القبض والصرف</h1>
          <p className="text-xs text-muted">
            تسوية فاتورة أو عدة فواتير (FIFO)، أو سند حر لحساب عام، مع طباعة A4/80mm وQR وواتساب.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-line bg-white p-0.5 text-xs shadow-sm">
            <button
              type="button"
              onClick={() => handleKindChange("receipt")}
              className={`rounded-md px-3 py-1.5 font-bold ${isReceipt ? "bg-ok-btn text-white" : "text-muted hover:text-ink"}`}
            >
              سند قبض
            </button>
            <button
              type="button"
              onClick={() => handleKindChange("payment")}
              className={`rounded-md px-3 py-1.5 font-bold ${!isReceipt ? "bg-bad-btn text-white" : "text-muted hover:text-ink"}`}
            >
              سند صرف
            </button>
          </div>
          <Btn size="sm" variant="outline" onClick={() => window.print()}>
            <Printer size={14} /> طباعة السجل
          </Btn>
        </div>
      </header>

      {/* Builder Card */}
      <section className="no-print rounded-xl border border-line bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-extrabold text-navy-900">
              {editingDraftId
                ? `تعديل مسودة ${isReceipt ? "سند قبض" : "سند صرف"}`
                : isReceipt
                  ? "إنشاء سند قبض"
                  : "إنشاء سند صرف"}
            </h2>
            <div className="inline-flex rounded-lg border border-line bg-paper p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTargetMode("invoice")}
                className={`rounded-md px-2.5 py-1 font-bold ${targetMode === "invoice" ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}
              >
                تسوية فواتير
              </button>
              <button
                type="button"
                onClick={() => setTargetMode("party")}
                className={`rounded-md px-2.5 py-1 font-bold ${targetMode === "party" ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}
              >
                {isReceipt ? "دفعة عميل" : "دفعة مورد"}
              </button>
              <button
                type="button"
                onClick={() => setTargetMode("account")}
                className={`rounded-md px-2.5 py-1 font-bold ${targetMode === "account" ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}
              >
                حساب عام
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {targetMode !== "account" && (
              <Btn
                size="sm"
                variant="outline"
                onClick={() =>
                  openModal({
                    kind: "quick-account",
                    defaultKind: isReceipt ? "customer" : "supplier",
                  })
                }
              >
                <Plus size={13} /> {isReceipt ? "عميل سريع" : "مورد سريع"}
              </Btn>
            )}
            {editingDraftId && (
              <Btn size="sm" onClick={resetForm}>
                إلغاء التعديل
              </Btn>
            )}
          </div>
        </div>

        <ErrorList errors={errors} />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-semibold text-muted">
            التاريخ
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
            />
          </label>
          <label className="text-xs font-semibold text-muted lg:col-span-2">
            {targetMode === "account" ? "الحساب المقابل" : isReceipt ? "العميل" : "المورد"}
            {targetMode === "account" ? (
              <select
                value={counterAcc}
                onChange={(e) => setCounterAcc(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
              >
                {counterAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} – {a.name}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  setAllocMap({});
                }}
                className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
              >
                <option value="">اختر {isReceipt ? "العميل" : "المورد"}…</option>
                {availableParties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </label>
          <label className="text-xs font-semibold text-muted">
            {isReceipt ? "الصندوق / البنك المستلِم" : "الصندوق / البنك الدافع"}
            <select
              value={cashCode}
              onChange={(e) => handleCashChange(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
            >
              {cashAccounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.name} ({a.cur ?? company.baseCurrency})
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted">
            سعر الصرف ({cur})
            <input
              type="number"
              min="0.0001"
              step="any"
              disabled={cur === company.baseCurrency}
              value={cur === company.baseCurrency ? "1" : rateStr}
              onChange={(e) => setRateStr(e.target.value)}
              className="num mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink disabled:bg-slate-100"
            />
          </label>
        </div>

        {/* Party / Cash Live Balances */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
          {selectedCash && (
            <span className="text-muted">
              رصيد {selectedCash.name}:{" "}
              <b className={`num ${cashBal < 0 ? "text-bad" : "text-navy-900"}`}>
                {fmtMoney(cashBal, cur)}
              </b>
            </span>
          )}
          {partyBal && (
            <>
              <span className="text-line">|</span>
              <span className="text-muted">
                رصيد الطرف (أساسي): <b className="num text-navy-900">{money(partyBal.baseBalance)}</b>
              </span>
              {CUR_CODES.filter((c) => Math.abs(partyBal.byCurrency[c] ?? 0) > 0.005).map((c) => (
                <Badge key={c} tone="blue">
                  {fmtMoney(partyBal.byCurrency[c] ?? 0, c)}
                </Badge>
              ))}
            </>
          )}
        </div>

        {/* Open Invoices Multi-Allocation Table */}
        {targetMode === "invoice" && (
          <div className="mt-3 rounded-lg border border-line">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-navy-50/70 px-3 py-2">
              <div className="text-xs font-bold text-navy-900">
                الفواتير المفتوحة ({openInvoices.length})
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="مبلغ للتوزيع…"
                  className="num h-8 w-32 rounded-md border border-line bg-white px-2 text-xs"
                />
                <Btn size="sm" variant="outline" onClick={handleAutoFifo} disabled={!openInvoices.length}>
                  <Wand2 size={13} /> توزيع تلقائي (FIFO)
                </Btn>
              </div>
            </div>

            {openInvoices.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-muted">
                {partyId
                  ? `لا توجد فواتير مفتوحة لهذا ${isReceipt ? "العميل" : "المورد"} بعملة ${CURRENCIES[cur].name}. يمكنك التبديل إلى «دفعة ${isReceipt ? "عميل" : "مورد"}» لسداد تحت الحساب.`
                  : `اختر ${isReceipt ? "عميلاً" : "مورداً"} لعرض فواتيره المفتوحة فقط.`}
              </div>
            ) : (
              <div className="divide-y divide-line text-xs">
                {openInvoices.map((inv) => (
                  <div
                    key={inv.entry.id}
                    className="grid grid-cols-1 items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_auto_auto_140px]"
                  >
                    <div>
                      <span className="font-mono font-bold text-blue-mid" dir="ltr">
                        {inv.entry.no}
                      </span>
                      <span className="ms-2 text-muted">{fmtDate(inv.entry.date)}</span>
                      {!partyId && <span className="ms-2 font-semibold text-ink">{inv.partyName}</span>}
                    </div>
                    <div className="text-muted">
                      المتبقي: <b className="num text-bad">{fmtMoney(inv.remaining, cur)}</b>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAllocMap((m) => ({ ...m, [inv.entry.id]: String(inv.remaining) }))
                      }
                      className="rounded border border-line px-2 py-1 text-[11px] font-bold text-navy-800 hover:bg-surface-2"
                    >
                      كامل
                    </button>
                    <input
                      type="number"
                      min="0"
                      max={inv.remaining}
                      step="any"
                      value={allocMap[inv.entry.id] ?? ""}
                      onChange={(e) =>
                        setAllocMap((m) => ({ ...m, [inv.entry.id]: e.target.value }))
                      }
                      placeholder="0"
                      className="num h-8 w-full rounded-md border border-line px-2 text-xs font-bold"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Amount, Payment Method, RefNo, Note, Attachment */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {targetMode !== "invoice" ? (
            <label className="text-xs font-bold text-muted">
              المبلغ ({CURRENCIES[cur].name})
              <input
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="num mt-1 h-9 w-full rounded-md border border-line px-2 text-sm font-bold text-navy-900"
              />
            </label>
          ) : (
            <div className="rounded-lg bg-navy-50 px-3 py-1.5">
              <div className="text-[10px] font-bold text-muted">إجمالي المخصص</div>
              <div className="num text-sm font-extrabold text-navy-900">
                {fmtMoney(allocatedSum, cur)}
              </div>
            </div>
          )}

          <label className="text-xs font-bold text-muted">
            طريقة الدفع
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-xs text-ink"
            >
              {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-bold text-muted">
            رقم المرجع / الشيك
            <input
              value={refNo}
              onChange={(e) => setRefNo(e.target.value)}
              placeholder="اختياري…"
              dir="ltr"
              className="num mt-1 h-9 w-full rounded-md border border-line px-2 text-xs text-ink"
            />
          </label>

          <label className="text-xs font-bold text-muted">
            البيان والمرفق
            <div className="mt-1 flex gap-1.5">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="تلقائي إن تُرك فارغاً…"
                className="h-9 min-w-0 flex-1 rounded-md border border-line px-2 text-xs text-ink"
              />
              <ReceiptCameraButton imageName={attachment} onPick={(n) => setAttachment(n)} />
            </div>
          </label>
        </div>

        {/* Tafqeet + Submit */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper/60 px-3 py-2 text-xs">
          <div>
            <span className="font-bold text-muted">التفقيط: </span>
            <span className="font-bold text-navy-900">
              {tafqeet(targetMode === "invoice" ? allocatedSum : parsedAmount, cur)}
            </span>
          </div>
          {attachment && (
            <span className="inline-flex items-center gap-1 font-bold text-ok">
              <Paperclip size={13} /> {attachment}
            </span>
          )}
        </div>

        {!isReceipt &&
          (targetMode === "invoice" ? allocatedSum : parsedAmount) > cashBal + 0.005 && (
            <div className="mt-2 flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs font-bold text-warn">
              <AlertTriangle size={15} />
              <span>رصيد الصندوق/البنك الحالي ({fmtMoney(cashBal, cur)}) غير كافٍ للصرف.</span>
            </div>
          )}

        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <Btn variant="outline" onClick={() => handleSave("draft")}>
            <Save size={14} /> حفظ كمسودة
          </Btn>
          <Btn variant={isReceipt ? "success" : "primary"} onClick={() => handleSave("post")}>
            <Send size={14} /> {editingDraftId ? "تحديث وترحيل السند" : "حفظ وترحيل السند"}
          </Btn>
        </div>
      </section>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-3">
          <div className="text-[11px] font-bold text-muted">عدد السندات</div>
          <div className="num mt-1 text-lg font-extrabold text-navy-900">{summary.postedCount}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-3">
          <div className="text-[11px] font-bold text-muted">إجمالي القبض</div>
          <div className="num mt-1 text-lg font-extrabold text-ok">{money(summary.receiptBase)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-3">
          <div className="text-[11px] font-bold text-muted">إجمالي الصرف</div>
          <div className="num mt-1 text-lg font-extrabold text-bad">{money(summary.paymentBase)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-3">
          <div className="text-[11px] font-bold text-muted">صافي الحركة</div>
          <div className={`num mt-1 text-lg font-extrabold ${summary.netBase >= 0 ? "text-ok" : "text-bad"}`}>
            {money(summary.netBase)}
          </div>
        </div>
      </div>

      {/* Register Section */}
      <section className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
          <h2 className="text-sm font-extrabold text-navy-900">
            سجل السندات ({filteredVouchers.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute start-2.5 top-2.5 text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث برقم السند، الطرف، المرجع…"
                className="h-9 w-56 rounded-lg border border-line bg-paper/60 ps-8 pe-2 text-xs text-ink"
              />
            </div>
            <Btn size="sm" variant="outline" onClick={() => setShowFilters((v) => !v)}>
              <Filter size={13} /> الفلاتر
            </Btn>
          </div>
        </div>

        {showFilters && (
          <div className="no-print grid grid-cols-2 gap-2 border-b border-line bg-paper/50 p-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
            <label className="font-semibold text-muted">
              النوع
              <select value={fKind} onChange={(e) => setFKind(e.target.value as typeof fKind)} className="mt-1 h-8 w-full rounded border border-line bg-white px-2">
                <option value="all">الكل</option>
                <option value="receipt">قبض</option>
                <option value="payment">صرف</option>
              </select>
            </label>
            <label className="font-semibold text-muted">
              الحالة
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value as typeof fStatus)} className="mt-1 h-8 w-full rounded border border-line bg-white px-2">
                <option value="all">الكل</option>
                <option value="posted">مرحّل</option>
                <option value="draft">مسودة</option>
                <option value="reversed">معكوس</option>
              </select>
            </label>
            <label className="font-semibold text-muted">
              العملة
              <select value={fCur} onChange={(e) => setFCur(e.target.value as typeof fCur)} className="mt-1 h-8 w-full rounded border border-line bg-white px-2">
                <option value="all">كل العملات</option>
                {CUR_CODES.map((c) => (
                  <option key={c} value={c}>{CURRENCIES[c].name}</option>
                ))}
              </select>
            </label>
            <label className="font-semibold text-muted">
              طريقة الدفع
              <select value={fMethod} onChange={(e) => setFMethod(e.target.value as typeof fMethod)} className="mt-1 h-8 w-full rounded border border-line bg-white px-2">
                <option value="all">الكل</option>
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
                ))}
              </select>
            </label>
            <label className="font-semibold text-muted">
              من تاريخ
              <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className="mt-1 h-8 w-full rounded border border-line bg-white px-2" />
            </label>
            <label className="font-semibold text-muted">
              إلى تاريخ
              <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} className="mt-1 h-8 w-full rounded border border-line bg-white px-2" />
            </label>
          </div>
        )}

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[780px] text-right text-xs">
            <thead className="bg-navy-50 font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2.5">التاريخ</th>
                <th className="px-3 py-2.5">رقم السند</th>
                <th className="px-3 py-2.5">النوع</th>
                <th className="px-3 py-2.5">الطرف / الحساب</th>
                <th className="px-3 py-2.5">الطريقة</th>
                <th className="px-3 py-2.5">المبلغ</th>
                <th className="px-3 py-2.5 text-center">الحالة</th>
                <th className="no-print px-2 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleVouchers.map((entry) => {
                const isRec = entry.type === "receipt";
                const doc = entry.document;
                const amt = getVoucherAmount(entry);
                const isDraft = entry.status === "draft";
                const canReverse = entry.status === "posted" && !entry.reversedBy;
                const labelName =
                  doc?.partyName || doc?.targetAccountName || entry.desc;
                return (
                  <tr key={entry.id} className={entry.reversedBy ? "opacity-60" : ""}>
                    <td className="whitespace-nowrap px-3 py-2.5">{fmtDate(entry.date)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-bold text-blue-mid" dir="ltr">
                      {entry.no}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Badge tone={isRec ? "green" : "red"}>
                        {isRec ? "قبض" : "صرف"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-ink">{labelName}</div>
                      {entry.refNo && (
                        <div className="num text-[10px] text-muted" dir="ltr">#{entry.refNo}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted">
                      {PAYMENT_METHOD_LABELS[doc?.paymentMethod ?? "cash"]}
                    </td>
                    <td className={`num whitespace-nowrap px-3 py-2.5 font-bold ${isRec ? "text-ok" : "text-bad"}`}>
                      {fmtMoney(amt, entry.cur)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-center">
                      {entry.reversedBy ? (
                        <Badge tone="red">معكوس</Badge>
                      ) : isDraft ? (
                        <Badge tone="amber">مسودة</Badge>
                      ) : (
                        <Badge tone="navy">مرحّل</Badge>
                      )}
                    </td>
                    <td className="no-print whitespace-nowrap px-2 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" onClick={() => setPrintEntry(entry)} title="طباعة A4 / حراري + QR" className="rounded p-1.5 text-navy-800 hover:bg-blue-soft hover:text-blue-mid">
                          <Printer size={14} />
                        </button>
                        <button type="button" onClick={() => setPrintEntry(entry)} title="مشاركة واتساب" className="rounded p-1.5 text-ok hover:bg-ok-soft">
                          <MessageCircle size={14} />
                        </button>
                        <button type="button" onClick={() => loadIntoForm(entry, false)} title="تكرار" className="rounded p-1.5 text-navy-800 hover:bg-surface-3">
                          <Copy size={14} />
                        </button>
                        {isDraft && (
                          <>
                            <button type="button" onClick={() => postDraft(entry.id)} title="ترحيل" className="rounded p-1.5 text-ok hover:bg-ok-soft">
                              <CheckCircle2 size={14} />
                            </button>
                            <button type="button" onClick={() => setDeleteTarget(entry)} title="حذف المسودة" className="rounded p-1.5 text-bad hover:bg-bad-soft">
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                        {canReverse && (
                          <button type="button" onClick={() => setReverseTarget(entry)} title="عكس السند" className="rounded p-1.5 text-bad hover:bg-bad-soft">
                            <Undo2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {visibleVouchers.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted">
                    لا توجد سندات مطابقة للبحث أو الفلاتر الحالية.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="divide-y divide-line md:hidden">
          {visibleVouchers.map((entry) => {
            const isRec = entry.type === "receipt";
            const doc = entry.document;
            const amt = getVoucherAmount(entry);
            const isDraft = entry.status === "draft";
            return (
              <div key={entry.id} className="space-y-2 p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={isRec ? "green" : "red"}>{isRec ? "قبض" : "صرف"}</Badge>
                      <span className="font-mono font-bold text-blue-mid" dir="ltr">{entry.no}</span>
                    </div>
                    <div className="mt-1 font-bold text-ink">
                      {doc?.partyName || doc?.targetAccountName || entry.desc}
                    </div>
                    <div className="text-[11px] text-muted">
                      {fmtDate(entry.date)} · {PAYMENT_METHOD_LABELS[doc?.paymentMethod ?? "cash"]}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className={`num text-sm font-extrabold ${isRec ? "text-ok" : "text-bad"}`}>
                      {fmtMoney(amt, entry.cur)}
                    </div>
                    <div className="mt-1">
                      {entry.reversedBy ? (
                        <Badge tone="red">معكوس</Badge>
                      ) : isDraft ? (
                        <Badge tone="amber">مسودة</Badge>
                      ) : (
                        <Badge tone="navy">مرحّل</Badge>
                      )}
                    </div>
                  </div>
                </div>
                <div className="no-print flex flex-wrap gap-1.5 border-t border-line/60 pt-2">
                  <Btn size="sm" variant="outline" onClick={() => setPrintEntry(entry)}>
                    <Printer size={12} /> طباعة / QR
                  </Btn>
                  <Btn size="sm" variant="outline" onClick={() => loadIntoForm(entry, false)}>
                    <Copy size={12} /> تكرار
                  </Btn>
                  {isDraft && (
                    <Btn size="sm" variant="success" onClick={() => postDraft(entry.id)}>
                      <CheckCircle2 size={12} /> ترحيل
                    </Btn>
                  )}
                </div>
              </div>
            );
          })}
          {visibleVouchers.length === 0 && (
            <div className="px-4 py-8 text-center text-xs text-muted">
              لا توجد سندات مطابقة للبحث أو الفلاتر الحالية.
            </div>
          )}
        </div>

        {visibleVouchers.length < filteredVouchers.length && (
          <div className="no-print flex justify-center border-t border-line bg-paper/40 p-3">
            <Btn
              size="sm"
              onClick={() => setPageState({ key: filterKey, count: visibleCount + PAGE_SIZE })}
            >
              عرض المزيد ({filteredVouchers.length - visibleVouchers.length} سند متبقٍ)
            </Btn>
          </div>
        )}

        {/* Register Footer (non-overlapping inside card) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper/70 px-4 py-3 text-xs">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span className="font-bold text-ok">
              قبض: <b className="num">{money(summary.receiptBase)}</b>
            </span>
            <span className="font-bold text-bad">
              صرف: <b className="num">{money(summary.paymentBase)}</b>
            </span>
            <span className="font-bold text-navy-900">
              صافي: <b className="num">{money(summary.netBase)}</b>
            </span>
          </div>
          <span className="font-semibold text-muted">المسودات: {summary.draftCount}</span>
        </div>
      </section>

      {printEntry && <VoucherPrintModal entry={printEntry} onClose={() => setPrintEntry(null)} />}

      {deleteTarget && (
        <Modal
          title="تأكيد حذف مسودة السند"
          subtitle={`سيتم حذف ${deleteTarget.no} قبل الترحيل.`}
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Btn size="sm" onClick={() => setDeleteTarget(null)}>إلغاء</Btn>
              <Btn
                size="sm"
                variant="danger"
                onClick={() => {
                  const res = deleteDraft(deleteTarget.id);
                  if (res.ok) toast("success", "تم حذف المسودة");
                  else toast("error", "تعذر الحذف", res.error);
                  setDeleteTarget(null);
                }}
              >
                حذف
              </Btn>
            </>
          }
        >
          <p className="text-xs text-ink">{deleteTarget.desc}</p>
        </Modal>
      )}

      {reverseTarget && (
        <Modal
          title="تأكيد عكس السند"
          subtitle={`سيُنشأ قيد عكسي للسند ${reverseTarget.no} ويبقى السجل الأصلي محفوظاً.`}
          size="sm"
          onClose={() => setReverseTarget(null)}
          footer={
            <>
              <Btn size="sm" onClick={() => setReverseTarget(null)}>تراجع</Btn>
              <Btn size="sm" variant="danger" onClick={handleConfirmReverse}>تأكيد العكس</Btn>
            </>
          }
        >
          <label className="block text-xs">
            <span className="mb-1 block font-bold text-navy-800">سبب العكس (اختياري)</span>
            <input
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="مثال: خطأ في المبلغ أو الطرف"
              className={inputCls}
            />
          </label>
        </Modal>
      )}
    </div>
  );
}
