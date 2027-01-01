"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Pencil,
  Plus,
  Printer,
  SplitSquareHorizontal,
  Trash2,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { PendingOpsReconcileBar } from "@/components/ui/PendingOpsReconcileBar";
import {
  cancelPendingOp,
  executeTwoPhaseOp,
  loadPendingOps,
  makeOpKey,
  reconcilePendingOp,
  type PendingOpRecord,
} from "@/lib/op-tx";
import { round2 } from "@/lib/format";
import {
  KDS_STATION_LABELS,
  ORDER_CHANNEL_LABELS,
  SETTLEMENT_METHOD_LABELS,
  buildStarterTables,
  buildTableSettlementEntryInput,
  computeChannelRevenueSummary,
  computeCustomSplitSummary,
  computeKdsElapsedMinutes,
  computeSplitBillShares,
  getKdsSlaLevel,
  mergeTables,
  nextKdsStatus,
  transferTableOrder,
  type DiningTableRecord,
  type HospitalityOpsState,
  type KdsOrderStatus,
  type KdsStation,
  type KdsTicketRecord,
  type OrderChannel,
  type SettlementMethod,
  type TableOrderItem,
  type TableReservationRecord,
  type TableStatus,
} from "@/lib/hospitality-ops";
import { SummaryTile, WasteLoggerPanel, currentHHMM, makeId } from "./shared";

const QUICK_MODIFIERS = ["بدون بصل", "سبايسي", "زيادة جبن", "نفر", "نصف نفر", "بدون صوص", "تغليف منفصل"];

const TABLE_STATUS_LABELS: Record<TableStatus, { label: string; cls: string }> = {
  available: { label: "فارغة", cls: "border-emerald-200 bg-emerald-50/40 text-emerald-900" },
  occupied: { label: "مشغولة", cls: "border-blue-200 bg-blue-50/50 text-blue-900" },
  awaiting_bill: { label: "بانتظار الحساب", cls: "border-amber-300 bg-amber-50/60 text-amber-900" },
};

const KDS_STATUS_LABELS: Record<KdsOrderStatus, { label: string; cls: string }> = {
  new: { label: "جديد", cls: "text-amber-700" },
  preparing: { label: "قيد التحضير", cls: "text-blue-700" },
  ready: { label: "جاهز للتسليم", cls: "text-emerald-700" },
  served: { label: "تم التسليم", cls: "text-slate-500" },
  cancelled: { label: "ملغى", cls: "text-rose-700" },
};

