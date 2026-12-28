"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  BedDouble,
  CheckCircle2,
  ClipboardList,
  Moon,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Wrench,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import {
  ROOM_TYPE_LABELS,
  SETTLEMENT_METHOD_LABELS,
  STAY_TYPE_LABELS,
  buildHotelDepositEntryInput,
  buildHotelFolioEntryInput,
  buildNightAuditEntryInput,
  buildStarterRooms,
  computeHotelFolioSummary,
  computeOccupancyRate,
  computeStayNights,
  transferHotelGuest,
  type HospitalityOpsState,
  type HotelRoomRecord,
  type HotelStayType,
  type HousekeepingTaskRecord,
  type RoomStatus,
  type RoomType,
  type SettlementMethod,
} from "@/lib/hospitality-ops";
import { SummaryTile, makeId } from "./shared";

const ROOM_STATUS_INFO: Record<RoomStatus, { label: string; cls: string }> = {
  available: { label: "متاحة", cls: "border-emerald-200 bg-emerald-50/40 text-emerald-900" },
  reserved: { label: "محجوزة", cls: "border-blue-200 bg-blue-50/40 text-blue-900" },
  occupied: { label: "مسكونة", cls: "border-rose-200 bg-rose-50/40 text-rose-900" },
  cleaning: { label: "تنظيف", cls: "border-amber-200 bg-amber-50/50 text-amber-900" },
  maintenance: { label: "صيانة", cls: "border-slate-300 bg-slate-100 text-slate-700" },
};

