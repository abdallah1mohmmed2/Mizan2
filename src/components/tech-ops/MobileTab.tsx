"use client";

import { useState } from "react";
import {
  MessageCircle,
  Plus,
  Printer,
  Repeat,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  Wallet,
  Wrench,
  Zap,
} from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { round2 } from "@/lib/format";
import {
  REPAIR_STAGE_LABELS,
  addMonthsIso,
  buildAirtimeTopupEntryInput,
  buildMobileDeviceSaleEntryInput,
  buildMobileTradeInEntryInput,
  buildRepairDepositEntryInput,
  buildRepairEntryInput,
  buildRepairRefundEntryInput,
  buildRepairWageSettlementEntryInput,
  buildSimRechargeEntryInput,
  buildTechWhatsAppUrl,
  computeAirtimeSale,
  computeMobileTradeIn,
  computeRepairBilling,
  isImeiDuplicate,
  sumUnsettledTechWages,
  validateImei,
  type MobileDeviceRecord,
  type MobileRepairTicket,
  type RepairStage,
  type TechPaymentMethod,
} from "@/lib/tech-ops";
import type { TechTabProps } from "./TechOpsManager";
import { PaymentControls, makeTechId } from "./TechShared";

export function MobileTab({ state, persist, today, cur, rate, customers, companyName, whatsappCountryCode, money, submitEntry, toast }: TechTabProps) {
  const defaultMethod: TechPaymentMethod = cur === "YER" ? "cash" : "bank";

  // Inventory add device/accessory
  const [devKind, setDevKind] = useState<"device" | "accessory">("device");
  const [devModel, setDevModel] = useState("");
  const [devImei, setDevImei] = useState("");
  const [devCond, setDevCond] = useState<"new" | "used">("new");
  const [devWarrantyM, setDevWarrantyM] = useState("12");
  const [devCost, setDevCost] = useState("");
  const [devPrice, setDevPrice] = useState("");
  const [devQty, setDevQty] = useState("1");
  const [devFilter, setDevFilter] = useState<"all" | "stock" | "sold" | "accessory">("all");
  const [devQuery, setDevQuery] = useState("");

  // Direct sale modal
  const [sellingDev, setSellingDev] = useState<MobileDeviceRecord | null>(null);
  const [sellBuyer, setSellBuyer] = useState("");
  const [sellPhone, setSellPhone] = useState("");
  const [sellMethod, setSellMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [sellPartyId, setSellPartyId] = useState("");
  const [printWarrantyDev, setPrintWarrantyDev] = useState<MobileDeviceRecord | null>(null);

  // Trade-in
  const [tiNewPrice, setTiNewPrice] = useState("");
  const [tiNewCost, setTiNewCost] = useState("");
  const [tiUsedModel, setTiUsedModel] = useState("");
  const [tiUsedImei, setTiUsedImei] = useState("");
  const [tiUsedVal, setTiUsedVal] = useState("");
  const [tiSeller, setTiSeller] = useState("");
  const [tiSellerId, setTiSellerId] = useState("");
  const [tiSellerPhone, setTiSellerPhone] = useState("");
  const [tiMethod, setTiMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [tiPartyId, setTiPartyId] = useState("");

  // SIM & Airtime
  const [simCarrier, setSimCarrier] = useState("يمن موبايل");
  const [simPct, setSimPct] = useState("3.5");
  const [simInitBal, setSimInitBal] = useState("");
  const [simId, setSimId] = useState("");
  const [topupAmt, setTopupAmt] = useState("");
  const [topupMethod, setTopupMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [topupPartyId, setTopupPartyId] = useState("");
  const [rechargeAmt, setRechargeAmt] = useState("");
  const [rechargeMethod, setRechargeMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");

  // Repair Ticket create
  const [repCust, setRepCust] = useState("");
  const [repPhone, setRepPhone] = useState("");
  const [repModel, setRepModel] = useState("");
  const [repImei, setRepImei] = useState("");
  const [repFault, setRepFault] = useState("");
  const [repState, setRepState] = useState<MobileRepairTicket["deviceState"]>("working");
  const [repLock, setRepLock] = useState("");
  const [repParts, setRepParts] = useState("");
  const [repLabor, setRepLabor] = useState("");
  const [repDep, setRepDep] = useState("");
  const [repDepMethod, setRepDepMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");
  const [repTech, setRepTech] = useState("");
  const [repPct, setRepPct] = useState("40");
  const [repDue, setRepDue] = useState(today);
  const [wageMethod, setWageMethod] = useState<Exclude<TechPaymentMethod, "credit">>(cur === "YER" ? "cash" : "bank");

  // Repair delivery modal & print
  const [deliverTicket, setDeliverTicket] = useState<MobileRepairTicket | null>(null);
  const [delivMethod, setDelivMethod] = useState<TechPaymentMethod>(defaultMethod);
  const [delivPartyId, setDelivPartyId] = useState("");
  const [printTicket, setPrintTicket] = useState<MobileRepairTicket | null>(null);

  const selectedSim = state.sims.find((s) => s.id === simId) ?? state.sims[0];
  const tradeInPreview = computeMobileTradeIn({
    newDevicePrice: Number(tiNewPrice) || 0,
    usedDeviceValue: Number(tiUsedVal) || 0,
    sellerName: tiSeller,
    sellerIdNo: tiSellerId,
  });

  const unsettledWages = sumUnsettledTechWages(state.repairs);

  const filteredDevices = state.devices.filter((d) => {
    const isSold = d.recordKind === "sold" || d.inStock === false;
    if (devFilter === "stock" && (isSold || d.kind !== "device")) return false;
    if (devFilter === "sold" && !isSold) return false;
    if (devFilter === "accessory" && d.kind !== "accessory") return false;
    const q = devQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      d.model.toLowerCase().includes(q) ||
      d.imeiOrBarcode.toLowerCase().includes(q) ||
      (d.buyerName ?? "").toLowerCase().includes(q) ||
      (d.sellerName ?? "").toLowerCase().includes(q)
    );
  });

  const handleAddDevice = () => {
    const price = round2(Number(devPrice) || 0);
    const qty = Math.max(1, Math.floor(Number(devQty) || 1));
    const imei = devImei.trim();
    if (!devModel.trim() || !imei || price <= 0) {
      toast("error", "أدخل الموديل والـ IMEI أو الباركود وسعر البيع.");
      return;
    }
    if (devKind === "device" && !validateImei(imei)) {
      toast("error", "رقم الـ IMEI للأجهزة يجب أن يتكون من 8 إلى 17 رقماً.");
      return;
    }
    if (devKind === "device" && isImeiDuplicate(state.devices, imei)) {
      toast("error", "رقم الـ IMEI مسجّل مسبقاً في المخزون المتاح.");
      return;
    }
    const wMonths = Math.max(0, Math.floor(Number(devWarrantyM) || 0));
    persist({
      ...state,
      devices: [
        {
          id: makeTechId("MD"),
          kind: devKind,
          recordKind: "stock",
          inStock: true,
          model: devModel.trim(),
          imeiOrBarcode: imei,
          condition: devCond,
          warrantyMonths: wMonths,
          warrantyLabel: wMonths > 0 ? `ضمان ${wMonths} شهر` : "بدون ضمان",
          costPrice: devCost.trim() ? round2(Math.max(0, Number(devCost) || 0)) : undefined,
          price,
          qty: devKind === "device" ? 1 : qty,
        },
        ...state.devices,
      ],
    });
    setDevModel("");
    setDevImei("");
    setDevCost("");
    setDevPrice("");
    setDevQty("1");
    toast("success", "تمت إضافة الصنف إلى المخزون.");
  };

  const handleConfirmSellDevice = () => {
    if (!sellingDev) return;
    if (sellMethod === "credit" && !sellPartyId) {
      toast("error", "اختر العميل للبيع الآجل.");
      return;
    }
    const buyer =
      sellBuyer.trim() ||
      (sellMethod === "credit" ? customers.find((c) => c.id === sellPartyId)?.name : "") ||
      "عميل نقدي";
    const entry = buildMobileDeviceSaleEntryInput({
      date: today,
      desc: `بيع ${sellingDev.model} (${sellingDev.imeiOrBarcode})`,
      price: sellingDev.price,
      costPrice: sellingDev.costPrice,
      paymentMethod: sellMethod,
      partyId: sellPartyId || undefined,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل فاتورة البيع.");
      return;
    }
    const wExpiry = sellingDev.warrantyMonths ? addMonthsIso(today, sellingDev.warrantyMonths) : undefined;
    persist({
      ...state,
      devices: state.devices.map((d) => {
        if (d.id !== sellingDev.id) return d;
        if (d.kind === "accessory" && d.qty > 1) {
          return { ...d, qty: d.qty - 1 };
        }
        return {
          ...d,
          recordKind: "sold",
          inStock: false,
          qty: 0,
          buyerName: buyer,
          buyerPhone: sellPhone.trim() || undefined,
          soldDate: today,
          warrantyExpiry: wExpiry,
          entryNo: res.entry?.no,
        };
      }),
    });
    setSellingDev(null);
    setSellBuyer("");
    setSellPhone("");
    toast("success", `تم بيع الجهاز وترحيل القيد${res.entry?.no ? ` (${res.entry.no})` : ""}.`);
  };

  const handleTradeIn = () => {
    const newPrice = round2(Number(tiNewPrice) || 0);
    const usedVal = round2(Number(tiUsedVal) || 0);
    if (newPrice <= 0) {
      toast("error", "أدخل سعر الجهاز الجديد.");
      return;
    }
    if (!validateImei(tiUsedImei)) {
      toast("error", "رقم الـ IMEI إلزامي ويجب أن يتكون من 8 إلى 17 رقماً.");
      return;
    }
    if (isImeiDuplicate(state.devices, tiUsedImei)) {
      toast("error", "رقم الـ IMEI للجهاز المستعمل موجود مسبقاً في المخزون.");
      return;
    }
    if (!tradeInPreview.ok) {
      toast("error", tradeInPreview.error || "بيانات البائع غير مكتملة.");
      return;
    }
    if (newPrice > usedVal && tiMethod === "credit" && !tiPartyId) {
      toast("error", "اختر العميل لترحيل فرق الاستبدال بالآجل.");
      return;
    }
    const entry = buildMobileTradeInEntryInput({
      date: today,
      desc: `استبدال جهاز (${tiUsedModel.trim() || "مستعمل"} — IMEI: ${tiUsedImei.trim()})`,
      newPrice,
      usedValue: usedVal,
      newCostPrice: Number(tiNewCost) || 0,
      paymentMethod: tiMethod,
      partyId: tiPartyId || undefined,
      cur,
      rate,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل القيد.");
      return;
    }
    persist({
      ...state,
      devices: [
        {
          id: makeTechId("MD"),
          kind: "device",
          recordKind: "stock",
          inStock: true,
          model: tiUsedModel.trim() || "جهاز مستعمل",
          imeiOrBarcode: tiUsedImei.trim(),
          condition: "used",
          warrantyLabel: "3 أيام فحص",
          warrantyMonths: 0,
          costPrice: usedVal,
          price: usedVal,
          qty: 1,
          sellerName: tiSeller.trim(),
          sellerIdNo: tiSellerId.trim(),
          sellerPhone: tiSellerPhone.trim() || undefined,
          entryNo: res.entry?.no,
        },
        ...state.devices,
      ],
    });
    setTiNewPrice("");
    setTiNewCost("");
    setTiUsedModel("");
    setTiUsedImei("");
    setTiUsedVal("");
    setTiSeller("");
    setTiSellerId("");
    setTiSellerPhone("");
    toast("success", `تم الاستبدال وتوثيق بيانات البائع${res.entry?.no ? ` (قيد ${res.entry.no})` : ""}.`);
  };

  const handleAddSim = () => {
    const bal = round2(Math.max(0, Number(simInitBal) || 0));
    const pct = round2(Math.min(50, Math.max(0, Number(simPct) || 0)));
    if (!simCarrier.trim()) return;
    let entryNo = "";
    if (bal > 0) {
      const res = submitEntry(
        buildSimRechargeEntryInput({ date: today, carrier: simCarrier.trim(), amount: bal, paymentMethod: rechargeMethod, cur, rate }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل تغذية رصيد الشريحة.");
        return;
      }
      entryNo = res.entry?.no ?? "";
    }
    const id = makeTechId("SM");
    persist({
      ...state,
      sims: [{ id, carrier: simCarrier.trim(), balance: bal, commissionPct: pct }, ...state.sims],
    });
    setSimId(id);
    setSimInitBal("");
    toast("success", `تمت إضافة شريحة ${simCarrier.trim()}${entryNo ? ` (قيد ${entryNo})` : ""}.`);
  };

  const handleRechargeSim = () => {
    if (!selectedSim) return;
    const amt = round2(Number(rechargeAmt) || 0);
    if (amt <= 0) {
      toast("error", "أدخل مبلغ التغذية.");
      return;
    }
    const res = submitEntry(
      buildSimRechargeEntryInput({ date: today, carrier: selectedSim.carrier, amount: amt, paymentMethod: rechargeMethod, cur, rate }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل تغذية الشريحة.");
      return;
    }
    persist({
      ...state,
      sims: state.sims.map((s) => (s.id === selectedSim.id ? { ...s, balance: round2(s.balance + amt) } : s)),
    });
    setRechargeAmt("");
    toast("success", `تمت تغذية ${selectedSim.carrier} بمبلغ ${money(amt)}.`);
  };

  const handleTopup = () => {
    if (!selectedSim) return;
    const amt = round2(Number(topupAmt) || 0);
    if (amt <= 0 || amt > selectedSim.balance) {
      toast("error", "المبلغ غير صالح أو أكبر من رصيد الشريحة.");
      return;
    }
    if (topupMethod === "credit" && !topupPartyId) {
      toast("error", "اختر العميل للشحن الآجل.");
      return;
    }
    const calc = computeAirtimeSale(amt, selectedSim.commissionPct);
    const res = submitEntry(
      buildAirtimeTopupEntryInput({
        date: today,
        carrier: selectedSim.carrier,
        amount: amt,
        commissionEarned: calc.commissionEarned,
        paymentMethod: topupMethod,
        partyId: topupPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل عملية الشحن.");
      return;
    }
    persist({
      ...state,
      sims: state.sims.map((s) => (s.id === selectedSim.id ? { ...s, balance: round2(s.balance - calc.deductedFromSim) } : s)),
      airtimeLogs: [
        {
          id: makeTechId("AT"),
          date: today,
          simId: selectedSim.id,
          carrier: selectedSim.carrier,
          amount: amt,
          commissionEarned: calc.commissionEarned,
          paymentMethod: topupMethod,
          entryNo: res.entry?.no,
        },
        ...state.airtimeLogs,
      ],
    });
    setTopupAmt("");
    toast("success", `تم شحن ${money(amt)} (عمولة: ${money(calc.commissionEarned)})${res.entry?.no ? ` — قيد ${res.entry.no}` : ""}.`);
  };

  const handleCreateRepair = () => {
    if (!repCust.trim() || !repModel.trim() || !repFault.trim()) {
      toast("error", "أدخل اسم العميل والموديل ووصف العطل.");
      return;
    }
    if (repImei.trim() && !validateImei(repImei)) {
      toast("error", "تحقق من صحة رقم الـ IMEI (8 إلى 17 رقماً).");
      return;
    }
    const dep = round2(Math.max(0, Number(repDep) || 0));
    const ticketNo = `FX-${101 + state.repairs.length}`;
    let depEntryNo = "";
    if (dep > 0) {
      const res = submitEntry(
        buildRepairDepositEntryInput({ date: today, desc: `عربون صيانة ${ticketNo} — ${repCust.trim()}`, deposit: dep, paymentMethod: repDepMethod, cur, rate }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل عربون الصيانة.");
        return;
      }
      depEntryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      repairs: [
        {
          id: makeTechId("RP"),
          ticketNo,
          date: today,
          dueDate: repDue || undefined,
          customerName: repCust.trim(),
          customerPhone: repPhone.trim() || undefined,
          deviceModel: repModel.trim(),
          imei: repImei.trim(),
          faultDesc: repFault.trim(),
          deviceState: repState,
          lockCode: repLock.trim() || "—",
          partsCost: round2(Math.max(0, Number(repParts) || 0)),
          laborFee: round2(Math.max(0, Number(repLabor) || 0)),
          depositPaid: dep,
          techName: repTech.trim() || "الفني",
          techCommissionPct: Math.min(100, Math.max(0, Number(repPct) || 0)),
          stage: "inspecting",
          depositEntryNo: depEntryNo || undefined,
        },
        ...state.repairs,
      ],
    });
    setRepCust("");
    setRepPhone("");
    setRepModel("");
    setRepImei("");
    setRepFault("");
    setRepLock("");
    setRepParts("");
    setRepLabor("");
    setRepDep("");
    toast("success", `تم فتح تذكرة الصيانة ${ticketNo}${depEntryNo ? ` (قيد عربون ${depEntryNo})` : ""}.`);
  };

  const handleConfirmDeliverRepair = () => {
    if (!deliverTicket) return;
    const bill = computeRepairBilling({
      partsCost: deliverTicket.partsCost,
      laborFee: deliverTicket.laborFee,
      techCommissionPct: deliverTicket.techCommissionPct,
    });
    const balance = round2(Math.max(0, bill.total - (deliverTicket.depositPaid ?? 0)));
    if (balance > 0 && delivMethod === "credit" && !delivPartyId) {
      toast("error", "اختر العميل لترحيل المتبقي بالآجل.");
      return;
    }
    const res = submitEntry(
      buildRepairEntryInput({
        date: today,
        desc: `صيانة ${deliverTicket.ticketNo} - ${deliverTicket.deviceModel}`,
        total: bill.total,
        depositPaid: deliverTicket.depositPaid ?? 0,
        techShare: bill.techShare,
        paymentMethod: delivMethod,
        partyId: delivPartyId || undefined,
        cur,
        rate,
      }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل فاتورة الصيانة.");
      return;
    }
    persist({
      ...state,
      repairs: state.repairs.map((r) =>
        r.id === deliverTicket.id
          ? { ...r, stage: "delivered", deliveryEntryNo: res.entry?.no, paymentMethod: delivMethod }
          : r,
      ),
    });
    setDeliverTicket(null);
    toast("success", `تم تسليم الجهاز وترحيل ${money(bill.total)} (حصة الفني: ${money(bill.techShare)}).`);
  };

  const handleCancelRepair = (t: MobileRepairTicket) => {
    let refundEntryNo = "";
    if ((t.depositPaid ?? 0) > 0 && t.stage !== "delivered") {
      const res = submitEntry(
        buildRepairRefundEntryInput({
          date: today,
          desc: `رد عربون تذكرة ملغية ${t.ticketNo}`,
          deposit: t.depositPaid ?? 0,
          paymentMethod: wageMethod,
          cur,
          rate,
        }),
        "post",
      );
      if (!res.ok) {
        toast("error", res.errors[0] || "تعذر ترحيل رد العربون.");
        return;
      }
      refundEntryNo = res.entry?.no ?? "";
    }
    persist({
      ...state,
      repairs: state.repairs.map((r) => (r.id === t.id ? { ...r, stage: "cancelled", refundEntryNo: refundEntryNo || undefined } : r)),
    });
    toast("success", `تم إلغاء التذكرة ${t.ticketNo}${refundEntryNo ? ` ورد العربون (قيد ${refundEntryNo})` : ""}.`);
  };

  const handleSettleTechWages = (techName: string, amount: number) => {
    const res = submitEntry(
      buildRepairWageSettlementEntryInput({ date: today, techName, amount, paymentMethod: wageMethod, cur, rate }),
      "post",
    );
    if (!res.ok) {
      toast("error", res.errors[0] || "تعذر ترحيل صرف مستحقات الفني.");
      return;
    }
    persist({
      ...state,
      repairs: state.repairs.map((r) =>
        r.stage === "delivered" && !r.wageSettled && (r.techName.trim() || "غير محدد") === techName
          ? { ...r, wageSettled: true, wageEntryNo: res.entry?.no }
          : r,
      ),
    });
    toast("success", `تم صرف مستحقات ${techName} (${money(amount)}) وإقفال حساب 2102.`);
  };

  return (
    <div className="space-y-6">
      {/* SIM Balances KPI Row */}
      {state.sims.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {state.sims.map((s) => (
            <div key={s.id} className="surface-card p-4">
              <div className="flex items-center justify-between text-xs font-bold text-muted">
                <span>{s.carrier}</span>
                <div className="flex items-center gap-1.5">
                  <Badge tone="blue">عمولة {s.commissionPct}%</Badge>
                  <button type="button" onClick={() => persist({ ...state, sims: state.sims.filter((x) => x.id !== s.id) })} aria-label={`حذف ${s.carrier}`}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </button>
                </div>
              </div>
              <div className="mt-1 text-xl font-extrabold text-ink num">{money(s.balance)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Add Device / Trade-in / Airtime */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="surface-card p-5 space-y-3 xl:col-span-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Plus className="h-5 w-5 text-emerald-600" />
            إضافة جهاز بالسيريال (IMEI) أو إكسسوار بالباركود
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="النوع">
              <select className={inputCls} value={devKind} onChange={(e) => setDevKind(e.target.value as "device" | "accessory")}>
                <option value="device">جهاز (IMEI)</option>
                <option value="accessory">إكسسوار (باركود)</option>
              </select>
            </Field>
            <Field label="الموديل / الاسم *" className="lg:col-span-2">
              <input className={inputCls} value={devModel} onChange={(e) => setDevModel(e.target.value)} placeholder="مثال: iPhone 15 128GB" />
            </Field>
            <Field label="الحالة">
              <select className={inputCls} value={devCond} onChange={(e) => setDevCond(e.target.value as "new" | "used")}>
                <option value="new">جديد</option>
                <option value="used">مستعمل</option>
              </select>
            </Field>
            <Field label={devKind === "device" ? "رقم IMEI *" : "الباركود *"}>
              <input className={`${inputCls} font-mono`} value={devImei} onChange={(e) => setDevImei(e.target.value)} placeholder="15 رقماً للجوال" />
            </Field>
            <Field label="سعر البيع *">
              <input type="number" min="0" className={`${inputCls} num`} value={devPrice} onChange={(e) => setDevPrice(e.target.value)} />
            </Field>
            <Field label="التكلفة (للهامش)">
              <input type="number" min="0" className={`${inputCls} num`} value={devCost} onChange={(e) => setDevCost(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="الضمان (شهر)">
                <input type="number" min="0" className={`${inputCls} num`} value={devWarrantyM} onChange={(e) => setDevWarrantyM(e.target.value)} />
              </Field>
              {devKind === "accessory" && (
                <Field label="الكمية">
                  <input type="number" min="1" className={`${inputCls} num`} value={devQty} onChange={(e) => setDevQty(e.target.value)} />
                </Field>
              )}
            </div>
          </div>
          <Btn variant="success" size="sm" className="w-full justify-center" onClick={handleAddDevice}>
            <Plus className="h-4 w-4" /> حفظ الصنف بالمخزون
          </Btn>
        </section>

        {/* SIM Management & Airtime */}
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Zap className="h-5 w-5 text-amber-500" />
            شرائح الرصيد والشحن الفوري
          </h2>
          {state.sims.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">
              لا توجد شرائح مضافة بعد — أضف شريحة رصيد بالأسفل لبدء الشحن.
            </div>
          ) : (
            <div className="space-y-2.5 border-b border-line pb-3">
              <Field label="الشريحة">
                <select className={inputCls} value={selectedSim?.id ?? ""} onChange={(e) => setSimId(e.target.value)}>
                  {state.sims.map((s) => (
                    <option key={s.id} value={s.id}>{s.carrier} — المتاح {money(s.balance)}</option>
                  ))}
                </select>
              </Field>
              <Field label="مبلغ الشحن / الباقة">
                <input type="number" min="0" className={`${inputCls} num`} value={topupAmt} onChange={(e) => setTopupAmt(e.target.value)} />
              </Field>
              <PaymentControls method={topupMethod} setMethod={setTopupMethod} partyId={topupPartyId} setPartyId={setTopupPartyId} customers={customers} cur={cur} />
              {selectedSim && (Number(topupAmt) || 0) > 0 && (
                <div className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 num">
                  العمولة: {money(computeAirtimeSale(Number(topupAmt) || 0, selectedSim.commissionPct).commissionEarned)}
                </div>
              )}
              <Btn variant="primary" size="sm" className="w-full justify-center" onClick={handleTopup}>تنفيذ الشحن وترحيل القيد</Btn>
              <div className="flex items-end gap-2 pt-1">
                <Field label="تغذية رصيد الشريحة" className="flex-1">
                  <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} value={rechargeAmt} onChange={(e) => setRechargeAmt(e.target.value)} placeholder="مبلغ التغذية" />
                </Field>
                <Btn variant="secondary" size="sm" className="h-9" onClick={handleRechargeSim}>تغذية</Btn>
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <input className={`${inputCls} h-9 text-xs`} placeholder="الشبكة" value={simCarrier} onChange={(e) => setSimCarrier(e.target.value)} />
            <input type="number" min="0" max="50" step="0.5" className={`${inputCls} h-9 text-xs num`} placeholder="عمولة %" value={simPct} onChange={(e) => setSimPct(e.target.value)} />
            <input type="number" min="0" className={`${inputCls} h-9 text-xs num`} placeholder="رصيد أولي" value={simInitBal} onChange={(e) => setSimInitBal(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <select className={`${inputCls} h-9 text-xs flex-1`} value={rechargeMethod} onChange={(e) => setRechargeMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
              {cur === "YER" && <option value="cash">دفع نقدي</option>}
              <option value="bank">تحويل بنكي</option>
            </select>
            <Btn variant="secondary" size="sm" className="h-9" onClick={handleAddSim}><Plus className="h-3.5 w-3.5" /> إضافة شريحة</Btn>
          </div>
        </section>
      </div>

      {/* Trade-in + Create Repair Ticket */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Repeat className="h-5 w-5 text-blue-600" />
            استبدال الأجهزة المستعملة (Trade-in) وتوثيق البائع
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="سعر الجهاز الجديد *"><input type="number" min="0" className={`${inputCls} num`} value={tiNewPrice} onChange={(e) => setTiNewPrice(e.target.value)} /></Field>
            <Field label="تكلفة الجديد (اختياري)"><input type="number" min="0" className={`${inputCls} num`} value={tiNewCost} onChange={(e) => setTiNewCost(e.target.value)} /></Field>
            <Field label="الجهاز المستعمل *"><input className={inputCls} value={tiUsedModel} onChange={(e) => setTiUsedModel(e.target.value)} placeholder="الموديل والحالة" /></Field>
            <Field label="رقم IMEI (إجباري) *"><input className={`${inputCls} font-mono`} value={tiUsedImei} onChange={(e) => setTiUsedImei(e.target.value)} /></Field>
            <Field label="تقييم الجهاز المستعمل *"><input type="number" min="0" className={`${inputCls} num`} value={tiUsedVal} onChange={(e) => setTiUsedVal(e.target.value)} /></Field>
            <Field label="اسم البائع (قانوني) *"><input className={inputCls} value={tiSeller} onChange={(e) => setTiSeller(e.target.value)} /></Field>
            <Field label="رقم الهوية الوطنية *"><input className={inputCls} value={tiSellerId} onChange={(e) => setTiSellerId(e.target.value)} /></Field>
            <Field label="رقم جوال البائع"><input className={inputCls} value={tiSellerPhone} onChange={(e) => setTiSellerPhone(e.target.value)} /></Field>
          </div>
          <PaymentControls method={tiMethod} setMethod={setTiMethod} partyId={tiPartyId} setPartyId={setTiPartyId} customers={customers} cur={cur} />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-slate-50 p-3">
            <div className="text-sm font-extrabold text-ink num">
              الفرق المستحق على العميل: <span className="text-emerald-700">{money(tradeInPreview.netPayable)}</span>
            </div>
            <Btn variant="success" size="sm" onClick={handleTradeIn}>
              <ShieldCheck className="h-4 w-4" /> إتمام الاستبدال
            </Btn>
          </div>
        </section>

        <section className="surface-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Wrench className="h-5 w-5 text-emerald-600" />
            فتح تذكرة صيانة جديدة (هاردوير / سوفتوير)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="اسم العميل *"><input className={inputCls} value={repCust} onChange={(e) => setRepCust(e.target.value)} /></Field>
            <Field label="جوال العميل (واتساب)"><input className={inputCls} value={repPhone} onChange={(e) => setRepPhone(e.target.value)} /></Field>
            <Field label="الجهاز والموديل *"><input className={inputCls} value={repModel} onChange={(e) => setRepModel(e.target.value)} /></Field>
            <Field label="IMEI (اختياري)"><input className={`${inputCls} font-mono`} value={repImei} onChange={(e) => setRepImei(e.target.value)} /></Field>
            <Field label="وصف العطل *"><input className={inputCls} value={repFault} onChange={(e) => setRepFault(e.target.value)} /></Field>
            <Field label="حالة الجهاز">
              <select className={inputCls} value={repState} onChange={(e) => setRepState(e.target.value as MobileRepairTicket["deviceState"])}>
                <option value="working">يعمل</option>
                <option value="cracked_screen">شاشة مكسورة</option>
                <option value="dead">لا يعمل (طافي)</option>
              </select>
            </Field>
            <Field label="رمز القفل / النمط"><input className={inputCls} value={repLock} onChange={(e) => setRepLock(e.target.value)} /></Field>
            <Field label="تكلفة القطع"><input type="number" min="0" className={`${inputCls} num`} value={repParts} onChange={(e) => setRepParts(e.target.value)} /></Field>
            <Field label="أجرة اليد"><input type="number" min="0" className={`${inputCls} num`} value={repLabor} onChange={(e) => setRepLabor(e.target.value)} /></Field>
            <Field label="الفني المسؤول"><input className={inputCls} value={repTech} onChange={(e) => setRepTech(e.target.value)} /></Field>
            <Field label="نسبة الفني %"><input type="number" min="0" max="100" className={`${inputCls} num`} value={repPct} onChange={(e) => setRepPct(e.target.value)} /></Field>
            <Field label="موعد التسليم"><input type="date" className={inputCls} value={repDue} onChange={(e) => setRepDue(e.target.value)} /></Field>
            <Field label="عربون الصيانة (2102)"><input type="number" min="0" className={`${inputCls} num`} value={repDep} onChange={(e) => setRepDep(e.target.value)} /></Field>
            <Field label="طريقة قبض العربون" className="sm:col-span-2">
              <select className={inputCls} value={repDepMethod} onChange={(e) => setRepDepMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
                {cur === "YER" && <option value="cash">نقدي (الصندوق)</option>}
                <option value="bank">بنكي / تحويل</option>
              </select>
            </Field>
          </div>
          <Btn variant="primary" size="sm" className="w-full justify-center" onClick={handleCreateRepair}>
            <Plus className="h-4 w-4" /> فتح تذكرة الصيانة
          </Btn>
        </section>
      </div>

      {/* Technician Commission Settlement (2102) */}
      {unsettledWages.length > 0 && (
        <section className="surface-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
              <Wallet className="h-4 w-4 text-emerald-600" /> تسوية مستحقات فنيي الصيانة (إقفال حساب 2102)
            </h3>
            <select className={`${inputCls} h-9 w-40 text-xs`} value={wageMethod} onChange={(e) => setWageMethod(e.target.value as Exclude<TechPaymentMethod, "credit">)}>
              {cur === "YER" && <option value="cash">صرف نقدي</option>}
              <option value="bank">صرف بنكي</option>
            </select>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {unsettledWages.map((w) => (
              <div key={w.techName} className="flex items-center justify-between rounded-xl border border-line bg-slate-50 px-3 py-2 text-xs">
                <span><strong>{w.techName}</strong> ({w.count} تذاكر) — <span className="font-bold text-emerald-700 num">{money(w.amount)}</span></span>
                <Btn size="sm" variant="success" onClick={() => handleSettleTechWages(w.techName, w.amount)}>صرف</Btn>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Devices Inventory & Repair Tickets */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
              <Smartphone className="h-4 w-4 text-blue-600" /> سجل الأجهزة والإكسسوارات ({filteredDevices.length})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
                <input className="h-8 rounded-lg border border-line bg-surface pr-8 pl-2 text-xs" placeholder="بحث بـ IMEI أو الاسم" value={devQuery} onChange={(e) => setDevQuery(e.target.value)} />
              </div>
              <select className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-bold" value={devFilter} onChange={(e) => setDevFilter(e.target.value as typeof devFilter)}>
                <option value="all">الكل</option>
                <option value="stock">أجهزة متاحة</option>
                <option value="sold">أجهزة مباعة (ضمان)</option>
                <option value="accessory">إكسسوارات</option>
              </select>
            </div>
          </div>
          {filteredDevices.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted">لا توجد أجهزة مطابقة — أضف أول جهاز أو إكسسوار بالأعلى.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 font-bold text-muted">
                  <tr>
                    <th className="px-4 py-2.5">الصنف</th>
                    <th className="px-4 py-2.5">IMEI / باركود</th>
                    <th className="px-4 py-2.5">الحالة / الضمان</th>
                    <th className="px-4 py-2.5">السعر</th>
                    <th className="px-4 py-2.5">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredDevices.map((d) => {
                    const isSold = d.recordKind === "sold" || d.inStock === false;
                    return (
                      <tr key={d.id}>
                        <td className="px-4 py-2.5 font-bold text-ink">
                          {d.model}
                          <div className="text-[11px] font-normal text-muted">
                            {isSold
                              ? `مباع إلى: ${d.buyerName ?? "عميل نقدي"}${d.soldDate ? ` · ${d.soldDate}` : ""}`
                              : d.condition === "used"
                                ? `مستعمل — البائع: ${d.sellerName ?? "—"}`
                                : d.kind === "accessory"
                                  ? `إكسسوار · متاح: ${d.qty}`
                                  : "جديد بالمخزون"}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono">{d.imeiOrBarcode}</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={isSold ? "gray" : d.condition === "used" ? "amber" : "green"}>
                            {isSold ? "مباع" : d.warrantyLabel}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 font-bold text-blue-700 num">{money(d.price)}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1.5">
                            {!isSold && (
                              <button type="button" onClick={() => setSellingDev(d)} className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-50" aria-label={`بيع ${d.model}`}>
                                <ShoppingBag className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button type="button" onClick={() => setPrintWarrantyDev(d)} className="rounded-lg p-1 text-blue-600 hover:bg-blue-50" aria-label={`طباعة ضمان ${d.model}`}>
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => persist({ ...state, devices: state.devices.filter((x) => x.id !== d.id) })} className="rounded-lg p-1 text-rose-500 hover:bg-rose-50" aria-label={`حذف ${d.model}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4 text-sm font-extrabold text-ink">
            <span className="flex items-center gap-2"><Wrench className="h-4 w-4 text-emerald-600" /> تذاكر الصيانة ({state.repairs.length})</span>
          </div>
          {state.repairs.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted">لا توجد تذاكر صيانة مفتوحة حالياً.</div>
          ) : (
            <div className="divide-y divide-line">
              {state.repairs.map((r) => {
                const bill = computeRepairBilling({ partsCost: r.partsCost, laborFee: r.laborFee, techCommissionPct: r.techCommissionPct });
                const waUrl = r.customerPhone
                  ? buildTechWhatsAppUrl(
                      r.customerPhone,
                      `مرحباً ${r.customerName}، حالة تذكرة الصيانة ${r.ticketNo} (${r.deviceModel}): ${REPAIR_STAGE_LABELS[r.stage]}. الإجمالي: ${money(bill.total)} — المتبقي: ${money(Math.max(0, bill.total - (r.depositPaid ?? 0)))}.`,
                      whatsappCountryCode,
                    )
                  : null;
                return (
                  <div key={r.id} className="space-y-2 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-extrabold text-ink">{r.ticketNo} — {r.deviceModel} ({r.customerName})</div>
                      <Badge tone={r.stage === "delivered" ? "green" : r.stage === "cancelled" ? "red" : "blue"}>{REPAIR_STAGE_LABELS[r.stage]}</Badge>
                    </div>
                    <div className="text-muted">
                      العطل: {r.faultDesc} · قفل: {r.lockCode} · الفني: {r.techName} (نسبته {money(bill.techShare)})
                      {r.wageSettled && <span className="mr-1 font-bold text-emerald-700">· تم صرف النسبة</span>}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-ink num">
                        الإجمالي: {money(bill.total)} {r.depositPaid ? `· عربون: ${money(r.depositPaid)}` : ""}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {r.stage !== "delivered" && r.stage !== "cancelled" && (
                          <select
                            className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-bold"
                            value={r.stage}
                            onChange={(e) => persist({ ...state, repairs: state.repairs.map((x) => (x.id === r.id ? { ...x, stage: e.target.value as RepairStage } : x)) })}
                          >
                            {Object.entries(REPAIR_STAGE_LABELS)
                              .filter(([k]) => k !== "delivered" && k !== "cancelled")
                              .map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                        )}
                        {r.stage !== "delivered" && r.stage !== "cancelled" && (
                          <>
                            <Btn variant="success" size="sm" onClick={() => setDeliverTicket(r)}>تسليم</Btn>
                            <Btn variant="danger" size="sm" onClick={() => handleCancelRepair(r)}>إلغاء</Btn>
                          </>
                        )}
                        {waUrl && (
                          <a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 font-bold text-emerald-700">
                            <MessageCircle className="h-3.5 w-3.5" /> واتساب
                          </a>
                        )}
                        <button type="button" onClick={() => setPrintTicket(r)} className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50" aria-label={`طباعة ${r.ticketNo}`}>
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Airtime log */}
      {state.airtimeLogs.length > 0 && (
        <section className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-extrabold text-ink">سجل عمليات الشحن الفوري ({state.airtimeLogs.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 font-bold text-muted">
                <tr>
                  <th className="px-4 py-2">التاريخ</th>
                  <th className="px-4 py-2">الشبكة</th>
                  <th className="px-4 py-2">المبلغ</th>
                  <th className="px-4 py-2">العمولة</th>
                  <th className="px-4 py-2">رقم القيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.airtimeLogs.slice(0, 15).map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2 num">{l.date}</td>
                    <td className="px-4 py-2 font-bold">{l.carrier}</td>
                    <td className="px-4 py-2 num">{money(l.amount)}</td>
                    <td className="px-4 py-2 font-bold text-emerald-700 num">{money(l.commissionEarned)}</td>
                    <td className="px-4 py-2 font-mono">{l.entryNo || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sell device modal */}
      {sellingDev && (
        <Modal onClose={() => setSellingDev(null)} title={`بيع ${sellingDev.model}`}>
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 p-3 text-xs num">
              IMEI: <span className="font-mono font-bold">{sellingDev.imeiOrBarcode}</span> · السعر: <strong>{money(sellingDev.price)}</strong>
            </div>
            <Field label="اسم المشتري"><input className={inputCls} value={sellBuyer} onChange={(e) => setSellBuyer(e.target.value)} placeholder="عميل نقدي" /></Field>
            <Field label="جوال المشتري"><input className={inputCls} value={sellPhone} onChange={(e) => setSellPhone(e.target.value)} /></Field>
            <PaymentControls method={sellMethod} setMethod={setSellMethod} partyId={sellPartyId} setPartyId={setSellPartyId} customers={customers} cur={cur} />
            <Btn variant="success" className="w-full justify-center" onClick={handleConfirmSellDevice}>تأكيد البيع وترحيل القيد</Btn>
          </div>
        </Modal>
      )}

      {/* Deliver repair modal */}
      {deliverTicket && (() => {
        const bill = computeRepairBilling({ partsCost: deliverTicket.partsCost, laborFee: deliverTicket.laborFee, techCommissionPct: deliverTicket.techCommissionPct });
        const remaining = round2(Math.max(0, bill.total - (deliverTicket.depositPaid ?? 0)));
        return (
          <Modal onClose={() => setDeliverTicket(null)} title={`تسليم تذكرة ${deliverTicket.ticketNo}`}>
            <div className="space-y-3">
              <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs num">
                <div>الإجمالي: <strong>{money(bill.total)}</strong></div>
                <div>العربون المدفوع (2102): <strong>{money(deliverTicket.depositPaid ?? 0)}</strong></div>
                <div>المتبقي للتحصيل: <strong className="text-emerald-700">{money(remaining)}</strong></div>
                <div>عمولة الفني ({deliverTicket.techName}): <strong>{money(bill.techShare)}</strong></div>
              </div>
              <PaymentControls method={delivMethod} setMethod={setDelivMethod} partyId={delivPartyId} setPartyId={setDelivPartyId} customers={customers} cur={cur} />
              <Btn variant="success" className="w-full justify-center" onClick={handleConfirmDeliverRepair}>تأكيد التسليم والترحيل</Btn>
            </div>
          </Modal>
        );
      })()}

      {/* Print Repair Job Card Modal */}
      {printTicket && (() => {
        const bill = computeRepairBilling({ partsCost: printTicket.partsCost, laborFee: printTicket.laborFee, techCommissionPct: printTicket.techCommissionPct });
        return (
          <Modal onClose={() => setPrintTicket(null)} title={`كرت صيانة ${printTicket.ticketNo}`}>
            <div className="space-y-4">
              <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-sm">
                <div className="text-center font-extrabold text-lg">{companyName || "مركز الصيانة"}</div>
                <div className="text-center text-xs text-muted">كرت استلام وصيانة جهاز — {printTicket.ticketNo}</div>
                <hr className="border-line" />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div><strong>العميل:</strong> {printTicket.customerName}</div>
                  <div><strong>الجوال:</strong> {printTicket.customerPhone || "—"}</div>
                  <div><strong>الجهاز:</strong> {printTicket.deviceModel}</div>
                  <div><strong>IMEI:</strong> <span className="font-mono">{printTicket.imei || "—"}</span></div>
                  <div className="col-span-2"><strong>العطل:</strong> {printTicket.faultDesc}</div>
                  <div><strong>الإجمالي:</strong> <span className="num">{money(bill.total)}</span></div>
                  <div><strong>العربون:</strong> <span className="num">{money(printTicket.depositPaid ?? 0)}</span></div>
                  <div><strong>موعد التسليم:</strong> {printTicket.dueDate || "—"}</div>
                  <div><strong>الحالة:</strong> {REPAIR_STAGE_LABELS[printTicket.stage]}</div>
                </div>
                <div className="pt-4 text-[11px] text-muted">توقيع العميل عند الاستلام: ______________</div>
              </div>
              <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}>
                <Printer className="h-4 w-4" /> طباعة كرت الصيانة
              </Btn>
            </div>
          </Modal>
        );
      })()}

      {/* Print Device Warranty Modal */}
      {printWarrantyDev && (
        <Modal onClose={() => setPrintWarrantyDev(null)} title="شهادة ضمان جهاز">
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-line bg-white p-5 text-sm">
              <div className="text-center font-extrabold text-lg">{companyName || "متجر الجوالات والإلكترونيات"}</div>
              <div className="text-center text-xs text-muted">شهادة ضمان رسمية بالسيريال / IMEI</div>
              <hr className="border-line" />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div><strong>الموديل:</strong> {printWarrantyDev.model}</div>
                <div><strong>IMEI / SN:</strong> <span className="font-mono">{printWarrantyDev.imeiOrBarcode}</span></div>
                <div><strong>المشتري:</strong> {printWarrantyDev.buyerName || "—"}</div>
                <div><strong>تاريخ البيع:</strong> {printWarrantyDev.soldDate || today}</div>
                <div><strong>الضمان:</strong> {printWarrantyDev.warrantyLabel}</div>
                <div><strong>انتهاء الضمان:</strong> {printWarrantyDev.warrantyExpiry || "—"}</div>
                <div className="col-span-2"><strong>السعر:</strong> <span className="num">{money(printWarrantyDev.price)}</span></div>
              </div>
              <div className="pt-4 text-[11px] text-muted">يشمل الضمان العيوب المصنعية فقط ولا يشمل الكسر أو السوائل.</div>
            </div>
            <Btn variant="primary" className="w-full justify-center" onClick={() => printModal(true)}>
              <Printer className="h-4 w-4" /> طباعة شهادة الضمان
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