export function RestaurantTab({
  state,
  persist,
  today,
}: {
  state: HospitalityOpsState;
  persist: (next: HospitalityOpsState) => boolean;
  today: string;
}) {
  const { activeCompanyId, company, entries, items, parties, submitEntry, money, toast } = useApp();
  const [pendingOps, setPendingOps] = useState<PendingOpRecord[]>(() =>
    loadPendingOps(activeCompanyId).filter((op) => op.module === "restaurant"),
  );
  const refreshPendingOps = () => {
    setPendingOps(loadPendingOps(activeCompanyId).filter((op) => op.module === "restaurant"));
  };
  useEffect(() => {
    const t = window.setTimeout(() => refreshPendingOps(), 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompanyId]);

  // Live clock for KDS SLA elapsed timers (ticks every 30s)
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Sub-sections toggle
  const [subView, setSubView] = useState<"floor" | "kds" | "reservations" | "reports_waste">("floor");

  // Table CRUD modal
  const [tableModal, setTableModal] = useState<{ mode: "add" | "edit"; table?: DiningTableRecord } | null>(null);
  const [tblLabel, setTblLabel] = useState("");
  const [tblSeats, setTblSeats] = useState("4");
  const [tblSection, setTblSection] = useState("الصالة");

  // Order & KDS form state (NO hardcoded fake prices!)
  const [channel, setChannel] = useState<OrderChannel>("dine_in");
  const [station, setStation] = useState<KdsStation>("kitchen");
  const [selectedTableId, setSelectedTableId] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [waiterName, setWaiterName] = useState("");
  const [pickedItemCode, setPickedItemCode] = useState("");
  const [orderItems, setOrderItems] = useState<TableOrderItem[]>([]);
  const [manualItemsText, setManualItemsText] = useState("");
  const [orderTotal, setOrderTotal] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");
  const [driverName, setDriverName] = useState("");
  const [address, setAddress] = useState("");
  const [selectedMods, setSelectedMods] = useState<string[]>([]);

  // KDS filter & cancel modal
  const [stationFilter, setStationFilter] = useState<"all" | KdsStation>("all");
  const [showServed, setShowServed] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<KdsTicketRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [kotPrint, setKotPrint] = useState<KdsTicketRecord | null>(null);

  // Merge / transfer tables
  const [fromTableId, setFromTableId] = useState("");
  const [toTableId, setToTableId] = useState("");

  // Settle / clear table modal (NEVER silently zeroes an unpaid table!)
  const [settleTable, setSettleTable] = useState<DiningTableRecord | null>(null);
  const [settleMethod, setSettleMethod] = useState<SettlementMethod>("cash");
  const [settlePartyId, setSettlePartyId] = useState("");
  const [settleService, setSettleService] = useState("");
  const [settleTip, setSettleTip] = useState("");
  const [settleTaxRate, setSettleTaxRate] = useState("");

  // Split bill state (equal w/ remainder + custom amounts)
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [splitTotal, setSplitTotal] = useState("");
  const [splitPeople, setSplitPeople] = useState("2");
  const [customShares, setCustomShares] = useState<string[]>(["", ""]);

  // Reservations form state
  const [resDate, setResDate] = useState(today);
  const [resTime, setResTime] = useState("20:00");
  const [resGuest, setResGuest] = useState("");
  const [resPhone, setResPhone] = useState("");
  const [resSize, setResSize] = useState("4");
  const [resTableId, setResTableId] = useState("");
  const [resNote, setResNote] = useState("");

  const activeItems = useMemo(() => items.filter((i) => i.active !== false), [items]);
  const customers = useMemo(() => parties.filter((p) => p.kind === "customer"), [parties]);
  const activeTableId = selectedTableId && state.tables.some((t) => t.id === selectedTableId)
    ? selectedTableId
    : (state.tables[0]?.id ?? "");
  const effectiveFromId = fromTableId && state.tables.some((t) => t.id === fromTableId) ? fromTableId : (state.tables[0]?.id ?? "");
  const effectiveToId = toTableId && state.tables.some((t) => t.id === toTableId) ? toTableId : (state.tables[1]?.id ?? state.tables[0]?.id ?? "");

  const orderItemsSum = useMemo(
    () => round2(orderItems.reduce((s, it) => s + round2(it.qty * it.price), 0)),
    [orderItems],
  );
  const effectiveOrderSubtotal = orderItems.length > 0 ? orderItemsSum : (Number(orderTotal) || 0);

  const channelStats = useMemo(() => computeChannelRevenueSummary(state.kdsTickets), [state.kdsTickets]);

  const equalShares = useMemo(
    () => computeSplitBillShares(Number(splitTotal) || 0, Number(splitPeople) || 1),
    [splitTotal, splitPeople],
  );
  const customSplitRes = useMemo(
    () => computeCustomSplitSummary(Number(splitTotal) || 0, customShares.map((s) => Number(s) || 0)),
    [splitTotal, customShares],
  );

  const filteredTickets = useMemo(() => {
    return state.kdsTickets.filter((k) => {
      if (stationFilter !== "all" && k.station !== stationFilter) return false;
      if (!showServed && (k.status === "served" || k.status === "cancelled")) return false;
      return true;
    });
  }, [state.kdsTickets, stationFilter, showServed]);

  // ---------- Handlers ----------
  const openAddTable = () => {
    setTblLabel("");
    setTblSeats("4");
    setTblSection("الصالة");
    setTableModal({ mode: "add" });
  };
  const openEditTable = (t: DiningTableRecord) => {
    setTblLabel(t.label);
    setTblSeats(String(t.seats));
    setTblSection(t.section || "الصالة");
    setTableModal({ mode: "edit", table: t });
  };
  const saveTable = () => {
    if (!tblLabel.trim()) {
      toast("warn", "أدخل اسم أو رقم الطاولة.");
      return;
    }
    const seats = Math.max(1, Math.floor(Number(tblSeats) || 4));
    if (tableModal?.mode === "edit" && tableModal.table) {
      persist({
        ...state,
        tables: state.tables.map((t) =>
          t.id === tableModal.table!.id
            ? { ...t, label: tblLabel.trim(), seats, section: tblSection.trim() || "الصالة" }
            : t,
        ),
      });
      toast("success", "تم تحديث بيانات الطاولة");
    } else {
      const next: DiningTableRecord = {
        id: makeId("TBL"),
        label: tblLabel.trim(),
        seats,
        section: tblSection.trim() || "الصالة",
        status: "available",
        currentTotal: 0,
      };
      persist({ ...state, tables: [...state.tables, next] });
      setSelectedTableId(next.id);
      toast("success", `تمت إضافة ${next.label}`);
    }
    setTableModal(null);
  };
  const deleteTable = (t: DiningTableRecord) => {
    if (t.currentTotal > 0) {
      toast("warn", "لا يمكن حذف طاولة عليها حساب مفتوح.", "قم بتحصيل أو نقل الحساب أولاً.");
      return;
    }
    persist({ ...state, tables: state.tables.filter((x) => x.id !== t.id) });
    toast("info", `تم حذف ${t.label}`);
  };

  const addPickedItem = () => {
    const it = activeItems.find((x) => x.code === pickedItemCode);
    if (!it) return;
    const price = it.price || 0;
    setOrderItems((prev) => {
      const existing = prev.find((r) => r.itemCode === it.code);
      if (existing) return prev.map((r) => (r.itemCode === it.code ? { ...r, qty: r.qty + 1 } : r));
      return [...prev, { itemCode: it.code, name: it.name, qty: 1, price }];
    });
  };

  const sendToKds = () => {
    const summaryText = orderItems.length > 0
      ? orderItems.map((i) => `${i.qty}× ${i.name}`).join("، ")
      : manualItemsText.trim();
    if (!summaryText) {
      toast("warn", "أضف صنفاً من القائمة أو اكتب تفاصيل الطلب.");
      return;
    }
    const fee = channel === "delivery" ? (Number(deliveryFee) || 0) : 0;
    const ticketTotal = round2(effectiveOrderSubtotal + fee);
    const targetTable = channel === "dine_in" ? state.tables.find((t) => t.id === activeTableId) : undefined;
    if (channel === "dine_in" && !targetTable) {
      toast("warn", "أضف طاولة أولاً أو اختر قناة سفري / توصيل.");
      return;
    }
    const nowIso = new Date().toISOString();
    const ticket: KdsTicketRecord = {
      id: makeId("KDS"),
      channel,
      tableId: targetTable?.id,
      tableOrCustomer: targetTable ? targetTable.label : (customerLabel.trim() || ORDER_CHANNEL_LABELS[channel]),
      station,
      itemsSummary: summaryText,
      itemsDetail: orderItems.length > 0 ? orderItems : undefined,
      modifiers: selectedMods.join(" · "),
      totalAmount: ticketTotal,
      deliveryFee: fee,
      driverName: channel === "delivery" ? driverName.trim() : undefined,
      address: channel === "delivery" ? address.trim() : undefined,
      waiterName: waiterName.trim() || undefined,
      codSettled: channel === "delivery" ? false : undefined,
      status: "new",
      createdAtTime: currentHHMM(),
      createdAtIso: nowIso,
    };
    const nextTables = targetTable
      ? state.tables.map((t) =>
          t.id === targetTable.id
            ? {
                ...t,
                status: "occupied" as TableStatus,
                currentTotal: round2(t.currentTotal + ticketTotal),
                orderNote: summaryText,
                waiterName: waiterName.trim() || t.waiterName,
                openedAtIso: t.openedAtIso || nowIso,
                activeOrderItems: [...(t.activeOrderItems ?? []), ...orderItems],
              }
            : t,
        )
      : state.tables;
    persist({
      ...state,
      tables: nextTables,
      kdsTickets: [ticket, ...state.kdsTickets],
    });
    setOrderItems([]);
    setManualItemsText("");
    setOrderTotal("");
    setSelectedMods([]);
    toast("success", `أُرسل الطلب إلى ${KDS_STATION_LABELS[station]}`);
  };

  const advanceKds = (id: string) => {
    persist({
      ...state,
      kdsTickets: state.kdsTickets.map((k) => (k.id === id ? { ...k, status: nextKdsStatus(k.status) } : k)),
    });
  };

  const confirmCancelTicket = () => {
    if (!cancelTarget) return;
    const reason = cancelReason.trim() || "إلغاء من المشرف";
    const nextTables = cancelTarget.tableId
      ? state.tables.map((t) =>
          t.id === cancelTarget.tableId
            ? { ...t, currentTotal: round2(Math.max(0, t.currentTotal - cancelTarget.totalAmount)) }
            : t,
        )
      : state.tables;
    persist({
      ...state,
      tables: nextTables,
      kdsTickets: state.kdsTickets.map((k) =>
        k.id === cancelTarget.id ? { ...k, status: "cancelled", cancelReason: reason } : k,
      ),
    });
    setCancelTarget(null);
    setCancelReason("");
    toast("info", "تم إلغاء التذكرة وتوثيق السبب");
  };

  const closeTableInState = (tableId: string): boolean =>
    persist({
      ...state,
      tables: state.tables.map((t) =>
        t.id === tableId
          ? {
              ...t,
              status: "available",
              currentTotal: 0,
              orderNote: "",
              mergedWith: undefined,
              waiterName: undefined,
              guestCount: undefined,
              openedAtIso: undefined,
              activeOrderItems: [],
            }
          : t,
      ),
      kdsTickets: state.kdsTickets.map((k) =>
        k.tableId === tableId ? { ...k, settled: true } : k,
      ),
    });

  const handleSettleTable = () => {
    if (!settleTable) return;
    const targetTable = settleTable;
    const entryInp = buildTableSettlementEntryInput({
      date: today,
      tableLabel: targetTable.label,
      subtotal: targetTable.currentTotal,
      serviceCharge: Number(settleService) || 0,
      tip: Number(settleTip) || 0,
      taxRate: Number(settleTaxRate) || 0,
      paymentMethod: settleMethod,
      partyId: settlePartyId || undefined,
      baseCurrency: company.baseCurrency,
    });
    if (!entryInp) {
      if (!closeTableInState(targetTable.id)) return;
      setSettleTable(null);
      setSettleService("");
      setSettleTip("");
      setSettleTaxRate("");
      toast("success", `تم إغلاق ${targetTable.label}`);
      return;
    }

    const opKey = makeOpKey(
      "restaurant",
      "table_settle",
      `${targetTable.id}-${targetTable.openedAtIso || today}-${Math.round(targetTable.currentTotal * 100)}`,
    );
    const result = executeTwoPhaseOp<{ tableId: string; tableLabel: string }>({
      scopeId: activeCompanyId,
      opKey,
      module: "restaurant",
      kind: "table_settle",
      label: `تحصيل وإغلاق ${targetTable.label}`,
      amount: targetTable.currentTotal,
      payload: { tableId: targetTable.id, tableLabel: targetTable.label },
      entryInput: entryInp,
      entries,
      submitEntry,
      persistFinal: () => closeTableInState(targetTable.id),
    });
    refreshPendingOps();

    if (!result.ok) {
      if (result.phase === "pending_save_failed") {
        toast("error", "تم إيقاف التحصيل قبل الترحيل", result.error);
      } else if (result.phase === "journal_failed") {
        toast("error", "تعذر ترحيل فاتورة الطاولة", result.errors.join(" — "));
      } else {
        toast("error", `تم ترحيل القيد #${result.entry.no} وبانتظار المصالحة`, result.error);
      }
      return;
    }

    setSettleTable(null);
    setSettleService("");
    setSettleTip("");
    setSettleTaxRate("");
    if (result.phase === "committed_cleanup_failed") {
      toast("warn", `تم التحصيل وترحيل القيد #${result.entry.no}`, result.warning);
      return;
    }
    toast(
      "success",
      result.reusedExisting
        ? `تم إغلاق ${targetTable.label} ومطابقته مع القيد المرحّل سابقاً (#${result.entry.no})`
        : `تم تحصيل ${targetTable.label} وترحيل القيد (#${result.entry.no})`,
    );
  };

  const handleReconcilePending = (op: PendingOpRecord) => {
    const res = reconcilePendingOp({
      scopeId: activeCompanyId,
      op,
      entries,
      retrySubmitEntry: submitEntry,
      applyFinal: (_entry, pending) => {
        const tableId = (pending.payload as { tableId?: string } | undefined)?.tableId;
        if (!tableId) return true;
        return closeTableInState(tableId);
      },
    });
    refreshPendingOps();
    if (!res.ok) {
      toast(res.phase === "cleanup_failed" ? "warn" : "error", res.error);
      return;
    }
    toast(
      "success",
      res.reposted
        ? `تم ترحيل القيد (#${res.matchedEntry.no}) وإغلاق الطاولة بنجاح.`
        : `تمت المصالحة وإغلاق الطاولة دون تكرار القيد (#${res.matchedEntry.no}).`,
    );
  };

  const handleCancelPending = (op: PendingOpRecord, reason: string) => {
    const res = cancelPendingOp({ scopeId: activeCompanyId, op, entries, reason });
    refreshPendingOps();
    if (!res.ok) {
      toast("error", res.error);
      return;
    }
    toast("info", "تم إلغاء العملية غير المرحّلة وتوثيق السبب في السجل.");
  };

  const handleAddReservation = () => {
    if (!resGuest.trim()) {
      toast("warn", "أدخل اسم صاحب الحجز.");
      return;
    }
    const tbl = state.tables.find((t) => t.id === resTableId);
    const rec: TableReservationRecord = {
      id: makeId("RSV"),
      date: resDate,
      time: resTime,
      guestName: resGuest.trim(),
      phone: resPhone.trim(),
      partySize: Math.max(1, Math.floor(Number(resSize) || 2)),
      tableId: tbl?.id,
      tableLabel: tbl?.label,
      status: "confirmed",
      note: resNote.trim() || undefined,
    };
    persist({ ...state, tableReservations: [rec, ...state.tableReservations] });
    setResGuest("");
    setResPhone("");
    setResNote("");
    toast("success", "تم تثبيت حجز الطاولة");
  };

  const occupiedCount = state.tables.filter((t) => t.status !== "available").length;
  const activeKdsCount = state.kdsTickets.filter((k) => k.status !== "served" && k.status !== "cancelled").length;

  return (
    <div className="space-y-4">
      <PendingOpsReconcileBar
        pendingOps={pendingOps}
        entries={entries}
        onReconcile={handleReconcilePending}
        onCancel={handleCancelPending}
      />
      {/* Sub-navigation segmented bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface-2/60 p-1">
          {([
            { id: "floor", label: `الصالة والطلبات (${state.tables.length})` },
            { id: "kds", label: `شاشة المطبخ KDS (${activeKdsCount})` },
            { id: "reservations", label: `الحجوزات (${state.tableReservations.filter((r) => r.status === "confirmed").length})` },
            { id: "reports_waste", label: "القنوات والهالك" },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                subView === tab.id ? "bg-surface text-navy-900 shadow-xs" : "text-sub hover:text-navy-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>طاولات مشغولة: <strong className="num text-navy-900">{occupiedCount}/{state.tables.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>إيراد التذاكر: <strong className="num text-emerald-700">{money(channelStats.grandTotal)}</strong></span>
        </div>
      </div>

      {/* VIEW 1: FLOOR, TABLES CRUD, ORDER BUILDER & SPLIT BILL */}
      {subView === "floor" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-4">
            {/* Tables Map */}
            <div className="surface-card space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                  <UtensilsCrossed size={16} className="text-accent" /> خريطة الطاولات
                </h2>
                <div className="flex flex-wrap gap-2">
                  {state.tables.length === 0 && (
                    <Btn size="sm" onClick={() => persist({ ...state, tables: buildStarterTables() })} className="whitespace-nowrap">
                      قالب بداية (4 طاولات)
                    </Btn>
                  )}
                  <Btn size="sm" variant="primary" onClick={openAddTable} className="whitespace-nowrap">
                    <Plus size={14} /> إضافة طاولة
                  </Btn>
                </div>
              </div>

              {state.tables.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted space-y-2">
                  <p>لا توجد طاولات مسجلة بعد. أضف طاولات مطعمك أو اضغط «قالب بداية» لإنشاء 4 طاولات سريعة.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {state.tables.map((t) => {
                    const st = TABLE_STATUS_LABELS[t.status];
                    const selected = t.id === activeTableId;
                    return (
                      <div
                        key={t.id}
                        className={`rounded-xl border p-3 transition ${st.cls} ${selected ? "ring-2 ring-accent/40" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTableId(t.id);
                              setChannel("dine_in");
                            }}
                            className="min-w-0 text-right"
                          >
                            <div className="truncate text-sm font-extrabold text-navy-900">{t.label}</div>
                            <div className="text-[11px] text-muted">
                              {t.section || "الصالة"} · {t.seats} مقاعد
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-label={`تعديل ${t.label}`}
                              onClick={() => openEditTable(t)}
                              className="rounded p-1 text-muted hover:bg-white/70 hover:text-navy-900"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              aria-label={`حذف ${t.label}`}
                              onClick={() => deleteTable(t)}
                              className="rounded p-1 text-muted hover:bg-white/70 hover:text-bad"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px] font-bold">
                          <span>{st.label}</span>
                          <span className="num tabular-nums">{money(t.currentTotal)}</span>
                        </div>
                        {t.waiterName && <div className="mt-0.5 truncate text-[10px] text-muted">المباشر: {t.waiterName}</div>}
                        {t.mergedWith && <div className="mt-0.5 truncate text-[10px] font-bold text-indigo-700">مدمجة مع: {t.mergedWith}</div>}
                        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-black/10 pt-2">
                          {t.status === "occupied" && (
                            <button
                              type="button"
                              onClick={() =>
                                persist({
                                  ...state,
                                  tables: state.tables.map((x) => (x.id === t.id ? { ...x, status: "awaiting_bill" } : x)),
                                })
                              }
                              className="text-[10.5px] font-bold text-amber-800 underline"
                            >
                              طلب الحساب
                            </button>
                          )}
                          {t.currentTotal > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSettleTable(t);
                                setSplitTotal(String(t.currentTotal));
                              }}
                              className="text-[10.5px] font-bold text-emerald-800 underline"
                            >
                              تحصيل وإغلاق
                            </button>
                          ) : t.status !== "available" ? (
                            <button
                              type="button"
                              onClick={() =>
                                persist({
                                  ...state,
                                  tables: state.tables.map((x) => (x.id === t.id ? { ...x, status: "available", orderNote: "" } : x)),
                                })
                              }
                              className="text-[10.5px] font-bold text-sub underline"
                            >
                              تفريغ
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Merge / Transfer */}
              {state.tables.length >= 2 && (
                <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
                  <Field label="من طاولة" className="min-w-[120px] flex-1">
                    <select value={effectiveFromId} onChange={(e) => setFromTableId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                      {state.tables.map((t) => <option key={t.id} value={t.id}>{t.label} ({money(t.currentTotal)})</option>)}
                    </select>
                  </Field>
                  <Field label="إلى طاولة" className="min-w-[120px] flex-1">
                    <select value={effectiveToId} onChange={(e) => setToTableId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                      {state.tables.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </Field>
                  <Btn size="sm" onClick={() => {
                    persist({ ...state, tables: mergeTables(state.tables, effectiveFromId, effectiveToId) });
                    toast("success", "تم دمج الطاولتين وجمع الحساب");
                  }} className="whitespace-nowrap">دمج</Btn>
                  <Btn size="sm" onClick={() => {
                    persist({ ...state, tables: transferTableOrder(state.tables, effectiveFromId, effectiveToId) });
                    toast("success", "تم نقل الطلب للطاولة المحددة");
                  }} className="whitespace-nowrap">
                    <ArrowLeftRight size={13} /> نقل
                  </Btn>
                </div>
              )}
            </div>

            {/* Advanced Split Bill */}
            <div className="surface-card space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                  <SplitSquareHorizontal size={16} className="text-indigo-600" /> تقسيم الفاتورة
                </h3>
                <div className="inline-flex rounded-lg border border-line bg-surface-2/60 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setSplitMode("equal")}
                    className={`rounded-md px-2.5 py-1 ${splitMode === "equal" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}
                  >
                    بالتساوي
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode("custom")}
                    className={`rounded-md px-2.5 py-1 ${splitMode === "custom" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}
                  >
                    مبالغ مخصصة
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="إجمالي الفاتورة">
                  <input type="number" min="0" value={splitTotal} onChange={(e) => setSplitTotal(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} />
                </Field>
                {splitMode === "equal" && (
                  <Field label="عدد الأشخاص">
                    <input type="number" min="1" max="30" value={splitPeople} onChange={(e) => setSplitPeople(e.target.value)} className={`${inputCls} num h-9 text-xs`} />
                  </Field>
                )}
              </div>
              {splitMode === "equal" ? (
                <div className="rounded-xl bg-surface-2/50 p-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-muted">حصة الشخص الأول (تشمل الكسر):</span>
                    <strong className="num text-navy-900 tabular-nums">{money(equalShares[0] ?? 0)}</strong>
                  </div>
                  {equalShares.length > 1 && (
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="text-muted">باقي الأشخاص ({equalShares.length - 1}):</span>
                      <strong className="num text-navy-900 tabular-nums">{money(equalShares[1] ?? 0)}</strong>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {customShares.map((val, idx) => (
                      <Field key={idx} label={`شخص ${idx + 1}`}>
                        <input
                          type="number"
                          min="0"
                          value={val}
                          onChange={(e) => setCustomShares((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))}
                          placeholder="0"
                          className={`${inputCls} num h-9 text-xs`}
                        />
                      </Field>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex gap-2">
                      <Btn size="sm" onClick={() => setCustomShares((p) => [...p, ""])}>+ شخص</Btn>
                      {customShares.length > 2 && <Btn size="sm" onClick={() => setCustomShares((p) => p.slice(0, -1))}>− إزالة</Btn>}
                    </div>
                    <span className={`num font-bold tabular-nums ${customSplitRes.balanced ? "text-emerald-700" : "text-amber-700"}`}>
                      الموزّع: {money(customSplitRes.allocated)} · {customSplitRes.balanced ? "متوازن" : `فرق: ${money(customSplitRes.difference)}`}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dispatch Order to KDS */}
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <ChefHat size={16} className="text-orange-600" /> إرسال طلب إلى المطبخ (KDS)
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="القناة">
                <select value={channel} onChange={(e) => setChannel(e.target.value as OrderChannel)} className={`${inputCls} h-9 text-xs`}>
                  <option value="dine_in">محلي (صالة)</option>
                  <option value="takeaway">سفري</option>
                  <option value="delivery">توصيل</option>
                </select>
              </Field>
              <Field label="المحطة">
                <select value={station} onChange={(e) => setStation(e.target.value as KdsStation)} className={`${inputCls} h-9 text-xs`}>
                  <option value="kitchen">المطبخ الرئيسي</option>
                  <option value="grill">الشواية</option>
                  <option value="bar">البار والمشروبات</option>
                </select>
              </Field>
              {channel === "dine_in" ? (
                <Field label="الطاولة">
                  <select value={activeTableId} onChange={(e) => setSelectedTableId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                    {state.tables.length === 0 && <option value="">لا توجد طاولات</option>}
                    {state.tables.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </Field>
              ) : (
                <Field label="اسم العميل / رقم الطلب">
                  <input value={customerLabel} onChange={(e) => setCustomerLabel(e.target.value)} placeholder="سفري / اسم العميل" className={`${inputCls} h-9 text-xs`} />
                </Field>
              )}
              <Field label="المباشر / النادل">
                <input value={waiterName} onChange={(e) => setWaiterName(e.target.value)} placeholder="اختياري" className={`${inputCls} h-9 text-xs`} />
              </Field>
            </div>

            {/* Real menu items picker */}
            {activeItems.length > 0 && (
              <div className="space-y-2 border-t border-line pt-2.5">
                <div className="flex gap-2">
                  <select value={pickedItemCode} onChange={(e) => setPickedItemCode(e.target.value)} className={`${inputCls} h-9 flex-1 text-xs`}>
                    <option value="">اختر وجبة من القائمة...</option>
                    {activeItems.map((it) => (
                      <option key={it.code} value={it.code}>{it.name} — {money(it.price || 0)}</option>
                    ))}
                  </select>
                  <Btn size="sm" onClick={addPickedItem} disabled={!pickedItemCode} className="whitespace-nowrap">+ إضافة</Btn>
                </div>
                {orderItems.length > 0 && (
                  <div className="divide-y divide-line rounded-lg bg-surface-2/40 px-2.5 text-xs">
                    {orderItems.map((r, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="truncate font-bold text-navy-900">{r.qty}× {r.name}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="num tabular-nums">{money(round2(r.qty * r.price))}</span>
                          <button type="button" aria-label={`إزالة ${r.name}`} onClick={() => setOrderItems((p) => p.filter((_, i) => i !== idx))} className="text-bad">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {orderItems.length === 0 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1.4fr_0.6fr]">
                <Field label="تفاصيل الطلب">
                  <input value={manualItemsText} onChange={(e) => setManualItemsText(e.target.value)} placeholder="مثال: 2 مندي لحم، 1 سلطة" className={`${inputCls} h-9 text-xs`} />
                </Field>
                <Field label="مبلغ الطلب">
                  <input type="number" min="0" value={orderTotal} onChange={(e) => setOrderTotal(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} />
                </Field>
              </div>
            )}

            {channel === "delivery" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="رسوم التوصيل">
                  <input type="number" min="0" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} />
                </Field>
                <Field label="المندوب">
                  <input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="الاسم" className={`${inputCls} h-9 text-xs`} />
                </Field>
                <Field label="العنوان">
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="الحي/الشارع" className={`${inputCls} h-9 text-xs`} />
                </Field>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-sub">ملاحظات التحضير السريعة</div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_MODIFIERS.map((m) => {
                  const active = selectedMods.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSelectedMods((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m]))}
                      className={`rounded-md border px-2 py-1 text-[11px] font-bold transition ${
                        active ? "border-accent bg-accent text-white" : "border-line bg-surface-2/50 text-sub hover:border-accent/40"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-2.5 text-xs font-bold">
              <span className="text-muted">إجمالي التذكرة</span>
              <span className="num text-base text-navy-900 tabular-nums">
                {money(round2(effectiveOrderSubtotal + (channel === "delivery" ? (Number(deliveryFee) || 0) : 0)))}
              </span>
            </div>
            <Btn variant="primary" onClick={sendToKds} className="w-full justify-center">
              <Flame size={15} /> إرسال إلى {KDS_STATION_LABELS[station]}
            </Btn>
          </div>
        </div>
      )}

      {/* VIEW 2: LIVE KDS SCREEN WITH STATION FILTERS & SLA TIMERS */}
      {subView === "kds" && (
        <div className="surface-card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-surface-2/50 p-0.5 text-xs font-bold">
              <button type="button" onClick={() => setStationFilter("all")} className={`rounded-md px-2.5 py-1 ${stationFilter === "all" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}>الكل</button>
              {(["kitchen", "grill", "bar"] as KdsStation[]).map((st) => (
                <button key={st} type="button" onClick={() => setStationFilter(st)} className={`rounded-md px-2.5 py-1 ${stationFilter === st ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}>
                  {KDS_STATION_LABELS[st]}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-sub cursor-pointer">
              <input type="checkbox" checked={showServed} onChange={(e) => setShowServed(e.target.checked)} />
              عرض المسلّمة والملغاة
            </label>
          </div>

          {filteredTickets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-8 text-center text-xs text-muted">
              لا توجد تذاكر مطابقة حالياً في شاشة المطبخ.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTickets.map((k) => {
                const elapsed = computeKdsElapsedMinutes(k.createdAtIso, nowMs);
                const sla = getKdsSlaLevel(elapsed);
                const slaCls = k.status === "served" || k.status === "cancelled"
                  ? "text-muted"
                  : sla === "late"
                    ? "text-rose-700"
                    : sla === "warn"
                      ? "text-amber-700"
                      : "text-emerald-700";
                const borderCls = k.status === "served" || k.status === "cancelled"
                  ? "border-line bg-surface-2/30"
                  : sla === "late"
                    ? "border-rose-300 bg-rose-50/40"
                    : sla === "warn"
                      ? "border-amber-300 bg-amber-50/40"
                      : "border-line bg-surface";
                const statusInfo = KDS_STATUS_LABELS[k.status];
                return (
                  <div key={k.id} className={`rounded-xl border p-3.5 text-xs space-y-2 ${borderCls}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-navy-900">{k.tableOrCustomer}</div>
                        <div className="text-[11px] text-muted">
                          {ORDER_CHANNEL_LABELS[k.channel]} · {KDS_STATION_LABELS[k.station]} · <span className="num">{k.createdAtTime}</span>
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1 num text-[11px] font-bold tabular-nums ${slaCls}`}>
                        <Clock size={12} /> {elapsed} د
                      </span>
                    </div>
                    <div className="font-bold text-navy-900 leading-relaxed">{k.itemsSummary}</div>
                    {k.modifiers && <div className="text-[11px] font-semibold text-amber-800">ملاحظات: {k.modifiers}</div>}
                    {k.channel === "delivery" && (k.driverName || k.address) && (
                      <div className="text-[11px] text-muted">
                        مندوب: {k.driverName || "—"} · {k.address || "—"}
                        {!k.codSettled && k.status !== "cancelled" && (
                          <button
                            type="button"
                            onClick={() =>
                              persist({
                                ...state,
                                kdsTickets: state.kdsTickets.map((x) => (x.id === k.id ? { ...x, codSettled: true } : x)),
                              })
                            }
                            className="mr-2 font-bold text-emerald-700 underline"
                          >
                            تحصيل COD
                          </button>
                        )}
                      </div>
                    )}
                    {k.cancelReason && <div className="text-[11px] text-rose-700">سبب الإلغاء: {k.cancelReason}</div>}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                      <span className={`font-extrabold ${statusInfo.cls}`}>{statusInfo.label}</span>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label={`طباعة تذكرة ${k.tableOrCustomer}`} onClick={() => setKotPrint(k)} className="text-sub hover:text-navy-900">
                          <Printer size={14} />
                        </button>
                        {k.status !== "served" && k.status !== "cancelled" && (
                          <>
                            <button type="button" aria-label={`إلغاء تذكرة ${k.tableOrCustomer}`} onClick={() => { setCancelTarget(k); setCancelReason(""); }} className="text-rose-700 hover:opacity-80">
                              <XCircle size={14} />
                            </button>
                            <Btn size="sm" variant="primary" onClick={() => advanceKds(k.id)} className="whitespace-nowrap">
                              {k.status === "new" ? "بدء التحضير" : k.status === "preparing" ? "جاهز" : "تسليم"}
                            </Btn>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: TABLE RESERVATIONS */}
      {subView === "reservations" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <CalendarClock size={16} className="text-accent" /> حجز طاولة مسبق
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="التاريخ"><input type="date" value={resDate} onChange={(e) => setResDate(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="الوقت"><input type="time" value={resTime} onChange={(e) => setResTime(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="اسم الضيف"><input value={resGuest} onChange={(e) => setResGuest(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="الجوال"><input value={resPhone} onChange={(e) => setResPhone(e.target.value)} className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="عدد الأشخاص"><input type="number" min="1" value={resSize} onChange={(e) => setResSize(e.target.value)} className={`${inputCls} num h-9 text-xs`} /></Field>
              <Field label="الطاولة (اختياري)">
                <select value={resTableId} onChange={(e) => setResTableId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                  <option value="">غير محدد</option>
                  {state.tables.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.seats} مقاعد)</option>)}
                </select>
              </Field>
              <Field label="ملاحظة" className="col-span-2"><input value={resNote} onChange={(e) => setResNote(e.target.value)} placeholder="مناسبة خاصة، قسم عوائل..." className={`${inputCls} h-9 text-xs`} /></Field>
            </div>
            <Btn variant="primary" onClick={handleAddReservation} className="w-full justify-center">تأكيد الحجز</Btn>
          </div>
          <div className="surface-card space-y-2.5 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">سجل الحجوزات ({state.tableReservations.length})</h3>
            {state.tableReservations.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">لا توجد حجوزات طاولات حالياً.</p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {state.tableReservations.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-bold text-navy-900">{r.guestName} · <span className="num">{r.partySize}</span> أشخاص</div>
                      <div className="text-[11px] text-muted">
                        <span className="num">{r.date} {r.time}</span> · {r.tableLabel || "أي طاولة"} · {r.phone || "—"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {r.status === "confirmed" && (
                        <>
                          <Btn size="sm" onClick={() => persist({ ...state, tableReservations: state.tableReservations.map((x) => (x.id === r.id ? { ...x, status: "seated" } : x)) })}>
                            <CheckCircle2 size={13} /> جلوس
                          </Btn>
                          <button type="button" onClick={() => persist({ ...state, tableReservations: state.tableReservations.map((x) => (x.id === r.id ? { ...x, status: "cancelled" } : x)) })} className="font-bold text-rose-700">إلغاء</button>
                        </>
                      )}
                      {r.status !== "confirmed" && <span className="font-bold text-muted">{r.status === "seated" ? "حضر" : "ملغى"}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 4: CHANNEL REVENUE SUMMARY & KITCHEN WASTE */}
      {subView === "reports_waste" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryTile label={`محلي (${channelStats.dineInCount})`} value={money(channelStats.dineInTotal)} tone="blue" />
            <SummaryTile label={`سفري (${channelStats.takeawayCount})`} value={money(channelStats.takeawayTotal)} tone="indigo" />
            <SummaryTile label={`توصيل (${channelStats.deliveryCount})`} value={money(channelStats.deliveryTotal)} tone="ok" />
            <SummaryTile label="COD غير محصل" value={money(channelStats.pendingCodTotal)} tone="amber" />
          </div>
          <WasteLoggerPanel
            scope="restaurant"
            title="تسجيل هالك وتالف المطبخ"
            today={today}
            baseCurrency={company.baseCurrency}
            state={state}
            persist={persist}
            submitEntry={submitEntry}
            money={money}
            toast={toast}
          />
        </div>
      )}

      {/* Table Add/Edit Modal */}
      {tableModal && (
        <Modal
          title={tableModal.mode === "edit" ? "تعديل الطاولة" : "إضافة طاولة جديدة"}
          onClose={() => setTableModal(null)}
          size="sm"
          footer={
            <>
              <Btn onClick={() => setTableModal(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={saveTable}>حفظ</Btn>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="اسم / رقم الطاولة"><input value={tblLabel} onChange={(e) => setTblLabel(e.target.value)} placeholder="مثال: طاولة 5 أو VIP 1" className={inputCls} /></Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="عدد المقاعد"><input type="number" min="1" value={tblSeats} onChange={(e) => setTblSeats(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="القسم"><input value={tblSection} onChange={(e) => setTblSection(e.target.value)} placeholder="الصالة / عوائل / خارجي" className={inputCls} /></Field>
            </div>
          </div>
        </Modal>
      )}

      {/* Settle Table Modal */}
      {settleTable && (
        <Modal
          title={`تحصيل وإغلاق ${settleTable.label}`}
          subtitle={`مبلغ الطلبات المسجل: ${money(settleTable.currentTotal)}`}
          onClose={() => setSettleTable(null)}
          size="sm"
          footer={
            <>
              <Btn onClick={() => setSettleTable(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={handleSettleTable}>تحصيل وترحيل القيد</Btn>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="طريقة الدفع">
              <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value as SettlementMethod)} className={inputCls}>
                {(["cash", "bank", "credit"] as SettlementMethod[]).map((m) => (
                  <option key={m} value={m}>{SETTLEMENT_METHOD_LABELS[m]}</option>
                ))}
              </select>
            </Field>
            {settleMethod === "credit" && (
              <Field label="العميل">
                <select value={settlePartyId} onChange={(e) => setSettlePartyId(e.target.value)} className={inputCls}>
                  <option value="">اختر العميل</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            )}
            <div className="grid grid-cols-3 gap-2">
              <Field label="رسوم خدمة"><input type="number" min="0" value={settleService} onChange={(e) => setSettleService(e.target.value)} placeholder="0" className={`${inputCls} num`} /></Field>
              <Field label="إكرامية"><input type="number" min="0" value={settleTip} onChange={(e) => setSettleTip(e.target.value)} placeholder="0" className={`${inputCls} num`} /></Field>
              <Field label="ضريبة %"><input type="number" min="0" value={settleTaxRate} onChange={(e) => setSettleTaxRate(e.target.value)} placeholder="0" className={`${inputCls} num`} /></Field>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-900 flex justify-between">
              <span>الصافي للتحصيل</span>
              <span className="num tabular-nums">
                {money(round2(
                  (settleTable.currentTotal + (Number(settleService) || 0)) * (1 + (Number(settleTaxRate) || 0) / 100) +
                  (Number(settleTip) || 0),
                ))}
              </span>
            </div>
          </div>
        </Modal>
      )}

      {/* Cancel Ticket Modal */}
      {cancelTarget && (
        <Modal
          title="إلغاء تذكرة مطبخ"
          subtitle={cancelTarget.tableOrCustomer}
          onClose={() => setCancelTarget(null)}
          size="sm"
          footer={
            <>
              <Btn onClick={() => setCancelTarget(null)}>تراجع</Btn>
              <Btn variant="danger" onClick={confirmCancelTicket}>تأكيد الإلغاء</Btn>
            </>
          }
        >
          <Field label="سبب الإلغاء">
            <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="مثال: خطأ إدخال، طلب العميل الإلغاء" className={inputCls} />
          </Field>
        </Modal>
      )}

      {/* KOT Thermal Print Modal */}
      {kotPrint && (
        <Modal
          title="تذكرة تحضير المطبخ (KOT)"
          onClose={() => setKotPrint(null)}
          size="sm"
          footer={
            <>
              <Btn onClick={() => setKotPrint(null)}>إغلاق</Btn>
              <Btn variant="primary" onClick={() => printModal(true)}><Printer size={14} /> طباعة</Btn>
            </>
          }
        >
          <div className="mx-auto max-w-[270px] space-y-2.5 rounded-xl border-2 border-dashed border-slate-800 bg-white p-4 text-xs text-slate-900">
            <div className="border-b border-slate-400 pb-2 text-center">
              <div className="text-sm font-black">{KDS_STATION_LABELS[kotPrint.station]}</div>
              <div className="text-[11px] font-bold text-slate-600">{ORDER_CHANNEL_LABELS[kotPrint.channel]} · {kotPrint.createdAtTime}</div>
            </div>
            <div className="font-extrabold text-sm">{kotPrint.tableOrCustomer}</div>
            <div className="rounded bg-slate-100 p-2.5 font-black leading-relaxed">{kotPrint.itemsSummary}</div>
            {kotPrint.modifiers && <div className="rounded border border-amber-300 bg-amber-50 p-2 font-bold text-amber-900">ملاحظات: {kotPrint.modifiers}</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}