export function HotelTab({
  state,
  persist,
  today,
}: {
  state: HospitalityOpsState;
  persist: (next: HospitalityOpsState) => void;
  today: string;
}) {
  const { company, parties, submitEntry, money, toast } = useApp();
  const [subView, setSubView] = useState<"rack" | "housekeeping">("rack");
  const [statusFilter, setStatusFilter] = useState<"all" | RoomStatus>("all");
  const [selectedRoomId, setSelectedRoomId] = useState("");

  // Room CRUD modal
  const [roomModal, setRoomModal] = useState<{ mode: "add" | "edit"; room?: HotelRoomRecord } | null>(null);
  const [rmNo, setRmNo] = useState("");
  const [rmFloor, setRmFloor] = useState("1");
  const [rmType, setRmType] = useState<RoomType>("double");
  const [rmRate, setRmRate] = useState("");

  // Per-room isolated drafts so switching rooms never leaks guest/extra fields
  const [checkInDrafts, setCheckInDrafts] = useState<Record<string, {
    name: string;
    idNo: string;
    phone: string;
    nationality: string;
    companions: string;
    stayType: HotelStayType;
    expectedCheckOut: string;
    deposit: string;
    depositMethod: SettlementMethod;
  }>>({});
  const [extraDrafts, setExtraDrafts] = useState<Record<string, { label: string; amount: string }>>({});
  const [checkOutDate, setCheckOutDate] = useState(today);
  const [taxRate, setTaxRate] = useState("");
  const [settleMethod, setSettleMethod] = useState<SettlementMethod>("cash");
  const [settlePartyId, setSettlePartyId] = useState("");

  // Transfer room modal
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState("");

  // Printable Folio modal
  const [folioPrint, setFolioPrint] = useState<{
    room: HotelRoomRecord;
    nights: number;
    checkOut: string;
    summary: ReturnType<typeof computeHotelFolioSummary>;
    paymentMethodLabel: string;
    entryNo?: string;
  } | null>(null);

  // Housekeeping form
  const [hkRoomId, setHkRoomId] = useState("");
  const [hkType, setHkType] = useState<HousekeepingTaskRecord["taskType"]>("cleaning");
  const [hkAssignee, setHkAssignee] = useState("");
  const [hkPriority, setHkPriority] = useState<HousekeepingTaskRecord["priority"]>("normal");
  const [hkNote, setHkNote] = useState("");

  const customers = useMemo(() => parties.filter((p) => p.kind === "customer"), [parties]);
  const occupancy = useMemo(() => computeOccupancyRate(state.rooms), [state.rooms]);
  const visibleRooms = useMemo(
    () => (statusFilter === "all" ? state.rooms : state.rooms.filter((r) => r.status === statusFilter)),
    [state.rooms, statusFilter],
  );
  const selectedRoom = state.rooms.find((r) => r.id === selectedRoomId) ?? state.rooms[0] ?? null;
  const availableTransferRooms = state.rooms.filter((r) => r.status === "available" && r.id !== selectedRoom?.id);

  const gDraft = selectedRoom
    ? (checkInDrafts[selectedRoom.id] ?? {
        name: "",
        idNo: "",
        phone: "",
        nationality: "",
        companions: "0",
        stayType: "nightly" as HotelStayType,
        expectedCheckOut: "",
        deposit: "",
        depositMethod: "cash" as SettlementMethod,
      })
    : null;
  const updateGDraft = (patch: Partial<NonNullable<typeof gDraft>>) => {
    if (!selectedRoom || !gDraft) return;
    setCheckInDrafts((prev) => ({ ...prev, [selectedRoom.id]: { ...gDraft, ...patch } }));
  };

  const eDraft = selectedRoom ? (extraDrafts[selectedRoom.id] ?? { label: "", amount: "" }) : { label: "", amount: "" };
  const updateEDraft = (patch: Partial<typeof eDraft>) => {
    if (!selectedRoom) return;
    setExtraDrafts((prev) => ({ ...prev, [selectedRoom.id]: { ...eDraft, ...patch } }));
  };

  const effectiveCheckOut = checkOutDate || selectedRoom?.expectedCheckOut || today;
  const autoNights = useMemo(
    () => computeStayNights(selectedRoom?.checkIn, effectiveCheckOut),
    [selectedRoom?.checkIn, effectiveCheckOut],
  );
  const folio = useMemo(
    () => (selectedRoom ? computeHotelFolioSummary(selectedRoom, autoNights, Number(taxRate) || 0) : null),
    [selectedRoom, autoNights, taxRate],
  );

  // ---------- Handlers ----------
  const saveRoom = () => {
    if (!rmNo.trim() || (Number(rmRate) || 0) <= 0) {
      toast("warn", "أدخل رقم الغرفة وسعر الليلة.");
      return;
    }
    if (roomModal?.mode === "edit" && roomModal.room) {
      persist({
        ...state,
        rooms: state.rooms.map((r) =>
          r.id === roomModal.room!.id
            ? { ...r, roomNo: rmNo.trim(), floor: rmFloor.trim() || "1", roomType: rmType, dailyRate: Number(rmRate) || 0 }
            : r,
        ),
      });
      toast("success", "تم تحديث بيانات الغرفة");
    } else {
      const next: HotelRoomRecord = {
        id: makeId("RM"),
        roomNo: rmNo.trim(),
        floor: rmFloor.trim() || "1",
        roomType: rmType,
        dailyRate: Number(rmRate) || 0,
        status: "available",
      };
      persist({ ...state, rooms: [...state.rooms, next] });
      setSelectedRoomId(next.id);
      toast("success", `تمت إضافة غرفة ${next.roomNo}`);
    }
    setRoomModal(null);
  };

  const deleteRoom = (r: HotelRoomRecord) => {
    if (r.status === "occupied") {
      toast("warn", "لا يمكن حذف غرفة مسكونة حالياً.");
      return;
    }
    persist({ ...state, rooms: state.rooms.filter((x) => x.id !== r.id) });
    toast("info", `تم حذف غرفة ${r.roomNo}`);
  };

  const checkInRoom = () => {
    if (!selectedRoom || !gDraft || !gDraft.name.trim()) {
      toast("warn", "أدخل اسم النزيل لتسجيل الدخول.");
      return;
    }
    const depAmount = Number(gDraft.deposit) || 0;
    let depositEntryNo: string | undefined;
    if (depAmount > 0) {
      const depEntry = buildHotelDepositEntryInput({
        date: today,
        roomNo: selectedRoom.roomNo,
        guestName: gDraft.name.trim(),
        amount: depAmount,
        paymentMethod: gDraft.depositMethod,
        baseCurrency: company.baseCurrency,
      });
      if (depEntry) {
        const res = submitEntry(depEntry, "post");
        if (!res.ok) {
          toast("error", "تعذر ترحيل سند التأمين", res.errors.join(" — "));
          return;
        }
        depositEntryNo = res.entry?.no;
      }
    }
    persist({
      ...state,
      rooms: state.rooms.map((r) =>
        r.id === selectedRoom.id
          ? {
              ...r,
              status: "occupied",
              guestName: gDraft.name.trim(),
              guestIdNo: gDraft.idNo.trim() || undefined,
              guestPhone: gDraft.phone.trim() || undefined,
              guestNationality: gDraft.nationality.trim() || undefined,
              companions: Number(gDraft.companions) || 0,
              stayType: gDraft.stayType,
              checkIn: today,
              expectedCheckOut: gDraft.expectedCheckOut || undefined,
              deposit: depAmount,
              depositEntryNo,
              folioExtras: [],
            }
          : r,
      ),
    });
    setCheckInDrafts((prev) => {
      const next = { ...prev };
      delete next[selectedRoom.id];
      return next;
    });
    toast("success", depositEntryNo ? `تم الدخول وترحيل التأمين (#${depositEntryNo})` : `تم تسجيل دخول ${gDraft.name.trim()}`);
  };

  const addFolioExtra = () => {
    if (!selectedRoom || !eDraft.label.trim() || (Number(eDraft.amount) || 0) <= 0) {
      toast("warn", "أدخل وصف الخدمة الإضافية والمبلغ.");
      return;
    }
    persist({
      ...state,
      rooms: state.rooms.map((r) =>
        r.id === selectedRoom.id
          ? {
              ...r,
              folioExtras: [
                ...(r.folioExtras ?? []),
                { id: makeId("EXT"), label: eDraft.label.trim(), amount: Number(eDraft.amount) || 0, date: today, source: "manual" },
              ],
            }
          : r,
      ),
    });
    updateEDraft({ label: "", amount: "" });
    toast("success", `أُضيفت خدمة للفوليو — غرفة ${selectedRoom.roomNo}`);
  };

  const removeFolioExtra = (extraIdx: number) => {
    if (!selectedRoom) return;
    persist({
      ...state,
      rooms: state.rooms.map((r) =>
        r.id === selectedRoom.id
          ? { ...r, folioExtras: (r.folioExtras ?? []).filter((_, i) => i !== extraIdx) }
          : r,
      ),
    });
  };

  const checkOutAndPost = () => {
    if (!selectedRoom || !folio) return;
    const entryInp = buildHotelFolioEntryInput({
      date: today,
      roomNo: selectedRoom.roomNo,
      guestName: selectedRoom.guestName || "نزيل",
      grossTotal: folio.grossTotal,
      deposit: folio.deposit,
      taxAmount: folio.taxAmount,
      paymentMethod: settleMethod,
      partyId: settlePartyId || undefined,
      baseCurrency: company.baseCurrency,
    });
    let entryNo: string | undefined;
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل فاتورة المغادرة", res.errors.join(" — "));
        return;
      }
      entryNo = res.entry?.no;
    }
    setFolioPrint({
      room: { ...selectedRoom },
      nights: autoNights,
      checkOut: effectiveCheckOut,
      summary: folio,
      paymentMethodLabel: SETTLEMENT_METHOD_LABELS[settleMethod],
      entryNo,
    });
    persist({
      ...state,
      rooms: state.rooms.map((r) =>
        r.id === selectedRoom.id
          ? {
              ...r,
              status: "cleaning",
              guestName: undefined,
              guestIdNo: undefined,
              guestPhone: undefined,
              guestNationality: undefined,
              companions: 0,
              stayType: undefined,
              checkIn: undefined,
              expectedCheckOut: undefined,
              deposit: 0,
              depositEntryNo: undefined,
              folioExtras: [],
              lastAuditDate: undefined,
            }
          : r,
      ),
      housekeepingTasks: [
        {
          id: makeId("HK"),
          roomId: selectedRoom.id,
          roomNo: selectedRoom.roomNo,
          taskType: "cleaning",
          assignee: "فريق النظافة",
          priority: "normal",
          note: "تجهيز الغرفة بعد المغادرة",
          status: "open",
          createdAt: today,
        },
        ...state.housekeepingTasks,
      ],
    });
    toast("success", entryNo ? `تم تسجيل المغادرة وترحيل الفوليو (#${entryNo})` : "تم تسجيل المغادرة");
  };

  const runNightAudit = () => {
    const res = buildNightAuditEntryInput({
      date: today,
      rooms: state.rooms,
      baseCurrency: company.baseCurrency,
    });
    if (!res.entry) {
      toast("info", "لا توجد غرف مسكونة تحتاج تدقيق ليلي اليوم.");
      return;
    }
    const post = submitEntry(res.entry, "post");
    if (!post.ok) {
      toast("error", "تعذر ترحيل التدقيق الليلي", post.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      rooms: state.rooms.map((r) =>
        res.auditedRoomIds.includes(r.id) ? { ...r, lastAuditDate: today } : r,
      ),
    });
    toast("success", `تم التدقيق الليلي لـ ${res.auditedRoomIds.length} غرفة (${money(res.totalAccrued)}) — قيد #${post.entry?.no ?? ""}`);
  };

  const handleTransferRoom = () => {
    if (!selectedRoom || !transferTargetId) return;
    persist({ ...state, rooms: transferHotelGuest(state.rooms, selectedRoom.id, transferTargetId) });
    setSelectedRoomId(transferTargetId);
    setTransferOpen(false);
    setTransferTargetId("");
    toast("success", "تم نقل النزيل والرصيد والتأمين للغرفة الجديدة");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface-2/60 p-1">
          <button type="button" onClick={() => setSubView("rack")} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${subView === "rack" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}>
            خريطة الغرف والفوليو ({state.rooms.length})
          </button>
          <button type="button" onClick={() => setSubView("housekeeping")} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${subView === "housekeeping" ? "bg-surface text-navy-900 shadow-xs" : "text-sub"}`}>
            النظافة والصيانة ({state.housekeepingTasks.filter((t) => t.status !== "done").length})
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn size="sm" onClick={runNightAudit} className="whitespace-nowrap">
            <Moon size={14} /> التدقيق الليلي
          </Btn>
          <Btn
            size="sm"
            variant="primary"
            onClick={() => {
              setRmNo(""); setRmFloor("1"); setRmType("double"); setRmRate("");
              setRoomModal({ mode: "add" });
            }}
            className="whitespace-nowrap"
          >
            <Plus size={14} /> إضافة غرفة
          </Btn>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryTile label="متاحة الآن" value={String(occupancy.available)} tone="ok" />
        <SummaryTile label="مسكونة" value={String(occupancy.occupied)} tone="bad" />
        <SummaryTile label="تنظيف / صيانة" value={`${occupancy.cleaning} / ${occupancy.maintenance}`} tone="amber" />
        <SummaryTile label="نسبة الإشغال" value={`${occupancy.occupancyPct}%`} tone="indigo" />
      </div>

      {subView === "rack" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          {/* Room Rack */}
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <BedDouble size={16} className="text-accent" /> الغرف والشقق
              </h2>
              <div className="w-36 shrink-0">
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | RoomStatus)} aria-label="تصفية حالة الغرف" className={`${inputCls} h-8 text-xs`}>
                  <option value="all">كل الحالات</option>
                  {(Object.keys(ROOM_STATUS_INFO) as RoomStatus[]).map((s) => (
                    <option key={s} value={s}>{ROOM_STATUS_INFO[s].label}</option>
                  ))}
                </select>
              </div>
            </div>

            {state.rooms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted space-y-3">
                <p>لا توجد غرف أو شقق مسجلة بعد.</p>
                <Btn size="sm" onClick={() => persist({ ...state, rooms: buildStarterRooms(company.baseCurrency) })}>
                  تحميل قالب بداية (4 غرف)
                </Btn>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {visibleRooms.map((r) => {
                  const st = ROOM_STATUS_INFO[r.status];
                  const active = r.id === selectedRoom?.id;
                  return (
                    <div key={r.id} className={`rounded-xl border p-3 transition ${st.cls} ${active ? "ring-2 ring-accent/40" : ""}`}>
                      <div className="flex items-start justify-between gap-1">
                        <button type="button" onClick={() => setSelectedRoomId(r.id)} className="min-w-0 text-right">
                          <div className="num text-sm font-extrabold text-navy-900">غرفة {r.roomNo}</div>
                          <div className="text-[11px] text-muted">{ROOM_TYPE_LABELS[r.roomType]} · د{r.floor || "1"}</div>
                        </button>
                        <div className="flex shrink-0 gap-1">
                          <button type="button" aria-label={`تعديل غرفة ${r.roomNo}`} onClick={() => {
                            setRmNo(r.roomNo); setRmFloor(r.floor || "1"); setRmType(r.roomType); setRmRate(String(r.dailyRate));
                            setRoomModal({ mode: "edit", room: r });
                          }} className="rounded p-1 text-muted hover:bg-white/70"><Pencil size={12} /></button>
                          <button type="button" aria-label={`حذف غرفة ${r.roomNo}`} onClick={() => deleteRoom(r)} className="rounded p-1 text-muted hover:bg-white/70 hover:text-bad"><Trash2 size={12} /></button>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] font-bold">
                        <span>{st.label}</span>
                        <span className="num tabular-nums">{money(r.dailyRate)}</span>
                      </div>
                      {r.guestName && <div className="mt-1 truncate text-[10.5px] font-semibold text-sub">{r.guestName}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Room Panel: Check-in OR Folio */}
          {selectedRoom && (
            <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-navy-900">
                  غرفة <span className="num">{selectedRoom.roomNo}</span> — {ROOM_TYPE_LABELS[selectedRoom.roomType]}
                </h2>
                <div className="flex items-center gap-2">
                  {selectedRoom.status === "occupied" && availableTransferRooms.length > 0 && (
                    <Btn size="sm" onClick={() => { setTransferTargetId(availableTransferRooms[0].id); setTransferOpen(true); }} className="whitespace-nowrap">
                      <ArrowLeftRight size={13} /> نقل
                    </Btn>
                  )}
                  <div className="w-28 shrink-0">
                    <select
                      value={selectedRoom.status}
                      aria-label={`حالة غرفة ${selectedRoom.roomNo}`}
                      onChange={(e) => persist({ ...state, rooms: state.rooms.map((x) => (x.id === selectedRoom.id ? { ...x, status: e.target.value as RoomStatus } : x)) })}
                      className={`${inputCls} h-8 text-xs`}
                    >
                      {(Object.keys(ROOM_STATUS_INFO) as RoomStatus[]).map((s) => (
                        <option key={s} value={s}>{ROOM_STATUS_INFO[s].label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {selectedRoom.status !== "occupied" && gDraft ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label="اسم النزيل"><input value={gDraft.name} onChange={(e) => updateGDraft({ name: e.target.value })} className={`${inputCls} h-9 text-xs`} /></Field>
                    <Field label="رقم الهوية / الجواز"><input value={gDraft.idNo} onChange={(e) => updateGDraft({ idNo: e.target.value })} className={`${inputCls} num h-9 text-xs`} /></Field>
                    <Field label="رقم الهاتف"><input value={gDraft.phone} onChange={(e) => updateGDraft({ phone: e.target.value })} className={`${inputCls} num h-9 text-xs`} /></Field>
                    <Field label="الجنسية"><input value={gDraft.nationality} onChange={(e) => updateGDraft({ nationality: e.target.value })} className={`${inputCls} h-9 text-xs`} /></Field>
                    <Field label="نوع الإقامة">
                      <select value={gDraft.stayType} onChange={(e) => updateGDraft({ stayType: e.target.value as HotelStayType })} className={`${inputCls} h-9 text-xs`}>
                        {(Object.keys(STAY_TYPE_LABELS) as HotelStayType[]).map((st) => <option key={st} value={st}>{STAY_TYPE_LABELS[st]}</option>)}
                      </select>
                    </Field>
                    <Field label="المغادرة المتوقعة"><input type="date" value={gDraft.expectedCheckOut} onChange={(e) => updateGDraft({ expectedCheckOut: e.target.value })} className={`${inputCls} h-9 text-xs`} /></Field>
                    <Field label="التأمين المسترد"><input type="number" min="0" value={gDraft.deposit} onChange={(e) => updateGDraft({ deposit: e.target.value })} placeholder="0" className={`${inputCls} num h-9 text-xs`} /></Field>
                    <Field label="طريقة قبض التأمين">
                      <select value={gDraft.depositMethod} onChange={(e) => updateGDraft({ depositMethod: e.target.value as SettlementMethod })} className={`${inputCls} h-9 text-xs`}>
                        <option value="cash">{SETTLEMENT_METHOD_LABELS.cash}</option>
                        <option value="bank">{SETTLEMENT_METHOD_LABELS.bank}</option>
                      </select>
                    </Field>
                  </div>
                  <Btn variant="primary" onClick={checkInRoom} className="w-full justify-center">
                    <CheckCircle2 size={15} /> تسجيل دخول وقبض التأمين
                  </Btn>
                </div>
              ) : folio ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-surface-2/60 p-3 text-xs space-y-0.5">
                    <div className="font-extrabold text-navy-900">{selectedRoom.guestName} {selectedRoom.guestNationality ? `· ${selectedRoom.guestNationality}` : ""}</div>
                    <div className="text-[11px] text-muted">
                      هوية: <span className="num">{selectedRoom.guestIdNo || "—"}</span> · هاتف: <span className="num">{selectedRoom.guestPhone || "—"}</span>
                    </div>
                    <div className="text-[11px] text-muted">
                      دخول: <span className="num">{selectedRoom.checkIn || today}</span> · إقامة: {STAY_TYPE_LABELS[selectedRoom.stayType ?? "nightly"]}
                      {selectedRoom.depositEntryNo ? <> · سند تأمين <span className="num">#{selectedRoom.depositEntryNo}</span></> : null}
                    </div>
                  </div>

                  {/* Add extra + VISIBLE itemized folioExtras list */}
                  <div className="grid grid-cols-[1.2fr_0.8fr_auto] items-end gap-2">
                    <Field label="إضافة خدمة للفوليو">
                      <input value={eDraft.label} onChange={(e) => updateEDraft({ label: e.target.value })} placeholder="مغسلة، مطعم، ميني بار..." className={`${inputCls} h-8 text-xs`} />
                    </Field>
                    <Field label="المبلغ">
                      <input type="number" min="0" value={eDraft.amount} onChange={(e) => updateEDraft({ amount: e.target.value })} placeholder="0" className={`${inputCls} num h-8 text-xs`} />
                    </Field>
                    <Btn size="sm" variant="primary" onClick={addFolioExtra} className="h-8 whitespace-nowrap">+ إضافة</Btn>
                  </div>

                  <div className="rounded-xl border border-line bg-surface-2/30 p-2.5 text-xs space-y-1.5">
                    <div className="flex justify-between font-bold text-navy-900">
                      <span>إقامة ({autoNights} ليلة × <span className="num">{money(selectedRoom.dailyRate)}</span>)</span>
                      <span className="num tabular-nums">{money(folio.roomCharge)}</span>
                    </div>
                    {(selectedRoom.folioExtras ?? []).map((ex, idx) => (
                      <div key={ex.id || idx} className="flex items-center justify-between gap-2 border-t border-line pt-1.5">
                        <span className="truncate text-sub">
                          {ex.label}
                          {ex.source === "pos" && <span className="mr-1 text-[10px] text-accent">(POS)</span>}
                          {ex.date && <span className="mr-1.5 num text-[10px] text-muted">{ex.date}</span>}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="num font-semibold tabular-nums">{money(ex.amount)}</span>
                          <button type="button" aria-label={`حذف خدمة ${ex.label}`} onClick={() => removeFolioExtra(idx)} className="text-muted hover:text-bad">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Checkout date + tax + settlement method */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <Field label="تاريخ المغادرة">
                      <input type="date" value={effectiveCheckOut} onChange={(e) => setCheckOutDate(e.target.value)} className={`${inputCls} h-9 text-xs`} />
                    </Field>
                    <Field label="ضريبة / سياحة %">
                      <input type="number" min="0" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} placeholder="0" className={`${inputCls} num h-9 text-xs`} />
                    </Field>
                    <Field label="طريقة التسوية" className="col-span-2 sm:col-span-1">
                      <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value as SettlementMethod)} className={`${inputCls} h-9 text-xs`}>
                        {(["cash", "bank", "credit"] as SettlementMethod[]).map((m) => (
                          <option key={m} value={m}>{SETTLEMENT_METHOD_LABELS[m]}</option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  {settleMethod === "credit" && (
                    <Field label="حساب الشركة / العميل (آجل)">
                      <select value={settlePartyId} onChange={(e) => setSettlePartyId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                        <option value="">اختر العميل / الشركة</option>
                        {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </Field>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <SummaryTile label="الإجمالي + الضريبة" value={money(folio.grossTotal)} tone="blue" />
                    <SummaryTile label="التأمين المودع" value={money(folio.deposit)} tone="amber" />
                    <SummaryTile
                      label={folio.netBalanceDue >= 0 ? "متبقي على النزيل" : "مسترد للنزيل"}
                      value={money(Math.abs(folio.netBalanceDue))}
                      tone={folio.netBalanceDue >= 0 ? "ok" : "bad"}
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Btn
                      size="sm"
                      onClick={() =>
                        setFolioPrint({
                          room: { ...selectedRoom },
                          nights: autoNights,
                          checkOut: effectiveCheckOut,
                          summary: folio,
                          paymentMethodLabel: SETTLEMENT_METHOD_LABELS[settleMethod],
                        })
                      }
                      className="whitespace-nowrap"
                    >
                      <Printer size={14} /> معاينة الفوليو
                    </Btn>
                    <Btn variant="primary" onClick={checkOutAndPost} className="flex-1 justify-center whitespace-nowrap">
                      <CheckCircle2 size={15} /> مغادرة وترحيل الفوليو
                    </Btn>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}

      {subView === "housekeeping" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5 h-fit">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Wrench size={16} className="text-amber-600" /> إنشاء مهمة نظافة أو صيانة
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="الغرفة">
                <select value={hkRoomId || state.rooms[0]?.id || ""} onChange={(e) => setHkRoomId(e.target.value)} className={`${inputCls} h-9 text-xs`}>
                  {state.rooms.map((r) => <option key={r.id} value={r.id}>غرفة {r.roomNo}</option>)}
                </select>
              </Field>
              <Field label="النوع">
                <select value={hkType} onChange={(e) => setHkType(e.target.value as HousekeepingTaskRecord["taskType"])} className={`${inputCls} h-9 text-xs`}>
                  <option value="cleaning">تنظيف</option>
                  <option value="maintenance">صيانة</option>
                  <option value="inspection">فحص جاهزية</option>
                </select>
              </Field>
              <Field label="المسؤول"><input value={hkAssignee} onChange={(e) => setHkAssignee(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
              <Field label="الأولوية">
                <select value={hkPriority} onChange={(e) => setHkPriority(e.target.value as HousekeepingTaskRecord["priority"])} className={`${inputCls} h-9 text-xs`}>
                  <option value="normal">عادي</option>
                  <option value="urgent">عاجل</option>
                </select>
              </Field>
              <Field label="ملاحظات" className="col-span-2"><input value={hkNote} onChange={(e) => setHkNote(e.target.value)} className={`${inputCls} h-9 text-xs`} /></Field>
            </div>
            <Btn
              variant="primary"
              onClick={() => {
                const rm = state.rooms.find((r) => r.id === (hkRoomId || state.rooms[0]?.id));
                if (!rm) { toast("warn", "أضف غرفة أولاً."); return; }
                const task: HousekeepingTaskRecord = {
                  id: makeId("HK"),
                  roomId: rm.id,
                  roomNo: rm.roomNo,
                  taskType: hkType,
                  assignee: hkAssignee.trim() || "غير محدد",
                  priority: hkPriority,
                  note: hkNote.trim(),
                  status: "open",
                  createdAt: today,
                };
                persist({
                  ...state,
                  housekeepingTasks: [task, ...state.housekeepingTasks],
                  rooms: state.rooms.map((r) => (r.id === rm.id ? { ...r, status: hkType === "maintenance" ? "maintenance" : r.status === "available" ? "cleaning" : r.status } : r)),
                });
                setHkNote("");
                toast("success", `تمت إضافة مهمة لغرفة ${rm.roomNo}`);
              }}
              className="w-full justify-center"
            >
              إضافة المهمة
            </Btn>
          </div>

          <div className="surface-card space-y-2.5 p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <ClipboardList size={16} className="text-accent" /> قائمة مهام النظافة والصيانة
            </h3>
            {state.housekeepingTasks.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">لا توجد مهام حالياً.</p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {state.housekeepingTasks.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-bold text-navy-900">
                        غرفة <span className="num">{t.roomNo}</span> · {t.taskType === "cleaning" ? "تنظيف" : t.taskType === "maintenance" ? "صيانة" : "فحص"}
                        {t.priority === "urgent" && <span className="mr-1.5 text-rose-700">· عاجل</span>}
                      </div>
                      <div className="text-[11px] text-muted">{t.assignee} · {t.note || "—"}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {t.status !== "done" ? (
                        <Btn size="sm" onClick={() => {
                          const next = t.status === "open" ? "in_progress" : "done";
                          persist({
                            ...state,
                            housekeepingTasks: state.housekeepingTasks.map((x) => (x.id === t.id ? { ...x, status: next } : x)),
                            rooms: next === "done"
                              ? state.rooms.map((r) => (r.id === t.roomId && (r.status === "cleaning" || r.status === "maintenance") ? { ...r, status: "available" } : r))
                              : state.rooms,
                          });
                        }}>
                          {t.status === "open" ? "بدء" : "إنهاء"}
                        </Btn>
                      ) : (
                        <span className="font-bold text-emerald-700">مكتمل</span>
                      )}
                      <button type="button" aria-label="حذف مهمة" onClick={() => persist({ ...state, housekeepingTasks: state.housekeepingTasks.filter((x) => x.id !== t.id) })} className="text-muted hover:text-bad">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Room Add/Edit Modal */}
      {roomModal && (
        <Modal title={roomModal.mode === "edit" ? "تعديل الغرفة" : "إضافة غرفة أو شقة"} onClose={() => setRoomModal(null)} size="sm" footer={<><Btn onClick={() => setRoomModal(null)}>إلغاء</Btn><Btn variant="primary" onClick={saveRoom}>حفظ</Btn></>}>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="رقم الغرفة"><input value={rmNo} onChange={(e) => setRmNo(e.target.value)} placeholder="101" className={`${inputCls} num`} /></Field>
            <Field label="الدور"><input value={rmFloor} onChange={(e) => setRmFloor(e.target.value)} placeholder="1" className={`${inputCls} num`} /></Field>
            <Field label="النوع">
              <select value={rmType} onChange={(e) => setRmType(e.target.value as RoomType)} className={inputCls}>
                {(Object.keys(ROOM_TYPE_LABELS) as RoomType[]).map((t) => <option key={t} value={t}>{ROOM_TYPE_LABELS[t]}</option>)}
              </select>
            </Field>
            <Field label="سعر الليلة"><input type="number" min="0" value={rmRate} onChange={(e) => setRmRate(e.target.value)} placeholder="0" className={`${inputCls} num`} /></Field>
          </div>
        </Modal>
      )}

      {/* Transfer Room Modal */}
      {transferOpen && selectedRoom && (
        <Modal title={`نقل نزيل غرفة ${selectedRoom.roomNo}`} onClose={() => setTransferOpen(false)} size="sm" footer={<><Btn onClick={() => setTransferOpen(false)}>إلغاء</Btn><Btn variant="primary" onClick={handleTransferRoom}>نقل النزيل</Btn></>}>
          <Field label="الغرفة الجديدة المتاحة">
            <select value={transferTargetId} onChange={(e) => setTransferTargetId(e.target.value)} className={inputCls}>
              {availableTransferRooms.map((r) => <option key={r.id} value={r.id}>غرفة {r.roomNo} — {ROOM_TYPE_LABELS[r.roomType]}</option>)}
            </select>
          </Field>
        </Modal>
      )}

      {/* Printable Hotel Folio Modal */}
      {folioPrint && (
        <Modal
          title={`كشف حساب (فوليو) غرفة ${folioPrint.room.roomNo}`}
          onClose={() => setFolioPrint(null)}
          size="md"
          footer={<><Btn onClick={() => setFolioPrint(null)}>إغلاق</Btn><Btn variant="primary" onClick={() => printModal(false)}><Printer size={14} /> طباعة</Btn></>}
        >
          <div className="space-y-4 rounded-xl border border-line bg-white p-5 text-xs text-slate-900">
            <div className="flex items-start justify-between border-b border-slate-300 pb-3">
              <div>
                <div className="text-base font-black">{company.name}</div>
                <div className="text-slate-600">كشف إقامة ومغادرة (Guest Folio)</div>
              </div>
              <div className="text-left num text-slate-700">
                <div>غرفة: {folioPrint.room.roomNo}</div>
                {folioPrint.entryNo && <div>قيد: #{folioPrint.entryNo}</div>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-700">
              <div>النزيل: <strong>{folioPrint.room.guestName}</strong></div>
              <div>الهوية: <span className="num">{folioPrint.room.guestIdNo || "—"}</span></div>
              <div>الدخول: <span className="num">{folioPrint.room.checkIn || today}</span></div>
              <div>المغادرة: <span className="num">{folioPrint.checkOut}</span> ({folioPrint.nights} ليالٍ)</div>
            </div>
            <table className="w-full border-t border-b border-slate-300 text-xs">
              <thead><tr className="border-b border-slate-200 text-right"><th className="py-1.5">البيان</th><th className="py-1.5 text-left">المبلغ</th></tr></thead>
              <tbody>
                <tr className="border-b border-slate-100"><td className="py-1.5">إقامة {folioPrint.nights} ليلة × {money(folioPrint.room.dailyRate)}</td><td className="py-1.5 text-left num">{money(folioPrint.summary.roomCharge)}</td></tr>
                {(folioPrint.room.folioExtras ?? []).map((ex, i) => (
                  <tr key={i} className="border-b border-slate-100"><td className="py-1.5">{ex.label}</td><td className="py-1.5 text-left num">{money(ex.amount)}</td></tr>
                ))}
                {folioPrint.summary.taxAmount > 0 && (
                  <tr className="border-b border-slate-100"><td className="py-1.5">ضريبة الإقامة والسياحة</td><td className="py-1.5 text-left num">{money(folioPrint.summary.taxAmount)}</td></tr>
                )}
              </tbody>
            </table>
            <div className="space-y-1 text-left num">
              <div>الإجمالي: <strong>{money(folioPrint.summary.grossTotal)}</strong></div>
              <div>التأمين المدفوع مسبقاً: {money(folioPrint.summary.deposit)}</div>
              <div className="text-sm font-black">
                {folioPrint.summary.netBalanceDue >= 0 ? `المتبقي المحصل (${folioPrint.paymentMethodLabel}): ` : "المسترد للنزيل: "}
                {money(Math.abs(folioPrint.summary.netBalanceDue))}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
