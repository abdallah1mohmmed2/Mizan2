"use client";

import { useMemo, useState } from "react";
import {
  Car,
  CheckCircle2,
  Edit3,
  FileText,
  KeyRound,
  MessageCircle,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { buildWhatsAppUrl, loadPrintSettings } from "@/lib/app-prefs";
import { round2 } from "@/lib/format";
import {
  addDaysISO,
  buildConsignmentSaleEntryInput,
  buildInstallmentPaymentEntryInput,
  buildInstallmentSchedule,
  buildRentalDepositEntryInput,
  buildRentalSettlementEntryInput,
  buildStarterVehicles,
  buildVehiclePurchaseEntryInput,
  buildVehicleSaleEntryInput,
  computeConsignmentSale,
  computeInstallmentPlan,
  computeRentalSettlement,
  computeVehicleLandedCost,
  hasRentalConflict,
  type RentalContractRecord,
  type SettlementMethod,
  type VehicleAssetRecord,
  type VehicleSaleContractRecord,
} from "@/lib/auto-ops";
import { PAYMENT_METHOD_LABELS, SummaryTile, makeId, type AutoTabCommonProps } from "./shared";

type SubView = "sales" | "rentals";

type VehicleFormState = {
  id?: string;
  vin: string;
  engineNo: string;
  plateNo: string;
  makeModel: string;
  year: string;
  color: string;
  mileageKm: string;
  customsStatus: "cleared" | "pending" | "local";
  customsDocNo: string;
  registrationExpiry: string;
  insuranceExpiry: string;
  inspectionExpiry: string;
  ownership: "owned" | "consignment";
  ownerName: string;
  commissionPct: string;
  purchaseCost: string;
  shippingCost: string;
  customsCost: string;
  detailingCost: string;
  askingPrice: string;
  dailyRentRate: string;
  postPurchaseEntry: boolean;
  purchasePayMode: SettlementMethod;
};

const EMPTY_VEH: VehicleFormState = {
  vin: "",
  engineNo: "",
  plateNo: "",
  makeModel: "",
  year: String(new Date().getFullYear()),
  color: "",
  mileageKm: "0",
  customsStatus: "local",
  customsDocNo: "",
  registrationExpiry: "",
  insuranceExpiry: "",
  inspectionExpiry: "",
  ownership: "owned",
  ownerName: "",
  commissionPct: "3",
  purchaseCost: "",
  shippingCost: "0",
  customsCost: "0",
  detailingCost: "0",
  askingPrice: "",
  dailyRentRate: "",
  postPurchaseEntry: false,
  purchasePayMode: "cash",
};

export function CarShowroomTab({
  today,
  baseCurrency,
  companyName,
  state,
  persist,
  submitEntry,
  money,
  toast,
}: AutoTabCommonProps) {
  const printSettings = useMemo(() => loadPrintSettings(), []);
  const [subView, setSubView] = useState<SubView>("sales");
  const [vehSearch, setVehSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "available" | "rented" | "sold">("all");

  // Vehicle modal
  const [showVehModal, setShowVehModal] = useState(false);
  const [vehForm, setVehForm] = useState<VehicleFormState>(EMPTY_VEH);

  // Sale / Installment / Consignment modal
  const [saleVeh, setSaleVeh] = useState<VehicleAssetRecord | null>(null);
  const [saleType, setSaleType] = useState<"cash" | "installment" | "consignment">("cash");
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [guarantorName, setGuarantorName] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [downPayment, setDownPayment] = useState("");
  const [instMonths, setInstMonths] = useState("12");
  const [tradeInVeh, setTradeInVeh] = useState("");
  const [tradeInAmt, setTradeInAmt] = useState("0");
  const [commPct, setCommPct] = useState("3");
  const [salePayMode, setSalePayMode] = useState<"cash" | "bank">("cash");

  // Installment ledger modal
  const [activeContractId, setActiveContractId] = useState<string | null>(null);
  const [printSale, setPrintSale] = useState<VehicleSaleContractRecord | null>(null);

  // Rental open form
  const [rcVehicleId, setRcVehicleId] = useState("");
  const [rcRenter, setRcRenter] = useState("");
  const [rcPhone, setRcPhone] = useState("");
  const [rcIdNo, setRcIdNo] = useState("");
  const [rcDateOut, setRcDateOut] = useState(today);
  const [rcDays, setRcDays] = useState("3");
  const [rcRate, setRcRate] = useState("");
  const [rcOdoOut, setRcOdoOut] = useState("");
  const [rcAllowedKm, setRcAllowedKm] = useState("600");
  const [rcExcessRate, setRcExcessRate] = useState("0");
  const [rcFuel, setRcFuel] = useState("3/4");
  const [rcDeposit, setRcDeposit] = useState("0");
  const [rcPayMode, setRcPayMode] = useState<"cash" | "bank">("cash");

  // Rental return/check-in modal
  const [returnRental, setReturnRental] = useState<RentalContractRecord | null>(null);
  const [retOdoIn, setRetOdoIn] = useState("");
  const [retFuelIn, setRetFuelIn] = useState("3/4");
  const [retDamage, setRetDamage] = useState("0");
  const [retFine, setRetFine] = useState("0");
  const [retLate, setRetLate] = useState("0");
  const [retPayMode, setRetPayMode] = useState<SettlementMethod>("cash");

  const [printRental, setPrintRental] = useState<RentalContractRecord | null>(null);

  const filteredVehicles = useMemo(() => {
    const q = vehSearch.trim().toLowerCase();
    return state.vehicles.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (!q) return true;
      return `${v.makeModel} ${v.vin} ${v.plateNo} ${v.color} ${v.ownerName ?? ""}`.toLowerCase().includes(q);
    });
  }, [state.vehicles, vehSearch, statusFilter]);

  const activeContract = activeContractId
    ? state.saleContracts.find((c) => c.id === activeContractId) ?? null
    : null;

  const availableCount = state.vehicles.filter((v) => v.status === "available").length;
  const rentedCount = state.vehicles.filter((v) => v.status === "rented").length;
  const inventoryVal = round2(
    state.vehicles
      .filter((v) => v.status !== "sold" && v.ownership === "owned")
      .reduce((s, v) => s + computeVehicleLandedCost(v), 0),
  );
  const remainingInstallments = round2(
    state.saleContracts.reduce(
      (sum, c) =>
        sum +
        c.schedule.reduce((ss, it) => ss + Math.max(0, round2(it.amount - it.paidAmount)), 0),
      0,
    ),
  );

  const openNewVehicle = () => {
    setVehForm(EMPTY_VEH);
    setShowVehModal(true);
  };

  const openEditVehicle = (v: VehicleAssetRecord) => {
    setVehForm({
      id: v.id,
      vin: v.vin,
      engineNo: v.engineNo,
      plateNo: v.plateNo,
      makeModel: v.makeModel,
      year: String(v.year),
      color: v.color,
      mileageKm: String(v.mileageKm ?? 0),
      customsStatus: v.customsStatus,
      customsDocNo: v.customsDocNo ?? "",
      registrationExpiry: v.registrationExpiry ?? "",
      insuranceExpiry: v.insuranceExpiry ?? "",
      inspectionExpiry: v.inspectionExpiry ?? "",
      ownership: v.ownership,
      ownerName: v.ownerName ?? "",
      commissionPct: String(v.commissionPct ?? 3),
      purchaseCost: String(v.purchaseCost),
      shippingCost: String(v.shippingCost),
      customsCost: String(v.customsCost),
      detailingCost: String(v.detailingCost),
      askingPrice: String(v.askingPrice),
      dailyRentRate: String(v.dailyRentRate ?? ""),
      postPurchaseEntry: false,
      purchasePayMode: "cash",
    });
    setShowVehModal(true);
  };

  const saveVehicle = () => {
    if (!vehForm.makeModel.trim() || !vehForm.vin.trim()) {
      toast("warn", "أدخل موديل السيارة ورقم الشاصي (VIN).");
      return;
    }
    const existing = vehForm.id ? state.vehicles.find((x) => x.id === vehForm.id) : undefined;
    const rec: VehicleAssetRecord = {
      id: vehForm.id ?? makeId("VA"),
      vin: vehForm.vin.trim(),
      engineNo: vehForm.engineNo.trim() || "—",
      plateNo: vehForm.plateNo.trim() || "مؤقت",
      makeModel: vehForm.makeModel.trim(),
      year: Number(vehForm.year) || new Date().getFullYear(),
      color: vehForm.color.trim() || "—",
      mileageKm: Math.max(0, Number(vehForm.mileageKm) || 0),
      customsStatus: vehForm.customsStatus,
      customsDocNo: vehForm.customsDocNo.trim() || undefined,
      registrationExpiry: vehForm.registrationExpiry || undefined,
      insuranceExpiry: vehForm.insuranceExpiry || undefined,
      inspectionExpiry: vehForm.inspectionExpiry || undefined,
      ownership: vehForm.ownership,
      ownerName: vehForm.ownership === "consignment" ? vehForm.ownerName.trim() : undefined,
      commissionPct: vehForm.ownership === "consignment" ? Number(vehForm.commissionPct) || 0 : undefined,
      purchaseCost: vehForm.ownership === "owned" ? Math.max(0, Number(vehForm.purchaseCost) || 0) : 0,
      shippingCost: vehForm.ownership === "owned" ? Math.max(0, Number(vehForm.shippingCost) || 0) : 0,
      customsCost: vehForm.ownership === "owned" ? Math.max(0, Number(vehForm.customsCost) || 0) : 0,
      detailingCost: vehForm.ownership === "owned" ? Math.max(0, Number(vehForm.detailingCost) || 0) : 0,
      askingPrice: Math.max(0, Number(vehForm.askingPrice) || 0),
      dailyRentRate: vehForm.dailyRentRate ? Math.max(0, Number(vehForm.dailyRentRate) || 0) : undefined,
      status: existing?.status ?? "available",
      purchaseEntryNo: existing?.purchaseEntryNo,
    };

    if (!vehForm.id && vehForm.ownership === "owned" && vehForm.postPurchaseEntry) {
      const landed = computeVehicleLandedCost(rec);
      if (landed > 0) {
        const entry = buildVehiclePurchaseEntryInput({
          date: today,
          desc: `شراء وتكاليف وصول مركبة: ${rec.makeModel} (${rec.vin})`,
          landedCost: landed,
          paymentMode: vehForm.purchasePayMode,
          cur: baseCurrency,
        });
        const res = submitEntry(entry, "post");
        if (!res.ok) {
          toast("error", "تعذر ترحيل قيد شراء المركبة", res.errors.join(" — "));
          return;
        }
        rec.purchaseEntryNo = res.entry?.no;
      }
    }

    const nextVehicles = vehForm.id
      ? state.vehicles.map((x) => (x.id === vehForm.id ? rec : x))
      : [rec, ...state.vehicles];
    persist({ ...state, vehicles: nextVehicles });
    setShowVehModal(false);
    toast("success", vehForm.id ? "تم تحديث بيانات المركبة." : rec.purchaseEntryNo ? `تمت إضافة المركبة وترحيل قيد الشراء (#${rec.purchaseEntryNo}).` : "تمت إضافة المركبة للمعرض.");
  };

  const openSaleModal = (v: VehicleAssetRecord) => {
    setSaleVeh(v);
    setSaleType(v.ownership === "consignment" ? "consignment" : "cash");
    setBuyerName("");
    setBuyerPhone("");
    setGuarantorName("");
    setSalePrice(String(v.askingPrice || ""));
    setDownPayment(v.ownership === "consignment" ? "0" : String(v.askingPrice || ""));
    setInstMonths("12");
    setTradeInVeh("");
    setTradeInAmt("0");
    setCommPct(String(v.commissionPct ?? 3));
    setSalePayMode("cash");
  };

  const handleConfirmSale = () => {
    if (!saleVeh) return;
    const price = round2(Number(salePrice) || 0);
    if (!buyerName.trim() || price <= 0) {
      toast("warn", "أدخل اسم المشتري وسعر البيع.");
      return;
    }
    const tradeIn = saleType === "consignment" ? 0 : round2(Math.max(0, Number(tradeInAmt) || 0));
    const down =
      saleType === "cash"
        ? round2(Math.max(0, price - tradeIn))
        : round2(Math.max(0, Number(downPayment) || 0));
    const contractNo = `SC-${String(state.saleContracts.length + 1).padStart(4, "0")}`;

    let entryNo: string | undefined;
    let schedule: VehicleSaleContractRecord["schedule"] = [];
    let brokerageFee: number | undefined;
    let ownerPayout: number | undefined;

    if (saleType === "consignment") {
      const pct = Math.min(100, Math.max(0, Number(commPct) || 0));
      const c = computeConsignmentSale(price, pct);
      brokerageFee = c.brokerageFee;
      ownerPayout = c.ownerPayout;
      const entry = buildConsignmentSaleEntryInput({
        date: today,
        desc: `بيع بالعمولة ${contractNo}: ${saleVeh.makeModel} (${saleVeh.vin})`,
        salePrice: price,
        commissionPct: pct,
        paymentMode: salePayMode,
        cur: baseCurrency,
      });
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل قيد الوساطة", res.errors.join(" — "));
        return;
      }
      entryNo = res.entry?.no;
    } else {
      const costBasis = computeVehicleLandedCost(saleVeh);
      const entry = buildVehicleSaleEntryInput({
        date: today,
        desc: `بيع مركبة ${contractNo}: ${saleVeh.makeModel} (${saleVeh.vin})`,
        salePrice: price,
        downPayment: down,
        tradeInAmount: tradeIn,
        costBasis,
        paymentMode: salePayMode,
        cur: baseCurrency,
      });
      const res = submitEntry(entry, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل قيد البيع", res.errors.join(" — "));
        return;
      }
      entryNo = res.entry?.no;
      if (saleType === "installment") {
        const financed = round2(Math.max(0, price - tradeIn - down));
        schedule = buildInstallmentSchedule({
          startDate: today,
          financedAmount: financed,
          months: Number(instMonths) || 1,
        });
      }
    }

    const contract: VehicleSaleContractRecord = {
      id: makeId("SC"),
      contractNo,
      date: today,
      vehicleId: saleVeh.id,
      vehicleLabel: saleVeh.makeModel,
      vin: saleVeh.vin,
      buyerName: buyerName.trim(),
      buyerPhone: buyerPhone.trim() || undefined,
      guarantorName: guarantorName.trim() || undefined,
      saleType,
      salePrice: price,
      tradeInVehicle: tradeInVeh.trim() || undefined,
      tradeInAmount: tradeIn,
      downPayment: down,
      brokeragePct: saleType === "consignment" ? Number(commPct) || 0 : undefined,
      brokerageFee,
      ownerPayout,
      paymentMode: salePayMode,
      schedule,
      entryNo,
    };

    persist({
      ...state,
      vehicles: state.vehicles.map((v) => (v.id === saleVeh.id ? { ...v, status: "sold" } : v)),
      saleContracts: [contract, ...state.saleContracts],
    });
    setSaleVeh(null);
    toast("success", `تم إبرام العقد ${contractNo} وترحيل القيد (#${entryNo ?? ""}).`);
  };

  const handlePayInstallment = (contract: VehicleSaleContractRecord, no: number) => {
    const item = contract.schedule.find((x) => x.no === no);
    if (!item) return;
    const due = round2(item.amount - item.paidAmount);
    if (due <= 0) return;
    const entry = buildInstallmentPaymentEntryInput({
      date: today,
      desc: `سداد قسط #${no} عقد ${contract.contractNo} — ${contract.buyerName}`,
      amount: due,
      paymentMode: "cash",
      cur: baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل سداد القسط", res.errors.join(" — "));
      return;
    }
    persist({
      ...state,
      saleContracts: state.saleContracts.map((c) =>
        c.id === contract.id
          ? {
              ...c,
              schedule: c.schedule.map((it) =>
                it.no === no ? { ...it, paidAmount: it.amount, paidDate: today, entryNo: res.entry?.no } : it,
              ),
            }
          : c,
      ),
    });
    toast("success", `تم قبض القسط #${no} وترحيل القيد (#${res.entry?.no ?? ""}).`);
  };

  const handleOpenRental = () => {
    const veh = state.vehicles.find((v) => v.id === rcVehicleId);
    if (!veh) {
      toast("warn", "اختر مركبة متاحة من الأسطول.");
      return;
    }
    if (!rcRenter.trim()) {
      toast("warn", "أدخل اسم المستأجر.");
      return;
    }
    const days = Math.max(1, Math.floor(Number(rcDays) || 1));
    const dueDate = addDaysISO(rcDateOut, days);
    if (hasRentalConflict(state.rentals, veh.id, rcDateOut, dueDate)) {
      toast("warn", "المركبة محجوزة أو مؤجرة بالفعل في هذه الفترة.");
      return;
    }
    const rate = Math.max(0, Number(rcRate) || veh.dailyRentRate || 0);
    if (rate <= 0) {
      toast("warn", "أدخل قيمة الإيجار اليومي.");
      return;
    }
    const dep = Math.max(0, Number(rcDeposit) || 0);
    let depositEntryNo: string | undefined;
    if (dep > 0) {
      const depEntry = buildRentalDepositEntryInput({
        date: rcDateOut,
        desc: `تأمين مسترد عقد إيجار: ${veh.makeModel} (${rcRenter.trim()})`,
        depositAmount: dep,
        paymentMode: rcPayMode,
        cur: baseCurrency,
      });
      const res = submitEntry(depEntry, "post");
      if (!res.ok) {
        toast("error", "تعذر ترحيل قيد التأمين", res.errors.join(" — "));
        return;
      }
      depositEntryNo = res.entry?.no;
    }

    const contractNo = `RC-${String(state.rentals.length + 1).padStart(4, "0")}`;
    const odoOut = Math.max(0, Number(rcOdoOut) || veh.mileageKm || 0);
    const rec: RentalContractRecord = {
      id: makeId("RC"),
      contractNo,
      vehicleId: veh.id,
      dateOut: rcDateOut,
      dueDate,
      vehicleLabel: veh.makeModel,
      plateNo: veh.plateNo,
      renterName: rcRenter.trim(),
      renterPhone: rcPhone.trim() || undefined,
      renterIdNo: rcIdNo.trim() || undefined,
      period: "daily",
      ratePerPeriod: rate,
      periodsCount: days,
      odometerOut: odoOut,
      odometerIn: odoOut,
      allowedKm: Math.max(0, Number(rcAllowedKm) || days * 200),
      excessKmRate: Math.max(0, Number(rcExcessRate) || 0),
      fuelLevel: rcFuel,
      depositAmount: dep,
      returned: false,
      paymentMode: rcPayMode,
      depositEntryNo,
    };

    persist({
      ...state,
      vehicles: state.vehicles.map((v) => (v.id === veh.id ? { ...v, status: "rented" } : v)),
      rentals: [rec, ...state.rentals],
    });
    setRcRenter(""); setRcPhone(""); setRcIdNo(""); setRcVehicleId("");
    toast("success", depositEntryNo ? `تم فتح العقد ${contractNo} وترحيل التأمين (#${depositEntryNo}).` : `تم فتح عقد الإيجار ${contractNo}.`);
  };

  const handleCompleteReturn = () => {
    if (!returnRental) return;
    const odoIn = Math.max(returnRental.odometerOut, Number(retOdoIn) || returnRental.odometerOut);
    const damageCharge = Math.max(0, Number(retDamage) || 0);
    const trafficFine = Math.max(0, Number(retFine) || 0);
    const lateFee = Math.max(0, Number(retLate) || 0);
    const summary = computeRentalSettlement({
      ...returnRental,
      odometerIn: odoIn,
      damageCharge,
      trafficFine,
      lateFee,
    });

    const entry = buildRentalSettlementEntryInput({
      date: today,
      desc: `تصفية عقد تأجير ${returnRental.contractNo ?? ""} — ${returnRental.vehicleLabel} (${returnRental.renterName})`,
      baseRental: summary.baseRental,
      excessAndExtras: round2(summary.excessCharge + summary.extraCharges),
      depositHeld: returnRental.depositAmount,
      paymentMode: retPayMode,
      cur: baseCurrency,
    });
    const res = submitEntry(entry, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل تصفية الإيجار", res.errors.join(" — "));
      return;
    }

    persist({
      ...state,
      vehicles: state.vehicles.map((v) =>
        v.id === returnRental.vehicleId ? { ...v, status: "available", mileageKm: odoIn } : v,
      ),
      rentals: state.rentals.map((r) =>
        r.id === returnRental.id
          ? {
              ...r,
              odometerIn: odoIn,
              fuelLevelIn: retFuelIn,
              damageCharge,
              trafficFine,
              lateFee,
              returned: true,
              returnedDate: today,
              settlementEntryNo: res.entry?.no,
            }
          : r,
      ),
    });
    setReturnRental(null);
    toast("success", `تم استلام المركبة وترحيل التصفية (#${res.entry?.no ?? ""}).`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryTile label="مركبات متاحة بالمعرض" value={String(availableCount)} tone="blue" />
        <SummaryTile label="قيمة مخزون المعرض" value={money(inventoryVal)} tone="ok" />
        <SummaryTile label="سيارات مؤجرة حالياً" value={String(rentedCount)} tone={rentedCount > 0 ? "amber" : "neutral"} />
        <SummaryTile label="رصيد الأقساط المتبقي" value={money(remainingInstallments)} tone="indigo" />
      </div>

      {/* Sub-navigation separating Showroom Sales vs Rental */}
      <div className="pill-tabs flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubView("sales")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            subView === "sales" ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"
          }`}
        >
          <Car size={14} /> المعرض والوساطة والأقساط ({state.vehicles.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView("rentals")}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            subView === "rentals" ? "pill-tab-active" : "text-slate-600 hover:bg-white/70"
          }`}
        >
          <KeyRound size={14} /> عقود التأجير ({state.rentals.filter((r) => !r.returned).length} نشط)
        </button>
      </div>

      {subView === "sales" && (
        <div className="space-y-5">
          <div className="surface-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Car size={16} className="text-sky-600" /> سجل المركبات بالشاصي (VIN) وتكلفة الوصول
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {state.vehicles.length === 0 && (
                  <Btn
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      persist({ ...state, vehicles: buildStarterVehicles(baseCurrency) });
                      toast("success", "تم تحميل نموذج استرشادي للمركبات بعملة الشركة.");
                    }}
                  >
                    <Sparkles size={14} /> قالب استرشادي
                  </Btn>
                )}
                <Btn size="sm" variant="primary" onClick={openNewVehicle}>
                  <Plus size={14} /> إضافة مركبة
                </Btn>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  className={`${inputCls} h-9 pr-9 text-xs`}
                  value={vehSearch}
                  onChange={(e) => setVehSearch(e.target.value)}
                  placeholder="ابحث بالموديل، رقم الشاصي (VIN)، اللوحة، اللون أو المالك..."
                />
              </div>
              <div className="w-36 shrink-0">
                <select aria-label="تصفية حالة المركبة" className={`${inputCls} h-9 text-xs`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
                  <option value="all">كل الحالات</option>
                  <option value="available">متاحة</option>
                  <option value="rented">مؤجرة</option>
                  <option value="sold">مباعة</option>
                </select>
              </div>
            </div>

            {filteredVehicles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-surface-2/40 p-6 text-center text-xs text-muted">
                لا توجد مركبات مسجلة بعد. اضغط «إضافة مركبة» لإدخال بيانات الشاصي والتكلفة.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {filteredVehicles.map((v) => {
                  const landed = computeVehicleLandedCost(v);
                  const expectedProfit = v.ownership === "owned" ? round2(v.askingPrice - landed) : 0;
                  return (
                    <div key={v.id} className="surface-card space-y-3 p-4 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <strong className="text-sm text-navy-900">{v.makeModel}</strong>
                          <div className="font-mono text-[10px] text-muted" dir="ltr">VIN: {v.vin} · لوحة: {v.plateNo}</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={v.ownership === "consignment" ? "amber" : "navy"}>
                            {v.ownership === "consignment" ? `وساطة (${v.ownerName || "مالك"})` : "ملك المعرض"}
                          </Badge>
                          <Badge tone={v.status === "available" ? "green" : v.status === "rented" ? "amber" : "gray"}>
                            {v.status === "available" ? "متاحة" : v.status === "rented" ? "مؤجرة" : "مباعة"}
                          </Badge>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-2/60 p-2.5 text-center">
                        <div><span className="block text-[10px] text-muted">التكلفة الفعلية</span><strong className="num">{landed > 0 ? money(landed) : "—"}</strong></div>
                        <div><span className="block text-[10px] text-muted">سعر العرض</span><strong className="num text-sky-700">{money(v.askingPrice)}</strong></div>
                        <div>
                          <span className="block text-[10px] text-muted">{v.ownership === "owned" ? "الربح المتوقع" : "العمولة %"}</span>
                          <strong className="num text-emerald-700">
                            {v.ownership === "owned" ? money(expectedProfit) : `${v.commissionPct ?? 0}%`}
                          </strong>
                        </div>
                      </div>
                      {(v.registrationExpiry || v.insuranceExpiry || v.inspectionExpiry) && (
                        <div className="flex flex-wrap gap-3 text-[10px] text-muted">
                          {v.registrationExpiry && <span>استمارة: {v.registrationExpiry}</span>}
                          {v.insuranceExpiry && <span>تأمين: {v.insuranceExpiry}</span>}
                          {v.inspectionExpiry && <span>فحص: {v.inspectionExpiry}</span>}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                        <div className="flex items-center gap-1.5">
                          {v.status === "available" && (
                            <Btn size="sm" variant="primary" onClick={() => openSaleModal(v)}>
                              <ShieldCheck size={12} /> إبرام بيع / أقساط
                            </Btn>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button type="button" aria-label={`تعديل ${v.makeModel}`} onClick={() => openEditVehicle(v)} className="rounded-lg p-1.5 text-muted hover:bg-blue-50 hover:text-blue-700">
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`حذف ${v.makeModel}`}
                            onClick={() => {
                              persist({ ...state, vehicles: state.vehicles.filter((x) => x.id !== v.id) });
                              toast("info", "تم حذف المركبة.");
                            }}
                            className="rounded-lg p-1.5 text-muted hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sale Contracts & Installment Ledger */}
          {state.saleContracts.length > 0 && (
            <div className="surface-card space-y-3 p-5">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <FileText size={16} className="text-indigo-600" /> عقود البيع والوساطة وجداول الأقساط
              </h3>
              <div className="divide-y divide-line text-xs">
                {state.saleContracts.map((c) => {
                  const unpaid = round2(c.schedule.reduce((s, it) => s + Math.max(0, it.amount - it.paidAmount), 0));
                  return (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <strong>{c.contractNo}</strong> — {c.vehicleLabel} ({c.buyerName})
                        <div className="text-[10px] text-muted">
                          {c.date} · {c.saleType === "consignment" ? "وساطة/دلالة" : c.saleType === "installment" ? "تقسيط" : "نقدي"}
                          {c.entryNo ? ` · قيد #${c.entryNo}` : ""}
                          {c.brokerageFee !== undefined ? ` · عمولة ${money(c.brokerageFee)}` : ""}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="num text-sky-700">{money(c.salePrice)}</strong>
                        {c.schedule.length > 0 && (
                          <Btn size="sm" variant="secondary" onClick={() => setActiveContractId(c.id)}>
                            الأقساط ({unpaid > 0 ? `متبقي ${money(unpaid)}` : "مسدد بالكامل"})
                          </Btn>
                        )}
                        <button type="button" aria-label={`طباعة عقد ${c.contractNo}`} onClick={() => setPrintSale(c)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-navy-900">
                          <Printer size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {subView === "rentals" && (
        <div className="space-y-5">
          <div className="surface-card space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <KeyRound size={16} className="text-amber-600" /> فتح عقد تأجير مرتبط بمركبة (مع منع تضارب الحجوزات)
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <Field label="المركبة المتاحة *" className="col-span-2">
                <select
                  className={inputCls}
                  value={rcVehicleId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setRcVehicleId(id);
                    const v = state.vehicles.find((x) => x.id === id);
                    if (v) {
                      setRcRate(String(v.dailyRentRate ?? ""));
                      setRcOdoOut(String(v.mileageKm ?? 0));
                    }
                  }}
                >
                  <option value="">— اختر مركبة —</option>
                  {state.vehicles.filter((v) => v.status === "available").map((v) => (
                    <option key={v.id} value={v.id}>{v.makeModel} ({v.plateNo})</option>
                  ))}
                </select>
              </Field>
              <Field label="اسم المستأجر *"><input className={inputCls} value={rcRenter} onChange={(e) => setRcRenter(e.target.value)} /></Field>
              <Field label="هاتف المستأجر"><input className={inputCls} value={rcPhone} onChange={(e) => setRcPhone(e.target.value)} dir="ltr" /></Field>
              <Field label="رقم الهوية / الرخصة"><input className={inputCls} value={rcIdNo} onChange={(e) => setRcIdNo(e.target.value)} /></Field>
              <Field label="تاريخ الخروج"><input type="date" className={inputCls} value={rcDateOut} onChange={(e) => setRcDateOut(e.target.value)} /></Field>
              <Field label="عدد الأيام"><input type="number" min="1" className={`${inputCls} num`} value={rcDays} onChange={(e) => setRcDays(e.target.value)} /></Field>
              <Field label="الإيجار اليومي *"><input type="number" min="0" className={`${inputCls} num`} value={rcRate} onChange={(e) => setRcRate(e.target.value)} /></Field>
              <Field label="عداد الخروج (كم)"><input type="number" min="0" className={`${inputCls} num`} value={rcOdoOut} onChange={(e) => setRcOdoOut(e.target.value)} /></Field>
              <Field label="الكم المسموح"><input type="number" min="0" className={`${inputCls} num`} value={rcAllowedKm} onChange={(e) => setRcAllowedKm(e.target.value)} /></Field>
              <Field label="تعرفة الكم الزائد"><input type="number" min="0" className={`${inputCls} num`} value={rcExcessRate} onChange={(e) => setRcExcessRate(e.target.value)} /></Field>
              <Field label="مستوى الوقود">
                <select className={inputCls} value={rcFuel} onChange={(e) => setRcFuel(e.target.value)}>
                  <option value="ممتلئ">ممتلئ (F)</option>
                  <option value="3/4">3/4</option>
                  <option value="1/2">1/2</option>
                  <option value="1/4">1/4</option>
                </select>
              </Field>
              <Field label="التأمين المسترد"><input type="number" min="0" className={`${inputCls} num`} value={rcDeposit} onChange={(e) => setRcDeposit(e.target.value)} /></Field>
              <Field label="استلام التأمين">
                <select className={inputCls} value={rcPayMode} onChange={(e) => setRcPayMode(e.target.value as "cash" | "bank")}>
                  <option value="cash">نقدي</option>
                  <option value="bank">بنكي</option>
                </select>
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>تاريخ العودة المتوقع: <strong className="num text-navy-900">{addDaysISO(rcDateOut, Number(rcDays) || 1)}</strong></span>
              <Btn variant="primary" onClick={handleOpenRental}>فتح عقد التأجير</Btn>
            </div>
          </div>

          <div className="space-y-3">
            {state.rentals.length === 0 ? (
              <div className="surface-card p-6 text-center text-xs text-muted">لا توجد عقود تأجير بعد.</div>
            ) : (
              state.rentals.map((r) => {
                const s = computeRentalSettlement(r);
                return (
                  <div key={r.id} className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-navy-900">{r.vehicleLabel}</strong>
                        <Badge tone="navy">{r.plateNo}</Badge>
                        <Badge tone={r.returned ? "green" : "amber"}>{r.returned ? "تم التسليم والتصفية" : `موعد العودة: ${r.dueDate}`}</Badge>
                      </div>
                      <div className="mt-1 text-[11px] text-muted">
                        {r.contractNo ?? r.id} · المستأجر: {r.renterName} · من {r.dateOut} إلى {r.dueDate}
                        {r.depositEntryNo ? ` · قيد تأمين #${r.depositEntryNo}` : ""}
                        {r.settlementEntryNo ? ` · قيد تصفية #${r.settlementEntryNo}` : ""}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-700">
                        إيجار: {money(s.baseRental)} · زائد: {s.excessKm} كم ({money(s.excessCharge)}) · إضافات: {money(s.extraCharges)} · رد تأمين: <strong>{money(s.refundFromDeposit)}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!r.returned && (
                        <Btn
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setReturnRental(r);
                            setRetOdoIn(String(r.odometerOut));
                            setRetFuelIn(r.fuelLevel);
                            setRetDamage("0");
                            setRetFine("0");
                            setRetLate("0");
                            setRetPayMode("cash");
                          }}
                        >
                          <CheckCircle2 size={12} /> استلام وتصفية
                        </Btn>
                      )}
                      <button type="button" aria-label={`طباعة عقد إيجار ${r.contractNo ?? r.id}`} onClick={() => setPrintRental(r)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-navy-900">
                        <Printer size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Add/Edit Vehicle Modal */}
      {showVehModal && (
        <Modal
          size="lg"
          title={vehForm.id ? "تعديل بيانات المركبة" : "إضافة مركبة جديدة للمعرض"}
          onClose={() => setShowVehModal(false)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setShowVehModal(false)}>إلغاء</Btn>
              <Btn variant="primary" onClick={saveVehicle}>{vehForm.id ? "حفظ التعديل" : "إضافة المركبة"}</Btn>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="نوع السيارة والموديل *" className="col-span-2"><input className={inputCls} value={vehForm.makeModel} onChange={(e) => setVehForm({ ...vehForm, makeModel: e.target.value })} /></Field>
            <Field label="رقم الشاصي (VIN) *"><input className={inputCls} value={vehForm.vin} onChange={(e) => setVehForm({ ...vehForm, vin: e.target.value })} dir="ltr" /></Field>
            <Field label="رقم المحرك"><input className={inputCls} value={vehForm.engineNo} onChange={(e) => setVehForm({ ...vehForm, engineNo: e.target.value })} dir="ltr" /></Field>
            <Field label="رقم اللوحة"><input className={inputCls} value={vehForm.plateNo} onChange={(e) => setVehForm({ ...vehForm, plateNo: e.target.value })} /></Field>
            <Field label="السنة"><input type="number" className={`${inputCls} num`} value={vehForm.year} onChange={(e) => setVehForm({ ...vehForm, year: e.target.value })} /></Field>
            <Field label="اللون"><input className={inputCls} value={vehForm.color} onChange={(e) => setVehForm({ ...vehForm, color: e.target.value })} /></Field>
            <Field label="العداد (كم)"><input type="number" className={`${inputCls} num`} value={vehForm.mileageKm} onChange={(e) => setVehForm({ ...vehForm, mileageKm: e.target.value })} /></Field>
            <Field label="الملكية">
              <select className={inputCls} value={vehForm.ownership} onChange={(e) => setVehForm({ ...vehForm, ownership: e.target.value as "owned" | "consignment" })}>
                <option value="owned">ملك المعرض</option>
                <option value="consignment">وساطة / أمانة</option>
              </select>
            </Field>
            <Field label="حالة الجمارك">
              <select className={inputCls} value={vehForm.customsStatus} onChange={(e) => setVehForm({ ...vehForm, customsStatus: e.target.value as typeof vehForm.customsStatus })}>
                <option value="local">محلية</option>
                <option value="cleared">مجمّركة</option>
                <option value="pending">قيد التخليص</option>
              </select>
            </Field>
            {vehForm.ownership === "consignment" ? (
              <>
                <Field label="اسم المالك"><input className={inputCls} value={vehForm.ownerName} onChange={(e) => setVehForm({ ...vehForm, ownerName: e.target.value })} /></Field>
                <Field label="نسبة العمولة %"><input type="number" className={`${inputCls} num`} value={vehForm.commissionPct} onChange={(e) => setVehForm({ ...vehForm, commissionPct: e.target.value })} /></Field>
              </>
            ) : (
              <>
                <Field label="تكلفة الشراء"><input type="number" className={`${inputCls} num`} value={vehForm.purchaseCost} onChange={(e) => setVehForm({ ...vehForm, purchaseCost: e.target.value })} /></Field>
                <Field label="الشحن والترحيل"><input type="number" className={`${inputCls} num`} value={vehForm.shippingCost} onChange={(e) => setVehForm({ ...vehForm, shippingCost: e.target.value })} /></Field>
                <Field label="الجمارك والتخليص"><input type="number" className={`${inputCls} num`} value={vehForm.customsCost} onChange={(e) => setVehForm({ ...vehForm, customsCost: e.target.value })} /></Field>
                <Field label="التجهيز والتلميع"><input type="number" className={`${inputCls} num`} value={vehForm.detailingCost} onChange={(e) => setVehForm({ ...vehForm, detailingCost: e.target.value })} /></Field>
              </>
            )}
            <Field label="سعر العرض للبيع *"><input type="number" className={`${inputCls} num font-bold`} value={vehForm.askingPrice} onChange={(e) => setVehForm({ ...vehForm, askingPrice: e.target.value })} /></Field>
            <Field label="سعر الإيجار اليومي"><input type="number" className={`${inputCls} num`} value={vehForm.dailyRentRate} onChange={(e) => setVehForm({ ...vehForm, dailyRentRate: e.target.value })} /></Field>
            <Field label="انتهاء الاستمارة"><input type="date" className={inputCls} value={vehForm.registrationExpiry} onChange={(e) => setVehForm({ ...vehForm, registrationExpiry: e.target.value })} /></Field>
            <Field label="انتهاء التأمين"><input type="date" className={inputCls} value={vehForm.insuranceExpiry} onChange={(e) => setVehForm({ ...vehForm, insuranceExpiry: e.target.value })} /></Field>
            <Field label="انتهاء الفحص الدوري"><input type="date" className={inputCls} value={vehForm.inspectionExpiry} onChange={(e) => setVehForm({ ...vehForm, inspectionExpiry: e.target.value })} /></Field>
            {!vehForm.id && vehForm.ownership === "owned" && (
              <div className="col-span-2 flex flex-wrap items-center gap-3 self-end pb-1 text-xs sm:col-span-3">
                <label className="flex items-center gap-2 font-bold text-slate-700">
                  <input type="checkbox" checked={vehForm.postPurchaseEntry} onChange={(e) => setVehForm({ ...vehForm, postPurchaseEntry: e.target.checked })} />
                  ترحيل قيد شراء المركبة للمخزون
                </label>
                {vehForm.postPurchaseEntry && (
                  <div className="w-36 shrink-0">
                    <select className={`${inputCls} h-8 text-xs`} value={vehForm.purchasePayMode} onChange={(e) => setVehForm({ ...vehForm, purchasePayMode: e.target.value as SettlementMethod })}>
                      <option value="cash">نقدي</option>
                      <option value="bank">بنكي</option>
                      <option value="credit">آجل (مورد)</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Sale / Installment / Consignment Modal */}
      {saleVeh && (
        <Modal
          size="lg"
          title={`إبرام عقد بيع — ${saleVeh.makeModel}`}
          onClose={() => setSaleVeh(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setSaleVeh(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={handleConfirmSale}>اعتماد العقد وترحيل القيد</Btn>
            </div>
          }
        >
          {(() => {
            const p = Number(salePrice) || 0;
            const d = Number(downPayment) || 0;
            const t = Number(tradeInAmt) || 0;
            const inst = computeInstallmentPlan({ totalPrice: Math.max(0, p - t), downPayment: d, months: Number(instMonths) || 1 });
            const cons = computeConsignmentSale(p, Number(commPct) || 0);
            return (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Field label="نوع البيع">
                    <select className={inputCls} value={saleType} onChange={(e) => setSaleType(e.target.value as typeof saleType)}>
                      <option value="cash">بيع نقدي / بنكي</option>
                      <option value="installment">بيع بالأقساط</option>
                      <option value="consignment">وساطة / عمولة (دلالة)</option>
                    </select>
                  </Field>
                  <Field label="اسم المشتري *"><input className={inputCls} value={buyerName} onChange={(e) => setBuyerName(e.target.value)} /></Field>
                  <Field label="هاتف المشتري"><input className={inputCls} value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} dir="ltr" /></Field>
                  <Field label="سعر البيع المتفق *"><input type="number" className={`${inputCls} num font-bold`} value={salePrice} onChange={(e) => setSalePrice(e.target.value)} /></Field>
                  <Field label="طريقة القبض">
                    <select className={inputCls} value={salePayMode} onChange={(e) => setSalePayMode(e.target.value as "cash" | "bank")}>
                      <option value="cash">نقدي</option>
                      <option value="bank">تحويل بنكي</option>
                    </select>
                  </Field>
                  {saleType === "consignment" ? (
                    <Field label="نسبة عمولة المعرض %"><input type="number" className={`${inputCls} num`} value={commPct} onChange={(e) => setCommPct(e.target.value)} /></Field>
                  ) : (
                    <>
                      <Field label="سيارة استبدال (Trade-In)"><input className={inputCls} value={tradeInVeh} onChange={(e) => setTradeInVeh(e.target.value)} placeholder="اختياري" /></Field>
                      <Field label="قيمة الاستبدال"><input type="number" className={`${inputCls} num`} value={tradeInAmt} onChange={(e) => setTradeInAmt(e.target.value)} /></Field>
                    </>
                  )}
                  {saleType === "installment" && (
                    <>
                      <Field label="الدفعة الأولى (المقدمة)"><input type="number" className={`${inputCls} num`} value={downPayment} onChange={(e) => setDownPayment(e.target.value)} /></Field>
                      <Field label="عدد الأقساط الشهرية"><input type="number" min="1" className={`${inputCls} num`} value={instMonths} onChange={(e) => setInstMonths(e.target.value)} /></Field>
                      <Field label="اسم الكفيل / الضامن"><input className={inputCls} value={guarantorName} onChange={(e) => setGuarantorName(e.target.value)} /></Field>
                    </>
                  )}
                </div>
                {saleType === "consignment" && (
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-emerald-50/70 p-3 text-center">
                    <div><span className="block text-[10px] text-muted">عمولة المعرض</span><strong className="num text-emerald-700">{money(cons.brokerageFee)}</strong></div>
                    <div><span className="block text-[10px] text-muted">أمانة مستحقة للمالك</span><strong className="num">{money(cons.ownerPayout)}</strong></div>
                  </div>
                )}
                {saleType === "installment" && (
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-sky-50/70 p-3 text-center">
                    <div><span className="block text-[10px] text-muted">المتبقي المجدول</span><strong className="num">{money(inst.financedAmount)}</strong></div>
                    <div><span className="block text-[10px] text-muted">القسط الشهري</span><strong className="num text-sky-700">{money(inst.monthlyInstallment)}</strong></div>
                  </div>
                )}
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Installment Ledger Modal */}
      {activeContract && (
        <Modal
          size="lg"
          title={`جدول أقساط العقد ${activeContract.contractNo} — ${activeContract.buyerName}`}
          onClose={() => setActiveContractId(null)}
          footer={<Btn variant="ghost" onClick={() => setActiveContractId(null)}>إغلاق</Btn>}
        >
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2">#</th>
                  <th className="py-2">تاريخ الاستحقاق</th>
                  <th className="py-2">المبلغ</th>
                  <th className="py-2">الحالة</th>
                  <th className="py-2 text-center">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {activeContract.schedule.map((it) => {
                  const paid = it.paidAmount >= it.amount;
                  return (
                    <tr key={it.no} className="border-b border-line/60">
                      <td className="py-2 num font-bold">{it.no}</td>
                      <td className="py-2 num">{it.dueDate}</td>
                      <td className="py-2 num font-bold">{money(it.amount)}</td>
                      <td className="py-2">
                        <Badge tone={paid ? "green" : it.dueDate < today ? "red" : "amber"}>
                          {paid ? `مسدد (${it.entryNo ? `#${it.entryNo}` : it.paidDate})` : it.dueDate < today ? "متأخر" : "مستحق"}
                        </Badge>
                      </td>
                      <td className="py-2 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {!paid && (
                            <Btn size="sm" variant="primary" onClick={() => handlePayInstallment(activeContract, it.no)}>
                              قبض القسط
                            </Btn>
                          )}
                          {!paid && activeContract.buyerPhone && (
                            <button
                              type="button"
                              aria-label={`تذكير واتساب قسط ${it.no}`}
                              onClick={() => {
                                const msg = `تذكير بقسط السيارة (${activeContract.vehicleLabel}) — عقد ${activeContract.contractNo}\nالقسط #${it.no} بقيمة ${money(it.amount)} مستحق بتاريخ ${it.dueDate}`;
                                const url = buildWhatsAppUrl(activeContract.buyerPhone!, msg, printSettings.whatsappCountryCode);
                                if (url) window.open(url, "_blank", "noopener,noreferrer");
                              }}
                              className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                            >
                              <MessageCircle size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {/* Rental Return / Check-In Modal */}
      {returnRental && (
        <Modal
          title={`استلام وتصفية عقد الإيجار — ${returnRental.vehicleLabel}`}
          onClose={() => setReturnRental(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setReturnRental(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={handleCompleteReturn}>استلام المركبة وترحيل التصفية</Btn>
            </div>
          }
        >
          {(() => {
            const s = computeRentalSettlement({
              ...returnRental,
              odometerIn: Math.max(returnRental.odometerOut, Number(retOdoIn) || returnRental.odometerOut),
              damageCharge: Number(retDamage) || 0,
              trafficFine: Number(retFine) || 0,
              lateFee: Number(retLate) || 0,
            });
            return (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Field label={`عداد العودة (خروج: ${returnRental.odometerOut})`}><input type="number" className={`${inputCls} num`} value={retOdoIn} onChange={(e) => setRetOdoIn(e.target.value)} /></Field>
                  <Field label="الوقود عند العودة">
                    <select className={inputCls} value={retFuelIn} onChange={(e) => setRetFuelIn(e.target.value)}>
                      <option value="ممتلئ">ممتلئ (F)</option>
                      <option value="3/4">3/4</option>
                      <option value="1/2">1/2</option>
                      <option value="1/4">1/4</option>
                      <option value="فارغ">فارغ (E)</option>
                    </select>
                  </Field>
                  <Field label="رسوم أضرار"><input type="number" min="0" className={`${inputCls} num`} value={retDamage} onChange={(e) => setRetDamage(e.target.value)} /></Field>
                  <Field label="مخالفات مرورية"><input type="number" min="0" className={`${inputCls} num`} value={retFine} onChange={(e) => setRetFine(e.target.value)} /></Field>
                  <Field label="غرامة تأخير"><input type="number" min="0" className={`${inputCls} num`} value={retLate} onChange={(e) => setRetLate(e.target.value)} /></Field>
                  <Field label="طريقة التسوية">
                    <select className={inputCls} value={retPayMode} onChange={(e) => setRetPayMode(e.target.value as SettlementMethod)}>
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2/60 p-3 text-center sm:grid-cols-4">
                  <div><span className="block text-[10px] text-muted">الإيجار الأساسي</span><strong className="num">{money(s.baseRental)}</strong></div>
                  <div><span className="block text-[10px] text-muted">كم زائد ({s.excessKm})</span><strong className="num">{money(s.excessCharge)}</strong></div>
                  <div><span className="block text-[10px] text-muted">يرد من التأمين</span><strong className="num text-emerald-700">{money(s.refundFromDeposit)}</strong></div>
                  <div><span className="block text-[10px] text-muted">مستحق إضافي</span><strong className="num text-rose-700">{money(s.additionalDue)}</strong></div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* Printable Sale Contract */}
      {printSale && (
        <Modal size="lg" title={`عقد بيع مركبة — ${printSale.contractNo}`} onClose={() => setPrintSale(null)} footer={<Btn variant="primary" onClick={() => printModal()}><Printer size={14} /> طباعة العقد</Btn>}>
          <div id="auto-sale-contract-print" className="space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
            <h3 className="border-b border-slate-300 pb-2 text-center text-base font-extrabold">{companyName} — عقد بيع مركبة ({printSale.contractNo})</h3>
            <div className="grid grid-cols-2 gap-2">
              <div><strong>التاريخ:</strong> {printSale.date}</div>
              <div><strong>المشتري:</strong> {printSale.buyerName}</div>
              <div><strong>المركبة:</strong> {printSale.vehicleLabel}</div>
              <div><strong>VIN:</strong> {printSale.vin}</div>
              <div><strong>السعر:</strong> {money(printSale.salePrice)}</div>
              <div><strong>المقدمة:</strong> {money(printSale.downPayment)}</div>
            </div>
            <div className="flex justify-between pt-8 text-[11px] text-slate-600">
              <span>توقيع المعرض: __________________</span>
              <span>توقيع المشتري: __________________</span>
            </div>
          </div>
        </Modal>
      )}

      {/* Printable Rental Contract */}
      {printRental && (
        <Modal size="lg" title={`عقد تأجير مركبة — ${printRental.contractNo ?? printRental.id}`} onClose={() => setPrintRental(null)} footer={<Btn variant="primary" onClick={() => printModal()}><Printer size={14} /> طباعة العقد</Btn>}>
          <div id="auto-rental-contract-print" className="space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
            <h3 className="border-b border-slate-300 pb-2 text-center text-base font-extrabold">{companyName} — عقد تأجير سيارة ({printRental.contractNo ?? printRental.id})</h3>
            <div className="grid grid-cols-2 gap-2">
              <div><strong>المركبة:</strong> {printRental.vehicleLabel} ({printRental.plateNo})</div>
              <div><strong>المستأجر:</strong> {printRental.renterName}</div>
              <div><strong>الفترة:</strong> {printRental.dateOut} ← {printRental.dueDate}</div>
              <div><strong>العداد خروج / دخول:</strong> {printRental.odometerOut} / {printRental.odometerIn} كم</div>
              <div><strong>الإيجار:</strong> {money(computeRentalSettlement(printRental).baseRental)}</div>
              <div><strong>التأمين المسترد:</strong> {money(printRental.depositAmount)}</div>
            </div>
            <div className="flex justify-between pt-8 text-[11px] text-slate-600">
              <span>توقيع المكتب: __________________</span>
              <span>توقيع المستأجر: __________________</span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
