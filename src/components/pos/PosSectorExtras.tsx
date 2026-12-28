"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, BedDouble, Car, CheckCircle2, Pill, Printer, RefreshCw, Scale, Search, Shirt, Smartphone } from "lucide-react";
import { Badge, Btn, Modal, inputCls, printModal } from "@/components/ui/ui";
import { localISODate, round2 } from "@/lib/format";
import { loadAutoState, searchAutoPartsWithAlternatives } from "@/lib/auto-ops";
import { loadFashionState, type FashionVariantRecord } from "@/lib/fashion-ops";
import { loadHospitalityState, saveHospitalityState } from "@/lib/hospitality-ops";
import { loadClinicEmrState, saveClinicEmrState } from "@/lib/clinic-emr";
import { extractPendingClinicalOrders, markClinicalOrderCompleted } from "@/lib/batch2-pos-bridges";
import { appendPrintArchiveEntry } from "@/lib/print-archive";
import type { KitchenTicketPayload } from "@/lib/sector-deep-links";

export function AutoCompatibilityBar({
  companyId,
  onPickQuery,
  money,
}: {
  companyId: string;
  onPickQuery: (partNameOrCode: string) => void;
  money: (n: number) => string;
}) {
  const [makeModel, setMakeModel] = useState("");
  const parts = useMemo(() => loadAutoState(companyId).parts, [companyId]);
  const res = useMemo(() => searchAutoPartsWithAlternatives(parts, makeModel), [parts, makeModel]);

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-2.5 text-xs space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 font-extrabold text-blue-900">
          <Car size={14} /> بحث توافق السيارة والبدائل
        </span>
        <div className="relative min-w-0 flex-1">
          <Search size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={makeModel}
            onChange={(e) => setMakeModel(e.target.value)}
            placeholder="ابحث بـ كامري / هايلكس / OEM / 2018..."
            className="h-8 w-full rounded-lg border border-blue-200 bg-white pr-8 pl-2 text-xs font-semibold"
          />
        </div>
      </div>
      {makeModel.trim() && (
        <div className="space-y-1.5">
          {parts.length === 0 ? (
            <div className="text-[11px] text-muted">لا يوجد دليل قطع غيار مضاف بعد — أضف القطع من شاشة «قطع الغيار والبدائل».</div>
          ) : res.matches.length === 0 ? (
            <div className="text-[11px] text-muted">لا توجد قطع مطابقة لـ «{makeModel}».</div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {res.matches.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onPickQuery(p.invItemCode || p.oemNumber || p.name)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2 py-1 text-[11px] font-bold text-navy-900 hover:border-blue-500"
                >
                  <span>{p.name}</span>
                  <span className="num text-[10px] text-muted">{p.fitmentMake} {p.fitmentModel}</span>
                  <Badge tone={p.qty > 0 ? "green" : "red"}>{p.qty > 0 ? money(p.unitPrice) : "نفد"}</Badge>
                </button>
              ))}
            </div>
          )}
          {res.alternatives.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-blue-200/60 pt-1.5">
              <span className="text-[10px] font-extrabold text-emerald-700">بدائل مقترحة:</span>
              {res.alternatives.slice(0, 4).map((alt) => (
                <button
                  key={alt.id}
                  type="button"
                  onClick={() => onPickQuery(alt.invItemCode || alt.oemNumber || alt.name)}
                  className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  {alt.name} ({money(alt.unitPrice)})
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FashionVariantPickerBar({
  companyId,
  onSelectVariant,
  money,
}: {
  companyId: string;
  onSelectVariant: (v: FashionVariantRecord) => void;
  money: (n: number) => string;
}) {
  const [filter, setFilter] = useState("");
  const variants = useMemo(() => loadFashionState(companyId).variants, [companyId]);
  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return variants.slice(0, 8);
    return variants
      .filter((v) =>
        `${v.modelName} ${v.size} ${v.color} ${v.barcode}`.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [variants, filter]);

  if (variants.length === 0) return null;

  return (
    <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-2.5 text-xs space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 font-extrabold text-purple-900">
          <Shirt size={14} /> اختيار متغير (مقاس × لون)
        </span>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="ابحث بالموديل / المقاس / اللون / الباركود..."
          className="h-8 min-w-0 flex-1 rounded-lg border border-purple-200 bg-white px-2.5 text-xs"
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {list.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => onSelectVariant(v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-2 py-1 text-[11px] font-bold text-navy-900 hover:border-purple-500"
          >
            <span>{v.modelName}</span>
            <Badge tone="blue">{v.size} / {v.color}</Badge>
            <span className="num text-[10px] text-muted" dir="ltr">{v.barcode}</span>
            <Badge tone={v.qty > 0 ? "green" : "red"}>{v.qty}</Badge>
            <span className="num text-purple-700">{money(v.price)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ScaleGramQuickButtons({
  onSetWeight,
  unitPrice,
  money,
}: {
  onSetWeight: (kg: number) => void;
  unitPrice: number;
  money: (n: number) => string;
}) {
  const presets = [
    { label: "250 جم", kg: 0.25 },
    { label: "500 جم", kg: 0.5 },
    { label: "750 جم", kg: 0.75 },
    { label: "1 كجم", kg: 1 },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1 pt-0.5">
      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700">
        <Scale size={11} /> ميزان:
      </span>
      {presets.map((p) => (
        <button
          key={p.kg}
          type="button"
          onClick={() => onSetWeight(p.kg)}
          title={`${p.label} = ${money(round2(p.kg * unitPrice))}`}
          className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function TradeInAndExchangeFooter({
  showTradeIn,
  showExchange,
  tradeInDevice,
  setTradeInDevice,
  tradeInSerial,
  setTradeInSerial,
  tradeInAmount,
  setTradeInAmount,
  exchangeLabel,
  setExchangeLabel,
  exchangeCredit,
  setExchangeCredit,
}: {
  showTradeIn: boolean;
  showExchange: boolean;
  tradeInDevice: string;
  setTradeInDevice: (v: string) => void;
  tradeInSerial: string;
  setTradeInSerial: (v: string) => void;
  tradeInAmount: string;
  setTradeInAmount: (v: string) => void;
  exchangeLabel: string;
  setExchangeLabel: (v: string) => void;
  exchangeCredit: string;
  setExchangeCredit: (v: string) => void;
}) {
  const [openTrade, setOpenTrade] = useState(false);
  const [openEx, setOpenEx] = useState(false);
  if (!showTradeIn && !showExchange) return null;

  return (
    <div className="space-y-1.5">
      {showTradeIn && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-xs">
          <button
            type="button"
            onClick={() => setOpenTrade((v) => !v)}
            className="flex w-full items-center justify-between font-extrabold text-amber-900"
          >
            <span className="inline-flex items-center gap-1"><Smartphone size={13} /> استبدال مستعمل (Trade-in)</span>
            <span className="text-[10px]">{Number(tradeInAmount) > 0 ? `−${tradeInAmount}` : openTrade ? "إخفاء" : "إضافة"}</span>
          </button>
          {openTrade && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <input value={tradeInDevice} onChange={(e) => setTradeInDevice(e.target.value)} placeholder="موديل المستعمل" className={`${inputCls} h-8 text-[11px]`} />
              <input value={tradeInSerial} onChange={(e) => setTradeInSerial(e.target.value)} placeholder="IMEI / سيريال" className={`${inputCls} h-8 text-[11px]`} dir="ltr" />
              <input type="number" min="0" value={tradeInAmount} onChange={(e) => setTradeInAmount(e.target.value)} placeholder="قيمة المقاصة" className={`${inputCls} col-span-2 h-8 text-[11px] num font-bold`} />
            </div>
          )}
        </div>
      )}
      {showExchange && (
        <div className="rounded-lg border border-purple-200 bg-purple-50/70 p-2 text-xs">
          <button
            type="button"
            onClick={() => setOpenEx((v) => !v)}
            className="flex w-full items-center justify-between font-extrabold text-purple-900"
          >
            <span className="inline-flex items-center gap-1"><ArrowLeftRight size={13} /> استبدال مباشر بنفس الفاتورة</span>
            <span className="text-[10px]">{Number(exchangeCredit) > 0 ? `−${exchangeCredit}` : openEx ? "إخفاء" : "إضافة"}</span>
          </button>
          {openEx && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <input value={exchangeLabel} onChange={(e) => setExchangeLabel(e.target.value)} placeholder="القطعة المسترجعة" className={`${inputCls} h-8 text-[11px]`} />
              <input type="number" min="0" value={exchangeCredit} onChange={(e) => setExchangeCredit(e.target.value)} placeholder="قيمة الاستبدال" className={`${inputCls} h-8 text-[11px] num font-bold`} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function KitchenTicketModal({
  payload,
  onClose,
  companyId,
  companyName,
}: {
  payload: KitchenTicketPayload | null;
  onClose: () => void;
  companyId?: string;
  companyName?: string;
}) {
  if (!payload) return null;
  const handlePrint = () => {
    if (companyId) {
      appendPrintArchiveEntry(companyId, {
        kind: "kot",
        refNo: payload.ticketNo,
        dedupeKey: payload.ticketNo,
        subjectName: payload.channelAndRef,
        date: payload.date,
        companyName: companyName || "مطعم / كافيه",
        reprintCount: 1,
        payload: { kind: "kot", data: payload },
      });
    }
    printModal(true);
  };
  return (
    <Modal
      onClose={onClose}
      title="تذكرة المطبخ (KOT) — بدون أسعار"
      size="sm"
      footer={
        <>
          <Btn onClick={onClose}>إغلاق</Btn>
          <Btn variant="primary" onClick={handlePrint}>
            <Printer size={14} /> طباعة للمطبخ
          </Btn>
        </>
      }
    >
      <div className="mx-auto max-w-[260px] space-y-2.5 rounded-xl border-2 border-dashed border-slate-800 bg-white p-3.5 text-xs text-slate-900">
        <div className="border-b border-slate-400 pb-2 text-center">
          <div className="text-sm font-black">تذكرة تحضير مطبخ</div>
          <div className="text-[10px] font-bold text-slate-600">{payload.ticketNo} · {payload.timestamp}</div>
          <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
            <RefreshCw size={10} /> {payload.channelAndRef}
          </div>
        </div>
        <div className="divide-y divide-dashed divide-slate-300">
          {payload.items.map((it, i) => (
            <div key={i} className="flex items-center justify-between py-1.5 font-black text-sm">
              <span>{it.name}</span>
              <span className="num">{it.quantity} {it.unit}</span>
            </div>
          ))}
        </div>
        {payload.note && (
          <div className="rounded bg-amber-50 p-2 text-[11px] font-bold text-amber-900 border border-amber-300">
            ملاحظة: {payload.note}
          </div>
        )}
        <div className="pt-1 text-center text-[10px] text-slate-500">نسخة داخلية للمطبخ — بدون أسعار أو إجماليات</div>
      </div>
    </Modal>
  );
}

export function PendingRxDispatchBar({
  companyId,
  onPickDrug,
}: {
  companyId: string;
  onPickDrug: (drugName: string, note: string) => void;
}) {
  const [tick, setTick] = useState(0);
  const pending = useMemo(() => {
    void tick;
    return extractPendingClinicalOrders(loadClinicEmrState(companyId), "rx");
  }, [companyId, tick]);

  if (pending.length === 0) return null;

  const markDispensed = (orderId: string) => {
    const cur = loadClinicEmrState(companyId);
    saveClinicEmrState(companyId, markClinicalOrderCompleted(cur, orderId));
    setTick((n) => n + 1);
  };

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 font-extrabold text-emerald-900">
          <Pill size={14} /> روشتات واردة من العيادات جاهزة للصرف ({pending.length})
        </span>
      </div>
      <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
        {pending.slice(0, 8).map(({ order, visit }) => (
          <div
            key={order.id}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px]"
          >
            <button
              type="button"
              onClick={() =>
                onPickDrug(
                  order.details.title || "",
                  `صرف روشتة للمريض ${visit?.patientName || "—"} (${order.details.title} ${order.details.dose || ""})`,
                )
              }
              className="font-bold text-navy-900 hover:text-emerald-700"
            >
              {visit?.patientName || "مراجع"}: {order.details.title}
            </button>
            <button
              type="button"
              onClick={() => markDispensed(order.id)}
              title="تحديد كمصروف"
              className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 size={10} /> صرف
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChargeToRoomButton({
  companyId,
  receiptNo,
  total,
  label,
  onCharged,
}: {
  companyId: string;
  receiptNo: string;
  total: number;
  label: string;
  onCharged: (roomNo: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [chargedRoom, setChargedRoom] = useState<string | null>(null);
  const occupied = useMemo(
    () => loadHospitalityState(companyId).rooms.filter((r) => r.status === "occupied"),
    [companyId],
  );
  if (occupied.length === 0) return null;
  if (chargedRoom) {
    return (
      <span className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800">
        <CheckCircle2 size={12} /> حُمّل على غرفة {chargedRoom}
      </span>
    );
  }
  const handleCharge = () => {
    const hState = loadHospitalityState(companyId);
    const targetId = selectedId || occupied[0]?.id;
    const room = hState.rooms.find((r) => r.id === targetId && r.status === "occupied");
    if (!room) return;
    saveHospitalityState(companyId, {
      ...hState,
      rooms: hState.rooms.map((r) =>
        r.id === room.id
          ? {
              ...r,
              folioExtras: [
                ...(r.folioExtras ?? []),
                {
                  id: `POS-${receiptNo}`,
                  label: `${label} (إيصال #${receiptNo})`,
                  amount: round2(Math.max(0, total)),
                  date: localISODate(),
                  source: "pos",
                },
              ],
            }
          : r,
      ),
    });
    setChargedRoom(room.roomNo);
    setOpen(false);
    onCharged(room.roomNo);
  };
  return (
    <>
      <Btn size="sm" onClick={() => { setSelectedId(occupied[0]?.id ?? ""); setOpen(true); }}>
        <BedDouble size={14} /> تحميل على غرفة
      </Btn>
      {open && (
        <Modal
          title="تحميل الفاتورة على حساب غرفة"
          subtitle={`إيصال #${receiptNo}`}
          onClose={() => setOpen(false)}
          size="sm"
          footer={<><Btn onClick={() => setOpen(false)}>إلغاء</Btn><Btn variant="primary" onClick={handleCharge}>تأكيد التحميل</Btn></>}
        >
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className={inputCls}>
            {occupied.map((r) => (
              <option key={r.id} value={r.id}>غرفة {r.roomNo} — {r.guestName || "نزيل"}</option>
            ))}
          </select>
        </Modal>
      )}
    </>
  );
}

