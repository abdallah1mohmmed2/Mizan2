"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowLeftRight, BedDouble, CalendarCheck, CheckCircle2,
  Coffee, Flame, Layers, Merge, PartyPopper, Plus, Printer, Split, Store, Trash2,
  Truck, Users, UtensilsCrossed,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { localISODate, round2 } from "@/lib/format";
import { appendPrintArchiveEntry } from "@/lib/print-archive";
import { PrintArchiveSection } from "@/components/shared/PrintArchiveSection";
import {
  DRINK_SIZE_DELTA,
  EVENT_SLOT_LABELS,
  KDS_STATION_LABELS,
  ROOM_TYPE_LABELS,
  buildHotelFolioEntryInput,
  computeCafeItemPrice,
  computeEventContractSummary,
  computeHotelFolioSummary,
  computeOccupancyRate,
  computeStampLoyalty,
  hasEventBookingConflict,
  loadHospitalityState,
  mergeTables,
  saveHospitalityState,
  splitBillEqual,
  transferTableOrder,
  type CafeModifierExtra,
  type DrinkSize,
  type EventSlot,
  type HospitalityOpsState,
  type KdsOrderStatus,
  type KdsStation,
  type OrderChannel,
  type RoomStatus,
  type TableStatus,
} from "@/lib/hospitality-ops";

type TabId = "tables_kds" | "cafe" | "hotel" | "events";

const ALL_TABS: Record<TabId, { id: TabId; label: string; icon: typeof UtensilsCrossed }> = {
  tables_kds: { id: "tables_kds", label: "الطاولات وشاشة المطبخ", icon: UtensilsCrossed },
  cafe: { id: "cafe", label: "الأحجام والولاء السريع", icon: Coffee },
  hotel: { id: "hotel", label: "الغرف والنزلاء والفوليو", icon: BedDouble },
  events: { id: "events", label: "عقود وحجوزات القاعات", icon: PartyPopper },
};

const QUICK_MODIFIERS = ["بدون بصل", "سبايسي", "زيادة جبن", "نفر", "نصف نفر", "بدون سكر", "ثلج إضافي"];
const CAFE_EXTRAS: CafeModifierExtra[] = [
  { label: "حليب لوز / شوفان", price: 300 },
  { label: "شوت إسبريسو إضافي", price: 250 },
  { label: "كريمة / فوم", price: 200 },
  { label: "نكهة كراميل / فانيلا", price: 200 },
  { label: "مكسرات / عسل", price: 350 },
];

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

const currentHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function HospitalityOpsManager() {
  const { activeCompanyId, businessProfile, company, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<HospitalityOpsState>(() => loadHospitalityState(activeCompanyId));
  useEffect(() => {
    const t = window.setTimeout(() => setState(loadHospitalityState(activeCompanyId)), 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: HospitalityOpsState) => {
    setState(next);
    saveHospitalityState(activeCompanyId, next);
  };

  const visibleTabs = useMemo(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.diningTablesKds || businessProfile.id === "restaurant") ids.push("tables_kds");
    if (f.cafeModifiers || businessProfile.id === "cafe") ids.push("cafe");
    if (f.hotelRoomsFolio || businessProfile.id === "hotel") ids.push("hotel");
    if (f.eventHallContracts || businessProfile.id === "event_hall") ids.push("events");
    if (ids.length === 0) ids.push("tables_kds", "cafe", "hotel", "events");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "tables_kds");
  const [kotPrint, setKotPrint] = useState<{ tableOrCustomer: string; station: string; time: string; items: string; modifiers?: string; channel: string } | null>(null);
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "tables_kds");

  // ---------- 1. RESTAURANTS: TABLES & KDS ----------
  const [channel, setChannel] = useState<OrderChannel>("dine_in");
  const [station, setStation] = useState<KdsStation>("grill");
  const [tableOrCust, setTableOrCust] = useState("طاولة 1");
  const [itemsSummary, setItemsSummary] = useState("");
  const [selectedMods, setSelectedMods] = useState<string[]>([]);
  const [orderTotal, setOrderTotal] = useState("4500");
  const [deliveryFee, setDeliveryFee] = useState("1000");
  const [driverName, setDriverName] = useState("");
  const [address, setAddress] = useState("");
  const [fromTableId, setFromTableId] = useState("T1");
  const [toTableId, setToTableId] = useState("T2");
  const [splitTotal, setSplitTotal] = useState("12000");
  const [splitPeople, setSplitPeople] = useState("3");
  const splitRes = useMemo(() => splitBillEqual(Number(splitTotal) || 0, Number(splitPeople) || 1), [splitTotal, splitPeople]);

  const toggleMod = (m: string) =>
    setSelectedMods((prev) => prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]);

  const sendToKds = () => {
    if (!itemsSummary.trim()) { toast("warn", "اكتب تفاصيل الطلب لإرساله لشاشة المطبخ."); return; }
    const ticketTotal = round2((Number(orderTotal) || 0) + (channel === "delivery" ? (Number(deliveryFee) || 0) : 0));
    const nextTables = channel === "dine_in"
      ? state.tables.map((t) => t.label === tableOrCust ? { ...t, status: "occupied" as TableStatus, currentTotal: round2(t.currentTotal + ticketTotal), orderNote: itemsSummary.trim() } : t)
      : state.tables;
    persist({
      ...state,
      tables: nextTables,
      kdsTickets: [
        {
          id: makeId("KDS"),
          channel,
          tableOrCustomer: tableOrCust.trim() || (channel === "takeaway" ? "سفري" : "توصيل"),
          station,
          itemsSummary: itemsSummary.trim(),
          modifiers: selectedMods.join(" • "),
          totalAmount: ticketTotal,
          deliveryFee: channel === "delivery" ? (Number(deliveryFee) || 0) : 0,
          driverName: driverName.trim(),
          address: address.trim(),
          status: "new",
          createdAtTime: currentHHMM(),
        },
        ...state.kdsTickets,
      ],
    });
    setItemsSummary("");
    setSelectedMods([]);
    toast("success", `أُرسل الطلب إلى ${KDS_STATION_LABELS[station]}`);
  };

  const cycleTableStatus = (id: string) => {
    const next: Record<TableStatus, TableStatus> = { available: "occupied", occupied: "awaiting_bill", awaiting_bill: "available" };
    persist({
      ...state,
      tables: state.tables.map((t) => {
        if (t.id !== id) return t;
        const ns = next[t.status];
        return ns === "available" ? { ...t, status: ns, currentTotal: 0, orderNote: "", mergedWith: undefined } : { ...t, status: ns };
      }),
    });
  };

  const cycleKds = (id: string) => {
    const next: Record<KdsOrderStatus, KdsOrderStatus> = { new: "preparing", preparing: "ready", ready: "served", served: "new" };
    persist({ ...state, kdsTickets: state.kdsTickets.map((k) => k.id === id ? { ...k, status: next[k.status] } : k) });
  };

  const handleMerge = () => {
    persist({ ...state, tables: mergeTables(state.tables, fromTableId, toTableId) });
    toast("success", "تم دمج الطاولتين وجمع الحساب");
  };

  const handleTransfer = () => {
    persist({ ...state, tables: transferTableOrder(state.tables, fromTableId, toTableId) });
    toast("success", "تم نقل الطلب إلى الطاولة المحددة");
  };

  // ---------- 2. CAFE: MODIFIERS & STAMP LOYALTY ----------
  const [drinkBase, setDrinkBase] = useState("لاتيه مثلج");
  const [drinkBasePrice, setDrinkBasePrice] = useState("1000");
  const [drinkSize, setDrinkSize] = useState<DrinkSize>("medium");
  const [milkType, setMilkType] = useState("حليب كامل الدسم");
  const [sugarLevel, setSugarLevel] = useState("سكر وسط");
  const [pickedExtras, setPickedExtras] = useState<string[]>([]);
  const [drinkQty, setDrinkQty] = useState("1");

  const activeExtrasObjs = useMemo(() => CAFE_EXTRAS.filter((e) => pickedExtras.includes(e.label)), [pickedExtras]);
  const cafePrice = useMemo(
    () => computeCafeItemPrice(Number(drinkBasePrice) || 0, drinkSize, activeExtrasObjs, Number(drinkQty) || 1),
    [drinkBasePrice, drinkSize, activeExtrasObjs, drinkQty],
  );

  const [lyName, setLyName] = useState("");
  const [lyPhone, setLyPhone] = useState("");
  const [lyGoal, setLyGoal] = useState("5");

  const addLoyaltyCard = () => {
    if (!lyName.trim() || !lyPhone.trim()) { toast("warn", "أدخل اسم الزبون ورقم الجوال."); return; }
    persist({
      ...state,
      loyaltyCards: [
        { id: makeId("LY"), customerName: lyName.trim(), phone: lyPhone.trim(), stamps: 1, goal: Number(lyGoal) || 5, redeemedCount: 0 },
        ...state.loyaltyCards,
      ],
    });
    setLyName(""); setLyPhone("");
    toast("success", "تم إصدار بطاقة الولاء السريعة");
  };

  const stampCard = (id: string) => {
    persist({
      ...state,
      loyaltyCards: state.loyaltyCards.map((c) => {
        if (c.id !== id) return c;
        if (c.stamps >= c.goal) {
          return { ...c, stamps: 0, redeemedCount: c.redeemedCount + 1 };
        }
        return { ...c, stamps: c.stamps + 1 };
      }),
    });
  };

  // ---------- 3. HOTEL: ROOM RACK & FOLIO ----------
  const [selectedRoomId, setSelectedRoomId] = useState("R101");
  const selectedRoom = state.rooms.find((r) => r.id === selectedRoomId) ?? state.rooms[0];
  const occupancy = useMemo(() => computeOccupancyRate(state.rooms), [state.rooms]);

  const [gName, setGName] = useState("");
  const [gIdNo, setGIdNo] = useState("");
  const [gCompanions, setGCompanions] = useState("0");
  const [gNights, setGNights] = useState("2");
  const [gDeposit, setGDeposit] = useState("10000");
  const [extraLabel, setExtraLabel] = useState("مغسلة وكي");
  const [extraAmount, setExtraAmount] = useState("2500");

  const folio = useMemo(
    () => selectedRoom ? computeHotelFolioSummary(selectedRoom, Number(gNights) || 1) : null,
    [selectedRoom, gNights],
  );

  const checkInRoom = () => {
    if (!selectedRoom || !gName.trim()) { toast("warn", "أدخل اسم النزيل."); return; }
    persist({
      ...state,
      rooms: state.rooms.map((r) => r.id === selectedRoom.id ? {
        ...r,
        status: "occupied",
        guestName: gName.trim(),
        guestIdNo: gIdNo.trim(),
        companions: Number(gCompanions) || 0,
        checkIn: today,
        deposit: Number(gDeposit) || 0,
        folioExtras: [],
      } : r),
    });
    setGName(""); setGIdNo("");
    toast("success", `تم تسجيل دخول النزيل للغرفة ${selectedRoom.roomNo}`);
  };

  const addFolioExtra = () => {
    if (!selectedRoom || !extraLabel.trim() || (Number(extraAmount) || 0) <= 0) return;
    persist({
      ...state,
      rooms: state.rooms.map((r) => r.id === selectedRoom.id ? {
        ...r,
        folioExtras: [...(r.folioExtras ?? []), { label: extraLabel.trim(), amount: Number(extraAmount) || 0 }],
      } : r),
    });
    toast("success", `أُضيفت خدمة (${extraLabel}) على فاتورة الغرفة ${selectedRoom.roomNo}`);
  };

  const checkOutAndPost = () => {
    if (!selectedRoom || !folio) return;
    const entryInp = buildHotelFolioEntryInput({
      date: today,
      roomNo: selectedRoom.roomNo,
      guestName: selectedRoom.guestName || "نزيل",
      grossTotal: folio.grossTotal,
      baseCurrency: company.baseCurrency,
    });
    if (entryInp) {
      const res = submitEntry(entryInp, "post");
      if (!res.ok) { toast("error", "تعذر ترحيل فاتورة الإقامة", res.errors.join(" — ")); return; }
      toast("success", `تم تسجيل المغادرة وترحيل الفوليو (#${res.entry?.no ?? ""})`);
    }
    persist({
      ...state,
      rooms: state.rooms.map((r) => r.id === selectedRoom.id ? {
        ...r, status: "cleaning", guestName: undefined, guestIdNo: undefined, deposit: 0, folioExtras: [],
      } : r),
    });
  };

  const setRoomStatus = (id: string, status: RoomStatus) => {
    persist({ ...state, rooms: state.rooms.map((r) => r.id === id ? { ...r, status } : r) });
  };

  // ---------- 4. EVENT HALL: SLOT CONFLICT GUARD & CONTRACTS ----------
  const [evDate, setEvDate] = useState(today);
  const [evSlot, setEvSlot] = useState<EventSlot>("evening");
  const [evClient, setEvClient] = useState("");
  const [evPhone, setEvPhone] = useState("");
  const [evBase, setEvBase] = useState("400000");
  const [evAddons, setEvAddons] = useState("80000");
  const [evAddonsDesc, setEvAddonsDesc] = useState("كوشة + صوتيات وإضاءة + ضيافة وماء");
  const [evPaid, setEvPaid] = useState("150000");
  const [evExpenses, setEvExpenses] = useState("65000");

  const conflict = useMemo(() => hasEventBookingConflict(state.eventBookings, evDate, evSlot), [state.eventBookings, evDate, evSlot]);
  const previewContract = useMemo(
    () => computeEventContractSummary({
      basePrice: Number(evBase) || 0,
      addonsPrice: Number(evAddons) || 0,
      paidAmount: Number(evPaid) || 0,
      eventExpenses: Number(evExpenses) || 0,
    }),
    [evBase, evAddons, evPaid, evExpenses],
  );

  const addEventBooking = () => {
    if (!evClient.trim()) { toast("warn", "أدخل اسم صاحب المناسبة."); return; }
    if (conflict) {
      toast("error", "تعارض في الحجز!", `هذا التاريخ والفترة محجوز مسبقاً باسم: ${conflict.clientName}`);
      return;
    }
    persist({
      ...state,
      eventBookings: [
        {
          id: makeId("EV"),
          eventDate: evDate,
          slot: evSlot,
          clientName: evClient.trim(),
          phone: evPhone.trim(),
          basePrice: Number(evBase) || 0,
          addonsPrice: Number(evAddons) || 0,
          addonsDesc: evAddonsDesc.trim(),
          paidAmount: Number(evPaid) || 0,
          eventExpenses: Number(evExpenses) || 0,
          status: "booked",
        },
        ...state.eventBookings,
      ],
    });
    setEvClient(""); setEvPhone("");
    toast("success", "تم تثبيت عقد الحجز ومنع التضارب");
  };

  const tableBadge: Record<TableStatus, { label: string; tone: "green" | "blue" | "amber" }> = {
    available: { label: "فارغة", tone: "green" },
    occupied: { label: "مشغولة", tone: "blue" },
    awaiting_bill: { label: "بانتظار الحساب", tone: "amber" },
  };
  const roomBadge: Record<RoomStatus, { label: string; tone: "green" | "blue" | "amber" | "gray" | "red" }> = {
    available: { label: "متاحة", tone: "green" },
    reserved: { label: "محجوزة", tone: "blue" },
    occupied: { label: "مسكونة", tone: "red" },
    cleaning: { label: "تنظيف", tone: "amber" },
    maintenance: { label: "صيانة", tone: "gray" },
  };
  const kdsBadge: Record<KdsOrderStatus, { label: string; tone: "amber" | "blue" | "green" | "gray" }> = {
    new: { label: "جديد", tone: "amber" },
    preparing: { label: "قيد التجهيز", tone: "blue" },
    ready: { label: "جاهز", tone: "green" },
    served: { label: "تم التسليم", tone: "gray" },
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-md">
            <UtensilsCrossed size={20} />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-navy-900 sm:text-xl">
              {businessProfile.name} — أدوات التشغيل والضيافة
            </h1>
            <p className="text-xs text-muted">
              إدارة الطاولات، شاشة المطبخ KDS، إضافات الكافيه، الغرف والفوليو، وحجوزات القاعات.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {businessProfile.features.pos && (
            <Link href="/pos" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
              <Store size={14} /> الكاشير والورديات
            </Link>
          )}
          {businessProfile.features.manufacturing && (
            <Link href="/manufacturing" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
              <Layers size={14} /> الوصفات (Food Cost)
            </Link>
          )}
        </div>
      </div>

      {/* Pill Tabs */}
      <div className="overflow-x-auto pb-1">
        <div className="pill-tabs flex-nowrap">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all ${
                  active ? "pill-tab-active" : "text-sub hover:bg-surface-2 hover:text-navy-900"
                }`}
              >
                <Icon size={14} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: RESTAURANTS TABLES & KDS                                   */}
      {/* ================================================================= */}
      {currentTab === "tables_kds" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="surface-card space-y-4 p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Users size={16} className="text-orange-500" /> خريطة الطاولات (اضغط لتغيير الحالة)
              </h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {state.tables.map((t) => {
                  const st = tableBadge[t.status];
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => cycleTableStatus(t.id)}
                      className="rounded-2xl border border-line bg-surface-2/50 p-3 text-right transition hover:border-accent hover:shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-extrabold text-navy-900 text-xs">{t.label}</span>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <div className="mt-1.5 text-[11px] text-muted">
                        {t.seats} مقاعد {t.mergedWith ? `• مدموج مع ${t.mergedWith}` : ""}
                      </div>
                      <div className="num mt-1 text-sm font-extrabold text-accent">{money(t.currentTotal)}</div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-2/40 p-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
                <Field label="من طاولة">
                  <select value={fromTableId} onChange={(e) => setFromTableId(e.target.value)} className={`${inputCls} h-8 text-xs`}>
                    {state.tables.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label="إلى طاولة">
                  <select value={toTableId} onChange={(e) => setToTableId(e.target.value)} className={`${inputCls} h-8 text-xs`}>
                    {state.tables.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </Field>
                <button type="button" onClick={handleMerge} className="inline-flex h-8 items-center justify-center gap-1 rounded-full bg-accent-soft px-3 text-[11px] font-bold text-accent hover:bg-surface-3">
                  <Merge size={12} /> دمج
                </button>
                <button type="button" onClick={handleTransfer} className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-line bg-surface px-3 text-[11px] font-bold text-navy-900 hover:bg-surface-2">
                  <ArrowLeftRight size={12} /> نقل
                </button>
              </div>

              <div className="flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface-2/40 p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900 w-full"><Split size={13} className="text-accent" /> تقسيم الفاتورة بالتساوي</div>
                <input type="number" min="0" value={splitTotal} onChange={(e) => setSplitTotal(e.target.value)} aria-label="إجمالي الفاتورة" className={`${inputCls} num h-8 w-28 text-xs`} />
                <input type="number" min="1" value={splitPeople} onChange={(e) => setSplitPeople(e.target.value)} aria-label="عدد الأشخاص" className={`${inputCls} num h-8 w-20 text-xs`} />
                <span className="text-xs font-extrabold text-ok">حصة الفرد: <span className="num">{money(splitRes.perPerson)}</span></span>
              </div>
            </div>

            <div className="surface-card space-y-3 p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Flame size={16} className="text-rose-500" /> إرسال طلب إلى شاشة المطبخ (KDS)
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {([["dine_in", "محلي (طاولة)"], ["takeaway", "سفري"], ["delivery", "توصيل"]] as const).map(([c, lbl]) => (
                  <button key={c} type="button" onClick={() => setChannel(c)}
                    className={`rounded-full px-3 py-1 text-xs font-bold ${channel === c ? "bg-accent text-white" : "border border-line bg-surface-2 text-sub"}`}>
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="قسم التحضير">
                  <select value={station} onChange={(e) => setStation(e.target.value as KdsStation)} className={inputCls}>
                    <option value="grill">قسم الشواية</option>
                    <option value="kitchen">المطبخ الرئيسي</option>
                    <option value="bar">البار والمشروبات</option>
                  </select>
                </Field>
                <Field label={channel === "dine_in" ? "الطاولة" : "الزبون"}>
                  <input value={tableOrCust} onChange={(e) => setTableOrCust(e.target.value)} className={inputCls} />
                </Field>
                <Field label="الأصناف المطلوبة" className="col-span-2">
                  <input value={itemsSummary} onChange={(e) => setItemsSummary(e.target.value)} placeholder="مثال: 2 نفر مندي + 1 سلطة + 2 عصير" className={inputCls} />
                </Field>
                <Field label="قيمة الطلب">
                  <input type="number" min="0" value={orderTotal} onChange={(e) => setOrderTotal(e.target.value)} className={`${inputCls} num`} />
                </Field>
                {channel === "delivery" && (
                  <>
                    <Field label="رسوم التوصيل"><input type="number" min="0" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} className={`${inputCls} num`} /></Field>
                    <Field label="السائق"><input value={driverName} onChange={(e) => setDriverName(e.target.value)} className={inputCls} /></Field>
                    <Field label="العنوان"><input value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} /></Field>
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_MODIFIERS.map((m) => (
                  <button key={m} type="button" onClick={() => toggleMod(m)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${selectedMods.includes(m) ? "bg-amber-500 text-white" : "border border-line bg-surface-2 text-sub"}`}>
                    {m}
                  </button>
                ))}
              </div>
              <Btn variant="primary" onClick={sendToKds} className="btn-3d-primary w-full justify-center">
                <Flame size={15} /> إرسال إلى {KDS_STATION_LABELS[station]}
              </Btn>
            </div>
          </div>

          <div className="surface-card space-y-2.5 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">تذاكر شاشة المطبخ النشطة ({state.kdsTickets.length})</h3>
            {state.kdsTickets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">لا توجد طلبات في شاشة المطبخ حالياً.</div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {state.kdsTickets.map((k) => {
                  const st = kdsBadge[k.status];
                  return (
                    <div key={k.id} className="rounded-2xl border border-line bg-surface-2/40 p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-navy-900">{k.tableOrCustomer}</span>
                        <button type="button" onClick={() => cycleKds(k.id)}><Badge tone={st.tone}>{st.label}</Badge></button>
                      </div>
                      <div className="text-[11px] font-bold text-accent">{KDS_STATION_LABELS[k.station]} • <span className="num">{k.createdAtTime}</span></div>
                      <div className="text-navy-900 font-semibold">{k.itemsSummary}</div>
                      {k.modifiers && <div className="text-[11px] font-bold text-warn">{k.modifiers}</div>}
                      {k.channel === "delivery" && (
                        <div className="flex items-center gap-1 text-[11px] text-muted"><Truck size={11} /> {k.driverName || "سائق"} — {k.address || "—"}</div>
                      )}
                      <div className="flex items-center justify-between gap-2 border-t border-line pt-1.5">
                        <span className="num font-extrabold text-ok">{money(k.totalAmount)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setKotPrint({
                              tableOrCustomer: k.tableOrCustomer,
                              station: KDS_STATION_LABELS[k.station],
                              time: k.createdAtTime,
                              items: k.itemsSummary,
                              modifiers: k.modifiers,
                              channel: k.channel === "dine_in" ? "صالة" : k.channel === "takeaway" ? "سفري" : "توصيل",
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[10px] font-bold text-navy-900 hover:border-blue-400"
                        >
                          <Printer size={11} /> تذكرة مطبخ
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {kotPrint && (
            <Modal
              onClose={() => setKotPrint(null)}
              title="تذكرة المطبخ (KOT) — بدون أسعار"
              footer={
                <>
                  <Btn onClick={() => setKotPrint(null)}>إغلاق</Btn>
                  <Btn
                    variant="primary"
                    onClick={() => {
                      appendPrintArchiveEntry(activeCompanyId, {
                        kind: "kot",
                        refNo: `KOT-${kotPrint.time.replace(/[^0-9]/g, "") || "KDS"}`,
                        dedupeKey: `KDS-${kotPrint.tableOrCustomer}-${kotPrint.time}`,
                        subjectName: kotPrint.tableOrCustomer,
                        date: today,
                        companyName: company.name,
                        reprintCount: 1,
                        payload: {
                          kind: "kot",
                          data: {
                            ticketNo: `KOT-${kotPrint.time.replace(/[^0-9]/g, "") || "KDS"}`,
                            date: today,
                            timestamp: kotPrint.time,
                            channelAndRef: `${kotPrint.station} • ${kotPrint.channel} • ${kotPrint.tableOrCustomer}`,
                            note: kotPrint.modifiers || "",
                            items: [{ name: kotPrint.items, unit: "طلب", quantity: 1 }],
                          },
                        },
                      });
                      printModal(true);
                    }}
                  >
                    <Printer size={14} /> طباعة للمطبخ
                  </Btn>
                </>
              }
            >
              <div className="space-y-3 rounded-xl border-2 border-dashed border-slate-800 bg-white p-4 text-slate-900 text-xs">
                <div className="border-b border-slate-400 pb-2 text-center">
                  <div className="text-base font-black">تذكرة تحضير مطبخ</div>
                  <div className="text-[11px] font-bold text-slate-600">{kotPrint.station} • {kotPrint.channel}</div>
                </div>
                <div className="flex justify-between font-bold">
                  <span>{kotPrint.tableOrCustomer}</span>
                  <span className="num">{kotPrint.time}</span>
                </div>
                <div className="rounded-lg bg-slate-100 p-3 text-sm font-black leading-relaxed">{kotPrint.items}</div>
                {kotPrint.modifiers && (
                  <div className="rounded-lg border border-amber-400 bg-amber-50 p-2 text-xs font-bold text-amber-900">
                    ملاحظات التحضير: {kotPrint.modifiers}
                  </div>
                )}
                <div className="pt-1 text-center text-[10px] text-slate-500">تذكرة داخلية للمطبخ — لا تتضمن أسعاراً</div>
              </div>
            </Modal>
          )}
          <PrintArchiveSection
            companyId={activeCompanyId}
            allowedKinds={["kot"]}
            title="أرشيف تذاكر المطبخ (KOT) — بدون أسعار"
            emptyHint="كل تذكرة مطبخ تُطبع من شاشة KDS أو من نقطة البيع تُحفظ هنا تلقائياً لإعادة طباعتها للمطبخ في أي وقت."
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: CAFE MODIFIERS & STAMP LOYALTY                             */}
      {/* ================================================================= */}
      {currentTab === "cafe" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Coffee size={16} className="text-amber-600" /> تسعير الأحجام والإضافات (Modifiers)
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="المشروب"><input value={drinkBase} onChange={(e) => setDrinkBase(e.target.value)} className={inputCls} /></Field>
              <Field label="السعر الأساسي"><input type="number" min="0" value={drinkBasePrice} onChange={(e) => setDrinkBasePrice(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="نوع الحليب"><select value={milkType} onChange={(e) => setMilkType(e.target.value)} className={inputCls}><option>حليب كامل الدسم</option><option>خالي الدسم</option><option>لوز / شوفان</option></select></Field>
              <Field label="السكر"><select value={sugarLevel} onChange={(e) => setSugarLevel(e.target.value)} className={inputCls}><option>بدون سكر</option><option>سكر خفيف</option><option>سكر وسط</option><option>زيادة سكر</option></select></Field>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["small", "medium", "large"] as DrinkSize[]).map((sz) => (
                <button key={sz} type="button" onClick={() => setDrinkSize(sz)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${drinkSize === sz ? "pill-tab-active" : "border border-line bg-surface-2 text-sub"}`}>
                  {DRINK_SIZE_DELTA[sz].label} {DRINK_SIZE_DELTA[sz].delta > 0 ? `(+${DRINK_SIZE_DELTA[sz].delta})` : ""}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CAFE_EXTRAS.map((ex) => {
                const on = pickedExtras.includes(ex.label);
                return (
                  <button key={ex.label} type="button"
                    onClick={() => setPickedExtras((p) => on ? p.filter((x) => x !== ex.label) : [...p, ex.label])}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${on ? "bg-amber-500 text-white" : "border border-line bg-surface-2 text-sub"}`}>
                    {ex.label} (+{ex.price})
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="الكمية"><input type="number" min="1" value={drinkQty} onChange={(e) => setDrinkQty(e.target.value)} className={`${inputCls} num`} /></Field>
              <SummaryTile label="سعر الكوب" value={money(cafePrice.unitTotal)} tone="blue" />
              <SummaryTile label="الإجمالي" value={money(cafePrice.lineTotal)} tone="ok" />
            </div>
            <div className="text-[11px] text-muted">
              لتسجيل تالف الفواكه والحليب اليومي، يمكنك استخدام صفحة <Link href="/retail-ops" className="font-bold text-accent underline">التالف والهالك</Link>.
            </div>
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="text-sm font-extrabold text-navy-900">بطاقات الولاء السريعة (اشترِ 5 والسادس مجاناً)</h2>
            <div className="grid grid-cols-3 gap-2">
              <Field label="الزبون"><input value={lyName} onChange={(e) => setLyName(e.target.value)} className={inputCls} /></Field>
              <Field label="الجوال"><input value={lyPhone} onChange={(e) => setLyPhone(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="الهدف"><input type="number" min="2" value={lyGoal} onChange={(e) => setLyGoal(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>
            <Btn variant="primary" onClick={addLoyaltyCard} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> إصدار بطاقة ولاء جديدة
            </Btn>
            <div className="space-y-2 border-t border-line pt-3">
              {state.loyaltyCards.map((c) => {
                const st = computeStampLoyalty(c.stamps, c.goal);
                return (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                    <div>
                      <div className="font-bold text-navy-900">{c.customerName} <span className="num text-[11px] text-muted">({c.phone})</span></div>
                      <div className="num text-[11px] text-sub">أختام: {st.currentStamps}/{st.goal} • مسترد: {c.redeemedCount}</div>
                    </div>
                    <button type="button" onClick={() => stampCard(c.id)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold ${st.freeReady ? "bg-emerald-600 text-white" : "bg-accent-soft text-accent"}`}>
                      {st.freeReady ? "صرف كوب مجاني!" : "+ ختم"}
                    </button>
                  </div>
                );
              })}
              {state.loyaltyCards.length === 0 && <div className="p-5 text-center text-xs text-muted">لا توجد بطاقات ولاء بعد.</div>}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: HOTELS ROOM RACK & FOLIO                                   */}
      {/* ================================================================= */}
      {currentTab === "hotel" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <BedDouble size={16} className="text-accent" /> لوحة الغرف والشقق (Room Rack)
              </h2>
              <Badge tone="blue">الإشغال: {occupancy.occupancyPct}%</Badge>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {state.rooms.map((r) => {
                const st = roomBadge[r.status];
                const active = r.id === selectedRoom?.id;
                return (
                  <button key={r.id} type="button" onClick={() => setSelectedRoomId(r.id)}
                    className={`rounded-2xl border p-3 text-right transition ${active ? "border-accent bg-accent-soft/60 shadow-xs" : "border-line bg-surface-2/40 hover:border-accent/50"}`}>
                    <div className="flex items-center justify-between gap-1">
                      <span className="num font-extrabold text-navy-900">غرفة {r.roomNo}</span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    <div className="mt-1 text-[11px] text-muted">{ROOM_TYPE_LABELS[r.roomType]}</div>
                    <div className="num mt-1 text-xs font-bold text-accent">{money(r.dailyRate)}/ليلة</div>
                    {r.guestName && <div className="mt-1 truncate text-[10px] font-bold text-sub">{r.guestName}</div>}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <SummaryTile label="متاحة الآن" value={`${occupancy.available}`} tone="ok" />
              <SummaryTile label="مسكونة" value={`${occupancy.occupied}`} tone="bad" />
              <SummaryTile label="نسبة الإشغال" value={`${occupancy.occupancyPct}%`} tone="indigo" />
            </div>
          </div>

          {selectedRoom && folio && (
            <div className="surface-card space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="whitespace-nowrap text-sm font-extrabold text-navy-900">غرفة {selectedRoom.roomNo} — {ROOM_TYPE_LABELS[selectedRoom.roomType]}</h2>
                <select value={selectedRoom.status} onChange={(e) => setRoomStatus(selectedRoom.id, e.target.value as RoomStatus)} className={`${inputCls} h-8 w-32 shrink-0 text-xs`}>
                  <option value="available">متاحة</option>
                  <option value="reserved">محجوزة</option>
                  <option value="occupied">مسكونة</option>
                  <option value="cleaning">تنظيف</option>
                  <option value="maintenance">صيانة</option>
                </select>
              </div>

              {selectedRoom.status !== "occupied" ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="اسم النزيل"><input value={gName} onChange={(e) => setGName(e.target.value)} className={inputCls} /></Field>
                    <Field label="رقم الهوية / الجواز"><input value={gIdNo} onChange={(e) => setGIdNo(e.target.value)} className={`${inputCls} num`} /></Field>
                    <Field label="المرافقون"><input type="number" min="0" value={gCompanions} onChange={(e) => setGCompanions(e.target.value)} className={`${inputCls} num`} /></Field>
                    <Field label="التأمين المسترد (عربون)"><input type="number" min="0" value={gDeposit} onChange={(e) => setGDeposit(e.target.value)} className={`${inputCls} num`} /></Field>
                  </div>
                  <Btn variant="primary" onClick={checkInRoom} className="btn-3d-primary w-full justify-center">
                    <CheckCircle2 size={15} /> تسجيل دخول (Check-in)
                  </Btn>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl bg-surface-2/60 p-3 text-xs">
                    <div className="font-bold text-navy-900">النزيل: {selectedRoom.guestName}</div>
                    <div className="text-[11px] text-muted">هوية: <span className="num">{selectedRoom.guestIdNo || "—"}</span> • دخول: <span className="num">{selectedRoom.checkIn}</span></div>
                  </div>
                  <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                    <Field label="خدمة إضافية (فوليو)"><input value={extraLabel} onChange={(e) => setExtraLabel(e.target.value)} className={`${inputCls} h-8 text-xs`} /></Field>
                    <Field label="المبلغ"><input type="number" min="0" value={extraAmount} onChange={(e) => setExtraAmount(e.target.value)} className={`${inputCls} num h-8 text-xs`} /></Field>
                    <button type="button" onClick={addFolioExtra} className="h-8 rounded-full bg-accent px-3 text-xs font-bold text-white">+ إضافة</button>
                  </div>
                  <Field label="عدد الليالي">
                    <input type="number" min="1" value={gNights} onChange={(e) => setGNights(e.target.value)} className={`${inputCls} num max-w-[120px]`} />
                  </Field>
                  <div className="grid grid-cols-3 gap-2">
                    <SummaryTile label="الإقامة + الخدمات" value={money(folio.grossTotal)} tone="blue" />
                    <SummaryTile label="التأمين المودع" value={money(folio.deposit)} tone="amber" />
                    <SummaryTile label={folio.netBalanceDue >= 0 ? "متبقي على النزيل" : "مسترد للنزيل"} value={money(Math.abs(folio.netBalanceDue))} tone="ok" />
                  </div>
                  <Btn variant="primary" onClick={checkOutAndPost} className="btn-3d-success w-full justify-center">
                    <CheckCircle2 size={15} /> تسجيل مغادرة وترحيل الفوليو
                  </Btn>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: WEDDING & EVENT HALLS                                      */}
      {/* ================================================================= */}
      {currentTab === "events" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <CalendarCheck size={16} className="text-purple-600" /> عقد حجز قاعة (مانع الحجز المزدوج)
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="تاريخ المناسبة"><input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className={inputCls} /></Field>
              <Field label="الفترة">
                <select value={evSlot} onChange={(e) => setEvSlot(e.target.value as EventSlot)} className={inputCls}>
                  <option value="afternoon">مقيل / غداء</option>
                  <option value="evening">سهرة / عشاء</option>
                  <option value="full_day">يوم كامل</option>
                </select>
              </Field>
              <Field label="صاحب المناسبة"><input value={evClient} onChange={(e) => setEvClient(e.target.value)} className={inputCls} /></Field>
              <Field label="رقم الهاتف"><input value={evPhone} onChange={(e) => setEvPhone(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="إيجار القاعة الأساسي"><input type="number" min="0" value={evBase} onChange={(e) => setEvBase(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="سعر الإضافات والباقة"><input type="number" min="0" value={evAddons} onChange={(e) => setEvAddons(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="وصف الإضافات (كوشة/صوتيات/ضيافة)" className="col-span-2"><input value={evAddonsDesc} onChange={(e) => setEvAddonsDesc(e.target.value)} className={inputCls} /></Field>
              <Field label="العربون / المدفوع"><input type="number" min="0" value={evPaid} onChange={(e) => setEvPaid(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="مصاريف الحفل (ديزل/عمال/تنظيف)"><input type="number" min="0" value={evExpenses} onChange={(e) => setEvExpenses(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>
            {conflict && (
              <div className="flex items-center gap-2 rounded-xl border border-bad-border bg-bad-soft p-3 text-xs font-bold text-bad">
                <AlertTriangle size={14} /> تضارب حجز! التاريخ محجوز مسبقاً ({EVENT_SLOT_LABELS[conflict.slot]}) باسم: {conflict.clientName}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <SummaryTile label="إجمالي العقد" value={money(previewContract.contractTotal)} tone="blue" />
              <SummaryTile label="المتبقي" value={money(previewContract.remaining)} tone="amber" />
              <SummaryTile label="صافي ربح الحفل" value={money(previewContract.netProfit)} tone={previewContract.netProfit >= 0 ? "ok" : "bad"} />
            </div>
            <Btn variant="primary" disabled={Boolean(conflict)} onClick={addEventBooking} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> تثبيت عقد الحجز
            </Btn>
          </div>

          <div className="surface-card space-y-2.5 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">جدول الحجوزات القادمة ({state.eventBookings.length})</h3>
            {state.eventBookings.map((b) => {
              const s = computeEventContractSummary(b);
              return (
                <div key={b.id} className="rounded-2xl border border-line bg-surface-2/40 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{b.clientName}</span>
                    <Badge tone="blue">{EVENT_SLOT_LABELS[b.slot]}</Badge>
                  </div>
                  <div className="num text-[11px] text-muted">{b.eventDate} • {b.addonsDesc}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-1.5 text-[11px]">
                    <span>متبقي: <strong className="num text-warn">{money(s.remaining)}</strong></span>
                    <span>صافي الربح: <strong className="num text-ok">{money(s.netProfit)}</strong></span>
                    <button type="button" onClick={() => persist({ ...state, eventBookings: state.eventBookings.filter((x) => x.id !== b.id) })} className="text-bad"><Trash2 size={13} /></button>
                  </div>
                </div>
              );
            })}
            {state.eventBookings.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد حجوزات قاعات مسجلة بعد.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "blue" | "indigo" | "ok" | "amber" | "bad";
}) {
  const colors = {
    blue: "from-blue-500/10 to-cyan-500/5 border-blue-500/20 text-blue-700",
    indigo: "from-indigo-500/10 to-purple-500/5 border-indigo-500/20 text-indigo-700",
    ok: "from-emerald-500/10 to-teal-500/5 border-emerald-500/20 text-emerald-700",
    amber: "from-amber-500/10 to-orange-500/5 border-amber-500/20 text-amber-700",
    bad: "from-rose-500/10 to-pink-500/5 border-rose-500/20 text-rose-700",
  };
  return (
    <div className={`rounded-2xl border bg-gradient-to-br p-3 ${colors[tone]}`}>
      <div className="text-[11px] font-bold opacity-80">{label}</div>
      <div className="num mt-1 truncate text-sm font-extrabold sm:text-base">{value}</div>
    </div>
  );
}
